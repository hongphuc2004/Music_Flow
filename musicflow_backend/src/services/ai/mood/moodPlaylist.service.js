const selection = require("./moodSelection.service");
const Song = require("../../../models/song.model");
const Topic = require("../../../models/topic.model");
const Artist = require("../../../models/artist.model");
const MoodPlaylist = require("../../../models/mood-playlist.model");
const { normalizeText, unique, escapeRegex, extractPromptTerms } = require("../../../utils/string.util");
const promptBuilder = require("../../../ai/promptBuilder.service");
const aiIntent = require("../assistant/aiIntent.service");
const geminiEmbedding = require("../providers/geminiEmbedding.service");

const DEFAULT_PLAYLIST_SONGS = 15;
const MAX_PLAYLIST_SONGS_LIMIT = 20;
const { playable, populateSongs } = require("../assistant/assistantSongHistory");

// Share in-flight reads, retry failed reads immediately and refresh after a minute.
function cachedCatalog(load) {
  let pending;
  let expires = 0;
  return () => {
    if (Date.now() >= expires) {
      expires = Date.now() + 60000;
      pending = Promise.resolve().then(load).catch(error => {
        expires = 0;
        throw error;
      });
    }
    return pending;
  };
}
const getArtists = cachedCatalog(() => Artist.find({}).select("name avatar isVerified followersCount").lean());
const getTopics = cachedCatalog(() => Topic.find({}).select("name description").lean());
const isVietnameseTopic = topic =>
  /^(?:nhac viet(?: nam)?|viet nam|v[ -]?pop|nation-vn)$/.test(normalizeText(topic?.name));
const isVietnamese = song => (song.topicIds || []).some(isVietnameseTopic);
function requestsVietnamese(prompt) {
  const text = normalizeText(prompt);
  return /\b(?:nhac viet(?: nam)?|tieng viet|v[ -]?pop)\b/.test(text) &&
    !/\b(?:khong|ko|tranh|bo|loai|tru|dung|uu tien)(?: nghe| lay| chon| muon| thich)* (?:nhac viet|tieng viet|v[ -]?pop)\b/.test(text);
}
async function vietnameseFilter() {
  const topics = await getTopics();
  return { topicIds: { $in: topics.filter(isVietnameseTopic).map(t => t._id) } };
}

function plainMoodRequest(prompt) {
  const subject = normalizeText(prompt)
    .replace(/^(?:tao|lap|lam|goi y|phat|mo|bat|nghe) /, "")
    .replace(/^cho (?:toi|minh) /, "")
    .replace(/^(?:mot |1 )?(?:playlist|danh sach(?: phat)?) /, "")
    .replace(/^\d+ bai /, "")
    .replace(/ (?:nhe|di)$/, "");
  const music = subject.replace(/ (?:vui(?: ve)?|buon|chill|thu gian|tap trung|lang man|soi dong|de ngu)$/, "");
  if (/^(?:nhac viet(?: nam)?|nhac tieng viet|v[ -]?pop)$/.test(music)) return "vi";
  return music === "nhac" && music !== subject ? "mixed" : null;
}

// For a plain mood request, avoid letting one popular international genre
// fill the entire list. Leave explicit artist, genre and country choices alone.
function selectMoodMix(candidates, limit, preferences, prompt) {
  const ranked = selection.selector(preferences)(candidates, limit);
  if (limit < 3 || ranked.some(isVietnamese) || plainMoodRequest(prompt) !== "mixed") {
    return ranked;
  }
  const choose = selection.selector(preferences);
  const local = choose(candidates.filter(isVietnamese), Math.floor(limit / 3));
  if (!local.length) return ranked;
  const mix = choose(candidates, limit - local.length);
  local.forEach((song, i) => mix.splice(i * 3 + 1, 0, song));
  return mix;
}
const MOOD_CANDIDATE_POOL_MULTIPLIER = 5;
const MIN_MOOD_CANDIDATE_POOL = 80;
const EMBEDDING_TIMEOUT_MS = 1200;

const MOOD_TOPIC_MAP = promptBuilder.getMoodTopicMap();

