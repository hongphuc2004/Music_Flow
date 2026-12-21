const test = require("node:test");
const assert = require("node:assert/strict");

const {
  analyzeMood,
  scoreMoodCandidateSong,
  buildPlaylistAssistantText,
} = require("./moodPlaylist.service");
const assistantService = require("./assistant.service");

test("assistant.service loads cleanly and exposes generatePlaylistInternal", () => {
  assert.equal(typeof assistantService.processMessage, "function");
  assert.equal(typeof assistantService.generatePlaylistInternal, "function");
});

test("analyzeMood handles negation and avoids substring false positives", () => {
  const negated = analyzeMood("hôm nay không muốn nghe nhạc buồn, cho nhạc chill đi");
  assert.ok(negated.excludedMoods.includes("sad"), "Expected 'sad' in excludedMoods");
  assert.equal(negated.mood, "chill");

  // 'nho' is a keyword for sad/romantic, should NOT match inside 'nhom'
  const substringSafe = analyzeMood("nhom ban hop mat");
  assert.equal(substringSafe.score, 0);
});

test("scoreMoodCandidateSong scores aiAnalysis moodTags, energyLevel, excludedMoods, and vector similarity", () => {
  const analysis = {
    mood: "sad",
    energy: "low",
    keywords: ["buon", "dem"],
    excludedMoods: ["party"],
  };

  const matchingSong = {
    _id: "s1",
    title: "Đêm mưa",
    topicIds: [],
    aiAnalysis: {
      moodTags: ["buồn", "cô đơn"],
      energyLevel: "low",
      themes: ["mưa đêm"],
      tags: [],
    },
    embedding: { values: [1, 0, 0] },
    playCount: 100,
    likeCount: 20,
  };

  const excludedSong = {
    _id: "s2",
    title: "Quẩy lên",
    topicIds: [{ _id: "t1", name: "Party" }],
    aiAnalysis: {
      moodTags: ["năng lượng"],
      energyLevel: "high",
      themes: [],
      tags: [],
    },
    embedding: { values: [0, 1, 0] },
    playCount: 500,
    likeCount: 100,
  };

  const queryVector = [1, 0, 0];

  const matchRes = scoreMoodCandidateSong(matchingSong, { analysis, queryVector });
  const excludedRes = scoreMoodCandidateSong(excludedSong, { analysis, queryVector });

  assert.ok(matchRes.score > excludedRes.score, `Expected matching song (${matchRes.score}) > excluded song (${excludedRes.score})`);
});

test("buildPlaylistAssistantText produces clean TTS-friendly Vietnamese text without markdown", () => {
  const text = buildPlaylistAssistantText({
    djIntro: "**Mình hiểu cảm giác lúc này của bạn**",
    songs: [
      { title: "A", artists: [{ name: "Sơn Tùng M-TP" }] },
      { title: "B", artists: [{ name: "Đen" }] },
    ],
    matchStatus: "matched",
    source: "topic_match",
    prompt: "nhạc buồn",
    analysis: { mood: "sad" },
  });

  assert.ok(!text.includes("**"), "Should strip markdown formatting");
  assert.ok(text.includes("2 bài hát"), "Should mention exact song count");
  assert.ok(text.includes("Sơn Tùng M-TP"), "Should mention artist name");
});

