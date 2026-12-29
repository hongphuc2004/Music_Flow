const { GoogleGenerativeAI } = require("@google/generative-ai");
const { listenerPool, InferenceError, validate } = require("../providers/textPool.service");
const { domainRoute, checkPlan, coverRequest, infoOnly } = require("./listenerDomain");
const mongoose = require("mongoose");
const Song = require("../../../models/song.model");
const Topic = require("../../../models/topic.model");
const Artist = require("../../../models/artist.model");
const AssistantConversation = require("../../../models/assistant-conversation.model");
const AssistantMessage = require("../../../models/assistant-message.model");
const songHistory = require("./assistantSongHistory");
const User = require("../../../models/user.model");
const { normalizeText, unique, escapeRegex, extractPromptTerms } = require("../../../utils/string.util");
const {
  buildExternalMusicSearchLinks,
  findExternalMusicLinks,
} = require("../../search/externalMusicSearch.service");
const { executeAssistantToolCalls } = require("./assistantToolCalls.util");

const promptBuilder = require("../../../ai/promptBuilder.service");
const aiIntent = require("./aiIntent.service");
const { lyricSearchMiss } = require("./lyricSearchReply");
const { answerSongFact } = require("./songFacts");
const { journeyFor } = require("../mood/moodSelection.service");
const { parseEdit, editPlaylist } = require("../mood/moodEdit.service");
const { resolveList } = require("./listenerList");
const { routeListener, listeningGoal, songClueReply, askForSongClue, bareLyricCandidate } = require("./listenerRouting.service");
const { listenerScope, listenerRequest } = require("./listenerRequest");
const { recommendByMetadata } = require("../mood/metadataRecommendations");
const moodPlaylistService = require("../mood/moodPlaylist.service");

const {
  analyzeMood,
  findMatchedArtists,
  findSongsByArtists,
  artistNames,
} = moodPlaylistService;

function buildExternalSongNotFoundMessage(title, artist, links, noun = "bài") {
  const artistText = artist ? ` của ${artist}` : "";
  const directPlatforms = [...new Set(
    links.filter((link) => link.isDirectMatch).map((link) => link.platformName)
  )];
  const searchPlatforms = [...new Set(
    links.filter((link) => !link.isDirectMatch).map((link) => link.platformName)
  )];

  if (directPlatforms.length) {
    const directText = directPlatforms.join(" và ");
    const searchText = searchPlatforms.length
      ? ` Với ${searchPlatforms.join(" và ")}, mình chỉ có thể cung cấp link tìm kiếm.`
      : "";
    return `Hiện tại MusicFlow chưa có ${noun} "${title}"${artistText} trong hệ thống. Mình tìm thấy kết quả khớp tên bài trên ${directText}; liên kết bên dưới sẽ mở trực tiếp kết quả đó.${searchText} 🎵`;
  }

  const platformText = searchPlatforms.length
    ? searchPlatforms.join(" và ")
    : "các nền tảng nhạc khác";
  return `Hiện tại MusicFlow chưa có ${noun} "${title}"${artistText} trong hệ thống. Mình chưa xác minh được link bài cụ thể; bạn có thể tìm trên ${platformText} qua các liên kết bên dưới. 🎵`;
}

function isPlaylistIntent(prompt = "") {
  const text = normalizeText(prompt);
  const actionMatch = /(tao|goi y|de xuat|lam|build|recommend|play|phat|mo|tim|cho|can|muon|nghe)/.test(text);
  const entityMatch = /(playlist|danh sach|mix|mood|nhac|bai hat|bai|ca khuc|track|album)/.test(text);
  const moodAnalysis = analyzeMood(prompt);
  const hasMoodMatch = moodAnalysis.score > 0;

  const strongIntent = actionMatch && (entityMatch || hasMoodMatch);
  const explicitPlaylist = /(tao playlist|goi y playlist|de xuat playlist|play playlist|phat nhac|goi y|goi y bai|goi y nhac|cho toi nhung bai|bai vui|bai hat vui|nhung bai)/.test(text);

  return strongIntent || explicitPlaylist || (actionMatch && hasMoodMatch) || hasMoodMatch;
}

function buildPlaylistContextPrompt(currentPrompt = "", historyMessages = []) {
  const current = String(currentPrompt || "").trim();
  if (!current) return "";

  const normalizedCurrent = normalizeText(current);
  const needsContextCarry =
    /(tao|lam|goi y|de xuat).*(playlist)/.test(normalizedCurrent) ||
    isPlayIntent(normalizedCurrent);
  if (!needsContextCarry) return current;

  const recentUserHints = historyMessages
    .filter((m) => m?.role === "user" && typeof m.content === "string")
    .map((m) => m.content.trim())
    .filter(Boolean)
    .slice(-4)
    .reverse()
    .find((text) => {
      const n = normalizeText(text);
      return !isPlaylistIntent(n) && !isPlayIntent(n);
    });

  if (!recentUserHints) return current;
  return `${recentUserHints}. ${current}`;
}

function isPlayIntent(prompt = "") {
  const text = normalizeText(prompt);
  const hasPlayVerb = /\b(bat|phat|mo|nghe|play)\b/.test(text);
  const hasRandomKw = /\b(ngau nhien|random|1 bai|mot bai|bai nao|luon di)\b/.test(text);
  const isQuickPlay = /\b(bat|phat|mo)\s*(di|luon|len|nao|gio)\b/.test(text);
  return (hasPlayVerb && hasRandomKw) || isQuickPlay;
}

function phrasePattern(query) {
  const { toAccentInsensitivePattern } = require("../../../utils/string.util");
  const words = normalizeText(query).split(" ").filter(Boolean);
  if (!words.length) return null;
  const gap = "(?:[\\s,.;:!?…–—'’\"()_-]|\\[\\d{1,3}:\\d{2}(?:[.:]\\d+)?\\])+";
  return new RegExp(words.slice(0, 16).map(toAccentInsensitivePattern).join(gap), "i");
}

async function catalogRows(filter, limit = 0) {
  return Song.find({ ...songHistory.playable, ...filter })
    .select("title artists topicIds imageUrl audioUrl duration lyrics playCount likeCount")
    .populate(songHistory.populateSongs.populate)
    .sort({ playCount: -1, likeCount: -1 }).limit(limit).lean();
}

async function findByLyrics(snippet) {
  const pattern = phrasePattern(snippet);
  return pattern ? catalogRows({ lyrics: pattern }) : [];
}

// Allow one misremembered word only inside a single contiguous passage.
function approximateLyric(lyrics, words) {
  const tokens = lyrics.split(" ");
  for (let start = 0; start <= tokens.length - words.length; start++) {
    let errors = 0;
    for (let i = 0; i < words.length; i++) {
      if (tokens[start + i] !== words[i] && ++errors > 1) break;
    }
    if (errors === 1) return true;
  }
  return false;
}

// Keep the three result sets independent so popular songs by the artist
// cannot push a matching title or lyric out of the candidate window.
async function relatedSongs(query, artist, { lyricsFirst = false, additional = [], play = false, lyricRows } = {}) {
  const pattern = phrasePattern(query);
  if (!pattern) return null;
  const { extractCleanLyrics } = require("../../../utils/string.util");
  const key = normalizeText(query);
  const words = key.split(" ");
  const near = words.length >= 5 && words.length <= 16 && new Set(words).size >= 4;
  const ends = [phrasePattern(words.slice(0, 2).join(" ")), phrasePattern(words.slice(-2).join(" "))];
  const anchors = [pattern];
  if (!artist && words.length >= 3 && words.length <= 12) {
    anchors.push(...ends);
  }
  const names = await Artist.find({ name: artist ? phrasePattern(artist) : { $in: anchors } }).select("_id name").lean();
  const [titles, lyrics, byArtist, similar] = await Promise.all([
    catalogRows({ title: { $in: anchors } }),
    lyricRows ?? findByLyrics(query),
    names.length ? catalogRows({ artists: { $in: names.map(a => a._id) } }) : [],
    near && !lyricRows ? catalogRows({ lyrics: { $in: ends } }, 40) : [],
  ]);
  const contains = text => (" " + normalizeText(text) + " ").includes(" " + key + " ");
  const extraIds = new Set(additional.map(song => String(song._id)));
  const uniqueRows = new Map([...additional, ...titles, ...lyrics, ...byArtist, ...similar].map(row => [String(row._id), row]));
  const matches = [];
  for (const { lyrics: raw, ...song } of uniqueRows.values()) {
    const titleKey = normalizeText(song.title);
    const combined = !artist && artistNames(song).some(name => {
      const artistKey = normalizeText(name);
      return [titleKey + " " + artistKey, artistKey + " " + titleKey].includes(key);
    });
    const title = combined || contains(song.title);
    const text = normalizeText(extractCleanLyrics(raw || ""));
    const lyric = (" " + text + " ").includes(" " + key + " ");
    const close = !lyric && (extraIds.has(String(song._id)) || (near && approximateLyric(text, words)));
    const performer = combined || songMatchesArtist(song, artist || query);
    if (!title && !lyric && !performer && !close) continue;
    const fields = [title && "tên bài", performer && "nghệ sĩ", lyric && "lời bài hát", close && "gần đúng lời bài hát"].filter(Boolean);
    const exact = titleKey === key;
    const score = (exact ? 16 : title ? 4 : 0) + (lyric ? (lyricsFirst ? 32 : 2) : 0)
      + (performer ? 1 : 0) + (artist && performer && (title || lyric || close) ? 64 : 0);
    matches.push({ song, fields, exact, performer, lyric, title, close, score: score + (close ? 0.5 : 0) });
  }
  if (!matches.length) return null;
  matches.sort((a, b) => b.score - a.score);
  // When both criteria resolve, omit unrelated songs by the same performer.
  const both = m => m.performer && (m.title || m.lyric || m.close);
  const results = artist && matches.some(both) ? matches.filter(both) : matches;
  const songs = results.map(m => m.song);
  const primary = results.filter(m => (lyricsFirst ? m.lyric : m.exact) && (!artist || m.performer));
  const target = primary.length === 1 ? primary[0].song : null;
  const playing = play && target;
  const ambiguous = !lyricsFirst && primary.length > 1;
  const hint = artist ? `“${query}” và nghệ sĩ “${artist}”` : `“${query}”`;
  const lines = results.map(({ song, fields }, i) =>
    `${i + 1}. ${song.title} - ${artistNames(song).join(", ")} (khớp ${fields.join(", ")})`);
  const type = playing ? (lyricsFirst ? "play_song_by_lyrics" : "play_song")
    : ambiguous ? "song_disambiguation"
    : lyricsFirst && results.some(m => m.lyric) ? "search_lyrics_results"
    : target && songs.length === 1 ? "search_song" : "search_music";
  const intro = playing ? `Mình đang phát “${target.title}” của ${artistNames(target).join(", ")}.`
    : ambiguous ? `Mình tìm thấy nhiều bản “${query}”. Bạn muốn bản nào?`
    : `Mình tìm thấy ${songs.length} kết quả liên quan đến ${hint} trên MusicFlow.`;
  return {
    assistantText: `${intro}\n\n${lines.join("\n")}`,
    songs, playlist: null,
    clientActions: [playing
      ? { type: "PLAY_SONG", payload: { songId: target._id, song: target, songs: [target] } }
      : { type: "SHOW_SEARCH_RESULTS", payload: { query, songs } }],
    metadata: { type, query, songs, count: songs.length,
      ...(ambiguous && { candidateCount: primary.length }),
      ...(target && { songId: target._id, song: target }),
      matchReasons: Object.fromEntries(results.map(m => [String(m.song._id), m.fields.join(", ")])),
    },
  };
}

function extractSongTitleFromPrompt(prompt = "") {
  const text = normalizeText(prompt);
  const match = text.match(/\b(?:phat|bat|mo|cho nghe|nghe|play)\s+(?:bai\s+hat\s+|ca\s+khuc\s+|bai\s+|nhac\s+)?(.+)/i);
  if (match) {
    let title = match[1].trim();
    title = title.replace(/\s+(di|luon|gium|ho|voi|nhe|gap|nhanh)$/i, "").trim();
    return title;
  }
  return null;
}

