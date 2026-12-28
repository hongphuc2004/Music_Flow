const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const mood = require("../src/services/ai/mood/moodPlaylist.service");
const history = require("../src/services/ai/assistant/assistantSongHistory");
const quota = require("../src/services/ai/assistant/aiQuota.service");
const Usage = require("../src/models/ai-usage-daily.model");
const Artist = require("../src/models/artist.model");
const Song = require("../src/models/song.model");
const Topic = require("../src/models/topic.model");
const Playlist = require("../src/models/mood-playlist.model");

function query(rows) {
  return {
    select() {
      return this;
    },
    sort() {
      return this;
    },
    populate() {
      return this;
    },
    limit() {
      return this;
    },
    lean: async () => rows,
  };
}

test("excluded tracks stay out of empty, partial and capped mood playlists", async (t) => {
  const prompt = "Hôm nay không muốn nghe nhạc buồn, cho nhạc chill đi";
  const sad = {
    _id: "1",
    title: "Sad",
    aiAnalysis: { moodTags: ["sad", "chill"] },
  };
  const rows = [sad];
  assert.deepEqual(
    mood.analyzeMood("Không nhạc buồn, chỉ chill").excludedMoods,
    ["sad"],
  );
  t.mock.method(Artist, "find", () => query([{ _id: "den", name: "Đen" }, { _id: "vu", name: "Vũ" }]));
  t.mock.method(Topic, "find", () => query([]));
  t.mock.method(Song, "find", (filter) => {
    assert.equal(filter.isPublic, true);
    assert.equal(filter.artists, undefined);
    assert.ok(filter.$or);
    return query(rows);
  });
  t.mock.method(Playlist, "create", async (data) => ({ ...data, _id: "p" }));
  t.mock.method(Playlist, "findById", () => query([]));
  const missing = await mood.generatePlaylist({
    prompt,
    artistHint: "Unknown Artist",
    count: 1,
  });
  assert.equal(missing.matchStatus, "fallback");
  const empty = await mood.generatePlaylist({ prompt, count: 1 });
  assert.equal(empty.matchStatus, "fallback");
  assert.deepEqual(empty.songs, []);
  rows.push({ _id: "2", title: "Chill", aiAnalysis: { moodTags: ["chill"] } });
  const partial = await mood.generatePlaylist({ prompt, count: 2 });
  assert.equal(partial.matchStatus, "partial");
  assert.deepEqual(
    partial.songs.map((s) => s.title),
    ["Chill"],
  );
  for (let i = 3; i <= 27; i++) rows.push({ ...rows[1], _id: String(i) });
  const full = await mood.generatePlaylist({ prompt, count: 50 });
  assert.equal(full.songs.length, 20);
  assert.equal(full.matchStatus, "matched");
  for (const prompt of [
    "Tạo playlist từ buồn đến vui",
    "Tao playlist tu soi dong den thu gian",
  ]) {
    const result = await mood.generatePlaylist({ prompt, count: 5 });
    assert.equal(result.songs.length, 5);
  }
  assert.equal((await mood.findMatchedArtists("nhạc của Đen"))[0].name, "Đen");
  assert.equal((await mood.findMatchedArtists("nhạc của Vũ"))[0].name, "Vũ");
  assert.deepEqual(await mood.findMatchedArtists("Tạo playlist nhạc vui"), []);
});

test("history refreshes links and drops hidden tracks in legacy nested tool results", async (t) => {
  const hidden = { _id: new mongoose.Types.ObjectId(), audioUrl: "old" };
  const current = { _id: new mongoose.Types.ObjectId(), audioUrl: "current" };
  const metadata = {
    songs: [hidden, current],
    toolResults: [{ metadata: { song: hidden } }],
  };
  assert.ok(!JSON.stringify(history.references(metadata)).includes("audioUrl"));
  t.mock.method(Song, "find", (filter) => {
    assert.equal(filter.isPublic, true);
    assert.equal(filter._id.$in.length, 2);
    return query([current]);
  });
  const messages = [{ metadata }];
  await history.refresh(messages);
  assert.deepEqual(messages[0].metadata.songs, [current]);
  assert.equal(messages[0].metadata.toolResults[0].metadata.song, null);
});

