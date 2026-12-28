const MoodPlaylist = require("../../../models/mood-playlist.model");
const { normalizeText } = require("../../../utils/string.util");
const { populateSongs } = require("../assistant/assistantSongHistory");
const mood = require("./moodPlaylist.service");
const selection = require("./moodSelection.service");

const numbers = ["khong", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin", "muoi"];
function parseEdit(prompt) {
  const text = normalizeText(prompt).replace(/^(?:hay |giup toi |ban |cho minh |cho (?=them ))+/, "")
    .replace(/ (?:nhe|nha|di|giup minh|giup toi|cho toi|cho minh)$/, "")
    .replace(/\b(thu|so) ([a-z]+)(?=$| (?:va|voi) )/g, (all, prefix, word) => {
      const n = word === "tu" ? 4 : word === "nhat" ? 1 : numbers.indexOf(word);
      return n > 0 ? prefix + " " + n : all;
    })
    .replace(/^(them|bo sung|bo|xoa|loai) ([a-z]+) (?=bai\b)/, (all, verb, word) =>
      numbers.indexOf(word) > 0 ? verb + " " + numbers.indexOf(word) + " " : all)
    .replace(/^(them|bo sung) (\d+) bai (?:vao do|cung phong cach|cung the loai)$/, "$1 $2 bai");
  const add = text.match(/^(?:them|bo sung)(?: cho (?:toi|minh))?(?: (\d{1,3}))? (?:bai(?: hat)?|ca khuc)(?: nua| vao playlist(?: nay)?)?(?: uu tien (nhac viet|v pop|vpop))?$/);
  if (add) return { kind: "add", count: Number(add[1] ?? 5), preferVietnamese: Boolean(add[2]) };
  const tail = text.match(/^(?:bo|xoa|loai) (\d{1,2}) bai cuoi$/);
  if (tail) return { kind: "remove", last: Number(tail[1]) };
  const positions = text.match(/^(?:bo|xoa|loai) bai ((?:(?:so|thu) )?(?:\d{1,3}|[a-z]+)) (?:va|voi) (?:bai )?((?:(?:so|thu) )?(?:\d{1,3}|[a-z]+))$/);
  if (positions) {
    const indexes = positions.slice(1).map(position => {
      const value = position.replace(/^(?:so|thu) /, "");
      if (value === "dau" || value === "nhat") return 0;
      return (/^\d+$/.test(value) ? Number(value) : numbers.indexOf(value)) - 1;
    });
    if (indexes.every(i => i >= 0)) return { kind: "remove", indexes: [...new Set(indexes)] };
  }
  const track = text.match(/^(doi|thay|bo|xoa|loai) (?:bai(?: hat)?|ca khuc) (?:so |thu )?(\d{1,3})(?: bang bai khac)?$/);
  if (track) return { kind: ["bo", "xoa", "loai"].includes(track[1]) ? "remove" : "replace", index: Number(track[2]) - 1 };
  const artist = text.match(/^(?:bo|loai|xoa|khong lay|khong nghe) (?:tat ca )?(?:(?:cac|nhung|may) )?(?:bai(?: hat)?|nhac|ca khuc) (?:cua (.+)|do (.+) hat)$/);
  if (artist) return { kind: "artist", artist: artist[1] || artist[2] };
  const namedArtist = text.match(/^(?:bo|loai|xoa) nhac (.+) khoi (?:playlist|danh sach)(?: nay)?$/);
  if (namedArtist) return { kind: "artist", artist: namedArtist[1] };
  const namedTrack = text.match(/^(?:bo|loai|xoa) bai (.+) khoi (?:do|playlist|danh sach)(?: nay)?$/);
  if (namedTrack) return { kind: "remove", trackName: namedTrack[1] };
  if (/^(?:tao lai|doi|lam lai) (?:toan bo )?(?:playlist|danh sach phat)(?: nay| khac)?$/.test(text)) return { kind: "renew" };
  return null;
}

const key = song => String(song._id);
const isVietnamese = song => (song.topicIds || []).some(topic =>
  /\b(nhac viet|viet nam|vpop|v pop|v-pop)\b/.test(normalizeText(topic.name))
);

async function revise(base, edit, getPool, preferences) {
  const original = base.songs;
  const limit = mood.MAX_PLAYLIST_SONGS_LIMIT;
  const unchanged = reason => ({ assistantText: reason + " Mình giữ nguyên playlist." });
  if (!original.length) return unchanged("Playlist này không còn bài nào khả dụng.");
  if (edit.kind === "add" && (!edit.count || original.length >= limit)) {
    return unchanged("Mỗi playlist có từ 1 đến " + limit + " bài.");
  }
  const excludedArtists = new Set(base.excludedArtists || []);
  if (edit.kind === "artist") excludedArtists.add(edit.artist);
  const blocked = song => mood.artistNames(song).some(name => excludedArtists.has(normalizeText(name)));
  const removed = new Set(base.excludedSongs?.map(String) || []);
  const avoid = new Set([...removed, ...original.map(key)]);
  const target = edit.songId ? original.find(s => key(s) === edit.songId) : original[edit.index];
  let targets = [target];
  if (edit.last !== undefined) targets = original.slice(-edit.last);
  if (edit.indexes) targets = edit.indexes.map(i => original[i]);
  if (edit.trackName) {
    targets = original.filter(song => normalizeText(song.title || "") === edit.trackName ||
      mood.artistNames(song).some(name => normalizeText(name) === edit.trackName));
    if (targets.length !== 1) return unchanged("Bạn cho mình số thứ tự bài cần bỏ nhé.");
  }
  if (["remove", "replace"].includes(edit.kind) &&
      (targets.some(t => !t) || (edit.last !== undefined && edit.last !== targets.length))) {
    return unchanged("Không tìm thấy bài cần chỉnh.");
  }
  const discard = song => edit.kind === "renew" || blocked(song) || targets.includes(song);
  const discarded = original.filter(discard);
  if (edit.kind === "artist" && !discarded.length) return unchanged("Mình không thấy nghệ sĩ này trong playlist.");
  for (const song of discarded) removed.add(key(song));

  const preferVietnamese = Boolean(base.preferVietnamese || edit.preferVietnamese);
  const choose = selection.selector(preferences, base.source === "artist_match", original.filter(s => !discard(s)));
  const stages = base.journey?.length ? base.journey : [{ mood: base.mood, songIds: original.map(key) }];
  const groups = stages.map(stage => {
    const ids = new Set(stage.songIds.map(String));
    return { stage, tracks: original.filter(s => ids.has(key(s))) };
  });
  const wanted = edit.kind === "add" ? Math.min(limit - original.length, edit.count) : 0;
  const poolByMood = new Map();
  const pick = async (stage, count) => {
    if (!count) return [];
    if (!poolByMood.has(stage.mood)) {
      poolByMood.set(stage.mood, getPool(stage).then(pool => pool.filter(s => !avoid.has(key(s)) && !blocked(s))));
    }
    const pool = await poolByMood.get(stage.mood);
    if (!preferVietnamese) return choose(pool, count, stage.energy);
    const first = choose(pool.filter(isVietnamese), count, stage.energy);
    return first.concat(choose(pool, count - first.length, stage.energy));
  };
  let added = 0;
  const songs = [], journey = [];
  for (const [index, { stage, tracks }] of groups.entries()) {
    const replacements = edit.kind === "remove" ? 0 : tracks.filter(discard).length;
    const extra = Math.ceil((wanted - added) / (groups.length - index));
    const picks = await pick(stage, replacements + extra);
    const next = [];
    for (const song of tracks) {
      if (!discard(song)) next.push(song);
      else if (picks.length) next.push(picks.shift());
    }
    added += picks.length;
    next.push(...picks);
    groups[index].next = next;
  }
  // A later stage may have no matches. Use spare tracks in earlier stages first.
  for (const { stage, next } of groups) {
    if (added < wanted) {
      const extra = await pick(stage, wanted - added);
      next.push(...extra);
      added += extra.length;
    }
    songs.push(...next);
    if (stage.label && next.length) journey.push({
      label: stage.label, mood: stage.mood, energy: stage.energy, songIds: next.map(s => s._id),
    });
  }
  if (!songs.length || (edit.kind === "replace" && songs.length < original.length) ||
      (edit.kind === "add" && !added)) return unchanged("Chưa đủ bài phù hợp để thực hiện yêu cầu này.");
  const partial = songs.length < original.length + wanted - (edit.kind === "remove" ? targets.length : 0)
    || (edit.kind === "add" && added < edit.count);
  const summary = {
    add: "Mình đã thêm " + added + " bài.",
    replace: "Mình đã đổi bài số " + (original.indexOf(target) + 1) + ".",
    remove: "Mình đã bỏ bài số " + targets.map(t => original.indexOf(t) + 1).join(", ") + ".",
    artist: "Mình đã loại " + discarded.length + " bài theo nghệ sĩ bạn yêu cầu.",
    renew: "Mình đã chọn một danh sách mới.",
  };
  const assistantText = summary[edit.kind] + " Playlist hiện có " + songs.length + " bài." +
    (partial ? (songs.length === limit ? " Đã đạt giới hạn 20 bài." : " Kho nhạc chưa đủ bài phù hợp để bù thêm.") : "");
  return { assistantText, songs, journey, partial, preferVietnamese,
    excludedArtists: [...excludedArtists], excludedSongs: [...removed].slice(-100) };
}

function playlistPool(base, options = {}) {
  const analysis = mood.analyzeMood(base.prompt);
  return async stage => {
    const artist = base.source === "artist_match" ? base.matchedArtistIds[0] : null;
    if (artist && !base.journey?.length && !analysis.score) {
      return mood.filterExcluded(await mood.findSongsByArtists([{ _id: artist }], 100, options.exclude), analysis);
    }
    const topics = base.journey?.length
      ? mood.resolveStrictMoodTopics(await mood.getTopics(), stage) : base.matchedTopicIds;
    return mood.findSongsByMood({ ...analysis, mood: stage.mood }, topics, topics, 20, {
      ...options, strictTopicOnly: Boolean(base.journey?.length || analysis.score), fullPool: true, artistId: artist, queryVector: null,
    });
  };
}

async function editPlaylist({ userId, conversationId, sourcePlaylistId, edit }) {
  const filter = { userId, conversationId };
  if (sourcePlaylistId) filter._id = sourcePlaylistId;
  const base = await MoodPlaylist.findOne(filter).sort({ createdAt: -1, _id: -1 })
    .populate(populateSongs).populate("matchedTopicIds", "name description").lean();
  if (!base) return { assistantText: "Bạn hãy tạo playlist trong cuộc trò chuyện này trước nhé." };
  const getPool = playlistPool(base);
  const preferences = edit.kind === "remove" ? {} : await selection.preferences(userId);
  const result = await revise(base, edit, getPool, preferences);
  if (!result.songs) return result;
  const { songs, journey, assistantText, partial, excludedArtists, excludedSongs, preferVietnamese } = result;
  const playlist = await MoodPlaylist.create({
    userId, conversationId, title: base.title, prompt: base.prompt, description: assistantText,
    mood: base.mood, energy: base.energy, source: base.source, inputKeywords: base.inputKeywords,
    matchedTopicIds: base.matchedTopicIds.map(t => t._id), matchedArtistIds: base.matchedArtistIds,
    matchStatus: partial ? "partial" : base.matchStatus, journey, excludedArtists, excludedSongs, preferVietnamese,
    songs: songs.map(s => s._id), songSnapshots: mood.createSongSnapshots(songs),
  });
  return { playlist: { ...playlist.toObject(), songs }, songs, assistantText };
}

// Continue at the destination mood. These tracks belong only to the live queue.
async function continuePlaylist(userId, id, queueIds) {
  const base = await MoodPlaylist.findOne({ _id: id, userId })
    .populate("matchedTopicIds", "name description").lean();
  if (!base) return null;
  const stage = base.journey?.at(-1) || base;
  const exclude = [...base.songs, ...(base.excludedSongs || []), ...(base.earlySkips || []).map(skip => skip.songId), ...queueIds];
  const [preferences, userProfile, recentProfile] = await Promise.all([
    selection.preferences(userId),
    require("../../recommendation/personalization.service").getUserMusicProfile(userId),
    require("../../recommendation/adaptiveRecommendation.service").getRecentInterestProfile(userId),
  ]);
  const candidates = await playlistPool(base, { exclude, userProfile, recentProfile })(stage);
  const blocked = new Set(base.excludedArtists);
  const available = candidates.filter(song => !mood.artistNames(song).some(name => blocked.has(normalizeText(name))));
  const choose = selection.selector(preferences, base.source === "artist_match");
  const first = base.preferVietnamese ? choose(available.filter(isVietnamese), 5, stage.energy) : [];
  return first.concat(choose(available, 5 - first.length, stage.energy));
}

module.exports = { parseEdit, revise, editPlaylist, continuePlaylist };