// Maps canonical mood keys to Vietnamese moodTags produced by aiAutoTagging.service.js
const MOOD_TAG_ALIASES = {
  sad: ["buồn", "cô đơn", "hoài niệm", "xoa dịu"],
  happy: ["sảng khoái", "rực rỡ", "năng lượng"],
  chill: ["chill", "lofi", "xoa dịu"],
  focus: ["tập trung", "lofi", "chill"],
  energetic: ["năng lượng", "rực rỡ", "sảng khoái"],
  romantic: ["lãng mạn", "xoa dịu"],
  sleep: ["xoa dịu", "chill", "lofi"],
  party: ["năng lượng", "rực rỡ", "sảng khoái"],
  angry: ["năng lượng"],
};

const NEGATION_PREFIX_PATTERN = "(?:khong|ko|khoi|dung|tranh|bo|het|bot|not|no|without|avoid|never)";

function hasPhrase(normalizedText, phrase) {
  const normPhrase = normalizeText(phrase);
  if (!normPhrase) return false;
  const pattern = new RegExp(`(^|\\s)${escapeRegex(normPhrase)}(\\s|$)`, "i");
  return pattern.test(normalizedText);
}

function isNegatedPhrase(normalizedText, phrase) {
  const normPhrase = normalizeText(phrase);
  if (!normPhrase) return false;
  // Matches negation token followed by up to 3 short words before the target phrase
  const pattern = new RegExp(
    `(?:^|\\s)${NEGATION_PREFIX_PATTERN}(?:\\s+(?!(?:chi|nhung|thay|hay|cho|ma|but|only)\\b)\\S+){0,3}\\s+${escapeRegex(normPhrase)}(?:\\s|$)`,
    "i"
  );
  return pattern.test(normalizedText);
}

function analyzeMood(prompt) {
  const text = String(prompt || "").replace(/\bsầu/giu, "sad");
  const input = selection.moodText(text);
  // Keep clause boundaries for negation only, never add them to search terms.
  const clauses = selection.moodText(text.replace(/[,;.!?]+/g, " but "))
    .replace(/\b(khong|ko) loi\b/g, "instrumental")
    .replace(/\b(dung|khong|ko) cho\b/g, "$1");
  const wakeRequest = /\b(?:het|bot|do|xua tan|chong|tranh|(?:khong|ko)(?: muon| bi)?) (?:buonngu|ngu gat)\b/.test(input)
    || (/\bcần tỉnh(?=\s|$|[,.!?])/iu.test(text) && !isNegatedPhrase(clauses, "can tinh"))
    || (/\b(?:cho|de) tinh(?: hon)?$/.test(clauses.replace(/ but$/, "")) && !isNegatedPhrase(clauses, "tinh"))
    || ["tinh tao", "tinh ngu", "bung tinh", "tinh lai", "tinh han", "tinh nguoi", "giup toi tinh hon", "cho tinh hon"].some(phrase =>
      hasPhrase(input, phrase) && !isNegatedPhrase(clauses, phrase));
  let bestMood = "chill";
  let bestScore = 0;
  const matchedKeywords = [];
  const excludedMoods = [];
  const excludedKeywords = [];

  for (const [mood, data] of Object.entries(MOOD_TOPIC_MAP)) {
    let score = 0;
    let negatedHits = 0;

    if (hasPhrase(input, mood)) {
      if (isNegatedPhrase(clauses, mood)) {
        negatedHits += 1;
        excludedKeywords.push(mood);
      } else {
        score += 2;
      }
    }

    for (const keyword of data.keywords || []) {
      const normKw = normalizeText(keyword);
      if (!normKw || !hasPhrase(input, normKw)) continue;
      if (isNegatedPhrase(clauses, normKw)) {
        negatedHits += 1;
        excludedKeywords.push(keyword);
      } else {
        score += 1;
        matchedKeywords.push(keyword);
      }
    }

    if (negatedHits > 0 && score === 0) {
      excludedMoods.push(mood);
    }

    if (score > bestScore) {
      bestScore = score;
      bestMood = mood;
    }
  }

  // Prefer the requested music over a description of the listener's current state.
  const goal = clauses.match(/\b(?:muon nghe|can nghe|cho(?: toi| minh)?|goi y|nhac|playlist) (?:nhac |bai |playlist )?(vui|buon|chill|tap trung|soi dong|de ngu|thu gian)\b/);
  if (goal && !isNegatedPhrase(clauses, goal[1])) {
    const requested = { vui: "happy", buon: "sad", chill: "chill", "tap trung": "focus",
      "soi dong": "energetic", "de ngu": "sleep", "thu gian": "chill" }[goal[1]];
    if (!excludedMoods.includes(requested) && !/\b(?:de|cho) (?:de )?ngu\b/.test(clauses)) {
      bestMood = requested;
      bestScore = Math.max(1, bestScore);
    }
  }
  // An explicit listening goal takes precedence over incidental words like "đêm".
  if (wakeRequest && !excludedMoods.includes("energetic")) {
    bestMood = "energetic";
    bestScore = Math.max(1, bestScore);
    excludedMoods.push("sad", "sleep");
  }
  const words = input
    .split(" ")
    .filter((word) => word.length >= 3)
    .slice(0, 8);
  const mapped = MOOD_TOPIC_MAP[bestMood] || MOOD_TOPIC_MAP.chill;
  const lowEnergy = ["sad", "sleep", "chill", "focus"];
  const highEnergy = ["energetic", "party", "angry"];

  return {
    mood: bestMood,
    wakeRequest: wakeRequest && bestMood === "energetic",
    score: bestScore,
    keywords: unique([...matchedKeywords, ...words, ...(mapped?.keywords || [])]).slice(0, 18),
    topics: mapped?.topics || [],
    energy: highEnergy.includes(bestMood) ? "high" : lowEnergy.includes(bestMood) ? "low" : "medium",
    excludedMoods: unique(excludedMoods),
    excludedKeywords: unique(excludedKeywords),
  };
}