test("retrying a saved turn loads owned messages and playlist without repeating writes", async t => {
  const { executeOnce } = require("../src/services/ai/assistant/assistantRequest");
  const Receipt = require("../src/models/assistant-request.model");
  const Conversation = require("../src/models/assistant-conversation.model");
  const Message = require("../src/models/assistant-message.model");
  const Playlist = require("../src/models/mood-playlist.model");
  const rows = new Map();
  const input = { requestId: "test-turn-123456", actorRole: "user", actorId: "a", prompt: "Playlist", scope: "mood" };
  const messages = [{ _id: "u" }, { _id: "m", content: "OK", metadata: { quotaConsumed: true } }];
  t.mock.method(Receipt, "create", async record => {
    if (rows.has(record._id)) throw Object.assign(new Error("duplicate"), { code: 11000 });
    rows.set(record._id, record);
  });
  t.mock.method(Receipt, "findById", id => ({ lean: async () => rows.get(id) }));
  t.mock.method(Receipt, "updateOne", async ({ _id }, { $set }) => Object.assign(rows.get(_id), $set));
  t.mock.method(Conversation, "findOne", async query => {
    assert.equal(query.actorId, "a");
    return { _id: "c" };
  });
  t.mock.method(Message, "findOne", ({ _id, conversationId }) => {
    assert.equal(conversationId, "c");
    return { lean: async () => messages.find(m => m._id === _id) };
  });
  t.mock.method(Playlist, "findOne", filter => {
    assert.deepEqual(filter, { _id: "p", userId: "a", conversationId: "c" });
    return { populate: async () => ({ _id: "p", songs: [] }) };
  });
  let count = 0;
  const invoke = async () => {
    count++;
    return { messages, conversation: { _id: "c" }, playlist: { _id: "p" } };
  };
  await executeOnce(input, invoke);
  const replay = await executeOnce(input, invoke);
  assert.equal(replay.replayed, true);
  assert.equal(replay.playlist._id, "p");
  assert.deepEqual(replay.clientActions, []);
  await assert.rejects(executeOnce({ ...input, prompt: "Different" }, invoke), { status: 409 });
  assert.equal(count, 1);
  await executeOnce({ ...input, actorId: "b" }, invoke);
  assert.equal(count, 2);
  const lost = { ...input, requestId: "test-lost-123456" };
  await assert.rejects(executeOnce(lost, async () => { throw Error("lost acknowledgement"); }));
  await assert.rejects(executeOnce(lost, invoke), { status: 409 });
  assert.equal(count, 2);
});

test("quota reserves atomically and only refunds the matching failed request", async (t) => {
  t.mock.method(Artist, "findById", () => query({ isPro: false }));
  t.mock.method(Usage, "init", async () => {});
  t.mock.method(Usage, "findOne", () => query({ _id: "today", used: 4 }));
  const updates = [];
  t.mock.method(Usage, "updateOne", async (filter, update) => {
    updates.push({ filter, update });
    return { modifiedCount: updates.length === 2 ? 0 : 1 };
  });
  const first = await quota.reserve("a", "artist");
  await assert.rejects(quota.reserve("a", "artist"), { status: 429 });
  await quota.finish(first, false);
  assert.deepEqual(updates[0].filter.used, { $lt: 5 });
  assert.equal(updates[0].update.$inc.used, 1);
  assert.equal(updates[0].update.$set.lease, first.owner.lease);
  assert.deepEqual(updates[2].filter, first.owner);
  assert.equal(updates[2].update.$inc.used, -1);
});

const selection = require("../src/services/ai/mood/moodSelection.service");
const { routeListener } = require("../src/services/ai/assistant/listenerRouting.service");

