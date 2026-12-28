/**
 * search.service.js — Hybrid Semantic & Full-Text Search Engine for MusicFlow.
 *
 * Architecture:
 *   1. Keyword Regex Layer: Exact/fuzzy token matching for title, artist, playlist, topic (accent-insensitive).
 *   2. Semantic Intent Layer: Natural language intent parser with Gemini Router + In-memory LRU TTL Cache.
 *   3. Multi-Signal Matcher: Matches both lyrics-rich songs and lyrics-empty songs (via aiAnalysis moodTags, themes, tags, genre).
 *   4. Hybrid Ranker: Blends keyword exactness, semantic relevance, and song popularity.
 *   5. Instant Fallback: Falls back gracefully to standard keyword search on AI timeout/failure.
 */

const mongoose = require("mongoose");
const Artist = require("../../models/artist.model");
const Song = require("../../models/song.model");
const Playlist = require("../../models/playlist.model");
const Topic = require("../../models/topic.model");
const aiDataLoader = require("../../ai/aiDataLoader.service");
const geminiRouter = require("../ai/providers/geminiRouter.service");
const geminiEmbedding = require("../ai/providers/geminiEmbedding.service");
const { buildSearchRegexes, normalizeText, extractCleanLyrics, escapeRegex } = require("../../utils/string.util");
const { findArtistBySlugOrId } = require("../../utils/artist.util");
const { resolveGenreFromPrompt, ARTIST_ALIASES, TOPIC_DB_ALIASES } = require("../ai/assistant/aiIntent.service");
const { SONG_PUBLIC_SELECT, ARTIST_POPULATE, TOPIC_POPULATE } = require("../../repositories/song.repository");

// ---------------------------------------------------------------------------
// In-Memory LRU Cache for Search Intents
// ---------------------------------------------------------------------------
const INTENT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 500;
const intentCache = new Map();

function getCachedIntent(key) {
  const item = intentCache.get(key);
  if (!item) return null;
  if (Date.now() - item.timestamp > INTENT_CACHE_TTL_MS) {
    intentCache.delete(key);
    return null;
  }
  return item.data;
}

function setCachedIntent(key, data) {
  if (intentCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = intentCache.keys().next().value;
    if (oldestKey) intentCache.delete(oldestKey);
  }
  intentCache.set(key, { data, timestamp: Date.now() });
}

// ---------------------------------------------------------------------------
// Natural Query Detector & Heuristic Fallback
// ---------------------------------------------------------------------------

const NATURAL_INTENT_PATTERNS = [
  /\b(nhac|bai hat|ca khuc|giai dieu)\s+(ve|cho|de|luc|khi)\b/i,
  /\b(cam giac|tam trang|vibe|tuyet vong|healing|chua lanh|suy nghi)\b/i,
  /\b(nghe luc|nghe khi|nghe vao|khi dang|luc dang|di xe|dem khuya)\b/i,
];

function isNaturalLanguageQuery(query = "") {
  const norm = normalizeText(query);
  const words = norm.split(" ").filter(Boolean);
  // Requires at least 4 words and matched natural intent patterns to be considered a conversational prompt
  if (words.length >= 4) {
    return NATURAL_INTENT_PATTERNS.some((pattern) => pattern.test(norm));
  }
  return false;
}