function resolveStrictMoodTopics(allTopics, analysis) {
  const mappedNames = (MOOD_TOPIC_MAP[analysis.mood]?.topics || []).map(normalizeText);
  if (!mappedNames.length) return [];
  const byName = new Map(allTopics.map((topic) => [normalizeText(topic.name), topic]));
  return mappedNames.map((name) => byName.get(name)).filter(Boolean);
}

function filterExcluded(songs, analysis) {
  const excluded = analysis.excludedMoods || [];
  if (!excluded.length) return songs;
  const tags = unique(excluded.flatMap(m => [m, ...(MOOD_TAG_ALIASES[m] || [])]).map(normalizeText));
  return songs.filter(song => {
    if (analysis.wakeRequest && song.aiAnalysis?.energyLevel === "low") return false;
    const labels = [...(song.aiAnalysis?.moodTags || []), ...(song.topicIds || []).map(t => t.name)];
    return !labels.some(label => {
      const text = normalizeText(label);
      return tags.some(tag => hasPhrase(text, tag));
    });
  });
}

function topicMatches(topic, terms) {
  const haystack = normalizeText(`${topic.name || ""} ${topic.description || ""}`);
  return terms.some((term) => {
    const normalized = normalizeText(term);
    return normalized && haystack.includes(normalized);
  });
}

async function findMatchedTopics(analysis, allTopics) {
  const terms = unique([...analysis.topics, ...analysis.keywords, analysis.mood]);
  const exactTopicNames = analysis.topics.map(normalizeText);

  return allTopics.filter((topic) => {
    const topicName = normalizeText(topic.name);
    return exactTopicNames.includes(topicName) || topicMatches(topic, terms);
  });
}