async function findSongsByTitle(titleQuery, { exactOnly = false } = {}) {
  if (!titleQuery || titleQuery.length < 2) return [];

  const normalized = normalizeText(titleQuery);
  const terms = normalized.split(" ").filter((w) => w.length >= 2);
  if (!terms.length) return [];

  const filter = exactOnly ? { title: phrasePattern(titleQuery) } : {};
  const songs = await Song.find({ ...songHistory.playable, ...filter }, "-lyrics")
    .populate("artists", "name avatar")
    .populate("topicIds", "name description")
    .lean();

  const scored = songs
    .map((song) => {
      const titleNorm = normalizeText(song.title || "");
      let score = 0;
      if (titleNorm === normalized) score += 100;
      else if (exactOnly) return { song, score: 0 };
      else if (titleNorm.includes(normalized)) score += 60;
      else {
        const overlap = terms.filter((t) => titleNorm.includes(t)).length;
        if (overlap === terms.length) score += 40;
        else if (overlap > 0) score += overlap * 10;
      }
      if (score > 0) {
        score += Math.min((song.playCount || 0) / 200, 5);
      }
      return { song, score };
    })
    .filter((x) => exactOnly ? x.score >= 100 : x.score >= 10)
    .sort((a, b) => b.score - a.score);

  return scored.map((item) => item.song);
}

async function findSongByTitle(titleQuery, options = {}) {
  const songs = await findSongsByTitle(titleQuery, options);
  return songs?.[0] || null;
}

function splitSongTitleAndArtist(title, artist = null) {
  const cleanTitle = String(title || "").trim();
  if (artist || !cleanTitle) {
    return { title: cleanTitle, artist: artist || null };
  }

  const match = cleanTitle.match(/^(.+?)\s+(?:của|cua|by)\s+(.+)$/i);
  return match
    ? { title: match[1].trim(), artist: match[2].trim() }
    : { title: cleanTitle, artist: null };
}

function songMatchesArtist(song, requestedArtist) {
  const requested = normalizeText(requestedArtist || "");
  if (!requested) return true;

  return artistNames(song).some((name) => {
    const candidate = normalizeText(name);
    return candidate === requested ||
      candidate.startsWith(`${requested} `) ||
      candidate.endsWith(` ${requested}`) ||
      candidate.includes(` ${requested} `);
  });
}



function pickRandomSong(songs = []) {
  if (!songs.length) return null;
  const randomIndex = Math.floor(Math.random() * songs.length);
  return songs[randomIndex] || null;
}

// --- GEMINI INITIALIZATION & CANDIDATES ---

function extractRecentContextFromHistory(messages = []) {
  const context = {
    recentSongs: [],
    lastSong: null,
    lastPlaylistId: null,
    lastGenre: null,
    lastArtist: null,
  };

  if (!Array.isArray(messages) || messages.length === 0) return context;

  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!msg || !msg.metadata) continue;

    const meta = msg.metadata;

    if (meta.index == null && meta.songs?.length && !context.recentSongs.length) {
      context.recentSongs = meta.songs;
    }

    if (!context.lastSong) {
      context.lastSong = meta.song || meta.songs?.find(song => String(song._id) === String(meta.songId)) || null;
    }

    if (meta.genre && !context.lastGenre) {
      context.lastGenre = meta.genre;
    }

    if ((meta.artistId || meta.artist || meta.query) && !context.lastArtist && (meta.type === "search_artist" || meta.type === "play_song_artist")) {
      context.lastArtist = meta.artist || meta.query;
    }

    if (meta.playlistId && !context.lastPlaylistId) {
      context.lastPlaylistId = meta.playlistId;
    }
  }

  if (!context.lastSong && context.recentSongs.length > 0) {
    context.lastSong = context.recentSongs[0];
  }

  return context;
}

function resolveContextualReference(prompt = "", context = {}) {
  const text = normalizeText(prompt);

  // Check ordinal references: "bài đầu tiên", "bài 1", "bài thứ 1", "bài thứ nhất"
  const isFirst = /\b(bai\s+(dau\s+tien|1|thu\s+1|thu\s+nhat))\b/.test(text) || /\b(mo|phat)\s+(bai\s+dau|bai\s+1)\b/.test(text);
  if (isFirst && context.recentSongs && context.recentSongs.length > 0) {
    return { type: "song", song: context.recentSongs[0], index: 0 };
  }

  // "bài thứ 2", "bài 2", "bài hai", "bài thứ hai"
  const isSecond = /\b(bai\s+(2|thu\s+2|hai|thu\s+hai))\b/.test(text) || /\b(mo|phat)\s+(bai\s+2)\b/.test(text);
  if (isSecond && context.recentSongs && context.recentSongs.length > 1) {
    return { type: "song", song: context.recentSongs[1], index: 1 };
  }

  // "bài thứ 3", "bài 3", "bài ba", "bài thứ ba"
  const isThird = /\b(bai\s+(3|thu\s+3|ba|thu\s+ba))\b/.test(text);
  if (isThird && context.recentSongs && context.recentSongs.length > 2) {
    return { type: "song", song: context.recentSongs[2], index: 2 };
  }

  // Pronouns: "bài này", "nó", "mở nó đi", "phát nó", "bài đó"
  const isPronoun = /\b(mo|phat|nghe)\s+(no|cai\s+do|bai\s+do|bai\s+nay)\b/.test(text) || /\b(bai\s+nay|cai\s+nay|no)\b/.test(text);
  if (isPronoun) {
    if (context.lastSong && context.lastSong.title) {
      return { type: "song", song: context.lastSong };
    }
    if (context.recentSongs && context.recentSongs.length > 0) {
      return { type: "song", song: context.recentSongs[0] };
    }
  }

  // Affirmative confirmations: "có", "bật đi", "phát đi", "mở đi", "ừ", "ok", "được", "nghe đi", "phát luôn đi", "bật luôn đi"
  const isAffirmative = /\b(co|bat di|phat di|mo di|u|ok|duoc|nghe di|phat luon di|bat luon di|mo luon)\b/.test(text);
  if (isAffirmative) {
    if (context.lastSong && context.lastSong.title) {
      return { type: "song", song: context.lastSong };
    }
    if (context.recentSongs && context.recentSongs.length > 0) {
      return { type: "song", song: context.recentSongs[0] };
    }
  }

  return null;
}

function stripTrailingLyricsQuestion(text = "") {
  return String(text || "")
    .replace(/\s*(?:,?\s*(?:cậu|bạn|ai|bot|ad|mọi người)\s+(?:có\s+)?(?:tìm|biết|nhận ra|giúp|cho\s+(?:tôi|mình|em|anh)\s+hỏi).*)$/i, "")
    .replace(/\s*(?:,?\s*(?:tìm|cho\s+(?:tôi|mình|em|anh)\s+hỏi)\s+(?:được\s+)?(?:giúp|hộ)?\s*(?:tôi|mình|em|anh)?\s*(?:đó|đây)?\s*(?:là\s+bài|bài\s+gì|bài\s+nào|tên).*)$/i, "")
    .replace(/\s*(?:đó\s+là\s+bài\s+(?:gì|nào)(?:\s+không)?|là\s+bài\s+gì\s*(?:á|thế|vậy|không)?|là\s+bài\s+nào|tên\s+là\s+gì|tên\s+gì|thuộc\s+bài\s+(?:nào|gì)|hả\s+(?:bạn|cậu)|\?)\s*$/i, "")
    .replace(/[,.;:!?]+$/g, "")
    .trim();
}

function extractLyricsSnippet(prompt = "") {
  const text = prompt.trim();
  const quoteMatch = text.match(/["'“]([^"'”]+)["'”]/);
  if (quoteMatch && quoteMatch[1].trim().length > 2) {
    return stripTrailingLyricsQuestion(quoteMatch[1].trim()) || quoteMatch[1].trim();
  }

  if (text.includes(":")) {
    const afterColon = stripTrailingLyricsQuestion(text.split(":").slice(1).join(":").trim());
    if (afterColon.length > 2) {
      return afterColon;
    }
  }

  const cleaned = stripTrailingLyricsQuestion(
    text
      .replace(/^(tôi|mình|em|anh)?\s*(có\s+)?(nhớ|biết|nghe)?\s*(1|một)?\s*(đoạn|câu)?\s*(điệp khúc|lyrics|lyric|lời|lời bài hát|lời bài|giai điệu của bài hát|giai điệu bài hát|giai điệu)\s*(là|thế này|như này|sau|này)?\s*:?\s*/i, "")
      .replace(/^(bài gì|bài hát gì|bài nào|tìm bài|tìm bài hát|tìm bài có|có bài gì|có bài nào)?\s*(có|chứa|hát|lời)?\s*(câu|đoạn|điệp khúc|lời|lyrics|giai điệu)?\s*:?\s*/i, "")
      .replace(/^(lời bài hát có câu|lời có câu|câu hát là|đoạn hát là|đoạn lời là|điệp khúc là|giai điệu là)\s*:?\s*/i, "")
  );

  return cleaned || text;
}

function isLyricsSearchQuery(prompt = "") {
  const norm = normalizeText(prompt);
  return (
    /\b(lyrics|lyric|loi bai hat|loi bai|doan loi|cau hat|doan hat|diep khuc|loi co cau|cau hat la|nho mot doan|nho 1 doan|nho 1 diep khuc|nho mot diep khuc|bai gi co cau|bai nao co cau|bai hat co loi|bai hat co cau|tim bai theo loi|tim bai hat theo loi|giai dieu cua bai hat|giai dieu la|nhos giai dieu)\b/i.test(norm) ||
    /\b(la bai gi|thuoc bai nao|thuoc bai gi)\b/i.test(norm) ||
    /^(tim|kiem|tra)\s+theo\s+loi\b/i.test(norm)
  );
}