function heuristicExtractIntent(query = "") {
  const norm = normalizeText(query);
  const targetMoods = [];
  const targetThemes = [];
  let targetEnergy = "medium";
  const targetGenres = [];
  const semanticKeywords = [];

  if (/buon|khoc|co don|dau|suy/i.test(norm)) {
    targetMoods.push("buồn", "cô đơn");
    targetThemes.push("chia tay", "tình yêu");
    targetEnergy = "low";
  }
  if (/chill|lofi|thu gian|nhe nhang|em dem|cafe|dem/i.test(norm)) {
    targetMoods.push("chill", "xoa dịu", "tập trung");
    targetThemes.push("thư giãn", "đêm khuya");
    targetEnergy = "low";
  }
  if (/soi dong|nhay|party|tap gym|nang luong|chay/i.test(norm)) {
    targetMoods.push("năng lượng", "sảng khoái");
    targetThemes.push("tiệc tùng", "động lực");
    targetEnergy = "high";
  }
  if (/chia tay|nguoi yeu cu|that tinh|roi xa/i.test(norm)) {
    targetThemes.push("chia tay", "tình yêu", "người yêu cũ");
    targetMoods.push("buồn", "hoài niệm");
    semanticKeywords.push("chia tay", "người yêu cũ");
  }
  if (/dem|khuya|toi/i.test(norm)) {
    targetThemes.push("đêm khuya", "cô đơn");
    targetMoods.push("chill", "cô đơn");
  }

  return {
    isNaturalQuery: targetMoods.length > 0 || targetThemes.length > 0,
    targetMoods,
    targetThemes,
    targetGenres,
    targetEnergy,
    semanticKeywords,
  };
}

/**
 * Extract semantic search intent from query using fast local heuristic parser.
 * Runs in < 0.1ms, 0 tokens, 0 API calls (preserves 100% Gemini LLM quota for Artist Studio & AI DJ).
 * @param {string} query
 * @returns {Promise<object>}
 */
async function extractSemanticSearchIntent(query = "") {
  const trimmed = query.trim();
  if (!trimmed) return heuristicExtractIntent("");

  const cacheKey = normalizeText(trimmed);
  const cached = getCachedIntent(cacheKey);
  if (cached) return cached;

  const intentResult = heuristicExtractIntent(trimmed);
  setCachedIntent(cacheKey, intentResult);
  return intentResult;
}

// ---------------------------------------------------------------------------
// Hybrid Scoring & Ranking Logic
// ---------------------------------------------------------------------------

