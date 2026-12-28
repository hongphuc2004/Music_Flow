const Song = require("../../../models/song.model");
const { toAccentInsensitivePattern } = require("../../../utils/string.util");
const { playable, populateSongs } = require("../assistant/assistantSongHistory");
const { buildExternalMusicSearchLinks } = require("../../search/externalMusicSearch.service");
const catalog = require("./moodPlaylist.service");

// Only fixed vocabulary enters the query. Missing lyrics do not imply instrumental audio.
function tags(...terms) {
  const pattern = terms.map(toAccentInsensitivePattern).join("|");
  return new RegExp("(?:^|[\\s,/()-])(?:" + pattern + ")(?:$|[\\s,/()-])", "i");
}

const instrumental = tags("khong loi", "instrumental", "no vocals", "no vocal");
const chill = tags("chill", "chillout", "thu gian", "lofi", "lo-fi", "lo fi", "chillhop");
const slow = tags("slow", "nhip cham", "cham rai", "tempo cham", "tiet tau cham", "downtempo");
const fast = tags("fast", "nhip nhanh", "tempo nhanh", "tiet tau nhanh", "uptempo", "upbeat");
const focus = tags("focus", "tap trung", "study", "hoc tap", "coding", "code", "lap trinh", "deep work");
const moods = {
  chill: [chill, "chill"], focus: [focus, "tập trung"],
  sad: [tags("sad", "buon", "melancholy"), "buồn"],
  happy: [tags("happy", "vui", "vui ve"), "vui"],
  energetic: [tags("energetic", "soi dong", "nang luong"), "sôi động"],
};
const fields = ["genre", "suggestedGenres", "moodTags", "tags", "themes"];

function tagged(pattern, topics) {
  const alternatives = fields.map(key => ({ ["aiAnalysis." + key]: pattern }));
  const ids = topics.filter(topic => pattern.test(topic.name)).map(topic => topic._id);
  if (ids.length) alternatives.push({ topicIds: { $in: ids } });
  return { $or: alternatives };
}

function hasFocus(song) {
  return fields.some(key => focus.test(String(song.aiAnalysis?.[key] || ""))) ||
    song.topicIds?.some(topic => focus.test(topic.name)) || false;
}

async function recommendByMetadata(filters) {
  const topics = await catalog.getTopics();
  const conditions = [];
  const labels = [];
  const terms = [];
  if (filters.instrumental) {
    conditions.push({ "moderation.audioTrackType": { $ne: "vocal" } });
    const evidence = tagged(instrumental, topics);
    evidence.$or.push({ "moderation.audioTrackType": "instrumental" });
    conditions.push(evidence);
    labels.push("không lời");
    terms.push("instrumental");
  }
  if (filters.mood) {
    const [pattern, label] = moods[filters.mood];
    conditions.push(tagged(pattern, topics));
    labels.push(label);
    terms.push(filters.mood);
  }
  if (filters.genre) {
    conditions.push(tagged(filters.genre === "lofi" ? tags("lofi", "lo-fi", "lo fi") : tags(filters.genre), topics));
    labels.push(filters.genre);
    terms.push(filters.genre);
  }
  if (filters.tempo === "slow") {
    conditions.push(tagged(slow, topics));
    labels.push("nhịp chậm");
    terms.push("slow");
  }
  const coding = filters.context === "coding";
  if (coding) terms.push("coding");
  const query = terms.join(" ");
  const description = labels.join(", ") + (coding ? " để lập trình" : "");
  const limit = Math.min(filters.count, catalog.MAX_PLAYLIST_SONGS_LIMIT);
  const find = clauses => Song.find({ ...playable, $and: clauses })
    .select("title artists topicIds imageUrl audioUrl duration playCount likeCount aiAnalysis.genre aiAnalysis.suggestedGenres aiAnalysis.moodTags aiAnalysis.tags aiAnalysis.themes")
    .populate(populateSongs.populate)
    .sort({ playCount: -1, likeCount: -1, _id: 1 })
    .limit(coding ? limit * 5 : limit)
    .lean();
  let candidates = await find(conditions);
  // Never relax the no-vocals requirement. Only offer a separate alternative
  // when no exact matches exist and tempo is the sole missing evidence.
  let alternative = false;
  if (!candidates.length && filters.tempo === "slow" && labels.length > 1 && !filters.strictTempo) {
    candidates = await find([...conditions.slice(0, -1), { $nor: [tagged(fast, topics)] }]);
    alternative = candidates.length > 0;
  }
  // Coding is a use case. Prefer tracks labelled for focus without requiring a literal coding tag.
  if (coding) candidates.sort((a, b) => Number(hasFocus(b)) - Number(hasFocus(a)));
  const songs = candidates.slice(0, limit);
  const matchedCount = alternative ? 0 : songs.length;
  const partial = matchedCount < filters.count;
  const metadata = { type: "recommend_songs", filters, query, mood: filters.mood, songs, partial,
    matchedCount, unverified: alternative ? ["tempo"] : [] };
  const clientActions = [];
  let assistantText;
  if (songs.length) {
    const list = songs.map((song, index) => {
      const artists = catalog.artistNames(song).join(", ");
      return (index + 1) + ". " + song.title + (artists ? " - " + artists : "");
    });
    const count = partial ? songs.length + "/" + filters.count : songs.length;
    const intro = alternative
      ? "Mình chưa tìm được bài nào khớp đủ tiêu chí " + description + ". Dưới đây là " + songs.length +
        " bài " + labels.slice(0, -1).join(", ") + " gần với yêu cầu, nhưng chưa xác nhận được nhịp chậm."
      : "Mình tìm được " + count + " bài " + description + " trên MusicFlow.";
    assistantText = intro + "\n\n" + list.join("\n");
    clientActions.push({ type: "SHOW_SEARCH_RESULTS", payload: { query, songs } });
  } else {
    assistantText = "Mình chưa tìm được bài nào có đủ thông tin để xác nhận phù hợp với yêu cầu " + description + " trên MusicFlow.";
  }
  if (filters.count > limit) assistantText += "\n\nMỗi lần mình gợi ý tối đa " + limit + " bài.";
  if (partial) {
    metadata.externalLinks = buildExternalMusicSearchLinks(query);
    if (!alternative && filters.tempo === "slow" && labels.length > 1) {
      const broader = labels.slice(0, -1).join(" ") + (coding ? " để lập trình" : "");
      assistantText += "\n\nNếu không cần giới hạn nhịp, bạn có thể thử “Tìm " + limit + " bài nhạc " + broader + "”.";
    } else assistantText += "\n\nBạn có thể tìm thêm trên YouTube Music hoặc Spotify.";
  }
  return { assistantText, songs, metadata, clientActions, playlist: null };
}

module.exports = { recommendByMetadata };
