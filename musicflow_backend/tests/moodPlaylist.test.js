const test = require("node:test");
const assert = require("node:assert/strict");

const {
  analyzeMood,
  filterExcluded,
  scoreMoodCandidateSong,
  buildPlaylistAssistantText,
} = require("../src/services/ai/mood/moodPlaylist.service");
const assistantService = require("../src/services/ai/assistant/assistant.service");

const codingPrompt = "Tìm cho mình 5 bài nhạc không lời có vibe chill, nhịp chậm, hợp ngồi code.";

test("lyric identification outranks moods and does not treat the excerpt as a command", () => {
  const intent = require("../src/services/ai/assistant/aiIntent.service");
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  for (const prompt of [
    "Bài hát có lời 'em ơi đừng khóc' là bài gì?",
    "Bài hát có lời em ơi đừng khóc là bài gì?",
    "Bài nào có câu “em ơi đừng khóc”?",
    "Tìm bài hát theo lời: em ơi đừng khóc",
    "Có bài nào có câu em ơi đừng khóc không?",
    "Mình nhớ đoạn lời: em ơi đừng khóc",
    "Tôi có nhớ 1 đoạn lyric : em ơi đừng khóc là bài gì",
    "Tui chỉ nhớ một đoạn lyrics:em ơi đừng khóc",
    "Mình còn nhớ một đoạn lời bài hát là em ơi đừng khóc",
    "Tôi có nhớ 1 đoạn điệp khúc: em ơi đừng khóc, cậu biết đó là bài nào không?",
    "toi co nho 1 doan lyric: em ơi đừng khóc la bai gi?",
    "Lời bài hát có câu em ơi đừng khóc",
    "‘em ơi đừng khóc’ thuộc bài nào?",
  ]) {
    assert.deepEqual(routeListener(prompt), { kind: "local", intent: "SEARCH_SONG",
      isLyrics: true, lyricsSnippet: "em ơi đừng khóc" }, prompt);
    assert.equal(intent.analyzeIntent(prompt).isLyrics, true);
    assert.equal(intent.extractSpecificSongExistenceTitle(prompt), null);
  }
  for (const prompt of ["Gợi ý nhạc buồn để khóc", "Tìm nhạc không lời", "Tìm bài 'Đừng Khóc'",
    "Giải thích ý nghĩa câu hát 'em ơi đừng khóc'", "Tìm bài hát có lời vui vẻ để nghe"]) {
    assert.equal(intent.identifyLyrics(prompt), null);
  }
});

test("separates conversational framing from the same song clue across question forms", () => {
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  const clue = "sau cơn mưa sẽ vỡ tan tành";
  const check = (prompt, expected) => assert.deepEqual(routeListener(prompt), {
    kind: "local", intent: "SEARCH_SONG", isLyrics: true, lyricsSnippet: expected,
  }, prompt);
  for (const intro of ["", "Cậu có biết ", "Bạn ơi, cho mình hỏi: ", "Có ai biết ", "Mình muốn hỏi "]) {
    for (const ending of ["là bài hát nào không", "nằm trong ca khúc nào vậy bạn?", "thuộc bài gì nhỉ?", "là bài tên gì thế?"]) {
      check(intro + clue + " " + ending, clue);
    }
  }
  check("cau co biet sau con mua se vo tan tanh la bai hat nao ko?", "sau con mua se vo tan tanh");
  check("Bạn có biết bài nào có câu " + clue + " không?", clue);
  check("Câu hát “cậu có biết hôm nay” thuộc bài gì?", "cậu có biết hôm nay");
  check("Có biết hôm nay là bài gì?", "Có biết hôm nay");
  check("Mình nhớ đoạn lời: em còn nhớ không?", "em còn nhớ không");
});

test("literal lyric search distinguishes a title match from lyric evidence and never falls back to Sad", async t => {
  t.mock.method(require("../src/models/artist.model"), "find", () => ({ select() { return this; }, lean: async () => [] }));
  const Song = require("../src/models/song.model");
  const sift = require("sift").default;
  const fetch = t.mock.method(global, "fetch", async () => assert.fail("unexpected inference"));
  const match = { _id: "1", isPublic: true, title: "Test", artists: [{ name: "A" }],
    lyrics: "[00:01.00]Em ơi,\n[00:02.00]đừng khóc" };
  const rows = [
    { ...match, isPublic: false }, { ...match, moderation: { status: "BLOCK" } },
    { ...match, title: "Em ơi đừng khóc", lyrics: "", aiAnalysis: { moodTags: ["Sad"] } },
    { ...match, _id: "other", lyrics: "Em ơi đừng khócnhé" },
  ];
  t.mock.method(Song, "find", filter => ({
    select() { return this; }, populate() { return this; }, sort() { return this; },
    limit() { return this; }, lean: async () => rows.filter(sift(filter)),
  }));
  const search = cleanPrompt => assistantService.executeMusicAction({
    actorRole: "user", cleanPrompt, intent: "SEARCH_GENRE", genre: "Sad", action: "play",
  });
  const titleOnly = await search("Bài hát có lời 'em ơi đừng khóc' là bài gì?");
  assert.equal(titleOnly.metadata.type, "search_music");
  assert.match(titleOnly.assistantText, /khớp tên bài/);
  assert.equal(titleOnly.metadata.externalLinks, undefined);
  rows.splice(2, 1);
  const missing = await search("Bài hát có lời 'em ơi đừng khóc' là bài gì?");
  assert.ok(missing.metadata.externalLinks);
  assert.equal(missing.metadata.type, "search_lyrics_failed");
  assert.equal(missing.metadata.query, "em ơi đừng khóc");
  assert.equal(missing.songs.length, 0);
  assert.doesNotMatch(missing.assistantText, /Sad/);
  rows.push(match);
  const result = await search("Bai hat co loi em oi dung khoc la bai gi?");
  assert.equal(result.metadata.type, "search_lyrics_results");
  assert.equal(result.songs.length, 1);
  assert.match(result.assistantText, /Test - A/);
  assert.equal(result.songs[0].lyrics, undefined);
  assert.deepEqual(result.clientActions.map(a => a.type), ["SHOW_SEARCH_RESULTS"]);
  assert.equal(fetch.mock.callCount(), 0);
});