function scoreSongRelevance(song, query, regexes, intent, matchedArtists = [], extraTitleRegexes = [], queryVector = null, matchedTopics = []) {
  let score = 0;
  const songTitleNorm = normalizeText(song.title || "");
  const queryNorm = normalizeText(query || "");
  const rawTitle = String(song.title || "").trim().toLowerCase();
  const rawQuery = String(query || "").trim().toLowerCase();

  const artistsList = Array.isArray(song.artists) ? song.artists : [];
  const songArtistIds = artistsList.map((a) => String(typeof a === "object" ? a._id || a.id || "" : a)).filter(Boolean);
  const matchedArtistIdSet = new Set(matchedArtists.map((a) => String(a._id || a.id || "")));
  const isSongByMatchedArtist = matchedArtists.length > 0 && songArtistIds.some((id) => matchedArtistIdSet.has(id));

  // =========================================================================
  // 1. TITLE MATCHING (TIER 1 - HIGHEST PRIORITY)
  // =========================================================================
  const isFullWordPrefix = songTitleNorm.startsWith(queryNorm) &&
    (songTitleNorm.length === queryNorm.length || songTitleNorm[queryNorm.length] === " ");

  if (songTitleNorm === queryNorm) {
    // Exact full title match (e.g. "Ai Đợi Mình Được Mãi" === "Ai Đợi Mình Được Mãi")
    score += 650;
  } else if (isFullWordPrefix) {
    // Direct whole-word prefix match (e.g. "Ai Đợi Mình Được Mãi" starts with "ai đợi mình ")
    score += 500;
    // Extra bonus if Vietnamese accents match exactly
    if (rawTitle.startsWith(rawQuery)) {
      score += 50;
    }
  } else if (songTitleNorm.startsWith(queryNorm)) {
    // Partial-word prefix match
    score += 320;
  } else if (new RegExp(`(^|\\s)${escapeRegex(queryNorm)}(\\s|$)`, "i").test(songTitleNorm)) {
    // Word-boundary substring match (e.g. "Ai Đợi Mình Được Mãi" contains "đợi mình" as whole words)
    score += 350;
  } else if (songTitleNorm.includes(queryNorm) && queryNorm.length > 2) {
    // General substring match
    score += 240;
  } else if (regexes.length > 0) {
    for (const regex of regexes) {
      if (regex.test(song.title || "")) {
        score += 160;
        break;
      }
    }
  }

  // Token-level title match
  const queryTokens = queryNorm.split(" ").filter((t) => t.length > 0);
  const titleTokens = songTitleNorm.split(" ").filter((t) => t.length > 0);
  if (queryTokens.length > 1 && titleTokens.length > 0) {
    let matchedTokenCount = 0;
    let lastFoundIndex = -1;
    let inOrder = true;

    for (const qToken of queryTokens) {
      const idx = titleTokens.indexOf(qToken);
      if (idx !== -1) {
        matchedTokenCount++;
        if (idx < lastFoundIndex) {
          inOrder = false;
        }
        lastFoundIndex = idx;
      }
    }

    if (matchedTokenCount === queryTokens.length) {
      // All query tokens appear in the title
      score += inOrder ? 220 : 150;
    } else if (matchedTokenCount > 0) {
      score += Math.round((matchedTokenCount / queryTokens.length) * 100);
    }
  }

  // =========================================================================
  // 2. ARTIST MATCHING (TIER 2)
  // =========================================================================
  // Direct artist name match from song.artists list
  for (const artist of artistsList) {
    const artistName = typeof artist === "object" ? artist?.name : String(artist || "");
    const artistNameNorm = normalizeText(artistName);

    if (artistNameNorm === queryNorm) {
      // User typed the exact artist name (e.g. "MIN", "Thanh Hưng")
      score += 400;
      break;
    } else if (artistNameNorm.startsWith(queryNorm) && queryNorm.length >= 2) {
      score += 220;
      break;
    } else if (artistNameNorm.includes(queryNorm) && queryNorm.length >= 3) {
      score += 140;
      break;
    }
  }

  // Boost for songs by matched artist (when detected in multi-word queries like "Sơn Tùng Lạc Trôi")
  if (isSongByMatchedArtist) {
    if (extraTitleRegexes.length > 0) {
      for (const regex of extraTitleRegexes) {
        if (regex.test(song.title || "")) {
          score += 250;
          break;
        }
      }
    } else {
      score += 60;
    }
  }

  // =========================================================================
  // 3. LYRICS & CONTENT MATCHING (TIER 3)
  // =========================================================================
  const cleanLyricsNorm = normalizeText(extractCleanLyrics(song.lyrics || ""));
  if (cleanLyricsNorm && queryNorm.length >= 4) {
    if (cleanLyricsNorm.includes(queryNorm)) {
      score += 80;
    } else if (regexes.some((r) => r.test(song.lyrics || ""))) {
      score += 40;
    }
  }

  // =========================================================================
  // 3.5. TOPIC & GENRE MATCHING (TIER 3.5)
  // =========================================================================
  if (Array.isArray(matchedTopics) && matchedTopics.length > 0) {
    const songTopicIds = (song.topicIds || []).map((t) => String(t?._id || t));
    const matchedTopicIdSet = new Set(matchedTopics.map((t) => String(t?._id || t)));
    const matchesTopic = songTopicIds.some((id) => matchedTopicIdSet.has(id));
    if (matchesTopic) {
      score += 260;
    }
  }

  // =========================================================================
  // 4. SEMANTIC INTENT MATCHES (Moods, Themes, Genre)
  // =========================================================================
  if (intent && intent.isNaturalQuery) {
    const aiAnalysis = song.aiAnalysis || {};
    const songMoods = (aiAnalysis.moodTags || []).map((m) => String(m).toLowerCase());
    const songThemes = (aiAnalysis.themes || []).map((t) => String(t).toLowerCase());
    const songTags = (aiAnalysis.tags || []).map((t) => String(t).toLowerCase());
    const songGenre = String(aiAnalysis.genre || "").toLowerCase();

    for (const mood of intent.targetMoods || []) {
      if (songMoods.includes(mood)) score += 20;
      if (songTags.includes(mood)) score += 10;
    }

    for (const theme of intent.targetThemes || []) {
      if (songThemes.includes(theme)) score += 20;
      if (songTags.includes(theme)) score += 10;
      if (songTitleNorm.includes(theme)) score += 15;
    }

    for (const g of intent.targetGenres || []) {
      const gNorm = g.toLowerCase();
      if (songGenre.includes(gNorm) || songTags.includes(gNorm)) score += 15;
    }

    const storySummary = String(aiAnalysis.storySummary || "").toLowerCase();
    for (const kw of intent.semanticKeywords || []) {
      if (kw.length >= 2) {
        if (cleanLyricsNorm && cleanLyricsNorm.includes(kw)) score += 15;
        if (storySummary.includes(kw)) score += 15;
      }
    }
  }

  // =========================================================================
  // 5. VECTOR EMBEDDING SEMANTIC SIMILARITY (GEMINI EMBEDDING 1 / 2)
  // =========================================================================
  if (queryVector && Array.isArray(song.embedding?.values) && song.embedding.values.length > 0) {
    const sim = geminiEmbedding.cosineSimilarity(queryVector, song.embedding.values);
    if (sim > 0.60) {
      score += Math.round((sim - 0.60) * 125);
    }
  }

  // =========================================================================
  // 6. POPULARITY (TIE-BREAKER ONLY)
  // =========================================================================
  const playCount = Number(song.playCount || 0);
  const likeCount = Number(song.likeCount || 0);
  const popularityBonus = Math.log10(1 + playCount) * 2 + Math.log10(1 + likeCount) * 1.5;
  score += Math.min(25, popularityBonus);

  return Math.max(0, Math.round(score * 10) / 10);
}

