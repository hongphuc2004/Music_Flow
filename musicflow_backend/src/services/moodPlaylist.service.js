const Song = require("../models/song.model");
const Topic = require("../models/topic.model");
const Artist = require("../models/artist.model");
const MoodPlaylist = require("../models/mood-playlist.model");
const { normalizeText, unique, escapeRegex, extractPromptTerms } = require("../utils/string.util");
const promptBuilder = require("../ai/promptBuilder.service");
const aiIntent = require("./aiIntent.service");
const geminiEmbedding = require("./geminiEmbedding.service");

const DEFAULT_PLAYLIST_SONGS = 15;
const MAX_PLAYLIST_SONGS_LIMIT = 50;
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

const NEGATION_PREFIX_PATTERN = "(?:khong|dung|tranh|bo|het|bot|not|no|without|avoid|never)";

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
    `(?:^|\\s)${NEGATION_PREFIX_PATTERN}(?:\\s+\\S+){0,3}\\s+${escapeRegex(normPhrase)}(?:\\s|$)`,
    "i"
  );
  return pattern.test(normalizedText);
}

function analyzeMood(prompt) {
  const input = normalizeText(prompt);
  let bestMood = "chill";
  let bestScore = 0;
  const matchedKeywords = [];
  const excludedMoods = [];
  const excludedKeywords = [];

  for (const [mood, data] of Object.entries(MOOD_TOPIC_MAP)) {
    let score = 0;
    let negatedHits = 0;

    if (hasPhrase(input, mood)) {
      if (isNegatedPhrase(input, mood)) {
        negatedHits += 1;
        excludedKeywords.push(mood);
      } else {
        score += 2;
      }
    }

    for (const keyword of data.keywords || []) {
      const normKw = normalizeText(keyword);
      if (!normKw || !hasPhrase(input, normKw)) continue;
      if (isNegatedPhrase(input, normKw)) {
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

  const words = input
    .split(" ")
    .filter((word) => word.length >= 3)
    .slice(0, 8);
  const mapped = MOOD_TOPIC_MAP[bestMood] || MOOD_TOPIC_MAP.chill;
  const lowEnergy = ["sad", "sleep", "chill", "focus"];
  const highEnergy = ["energetic", "party", "angry"];

  return {
    mood: bestMood,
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

function mergeTopicsInOrder(primaryTopics = [], secondaryTopics = []) {
  const seen = new Set();
  const merged = [];
  for (const topic of [...primaryTopics, ...secondaryTopics]) {
    const id = topic?._id?.toString();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(topic);
  }
  return merged;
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
    audioUrl: song.audioUrl || "",
    duration: song.duration || null,
  }));
}

async function findMatchedArtists(prompt) {
  const normalizedPrompt = normalizeText(prompt);
  const allArtists = await Artist.find({}).select("name avatar isVerified followersCount").lean();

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

  return allArtists.filter((artist) => {
    const artistName = normalizeText(artist.name);
    if (!artistName) return false;
    if (normalizedPrompt.includes(artistName)) return true;
    const artistNameTerms = artistName.split(" ").filter((w) => w.length >= 2);
    if (terms.length >= 2 && terms.every((term) => artistName.includes(term))) return true;
    const overlap = terms.filter((term) => artistNameTerms.includes(term)).length;
    if (terms.length >= 2 && overlap >= 2) return true;
    return artistNameTerms.length >= 2 && artistNameTerms.slice(0, 2).every((part) => normalizedPrompt.includes(part));
  });
}

async function findSongsByArtists(artists, limit = DEFAULT_PLAYLIST_SONGS) {
  if (!artists.length) return [];

  const query = Song.find({
    isPublic: true,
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

function extractArtistHintFromPrompt(prompt = "") {
  const normalized = normalizeText(prompt);
  const artistHint = normalized
    .replace(/\b(tao|cho|toi|minh|mot|1|playlist|nhac|bai|hat|luon|di|ve|theo|ca|si|artist|singer|nghe)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const terms = artistHint.split(" ").filter((w) => w.length >= 2);
  return { artistHint, terms };
}

async function findSongsByArtistHint(prompt = "", limit = DEFAULT_PLAYLIST_SONGS) {
  const { terms } = extractArtistHintFromPrompt(prompt);
  if (terms.length < 2) return [];

  const songs = await Song.find({ isPublic: true })
    .select("-lyrics")
    .populate("artists", "name avatar")
    .populate("topicIds", "name description")
    .sort({ playCount: -1, likeCount: -1 })
    .limit(120)
    .lean();

  return songs
    .map((song) => {
      const artistText = normalizeText(artistNames(song).join(" "));
      if (!artistText) return null;
      const overlap = terms.filter((t) => artistText.includes(t)).length;
      if (overlap < 2) return null;
      const score = overlap * 10 + Math.min((song.playCount || 0) / 100, 5) + Math.min((song.likeCount || 0) / 50, 4);
      return { song, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((item) => item.song);
}

function shouldPrioritizeArtistFlow(prompt = "") {
  const text = normalizeText(prompt);
  return (
    /\b(ca si|artist|singer|nhac cua|bai cua|ve)\b/.test(text) ||
    /\btheo\b/.test(text)
  );
}

function hasArtistHintTokens(prompt = "") {
  const { terms } = extractArtistHintFromPrompt(prompt);
  return terms.length >= 2;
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
      if (name && text.includes(name)) score += 10;
      for (const term of promptTerms) {
        if (nameTerms.includes(term)) score += 2;
        else if (name.includes(term)) score += 1;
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
      .every((part) => text.includes(part));

  return top.score >= 4 || text.includes(topName) || partialNameMatch;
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
    const adaptiveService = require("./adaptiveRecommendation.service");
    const recommendationService = require("./recommendation.service");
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
  if (!process.env.GEMINI_API_KEY || !prompt || !prompt.trim()) return null;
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
  const expectedMoodTags = MOOD_TAG_ALIASES[analysis.mood] || [];

  const orConditions = [];
  if (matchedTopicIds.length > 0) {
    orConditions.push({ topicIds: { $in: matchedTopicIds } });
  }
  if (expectedMoodTags.length > 0) {
    orConditions.push({ "aiAnalysis.moodTags": { $in: expectedMoodTags } });
  }

  const queryFilter = orConditions.length > 0
    ? { isPublic: true, $or: orConditions }
    : { isPublic: true };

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

  let candidates = candidatesRaw;
  if (candidates.length === 0 && orConditions.length > 0) {
    candidates = await Song.find({ isPublic: true })
      .select("-lyrics")
      .select("+embedding.values")
      .populate("artists", "name avatar")
      .populate("topicIds", "name description")
      .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
      .limit(30)
      .lean();
  }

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

  return scoredSongs.slice(0, limit).map(({ _score, _hasPriorityTopic, ...song }) => song);
}

async function findSongsByTopicsSequential(topics = [], limit = DEFAULT_PLAYLIST_SONGS, minTarget = DEFAULT_PLAYLIST_SONGS) {
  const orderedTopics = topics.filter(Boolean);
  if (!orderedTopics.length) return [];

  const targetCount = limit || minTarget;
  const chosen = [];
  const seenSongIds = new Set();

  for (const topic of orderedTopics) {
    if (chosen.length >= targetCount) break;
    const topicSongs = await Song.find({
      isPublic: true,
      topicIds: topic._id,
    })
      .select("-lyrics")
      .populate("artists", "name avatar")
      .populate("topicIds", "name description")
      .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
      .limit(targetCount)
      .lean();

    for (const song of topicSongs) {
      const songId = song?._id?.toString();
      if (!songId || seenSongIds.has(songId)) continue;
      seenSongIds.add(songId);
      chosen.push(song);
      if (chosen.length >= targetCount) break;
    }
  }

  return chosen.slice(0, limit);
}

function fallbackAssistantText(matchStatus, songCount, source = "", prompt = "") {
  if (source === "artist_match" && songCount === 0) {
    return `Hiện tại MusicFlow chưa tìm thấy bài hát phù hợp với yêu cầu "${prompt}". Bạn thử nêu tên nghệ sĩ khác hoặc mô tả cảm xúc để mình tạo playlist cho bạn nhé!`;
  }
  if (matchStatus === "fallback" || songCount === 0) {
    return "Chưa tìm thấy bài khớp hoàn toàn với tâm trạng bạn chọn, mình đã gợi ý danh sách nhạc phổ biến để bạn nghe thử trước nhé.";
  }
  if (matchStatus === "partial") {
    return `Mình đã tạo playlist gồm ${songCount} bài hát gần nhất với tâm trạng bạn đang tìm để bạn thưởng thức ngay.`;
  }
  return `Mình đã chọn xong ${songCount} bài hát hợp tâm trạng của bạn, bấm phát để nghe ngay nhé.`;
}

function buildPlaylistAssistantText({ djIntro = "", songs = [], matchStatus, source, prompt, analysis }) {
  const cleanIntro = typeof djIntro === "string" ? djIntro.replace(/[*#_`]/g, "").trim() : "";
  if (songs.length === 0) {
    return fallbackAssistantText(matchStatus, 0, source, prompt);
  }

  const topArtists = unique(songs.flatMap(artistNames)).slice(0, 3);
  const artistSummary = topArtists.length > 0 ? ` với các nghệ sĩ như ${topArtists.join(", ")}` : "";
  const secondSentence = `Mình đã tổng hợp ${songs.length} bài hát hợp tâm trạng ${analysis.mood || "của bạn"}${artistSummary}, bấm phát để nghe ngay nhé.`;

  if (cleanIntro) {
    const normalizedIntro = /[.!?…]$/.test(cleanIntro) ? cleanIntro : `${cleanIntro}.`;
    return `${normalizedIntro} ${secondSentence}`;
  }

  return fallbackAssistantText(matchStatus, songs.length, source, prompt);
}

async function generatePlaylist({
  prompt,
  mood,
  artistHint,
  count = null,
  djIntro = "",
  userId,
  conversationId,
}) {
  const requestedCount = count || aiIntent.extractRequestedCount(prompt) || aiIntent.extractRequestedCount(artistHint ? `${prompt} ${artistHint}` : prompt);
  const targetLimit = requestedCount
    ? Math.max(1, Math.min(Number(requestedCount), MAX_PLAYLIST_SONGS_LIMIT))
    : DEFAULT_PLAYLIST_SONGS;

  const allTopics = await Topic.find({}).lean();
  const mockPrompt = artistHint ? `${prompt} ${artistHint}` : prompt;
  const analysis = analyzeMood(mockPrompt);
  if (mood) {
    analysis.mood = mood;
  }

  const promptTerms = extractPromptTerms(mockPrompt);
  const explicitTopics = findExplicitTopicsFromPrompt(allTopics, promptTerms);
  const strictMoodTopics = resolveStrictMoodTopics(allTopics, analysis);
  const hasMoodSignal = analysis.score > 0;
  const matchedTopics = hasMoodSignal
    ? strictMoodTopics
    : explicitTopics.length > 0
      ? explicitTopics
      : await findMatchedTopics(analysis, allTopics);

  const orderedTopics = mergeTopicsInOrder(explicitTopics, matchedTopics);
  const prioritizedTopics = rankTopicsByPromptTerms(matchedTopics, promptTerms);
  const matchedArtists = await findMatchedArtists(mockPrompt);
  const rankedArtistMatches = rankArtistsByPrompt(matchedArtists, mockPrompt);
  const rankedArtists = rankedArtistMatches.map((item) => item.artist);
  const primaryArtist = rankedArtists[0] || null;
  const allowArtistFlow =
    shouldPrioritizeArtistFlow(mockPrompt) ||
    hasStrongArtistSignal(mockPrompt, rankedArtistMatches) ||
    hasArtistHintTokens(mockPrompt);

  let songs = [];
  let source = "topic_only";

  let userProfile = null;
  let recentProfile = null;
  if (userId) {
    const personalizationService = require("./personalization.service");
    const adaptiveService = require("./adaptiveRecommendation.service");
    [userProfile, recentProfile] = await Promise.all([
      personalizationService.getUserMusicProfile(userId),
      adaptiveService.getRecentInterestProfile(userId),
    ]);
  }

  if (allowArtistFlow && primaryArtist) {
    songs = await findSongsByArtists([primaryArtist], targetLimit);
    source = songs.length > 0 ? "artist_match" : "topic_only";
  }

  if (allowArtistFlow && songs.length === 0) {
    songs = await findSongsByArtistHint(mockPrompt, targetLimit);
    if (songs.length > 0) {
      source = "artist_match";
    }
  }

  if (!allowArtistFlow || songs.length === 0) {
    const moodSongs = await findSongsByMood(
      analysis,
      matchedTopics,
      prioritizedTopics,
      targetLimit,
      { strictTopicOnly: hasMoodSignal, userProfile, recentProfile, prompt: mockPrompt }
    );
    if (moodSongs.length > 0) {
      if (songs.length === 0) {
        songs = moodSongs;
        source = songs.length < targetLimit ? "topic_partial" : "topic_match";
      } else {
        const seen = new Set(songs.map((s) => s?._id?.toString()).filter(Boolean));
        for (const s of moodSongs) {
          const sid = s?._id?.toString();
          if (!sid || seen.has(sid)) continue;
          songs.push(s);
          seen.add(sid);
          if (songs.length >= targetLimit) break;
        }
        source = "artist_then_topic";
      }
    }
  }

  if (songs.length < targetLimit && orderedTopics.length > 0) {
    const topicSongs = await findSongsByTopicsSequential(
      orderedTopics,
      targetLimit,
      targetLimit
    );
    if (songs.length === 0) {
      songs = topicSongs;
      source = songs.length > 0 ? "topic_sequence" : "topic_only";
    } else if (topicSongs.length > 0) {
      const seen = new Set(songs.map((s) => s?._id?.toString()).filter(Boolean));
      for (const song of topicSongs) {
        const id = song?._id?.toString();
        if (!id || seen.has(id)) continue;
        songs.push(song);
        seen.add(id);
        if (songs.length >= targetLimit) break;
      }
      if (source === "artist_match") source = "artist_then_topic";
    }
  }

  if (songs.length < targetLimit) {
    const remainingNeeded = targetLimit - songs.length;
    const seenIds = new Set(songs.map((s) => s?._id?.toString()).filter(Boolean));
    const fillerSongs = await Song.find({
      isPublic: true,
      _id: { $nin: Array.from(seenIds) },
    })
      .select("-lyrics")
      .populate("artists", "name avatar")
      .populate("topicIds", "name description")
      .sort({ playCount: -1, likeCount: -1, createdAt: -1 })
      .limit(remainingNeeded)
      .lean();

    if (fillerSongs.length > 0) {
      songs.push(...fillerSongs);
    }
  }

  if (allowArtistFlow && songs.length === 0) {
    songs = [];
    source = "artist_match";
  }

  const matchStatus = songs.length === 0
    ? "fallback"
    : songs.length < targetLimit
      ? "partial"
      : "matched";

  // Single-turn text synthesis: reuse djIntro from Gemini's tool call instead of a 2nd Gemini API round-trip
  const assistantText = buildPlaylistAssistantText({
    djIntro,
    songs,
    matchStatus,
    source,
    prompt,
    analysis,
  });

  const matchedTopicIds = matchedTopics.map((topic) => topic._id);
  const matchedArtistIds = matchedArtists.map((artist) => artist._id);

  const dbSource = ["artist_match", "topic_match", "topic_partial", "fallback"].includes(source)
    ? source
    : (source === "topic_sequence" || source === "artist_then_topic")
      ? "topic_match"
      : "fallback";

  const generatedTitle = primaryArtist
    ? `Tuyển tập ${primaryArtist.name}`
    : analysis.mood
      ? `Playlist Cảm Xúc: ${analysis.mood.charAt(0).toUpperCase() + analysis.mood.slice(1)}`
      : `Playlist MusicFlow - ${new Date().toLocaleDateString("vi-VN")}`;

  let playlist = await MoodPlaylist.create({
    conversationId,
    userId,
    title: generatedTitle,
    description: assistantText,
    imageUrl: "",
    prompt,
    mood: analysis.mood,
    energy: analysis.energy,
    inputKeywords: analysis.keywords,
    matchedTopicIds,
    matchedArtistIds,
    matchStatus,
    source: dbSource,
    songs: songs.map((song) => song._id),
    songSnapshots: createSongSnapshots(songs),
  });

  playlist = await MoodPlaylist.findById(playlist._id)
    .populate({
      path: "songs",
      populate: [
        { path: "artists", select: "name avatar" },
        { path: "topicIds", select: "name description" },
      ],
    })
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
  DEFAULT_PLAYLIST_SONGS,
  MAX_PLAYLIST_SONGS_LIMIT,
  MOOD_TAG_ALIASES,
  analyzeMood,
  scoreMoodCandidateSong,
  findSongsByMood,
  findMatchedArtists,
  findSongsByArtists,
  artistNames,
  createSongSnapshots,
  fallbackAssistantText,
  buildPlaylistAssistantText,
  generatePlaylist,
};
