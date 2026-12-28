const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const {
  buildExternalMusicSearchLinks,
  isExactTrackTitle,
  selectAppleMusicTrack,
  selectSpotifyTrack,
  selectYoutubeVideo,
} = require("../src/services/search/externalMusicSearch.service");
const aiIntent = require("../src/services/ai/assistant/aiIntent.service");
const { executeAssistantToolCalls } = require("../src/services/ai/assistant/assistantToolCalls.util");
const AssistantService = require("../src/services/ai/assistant/assistant.service");
const Song = require("../src/models/song.model");
const Artist = require("../src/models/artist.model");
const searchService = require("../src/services/search/search.service");

test("builds safe search links for a title and artist", () => {
  const links = buildExternalMusicSearchLinks("Lạc Trôi & Mưa", "Sơn Tùng M-TP");

  assert.equal(links.length, 2);
  assert.equal(links[0].provider, "youtube_music");
  assert.match(links[0].url, /^https:\/\/music\.youtube\.com\/search\?q=/);
  assert.equal(
    links[1].url,
    "https://open.spotify.com/search/L%E1%BA%A1c%20Tr%C3%B4i%20%26%20M%C6%B0a%20S%C6%A1n%20T%C3%B9ng%20M-TP"
  );
  assert.equal(new URL(links[0].url).searchParams.get("q"), "Lạc Trôi & Mưa Sơn Tùng M-TP");
});

test("returns no links for an empty query", () => {
  assert.deepEqual(buildExternalMusicSearchLinks("  "), []);
});

test("selects only exact Apple Music title and requested artist matches", () => {
  const results = [
    {
      kind: "song",
      trackName: "Giá Như Anh Lặng Im",
      artistName: "Sơn Tùng M-TP",
      trackViewUrl: "https://music.apple.com/vn/album/example/123?i=456",
    },
    {
      kind: "song",
      trackName: "Giá Như Anh Là Em",
      artistName: "Sơn Tùng M-TP",
      trackViewUrl: "https://music.apple.com/vn/album/near-match/123?i=457",
    },
  ];

  const link = selectAppleMusicTrack(results, "Giá Như Anh Lặng Im", "Sơn Tùng M-TP");
  assert.equal(link.isDirectMatch, true);
  assert.equal(link.provider, "apple_music");
  assert.equal(link.url, results[0].trackViewUrl);
  assert.equal(selectAppleMusicTrack(results, "Giá Như Anh Lặng Im", "Hoài Lâm"), null);
});

test("does not choose a direct external link when an exact title has multiple artists", () => {
  const appleTracks = [
    { kind: "song", trackName: "Hello", artistName: "Adele", trackViewUrl: "https://music.apple.com/track/1" },
    { kind: "song", trackName: "Hello", artistName: "Lionel Richie", trackViewUrl: "https://music.apple.com/track/2" },
  ];
  const spotifyTracks = [
    { name: "Hello", artists: [{ name: "Adele" }], external_urls: { spotify: "https://open.spotify.com/track/1" } },
    { name: "Hello", artists: [{ name: "Lionel Richie" }], external_urls: { spotify: "https://open.spotify.com/track/2" } },
  ];
  const youtubeVideos = [
    { id: { videoId: "abcdefghijk" }, snippet: { title: "Hello", channelTitle: "Adele" } },
    { id: { videoId: "lmnopqrstuv" }, snippet: { title: "Hello", channelTitle: "Lionel Richie" } },
  ];

  assert.equal(selectAppleMusicTrack(appleTracks, "Hello"), null);
  assert.equal(selectSpotifyTrack(spotifyTracks, "Hello"), null);
  assert.equal(selectYoutubeVideo(youtubeVideos, "Hello"), null);
  assert.equal(selectAppleMusicTrack(appleTracks, "Hello", "Adele").artist, "Adele");
});