test("lyrics search strips trailing question and lists matching songs without auto-playing", async () => {
  const searchService = require("./search.service");
  const originalSearchSongs = searchService.searchSongs;
  let capturedQuery = null;

  searchService.searchSongs = async ({ query }) => {
    capturedQuery = query;
    return {
      songs: [
        {
          _id: "fa1",
          title: "Forever Alone",
          artists: [{ name: "JustaTee" }],
          lyrics: "Để lại tháng tư ở đó xa mãi",
        },
        {
          _id: "t4",
          title: "Tháng 4 Là Lời Nói Dối Của Em",
          artists: [{ name: "Hà Anh Tuấn" }],
          lyrics: "Để lại tháng tư xa mãi nơi góc trời",
        },
      ],
    };
  };

  try {
    const res = await assistantService.executeMusicAction({
      intent: "SEARCH_SONG",
      cleanPrompt: "tôi có nhớ 1 điệp khúc: Để lại tháng tư xa mãi cậu tìm được giúp tôi đó là bài gì không",
      query: "tôi có nhớ 1 điệp khúc: Để lại tháng tư xa mãi cậu tìm được giúp tôi đó là bài gì không",
    });

    assert.equal(capturedQuery, "Để lại tháng tư xa mãi");
    assert.ok(!res.clientActions.some((a) => a.type === "PLAY_SONG"), "Should not auto-play when user only asked to identify the song");
    assert.ok(res.clientActions.some((a) => a.type === "SHOW_SEARCH_RESULTS"), "Should emit SHOW_SEARCH_RESULTS");
    assert.equal(res.songs[0].title, "Tháng 4 Là Lời Nói Dối Của Em");
    assert.equal(res.songs.length, 2);
  } finally {
    searchService.searchSongs = originalSearchSongs;
  }
});

test("LLM-extracted isLyrics + lyricsSnippet + artistName bypasses regex and boosts matching artist", async () => {
  const searchService = require("./search.service");
  const originalSearchSongs = searchService.searchSongs;
  let capturedQuery = null;

  searchService.searchSongs = async ({ query }) => {
    capturedQuery = query;
    return {
      songs: [
        {
          _id: "other",
          title: "Cover Tháng 4",
          artists: [{ name: "Unknown Singer" }],
          lyrics: "Để lại tháng tư xa mãi",
        },
        {
          _id: "hat",
          title: "Tháng 4 Là Lời Nói Dối Của Em",
          artists: [{ name: "Hà Anh Tuấn" }],
          lyrics: "Để lại tháng tư xa mãi",
        },
      ],
    };
  };

  try {
    const res = await assistantService.executeMusicAction({
      intent: "SEARCH_SONG",
      isLyrics: true,
      lyricsSnippet: "Để lại tháng tư xa mãi",
      artistName: "Hà Anh Tuấn",
      action: "search",
      cleanPrompt: "nhớ mang máng câu để lại tháng tư xa mãi hình như của Hà Anh Tuấn",
    });

    assert.equal(capturedQuery, "Để lại tháng tư xa mãi");
    assert.equal(res.songs[0].title, "Tháng 4 Là Lời Nói Dối Của Em");
    assert.ok(!res.clientActions.some((a) => a.type === "PLAY_SONG"));
  } finally {
    searchService.searchSongs = originalSearchSongs;
  }
});

test("buildSearchRegexes matches multi-line LRC lyrics with punctuation and timestamps", () => {
  const { buildSearchRegexes } = require("../utils/string.util");
  const regexes = buildSearchRegexes("Cầm tay anh dựa vai anh");
  const lrcLyrics = "[01:18.00]Mùa thu mang giấc mơ quay về\n[01:20.00]Cầm tay anh, [01:21.50]dựa vai anh\n[01:23.00]Kề bên anh nơi này có anh";

  assert.ok(regexes.some((rx) => rx.test(lrcLyrics)), "Expected regexes to match multi-line LRC lyrics with comma/timestamp");
});

test("strict lyrics matcher rejects unrelated songs with scattered words", async () => {
  const searchService = require("./search.service");
  const originalSearchSongs = searchService.searchSongs;

  searchService.searchSongs = async () => ({
    songs: [
      {
        _id: "false1",
        title: "Vì Mẹ Anh Bắt Chia Tay",
        artists: [{ name: "Miu Lê, Karik" }],
        lyrics: "Cầm micro lên anh hát\nĐôi tay này buông lơi\nDựa vào đâu để tin\nBờ vai này hao gầy",
      },
      {
        _id: "false2",
        title: "Còn Anh",
        artists: [{ name: "Vũ" }],
        lyrics: "Anh vẫn ở đây cầm tay em đi qua mùa đông",
      },
    ],
  });

  try {
    const res = await assistantService.executeMusicAction({
      intent: "SEARCH_SONG",
      isLyrics: true,
      lyricsSnippet: "Cầm tay anh dựa vai anh",
      action: "search",
      cleanPrompt: "tôi có nhớ 1 đoạn điệp khúc: Cầm tay anh, dựa vai anh cậu biết đó là bài nào không",
    });

    assert.equal(res.songs.length, 0, "Should NOT fabricate/return unrelated songs with scattered words");
    assert.equal(res.metadata?.type, "search_lyrics_failed");
  } finally {
    searchService.searchSongs = originalSearchSongs;
  }
});