function cleanSearchQuery(prompt = "") {
  let text = prompt.trim();
  let cleaned = text
    .replace(/\b(tôi|mình|em|anh)?\s*(muốn|mún|mun|cần|hãy)?\s*(tìm|kiếm|cho tôi|mình muốn tìm|phát|bật|mở|nghe|có|cho nghe)\s*(1|một)?\s*(bài hát|bài|ca khúc|nhạc)?\s*(của|do)?\s*/gi, " ")
    .replace(/\b(bài hát đó của|bài đó của|bài của|ca khúc của|nhạc của|của)\b/gi, " ")
    .replace(/\b(và tên bài hát đó có từ|và tên bài có từ|tên bài hát đó có từ|tên bài có từ|tên bài hát là|tên bài là|tên bài hát đó|tên bài đó)\b/gi, " ")
    .replace(/\b(mà tôi|mà mình|mà em|tôi|mình|em)?\s*(chỉ nhớ được|chỉ nhớ là|chỉ nhớ mỗi|chỉ nhớ|nhớ được|nhớ là)\s*(từ|chữ|đoạn|câu)?\b/gi, " ")
    .replace(/\b(của tên bài hát đó thôi|của tên bài hát|trong tên bài hát|trong tên bài|của bài hát đó|trong bài hát đó|của bài đó|đó thôi|thôi|nha|nhé|đi|giúp mình|giúp tôi)\b/gi, " ")
    .replace(/\b(có chữ|có từ|tên là|tên|đoạn|chứa từ|chứa chữ|từ khóa|từ|chữ)\b/gi, " ")
    .replace(/\b(thì\s+)?(nghe|phát|bật|mở)\s*(bài\s+)?(nào|gì|sao|đây|nè|nào hay|gì hay)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || text;
}




function toGeminiRole(role) {

  return role === "model" ? "model" : "user";
}

function buildGeminiHistory(messages = []) {
  return messages
    .filter((m) => m && typeof m.content === "string" && m.content.trim())
    .map((m) => ({
      role: toGeminiRole(m.role),
      parts: [{ text: m.content.trim() }],
    }));
}

// System instructions built dynamically via PromptBuilder Service
function buildSystemInstruction(actorRole, options = {}) {
  return promptBuilder.buildSystemInstruction(actorRole, options);
}

// Define Tools (Function Declarations) dynamically for Gemini based on role
function getToolsForRole(actorRole) {
  const declarations = [
    {
      name: "search_music",
      description: "Tìm kiếm hoặc đề xuất âm nhạc theo bài hát, nghệ sĩ, thể loại / quốc gia (ví dụ: 'nhạc Trung' / 'Nhạc Hoa (C-Pop)', 'US-UK', 'V-Pop', 'Lofi', 'EDM', 'Sad', 'Chill'...), hoặc theo tâm trạng cảm xúc (buồn, chill, vui, tập trung...).",
      parameters: {
        type: "OBJECT",
        properties: {
          intent: {
            type: "STRING",
            description: "Ý định: 'SEARCH_SONG', 'SEARCH_ARTIST', 'SEARCH_GENRE', 'RECOMMEND_SONG', 'PLAY_MUSIC'",
            enum: ["SEARCH_SONG", "SEARCH_ARTIST", "SEARCH_GENRE", "RECOMMEND_SONG", "PLAY_MUSIC"],
          },
          songTitle: { type: "STRING", description: "Tên bài hát cần tìm (nếu có)." },
          artist: { type: "STRING", description: "Tên ca sĩ / nghệ sĩ (nếu có, ví dụ: 'Phi Nhung', 'Khánh Phương', 'Sơn Tùng M-TP')." },
          genre: { type: "STRING", description: "Thể loại hoặc quốc gia (nếu có, ví dụ: 'nhạc Trung', 'Nhạc Hoa (C-Pop)', 'US-UK', 'V-Pop', 'Lofi', 'EDM', 'Sad', 'Rock')." },
          mood: { type: "STRING", description: "Tâm trạng / cảm xúc (nếu có, ví dụ: 'sad', 'buồn', 'chill', 'vui')." },
          isLyrics: { type: "BOOLEAN", description: "True nếu người dùng đang tìm bài hát thông qua một câu hát, điệp khúc hoặc đoạn lời bài hát (lyrics)." },
          lyricsSnippet: { type: "STRING", description: "CHỈ trích chính xác câu hát/đoạn lời gốc mà người dùng nhớ; LOẠI BỎ hoàn toàn lời dẫn ('tôi nhớ 1 điệp khúc'), tên ca sĩ, và câu hỏi ('tìm giúp tôi bài gì', 'bài nào thế')." },
          query: { type: "STRING", description: "Từ khóa tóm tắt ngắn gọn để tìm kiếm." },
          action: {
            type: "STRING",
            description: "Hành động: 'search' nếu người dùng hỏi tìm tên bài hát hoặc muốn xem danh sách để chọn; CHỈ dùng 'play' khi người dùng yêu cầu phát/nghe ngay.",
            enum: ["play", "search"],
          },
        },
      },
    },


    {
      name: "play_song",
      description: "Phát bài hát bằng tiêu đề, ca sĩ, hoặc theo số thứ tự (index: 1 cho bài đầu tiên trong danh sách vừa được AI đề xuất ở lượt trước, 2 cho bài thứ 2...).",
      parameters: {
        type: "OBJECT",
        properties: {
          index: { type: "NUMBER", description: "Thứ tự bài hát trong kết quả vừa đề xuất ở lượt trước (1 cho bài đầu tiên)." },
          title: { type: "STRING", description: "Tên bài hát cần phát." },
          artist: { type: "STRING", description: "Tên ca sĩ (nếu có)." },
        },
      },
    },
    {
      name: "get_song_story",
      description: "Giải thích ý nghĩa, câu chuyện hoặc thông điệp của một bài hát cụ thể (hoặc bài đang phát / bài trong hội thoại).",
      parameters: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING", description: "Tên bài hát cần giải thích ý nghĩa." },
        },
      },
    },
    {
      name: "open_route",
      description: "Chuyển hướng người dùng đến màn hình chức năng cụ thể trên ứng dụng.",
      parameters: {
        type: "OBJECT",
        properties: {
          route: {
            type: "STRING",
            description: "Đường dẫn client cần mở.",
            enum: [
              "/client/home",
              "/client/discover",
              "/client/favorites",
              "/client/library",
              "/client/rankings",
              "/client/ai-mood",
              "/artist/dashboard",
              "/artist/songs",
              "/artist/analytics",
              "/artist/profile",
              "/admin/dashboard",
              "/admin/accounts",
              "/admin/songs",
              "/admin/topics",
              "/admin/playlists",
            ],
          },
        },
        required: ["route"],
      },
    },
    {
      name: "generate_image",
      description: "CHỈ DÙNG KHI người dùng có ý định trực tiếp yêu cầu tạo/vẽ/sinh HÌNH ẢNH hoặc ẢNH BÌA (ví dụ: 'vẽ cho tôi', 'tạo ảnh', 'generate image', 'tạo bức hình', 'vẽ tranh', 'thiết kế ảnh bìa'). KHÔNG ĐƯỢC CHỌN TOOL NÀY khi người dùng yêu cầu tạo playlist, đề xuất bài hát, tìm nhạc hoặc nghe nhạc.",
      parameters: {
        type: "OBJECT",
        properties: {
          prompt: { type: "STRING", description: "Mô tả chi tiết bằng tiếng Việt hoặc tiếng Anh về hình ảnh cần vẽ/tạo." },
          title: { type: "STRING", description: "Chủ đề hoặc tiêu đề ngắn gọn của bức ảnh." },
        },
        required: ["prompt"],
      },
    },
  ];

  // AI DJ (Mood Playlist) chỉ dành riêng cho User và Admin, KHÔNG cấp cho Artist
  if (actorRole !== "artist") {
    declarations.push({
      name: "create_mood_playlist",
      description: "Tạo danh sách phát nhạc (playlist) dựa trên cảm xúc, tâm trạng (sad, happy, chill, focus, energetic, romantic, sleep, party, angry), ca sĩ hoặc số lượng bài hát yêu cầu.",
      parameters: {
        type: "OBJECT",
        properties: {
          mood: {
            type: "STRING",
            description: "Tâm trạng hoặc cảm xúc của người dùng.",
            enum: ["sad", "happy", "chill", "focus", "energetic", "romantic", "sleep", "party", "angry"],
          },
          artist: { type: "STRING", description: "Tên ca sĩ chỉ định (nếu có)." },
          count: {
            type: "NUMBER",
            description: "Số lượng bài hát người dùng muốn có trong playlist (ví dụ: 10, tối đa 20 bài). Không bắt buộc; nếu người dùng không yêu cầu số lượng cụ thể thì để trống (hệ thống sẽ tự mặc định là 15 bài).",
          },
          empathyIntro: {
            type: "STRING",
            description: "Một câu tiếng Việt ngắn gọn, tự nhiên (không dùng markdown) đồng cảm với tâm trạng hoặc phản hồi trực tiếp yêu cầu của người dùng.",
          },
        },
        required: ["mood"],
      },
    });
  }

  if (actorRole === "artist") {
    declarations.push(
      {
        name: "get_artist_analytics",
        description: "Xem thống kê phân tích của chính ca sĩ hiện tại (lượt nghe, followers).",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "get_artist_songs",
        description: "Xem danh sách các bài hát đã tải lên của chính ca sĩ hiện tại.",
        parameters: { type: "OBJECT", properties: {} },
      }
    );
  } else if (actorRole === "admin") {
    declarations.push(
      {
        name: "get_system_stats",
        description: "Xem thống kê tổng quan toàn hệ thống (tổng số bài hát, người dùng, lượt nghe).",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "search_accounts",
        description: "Tìm kiếm các tài khoản người dùng trong hệ thống theo email hoặc role.",
        parameters: {
          type: "OBJECT",
          properties: {
            email: { type: "STRING", description: "Email của tài khoản cần tìm." },
            role: {
              type: "STRING",
              description: "Vai trò của tài khoản cần tìm.",
              enum: ["admin", "user", "artist"],
            },
          },
        },
      }
    );
  }

  return [{ functionDeclarations: declarations }];
}

// --- CORE SERVICE IMPLEMENTATION ---
class AssistantService {
  async executeSpecificSongSearch({
    title,
    artist = null,
    cleanPrompt,
    actorRole,
    actorId,
    conversationId,
    action = "search",
    mode = "chat",
  }) {
    let targetTitle = title;
    let requestedArtist = artist;
    const parsed = splitSongTitleAndArtist(title);
    if (parsed.artist && (!artist || normalizeText(artist) === normalizeText(parsed.artist))
        && !(await findSongsByTitle(title, { exactOnly: true })).length) {
      targetTitle = parsed.title;
      requestedArtist = parsed.artist;
    }
    const related = await relatedSongs(targetTitle, requestedArtist, { play: action === "play" });
    if (related) return related;
    const externalLinks = await findExternalMusicLinks(targetTitle, requestedArtist || "");
    const assistantText = mode === "voice"
      ? `Hiện tại mình chưa tìm thấy bài "${targetTitle}"${requestedArtist ? ` của ${requestedArtist}` : ""} trong hệ thống MusicFlow. 🎵`
      : buildExternalSongNotFoundMessage(targetTitle, requestedArtist, externalLinks);
    return {
      assistantText,
      clientActions: [],
      playlist: null,
      songs: [],
      metadata: {
        type: action === "play" ? "play_song_failed" : "search_song_failed",
        query: targetTitle,
        externalLinks,
      },
    };
  }