test("selects direct Spotify and YouTube URLs only for exact song metadata", () => {
  const spotify = selectSpotifyTrack([{
    name: "Lạc Trôi",
    artists: [{ name: "Sơn Tùng M-TP" }],
    external_urls: { spotify: "https://open.spotify.com/track/abc123" },
  }], "Lạc Trôi", "Sơn Tùng M-TP");
  assert.equal(spotify.url, "https://open.spotify.com/track/abc123");
  assert.equal(selectSpotifyTrack([{
    name: "Lạc Trôi (Live)",
    artists: [{ name: "Sơn Tùng M-TP" }],
    external_urls: { spotify: "https://open.spotify.com/track/live123" },
  }], "Lạc Trôi", "Sơn Tùng M-TP"), null);

  const youtube = selectYoutubeVideo([{
    id: { videoId: "abcdefghijk" },
    snippet: {
      title: "Sơn Tùng M-TP - Lạc Trôi (Official Music Video)",
      channelTitle: "Sơn Tùng M-TP Official",
    },
  }], "Lạc Trôi", "Sơn Tùng M-TP");
  assert.equal(youtube.url, "https://www.youtube.com/watch?v=abcdefghijk");
  assert.equal(selectYoutubeVideo([{
    id: { videoId: "abcdefghijk" },
    snippet: { title: "Lạc Trôi Remix", channelTitle: "Sơn Tùng M-TP" },
  }], "Lạc Trôi", "Sơn Tùng M-TP"), null);
});

test("normalizes title accents without accepting partial title matches", () => {
  assert.equal(isExactTrackTitle("Lạc Trôi", "lac troi"), true);
  assert.equal(isExactTrackTitle("Lạc Trôi Remix", "Lạc Trôi"), false);
  assert.equal(selectYoutubeVideo([{
    id: { videoId: "abcdefghijk" },
    snippet: { title: "Audio", channelTitle: "Example Channel" },
  }], "Audio").url, "https://www.youtube.com/watch?v=abcdefghijk");
});

test("extracts a specific song from an existence query", () => {
  assert.equal(
    aiIntent.extractSpecificSongExistenceTitle("Có bài Chàng Thề trong hệ thống không"),
    "Chàng Thề"
  );
  assert.equal(
    aiIntent.extractSpecificSongExistenceTitle('Bài "Lạc Trôi" có trong MusicFlow không'),
    "Lạc Trôi"
  );
});

test("keeps broad genre and mood queries out of specific-song search", () => {
  assert.equal(aiIntent.extractSpecificSongExistenceTitle("Có bài nào thuộc Nhạc Hoa không"), null);
  assert.equal(aiIntent.extractSpecificSongExistenceTitle("Có bài nào buồn buồn không"), null);
});

test("classifies a specific existence query before genre intent", () => {
  const result = aiIntent.analyzeIntent("Có bài Chàng Thề trong hệ thống không");
  assert.equal(result.intent, aiIntent.INTENTS.SEARCH_SONG);
  assert.equal(result.songTitle, "Chàng Thề");
});

test("classifies an artist existence query as artist search, not song title search", () => {
  const result = aiIntent.analyzeIntent("có ca sĩ hồ quang hiếu không");
  assert.equal(result.intent, aiIntent.INTENTS.SEARCH_ARTIST);
  assert.equal(result.artistName.toLowerCase(), "hồ quang hiếu");
  assert.equal(aiIntent.extractSpecificSongExistenceTitle("có ca sĩ hồ quang hiếu không"), null);
});

test("routes an artist existence query through artist lookup", async (t) => {
  const prompt = "có ca sĩ hồ quang hiếu không";
  const artist = { _id: "artist-1", name: "Hồ Quang Hiếu" };
  const song = {
    _id: "song-1",
    title: "Con Bướm Xuân",
    artists: [artist],
    playCount: 100,
  };
  const originals = {
    artistFind: Artist.find,
    songFind: Song.find,
    searchSongs: searchService.searchSongs,
    axiosGet: axios.get,
  };
  t.after(() => {
    Artist.find = originals.artistFind;
    Song.find = originals.songFind;
    searchService.searchSongs = originals.searchSongs;
    axios.get = originals.axiosGet;
  });

  Artist.find = () => ({
    select() {
      return this;
    },
    lean: async () => [artist],
  });
  Song.find = (filter) => {
    const matchesArtist = Boolean(filter?.artists?.$in);
    return {
      populate() {
        return this;
      },
      sort() {
        return this;
      },
      limit() {
        return this;
      },
      lean: async () => matchesArtist ? [song] : [],
    };
  };
  searchService.searchSongs = async () => ({ songs: [] });
  axios.get = async () => {
    throw new Error("Network access is disabled in this test");
  };

  const result = await AssistantService.executeMusicAction({
    intentData: {
      intent: aiIntent.INTENTS.SEARCH_SONG,
      songTitle: "ca sĩ hồ quang hiếu",
      artistName: "Hồ Quang Hiếu",
      action: "play",
    },
    cleanPrompt: prompt,
    actorRole: "user",
  });

  assert.equal(result.metadata.type, "search_artist");
  assert.match(result.assistantText, /Hồ Quang Hiếu/);
  assert.equal(result.songs[0]._id, "song-1");
});