const { parseEdit, revise } = require("./moodEdit.service");
const track = (id, name = id) => ({ _id: id, title: id, artists: [{ _id: name, name }] });

test("local playlist edits preserve journey order, artist exclusions and Vietnamese preference", async () => {
  const base = {
    songs: [track("1", "Vũ."), track("2"), track("3")],
    journey: [
      { label: "Sad", mood: "sad", songIds: ["1", "2"] },
      { label: "Happy", mood: "happy", songIds: ["3"] },
    ],
  };
  const pools = async stage => stage.mood === "sad"
    ? [track("2"), track("4", "Vũ."), track("5"), track("6"), { ...track("7"), topicIds: [{ name: "Nhạc Việt" }] }]
    : [track("5"), track("8")];
  const edited = await revise(base, parseEdit("Bỏ những bài của Vũ đi"), pools);
  assert.deepEqual(edited.songs.map(s => s._id), ["5", "2", "3"]);
  assert.deepEqual(edited.journey[0].songIds, ["5", "2"]);
  const extended = await revise(edited, parseEdit("Thêm 2 bài nữa, ưu tiên nhạc Việt"), pools);
  assert.deepEqual(extended.songs.map(s => s._id), ["5", "2", "7", "3", "8"]);
  assert.deepEqual(extended.journey[1].songIds, ["3", "8"]);
  assert.equal(base.songs[0]._id, "1");
  assert.equal(parseEdit("Thêm bài này vào thư viện"), null);
  assert.equal(parseEdit("Tạo playlist buồn"), null);
});

test("replace by stable id, remove and regenerate without recycling discarded songs", async () => {
  const base = { songs: [track("1"), track("2")] };
  const pool = async () => [track("1"), track("2"), track("3"), track("4"), track("5")];
  const changed = await revise(base, { ...parseEdit("Đổi bài số 1"), songId: "2" }, pool);
  assert.deepEqual(changed.songs.map(s => s._id), ["1", "3"]);
  const renewed = await revise(changed, parseEdit("Tạo lại playlist"), pool);
  assert.deepEqual(renewed.songs.map(s => s._id), ["4", "5"]);
  const removed = await revise(base, parseEdit("Bỏ bài thứ 2"), pool);
  assert.deepEqual(removed.songs.map(s => s._id), ["1"]);
  for (const prompt of ["Đổi bài số 9", "Đổi bài số 1", "Thêm 2 bài", "Tạo lại playlist"]) {
    assert.equal((await revise(base, parseEdit(prompt), async () => [])).songs, undefined);
  }
});

test("edits cap playlists at 20 songs and avoid repeated artists", async () => {
  const base = { songs: Array.from({ length: 19 }, (_, i) => track(String(i), i < 2 ? "A" : String(i))) };
  const edited = await revise(base, parseEdit("Thêm 5 bài nữa"), async () => [track("20", "A"), track("21"), track("22")]);
  assert.equal(edited.songs.length, 20);
  assert.equal(edited.songs.at(-1)._id, "21");
  assert.equal(edited.partial, true);
});