  /**
   * Centralized structured music action executor.
   * Handles 8 intents, executes database search, formats natural responses,
   * attaches clientActions, and maintains contextual memory.
   */
  async executeMusicAction(params = {}) {
    const intentData = params.intentData || params;
    const {
      actorRole,
      cleanPrompt,
      recentContext = {},
      actorId,
      conversationId,
      activeModelName = null,
      userTier = "basic",
      mode = "chat",
    } = params;
    let assistantText = "";
    let clientActions = [];
    let playlist = null;
    let songs = [];
    let metadata = {};

    const catalog = require("../../search/search.service");
    const searchSongs = options => catalog.searchSongs({ ...options, allowExternalEmbedding: !params.localOnly });
    const aiIntent = require("./aiIntent.service");

    if (actorRole === "user" && !params.lyricsSnippet && aiIntent.needsSongClue(cleanPrompt)) {
      return { assistantText: askForSongClue().reply, songs, playlist, clientActions,
        metadata: { type: "chat_only", domainDecision: "clarify" } };
    }
    if (params.clueReply || params.lyricRows) {
      const result = await relatedSongs(params.lyricsSnippet || params.songTitle, null, {
        lyricsFirst: true, lyricRows: params.lyricRows,
      });
      if (result) return result;
      return { assistantText: "Tôi chưa tìm thấy bài hát nào khớp với thông tin này trên MusicFlow. Bạn có nhớ thêm một câu hát hoặc tên ca sĩ không?",
        songs, playlist, clientActions, metadata: { type: "search_music_failed", query: params.songTitle } };
    }
    let intent = intentData.intent || params.intent || aiIntent.INTENTS.RECOMMEND_SONG;
    const identified = params.resolvedReference ? params.lyricsSnippet : aiIntent.identifyLyrics(cleanPrompt);
    const filters = !identified && !intentData.isLyrics && actorRole === "user" && aiIntent.recommendationFilters(cleanPrompt);
    if (filters) return recommendByMetadata(filters);
    let action = intentData.action || params.action || "search";
    const songTitle = intentData.songTitle || params.songTitle || null;
    let artist = intentData.artist || intentData.artistName || params.artist || params.artistName || null;
    let genre = intentData.genre || params.genre || null;
    const mood = intentData.mood || params.mood || null;
    const query = intentData.query || params.query || cleanPrompt;
    const index = intentData.index ?? params.index ?? params.targetIndex ?? null;
    const referenceType = intentData.referenceType || params.referenceType || params.followUpType || null;
    const isLyrics = intentData.isLyrics ?? params.isLyrics ?? false;
    const lyricsSnippet = intentData.lyricsSnippet || params.lyricsSnippet || null;
    const count = intentData.count || params.count || null;

    // A lyric may itself contain a genre, mood, artist name or command.
    if (identified || isLyrics || isLyricsSearchQuery(cleanPrompt)) {
      const llmSnippet = typeof lyricsSnippet === "string" ? lyricsSnippet.trim() : "";
      const snippet = identified || llmSnippet || stripTrailingLyricsQuestion(extractLyricsSnippet(cleanPrompt) || query);
      // Keep the existing near-match search for approximate recollections outside the local route.
      const remembered = /\bnho (?:1 |mot )?(?:doan |cau )?(?:diep khuc|lyrics?|loi)\b/.test(normalizeText(cleanPrompt));
      const strict = Boolean(params.localOnly || (identified && !remembered));
      let candidateSongs = strict ? []
        : (await searchSongs({ query: snippet, limit: 10 }))?.songs || [];

      // Fallback to MongoDB $text index if regex missed (e.g. user misremembered 1 word)
      if (!strict && candidateSongs.length === 0 && snippet.split(/\s+/).length >= 3) {
        try {
          candidateSongs = await Song.find(
            { ...songHistory.playable, $text: { $search: snippet } },
            { score: { $meta: "textScore" } }
          )
            .select("title artists topicIds imageUrl audioUrl duration lyrics playCount likeCount")
            .populate("artists", "name avatar")
            .populate("topicIds", "name description")
            .sort({ score: { $meta: "textScore" } })
            .limit(10)
            .lean();
        } catch {
          // Ignore if $text index is unavailable in mocked/test environments
        }
      }

      const { extractCleanLyrics } = require("../../../utils/string.util");
      const normSnippet = normalizeText(snippet);
      const snippetWords = unique(normSnippet.split(" ").filter((w) => w.length >= 2));
      const rawSnippetWords = normSnippet.split(" ").filter((w) => w.length >= 2);
      const normArtistHint = normalizeText(artist || "");

      const matchedSongs = candidateSongs
        .map((s) => {
          const normLyrics = normalizeText(extractCleanLyrics(s.lyrics || ""));
          if (!normLyrics || !normSnippet) return null;

          let matchScore = 0;
          if ((" " + normLyrics + " ").includes(" " + normSnippet + " ")) {
            matchScore += 100;
          } else if (!strict && rawSnippetWords.length >= 4 && snippetWords.length >= 3) {
            // Strict contiguous-window check: words must appear together in one tight window,
            // never scattered across different verses of an unrelated song.
            const lyricsWords = normLyrics.split(" ").filter(Boolean);
            const windowSize = rawSnippetWords.length + 2;
            let bestRatio = 0;
            let hasConsecutiveBigram = false;

            const bigrams = [];
            for (let i = 0; i < rawSnippetWords.length - 1; i++) {
              bigrams.push(`${rawSnippetWords[i]} ${rawSnippetWords[i + 1]}`);
            }

            for (let start = 0; start < lyricsWords.length; start++) {
              const slice = lyricsWords.slice(start, start + windowSize);
              const sliceSet = new Set(slice);
              const hits = snippetWords.filter((w) => sliceSet.has(w)).length;
              const ratio = hits / snippetWords.length;
              if (ratio > bestRatio) {
                bestRatio = ratio;
                const sliceText = slice.join(" ");
                hasConsecutiveBigram = bigrams.some((bg) => sliceText.includes(bg));
              }
              if (bestRatio === 1 && hasConsecutiveBigram) break;
            }

            if (bestRatio >= 0.85 && hasConsecutiveBigram) {
              matchScore += Math.round(bestRatio * 75);
            }
          }

          if (matchScore > 0 && normArtistHint) {
            const songArtistsNorm = normalizeText(artistNames(s).join(" "));
            if (songArtistsNorm.includes(normArtistHint)) matchScore += 25;
          }

          return matchScore > 0 ? { song: s, matchScore } : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.matchScore - a.matchScore)
        .map((item) => item.song);

      const wantsPlay = /^(?:phat|bat|mo|cho (?:toi |minh )?nghe|play)\b/.test(normalizeText(cleanPrompt));

      const related = await relatedSongs(snippet, artist, {
        lyricsFirst: true, additional: matchedSongs, play: wantsPlay,
      });
      if (related) return related;
      assistantText = await lyricSearchMiss({ prompt: cleanPrompt, snippet, artist, tier: params.wordingTier });
      metadata = {
        type: "search_lyrics_failed",
        query: snippet,
        externalLinks: buildExternalMusicSearchLinks(snippet, artist),
      };
      return { assistantText, clientActions, playlist, songs, metadata };
    }

    const explicitArtistQuery = aiIntent.extractExplicitArtistQuery(cleanPrompt);
    if (explicitArtistQuery && intent !== aiIntent.INTENTS.CREATE_PLAYLIST) {
      intent = aiIntent.INTENTS.SEARCH_ARTIST;
      artist = explicitArtistQuery;
      action = /\b(phat|bat|mo|play)\b/i.test(normalizeText(cleanPrompt)) ? "play" : "search";
    }

    // A specific existence query must never become a broad genre search.
    // This guard also validates Gemini tool arguments, because the model may
    // confuse a song title with a country/genre keyword.
    const specificExistenceTitle = (!params.localOnly || intent === aiIntent.INTENTS.SEARCH_SONG)
      ? aiIntent.extractSpecificSongExistenceTitle(cleanPrompt) : null;
    if (specificExistenceTitle || (songTitle && intent === aiIntent.INTENTS.SEARCH_SONG && !explicitArtistQuery)) {
      const specificAction = intent === aiIntent.INTENTS.PLAY_MUSIC || action === "play"
        ? "play"
        : "search";
      intent = aiIntent.INTENTS.SEARCH_SONG;
      const specificTitle = specificExistenceTitle || songTitle;
      return this.executeSpecificSongSearch({
        title: specificTitle,
        artist,
        cleanPrompt,
        actorRole,
        actorId,
        conversationId,
        action: specificAction,
        mode,
        userTier,
        activeModelName,
        recentContext,
      });
    }

    // Resolve the requested state before genre aliases or a provider's Sleep suggestion.
    if (actorRole === "user" && !artist && !index &&
        [aiIntent.INTENTS.RECOMMEND_SONG, aiIntent.INTENTS.SEARCH_GENRE, aiIntent.INTENTS.SEARCH_SONG].includes(intent)) {
      const goal = params.goal || listeningGoal(cleanPrompt);
      if (goal && (!songTitle || goal.wakeRequest)) {
        const limit = Math.min(20, aiIntent.extractRequestedCount(cleanPrompt) || 5);
        songs = await moodPlaylistService.goalRecommendations(goal, limit);
        const description = goal.wakeRequest ? "sôi động để giúp bạn tỉnh táo hơn" : ({
          happy: "vui tươi", chill: "thư giãn", sleep: "để dễ ngủ", focus: "để tập trung",
          energetic: "giàu năng lượng", sad: "nhạc buồn", romantic: "lãng mạn",
        }[goal.mood] || "phù hợp");
        const play = action === "play";
        assistantText = songs.length
          ? `Mình chọn được ${songs.length} bài ${description}. ${play ? "Mình sẽ phát bài đầu tiên nhé!" : "Bạn muốn nghe bài nào?"}`
          : `Mình chưa tìm được bài ${description} trong kho nhạc hiện tại.`;
        if (songs.length) clientActions.push(play
          ? { type: "PLAY_SONG", payload: { song: songs[0], songId: songs[0]._id, songs } }
          : { type: "SHOW_SEARCH_RESULTS", payload: { query: cleanPrompt, songs } });
        metadata = { type: "recommend_songs", mood: goal.mood, songs };
        return { assistantText, clientActions, playlist, songs, metadata };
      }
    }

    // Proactive Genre Resolution: If genre is not provided or if songTitle/query actually refers to a genre, resolve it
    if (!genre && intent !== aiIntent.INTENTS.SEARCH_ARTIST && !artist) {
      const resolvedGenre = aiIntent.resolveGenreFromPrompt(songTitle || query || cleanPrompt);
      if (resolvedGenre) {
        genre = resolvedGenre.topicName;
        if (intent === aiIntent.INTENTS.SEARCH_SONG || intent === aiIntent.INTENTS.RECOMMEND_SONG) {
          intent = aiIntent.INTENTS.SEARCH_GENRE;
        }
      }
    }

    // 1. FOLLOW_UP / ORDINAL / CONTEXTUAL REFERENCE
    if (intent === aiIntent.INTENTS.FOLLOW_UP || (referenceType && referenceType !== "none") || index) {
      if (index !== null || referenceType === "first" || referenceType === "ordinal") {
        const list = recentContext.recentSongs || [];
        const targetIdx = index === "last" ? list.length : index ?? 1;
        const fullSong = list[targetIdx - 1];
        if (fullSong) {
          const queue = params.fromHere ? list.slice(targetIdx - 1) : [fullSong];
          const artistList = artistNames(fullSong).join(", ");
          assistantText = `Được rồi, mình đang bật bài "${fullSong.title}"${artistList ? ` của ${artistList}` : ""} cho bạn thưởng thức nhé! 🎵`;
          clientActions.push({
            type: "PLAY_SONG",
            payload: { songId: fullSong._id, song: fullSong, songs: queue },
          });
          songs = [fullSong];
          metadata = { type: "play_song", songId: fullSong._id, song: fullSong, index: targetIdx };
          return { assistantText, clientActions, playlist, songs, metadata };
        } else {
          assistantText = list.length ? `Danh sách có ${list.length} bài. Bạn chọn từ 1 đến ${list.length} nhé.` : "Mình chưa có danh sách bài hát để chọn. Bạn muốn nghe nhạc gì?";
          metadata = { type: "follow_up_no_context" };
          return { assistantText, clientActions, playlist, songs, metadata };
        }
      }

      if (referenceType === "more") {
        const lastGenre = recentContext?.lastGenre;
        const lastArtist = recentContext?.lastSong?.artists?.[0];
        let moreSongs = [];
        if (lastGenre) {
          const res = await searchSongs({ query: lastGenre, genre: lastGenre, limit: 15 });
          moreSongs = res?.songs || [];
        } else if (lastArtist) {
          const artistDoc = await findMatchedArtists(typeof lastArtist === "object" ? lastArtist.name : lastArtist);
          if (artistDoc.length > 0) {
            moreSongs = await findSongsByArtists(artistDoc, 15);
          }
        } else {
          const res = await searchSongs({ query: cleanPrompt, limit: 10 });
          moreSongs = res?.songs || [];
        }

        const existingIds = new Set((recentContext?.recentSongs || []).map(s => String(s._id || s.songId)));
        const candidates = moreSongs.filter(s => !existingIds.has(String(s._id)));

        if (candidates.length > 0) {
          const titles = candidates.slice(0, 5).map((s, idx) => `${idx + 1}. ${s.title} - ${artistNames(s).join(", ")}`).join("\n");
          assistantText = `Dưới đây là một số bài hát tiếp theo dành cho bạn:\n\n${titles}\n\nBạn muốn nghe bài nào tiếp theo nhé? Bạn có thể bảo mình "phát bài đầu tiên" nhé! 🎵`;
          clientActions.push({
            type: "SHOW_SEARCH_RESULTS",
            payload: { query: "tiếp theo", songs: candidates },
          });
          songs = candidates;
          metadata = { type: "search_music", query: "more", songs: candidates };
          return { assistantText, clientActions, playlist, songs, metadata };
        } else {
          assistantText = `Đó là những ca khúc nổi bật nhất thuộc chủ đề này trong thư viện MusicFlow rồi. Bạn có muốn đổi sang một thể loại hay ca sĩ khác không? 🎵`;
          metadata = { type: "search_music_no_more" };
          return { assistantText, clientActions, playlist, songs, metadata };
        }
      }

      if (referenceType === "artist_ref") {
        const lastArtist = recentContext?.lastSong?.artists?.[0];
        const artistName = typeof lastArtist === "object" ? lastArtist.name : lastArtist;
        if (artistName) {
          const matched = await findMatchedArtists(artistName);
          const songsList = matched.length > 0 ? await findSongsByArtists(matched, 10) : [];
          if (songsList.length > 0) {
            const titles = songsList.slice(0, 5).map((s, idx) => `${idx + 1}. ${s.title}`).join("\n");
            assistantText = `Dưới đây là các ca khúc nổi bật khác của ca sĩ ${artistName}:\n\n${titles}\n\nBạn muốn nghe bài nào nhé? 🎵`;
            clientActions.push({
              type: "SHOW_SEARCH_RESULTS",
              payload: { query: artistName, songs: songsList },
            });
            songs = songsList;
            metadata = { type: "search_artist", artistId: matched[0]._id, songs: songsList };
            return { assistantText, clientActions, playlist, songs, metadata };
          }
        }
      }

      if (referenceType === "pronoun") {
        const targetSong = recentContext?.lastSong || recentContext?.recentSongs?.[0];
        if (targetSong) {
          const fullSong = targetSong;
          const artistList = artistNames(fullSong).join(", ");
          assistantText = `Được rồi, mình đang bật bài "${fullSong.title}"${artistList ? ` của ${artistList}` : ""} cho bạn nghe nhé! 🎵`;
          clientActions.push({
            type: "PLAY_SONG",
            payload: { songId: fullSong._id, song: fullSong, songs: [fullSong] },
          });
          songs = [fullSong];
          metadata = { type: "play_song", songId: fullSong._id, song: fullSong };
          return { assistantText, clientActions, playlist, songs, metadata };
        } else {
          assistantText = `Hiện tại mình chưa thấy bài hát nào trong cuộc trò chuyện trước đó để phát. Bạn muốn nghe bài hát hoặc thể loại gì nào? 🎵`;
          metadata = { type: "follow_up_no_context" };
          return { assistantText, clientActions, playlist, songs, metadata };
        }
      }
    }

    // 2. SEARCH_GENRE / COUNTRY RECOMMENDATIONS
    if (intent === aiIntent.INTENTS.SEARCH_GENRE || (genre && intent !== aiIntent.INTENTS.SEARCH_ARTIST && intent !== aiIntent.INTENTS.CREATE_PLAYLIST && intent !== aiIntent.INTENTS.PLAY_MUSIC)) {
      const resolved = aiIntent.resolveGenreFromPrompt(genre || cleanPrompt);
      const targetGenre = resolved ? resolved.topicName : (genre || cleanPrompt);
      const searchRes = await searchSongs({ query: targetGenre, genre: targetGenre, limit: 15 });
      const songsList = searchRes?.songs || [];

      if (songsList.length > 0) {
        if (action === "play" || mode === "voice") {
          const firstSong = songsList[0];
          const artistStr = artistNames(firstSong).join(", ");
          assistantText = `Đang phát các ca khúc ${targetGenre} nổi bật cho bạn nghe nhé! Mở đầu là bài "${firstSong.title}"${artistStr ? ` của ${artistStr}` : ""}. 🎵`;
          clientActions.push({
            type: "PLAY_SONG",
            payload: { songId: firstSong._id, song: firstSong, songs: songsList },
          });
          songs = [firstSong];
          metadata = { type: "play_song_genre", genre: targetGenre, songId: firstSong._id, songs: songsList };
        } else {
          const titles = songsList.slice(0, 5).map((s, idx) => `${idx + 1}. ${s.title} - ${artistNames(s).join(", ")}`).join("\n");
          assistantText = `Nếu bạn muốn nghe nhạc ${targetGenre}, thư viện MusicFlow có những bài hát rất nổi bật:\n\n${titles}\n\nBạn muốn nghe bài nào trong các bài này? Bạn chỉ cần bảo mình "phát bài đầu tiên" hoặc nói tên bài nhé! 🎵`;
          clientActions.push({
            type: "SHOW_SEARCH_RESULTS",
            payload: { query: targetGenre, songs: songsList },
          });
          songs = songsList;
          metadata = { type: "search_genre", genre: targetGenre, songs: songsList, count: songsList.length };
        }
        return { assistantText, clientActions, playlist, songs, metadata };
      } else {
        assistantText = mode === "voice"
          ? `Hiện tại trong thư viện MusicFlow chưa có ca khúc nào thuộc thể loại ${targetGenre}. Bạn có thể thử V-Pop, Lofi, EDM hoặc US-UK thay thế. 🎵`
          : `Hiện tại trong thư viện MusicFlow chưa có ca khúc nào thuộc thể loại ${targetGenre}. Mình chưa xác minh được kết quả có trên nền tảng khác hay không; bạn có thể thử tra cứu trên YouTube Music hoặc Spotify qua các liên kết bên dưới, hoặc khám phá V-Pop, Lofi, EDM và US-UK trên hệ thống. 🎵`;
        metadata = {
          type: "search_genre_empty",
          genre: targetGenre,
          externalLinks: buildExternalMusicSearchLinks(targetGenre),
        };
        return { assistantText, clientActions, playlist, songs, metadata };
      }
    }

    // 3. SEARCH_ARTIST (skip when searching by lyrics so artist acts as a ranking hint instead)
    if (!isLyrics && !isLyricsSearchQuery(cleanPrompt) && (intent === aiIntent.INTENTS.SEARCH_ARTIST || (artist && intent !== aiIntent.INTENTS.PLAY_MUSIC && intent !== aiIntent.INTENTS.CREATE_PLAYLIST))) {
      const targetArtist = artist || cleanPrompt;
      const matchedArtists = await findMatchedArtists(targetArtist);

      if (matchedArtists.length > 0) {
        const songsList = await findSongsByArtists(matchedArtists, 0);
        const artistNameStr = matchedArtists[0].name;

        if (songsList.length > 0) {
          if (action === "play") {
            const firstSong = songsList[0];
            const artistStr = artistNames(firstSong).join(", ");
            assistantText = `Đang phát các ca khúc của ca sĩ ${artistNameStr} cho bạn nhé! Mở đầu là bài "${firstSong.title}". 🎵`;
            clientActions.push({
              type: "PLAY_SONG",
              payload: { songId: firstSong._id, song: firstSong, songs: songsList },
            });
            songs = [firstSong];
            metadata = { type: "play_song_artist", artistId: matchedArtists[0]._id, songId: firstSong._id, songs: songsList, artist: artistNameStr };
          } else {
            const titles = songsList.map((s, idx) => `${idx + 1}. ${s.title}`).join("\n");
            assistantText = `Trong thư viện MusicFlow hiện có ${songsList.length} ca khúc của ca sĩ ${artistNameStr}:\n\n${titles}\n\nBạn muốn nghe bài nào trong các bài này? Bạn có thể bảo mình "phát bài đầu tiên" hoặc nói tên bài nhé! 🎵`;
            clientActions.push({
              type: "SHOW_SEARCH_RESULTS",
              payload: { query: artistNameStr, songs: songsList },
            });
            songs = songsList;
            metadata = { type: "search_artist", artistId: matchedArtists[0]._id, songs: songsList, count: songsList.length, artist: artistNameStr };
          }
          return { assistantText, clientActions, playlist, songs, metadata };
        } else {
          const related = await relatedSongs(targetArtist);
          if (related) return related;
          assistantText = `Ca sĩ ${artistNameStr} đã có thông tin trên MusicFlow nhưng hiện tại chưa có bài hát nào được tải lên. Bạn có thể thử tìm kiếm một nghệ sĩ khác nhé! 🎵`;
          metadata = {
            type: "artist_no_songs",
            artistId: matchedArtists[0]._id,
            artist: artistNameStr,
            externalLinks: buildExternalMusicSearchLinks("", artistNameStr),
          };
          return { assistantText, clientActions, playlist, songs, metadata };
        }
      } else {
        const related = await relatedSongs(targetArtist);
        if (related) return related;
        const sampleArtists = await Artist.find({}).limit(3).select("name").lean();
        const sampleStr = sampleArtists.map(a => a.name).join(", ");
        assistantText = mode === "voice"
          ? `Hiện tại trong thư viện MusicFlow chưa có bài hát nào của ca sĩ ${targetArtist}.${sampleStr ? ` Bạn có thể thử các nghệ sĩ đang có trên hệ thống như ${sampleStr}.` : ""} 🎵`
          : `Hiện tại trong thư viện MusicFlow chưa có bài hát nào của ca sĩ ${targetArtist}. Mình chưa xác minh được kết quả có trên nền tảng khác hay không; bạn có thể thử tra cứu trên YouTube Music hoặc Spotify qua các liên kết bên dưới${sampleStr ? `, hoặc khám phá các nghệ sĩ đang có trên hệ thống như ${sampleStr}` : ""}. 🎵`;
        metadata = {
          type: "artist_not_found",
          query: targetArtist,
          externalLinks: buildExternalMusicSearchLinks("", targetArtist),
        };
        return { assistantText, clientActions, playlist, songs, metadata };
      }
    }

    if (intent === aiIntent.INTENTS.PLAY_MUSIC) {
      return this.executeSpecificSongSearch({
        title: songTitle || cleanSearchQuery(cleanPrompt) || cleanPrompt, artist, action: "play", mode,
      });
    }

    // 5. RECOMMEND_SONG / CREATE_PLAYLIST
    if (intent === aiIntent.INTENTS.CREATE_PLAYLIST || intent === aiIntent.INTENTS.RECOMMEND_SONG) {
      if (intent === aiIntent.INTENTS.CREATE_PLAYLIST) {
        if (actorRole === "artist") {
          assistantText = "Tính năng tạo danh sách phát (AI DJ) chỉ dành riêng cho tài khoản người nghe. Với vai trò Nghệ sĩ, bạn có thể yêu cầu mình phân tích số liệu bài hát, gợi ý ý tưởng sáng tác, hoặc tra cứu thông tin trong Studio nhé! 🎨";
          metadata = { type: "artist_forbidden_ai_dj" };
          return { assistantText, clientActions, playlist, songs, metadata };
        }

        const analysis = analyzeMood(cleanPrompt);
        const reqCount = count || aiIntent.extractRequestedCount(cleanPrompt);
        const resObj = await this.generatePlaylistInternal({
          prompt: cleanPrompt,
          mood,
          artistHint: artist || explicitArtistQuery,
          localOnly: params.localOnly,
          count: reqCount,
          userId: actorId,
          conversationId,
          activeModelName,
          userTier,
        });

        playlist = resObj.playlist;
        songs = resObj.songs;
        assistantText = resObj.assistantText;
        if (songs.length) clientActions.push({
          type: "LOAD_PLAYLIST",
          payload: { playlistId: playlist._id, playlist, songs },
        });
        metadata = {
          type: "create_mood_playlist",
          playlistId: playlist._id,
          mood: playlist.mood || mood || analysis.mood,
          matchStatus: resObj.matchStatus,
          songs: songs,
        };
        return { assistantText, clientActions, playlist, songs, metadata };
      }

      // RECOMMEND_SONG by mood / vibe
      const analysis = analyzeMood(cleanPrompt);
      const targetMood = analysis.wakeRequest ? analysis.mood : mood || analysis.mood;
      const searchRes = await searchSongs({
        query: analysis.wakeRequest ? "nhạc sôi động" : targetMood === "sad" ? "nhạc buồn" : (targetMood === "chill" ? "chill" : cleanPrompt),
        limit: 10,
      });
      const songsList = moodPlaylistService.filterExcluded(searchRes?.songs || [], analysis);

      if (songsList.length > 0) {
        const moodDesc = targetMood === "sad" ? "nhẹ nhàng, lắng đọng" : (targetMood === "chill" ? "thư giãn, chill nhẹ" : "phù hợp");
        const titles = songsList.slice(0, 5).map((s, idx) => `${idx + 1}. ${s.title} - ${artistNames(s).join(", ")}`).join("\n");
        assistantText = `Dưới đây là một số ca khúc ${moodDesc} với tâm trạng của bạn:\n\n${titles}\n\nBạn muốn nghe bài nào? Bạn có thể bảo mình "phát bài đầu tiên" nhé! 🎵`;
        clientActions.push({
          type: "SHOW_SEARCH_RESULTS",
          payload: { query: cleanPrompt, songs: songsList },
        });
        songs = songsList;
        metadata = { type: "recommend_songs", mood: targetMood, songs: songsList };
        return { assistantText, clientActions, playlist, songs, metadata };
      }
    }

    return this.executeSpecificSongSearch({ title: songTitle || query || cleanPrompt, artist, action, mode });
  }

  /**
   * Main entry point to process a message
   */
  async processMessage(input) {
    const { executeOnce } = require("./assistantRequest");
    return executeOnce(input, () => this.processTurn(input));
  }

  async processTurn({
    prompt,
    sourcePlaylistId,
    targetSongId,
    conversationId,
    actorId,
    actorType,
    actorRole,
    scope = "global",
    preferredModel = null,
    mode = "chat",
  }) {
    const rawPrompt = typeof prompt === "string" ? prompt.trim() : "";
    const inferenceDeadline = Date.now() + 20000;
    const cleanPrompt = aiIntent.cleanText(rawPrompt) || rawPrompt;
    if (!cleanPrompt) {
      throw new Error("Prompt is empty");
    }

    const edit = actorRole === "user" ? parseEdit(rawPrompt, Boolean(conversationId)) : null;
    if ((sourcePlaylistId || targetSongId) && (!edit || !mongoose.isObjectIdOrHexString(sourcePlaylistId)
        || !mongoose.isObjectIdOrHexString(conversationId)
        || (targetSongId && (edit.kind !== "replace" || !mongoose.isObjectIdOrHexString(targetSongId))))) {
      throw Object.assign(new Error("Yêu cầu chỉnh playlist không hợp lệ."), { status: 400 });
    }
    if (targetSongId) edit.songId = targetSongId;
    const quota = require("./aiQuota.service");
    let route = actorRole === "user"
      ? domainRoute(rawPrompt, edit ? { kind: "edit" } : routeListener(cleanPrompt), Boolean(conversationId))
      : { kind: actorRole !== "artist" && journeyFor(cleanPrompt) ? "local" : "auto" };
    const existingChat = conversationId && mongoose.Types.ObjectId.isValid(conversationId);
    let conversation = existingChat
      ? await AssistantConversation.findOne({ _id: conversationId, actorId, actorType, scope })
      : null;
    if (route.songFact?.previous) {
      const last = conversation && await AssistantMessage.findOne({ conversationId: conversation._id, role: "model" })
        .sort({ createdAt: -1, _id: -1 }).select("metadata").lean();
      const ids = last?.metadata?.songs || [];
      const id = last?.metadata?.song?._id || (ids.length === 1 && ids[0]._id);
      if (id) route.songFact.id = id;
      else route = { kind: "clarify", needsSongTitle: route.songFact.field, reply: "Bạn muốn hỏi về bài hát nào? Cho tôi biết tên bài nhé." };
    }
    if (conversation && !route.songSearch && !route.needsSongTitle && (["auto", "clarify", "enrich"].includes(route.kind) ||
        (route.kind === "gemini" && /^(?:bai hat|ca khuc) (?:co )?ten /.test(normalizeText(rawPrompt))))) {
      const [previous] = await AssistantMessage.find({ conversationId: conversation._id, role: "user" })
        .sort({ createdAt: -1, _id: -1 }).limit(1).lean();
      if (previous?.metadata?.pendingSongFact) {
        const title = songClueReply(rawPrompt)?.songTitle;
        if (title) route = { kind: "local", songFact: { field: previous.metadata.pendingSongFact, title } };
      } else if (previous?.metadata?.awaitingSongClue) {
        const next = songClueReply(rawPrompt);
        if (next) route = { ...next, clueReply: Boolean(next.songTitle) };
      }
    }
    const refersToLyric = route.songSearch && aiIntent.referencesPreviousLyric(cleanPrompt);
    if (refersToLyric) {
      route.reply = "Bạn gửi lại câu hát đó giúp tôi nhé. Tôi sẽ tìm bài hát theo phần lời bạn nhớ.";
    }
    if (route.songSearch && conversation) {
      // Only inspect adjacent user turns from this actor's current conversation.
      const turns = await AssistantMessage.find({ conversationId: conversation._id, role: "user" })
        .sort({ createdAt: -1, _id: -1 }).limit(3).lean();
      for (const turn of turns) {
        const unresolved = turn.metadata?.domainDecision === "clarify";
        if (!unresolved && !refersToLyric) break;
        const prior = domainRoute(turn.content, routeListener(turn.content), true);
        if (prior.songSearch && unresolved) continue;
        if (turn.metadata?.domainDecision === "outside" || prior.kind === "outside") break;
        const fragment = prior.isLyrics ? prior.lyricsSnippet
          : bareLyricCandidate(turn.content, prior, refersToLyric ? 2 : 4);
        if (fragment) {
          route = { kind: "local", intent: aiIntent.INTENTS.SEARCH_SONG,
            isLyrics: true, lyricsSnippet: fragment, resolvedReference: true };
        }
        break;
      }
    }
    const snippet = actorRole === "user" && !route.needsSongTitle && bareLyricCandidate(rawPrompt, route);
    if (snippet) {
      const { extractCleanLyrics } = require("../../../utils/string.util");
      const phrase = " " + normalizeText(snippet) + " ";
      // Verify whole words and the entire excerpt, even beyond the 16-word Mongo prefilter.
      const lyricRows = (await findByLyrics(snippet)).filter(song =>
        (" " + normalizeText(extractCleanLyrics(song.lyrics)) + " ").includes(phrase));
      if (lyricRows.length) {
        route = { kind: "local", intent: aiIntent.INTENTS.SEARCH_SONG, isLyrics: true, lyricsSnippet: snippet, lyricRows };
      }
    }
    const free = ["social", "control", "playIndex", "showList", "clarify", "outside"].includes(route.kind);
    let domainDecision = ["outside", "clarify"].includes(route.kind) ? route.kind : null;
    const reservation = free ? null : await quota.reserve(actorId, actorRole);
    let consumed = false;
    let inferenceFailed = false;
    try {
      // 1. Resolve or Create Conversation
      if (edit && conversationId && !conversation) {
        throw Object.assign(new Error("Không tìm thấy cuộc trò chuyện."), { status: 404 });
      }
      if (!conversation) {
        conversation = await AssistantConversation.create({
          actorId,
          actorType,
          actorRole,
          scope,
          title: scope === "mood" ? `Mood: ${cleanPrompt.slice(0, 32)}` : `Hội thoại: ${cleanPrompt.slice(0, 32)}`,
          lastMessage: cleanPrompt,
        });
      }

      // 2. Parallelize history, user tier/profile, and prompt orchestration (no sequential waterfall)
      const aiQuotaService = require("./aiQuota.service");
      const personalizationService = require("../../recommendation/personalization.service");
      const aiOrchestrator = require("./aiOrchestrator.service");

      const usePool = actorRole === "user" && process.env.AI_TEXT_POOL_ENABLED === "true";
      const useAssistantAI = (usePool || Boolean(process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY_PRO)) && ["auto", "gemini", "enrich"].includes(route.kind);
      const toolScope = actorRole === "user" && useAssistantAI ? listenerScope(cleanPrompt) : null;
      const useOrchestrator = !toolScope && !usePool && useAssistantAI && route.kind !== "gemini";
      const fastPath = actorRole === "user" && (free || ["local", "edit", "cover"].includes(route.kind));
      const [recentRaw, actorDoc, userProfile, orchestration] = await Promise.all([
        fastPath ? [] : AssistantMessage.find({
          conversationId: conversation._id,
          "metadata.domainDecision": { $exists: false },
        })
          .sort({ createdAt: -1, _id: -1 })
          .limit(12)
          .lean(),
        fastPath ? null : actorType === "User" && actorId
          ? User.findById(actorId).populate("premiumPlan").lean()
          : actorType === "Artist" && actorId
          ? Artist.findById(actorId).lean()
          : Promise.resolve(null),
        !toolScope && !fastPath && actorType === "User" && actorId
          ? personalizationService.getUserMusicProfile(actorId)
          : Promise.resolve(null),
        useOrchestrator
          ? aiOrchestrator.processUserRequest({ userPrompt: cleanPrompt, forceEnrich: route.kind === "enrich" })
          : Promise.resolve(null),
      ]);

      const recentMessages = recentRaw.reverse();
      await songHistory.refresh(recentMessages, actorRole === "artist" ? actorId : null);
      const recentContext = extractRecentContextFromHistory(recentMessages);
      if (["playIndex", "showList"].includes(route.kind) && conversationId) {
        const list = await resolveList({ userId: actorId, conversationId: conversation._id });
        recentContext.recentSongs = list?.songs || [];
      }

      let assistantText = "";
      let clientActions = [];
      let playlist = null;
      let songs = [];
      let metadata = {};

      let userTier = "basic";
      if (actorType === "User" && actorDoc) {
        userTier = aiQuotaService.getUserTier(actorDoc);
      } else if (actorType === "Artist" && actorDoc) {
        const isPro = Boolean(actorDoc.isPro && actorDoc.proExpiry && new Date(actorDoc.proExpiry) > new Date());
        userTier = isPro ? "premium" : "basic";
      }

      // Prepare context summary string
      let contextMemorySummary = "";
      if (recentContext.recentSongs.length > 0) {
        const songListStr = recentContext.recentSongs
          .map((s, idx) => `${idx + 1}. ${s.title}${s.artists?.length ? ` (${s.artists.map(a => a.name || a).join(", ")})` : ""}`)
          .join(", ");
        contextMemorySummary += `[Context Memory - Recent Results: ${songListStr}] `;
      }
      if (recentContext.lastSong?.title) {
        contextMemorySummary += `[Context Memory - Current Song/Item: ${recentContext.lastSong.title}] `;
      }

      if (route.kind === "cover") {
        const image = await require("../providers/imageGenerator.service").generateImage({
          prompt: rawPrompt, title: "Ảnh bìa playlist",
        }).catch(error => {
          if (["COVER_PROVIDER_LIMIT", "COVER_STORAGE", "COVER_UNAVAILABLE"].includes(error.code)) throw error;
          throw Object.assign(new Error("Dịch vụ tạo ảnh bìa đang gặp sự cố. Bạn thử lại sau ít phút nhé."), {
            status: 503, code: "COVER_UNAVAILABLE",
          });
        });
        const { imageUrl, title, provider, enrichedPrompt } = image;
        if (!imageUrl) throw Object.assign(new Error("Không nhận được ảnh bìa từ dịch vụ tạo ảnh. Bạn thử lại sau ít phút nhé."), {
          status: 502, code: "COVER_EMPTY",
        });
        assistantText = "Mình đã tạo ảnh bìa playlist cho bạn.";
        clientActions.push({ type: "SHOW_IMAGE", payload: { imageUrl, prompt: rawPrompt, title } });
        metadata = { type: "generate_image", imageUrl, prompt: rawPrompt, title, provider, enrichedPrompt };
      } else if (route.kind === "showList") {
        // Voice clients autoplay song payloads. A read-only recap is text only.
        assistantText = recentContext.recentSongs.map((song, i) =>
          `${i + 1}. ${song.title} — ${artistNames(song).join(", ")}`).join("\n") || "Chưa có danh sách nào trong cuộc trò chuyện này.";
        metadata = { type: "list_recap" };
      } else if (route.kind === "edit") {
        const result = await editPlaylist({ userId: actorId, conversationId: conversation._id, sourcePlaylistId, edit });
        assistantText = result.assistantText;
        playlist = result.playlist || null;
        songs = result.songs || [];
        metadata = playlist ? { type: "create_mood_playlist", playlistId: playlist._id, songs } : { type: "playlist_unchanged" };
      } else if (domainDecision) {
        assistantText = route.reply;
        metadata = { type: "chat_only" };
      } else if (route.kind === "social") {
        assistantText = /^(cam on|thanks?|thank you)/.test(normalizeText(cleanPrompt))
          ? "Không có gì nhé! Chúc bạn nghe nhạc vui vẻ."
          : "Chào bạn! Hôm nay bạn muốn nghe nhạc gì?";
        metadata = { type: "chat_only" };
      } else if (route.kind === "control") {
        assistantText = route.reply;
        clientActions.push({ type: "PLAYER_CONTROL", payload: { command: route.control } });
        metadata = { type: "player_control", command: route.control };
      } else if (route.songFact) {
        const fact = route.songFact;
        const filter = fact.id ? { _id: fact.id } : { title: phrasePattern(fact.title) };
        const candidates = await Song.find({ ...songHistory.playable, ...filter })
          .select("title artists topicIds imageUrl audioUrl duration playCount likeCount isPremium")
          .populate(songHistory.populateSongs.populate).lean();
        const titleKey = normalizeText(fact.title || "");
        const matches = fact.id ? candidates : candidates.filter(song => normalizeText(song.title) === titleKey);
        ({ assistantText, songs, metadata, clientActions } = answerSongFact(fact, matches));
      } else if (route.kind === "local" || route.kind === "playIndex") {
        const result = await this.executeMusicAction({
          intent: route.intent || aiIntent.INTENTS.CREATE_PLAYLIST,
          isLyrics: route.isLyrics, lyricsSnippet: route.lyricsSnippet, songTitle: route.songTitle,
          resolvedReference: route.resolvedReference,
          clueReply: route.clueReply, lyricRows: route.lyricRows,
          wordingTier: usePool && route.isLyrics ? userTier : null,
          index: route.index, fromHere: route.fromHere, goal: route.goal,
          artist: route.artist, action: route.action, count: route.count, localOnly: fastPath,
          cleanPrompt, actorId, actorRole,
          conversationId: conversation._id, recentContext, userTier, mode,
        });
        ({ assistantText, clientActions, playlist, songs, metadata } = result);
      } else if (useAssistantAI) {
        const geminiRouter = require("../providers/geminiRouter.service");
        const prompt = orchestration?.promptForGemini || cleanPrompt;
        const declarations = getToolsForRole(actorRole)[0].functionDeclarations;
        const options = { aiMemory: userProfile?.aiMemory, mode };
        const messages = toolScope ? [] : buildGeminiHistory(recentMessages);
        const input = actorRole === "user"
          ? listenerRequest({ ...options, prompt, scope: toolScope, declarations, pool: usePool,
              history: messages, summary: contextMemorySummary })
          : { system: buildSystemInstruction(actorRole, options), declarations, history: messages,
              prompt: contextMemorySummary ? contextMemorySummary + "\n" + prompt : prompt };
        const { system: systemInstruction, prompt: promptForGemini, history } = input;
        const tools = [{ functionDeclarations: input.declarations }];
        let executingTools = false;
        try {
          const { modelName, calls: functionCalls, text } = usePool
            ? await listenerPool.run(userTier, input, inferenceDeadline)
            : await geminiRouter.executeWithModelRouter({
                deadline: Date.now() + 30000,
                preferredModel,
                userTier,
                requiresTools: true,
                task: async (modelName, remainingMs, apiKey) => {
                  const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
                    model: modelName, systemInstruction, tools,
                  }, { timeout: remainingMs });
                  const chat = model.startChat({ history });
                  const { response } = await chat.sendMessage(promptForGemini);
                  const calls = response.functionCalls();
                  return { modelName, calls, text: calls?.length ? "" : response.text() };
                },
              });

          // Tool execution is outside provider retries.
          const decision = actorRole === "user" ? checkPlan(rawPrompt, functionCalls, text) : null;
          if (decision) {
            if (decision.songSearch) route = decision;
            domainDecision = decision.kind;
            assistantText = decision.reply;
            metadata = { type: "chat_only" };
          } else if (functionCalls && functionCalls.length > 0) {
            if (!usePool && actorRole === "user") validate({ calls: functionCalls }, input.declarations);
            if (toolScope && (functionCalls.length !== 1 || functionCalls[0].name !== toolScope)) {
              throw new InferenceError("blocked");
            }
            executingTools = true;
            const combinedToolResult = await executeAssistantToolCalls(
              functionCalls,
              async (call) => {
                let toolText = "";
                const toolActions = [];
                let toolPlaylist = null;
                let toolSongs = [];
                let toolMetadata = {};
                const { name, args = {} } = call;

                if (name === "generate_image") {
                  const normalizedPrompt = normalizeText(cleanPrompt);
                  const hasExplicitImageKeyword = /(anh|hinh|image|picture|photo|artwork|pic|ve|draw|tranh|bua)/i.test(normalizedPrompt);
                  const hasPlaylistKeyword = /(playlist|danh sach|nhac|bai hat|goi y|de xuat)/i.test(normalizedPrompt);

                  if (hasPlaylistKeyword && !hasExplicitImageKeyword) {
                    if (actorRole === "artist") {
                      toolText = "Tính năng tạo danh sách phát (AI DJ) chỉ dành riêng cho tài khoản người nghe. Với vai trò Nghệ sĩ, bạn có thể yêu cầu mình phân tích số liệu bài hát, gợi ý ý tưởng sáng tác, hoặc tra cứu thông tin trong Studio nhé! 🎨";
                      toolMetadata = { type: "artist_forbidden_ai_dj" };
                    } else {
                      const resObj = await this.generatePlaylistInternal({
                        prompt: cleanPrompt,
                        count: aiIntent.extractRequestedCount(cleanPrompt),
                        userId: actorId,
                        conversationId: conversation._id,
                        activeModelName: modelName,
                        localOnly: usePool,
                        userTier,
                      });
                      toolPlaylist = resObj.playlist;
                      toolSongs = resObj.songs;
                      toolText = resObj.assistantText;
                      if (toolSongs.length) toolActions.push({
                        type: "LOAD_PLAYLIST",
                        payload: { playlistId: toolPlaylist._id, playlist: toolPlaylist, songs: toolSongs },
                      });
                      toolMetadata = {
                        type: "create_mood_playlist",
                        playlistId: toolPlaylist._id,
                        matchStatus: resObj.matchStatus,
                        songs: toolSongs,
                      };
                    }
                  } else {
                    const imageService = require("../providers/imageGenerator.service");
                    const imgRes = await imageService.generateImage({
                      prompt: args.prompt || cleanPrompt,
                      title: args.title || "Tác phẩm AI",
                    });

                    toolText = "🎨 Mình đã sáng tạo xong bức ảnh AI cho bạn dựa trên mô tả của bạn:";
                    toolActions.push({
                      type: "SHOW_IMAGE",
                      payload: { imageUrl: imgRes.imageUrl, prompt: cleanPrompt, title: imgRes.title },
                    });
                    toolMetadata = { type: "generate_image", imageUrl: imgRes.imageUrl, prompt: cleanPrompt, title: imgRes.title, provider: imgRes.provider, enrichedPrompt: imgRes.enrichedPrompt };
                  }
                } else if (name === "play_song") {
                  const result = await this.executeMusicAction({
                    intent: aiIntent.INTENTS.PLAY_MUSIC,
                    songTitle: args.title,
                    index: args.index,
                    cleanPrompt,
                    recentContext,
                    actorId,
                    actorRole,
                    conversationId: conversation._id,
                    userTier,
                    activeModelName: modelName,
                    localOnly: usePool,
                    mode,
                  });
                  toolText = result.assistantText;
                  toolActions.push(...result.clientActions);
                  toolSongs = result.songs;
                  toolMetadata = result.metadata;
                } else if (name === "search_music" || name === "search_songs_natural") {
                  const hasLyricsArg = Boolean(args.isLyrics || (typeof args.lyricsSnippet === "string" && args.lyricsSnippet.trim()));
                  const derivedIntent = args.intent || (
                    args.action === "play"
                      ? aiIntent.INTENTS.PLAY_MUSIC
                      : hasLyricsArg
                        ? aiIntent.INTENTS.SEARCH_SONG
                        : args.genre
                          ? aiIntent.INTENTS.SEARCH_GENRE
                          : args.artist && !args.songTitle && !args.title
                            ? aiIntent.INTENTS.SEARCH_ARTIST
                            : aiIntent.INTENTS.SEARCH_SONG
                  );
                  const result = await this.executeMusicAction({
                    intent: derivedIntent,
                    songTitle: args.songTitle || args.title,
                    artistName: args.artist,
                    genre: args.genre,
                    mood: args.mood,
                    isLyrics: hasLyricsArg,
                    lyricsSnippet: args.lyricsSnippet,
                    action: args.action,
                    query: args.query || cleanPrompt,
                    cleanPrompt,
                    recentContext,
                    actorId,
                    actorRole,
                    conversationId: conversation._id,
                    userTier,
                    activeModelName: modelName,
                    localOnly: usePool,
                    mode,
                  });
                  toolText = result.assistantText;
                  toolActions.push(...result.clientActions);
                  toolSongs = result.songs;
                  if (result.playlist) toolPlaylist = result.playlist;
                  toolMetadata = result.metadata;
                } else if (name === "open_route") {
                  const route = typeof args.route === "string" ? args.route.trim() : "";
                  const normalizedRoute = route.toLowerCase();
                  let allowed = Boolean(route.startsWith("/"));
                  if (normalizedRoute.startsWith("/artist") && actorRole !== "artist") allowed = false;
                  if (normalizedRoute.startsWith("/admin") && actorRole !== "admin") allowed = false;

                  if (allowed) {
                    toolText = `Mình đang chuyển hướng bạn sang trang này nhé.`;
                    toolActions.push({
                      type: "OPEN_ROUTE",
                      payload: { route },
                    });
                    toolMetadata = { type: "open_route", route };
                  } else {
                    toolText = "Xin lỗi, bạn không có quyền truy cập vào màn hình này.";
                  }
                } else if (name === "create_mood_playlist") {
                  if (actorRole === "artist") {
                    toolText = "Tính năng tạo danh sách phát (AI DJ) chỉ dành riêng cho tài khoản người nghe. Với vai trò Nghệ sĩ, bạn có thể yêu cầu mình phân tích số liệu bài hát, gợi ý ý tưởng sáng tác, hoặc tra cứu thông tin trong Studio nhé! 🎨";
                    toolMetadata = { type: "artist_forbidden_ai_dj" };
                  } else {
                    const resObj = await this.generatePlaylistInternal({
                      prompt: cleanPrompt,
                      mood: args.mood,
                      artistHint: args.artist,
                      count: args.count || aiIntent.extractRequestedCount(cleanPrompt),
                      djIntro: args.empathyIntro,
                      userId: actorId,
                      conversationId: conversation._id,
                      activeModelName: modelName,
                      localOnly: usePool,
                      userTier,
                    });

                    toolPlaylist = resObj.playlist;
                    toolSongs = resObj.songs;
                    toolText = resObj.assistantText;
                    if (toolSongs.length) toolActions.push({
                      type: "LOAD_PLAYLIST",
                      payload: { playlistId: toolPlaylist._id, playlist: toolPlaylist, songs: toolSongs },
                    });
                    toolMetadata = {
                      type: "create_mood_playlist",
                      playlistId: toolPlaylist._id,
                      mood: toolPlaylist.mood || args.mood,
                      matchStatus: resObj.matchStatus,
                      songs: toolSongs,
                    };
                  }
                } else if (name === "get_song_story") {
                  let songTitle = args.title;
                  if (!songTitle || songTitle === "bài này" || songTitle === "nó") {
                    songTitle = recentContext.lastSong?.title || cleanPrompt;
                  }
                  const resMeaning = await resolveSongMeaning(songTitle);
                  toolText = resMeaning.text;
                  toolMetadata = resMeaning.metadata;
                  if (resMeaning.song) {
                    toolSongs = [resMeaning.song];
                  }
                } else if (name === "get_artist_analytics" && actorRole === "artist") {
                  const artist = await Artist.findById(actorId).lean();
                  if (artist) {
                    toolText = `Dưới đây là thống kê của ca sĩ ${artist.name}:\n- Lượt nghe hàng tháng: ${artist.monthlyListeners || 0} người nghe\n- Lượt theo dõi: ${artist.followersCount || 0} người theo dõi.`;
                    toolActions.push({
                      type: "SHOW_ARTIST_ANALYTICS",
                      payload: {
                        name: artist.name,
                        monthlyListeners: artist.monthlyListeners || 0,
                        followersCount: artist.followersCount || 0,
                      },
                    });
                    toolMetadata = { type: "get_artist_analytics", artistId: artist._id };
                  } else {
                    toolText = "Không tìm thấy thông tin ca sĩ.";
                  }
                } else if (name === "get_artist_songs" && actorRole === "artist") {
                  const songsList = await Song.find({ artists: actorId })
                    .sort({ createdAt: -1 })
                    .limit(10)
                    .lean();

                  const titles = songsList.map((s, idx) => `${idx + 1}. ${s.title}`).join("\n");
                  toolText = songsList.length > 0
                    ? `Dưới đây là một số bài hát của bạn đã tải lên:\n${titles}`
                    : "Bạn chưa tải bài hát nào lên.";
                  toolActions.push({
                    type: "SHOW_ARTIST_SONGS",
                    payload: { songs: songsList },
                  });
                  toolMetadata = { type: "get_artist_songs", count: songsList.length, songs: songsList };
                } else if (name === "search_accounts_admin" && actorRole === "admin") {
                  const accounts = await User.find({ role: "user" }).limit(10).lean();
                  const names = accounts.map((u, idx) => `${idx + 1}. ${u.name} (${u.email})`).join("\n");
                  toolText = `Danh sách người dùng:\n${names}`;
                  toolActions.push({
                    type: "SHOW_ADMIN_ACCOUNTS",
                    payload: { accounts },
                  });
                  toolMetadata = { type: "search_accounts", query: args };
                } else {
                  toolText = "Xin lỗi, chức năng này chưa thể thực hiện được hoặc bị từ chối do không đúng vai trò.";
                }
                return {
                  toolName: name,
                  assistantText: toolText,
                  clientActions: toolActions,
                  playlist: toolPlaylist,
                  songs: toolSongs,
                  metadata: toolMetadata,
                };
              }
            );
            assistantText = combinedToolResult.assistantText || "Mình đã xử lý yêu cầu nhưng chưa có nội dung phản hồi.";
            clientActions = combinedToolResult.clientActions;
            playlist = combinedToolResult.playlist;
            songs = combinedToolResult.songs;
            metadata = combinedToolResult.metadata;
          } else {
            // Conversational response without tool call
            assistantText = text.trim();
            metadata = { type: "chat_only" };

            // Auto-resolve real songs from database if conversational response contains numbered song list
            if (assistantText) {
              const numberedLines = assistantText.split("\n")
                .map((l) => l.trim())
                .filter((l) => /^(\d+)[.)]\s*(.+)$/.test(l));

              if (numberedLines.length > 0) {
                const resolvedSongs = [];
                for (const line of numberedLines.slice(0, 10)) {
                  const match = line.match(/^(\d+)[.)]\s*(.+)$/);
                  if (!match) continue;
                  const raw = match[2];
                  const parts = raw.split(/\s*[-—–]\s*/);
                  const titleOnly = parts[0].replace(/["'“”]/g, "").trim();
                  if (titleOnly) {
                    const song = await findSongByTitle(titleOnly);
                    if (song) {
                      resolvedSongs.push(song);
                    }
                  }
                }
                if (resolvedSongs.length > 0) {
                  metadata.songs = resolvedSongs;
                  metadata.count = resolvedSongs.length;
                  songs = resolvedSongs;
                }
              }
            }

            // Post-Gemini Validation: Detect when Gemini hallucinated a "not found"
            // response without actually searching the database.
            // If the user's prompt is clearly a music intent (play/search/artist/genre),
            // and Gemini returned text suggesting failure without calling any tool,
            // reset and let the Smart Fallback Engine handle it with real DB queries.
            const geminiNotFoundIndicators = /(chưa tìm thấy|không tìm thấy|không có trong|chưa có bài|rất tiếc|xin lỗi.*không.*tìm|sorry.*find|not found)/i;
            const normalizedUserPrompt = normalizeText(cleanPrompt);
            const isMusicIntent = /(phat|bat|mo|nghe|tim|kiem|co bai|co nhac|nhac cua|bai cua|bai hat|ca khuc|ca si|nghe si|nhac|the loai|playlist|goi y|de xuat|tam trang|buon|vui|chill)/i.test(normalizedUserPrompt);
            const isSongMeaningPrompt = /(noi ve gi|y nghia|thong diep|cau chuyen)/i.test(normalizedUserPrompt);
            const isMusicRecommendWithoutDb =
              isMusicIntent &&
              !isSongMeaningPrompt &&
              (!Array.isArray(songs) || songs.length === 0) &&
              ((isPlaylistIntent(cleanPrompt) && /\b(nhac|bai hat|ca khuc|nghe|phat)\b/.test(normalizedUserPrompt)) ||
                /\b(goi y|de xuat|tim cho|bai nao|nhac nao|hop tam trang|playlist|danh sach)\b/.test(normalizedUserPrompt));
            const isImageReq = /(draw|create image|generate image|artwork|tam hinh|tam anh|buc tranh|buc anh|buc hinh)/i.test(normalizedUserPrompt) || (/\b(tao|sinh|ve)\b.*?\b(anh|hinh|tranh)\b/i.test(normalizedUserPrompt) && !/\b(playlist|danh sach|nhac|bai hat|ca khuc|am nhac)\b/i.test(normalizedUserPrompt));
            if ((geminiNotFoundIndicators.test(assistantText) && isMusicIntent) || isMusicRecommendWithoutDb) {
              console.log("[Post-Gemini Validation] Gemini responded without tool/DB songs for music/mood intent. Resetting to fallback engine.");
              assistantText = "";
              metadata = {};
            } else if (actorRole === "user" ? coverRequest(rawPrompt) : isImageReq) {
              console.log("[Post-Gemini Validation] Gemini chatted instead of generating image. Resetting to fallback engine.");
              assistantText = "";
              metadata = {};
            }
          }
        } catch (err) {
          if (executingTools || (usePool && !(err instanceof InferenceError))) throw err;
          inferenceFailed = true;
          if ((usePool || err instanceof InferenceError) && err.kind !== "exhausted") {
            assistantText = "Mình không thể xử lý yêu cầu này. Bạn thử diễn đạt lại nhé.";
            metadata = { type: "inference_failed" };
          } else {
            console.warn("Assistant inference unavailable, using local fallback");
          }
        }
      }

      // A failed informational answer should not start a music search.
      if (!assistantText && actorRole === "user" && infoOnly(rawPrompt)) {
        assistantText = "Mình chưa xác minh được thông tin này. Bạn thử hỏi lại sau nhé.";
        domainDecision = "unavailable";
        metadata = { type: "inference_failed" };
      }

      // 4. Smart Fallback Engine (No Hard-coded canned greetings for specific queries)
      if (!assistantText) {
        const targetPrompt = rawPrompt || cleanPrompt;
        const normalizedTarget = normalizeText(targetPrompt);

        // 4.1 Social Chit-chat, Assistant Capabilities & Thanks
        const isThanks = /\b(cam on|cảm ơn|thank|thanks|cảm ơn nhé|cảm ơn bạn|cam on nhe)\b/.test(normalizedTarget);
        const isGreeting = /^(chao|xin chao|hi|hello|helo|hey|chao bạn|chao em|chao anh)\b/.test(normalizedTarget);
        const isCapabilityQuery = /(giup gi|lam duoc gi|khap nang|ban la ai|tro ly gi|chuc nang)/.test(normalizedTarget);
        const isPureEmotionalSharing = /(nay toi hoi buon|toi hoi buon|buon qua|mình hơi buồn|mệt mỏi quá)/.test(normalizedTarget) && !isPlaylistIntent(targetPrompt);

        const isImageGenReq = /(draw|create image|generate image|artwork|tam hinh|tam anh|buc tranh|buc anh|buc hinh)/i.test(normalizedTarget) || (/\b(tao|sinh|ve)\b.*?\b(anh|hinh|tranh)\b/i.test(normalizedTarget) && !/\b(playlist|danh sach|nhac|bai hat|ca khuc|am nhac)\b/i.test(normalizedTarget));

        if (isThanks) {
          assistantText = "Không có gì nè! Rất vui được hỗ trợ bạn. Chúc bạn nghe nhạc vui vẻ nhé! 🎧";
          metadata = { type: "chat_only" };
        } else if (isGreeting) {
          assistantText = "Xin chào! Mình là Trợ lý AI MusicFlow. Bạn muốn nghe bài hát nào, tạo playlist theo cảm xúc hay tìm kiếm ca sĩ gì hôm nay không? 🎵";
          metadata = { type: "chat_only" };
        } else if (isCapabilityQuery) {
          assistantText = "Mình là Trợ lý AI MusicFlow (MusicFlow Assistant)! Mình có thể giúp bạn:\n- 🎵 Gợi ý & phát bài hát theo tên hoặc ca sĩ.\n- 🎧 Tạo playlist theo cảm xúc & tâm trạng (chill, buồn, tập trung, sôi động...).\n- 📖 Trích xuất ý nghĩa & câu chuyện sâu sắc của bài hát.\n- 🎨 Sáng tạo ảnh bìa album AI nghệ thuật.\n- 🧭 Chuyển hướng đến các trang chức năng trên ứng dụng.\n\nBạn muốn mình giúp gì ngay bây giờ không? 😊";
          metadata = { type: "chat_only" };
        } else if (isPureEmotionalSharing) {
          assistantText = "Chia sẻ với bạn nhé! Nếu bạn cảm thấy mệt mỏi hay buồn phiền, âm nhạc có thể là một liều thuốc tinh thần rất tốt đấy. Bạn có muốn mình tạo một danh sách nhạc nhẹ nhàng / chill để thư giãn không? ☕🎵";
          metadata = { type: "chat_only" };
        } else if (actorRole === "user" ? coverRequest(rawPrompt) : isImageGenReq) {
          const imageService = require("../providers/imageGenerator.service");
          const imgRes = await imageService.generateImage({
            prompt: cleanPrompt,
            title: "Tác phẩm AI",
          });

          assistantText = "🎨 Mình đã sáng tạo xong bức ảnh AI cho bạn dựa trên mô tả của bạn:";
          clientActions.push({
            type: "SHOW_IMAGE",
            payload: { imageUrl: imgRes.imageUrl, prompt: cleanPrompt, title: imgRes.title },
          });
          metadata = { type: "generate_image", imageUrl: imgRes.imageUrl, prompt: cleanPrompt, title: imgRes.title, provider: imgRes.provider, enrichedPrompt: imgRes.enrichedPrompt };
        } else {
          // 4.2 Multi-turn & Intent-driven execution via AI Intent Service & Central Action Executor
          const isSongMeaningReq = /(noi ve gi|y nghia|thong diep|cau chuyen)/i.test(normalizedTarget);
          if (isSongMeaningReq) {
            const ctxRef = resolveContextualReference(targetPrompt, recentContext);
            let songTitle = "";
            if (ctxRef?.type === "song") {
              songTitle = ctxRef.song?.title;
            } else {
              const quoteMatch = targetPrompt.match(/["'“]([^"'”]+)["'”]/);
              songTitle = quoteMatch
                ? quoteMatch[1].trim()
                : (extractSongTitleFromPrompt(targetPrompt) || recentContext.lastSong?.title || targetPrompt.replace(/(bai hat|bai|noi ve gi|y nghia|la gi|chua|\?)/gi, "").trim());
            }
            const resMeaning = await resolveSongMeaning(songTitle);
            assistantText = resMeaning.text;
            metadata = resMeaning.metadata;
            if (resMeaning.song) songs = [resMeaning.song];
          } else {
            const intentAnalysis = aiIntent.analyzeIntent(cleanPrompt, recentContext);
            const actionResult = await this.executeMusicAction({
              localOnly: usePool,
              intentData: intentAnalysis,
              ...intentAnalysis,
              query: intentAnalysis.cleanQuery || cleanPrompt,
              cleanPrompt,
              recentContext,
              actorId,
              actorRole,
              conversationId: conversation._id,
              userTier,
              mode,
            });

            assistantText = actionResult.assistantText;
            clientActions.push(...actionResult.clientActions);
            if (actionResult.playlist) playlist = actionResult.playlist;
            songs = actionResult.songs;
            metadata = actionResult.metadata;
          }
        }
      }

      if (songs && songs.length > 0 && (!metadata.songs || metadata.songs.length === 0)) {
        metadata.songs = songs;
      }

      // Saving a diagnostic message does not mean the requested work succeeded.
      const delivered = Boolean(playlist || songs.length || metadata.imageUrl || metadata.song);
      const toolFailed = metadata.type === "tool_execution_failed" ||
        metadata.toolResults?.some(result => result.metadata?.type === "tool_execution_failed");
      const noMatch = (route.kind === "edit" && !playlist) || (playlist && !songs.length) ||
        ["follow_up_no_context", "search_music_no_more"].includes(metadata.type);
      const charge = !free && !domainDecision && !noMatch && (actorRole !== "user" || delivered ||
        (!inferenceFailed && !toolFailed && Boolean(assistantText?.trim())));
      if (actorRole === "user") metadata.quotaConsumed = charge;
      if (domainDecision) metadata.domainDecision = domainDecision;
      conversation.lastMessage = assistantText;
      const [userMsg, assistantMsg] = await Promise.all([
        AssistantMessage.create({
          conversationId: conversation._id,
          role: "user",
          content: cleanPrompt,
          metadata: { quotaConsumed: charge, ...(domainDecision && { domainDecision }),
            ...(route.needsSongTitle && { pendingSongFact: route.needsSongTitle }),
            ...(route.songSearch && { awaitingSongClue: true }) },
        }),
        AssistantMessage.create({
          conversationId: conversation._id,
          role: "model",
          content: assistantText,
          metadata: songHistory.references(metadata),
          createdAt: new Date(Date.now() + 10),
        }),
        conversation.save(),
      ]);

      consumed = charge;
      // Return the live results for this response only.
      assistantMsg.metadata = metadata;
      return {
        conversation,
        messages: [userMsg, assistantMsg],
        playlist,
        songs,
        clientActions,
        assistantMessage: assistantText,
        assistantText,
        metadata: assistantMsg.metadata || metadata,
      };
    } finally {
      if (!free) await quota.finish(reservation, consumed).catch(err =>
        console.error("AI quota finalization failed", err.message)
      );
    }
  }

  /**
   * Internal helper to create the actual playlist (Mood Playlist) in DB
   */
  async generatePlaylistInternal({
    prompt,
    localOnly = false,
    mood,
    artistHint,
    count = null,
    djIntro = "",
    userId,
    conversationId,
  }) {
    return moodPlaylistService.generatePlaylist({
      prompt,
      localOnly,
      mood,
      artistHint,
      count,
      djIntro,
      userId,
      conversationId,
    });
  }
}

