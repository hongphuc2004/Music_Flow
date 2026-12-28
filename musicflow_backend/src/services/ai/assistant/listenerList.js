const MoodPlaylist = require("../../../models/mood-playlist.model");
const AssistantMessage = require("../../../models/assistant-message.model");
const { populateSongs, refresh } = require("./assistantSongHistory");

// Artist searches produce song cards without creating a MoodPlaylist. Prefer
// the last card shown in this conversation over an older saved playlist.
async function resolveList(filter, previous = false) {
  if (!filter._id) {
    const query = AssistantMessage.findOne({
      conversationId: filter.conversationId, role: "model", "metadata.index": { $exists: false },
      $or: [{ "metadata.playlistId": { $ne: null } }, { "metadata.songs.0": { $exists: true } }],
    }).sort({ createdAt: -1, _id: -1 }).select("metadata");
    if (previous) query.skip(1);
    const last = await query.lean();
    if (!last && previous) return null;
    if (last?.metadata?.playlistId) {
      filter = { ...filter, _id: last.metadata.playlistId };
    } else if (last) {
      await refresh([last]);
      const { songs, artistId, artist } = last.metadata;
      if (!songs?.length) return null;
      return {
        songs, title: artist || "Danh sách gợi ý", prompt: artist ? "Nhạc của " + artist : "Danh sách gợi ý",
        source: artistId ? "artist_match" : "topic_match", matchedArtistIds: artistId ? [artistId] : [],
        matchedTopicIds: [], matchStatus: "matched",
      };
    }
  }
  return loadPlaylist(filter);
}

function loadPlaylist(filter) {
  return MoodPlaylist.findOne(filter).sort({ createdAt: -1, _id: -1 })
    .populate(populateSongs).populate("matchedTopicIds", "name description").lean();
}

module.exports = { resolveList };
