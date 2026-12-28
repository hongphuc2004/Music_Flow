const mongoose = require("mongoose");
const Song = require("../../../models/song.model");

const playable = { isPublic: true, "moderation.status": { $nin: ["BLOCK", "block"] } };
const populateSongs = {
  path: "songs",
  match: playable,
  select: "-lyrics",
  populate: [
    { path: "artists", select: "name avatar" },
    { path: "topicIds", select: "name description" },
  ],
};

// Include nested metadata from multi-tool replies and legacy full song objects.
function mapSongs(metadata, resolve) {
  const next = { ...metadata };
  if (Array.isArray(next.songs)) next.songs = next.songs.map(resolve).filter(Boolean);
  if (next.song) next.song = resolve(next.song) || null;
  if (Array.isArray(next.toolResults)) {
    next.toolResults = next.toolResults.map(tool => ({
      ...tool, metadata: mapSongs(tool.metadata, resolve),
    }));
  }
  return next;
}

const idOf = song => String(song?._id || song?.songId || song?.id || "");

function references(metadata) {
  return mapSongs(metadata, song => idOf(song) ? { _id: idOf(song) } : null);
}

async function refresh(messages, studioArtistId = null) {
  const ids = new Set();
  for (const msg of messages) {
    mapSongs(msg.metadata, song => {
      const id = idOf(song);
      if (mongoose.isObjectIdOrHexString(id)) ids.add(id);
    });
  }
  // Studio also shows the signed-in artist's own unpublished catalog.
  const access = studioArtistId ? { $or: [playable, { artists: studioArtistId }] } : playable;
  const songs = ids.size ? await Song.find({ ...access, _id: { $in: [...ids] } })
    .select("-lyrics").populate(populateSongs.populate).lean() : [];
  const current = new Map(songs.map(song => [idOf(song), song]));
  for (const msg of messages) {
    if (msg.metadata) msg.metadata = mapSongs(msg.metadata, song => current.get(idOf(song)));
  }
}

module.exports = { playable, populateSongs, references, refresh };
