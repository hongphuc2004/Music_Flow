const test = require("node:test");
const assert = require("node:assert/strict");
const { buildDiscoveryFallback } = require("../src/utils/discovery-ranking.util");
const { normalizeYoutubeStats, parseCliArgs } = require("../src/scripts/seed-mvs-from-youtube");

test("discovery fallback ranks songs and artists using accumulated MusicFlow plays", () => {
  const songs = [
    {
      _id: "song-a",
      title: "Lower count",
      playCount: 4,
      artists: [{ _id: "artist-a", name: "Artist A" }],
    },
    {
      _id: "song-b",
      title: "Top count",
      playCount: 15,
      artists: [
        { _id: "artist-a", name: "Artist A" },
        { _id: "artist-b", name: "Artist B" },
      ],
    },
  ];

  const fallback = buildDiscoveryFallback({ songs, mvs: [] });

  assert.equal(fallback.songs[0]._id, "song-b");
  assert.equal(fallback.songs[0].rankingSource, "musicflow");
  assert.equal(fallback.artists[0]._id, "artist-a");
  assert.equal(fallback.artists[0].cumulativePlayCount, 19);
});

test("discovery fallback keeps catalog items when no local plays exist", () => {
  const fallback = buildDiscoveryFallback({
    songs: [{
      _id: "song-a",
      title: "Catalog song",
      playCount: 0,
      artists: [{ _id: "artist-a", name: "Artist A" }],
    }],
    mvs: [{ _id: "mv-a", title: "Recent MV", playCount: 0, createdAt: new Date() }],
  });

  assert.equal(fallback.songs[0].rankingSource, "catalog");
  assert.equal(fallback.artists[0].rankingSource, "catalog");
  assert.equal(fallback.mvs[0].rankingSource, "catalog");
});

test("YouTube stats sync stores public counters without inventing missing metrics", () => {
  const fetchedAt = new Date("2026-12-07T00:00:00.000Z");
  const stats = normalizeYoutubeStats({
    id: "abcdefghijk",
    statistics: { viewCount: "1200", likeCount: "37" },
  }, fetchedAt);

  assert.deepEqual(stats, {
    viewCount: 1200,
    likeCount: 37,
    commentCount: null,
    fetchedAt,
  });
  assert.equal(normalizeYoutubeStats({ statistics: {} }, fetchedAt), null);
});

test("YouTube stats sync is opt-in and defaults to dry-run", () => {
  const options = parseCliArgs(["--sync-stats", "--env=prod", "--limit=50"]);

  assert.equal(options.syncStats, true);
  assert.equal(options.envName, "prod");
  assert.equal(options.limit, 50);
  assert.equal(options.shouldApply, false);
});