/**
 * Main Hybrid Search Function.
 *
 * @param {{
 *   query?: string,
 *   artistId?: string,
 *   topicId?: string,
 *   letter?: string,
 *   includeArtists?: boolean,
 *   includePlaylists?: boolean,
 *   enableSemantic?: boolean,
 *   allowExternalEmbedding?: boolean,
 *   limit?: number,
 * }} params
 * @returns {Promise<{ songs: object[], artists?: object[], playlists?: object[] }>}
 */
const searchSongs = async ({
  query,
  artistId,
  topicId,
  genre,
  letter,
  includeArtists = false,
  includePlaylists = false,
  enableSemantic = true,
  allowExternalEmbedding = true,
  limit,
}) => {
  const conditions = [{ isPublic: true }];
  let matchedArtists = [];
  let matchedTopics = [];
  let matchedPlaylists = [];
  let regexes = [];
  let intent = null;
  let extraTitleRegexes = [];

  const rawQuery = String(query || "").trim();

  if (rawQuery) {
    regexes = buildSearchRegexes(rawQuery);

    if (regexes.length > 0) {
      // 1. Match Artist documents
      matchedArtists = await Artist.find({
        $or: regexes.map((regex) => ({ name: regex })),
      })
        .select("_id name avatar isVerified followersCount")
        .sort({ name: 1 })
        .limit(12)
        .lean();

      // 1.1 Check artist alias dictionary if not matched directly
      if (matchedArtists.length === 0) {
        const normQuery = normalizeText(rawQuery);
        for (const [alias, standardName] of Object.entries(ARTIST_ALIASES)) {
          const normAlias = normalizeText(alias);
          const aliasRegex = new RegExp(`(^|\\s)${escapeRegex(normAlias)}(\\s|$)`, "i");
          if (aliasRegex.test(normQuery)) {
            const standardArtist = await Artist.findOne({
              name: { $regex: new RegExp(`^${escapeRegex(standardName)}$`, "i") },
            }).select("_id name avatar isVerified followersCount").lean();
            if (standardArtist) {
              matchedArtists.push(standardArtist);
              break;
            }
          }
        }
      }

      // If exact regex did not match artist, check if query contains artist's name AS WHOLE WORDS (preventing "min" matching "minh")
      if (matchedArtists.length === 0) {
        const allArtists = await Artist.find({}).select("_id name avatar isVerified followersCount").lean();
        const normQuery = normalizeText(rawQuery);

        matchedArtists = allArtists.filter((a) => {
          const normArtist = normalizeText(a.name);
          if (!normArtist || normArtist.length < 2) return false;

          // Short artist name (<= 3 chars, e.g. "MIN", "AI", "AN", "VU"):
          // Must ONLY match if query is an exact match to prevent false positives
          if (normArtist.length <= 3) {
            return normQuery === normArtist;
          }

          const artistWords = normArtist.split(" ").filter(Boolean);
          const artistPhrase = artistWords.join(" ");
          const wordBoundaryRegex = new RegExp(`(^|\\s)${escapeRegex(artistPhrase)}(\\s|$)`, "i");
          return wordBoundaryRegex.test(normQuery);
        });
      }

      // If artist matched, sort by relevance (exact match first) and extract remaining query for title keywords
      if (matchedArtists.length > 0) {
        const normQuery = normalizeText(rawQuery);
        matchedArtists.sort((a, b) => {
          const aNorm = normalizeText(a.name);
          const bNorm = normalizeText(b.name);
          const aExact = aNorm === normQuery ? 1 : 0;
          const bExact = bNorm === normQuery ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
          const aStarts = aNorm.startsWith(normQuery) ? 1 : 0;
          const bStarts = bNorm.startsWith(normQuery) ? 1 : 0;
          if (aStarts !== bStarts) return bStarts - aStarts;
          return (b.followersCount || 0) - (a.followersCount || 0);
        });

        for (const a of matchedArtists) {
          const normArtist = normalizeText(a.name);
          const remaining = normQuery.replace(new RegExp(`(^|\\s)${escapeRegex(normArtist)}(\\s|$)`, "i"), " ").trim();
          if (remaining.length >= 2) {
            extraTitleRegexes.push(...buildSearchRegexes(remaining));
          }
        }
      }

      // 1.5 Match Topic / Genre documents
      const allTopics = await Topic.find({}).lean();
      const normQuery = normalizeText(rawQuery);
      const resolvedGenre = resolveGenreFromPrompt(rawQuery);

      if (resolvedGenre) {
        const aliases = (TOPIC_DB_ALIASES && TOPIC_DB_ALIASES[resolvedGenre.topicName]) || [resolvedGenre.topicName];
        const gTopic = allTopics.find((t) =>
          aliases.some((a) => t.name && t.name.toLowerCase() === a.toLowerCase()) ||
          t.name === resolvedGenre.topicName
        );
        if (gTopic) matchedTopics.push(gTopic);
      }

      for (const t of allTopics) {
        if (matchedTopics.some((mt) => mt._id.toString() === t._id.toString())) continue;
        const tNorm = normalizeText(t.name);
        if (tNorm && (normQuery.includes(tNorm) || tNorm.includes(normQuery))) {
          matchedTopics.push(t);
        }
      }

      // 2. Match Playlists if requested
      if (includePlaylists) {
        const playlistOrConditions = regexes.flatMap((regex) => [
          { name: regex },
          { description: regex },
        ]);

        const playlists = await Playlist.find({
          isPublic: true,
          $or: playlistOrConditions,
        })
          .select("_id name description coverImage songs userId isSystem createdAt")
          .populate("userId", "name avatar")
          .sort({ createdAt: -1 })
          .limit(10)
          .lean();

        matchedPlaylists = playlists.map((p) => ({
          ...p,
          isSystem: !!p.isSystem,
          songCount: Array.isArray(p.songs) ? p.songs.length : 0,
          ownerName: p.isSystem ? "MusicFlow" : (p.userId?.name || "Người dùng"),
        }));
      }
    }

    // 3. Extract Semantic Intent using ultra-fast local heuristics (0 tokens)
    if (enableSemantic) {
      intent = await extractSemanticSearchIntent(rawQuery);
    }
  }

  // Build candidate query for songs
  if (rawQuery) {
    const titleConditions = regexes.map((regex) => ({ title: regex }));
    const lyricsConditions = regexes.map((regex) => ({ lyrics: regex }));
    const extraTitleConditions = extraTitleRegexes.map((regex) => ({ title: regex }));
    const queryOrConditions = [...titleConditions, ...lyricsConditions, ...extraTitleConditions];

    if (matchedArtists.length > 0) {
      queryOrConditions.push({
        artists: { $in: matchedArtists.map((a) => a._id) },
      });
    }

    if (matchedTopics.length > 0) {
      queryOrConditions.push({
        topicIds: { $in: matchedTopics.map((t) => t._id) },
      });
    }

    // If semantic intent matched moods or themes, expand candidate search pool
    if (intent && intent.isNaturalQuery) {
      if (intent.targetMoods.length > 0) {
        queryOrConditions.push({ "aiAnalysis.moodTags": { $in: intent.targetMoods } });
      }
      if (intent.targetThemes.length > 0) {
        queryOrConditions.push({ "aiAnalysis.themes": { $in: intent.targetThemes } });
      }
      if (intent.semanticKeywords.length > 0) {
        for (const kw of intent.semanticKeywords) {
          const kwRegex = new RegExp(kw, "i");
          queryOrConditions.push({ "aiAnalysis.tags": kwRegex });
          queryOrConditions.push({ "aiAnalysis.storySummary": kwRegex });
        }
      }
    }

    if (queryOrConditions.length > 0) {
      conditions.push({ $or: queryOrConditions });
    }
  }

  if (genre) {
    const resolved = resolveGenreFromPrompt(genre);
    const gName = resolved ? resolved.topicName : genre;
    const aliases = (TOPIC_DB_ALIASES && TOPIC_DB_ALIASES[gName]) || [gName];
    const gTopic = await Topic.findOne({
      $or: [
        { name: { $in: aliases.map((a) => new RegExp(`^${escapeRegex(a)}$`, "i")) } },
        { slug: { $in: aliases.map((a) => a.toLowerCase().replace(/[\s()]/g, "-").replace(/-+/g, "-")) } },
      ],
    });
    if (gTopic) {
      conditions.push({ topicIds: gTopic._id });
    }
  }

  if (artistId) {
    const matchedArtist = await findArtistBySlugOrId(artistId);
    if (matchedArtist) {
      conditions.push({ artists: matchedArtist._id });
    } else {
      // Artist was specified but not found -> return zero songs, never return the whole database!
      conditions.push({ artists: new mongoose.Types.ObjectId() });
    }
  }
  if (topicId) conditions.push({ topicIds: topicId });
  if (letter) conditions.push({ title: new RegExp(`^${letter}`, "i") });

  const filter = conditions.length === 1 ? conditions[0] : { $and: conditions };

  // 1. Fast Keyword Search (0 Tokens, bounded pool without heavy embedding vectors)
  const candidateSongs = await Song.find(filter)
    .select(SONG_PUBLIC_SELECT + " aiAnalysis moderation lyrics playCount likeCount")
    .populate(ARTIST_POPULATE)
    .populate(TOPIC_POPULATE)
    .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
    .limit(60)
    .lean();

  // ---------------------------------------------------------------------------
  // 2. SMART ON-DEMAND GEMINI EMBEDDING (Zero-Waste Strategy)
  // ONLY trigger Gemini Embedding if:
  // - Keyword search found fewer than 3 songs (candidateSongs.length < 3), AND
  // - User entered a natural conversational query with >= 4 words and length >= 8.
  // Standard searches (title, artist, short keywords) consume 0 TOKENS!
  // ---------------------------------------------------------------------------
  let queryVector = null;
  const needVectorHelp = enableSemantic && allowExternalEmbedding && candidateSongs.length < 3 &&
    rawQuery && rawQuery.trim().length >= 8 && isNaturalLanguageQuery(rawQuery);

  if (needVectorHelp) {
    try {
      const embedResult = await Promise.race([
        geminiEmbedding.getEmbedding(rawQuery),
        new Promise((resolve) => setTimeout(() => resolve(null), 1500)),
      ]);
      queryVector = embedResult?.vector || null;
    } catch {
      queryVector = null;
    }
  }

  // If candidate count is low and queryVector is available, expand with high-similarity vector candidates
  if (queryVector && candidateSongs.length < 10) {
    try {
      const existingIds = new Set(candidateSongs.map((s) => s._id.toString()));
      const vectorCandidates = await Song.find({
        _id: { $nin: Array.from(existingIds) },
        isPublic: true,
        "embedding.values": { $exists: true, $ne: [] },
      })
        .select(SONG_PUBLIC_SELECT + " aiAnalysis moderation lyrics playCount likeCount +embedding.values")
        .populate(ARTIST_POPULATE)
        .populate(TOPIC_POPULATE)
        .limit(30)
        .lean();

      for (const vc of vectorCandidates) {
        if (Array.isArray(vc.embedding?.values)) {
          const sim = geminiEmbedding.cosineSimilarity(queryVector, vc.embedding.values);
          if (sim >= 0.70) {
            candidateSongs.push(vc);
          }
        }
      }
    } catch {
      // Non-critical fallback
    }
  }

  // Score & Rank Candidates
  const scoredSongs = candidateSongs.map((song) => {
    const s = { ...song };
    if (s.embedding) delete s.embedding; // Strip large embedding values from output payload
    return {
      song: s,
      score: scoreSongRelevance(song, rawQuery, regexes, intent, matchedArtists, extraTitleRegexes, queryVector, matchedTopics),
    };
  });

  // Sort descending by Hybrid score
  scoredSongs.sort((a, b) => b.score - a.score);

  const rankedSongs = (Number.isSafeInteger(limit) && limit > 0 ? scoredSongs.slice(0, limit) : scoredSongs)
    .map((item) => item.song);

  return {
    songs: rankedSongs,
    artists: matchedArtists,
    topics: matchedTopics,
    playlists: matchedPlaylists,
    intent: intent?.isNaturalQuery ? intent : null,
  };
};