test("song lookup checks title, artist, and lyrics before suggesting external services", async t => {
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  const sift = require("sift").default;
  const artist = { _id: "a", name: "Ban Nhạc Mẫu" };
  const row = { _id: "1", title: "Vườn Mây Xanh", artists: [artist._id], isPublic: true,
    lyrics: "[01:00.00]Một cụm từ,\n[01:01.20]dùng để kiểm thử" };
  const rows = [row, { ...row, _id: "2", isPublic: false }, { ...row, _id: "3", moderation: { status: "BLOCK" } }];
  t.mock.method(require("../src/models/artist.model"), "find", filter => ({
    select() { return this; }, lean: async () => [artist].filter(sift(filter)),
  }));
  t.mock.method(require("../src/models/song.model"), "find", filter => ({
    select() { return this; }, populate() { return this; }, sort() { return this; }, limit() { return this; },
    lean: async () => rows.filter(sift(filter)).map(song => ({ ...song, artists: [artist] })),
  }));
  for (const [cleanPrompt, reason] of [
    ["Tìm cho mình 1 bài hát tên Vuon May", "khớp tên bài"],
    ["Tìm bài hát cum tu dung de kiem thu", "khớp lời bài hát"],
    ["Tôi nhớ đoạn lyric: cụm từ này để kiểm thử là bài gì?", "khớp gần đúng lời bài hát"],
    ["Tìm bài hát Ban Nhạc Mẫu", "khớp nghệ sĩ"],
    ["Tìm bài hát Vườn Mây Xanh Ban Nhạc Mẫu", "khớp tên bài, nghệ sĩ"],
    ["Tìm bài hát Vườn Mây Xanh của Người Khác", "khớp tên bài"],
  ]) {
    const route = routeListener(cleanPrompt);
    assert.equal(route.kind, "local", cleanPrompt);
    const res = await assistantService.executeMusicAction({ ...route, cleanPrompt, actorRole: "user", localOnly: true });
    assert.ok(res.assistantText.includes(reason), res.assistantText);
    assert.equal(res.metadata.externalLinks, undefined);
    assert.deepEqual(res.songs.map(song => song._id), ["1"]);
    assert.equal(res.songs[0].lyrics, undefined);
  }
  const play = await assistantService.executeMusicAction({ intent: "PLAY_MUSIC", songTitle: "Vườn Mây", cleanPrompt: "Phát Vườn Mây" });
  assert.equal(play.clientActions[0].type, "SHOW_SEARCH_RESULTS");
});

test("chat keeps all distinct title, lyric and artist hits, playing only the requested exact track", async t => {
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  const sift = require("sift").default;
  const performer = { _id: "p", name: "Pin Dự Phòng" };
  const rows = [
    { _id: "1", title: "Pin Dự Phòng", lyrics: "Pin dự phòng", artists: [] },
    { _id: "2", title: "Test", lyrics: "Pin dự phòng", artists: [] },
    { _id: "3", title: "Test", artists: ["p"] },
  ];
  t.mock.method(require("../src/models/artist.model"), "find", filter => ({
    select() { return this; }, lean: async () => [performer].filter(sift(filter)),
  }));
  t.mock.method(require("../src/models/song.model"), "find", filter => ({
    select() { return this; }, populate() { return this; }, sort() { return this; }, limit() { return this; },
    lean: async () => rows.map(row => ({ ...row, isPublic: true })).filter(sift(filter))
      .map(row => ({ ...row, artists: row.artists.map(() => performer) })),
  }));
  const run = cleanPrompt => assistantService.executeMusicAction({
    ...routeListener(cleanPrompt), cleanPrompt, actorRole: "user", localOnly: true,
  });
  for (const prompt of ["có bài pin dự phòng không", "Bài nào có câu 'pin dự phòng'?", "Phát bài Pin Dự Phòng"]) {
    const result = await run(prompt);
    assert.deepEqual(result.metadata.songs.map(s => s._id).sort(), ["1", "2", "3"]);
    assert.equal(result.metadata.matchReasons["1"], "tên bài, lời bài hát");
    assert.ok(result.metadata.songs.every(s => !("lyrics" in s)));
    assert.deepEqual(result.clientActions.map(a => a.type), [prompt.startsWith("Phát") ? "PLAY_SONG" : "SHOW_SEARCH_RESULTS"]);
    if (prompt.startsWith("Phát")) assert.equal(result.clientActions[0].payload.songId, "1");
  }
  for (let i = 4; i <= 8; i++) rows.push({ ...rows[1], _id: String(i) });
  assert.equal((await run("Tìm bài Pin Dự Phòng")).songs.length, 8);
});