test("listener distinguishes listening goals, negation, constraints and ambiguous requests", () => {
  const { resolveGenreFromPrompt } = require("../src/services/ai/assistant/aiIntent.service");
  for (const [prompt, mood] of [
    ["Mắt mình díp lại rồi, gợi ý vài bài cho tỉnh người đi", "energetic"],
    ["Cho mình 4 bài để không ngủ gật khi làm ca đêm", "energetic"],
    ["dang buon ngu qua, cho vai bai nghe cho tinh", "energetic"],
    ["Tui đang ngáp liên tục, có gì nghe cho tỉnh ngủ ko", "energetic"],
    ["Buồn ngủ rồi, cho mình chút nhạc dễ ngủ", "sleep"],
    ["Đừng cho nhạc buồn, mình cần nhạc vui", "happy"],
    ["Không cần nhạc vui đâu, mình muốn yên tĩnh để ngủ", "sleep"],
    ["Mình không muốn nhạc buồn nữa, cho nhạc tập trung làm việc", "focus"],
    ["Mình đang vui nhưng muốn nghe nhạc buồn", "sad"],
    ["Cho mình nhạc chill, đừng có nhạc buồn", "chill"],
    ["Tôi cần playlist chạy bộ 7 bài", "energetic"],
  ]) {
    const route = routeListener(prompt);
    assert.equal(route.kind, "local", prompt);
    assert.equal(route.goal?.mood, mood, prompt);
    assert.ok(!route.goal.excludedMoods.includes(mood), prompt);
  }
  assert.notEqual(resolveGenreFromPrompt("Đừng cho nhạc buồn, mình cần nhạc vui")?.topicName, "Sad");
  assert.notEqual(resolveGenreFromPrompt("Nhạc chống ngủ gật")?.topicName, "Sleep");
  assert.equal(routeListener("Mở nhạc cho đỡ buồn ngủ").action, "play");
  assert.equal(routeListener("Tôi cần playlist chạy bộ 7 bài").intent, "CREATE_PLAYLIST");
  assert.equal(routeListener("Tìm bài hát Tỉnh Giấc Ngủ Đông").goal, undefined);
  assert.equal(routeListener("Tôi muốn nghe bài Tỉnh Ngủ").goal, undefined);
  assert.equal(routeListener("Hãy phát bài thứ hai trong danh sách").index, 2);
  assert.equal(routeListener("Muốn tỉnh táo").goal.mood, "energetic");
  assert.equal(routeListener("Để dễ ngủ").goal.mood, "sleep");
  assert.equal(routeListener("Tôi cần nhạc rock để tỉnh táo").goal, undefined);
  const coding = routeListener("Đang code, cần 3 bản không lời nhịp chậm");
  assert.equal(coding.count, 3);
  assert.equal(coding.instrumental, true);
  assert.equal(coding.tempo, "slow");
  assert.equal(coding.context, "coding");
});

test("listener routing respects accents, personal context and extra constraints", () => {
  for (const prompt of [
    "Tôi buồn",
    "Toi buon",
    "Mình buồn",
    "minh buon",
    "Gợi ý nhạc vì tôi vừa chia tay",
  ]) {
    assert.equal(routeListener(prompt).kind, "enrich", prompt);
  }
  for (const prompt of [
    "Nhạc buồn",
    "nhac buon",
    "Tạo playlist nhạc chill",
    "Phát nhạc Sơn Tùng",
  ]) {
    assert.equal(routeListener(prompt).kind, "local", prompt);
  }
  for (const prompt of [
    "Tạo playlist nhạc chill không lời",
    "Phát nhạc Sơn Tùng nhưng bỏ remix",
    "Phân tích ý nghĩa bài hát",
  ]) {
    assert.equal(routeListener(prompt).kind, "gemini", prompt);
  }
  assert.equal(routeListener("tao playlist 10 bai nhac vui").count, 10);
  assert.equal(routeListener("Bài tiếp theo").control, "next");
  assert.equal(routeListener("Phát bài sau").control, "next");
  assert.equal(routeListener("Phát bài thứ sáu").index, 6);
  assert.equal(routeListener("Phát tiếp").control, "resume");
  assert.equal(routeListener("Bài trước").control, "previous");
  assert.notEqual(routeListener("Tắt nhạc sau 10 phút").kind, "control");
});