function rankTopicsByPromptTerms(matchedTopics, promptTerms) {
  if (!matchedTopics.length) return [];
  const termSet = new Set(promptTerms.map(normalizeText).filter(Boolean));

  return [...matchedTopics]
    .map((topic) => {
      const topicName = normalizeText(topic.name || "");
      const topicDesc = normalizeText(topic.description || "");
      let score = 0;

      for (const term of termSet) {
        if (!term) continue;
        if (topicName === term) score += 5;
        if (topicName.includes(term)) score += 3;
        if (topicDesc.includes(term)) score += 1;
      }

      return { topic, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((item) => item.topic);
}

function findExplicitTopicsFromPrompt(allTopics, promptTerms) {
  if (!allTopics.length || !promptTerms.length) return [];
  const termSet = new Set(promptTerms.map(normalizeText).filter(Boolean));

  return allTopics.filter((topic) => {
    const topicName = normalizeText(topic.name || "");
    const topicDesc = normalizeText(topic.description || "");
    for (const term of termSet) {
      if (!term) continue;
      if (topicName === term) return true;
      if (topicName.includes(term)) return true;
      if (topicDesc.includes(term)) return true;
    }
    return false;
  });
}

function artistNames(song) {
  return (song.artists || [])
    .map((artist) => (typeof artist === "string" ? artist : artist?.name))
    .filter(Boolean);
}

function createSongSnapshots(songs) {
  return songs.map((song) => ({
    songId: song._id,
    title: song.title,
    artists: artistNames(song),
    imageUrl: song.imageUrl || "",
    duration: song.duration || null,
  }));
}

async function findMatchedArtists(prompt) {
  const normalizedPrompt = normalizeText(prompt);
  const allArtists = await getArtists();

  const { ARTIST_ALIASES } = aiIntent;
  for (const [alias, standardName] of Object.entries(ARTIST_ALIASES)) {
    const normAlias = normalizeText(alias);
    const aliasRegex = new RegExp(`(^|\\s)${escapeRegex(normAlias)}(\\s|$)`, "i");
    if (aliasRegex.test(normalizedPrompt)) {
      const found = allArtists.find((a) => normalizeText(a.name) === normalizeText(standardName));
      if (found) return [found];
    }
  }

  const matchedExact = allArtists.filter((artist) => {
    const artistName = normalizeText(artist.name);
    if (!artistName) return false;
    if (normalizedPrompt === artistName) return true;
    const wordBoundaryRegex = new RegExp(`(^|\\s)${escapeRegex(artistName)}(\\s|$)`, "i");
    return wordBoundaryRegex.test(normalizedPrompt);
  });
  if (matchedExact.length > 0) return matchedExact;

  const terms = normalizedPrompt
    .replace(/\b(nhac|bai|hat|cua|di|cho|minh|toi|nghe|playlist|tao|goi|y|ve|theo|ca|si|singer|artist|ban|giup|co|the|la|ai|gi|hoi|nay|khong|hinh|tam|buc|thien|nhien)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word.length >= 2);

  const uniqueTerms = new Set(terms);
  return allArtists.filter((artist) => {
    const artistName = normalizeText(artist.name);
    if (!artistName) return false;
    const artistNameTerms = artistName.split(" ").filter((w) => w.length >= 2);
    // Single-token names already went through exact matching. "vui" is not "Vũ".
    return new Set(artistNameTerms.filter(term => uniqueTerms.has(term))).size >= 2;
  });
}

async function findSongsByArtists(artists, limit = DEFAULT_PLAYLIST_SONGS, exclude = [], vietnameseOnly = false) {
  if (!artists.length) return [];

  const query = Song.find({
    ...playable,
    ...(vietnameseOnly && await vietnameseFilter()),
    ...(exclude.length && { _id: { $nin: exclude } }),
    artists: { $in: artists.map((artist) => artist._id) },
  });
  if (typeof query.select === "function") {
    query.select("-lyrics");
  }
  return query
    .populate("artists", "name avatar")
    .populate("topicIds", "name description")
    .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
    .limit(limit)
    .lean();
}

function rankArtistsByPrompt(artists = [], prompt = "") {
  const text = normalizeText(prompt);
  const promptTerms = new Set(
    text
      .split(" ")
      .map((w) => w.trim())
      .filter((w) => w.length >= 2)
  );

  return [...artists]
    .map((artist) => {
      const name = normalizeText(artist.name || "");
      const nameTerms = name.split(" ").filter((w) => w.length >= 2);
      let score = 0;
      if (name && hasPhrase(text, name)) score += 10;
      for (const term of promptTerms) {
        if (nameTerms.includes(term)) score += 2;
      }
      return { artist, score, nameTermsCount: nameTerms.length };
    })
    .sort((a, b) => b.score - a.score);
}

function hasStrongArtistSignal(prompt = "", rankedMatches = []) {
  if (!rankedMatches.length) return false;
  const text = normalizeText(prompt);
  const top = rankedMatches[0];
  if (!top || !top.artist) return false;

  const topName = normalizeText(top.artist.name || "");
  const topNameParts = topName.split(" ").filter((w) => w.length >= 2);

  const partialNameMatch =
    topNameParts.length >= 2 &&
    topNameParts
      .slice(0, 2)
      .every((part) => hasPhrase(text, part));

  return top.score >= 4 || hasPhrase(text, topName) || partialNameMatch;
}

/**
 * Pure scoring helper for mood candidate songs.
 * Combines Topic match, AI auto-tagging (moodTags/energyLevel/themes), keyword match,
 * excluded-mood penalty, popularity, semantic embedding similarity, and personalization.
 */
function scoreMoodCandidateSong(song, {
  analysis,
  matchedTopics = [],
  prioritizedTopicIdSet = new Set(),
  strictTopicOnly = false,
  queryVector = null,
  userProfile = null,
  recentProfile = null,
}) {
  const topicNames = (song.topicIds || []).map((topic) => normalizeText(topic.name));
  const title = normalizeText(song.title);
  let score = 8;

  for (const topic of matchedTopics) {
    if (topicNames.includes(normalizeText(topic.name))) score += 4;
  }

  const hasPriorityTopic = (song.topicIds || []).some((topic) =>
    prioritizedTopicIdSet.has(topic?._id?.toString())
  );
  if (hasPriorityTopic) {
    score += 8;
  }

  // Score AI Auto-Tagging metadata (moodTags, energyLevel, themes, tags)
  const aiAnalysis = song.aiAnalysis || {};
  const songMoodTags = (aiAnalysis.moodTags || []).map(normalizeText);
  const expectedMoodTags = (MOOD_TAG_ALIASES[analysis.mood] || [analysis.mood]).map(normalizeText);

  let moodTagBonus = 0;
  for (const expectedTag of expectedMoodTags) {
    if (songMoodTags.includes(expectedTag)) {
      moodTagBonus += 6;
    }
  }
  score += Math.min(moodTagBonus, 12);

  if (aiAnalysis.energyLevel && analysis.energy && aiAnalysis.energyLevel === analysis.energy) {
    score += 3;
  }

  // Penalize explicitly negated moods (e.g. "không muốn nhạc buồn")
  if (Array.isArray(analysis.excludedMoods) && analysis.excludedMoods.length > 0) {
    const excludedTags = analysis.excludedMoods.flatMap((m) => [
      normalizeText(m),
      ...(MOOD_TAG_ALIASES[m] || []).map(normalizeText),
    ]);
    const hasExcludedTag =
      songMoodTags.some((tag) => excludedTags.includes(tag)) ||
      topicNames.some((tName) => excludedTags.includes(tName));
    if (hasExcludedTag) {
      score -= 12;
    }
  }

  if (!strictTopicOnly) {
    const aiTextBag = normalizeText([...(aiAnalysis.themes || []), ...(aiAnalysis.tags || [])].join(" "));
    for (const keyword of analysis.keywords || []) {
      const term = normalizeText(keyword);
      if (!term) continue;
      if (title.includes(term)) score += 3;
      if (aiTextBag && aiTextBag.includes(term)) score += 2;
    }
  }

  // Semantic vector similarity via Gemini Embedding
  if (Array.isArray(queryVector) && Array.isArray(song.embedding?.values) && song.embedding.values.length > 0) {
    const sim = geminiEmbedding.cosineSimilarity(queryVector, song.embedding.values);
    if (sim > 0) {
      score += sim * 12;
    }
  }

  score += Math.min((song.playCount || 0) / 100, 3);
  score += Math.min((song.likeCount || 0) / 50, 2);

  if (userProfile && !userProfile.isColdStart) {
    const adaptiveService = require("../../recommendation/adaptiveRecommendation.service");
    const recommendationService = require("../../recommendation/recommendation.service");
    const adaptiveDetails = adaptiveService.calculateAdaptiveScore(song, {
      userProfile,
      recentProfile: recentProfile || null,
    });
    score += adaptiveDetails.finalScore > 0
      ? adaptiveDetails.finalScore
      : recommendationService.calculateSongScore(song, { userProfile });
  }

  return { score, hasPriorityTopic: hasPriorityTopic ? 1 : 0 };
}

async function fetchQueryEmbeddingSafe(prompt) {
  if (!prompt || !prompt.trim()) return null;
  try {
    const res = await Promise.race([
      geminiEmbedding.getEmbedding(prompt),
      new Promise((resolve) => setTimeout(() => resolve(null), EMBEDDING_TIMEOUT_MS)),
    ]);
    return res?.vector || null;
  } catch {
    return null;
  }
}

async function goalRecommendations(analysis, limit) {
  const topics = resolveStrictMoodTopics(await getTopics(), analysis);
  const candidates = await findSongsByMood(analysis, topics, topics, limit, {
    strictTopicOnly: true, fullPool: true, queryVector: null,
  });
  return selection.selector()(candidates, limit, analysis.energy);
}

async function findSongsByMood(
  analysis,
  matchedTopics,
  prioritizedTopics = [],
  limit = DEFAULT_PLAYLIST_SONGS,
  options = {}
) {
  const { strictTopicOnly = false, prompt = "" } = options;
  const matchedTopicIds = matchedTopics.map((topic) => topic._id);
  const prioritizedTopicIdSet = new Set(
    prioritizedTopics.map((topic) => topic?._id?.toString()).filter(Boolean)
  );
  const candidateLimit = Math.max(limit * MOOD_CANDIDATE_POOL_MULTIPLIER, MIN_MOOD_CANDIDATE_POOL);
  const expectedMoodTags = strictTopicOnly || !matchedTopicIds.length
    ? unique([analysis.mood, ...(MOOD_TAG_ALIASES[analysis.mood] || [])]) : [];

  const orConditions = [];
  if (matchedTopicIds.length > 0) {
    orConditions.push({ topicIds: { $in: matchedTopicIds } });
  }
  if (expectedMoodTags.length > 0) {
    orConditions.push({ "aiAnalysis.moodTags": { $in: expectedMoodTags } });
  }

  const queryFilter = { ...playable };
  // Apply the country constraint alongside the mood alternatives before limiting.
  if (options.vietnameseOnly) Object.assign(queryFilter, await vietnameseFilter());
  if (orConditions.length) queryFilter.$or = orConditions;
  if (options.exclude?.length) queryFilter._id = { $nin: options.exclude };
  if (options.artistId) queryFilter.artists = options.artistId;

  // Fetch bounded candidate pool without heavy lyrics; fetch embedding.values only for candidates
  const [candidatesRaw, queryVector] = await Promise.all([
    Song.find(queryFilter)
      .select("-lyrics")
      .select("+embedding.values")
      .populate("artists", "name avatar")
      .populate("topicIds", "name description")
      .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
      .limit(candidateLimit)
      .lean(),
    options.queryVector !== undefined ? Promise.resolve(options.queryVector) : fetchQueryEmbeddingSafe(prompt),
  ]);

  const candidates = filterExcluded(candidatesRaw, analysis);
  const scoredSongs = candidates.map((song) => {
    const { score, hasPriorityTopic } = scoreMoodCandidateSong(song, {
      analysis,
      matchedTopics,
      prioritizedTopicIdSet,
      strictTopicOnly,
      queryVector,
      userProfile: options.userProfile,
      recentProfile: options.recentProfile,
    });
    const { embedding, ...cleanSong } = song;
    return { ...cleanSong, _score: score, _hasPriorityTopic: hasPriorityTopic };
  });

  scoredSongs.sort((a, b) => {
    if (b._hasPriorityTopic !== a._hasPriorityTopic) {
      return b._hasPriorityTopic - a._hasPriorityTopic;
    }
    if (b._score !== a._score) return b._score - a._score;
    return (b.playCount || 0) - (a.playCount || 0);
  });

  const pool = options.fullPool ? scoredSongs : scoredSongs.slice(0, limit);
  return pool.map(({ _score, _hasPriorityTopic, ...song }) => song);
}

function fallbackAssistantText(matchStatus, songCount, source = "", prompt = "") {
  if (source === "artist_match" && songCount === 0) {
    return `Hiện tại MusicFlow chưa tìm thấy bài hát phù hợp với yêu cầu "${prompt}". Bạn thử nêu tên nghệ sĩ khác hoặc mô tả cảm xúc để mình tạo playlist cho bạn nhé!`;
  }
  if (matchStatus === "fallback" || songCount === 0) {
    return "Mình chưa tìm được bài phù hợp. Bạn có muốn thử một thể loại khác không?";
  }
  if (matchStatus === "partial") {
    return `Mình tìm được ${songCount} bài phù hợp. Bạn có muốn mở rộng tiêu chí để tìm thêm không?`;
  }
  return `Mình đã chọn xong ${songCount} bài hát hợp tâm trạng của bạn, bấm phát để nghe ngay nhé.`;
}

function buildPlaylistAssistantText({ djIntro = "", songs = [], matchStatus, source, prompt, analysis }) {
  const cleanIntro = typeof djIntro === "string" ? djIntro.replace(/[*#_`]/g, "").trim() : "";
  if (matchStatus !== "matched" || !songs.length) {
    return fallbackAssistantText(matchStatus, songs.length, source, prompt);
  }

  const topArtists = unique(songs.flatMap(artistNames)).slice(0, 3);
  const artistSummary = topArtists.length > 0 ? ` với các nghệ sĩ như ${topArtists.join(", ")}` : "";
  const description = analysis.wakeRequest ? "sôi động giúp bạn tỉnh táo hơn" : `hợp tâm trạng ${analysis.mood || "của bạn"}`;
  const secondSentence = `Mình đã tổng hợp ${songs.length} bài hát ${description}${artistSummary}, bấm phát để nghe ngay nhé.`;

  if (cleanIntro) {
    const normalizedIntro = /[.!?…]$/.test(cleanIntro) ? cleanIntro : `${cleanIntro}.`;
    return `${normalizedIntro} ${secondSentence}`;
  }

  return analysis.wakeRequest ? secondSentence : fallbackAssistantText(matchStatus, songs.length, source, prompt);
}

async function generatePlaylist({
  prompt,
  localOnly = false,
  mood,
  artistHint,
  count = null,
  djIntro = "",
  userId,
  conversationId,
}) {
  const requestedCount = count || aiIntent.extractRequestedCount(prompt) || aiIntent.extractRequestedCount(artistHint ? `${prompt} ${artistHint}` : prompt);
  const targetLimit = requestedCount && Number.isFinite(Number(requestedCount))
    ? Math.max(1, Math.min(Math.floor(Number(requestedCount)), MAX_PLAYLIST_SONGS_LIMIT))
    : DEFAULT_PLAYLIST_SONGS;

  const allTopics = await getTopics();
  const vietnameseOnly = requestsVietnamese(prompt);
  const mockPrompt = artistHint ? `${prompt} ${artistHint}` : prompt;
  const analysis = analyzeMood(prompt);
  if (!analysis.score && MOOD_TOPIC_MAP[mood] && !analysis.excludedMoods.includes(mood)) {
    analysis.mood = mood;
  }

  const promptTerms = extractPromptTerms(mockPrompt);
  const explicitTopics = findExplicitTopicsFromPrompt(allTopics, promptTerms);
  const strictMoodTopics = resolveStrictMoodTopics(allTopics, analysis);
  const hasMoodSignal = analysis.score > 0 || (!explicitTopics.length && mood === analysis.mood);
  const matchedTopics = hasMoodSignal
    ? strictMoodTopics
    : explicitTopics.length > 0
      ? explicitTopics
      : await findMatchedTopics(analysis, allTopics);

  const prioritizedTopics = rankTopicsByPromptTerms(matchedTopics, promptTerms);
  const plan = selection.journeyFor(prompt);
  // The transition word "đến" and the artist Đen both normalize to "den".
  const artistPrompt = plan
    ? normalizeText(prompt).replace(/\bden (?=vui|tich cuc|lac quan|chill|thu gian|nhe nhang)/g, "")
    : prompt;
  const matchedArtists = await findMatchedArtists(artistHint || artistPrompt);
  const rankedArtistMatches = rankArtistsByPrompt(matchedArtists, artistPrompt);
  const rankedArtists = rankedArtistMatches.map((item) => item.artist);
  const primaryArtist = rankedArtists[0] || null;
  const artistRequested = Boolean(artistHint) || hasStrongArtistSignal(artistPrompt, rankedArtistMatches)
    || /\b(ca si|artist|singer|nhac cua|bai cua)\b/.test(normalizeText(prompt));
  const artistOnly = artistRequested && !analysis.score && !plan;

  const personalize = userId && !artistOnly;
  const [preferences, userProfile, recentProfile] = await Promise.all([
    userId ? selection.preferences(userId) : {},
    personalize ? require("../../recommendation/personalization.service").getUserMusicProfile(userId) : null,
    personalize ? require("../../recommendation/adaptiveRecommendation.service").getRecentInterestProfile(userId) : null,
  ]);
  const choose = selection.selector(preferences, artistRequested);

  let songs = [];
  let journey = [];
  let complete = true;
  let topicIds = matchedTopics.map(topic => topic._id);
  if (artistRequested && !primaryArtist) {
    // A missing artist must not turn into an unrelated popular playlist.
    songs = [];
  } else if (plan) {
    const moods = unique(plan.stages.map(stage => stage[1]));
    const topics = moods.map(mood => resolveStrictMoodTopics(allTopics, { mood }));
    topicIds = [...new Map(topics.flat().map(t => [String(t._id), t._id])).values()];
    const pools = await Promise.all(moods.map(async (mood, i) => {
      const stage = analyzeMood(mood);
      stage.mood = mood;
      const tracks = await findSongsByMood(stage, topics[i], topics[i], targetLimit, {
        strictTopicOnly: true, userProfile, recentProfile, fullPool: true, queryVector: null, vietnameseOnly,
        artistId: artistRequested ? primaryArtist._id : null,
      });
      return [mood, tracks];
    }));
    ({ songs, journey, complete } = selection.buildJourney(plan, Object.fromEntries(pools), targetLimit, choose));
  } else if (artistOnly) {
    const candidates = await findSongsByArtists([primaryArtist], targetLimit * 5, [], vietnameseOnly);
    songs = choose(filterExcluded(candidates, analysis), targetLimit);
  } else {
    const candidates = await findSongsByMood(analysis, matchedTopics, prioritizedTopics, targetLimit, {
      vietnameseOnly,
      fullPool: true,
      queryVector: localOnly ? null : undefined,
      strictTopicOnly: hasMoodSignal, userProfile, recentProfile,
      prompt: analysis.wakeRequest ? "Nhạc sôi động, nhiều năng lượng để tỉnh táo" : mockPrompt,
      artistId: artistRequested ? primaryArtist._id : null,
    });
    songs = artistRequested || vietnameseOnly || !hasMoodSignal
      ? choose(candidates, targetLimit)
      : selectMoodMix(candidates, targetLimit, preferences, prompt);
  }
  const partial = !complete || songs.length < targetLimit;
  const matchStatus = !songs.length ? "fallback" : partial ? "partial" : "matched";
  const source = artistRequested ? "artist_match"
    : !songs.length ? "fallback" : partial ? "topic_partial" : "topic_match";
  const assistantText = journey.length
    ? `Mình chọn được ${songs.length} bài theo hành trình ${journey.map(s => s.label.toLowerCase()).join(" → ")}.`
    : buildPlaylistAssistantText({ djIntro, songs, matchStatus, source, prompt, analysis });

  const matchedArtistIds = rankedArtists.map((artist) => artist._id);

  const generatedTitle = analysis.wakeRequest ? "Sôi động để tỉnh táo" : primaryArtist
    ? `Tuyển tập ${primaryArtist.name}`
    : analysis.mood
      ? `Playlist Cảm Xúc: ${analysis.mood.charAt(0).toUpperCase() + analysis.mood.slice(1)}`
      : `Playlist MusicFlow - ${new Date().toLocaleDateString("vi-VN")}`;

  let playlist = await MoodPlaylist.create({
    conversationId,
    userId,
    title: plan?.title || generatedTitle,
    journey,
    description: assistantText,
    imageUrl: "",
    prompt,
    mood: analysis.mood,
    energy: analysis.energy,
    inputKeywords: analysis.keywords,
    matchedTopicIds: topicIds,
    vietnameseOnly,
    matchedArtistIds,
    matchStatus,
    source,
    songs: songs.map((song) => song._id),
    songSnapshots: createSongSnapshots(songs),
  });

  playlist = await MoodPlaylist.findById(playlist._id)
    .populate(populateSongs)
    .populate("matchedTopicIds", "name description")
    .populate("matchedArtistIds", "name avatar");

  return {
    playlist,
    songs,
    assistantText,
    matchStatus,
  };
}

module.exports = {
  selectMoodMix,
  isVietnamese,
  plainMoodRequest,
  DEFAULT_PLAYLIST_SONGS,
  MAX_PLAYLIST_SONGS_LIMIT,
  MOOD_TAG_ALIASES,
  analyzeMood,
  filterExcluded,
  goalRecommendations,
  scoreMoodCandidateSong,
  findSongsByMood,
  findMatchedArtists,
  findSongsByArtists,
  artistNames,
  createSongSnapshots,
  fallbackAssistantText,
  buildPlaylistAssistantText,
  generatePlaylist,
  resolveStrictMoodTopics,
  getTopics,
};