test("an artist name takes precedence over a country alias", async t => {
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  const cleanPrompt = "Tìm bài hát Trung Quân";
  const artist = { _id: "singer", name: "Trung Quân" };
  t.mock.method(require("../src/models/artist.model"), "find", () => ({ select() { return this; }, lean: async () => [artist] }));
  t.mock.method(require("../src/models/song.model"), "find", () => ({
    select() { return this; }, populate() { return this; }, sort() { return this; }, limit() { return this; },
    lean: async () => [{ _id: "song", title: "Test", artists: [artist] }],
  }));
  const result = await assistantService.executeMusicAction({
    ...routeListener(cleanPrompt), cleanPrompt, actorRole: "user", localOnly: true,
  });
  assert.equal(result.metadata.type, "search_artist");
  assert.equal(result.metadata.artist, artist.name);
});

test("a constrained recommendation is not an existence lookup or playlist creation", () => {
  const intent = require("../src/services/ai/assistant/aiIntent.service");
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  for (const prompt of [codingPrompt, "Tim nam bai nhac khong loi chill nhip cham de lap trinh"]) {
    assert.equal(intent.extractSpecificSongExistenceTitle(prompt), null);
    assert.deepEqual(routeListener(prompt), { kind: "local", intent: "RECOMMEND_SONG",
      count: 5, instrumental: true, mood: "chill", tempo: "slow", context: "coding" });
    assert.equal(intent.analyzeIntent(prompt).intent, "RECOMMEND_SONG");
  }
  assert.equal(intent.recommendationFilters("Tìm 3 bài lofi không lời").genre, "lofi");
  assert.equal(intent.recommendationFilters("Tìm 3 bài nhạc buồn").mood, "sad");
  for (const prompt of ['Tìm bài "Chill"', "Tìm bài Bản Nhạc Không Lời", "Tìm bài hát của Vũ",
    "Tạo playlist chill 10 bài", "Tìm bài có câu hát chill", "Tìm nhạc như bài trước"]) {
    assert.equal(intent.recommendationFilters(prompt), null, prompt);
  }
});