test("assistant edits the selected version for the signed-in listener without a model call", async t => {
  const conversationId = "0123456789abcdef01234567";
  const sourcePlaylistId = "0123456789abcdef01234568";
  const targetSongId = "0123456789abcdef01234569";
  const actorId = "listener";
  const quota = require("./aiQuota.service");
  const MoodPlaylist = require("../models/mood-playlist.model");
  const mood = require("./moodPlaylist.service");
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async () => {});
  t.mock.method(require("../models/assistant-conversation.model"), "findOne", async filter => {
    assert.deepEqual(filter, { _id: conversationId, actorId, actorType: "User", scope: "mood" });
    return { _id: conversationId, save: async () => {} };
  });
  t.mock.method(require("../models/assistant-message.model"), "create", async msg => msg);
  t.mock.method(require("./moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(MoodPlaylist, "findOne", filter => {
    assert.deepEqual(filter, { userId: actorId, conversationId, _id: sourcePlaylistId });
    return { sort() { return this; }, populate() { return this; }, lean: async () => ({
      title: "Chill", prompt: "Nhạc chill", mood: "chill", journey: [], matchedTopicIds: [],
      songs: [track(targetSongId), track("2")], matchStatus: "matched",
    }) };
  });
  t.mock.method(mood, "findSongsByMood", async (...args) => {
    assert.equal(args.at(-1).queryVector, null);
    return [track(targetSongId), track("2"), track("3")];
  });
  t.mock.method(MoodPlaylist, "create", async data => ({ toObject: () => ({ ...data, _id: "new" }) }));
  const request = { actorId, actorRole: "user", actorType: "User", scope: "mood",
    prompt: "Đổi bài số 1", conversationId, sourcePlaylistId, targetSongId };
  const result = await assistantService.processMessage(request);
  assert.equal(result.messages[1].metadata.playlistId, "new");
  assert.deepEqual(result.playlist.songs.map(s => s._id), ["3", "2"]);
  assert.deepEqual(result.playlist.excludedSongs, [targetSongId]);
  assert.deepEqual(result.clientActions, []);
  await assert.rejects(assistantService.processMessage({ ...request, sourcePlaylistId: "bad" }), { status: 400 });
  await assert.rejects(assistantService.processMessage({ ...request, actorRole: "artist" }), { status: 400 });
});

test("DJ uses Vietnam time windows, completion, early skips and playlist edits", () => {
  const { listeningSignals, selector } = require("./moodSelection.service");
  const now = new Date("2026-01-10T13:00:00Z");
  const completed = (artist, hour) => ({
    songId: artist, artistIds: [artist], completed: true,
    playedAt: new Date("2026-01-07T" + hour + ":00:00Z"),
  });
  const signals = listeningSignals([completed("evening", 13), completed("morning", "01")], [{
    songs: [], excludedSongs: ["removed"],
    earlySkips: [{ songId: "skip", artistIds: ["less"], at: now }],
  }], now);
  const input = [track("skip"), track("removed"), track("x", "less"), track("new"),
    track("a", "morning"), track("b", "evening")];
  assert.deepEqual(selector(signals)(input, 6).map(s => s._id), ["b", "a", "new", "x", "removed", "skip"]);
  assert.deepEqual(selector(listeningSignals([], [], now))(input, 6), input);
});

test("DJ continues the last stage locally, honoring exclusions without editing the playlist", async t => {
  const model = require("../models/mood-playlist.model");
  const mood = require("./moodPlaylist.service");
  const { continuePlaylist } = require("./moodEdit.service");
  const base = {
    prompt: "Từ buồn đến vui", mood: "sad", songs: ["first"], excludedArtists: ["vu"],
    excludedSongs: ["removed"], earlySkips: [{ songId: "skipped" }],
    journey: [{ mood: "sad" }, { mood: "happy", energy: "high" }],
  };
  t.mock.method(model, "findOne", query => {
    assert.deepEqual(query, { userId: "owner", _id: "p" });
    return { populate() { return this; }, lean: async () => base };
  });
  t.mock.method(require("./moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(require("./personalization.service"), "getUserMusicProfile", async () => null);
  t.mock.method(require("./adaptiveRecommendation.service"), "getRecentInterestProfile", async () => null);
  t.mock.method(mood, "getTopics", async () => []);
  t.mock.method(mood, "findSongsByMood", async (analysis, topics, ranked, limit, options) => {
    assert.equal(analysis.mood, "happy");
    assert.equal(options.queryVector, null);
    assert.deepEqual(options.exclude, ["first", "removed", "skipped", "queued"]);
    return [track("blocked", "Vũ."), track("1"), track("1"), track("2"), track("3"), track("4"), track("5"), track("6")];
  });
  const batch = await continuePlaylist("owner", "p", ["queued"]);
  assert.deepEqual(batch.map(s => s._id), ["1", "2", "3", "4", "5"]);
  assert.deepEqual(base.songs, ["first"]);
});
