const { parseEdit } = require("./moodEditParser");
const { resolveList } = require("../assistant/listenerList");
const MoodPlaylist = require("../../../models/mood-playlist.model");
const { normalizeText } = require("../../../utils/string.util");
const { ARTIST_ALIASES } = require("../assistant/aiIntent.service");
const mood = require("./moodPlaylist.service");
const selection = require("./moodSelection.service");

const key = song => String(song._id);
const { isVietnamese } = mood;

async function revise(base, edit, getPool, preferences) {
  const original = base.songs;
  const limit = mood.MAX_PLAYLIST_SONGS_LIMIT;
  const unchanged = reason => ({ assistantText: reason + " Mình giữ nguyên playlist." });
  if (!original.length) return unchanged("Playlist này không còn bài nào khả dụng.");
  if (edit.kind === "add" && (!edit.count || original.length >= limit)) {
    return unchanged("Mỗi playlist có từ 1 đến " + limit + " bài.");
  }
  if (edit.kind === "shuffle") {
    if (original.length < 2) return unchanged("Cần ít nhất hai bài để xáo trộn.");
    const songs = original.slice();
    for (let i = songs.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [songs[i], songs[j]] = [songs[j], songs[i]];
    }
    if (songs.every((song, i) => song === original[i])) songs.push(songs.shift());
    return { songs, journey: [], assistantText: "Mình đã xáo trộn thứ tự danh sách." };
  }
  const excludedArtists = new Set(base.excludedArtists || []);
  if (edit.kind === "artist") excludedArtists.add(edit.artist);
  const blocked = song => mood.artistNames(song).some(name => excludedArtists.has(normalizeText(name)));
  const removed = new Set(base.excludedSongs?.map(String) || []);
  const avoid = new Set([...removed, ...original.map(key)]);
  const at = index => index === "last" ? original.at(-1) : original[index];
  const target = edit.songId ? original.find(s => key(s) === edit.songId) : at(edit.index);
  let targets = [target];
  if (edit.last !== undefined) targets = original.slice(-edit.last);
  if (edit.indexes) targets = [...new Set(edit.indexes.map(at))];
  if (edit.kind === "keep") {
    const keep = edit.artist
      ? original.filter(song => mood.artistNames(song).some(name => normalizeText(name) === edit.artist))
      : edit.end ? original.slice(-edit.count) : original.slice(0, edit.count);
    if (!keep.length || edit.count === 0) return unchanged("Không tìm thấy bài phù hợp để giữ lại.");
    if (keep.length === original.length) return unchanged("Danh sách đã đúng yêu cầu.");
    targets = original.filter(song => !keep.includes(song));
  }
  if (edit.trackName) {
    targets = original.filter(song => normalizeText(song.title || "") === edit.trackName ||
      mood.artistNames(song).some(name => normalizeText(name) === edit.trackName));
    if (targets.length !== 1) return unchanged("Bạn cho mình số thứ tự bài cần bỏ nhé.");
  }
  if (["remove", "replace"].includes(edit.kind) &&
      (targets.some(t => !t) || (edit.last !== undefined && edit.last !== targets.length))) {
    return unchanged("Không tìm thấy bài cần chỉnh.");
  }
  const vietnameseOnly = base.vietnameseOnly || edit.kind === "vietnamese";
  const discard = song => edit.kind === "renew" || blocked(song) || targets.includes(song) ||
    (vietnameseOnly && !isVietnamese(song));
  const discarded = original.filter(discard);
  if (edit.kind === "vietnamese" && !discarded.length && base.vietnameseOnly) {
    return unchanged("Danh sách này đã chỉ gồm nhạc Việt.");
  }
  if (edit.kind === "artist" && !discarded.length) return unchanged("Mình không thấy nghệ sĩ này trong playlist.");
  for (const song of discarded) removed.add(key(song));

  const preferVietnamese = Boolean(base.preferVietnamese || edit.preferVietnamese);
  const choose = selection.selector(preferences, Boolean(edit.artistName) || base.source === "artist_match", original.filter(s => !discard(s)));
  const stages = base.journey?.length ? base.journey : [{ mood: base.mood, songIds: original.map(key) }];
  const groups = stages.map(stage => {
    const ids = new Set(stage.songIds.map(String));
    return { stage, tracks: original.filter(s => ids.has(key(s))) };
  });
  const removal = ["remove", "keep", "artist"].includes(edit.kind);
  const wanted = edit.kind === "add" ? Math.min(limit - original.length, edit.count) : 0;
  const poolByMood = new Map();
  const pick = async (stage, count) => {
    if (!count) return [];
    if (!poolByMood.has(stage.mood)) {
      poolByMood.set(stage.mood, getPool(stage).then(pool => pool.filter(s => !avoid.has(key(s)) && !blocked(s))));
    }
    const pool = await poolByMood.get(stage.mood);
    if (vietnameseOnly) return choose(pool.filter(isVietnamese), count, stage.energy);
    if (!preferVietnamese) return choose(pool, count, stage.energy);
    const first = choose(pool.filter(isVietnamese), count, stage.energy);
    return first.concat(choose(pool, count - first.length, stage.energy));
  };
  let added = 0;
  const songs = [], journey = [];
  for (const [index, { stage, tracks }] of groups.entries()) {
    const replacements = removal ? 0 : tracks.filter(discard).length;
    const extra = Math.ceil((wanted - added) / (groups.length - index));
    const picks = await pick(stage, replacements + extra);
    const next = [];
    for (const song of tracks) {
      if (!discard(song)) next.push(song);
      else if (picks.length) next.push(picks.shift());
    }
    added += picks.length;
    if (edit.interleave) {
      const retained = next.length;
      picks.forEach((song, i) => {
        const position = Math.floor((i + 1) * retained / picks.length);
        next.splice(position + i, 0, song);
      });
    } else {
      next.push(...picks);
    }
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
  if (!songs.length && vietnameseOnly) return unchanged("Mình chưa tìm được bài nhạc Việt phù hợp với tâm trạng này.");
  if (!songs.length || (edit.kind === "replace" && songs.length < original.length) ||
      (edit.kind === "add" && !added)) return unchanged("Chưa đủ bài phù hợp để thực hiện yêu cầu này.");
  const partial = songs.length < original.length + wanted - (removal ? discarded.length : 0)
    || (edit.kind === "add" && added < edit.count);
  const summary = {
    vietnamese: base.mood === "happy" && !base.journey?.length
      ? "Mình đã chọn lại nhạc Việt vui vẻ cho bạn."
      : "Mình đã chuyển sang nhạc Việt và giữ tâm trạng của danh sách trước.",
    add: edit.artistName
      ? `Mình đã ${edit.interleave ? "xen kẽ" : "thêm"} ${added} bài của ${edit.artistName} vào danh sách trước.`
      : "Mình đã thêm " + added + " bài.",
    replace: "Mình đã đổi bài số " + (original.indexOf(target) + 1) + ".",
    remove: "Mình đã bỏ bài số " + targets.map(t => original.indexOf(t) + 1).join(", ") + ".",
    artist: "Mình đã loại " + discarded.length + " bài theo nghệ sĩ bạn yêu cầu.",
    keep: "Mình đã lọc danh sách theo yêu cầu.",
    renew: "Mình đã chọn một danh sách mới.",
  };
  const assistantText = summary[edit.kind] + " Playlist hiện có " + songs.length + " bài." +
    (partial ? (songs.length === limit ? " Đã đạt giới hạn 20 bài." : " Kho nhạc chưa đủ bài phù hợp để bù thêm.") : "");
  return { assistantText, summary: summary[edit.kind], songs, journey, partial, preferVietnamese, vietnameseOnly,
    excludedArtists: [...excludedArtists], excludedSongs: [...removed].slice(-100) };
}

function playlistPool(base, options = {}) {
  const analysis = mood.analyzeMood(base.prompt);
  return async stage => {
    const artists = base.source === "artist_match" ? base.matchedArtistIds : [];
    if (artists.length && !base.journey?.length && !analysis.score) {
      const matches = artists.map(_id => ({ _id }));
      return mood.filterExcluded(await mood.findSongsByArtists(matches, 100, options.exclude, options.vietnameseOnly), analysis);
    }
    const artist = artists.length > 1 ? { $in: artists } : artists[0];
    const topics = base.journey?.length
      ? mood.resolveStrictMoodTopics(await mood.getTopics(), stage) : base.matchedTopicIds;
    return mood.findSongsByMood({ ...analysis, mood: stage.mood }, topics, topics, 20, {
      ...options, strictTopicOnly: Boolean(base.journey?.length || analysis.score), fullPool: true, artistId: artist, queryVector: null,
    });
  };
}

async function applyStep(base, edit, getPreferences) {
  const field = edit.artistName ? "artistName" : "artist";
  if (/^(anh ay|co ay|ca si (?:do|nay)|nghe si (?:do|nay)|ho)$/.test(edit[field])) {
    const names = new Set(base.songs.flatMap(song => mood.artistNames(song).map(normalizeText)));
    if (names.size !== 1) return { assistantText: "Bạn muốn chọn nghệ sĩ nào trong danh sách?" };
    edit = { ...edit, [field]: [...names][0] };
  }
  let getPool = playlistPool(base, { vietnameseOnly: base.vietnameseOnly || edit.kind === "vietnamese" });
  if (edit.artistName) {
    const alias = Object.entries(ARTIST_ALIASES).find(([name]) => normalizeText(name) === edit.artistName);
    const name = alias?.[1] || edit.artistName;
    const matches = (await mood.findMatchedArtists(name)).filter(a => normalizeText(a.name) === normalizeText(name));
    if (matches.length !== 1) {
      return { assistantText: "Mình chưa xác định được nghệ sĩ bạn muốn thêm. Bạn cho mình tên đầy đủ nhé." };
    }
    const artist = matches[0];
    edit = { ...edit, artistName: artist.name };
    const exclude = [...base.songs.map(key), ...(base.excludedSongs || [])];
    let pending;
    getPool = () => pending ??= mood.findSongsByArtists([artist], 100, exclude, base.vietnameseOnly);
    if (base.source === "artist_match" && !base.matchedArtistIds.some(id => String(id) === String(artist._id))) {
      base.matchedArtistIds = [...base.matchedArtistIds, artist._id];
      base.title = `${base.title} & ${artist.name}`;
    }
  }
  const preferences = ["remove", "artist", "keep", "shuffle"].includes(edit.kind) ? {} : await getPreferences();
  return revise(base, edit, getPool, preferences);
}

// Apply all steps to a private working list. Only persist a complete turn.
async function editPlaylist({ userId, conversationId, sourcePlaylistId, edit }) {
  const filter = { userId, conversationId };
  if (sourcePlaylistId) filter._id = sourcePlaylistId;
  const undo = edit.kind === "undo";
  const base = await resolveList(filter, undo);
  if (!base?.songs.length) return { assistantText: undo ? "Không có danh sách trước để khôi phục." : "Bạn hãy tạo playlist trong cuộc trò chuyện này trước nhé." };
  const steps = undo ? [] : edit.steps || [edit];
  if (steps.length > 5) return { assistantText: "Bạn chia yêu cầu thành tối đa 5 thao tác mỗi lần nhé." };
  const replies = [];
  let preferences;
  const getPreferences = () => preferences ??= selection.preferences(userId);
  let partial = false;
  for (const step of steps) {
    const result = await applyStep(base, step, getPreferences);
    if (!result.songs) return result;
    if (steps.length > 1 && result.partial) {
      return { assistantText: "Không đủ bài hoặc đã chạm giới hạn 20 bài. Mình giữ nguyên danh sách." };
    }
    partial ||= result.partial;
    replies.push(steps.length > 1 ? result.summary || result.assistantText : result.assistantText);
    Object.assign(base, result);
  }
  if (steps.length > 1) replies.push(`Playlist hiện có ${base.songs.length} bài.`);
  const assistantText = undo ? "Mình đã khôi phục danh sách trước." : replies.join(" ");
  const { songs, journey, excludedArtists, excludedSongs, preferVietnamese } = base;
  const playlist = await MoodPlaylist.create({
    userId, conversationId, title: base.title, prompt: base.prompt, description: assistantText,
    mood: base.mood, energy: base.energy, source: base.source, inputKeywords: base.inputKeywords,
    matchedTopicIds: base.matchedTopicIds.map(t => t._id), matchedArtistIds: base.matchedArtistIds,
    matchStatus: partial ? "partial" : base.matchStatus, journey, excludedArtists, excludedSongs, preferVietnamese,
    vietnameseOnly: base.vietnameseOnly,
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
  const candidates = await playlistPool(base, { exclude, userProfile, recentProfile, vietnameseOnly: base.vietnameseOnly })(stage);
  const blocked = new Set(base.excludedArtists);
  const available = candidates.filter(song => !mood.artistNames(song).some(name => blocked.has(normalizeText(name))));
  const choose = selection.selector(preferences, base.source === "artist_match");
  if (base.vietnameseOnly) return choose(available.filter(isVietnamese), 5, stage.energy);
  const first = base.preferVietnamese ? choose(available.filter(isVietnamese), 5, stage.energy) : [];
  return first.concat(choose(available, 5 - first.length, stage.energy));
}

module.exports = { parseEdit, revise, editPlaylist, continuePlaylist };