test("keeps a song title with an artist attribution in the song-search path", () => {
  const result = aiIntent.analyzeIntent("Có bài Chàng Thề của Hồ Quang Hiếu không");
  assert.equal(result.intent, aiIntent.INTENTS.SEARCH_SONG);
  assert.equal(result.songTitle, "Chàng Thề của Hồ Quang Hiếu");
});

test("does not treat a partial title overlap as an exact song match", () => {
  assert.equal(aiIntent.isExactSongTitleMatch("Giá Như Anh Lặng Im", "Giá Như Anh Là Em"), false);
  assert.equal(aiIntent.isExactSongTitleMatch("Giá Như Anh Lặng Im", "gia nhu anh lang im"), true);
});

test("uses the title asked by the user, not a model-substituted title", () => {
  assert.equal(
    aiIntent.extractSpecificSongExistenceTitle("Có bài Giá Như Anh Là Em không"),
    "Giá Như Anh Là Em"
  );
});

test("executes multiple assistant tools sequentially and merges their results", async () => {
  const executionOrder = [];
  const result = await executeAssistantToolCalls(
    [{ name: "search_music" }, { name: "get_song_story" }],
    async (call) => {
      executionOrder.push(call.name);
      return {
        toolName: call.name,
        assistantText: `${call.name} result`,
        clientActions: [{ type: call.name }],
        songs: [{ _id: "song-1", title: "Lạc Trôi" }],
        metadata: {
          type: call.name,
          externalLinks: [{ url: "https://music.example/song-1" }],
        },
      };
    }
  );

  assert.deepEqual(executionOrder, ["search_music", "get_song_story"]);
  assert.equal(result.assistantText, "search_music result\n\nget_song_story result");
  assert.deepEqual(result.clientActions, [
    { type: "search_music" },
    { type: "get_song_story" },
  ]);
  assert.equal(result.songs.length, 1);
  assert.equal(result.metadata.type, "get_song_story");
  assert.equal(result.metadata.toolResults.length, 2);
  assert.equal(result.metadata.externalLinks.length, 1);
});

test("preserves the existing result shape for a single assistant tool", async () => {
  const result = await executeAssistantToolCalls(
    [{ name: "search_music" }],
    async () => ({
      assistantText: "Search completed",
      clientActions: [{ type: "SHOW_SEARCH_RESULTS" }],
      songs: [{ _id: "song-1", title: "Lạc Trôi" }],
      metadata: { type: "search_music", query: "Lạc Trôi" },
    })
  );

  assert.equal(result.assistantText, "Search completed");
  assert.equal(result.metadata.type, "search_music");
  assert.equal(result.metadata.query, "Lạc Trôi");
  assert.equal("toolResults" in result.metadata, false);
  assert.equal(result.clientActions[0].type, "SHOW_SEARCH_RESULTS");
  assert.equal(result.songs[0].title, "Lạc Trôi");
});

test("continues after an individual assistant tool fails", async () => {
  const result = await executeAssistantToolCalls(
    [{ name: "broken_tool" }, { name: "search_music" }],
    async (call) => {
      if (call.name === "broken_tool") throw new Error("test failure");
      return {
        assistantText: "Search completed",
        clientActions: [],
        songs: [],
        metadata: { type: "search_music" },
      };
    }
  );

  assert.match(result.assistantText, /Mình chưa thể hoàn tất một phần yêu cầu này/);
  assert.match(result.assistantText, /Search completed/);
  assert.equal(result.metadata.toolResults[0].metadata.type, "tool_execution_failed");
  assert.equal(result.metadata.type, "search_music");
});