// ---------------------------------------------------------------------------
// Search songs by artist id or artist name
// ---------------------------------------------------------------------------

const searchSongsByArtist = async ({
  artistId,
  artistName,
  search = "",
  page = 1,
  limit = 10,
}) => {
  const skip = (page - 1) * limit;
  let resolvedArtistId = artistId;

  if (!resolvedArtistId && artistName) {
    const artist = await Artist.findOne({
      name: { $regex: new RegExp(`^${String(artistName).trim()}$`, "i") },
    }).select("_id");
    resolvedArtistId = artist?._id?.toString();
  }

  if (!resolvedArtistId) {
    throw new Error("Missing artistId or artist name");
  }

  const query = {
    artists: resolvedArtistId,
    ...(search ? { title: { $regex: search, $options: "i" } } : {}),
  };

  const [rawSongs, total] = await Promise.all([
    Song.find(query)
      .populate("artists", "name avatar isVerified followersCount monthlyListeners")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Song.countDocuments(query),
  ]);

  const songs = rawSongs.map((doc) => {
    const song = doc.toObject();
    return {
      ...song,
      artist: Array.isArray(song.artists)
        ? song.artists.map((a) => a.name).filter(Boolean).join(", ")
        : "",
    };
  });

  return { songs, total, page, limit };
};

module.exports = {
  searchSongs,
  searchSongsByArtist,
  extractSemanticSearchIntent,
  scoreSongRelevance,
  heuristicExtractIntent,
  intentCache,
};