test("listener filters actual catalog predicates and returns full, partial or empty suggestions", async t => {
  const sift = require("sift").default;
  const Song = require("../src/models/song.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const conversationId = "0123456789abcdef01234567";
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async () => {});
  t.mock.method(require("../src/models/assistant-conversation.model"), "findOne",
    async () => ({ _id: conversationId, save: async () => {} }));
  t.mock.method(require("../src/models/assistant-message.model"), "create", async msg => msg);
  t.mock.method(mood, "getTopics", async () => [{ _id: "topic", name: "Nhạc không lời" }]);
  const fetch = t.mock.method(global, "fetch", async () => assert.fail("no external call"));
  const base = { isPublic: true, title: "Test", topicIds: ["topic"],
    aiAnalysis: { tags: ["nhịp chậm"], moodTags: ["Chill"] } };
  const invalid = [
    { ...base, moderation: { audioTrackType: "vocal" } },
    { ...base, topicIds: [], lyrics: "" },
    { ...base, isPublic: false },
    { ...base, moderation: { status: "BLOCK" } },
    { ...base, aiAnalysis: { moodTags: ["chill"], tags: ["uptempo"] } },
    { ...base, aiAnalysis: { tags: ["slow"] } },
  ];
  const valid = Array.from({ length: 6 }, (_, i) => ({ ...base, _id: String(i) }));
  valid[1] = { ...base, _id: "1", topicIds: [], moderation: { audioTrackType: "instrumental" },
    aiAnalysis: { tags: ["slow", "study", "lo-fi"] } };
  let available;
  t.mock.method(Song, "find", filter => ({
    select() { return this; }, populate() { return this; }, sort() { return this; },
    limit(n) { this.n = n; return this; },
    async lean() { return [...invalid, ...valid.slice(0, available)].filter(sift(filter)).slice(0, this.n); },
  }));
  for (available of [6, 2, 0]) {
    const res = await assistantService.processMessage({ actorId: "listener", actorRole: "user",
      actorType: "User", scope: "mood", prompt: codingPrompt, conversationId });
    assert.equal(res.songs.length, Math.min(available, 5));
    assert.ok(res.songs.every(song => song._id));
    assert.equal(res.metadata.partial, available < 5);
    assert.equal(res.playlist, null);
    assert.doesNotMatch(res.assistantText, /chưa có bài "|cho mình 5 bài/);
    if (available) {
      assert.equal(res.songs[0]._id, "1");
      assert.deepEqual(res.clientActions[0].payload.songs, res.songs);
    } else assert.match(res.assistantText, /không lời, chill, nhịp chậm để lập trình/);
    if (available === 2) assert.match(res.assistantText, /2\/5/);
    if (available < 5) {
      assert.equal(res.metadata.externalLinks.length, 2);
      for (const link of res.metadata.externalLinks) {
        assert.match(decodeURIComponent(link.url), /instrumental chill slow coding/);
      }
    } else assert.equal(res.metadata.externalLinks, undefined);
  }
  invalid.push({ ...base, _id: "uncertain", aiAnalysis: { moodTags: ["chill"], energyLevel: "low" } });
  const search = cleanPrompt => assistantService.executeMusicAction({
    actorRole: "user", cleanPrompt, intent: "SEARCH_SONG", songTitle: cleanPrompt,
  });
  const alternative = await search(codingPrompt);
  assert.deepEqual(alternative.songs.map(s => s._id), ["uncertain"]);
  assert.equal(alternative.metadata.matchedCount, 0);
  assert.deepEqual(alternative.metadata.unverified, ["tempo"]);
  assert.match(alternative.assistantText, /chưa xác nhận được nhịp chậm/);
  assert.equal((await search(codingPrompt + " Bắt buộc nhịp chậm.")).songs.length, 0);
  assert.equal(fetch.mock.callCount(), 0);
});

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

test("wake-up requests select energetic music even when the listener is sleepy", () => {
  for (const prompt of [
    "tôi buồn ngủ quá có nhạc nào khiến tinh thần tỉnh táo hơn không",
    "toi buon ngu qua, cho nhac de tinh tao hon",
    "Nhạc để tỉnh ngủ",
    "Nhạc làm việc đêm cho hết buồn ngủ",
  ]) {
    const analysis = analyzeMood(prompt);
    assert.equal(analysis.mood, "energetic", prompt);
    assert.equal(analysis.energy, "high");
    assert.ok(analysis.topics.includes("EDM"));
    assert.deepEqual(filterExcluded([
      { _id: "1", topicIds: [{ name: "Sad" }] },
      { _id: "2", aiAnalysis: { moodTags: ["buồn"] } },
      { _id: "3", aiAnalysis: { energyLevel: "low" } },
      { _id: "4", aiAnalysis: { energyLevel: "high", moodTags: ["năng lượng"] } },
    ], analysis).map(s => s._id), ["4"]);
  }
});

test("sleepiness is neither sadness nor an implicit sad-to-happy journey", () => {
  const { journeyFor } = require("../src/services/ai/mood/moodSelection.service");
  assert.equal(analyzeMood("tôi đang buồn ngủ").score, 0);
  assert.equal(analyzeMood("tôi buồn ngủ muốn nghe nhạc dễ ngủ").mood, "sleep");
  assert.equal(analyzeMood("không muốn tỉnh táo mà muốn ngủ").mood, "sleep");
  assert.equal(analyzeMood("nhạc buồn").mood, "sad");
  assert.equal(analyzeMood("buồn ngủ quá muốn nghe nhạc vui").mood, "happy");
  assert.equal(journeyFor("buồn ngủ quá muốn nghe nhạc vui"), null);
  assert.ok(journeyFor("tạo playlist từ buồn đến vui"));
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

function emptyCatalog(t) {
  t.mock.method(require("../src/models/artist.model"), "find", () => ({ select() { return this; }, lean: async () => [] }));
  t.mock.method(require("../src/models/song.model"), "find", () => ({
    select() { return this; }, populate() { return this; }, sort() { return this; },
    limit() { return this; }, lean: async () => [],
  }));
}

test("lyrics search strips trailing question and lists matching songs without auto-playing", async t => {
  emptyCatalog(t);
  const searchService = require("../src/services/search/search.service");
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

test("LLM-extracted isLyrics + lyricsSnippet + artistName bypasses regex and boosts matching artist", async t => {
  emptyCatalog(t);
  const searchService = require("../src/services/search/search.service");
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
  const { buildSearchRegexes } = require("../src/utils/string.util");
  const regexes = buildSearchRegexes("Cầm tay anh dựa vai anh");
  const lrcLyrics = "[01:18.00]Mùa thu mang giấc mơ quay về\n[01:20.00]Cầm tay anh, [01:21.50]dựa vai anh\n[01:23.00]Kề bên anh nơi này có anh";

  assert.ok(regexes.some((rx) => rx.test(lrcLyrics)), "Expected regexes to match multi-line LRC lyrics with comma/timestamp");
});

test("strict lyrics matcher rejects unrelated songs with scattered words", async t => {
  emptyCatalog(t);
  const searchService = require("../src/services/search/search.service");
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

test("geminiRouter filters non-text models and appends discovered models as dynamic fallback", async () => {
  const geminiRouter = require("../src/services/ai/providers/geminiRouter.service");

  assert.equal(geminiRouter.isTextChatModelCandidate("gemini-4-hydrogen", true), true);
  assert.equal(geminiRouter.isTextChatModelCandidate("gemini-3.8-flash-tts", true), false);
  assert.equal(geminiRouter.isTextChatModelCandidate("gemini-nano-banana-3", true), false);
  assert.equal(geminiRouter.isTextChatModelCandidate("lyria-4", true), false);
  assert.equal(geminiRouter.isTextChatModelCandidate("gemma-4-31b-it", true), false);

  geminiRouter.discoveredModels.set("gemini-9-future-flash-lite", {
    discoveredAt: new Date().toISOString(),
  });

  try {
    assert.equal(geminiRouter.getRemainingRpd("gemini-9-future-flash-lite"), Infinity);
    const candidates = await geminiRouter.getCandidateModels({ requiresTools: true, userTier: "basic" });
    assert.ok(candidates.includes("gemini-2.5-flash"), "Should include tier pool model");
    assert.ok(candidates.includes("gemini-9-future-flash-lite"), "Should include dynamically discovered fallback model");
  } finally {
    geminiRouter.discoveredModels.delete("gemini-9-future-flash-lite");
  }
});

test("Gemini only accepts explicit daily request violations for this model", () => {
  const { dailyViolation } = require("../src/services/ai/providers/geminiQuota.service");
  const model = "gemini-test";
  const violation = {
    quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier",
    quotaDimensions: { model },
    quotaValue: "137",
  };
  const details = [{ violations: [violation] }];
  const error = { status: 429, errorDetails: details };
  assert.deepEqual(dailyViolation(error, model), { action: "exhaust", limit: 137 });
  assert.equal(dailyViolation(error, "gemini-other"), null);
  assert.equal(dailyViolation({ message: "Quota exceeded" }, model), null);
  violation.quotaValue = "0";
  assert.equal(dailyViolation({ response: { data: { error: { details } } } }, model).limit, 0);
  delete violation.quotaValue;
  assert.deepEqual(dailyViolation(error, model), { action: "exhaust", limit: null });
  for (const id of ["GenerateRequestsPerMinutePerProjectPerModel", "GenerateTokensPerDayPerProject"]) {
    violation.quotaId = id;
    assert.equal(dailyViolation(error, model), null);
  }
});

test("Google quota sync reads paginated daily effective limits only for exact models and tier", async t => {
  const { GoogleAuth } = require("google-auth-library");
  const { fetchProjectRpd } = require("../src/services/ai/providers/geminiQuota.service");
  const metric = "generativelanguage.googleapis.com/generate_content_free_tier_requests";
  const daily = {
    unit: "1/d/{project}/{model}",
    quotaBuckets: [
      { dimensions: { model: "gemini-test" }, effectiveLimit: "137", defaultLimit: "20" },
      { dimensions: { model: "gemini-disabled" }, effectiveLimit: "0" },
      { dimensions: { model: "gemini-unknown" }, effectiveLimit: "-1" },
      { dimensions: { model: "gemini-test", location: "us" }, effectiveLimit: "4" },
      { dimensions: {}, effectiveLimit: "500" },
    ],
  };
  const minute = { unit: "1/min/{project}", quotaBuckets: [{ dimensions: { model: "gemini-test" }, effectiveLimit: "3" }] };
  t.mock.method(GoogleAuth.prototype, "getClient", async () => ({
    request: async ({ params }) => {
      assert.equal(params.view, "FULL");
      if (!params.pageToken) return { data: { nextPageToken: "next", metrics: [
        { metric: metric.replace("free", "paid"), consumerQuotaLimits: [daily] },
      ] } };
      assert.equal(params.pageToken, "next");
      return { data: { metrics: [{ metric, consumerQuotaLimits: [minute, daily] }] } };
    },
  }));
  const limits = await fetchProjectRpd("123456", "free");
  assert.deepEqual(Object.fromEntries(limits), { "gemini-test": 137, "gemini-disabled": 0 });
});

const { parseEdit, revise } = require("../src/services/ai/mood/moodEdit.service");
const track = (id, name = id) => ({ _id: id, title: id, artists: [{ _id: name, name }] });

test("artist additions understand spoken counts and distinguish mixing from appending", () => {
  for (const prompt of ["trộn lẫn thêm năm bài của Hoàng Dũng", "xen kẽ 5 ca khúc của Hoàng Dũng vào danh sách này"]) {
    assert.deepEqual(parseEdit(prompt), {
      kind: "add", artistName: "hoang dung", count: 5, interleave: true,
    });
  }
  assert.deepEqual(parseEdit("Thêm ba bài hát của ca sĩ Hoàng Dũng nhé"), {
    kind: "add", artistName: "hoang dung", count: 3, interleave: false,
  });
  assert.equal(parseEdit("Phát năm bài của Hoàng Dũng"), null);
});

test("artist mix uses the latest search card, saves the new order and refunds an unmatched edit", async t => {
  const Message = require("../src/models/assistant-message.model");
  const Playlist = require("../src/models/mood-playlist.model");
  const Song = require("../src/models/song.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const actorId = "listener";
  const conversationId = "0123456789abcdef01234567";
  const original = Array.from({ length: 10 }, (_, i) => track(String(i + 1).padStart(24, "0"), "Đức Phúc"));
  const extra = Array.from({ length: 6 }, (_, i) => track("new" + i, "Hoàng Dũng"));
  const charges = [];
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async (_, consumed) => charges.push(consumed));
  t.mock.method(require("../src/models/assistant-conversation.model"), "findOne", async filter => {
    assert.equal(filter.actorId, actorId);
    assert.equal(filter._id, conversationId);
    return { _id: conversationId, save: async () => {} };
  });
  t.mock.method(Message, "findOne", filter => {
    assert.equal(filter.conversationId, conversationId);
    assert.equal(filter.role, "model");
    return {
      sort(order) { assert.deepEqual(order, { createdAt: -1, _id: -1 }); return this; },
      select() { return this; },
      lean: async () => ({ metadata: { type: "search_artist", artistId: "old", artist: "Đức Phúc",
        songs: original.map(({ _id }) => ({ _id })) } }),
    };
  });
  t.mock.method(Song, "find", filter => {
    assert.equal(filter.isPublic, true);
    return { select() { return this; }, populate() { return this; }, lean: async () => [...original].reverse() };
  });
  const saved = [];
  t.mock.method(Message, "create", async msg => {
    if (msg.role === "model") saved.push(msg.metadata);
    return { ...msg };
  });
  t.mock.method(Playlist, "findOne", () => assert.fail("an older playlist must not override the search card"));
  const created = t.mock.method(Playlist, "create", async data => {
    assert.equal(data.userId, actorId);
    assert.equal(data.conversationId, conversationId);
    assert.deepEqual(data.matchedArtistIds, ["old", "new"]);
    return { toObject: () => ({ ...data, _id: "mix" }) };
  });
  t.mock.method(require("../src/services/ai/mood/moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(mood, "findMatchedArtists", async () => [{ _id: "new", name: "Hoàng Dũng" }]);
  t.mock.method(mood, "findSongsByArtists", async (artists, limit, exclude) => {
    assert.deepEqual(artists.map(a => a._id), ["new"]);
    assert.deepEqual(exclude, original.map(s => s._id));
    return [original[0], extra[0], ...extra];
  });
  const request = { actorId, actorRole: "user", actorType: "User", scope: "mood",
    prompt: "trộn lẫn thêm năm bài của Hoàng Dũng", conversationId };
  const result = await assistantService.processMessage(request);
  assert.equal(result.songs.length, 15);
  assert.deepEqual(result.songs.filter((_, i) => i % 3 !== 2), original);
  assert.deepEqual(result.songs.filter((_, i) => i % 3 === 2), extra.slice(0, 5));
  assert.deepEqual(saved[0].songs, result.songs.map(({ _id }) => ({ _id })));
  assert.match(result.assistantMessage, /5 bài của Hoàng Dũng/);
  const missing = await assistantService.processMessage({ ...request, prompt: "thêm 5 bài của Hoàng Dũng khác" });
  assert.equal(missing.playlist, null);
  assert.equal(created.mock.callCount(), 1);
  assert.deepEqual(charges, [true, false]);
});

test("spoken positions work across playback and edits without consuming titles", () => {
  const { cleanText } = require("../src/services/ai/assistant/aiIntent.service");
  assert.equal(cleanText("liệt kê Ký Ức của Kỳ Phương"), "liệt kê Ký Ức của Kỳ Phương");
  assert.equal(cleanText("mik k nghe đc"), "mình không nghe được");
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  const words = ["nhất", "hai", "ba", "tư", "năm", "sáu", "bảy", "tám", "chín", "mười",
    "mười một", "mười hai", "mười ba", "mười bốn", "mười lăm", "mười sáu", "mười bảy", "mười tám", "mười chín", "hai mươi"];
  for (const [i, word] of words.entries()) {
    for (const slot of ["thứ " + word, "số " + (i + 1)]) {
      for (const verb of ["phát", "bật", "mở", "nghe"]) {
        assert.equal(routeListener(verb + " bài " + slot).index, i + 1);
      }
      for (const verb of ["đổi", "bỏ", "thay"]) {
        assert.equal(parseEdit(verb + " bài " + slot).index, i);
      }
    }
  }
  assert.notEqual(routeListener("phát bài Mười Năm của Đen").kind, "playIndex");
  assert.deepEqual(parseEdit("bỏ bài 2, 4, 6").indexes, [1, 3, 5]);
  assert.equal(parseEdit("đổi bài ba thành bài của Hoàng Dũng").artistName, "hoang dung");
});

test("voice and chat share a list across playback, compound edits, failure and undo", async t => {
  const Message = require("../src/models/assistant-message.model");
  const Playlist = require("../src/models/mood-playlist.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const conversationId = "0123456789abcdef01234567";
  const original = ["A", "B", "C"].map(id => ({ ...track(id), title: "Trùng tên", audioUrl: id }));
  const lists = new Map([["original", { songs: original, matchedTopicIds: [], prompt: "nhạc vui", mood: "happy" }]]);
  const history = [{ playlistId: "original" }];
  const charges = [];
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async (_, used) => charges.push(used));
  t.mock.method(require("../src/models/assistant-conversation.model"), "findOne", async () =>
    ({ _id: conversationId, save: async () => {} }));
  t.mock.method(Message, "create", async msg => {
    if (msg.role === "model" && msg.metadata.songs?.length) history.unshift(msg.metadata);
    return { ...msg };
  });
  t.mock.method(Message, "findOne", filter => ({
    sort() { return this; }, select() { return this; }, skip(n) { this.offset = n; return this; },
    async lean() {
      assert.deepEqual(filter["metadata.index"], { $exists: false });
      return { metadata: history.filter(m => m.index == null)[this.offset || 0] };
    },
  }));
  t.mock.method(Playlist, "findOne", filter => ({
    sort() { return this; }, populate() { return this; },
    async lean() {
      assert.equal(filter.userId, "listener");
      assert.equal(filter.conversationId, conversationId);
      return structuredClone(lists.get(filter._id));
    },
  }));
  const extra = [track("D", "Hoàng Dũng"), track("E", "Vũ")];
  t.mock.method(Playlist, "create", async data => {
    const _id = String(lists.size);
    lists.set(_id, { ...data, songs: data.songs.map(id => [...original, ...extra].find(s => s._id === id)) });
    return { toObject: () => ({ ...data, _id }) };
  });
  t.mock.method(require("../src/services/ai/mood/moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(mood, "findMatchedArtists", async () => extra.map(s => s.artists[0]));
  t.mock.method(mood, "findSongsByArtists", async ([artist]) => extra.filter(s => s.artists[0].name === artist.name));
  const send = (prompt, mode = "chat") => assistantService.processMessage({
    actorId: "listener", actorRole: "user", actorType: "User", scope: "mood", conversationId, prompt, mode,
  });
  const ids = result => result.songs.map(s => s._id);
  const play = await send("phát từ bài thứ hai", "voice");
  assert.deepEqual(ids(play.clientActions[0].payload), ["B", "C"]);
  assert.equal((await send("phát bài cuối")).clientActions[0].payload.songId, "C");
  assert.match((await send("phát bài 8")).assistantText, /3 bài/);
  const recap = await send("đừng phát, chỉ liệt kê", "voice");
  assert.match(recap.assistantText, /3\. Trùng tên/);
  assert.deepEqual(recap.clientActions, []);
  assert.deepEqual(recap.songs, []);
  assert.deepEqual(ids((await send("phát tất cả")).clientActions[0].payload), ["A", "B", "C"]);
  assert.deepEqual(charges, []);
  for (const prompt of ["bỏ bài số 99", "bỏ bài của Vũ", "thêm hai bài của anh ấy", "bỏ bài cuối rồi thêm hai bài của Vũ"]) {
    assert.equal((await send(prompt)).metadata.quotaConsumed, false);
  }
  assert.equal(lists.size, 1);
  assert.deepEqual(ids(await send("bỏ bài cuối rồi thêm một bài của Hoàng Dũng và một bài của Vũ")), ["A", "B", "D", "E"]);
  assert.deepEqual(ids(await send("chỉ giữ bài của Hoàng Dũng")), ["D"]);
  assert.deepEqual(ids(await send("quay lại danh sách trước")), ["A", "B", "D", "E"]);
  const shuffled = ids(await send("xáo trộn danh sách"));
  assert.notDeepEqual(shuffled, ["A", "B", "D", "E"]);
  assert.deepEqual(shuffled.sort(), ["A", "B", "D", "E"]);
  assert.deepEqual(charges, [false, false, false, false, true, true, true, true]);
});

test("plain mood playlists include Vietnamese matches without overriding explicit international requests", () => {
  const { selectMoodMix, isVietnamese } = require("../src/services/ai/mood/moodPlaylist.service");
  const pool = Array.from({ length: 20 }, (_, i) => ({
    ...track(String(i)), topicIds: [{ name: i >= 15 ? "Việt Nam" : "US-UK" }],
  }));
  const mixed = selectMoodMix(pool, 15, {}, "Tạo cho tôi danh sách nhạc vui vẻ");
  assert.equal(new Set(mixed.map(s => s._id)).size, 15);
  assert.equal(mixed.filter(isVietnamese).length, 5);
  assert.equal(selectMoodMix(pool, 15, {}, "Nhạc vui vẻ US-UK").filter(isVietnamese).length, 0);
});

test("Vietnamese follow-up keeps mood, retains Vietnamese tracks and never pads with foreign songs", async () => {
  const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");
  assert.equal(routeListener("Tạo cho tôi danh sách nhạc Việt vui vẻ").kind, "local");
  assert.equal(parseEdit("nhạc Việt", false), null);
  assert.equal(parseEdit("không lấy nhạc Việt"), null);
  assert.equal(parseEdit("mở bài Nhạc Việt"), null);
  const vn = { ...track("vn"), topicIds: [{ name: "Việt Nam" }] };
  const pop = { ...track("pop"), topicIds: [{ name: "V-Pop" }] };
  const base = { mood: "happy", songs: [track("a"), vn, track("b")] };
  for (const prompt of ["nhạc Việt", "doi sang nhac viet di", "V-Pop nhé", "chỉ nhạc Việt thôi"]) {
    const result = await revise(base, parseEdit(prompt), async stage => {
      assert.equal(stage.mood, "happy");
      return [track("foreign"), pop, vn];
    });
    assert.deepEqual(result.songs.map(s => s._id), ["pop", "vn"]);
    assert.equal(result.partial, true);
    assert.equal(result.vietnameseOnly, true);
    const more = await revise({ ...base, ...result }, parseEdit("thêm 2 bài"), async () => [track("foreign")]);
    assert.equal(more.songs, undefined);
  }
});

test("short voice refinement uses only the latest playlist in this conversation", async t => {
  const conversationId = "0123456789abcdef01234567";
  const actorId = "listener";
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const MoodPlaylist = require("../src/models/mood-playlist.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  const charges = [];
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async (_, consumed) => charges.push(consumed));
  t.mock.method(require("../src/models/assistant-conversation.model"), "findOne", async () =>
    ({ _id: conversationId, save: async () => {} }));
  t.mock.method(require("../src/models/assistant-message.model"), "create", async msg => msg);
  t.mock.method(require("../src/models/assistant-message.model"), "findOne", () => ({
    sort() { return this; }, select() { return this; }, lean: async () => null,
  }));
  t.mock.method(require("../src/services/ai/mood/moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(MoodPlaylist, "findOne", filter => {
    assert.deepEqual(filter, { userId: actorId, conversationId });
    return {
      sort(order) { assert.deepEqual(order, { createdAt: -1, _id: -1 }); return this; },
      populate() { return this; },
      lean: async () => ({
        prompt: "tạo cho tôi danh sách nhạc vui vẻ", mood: "happy", matchedTopicIds: [],
        songs: [track("foreign")], matchStatus: "matched",
      }),
    };
  });
  let pool = [{ ...track("vn"), topicIds: [{ name: "V-Pop" }] }];
  t.mock.method(mood, "findSongsByMood", async (analysis, topics, priority, count, options) => {
    assert.equal(analysis.mood, "happy");
    assert.equal(options.vietnameseOnly, true);
    assert.equal(options.queryVector, null);
    return pool;
  });
  t.mock.method(MoodPlaylist, "create", async data => ({ toObject: () => ({ ...data, _id: "new" }) }));
  const request = { actorId, actorRole: "user", actorType: "User", scope: "mood",
    prompt: "nhạc Việt", mode: "voice", conversationId };
  const result = await assistantService.processMessage(request);
  assert.equal(result.playlist.vietnameseOnly, true);
  assert.equal(result.playlist.mood, "happy");
  assert.equal(result.messages[1].metadata.playlistId, "new");
  assert.deepEqual(result.songs.map(s => s._id), ["vn"]);
  pool = [];
  const missing = await assistantService.processMessage(request);
  assert.equal(missing.playlist, null);
  assert.match(missing.assistantMessage, /giữ nguyên playlist/);
  assert.deepEqual(charges, [true, false]);
});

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
  assert.deepEqual(edited.songs.map(s => s._id), ["2", "3"]);
  assert.deepEqual(edited.journey[0].songIds, ["2"]);
  const extended = await revise(edited, parseEdit("Thêm 2 bài nữa, ưu tiên nhạc Việt"), pools);
  assert.deepEqual(extended.songs.map(s => s._id), ["2", "7", "3", "5"]);
  assert.deepEqual(extended.journey[1].songIds, ["3", "5"]);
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
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const MoodPlaylist = require("../src/models/mood-playlist.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  t.mock.method(quota, "reserve", async () => null);
  t.mock.method(quota, "finish", async () => {});
  t.mock.method(require("../src/models/assistant-conversation.model"), "findOne", async filter => {
    assert.deepEqual(filter, { _id: conversationId, actorId, actorType: "User", scope: "mood" });
    return { _id: conversationId, save: async () => {} };
  });
  t.mock.method(require("../src/models/assistant-message.model"), "create", async msg => msg);
  t.mock.method(require("../src/services/ai/mood/moodSelection.service"), "preferences", async () => ({}));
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
  const { listeningSignals, selector } = require("../src/services/ai/mood/moodSelection.service");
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
  const model = require("../src/models/mood-playlist.model");
  const mood = require("../src/services/ai/mood/moodPlaylist.service");
  const { continuePlaylist } = require("../src/services/ai/mood/moodEdit.service");
  const base = {
    prompt: "Từ buồn đến vui", mood: "sad", songs: ["first"], excludedArtists: ["vu"],
    excludedSongs: ["removed"], earlySkips: [{ songId: "skipped" }],
    journey: [{ mood: "sad" }, { mood: "happy", energy: "high" }],
  };
  t.mock.method(model, "findOne", query => {
    assert.deepEqual(query, { userId: "owner", _id: "p" });
    return { populate() { return this; }, lean: async () => base };
  });
  t.mock.method(require("../src/services/ai/mood/moodSelection.service"), "preferences", async () => ({}));
  t.mock.method(require("../src/services/recommendation/personalization.service"), "getUserMusicProfile", async () => null);
  t.mock.method(require("../src/services/recommendation/adaptiveRecommendation.service"), "getRecentInterestProfile", async () => null);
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