test("limits the number of assistant tools executed and reports omitted calls", async () => {
  const executed = [];
  const result = await executeAssistantToolCalls(
    [{ name: "one" }, { name: "two" }, { name: "three" }, { name: "four" }],
    async (call) => {
      executed.push(call.name);
      return {
        assistantText: call.name,
        clientActions: [],
        songs: [],
        metadata: {},
      };
    }
  );

  assert.deepEqual(executed, ["one", "two", "three"]);
  assert.match(result.assistantText, /tối đa 3 yêu cầu/);
  assert.equal(result.metadata.truncatedToolCallCount, 1);
});

test("asks the user to choose when MusicFlow has the exact title by multiple artists", async (t) => {
  const candidates = [
    { _id: "song-1", title: "Lạc Trôi", artists: [{ name: "Sơn Tùng M-TP" }], playCount: 100 },
    { _id: "song-2", title: "Lạc Trôi", artists: [{ name: "Tùng Dương" }], playCount: 20 },
  ];
  const originalFind = Song.find;
  t.after(() => {
    Song.find = originalFind;
  });
  Song.find = () => ({
    populate() {
      return this;
    },
    lean: async () => candidates,
  });

  const result = await AssistantService.executeSpecificSongSearch({ title: "Lạc Trôi" });

  assert.equal(result.metadata.type, "song_disambiguation");
  assert.equal(result.metadata.candidateCount, 2);
  assert.match(result.assistantText, /Bạn muốn bản nào/);
  assert.match(result.assistantText, /Sơn Tùng M-TP/);
  assert.match(result.assistantText, /Tùng Dương/);
  assert.equal(result.clientActions[0].type, "SHOW_SEARCH_RESULTS");
  assert.deepEqual(result.songs.map((song) => song._id), ["song-1", "song-2"]);
});

test("uses a requested artist to resolve an otherwise ambiguous song title", async (t) => {
  const candidates = [
    { _id: "song-1", title: "Lạc Trôi", artists: [{ name: "Sơn Tùng M-TP" }], playCount: 100 },
    { _id: "song-2", title: "Lạc Trôi", artists: [{ name: "Tùng Dương" }], playCount: 20 },
  ];
  const originalFind = Song.find;
  t.after(() => {
    Song.find = originalFind;
  });
  Song.find = () => ({
    populate() {
      return this;
    },
    lean: async () => candidates,
  });

  const result = await AssistantService.executeSpecificSongSearch({
    title: "Lạc Trôi của Sơn Tùng",
  });

  assert.equal(result.metadata.type, "search_song");
  assert.equal(result.songs.length, 1);
  assert.equal(result.songs[0]._id, "song-1");
});

test("resolves a numbered choice from a song disambiguation prompt", () => {
  const analysis = aiIntent.analyzeIntent("bài thứ 2", {
    recentSongs: [
      { _id: "song-1", title: "Lạc Trôi", artists: [{ name: "Sơn Tùng M-TP" }] },
      { _id: "song-2", title: "Lạc Trôi", artists: [{ name: "Tùng Dương" }] },
    ],
  });

  assert.equal(analysis.intent, aiIntent.INTENTS.FOLLOW_UP);
  assert.equal(analysis.index, 2);
});

test("preserves a play request when the exact title query is routed through MusicFlow search", async (t) => {
  const song = {
    _id: "song-1",
    title: "Lạc Trôi",
    artists: [{ name: "Sơn Tùng M-TP" }],
    playCount: 100,
  };
  const originalFind = Song.find;
  t.after(() => {
    Song.find = originalFind;
  });
  Song.find = () => ({
    populate() {
      return this;
    },
    lean: async () => [song],
  });

  const result = await AssistantService.executeMusicAction({
    intent: aiIntent.INTENTS.PLAY_MUSIC,
    action: "play",
    songTitle: "Lạc Trôi",
    cleanPrompt: "Có bài Lạc Trôi trong MusicFlow không",
  });

  assert.equal(result.metadata.type, "play_song");
  assert.equal(result.clientActions[0].type, "PLAY_SONG");
  assert.equal(result.songs[0]._id, "song-1");
});
