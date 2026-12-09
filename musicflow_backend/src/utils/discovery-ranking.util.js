const compareNewest = (a, b) =>
  new Date(b.createdAt || 0) - new Date(a.createdAt || 0);

const buildCumulativeSongRankings = (songs, limit = 30) =>
  [...songs]
    .sort((a, b) =>
      (b.playCount || 0) - (a.playCount || 0) ||
      (b.likeCount || 0) - (a.likeCount || 0) ||
      compareNewest(a, b)
    )
    .slice(0, limit)
    .map((song, index) => ({
      ...song,
      rank: index + 1,
      cumulativePlayCount: song.playCount || 0,
      rankingSource: song.playCount > 0 ? "musicflow" : "catalog",
    }));

const buildCumulativeArtistRankings = (songs, limit = 30) => {
  const artistsById = new Map();

  for (const song of songs) {
    for (const artist of song.artists || []) {
      const artistId = artist?._id?.toString();
      if (!artistId) continue;

      if (!artistsById.has(artistId)) {
        artistsById.set(artistId, {
          _id: artist._id,
          name: artist.name || "Nghệ sĩ ẩn danh",
          slug: artist.slug || "",
          avatar: artist.avatar || "",
          cumulativePlayCount: 0,
          songCount: 0,
        });
      }

      const entry = artistsById.get(artistId);
      entry.cumulativePlayCount += song.playCount || 0;
      entry.songCount += 1;
    }
  }

  return [...artistsById.values()]
    .sort((a, b) =>
      b.cumulativePlayCount - a.cumulativePlayCount ||
      b.songCount - a.songCount ||
      a.name.localeCompare(b.name)
    )
    .slice(0, limit)
    .map((artist, index) => ({
      ...artist,
      rank: index + 1,
      rankingSource: artist.cumulativePlayCount > 0 ? "musicflow" : "catalog",
    }));
};

const buildMvDiscoveryRankings = (mvs, limit = 30) =>
  [...mvs]
    .sort((a, b) =>
      Number(b.youtubeStats?.viewCount || 0) - Number(a.youtubeStats?.viewCount || 0) ||
      (b.playCount || 0) - (a.playCount || 0) ||
      compareNewest(a, b)
    )
    .slice(0, limit)
    .map((mv, index) => ({
      ...mv,
      rank: index + 1,
      rankingSource: mv.youtubeStats?.fetchedAt
        ? "youtube"
        : mv.playCount > 0
          ? "musicflow"
          : "catalog",
    }));

const buildDiscoveryFallback = ({ songs, mvs, limit = 30 }) => ({
  songs: buildCumulativeSongRankings(songs, limit),
  artists: buildCumulativeArtistRankings(songs, limit),
  mvs: buildMvDiscoveryRankings(mvs, limit),
});

module.exports = { buildDiscoveryFallback };