async function resolveSongMeaning(songTitleQuery) {
  const cleanTitle = songTitleQuery.replace(/["'“]/g, "").trim();
  const song = (await findSongByTitle(cleanTitle)) || (await findSongByTitle(songTitleQuery));
  if (!song) {
    return {
      text: `Mình chưa tìm thấy bài hát "${songTitleQuery}" trong hệ thống MusicFlow để giải thích ý nghĩa.`,
      song: null,
      metadata: { type: "get_song_story_failed", query: songTitleQuery }
    };
  }


  const analysis = song.aiAnalysis;
  const status = analysis?.status || "none";

  if (status === "completed" && analysis?.storySummary) {
    const quotesStr = Array.isArray(analysis.healingQuotes) && analysis.healingQuotes.length > 0
      ? `\n\n💬 **Trích dẫn đắt giá:**\n${analysis.healingQuotes.map(q => `> "${q}"`).join("\n")}`
      : "";
    const tagsStr = Array.isArray(analysis.moodTags) && analysis.moodTags.length > 0
      ? `\n🏷️ **Cảm xúc:** ${analysis.moodTags.join(", ")}`
      : "";

    return {
      text: `📖 **Ý nghĩa bài hát "${song.title}":**\n${analysis.storySummary}${quotesStr}${tagsStr}`,
      song,
      metadata: { type: "get_song_story_cached", songId: song._id }
    };
  }

  // If status is 'none' or missing, set status = 'pending' ONCE so Background Job processes it later
  if (status === "none" || !analysis?.status) {
    await Song.updateOne(
      { _id: song._id },
      { $set: { "aiAnalysis.status": "pending" } }
    );
  }

  const artistList = artistNames(song).join(", ");
  return {
    text: `📖 Bài hát "${song.title}"${artistList ? ` của ${artistList}` : ""} hiện đang được hệ thống phân tích ý nghĩa chuyên sâu. Bạn hãy quay lại sau ít phút nhé!`,
    song,
    metadata: { type: "get_song_story_pending", songId: song._id }
  };
}

module.exports = new AssistantService();
module.exports.getToolsForRole = getToolsForRole;