test("listener commands skip both providers and embeddings, role and quota paths stay separate", async (t) => {
  const assistant = require("../src/services/ai/assistant/assistant.service");
  const router = require("../src/services/ai/providers/geminiRouter.service");
  const groq = require("../src/services/ai/mood/moodEnricher.service");
  const embedding = require("../src/services/ai/providers/geminiEmbedding.service");
  const Conversation = require("../src/models/assistant-conversation.model");
  const Message = require("../src/models/assistant-message.model");
  const User = require("../src/models/user.model");
  const { GoogleGenerativeAI } = require("@google/generative-ai");
  const oldKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = require("node:crypto").randomUUID();
  t.after(() => {
    if (oldKey == null) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = oldKey;
  });
  const reserve = t.mock.method(quota, "reserve", async () => null);
  const finish = t.mock.method(quota, "finish", async () => {});
  t.mock.method(Conversation, "create", async (data) => ({
    ...data,
    _id: "chat",
    save: async () => {},
  }));
  t.mock.method(Message, "create", async (data) => data);
  t.mock.method(Message, "find", () => ({
    ...query([]),
    limit() {
      return this;
    },
  }));
  t.mock.method(User, "findById", () => query({}));
  t.mock.method(Artist, "findById", () => query({}));
  t.mock.method(selection, "preferences", async () => ({}));
  t.mock.method(
    require("../src/services/recommendation/personalization.service"),
    "getUserMusicProfile",
    async () => null,
  );
  t.mock.method(
    require("../src/services/recommendation/adaptiveRecommendation.service"),
    "getRecentInterestProfile",
    async () => null,
  );
  const track = {
    _id: "s1",
    title: "Test",
    artists: [{ _id: "den", name: "Đen" }],
  };
  t.mock.method(Song, "find", () => ({
    ...query([track]),
    limit() {
      return this;
    },
  }));
  t.mock.method(Artist, "find", () => query(track.artists));
  t.mock.method(Topic, "find", () => query([]));
  t.mock.method(Playlist, "create", async (data) => ({ ...data, _id: "p" }));
  t.mock.method(Playlist, "findById", () => query([]));
  const embed = t.mock.method(embedding, "getEmbedding", async () => null);
  const enrich = t.mock.method(groq, "enrichPrompt", async () => ({
    success: false,
  }));
  const gemini = t.mock.method(
    router,
    "executeWithModelRouter",
    async ({ task }) => task("test", 100),
  );
  const prompts = [];
  t.mock.method(GoogleGenerativeAI.prototype, "getGenerativeModel", () => ({
    startChat: () => ({
      sendMessage: async (prompt) => {
        prompts.push(prompt);
        return { response: { functionCalls: () => [], text: () => "OK" } };
      },
    }),
  }));
  const send = (prompt, actorRole = "user") =>
    assistant.processMessage({
      actorId: "listener",
      actorRole,
      actorType: actorRole === "artist" ? "Artist" : "User",
      prompt,
    });
  assert.equal((await send("Xin chào")).metadata.type, "chat_only");
  assert.equal(
    (await send("Tắt nhạc")).clientActions[0].payload.command,
    "pause",
  );
  assert.equal((await send("Nhạc buồn")).metadata.type, "create_mood_playlist");
  assert.equal(
    (await send("Tạo playlist nhạc chill")).metadata.type,
    "create_mood_playlist",
  );
  const play = await send("Phát nhạc Đen");
  assert.equal(play.clientActions[0].type, "PLAY_SONG");
  assert.equal(play.clientActions[0].payload.song._id, "s1");
  const wake = "tôi buồn ngủ quá, có nhạc nào khiến tinh thần tỉnh táo hơn không ?";
  const sleepy = { ...track, _id: "slow", topicIds: [{ name: "Sleep" }], aiAnalysis: { energyLevel: "low" } };
  const upbeat = { ...track, aiAnalysis: { energyLevel: "high", moodTags: ["energetic"] } };
  const mockCandidates = rows => Song.find.mock.mockImplementationOnce(() => ({
    ...query(rows), limit() { return this; },
  }));
  mockCandidates([sleepy, upbeat]);
  const suggestion = await send(wake);
  assert.equal(suggestion.metadata.mood, "energetic");
  assert.match(suggestion.assistantText, /tỉnh táo/);
  assert.deepEqual(suggestion.songs.map(song => song._id), ["s1"]);
  mockCandidates([sleepy]);
  const unavailable = await assistant.executeMusicAction({
    actorRole: "user", cleanPrompt: wake, intent: "SEARCH_GENRE", genre: "Sleep",
  });
  assert.deepEqual(unavailable.songs, []);
  assert.match(unavailable.assistantText, /chưa tìm được/);
  assert.equal(enrich.mock.callCount(), 0);
  assert.equal(gemini.mock.callCount(), 0);
  assert.equal(embed.mock.callCount(), 0);
  assert.equal(reserve.mock.callCount(), 4);
  assert.equal(finish.mock.callCount(), 4);
  reserve.mock.mockImplementation(async () => { throw Object.assign(new Error("quota"), { status: 403 }); });
  for (const prompt of ["Buồn ngủ quá", "Mình không muốn nghe nhạc buồn nữa"]) {
    const clarification = await send(prompt);
    assert.match(clarification.assistantText, /\?/);
    assert.equal(clarification.metadata.quotaConsumed, false);
    assert.deepEqual(clarification.songs, []);
  }
  for (const prompt of ["Chào cậu", "Cảm ơn bạn", "Phát nhạc", "Dừng", "Chuyển bài", "Phát bài trước", "Phát bài thứ hai"]) {
    const result = await send(prompt);
    assert.equal(result.metadata.quotaConsumed, false);
    assert.equal(result.messages[0].metadata.quotaConsumed, false);
  }
  await assert.rejects(send("Tạo playlist nhạc chill"), { status: 403 });
  reserve.mock.mockImplementation(async () => null);
  assert.equal((await send("Toi buon")).assistantMessage, "OK");
  assert.equal(enrich.mock.callCount(), 1);
  assert.equal(prompts[0], "Toi buon");
  await send("Phân tích ý nghĩa bài hát");
  await send("Xin chào", "artist");
  await send("Xin chào", "admin");
  assert.equal(enrich.mock.callCount(), 1);
  assert.equal(gemini.mock.callCount(), 4);
});

test("optional Groq preprocessing preserves the Gemini request on errors and respects retry-after", async (t) => {
  const { processUserRequest } = require("../src/services/ai/assistant/aiOrchestrator.service");
  const key = process.env.GROQ_API_KEY;
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });
  const userPrompt = "Tôi buồn ngủ, muốn tỉnh táo";
  const run = () => processUserRequest({ userPrompt, forceEnrich: true });
  const data = {
    mood: "energetic",
    intent: "CREATE_PLAYLIST",
    keywords: [],
    activity: "",
    genre: [],
    constraints: {},
  };
  const reply = (content) =>
    Response.json({ choices: [{ message: { content } }] });
  const request = t.mock.method(global, "fetch", async () =>
    reply(JSON.stringify(data)),
  );
  delete process.env.GROQ_API_KEY;
  assert.equal((await run()).promptForGemini, userPrompt);
  assert.equal(request.mock.callCount(), 0);
  process.env.GROQ_API_KEY = "test-only";
  const result = await run();
  assert.match(result.promptForGemini, /Mood: energetic/);
  assert.ok(result.promptForGemini.endsWith(userPrompt));
  request.mock.mockImplementationOnce(async () => reply("{}"));
  assert.equal((await run()).promptForGemini, userPrompt);
  request.mock.mockImplementationOnce(async () => {
    throw new DOMException("timeout", "TimeoutError");
  });
  assert.equal((await run()).reason, "timeout");
  request.mock.mockImplementationOnce(
    async () =>
      new Response(null, { status: 429, headers: { "retry-after": "5" } }),
  );
  assert.equal((await run()).reason, "http_429");
  assert.equal((await run()).reason, "cooldown");
  assert.equal(request.mock.callCount(), 4);
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 6000);
  assert.equal((await run()).enriched, true);
});

test("rotation de-duplicates and caps each artist except for explicit requests", () => {
  const tracks = ["a", "b", "c", "d", "e"].map((_id) => ({
    _id,
    artists: ["artist"],
  }));
  const choose = selection.selector();
  assert.deepEqual(choose(tracks, 1), tracks.slice(0, 1));
  assert.deepEqual(choose(tracks, 5), tracks.slice(1, 2));
  assert.deepEqual(selection.selector({}, true)(tracks, 5), tracks);
});

test("rotation prefers fresh tracks and applies reversible feedback", () => {
  const repeated = new Set(["recent"]);
  const votes = new Map([
    ["bad", "dislike"],
    ["liked", "like"],
  ]);
  const songs = ["recent", "bad", "new", "liked"].map((_id) => ({ _id }));
  const order = () =>
    selection
      .selector({ repeated, votes })(songs, 4)
      .map((s) => s._id);
  assert.deepEqual(order(), ["liked", "new", "recent", "bad"]);
  votes.delete("bad");
  assert.deepEqual(order(), ["liked", "bad", "new", "recent"]);
});

test("journeys preserve stage order, fit small counts and ignore negations", () => {
  const plan = selection.journeyFor(
    "Hôm nay tôi khá buồn, muốn nghe gì đó để dần vui lên",
  );
  assert.ok(selection.journeyFor("Create a playlist from energetic to calm"));
  assert.equal(selection.journeyFor("không muốn buồn, chỉ muốn vui"), null);
  const pools = {};
  for (const [label, mood, energyLevel] of plan.stages) {
    (pools[mood] ||= []).unshift({ _id: label, aiAnalysis: { energyLevel } });
  }
  const build = (count) =>
    selection.buildJourney(plan, pools, count, selection.selector());
  assert.deepEqual(
    build(5).songs.map((s) => s._id),
    plan.stages.map((s) => s[0]),
  );
  assert.deepEqual(
    build(2).songs.map((s) => s._id),
    ["Đồng cảm", "Vui lên"],
  );
  assert.equal(build(1).songs[0]._id, "Vui lên");
  pools.happy = [];
  assert.equal(build(5).complete, false);
});
