const test = require("node:test");
const assert = require("node:assert/strict");
const { run, matches, livePlan, preflight } = require("../benchmarks/ai-router");
const { listenerRequest } = require("../src/services/ai/assistant/listenerRequest");
const { getToolsForRole } = require("../src/services/ai/assistant/assistant.service");

test("standalone listener requests send one tool without unrelated memory or history", () => {
  const declarations = getToolsForRole("user")[0].functionDeclarations;
  const original = JSON.stringify(declarations);
  for (const [prompt, name] of [
    ["Tìm bài hát của Mỹ Tâm", "search_music"],
    ["Tôi buồn ngủ quá có nhạc nào khiến tinh thần tỉnh táo hơn không", "search_music"],
    ["Tạo playlist chill 10 bài", "create_mood_playlist"],
    ["Mở thư viện", "open_route"],
    ["Vẽ ảnh bìa phong cách retro", "generate_image"],
    ["Giải thích ý nghĩa bài Lạc Trôi", "get_song_story"],
  ]) {
    for (const pool of [true, false]) {
      const result = listenerRequest({ prompt, declarations, pool, history: [{ role: "user" }],
        aiMemory: { topMoods: ["private"] }, summary: "private", mode: "voice" });
      assert.deepEqual(result.declarations.map(tool => tool.name), [name]);
      assert.deepEqual(result.history, []);
      assert.equal(result.prompt, prompt);
      assert.doesNotMatch(result.system, /private/);
      assert.match(result.system, /Tôn trọng quyền hạn/);
      assert.match(result.system, /VOICE MODE/);
      assert.doesNotMatch(JSON.stringify(result.declarations), /\/admin\/|\/artist\//);
    }
  }
  assert.equal(JSON.stringify(declarations), original);
});

test("references, personal taste and mixed actions keep context and available tools", () => {
  const declarations = getToolsForRole("user")[0].functionDeclarations;
  const history = [{ role: "user", parts: [{ text: "Nhạc jazz" }] }];
  for (const prompt of ["Phát bài thứ hai", "Tìm nhạc của ca sĩ đó", "Gợi ý nhạc theo gu của tôi",
    "Tạo playlist như hôm qua", "Tìm nhạc chill và vẽ ảnh bìa", "Còn gì nữa không?"]) {
    const input = listenerRequest({ prompt, declarations, history, summary: "recent",
      aiMemory: { topMoods: ["jazz"] } });
    assert.deepEqual(input.declarations.map(t => t.name), declarations.map(t => t.name));
    assert.ok(JSON.stringify(input.declarations).length < JSON.stringify(declarations).length);
    assert.doesNotMatch(JSON.stringify(input.declarations), /\/admin\/|\/artist\//);
    assert.deepEqual(input.history, history);
    assert.equal(input.prompt, "recent\n" + prompt);
    assert.match(input.system, /Moods: jazz/);
  }
});
test("listener limits prior context without shortening the current prompt or mutating history", () => {
  const declarations = getToolsForRole("user")[0].functionDeclarations;
  const prompt = "Còn gì nữa không? " + "a".repeat(1500);
  const history = Array.from({ length: 12 }, (_, i) => ({
    role: i % 2 ? "model" : "user", parts: [{ text: i + "x".repeat(900) }],
  }));
  const result = listenerRequest({ prompt, declarations, history, summary: "z".repeat(3000) });
  assert.equal(result.history.length, 6);
  assert.match(result.history[0].parts[0].text, /^6/);
  assert.ok(result.history.every(item => item.parts[0].text.length <= 400));
  assert.equal(result.prompt.slice(1200), "\n" + prompt);
  assert.equal(history[6].parts[0].text.length, 901);
});
const { analyzeMood } = require("../src/services/ai/mood/moodPlaylist.service");
const { parseEdit, revise } = require("../src/services/ai/mood/moodEdit.service");
const { analyzeIntent, resolveGenreFromPrompt } = require("../src/services/ai/assistant/aiIntent.service");

test("four-source comparison uses the same prompts and only approved dev endpoints", async t => {
  const dev = {
    GROQ_API_KEY: "dummy-g", GEMINI_API_KEY: "dummy-gemini",
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "dummy-c",
    OPENROUTER_API_KEY: "dummy-o", OPENROUTER_ALLOWED_PROVIDERS: "google-ai-studio",
    GROQ_QUOTA_TIER: "free", GEMINI_QUOTA_TIER: "free",
    CLOUDFLARE_QUOTA_TIER: "free", OPENROUTER_QUOTA_TIER: "free",
  };
  assert.deepEqual(preflight({ ...dev, GROQ_QUOTA_TIER: "", OPENROUTER_API_KEY: "" }).missing,
    ["groq", "openrouter"]);
  const { ready, missing } = preflight(dev);
  assert.deepEqual(missing, []);
  assert.equal(ready.length, 4);
  const prompts = [];
  t.mock.method(global, "fetch", async (url, options) => {
    const body = JSON.parse(options.body);
    prompts.push(body.messages?.at(-1).content ?? body.contents.at(-1).parts[0].text);
    if (new URL(url).hostname === "openrouter.ai") {
      assert.equal(body.model, "google/gemma-4-31b-it:free");
      assert.deepEqual(body.provider.only, ["google-ai-studio"]);
      assert.equal(body.provider.max_price.completion, 0);
    }
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "ok" }] } }],
      choices: [{ finish_reason: "stop", message: { content: "ok" } }] });
  });
  for (const candidate of ready) {
    const report = await run(candidate, 1);
    assert.equal(report.stopped, null);
    assert.equal(report.rows[0].id, "MF001");
    assert.equal(JSON.stringify(report).includes("dummy-"), false);
  }
  assert.equal(prompts.length, 4);
  assert.equal(new Set(prompts).size, 1);
});

test("a 429 is an attempt but not a scored answer or a latency sample", async t => {
  t.mock.method(global, "fetch", async () => new Response(null, { status: 429 }));
  const report = await run({ provider: "groq", model: "mock", key: "mock" }, 5);
  assert.equal(report.failedCase.id, "MF001");
  assert.equal(report.failedCase.httpStatus, 429);
  assert.equal(report.stopped, "limited");
  assert.equal(report.attempted, 1);
  assert.equal(report.samples, 0);
  assert.equal(report.p50ms, null);
  assert.deepEqual(report.groups, {});
});

test("compact instructions preserve listener safety, voice mode and memory", () => {
  const { buildSystemInstruction } = require("../src/ai/promptBuilder.service");
  const options = { mode: "voice", aiMemory: { topMoods: ["chill"] } };
  const compact = buildSystemInstruction("user", { ...options, listenerPool: true });
  assert.ok(compact.length < buildSystemInstruction("user", options).length / 2);
  assert.match(compact, /Tôn trọng quyền hạn/);
  assert.match(compact, /VOICE MODE/);
  assert.match(compact, /Moods: chill/);
  for (const role of ["admin", "artist"]) {
    assert.equal(buildSystemInstruction(role), buildSystemInstruction(role, { listenerPool: true }));
  }
});

test("malformed tool arguments are diagnosed without recording raw data", async t => {
  t.mock.method(global, "fetch", async () => Response.json({
    choices: [{ finish_reason: "tool_calls", message: { tool_calls: [
      { function: { name: "search_music", arguments: "private-data" } },
    ] } }],
  }));
  const report = await run({ provider: "cloudflare", model: "mock", key: "mock" }, 1);
  assert.equal(report.failedCase.reason, "json");
  assert.equal(JSON.stringify(report).includes("private-data"), false);
});

test("a valid response using the final quota slot still counts", async t => {
  t.mock.method(global, "fetch", async () => Response.json({
    choices: [{ finish_reason: "tool_calls", message: { tool_calls: [
      { function: { name: "search_music", arguments: JSON.stringify({ mood: "energetic" }) } },
    ] } }],
  }, { headers: { "x-ratelimit-remaining-tokens": "0" } }));
  const report = await run({ provider: "groq", model: "mock", key: "mock" }, 5);
  assert.equal(report.stopped, "limited");
  assert.equal(report.failedCase, null);
  assert.equal(report.attempted, 1);
  assert.equal(report.groups.mood.correct, 1);
});

test("offline benchmark uses no inference and catches incorrect predictions", async t => {
  const fetch = t.mock.method(global, "fetch", async () => assert.fail("unexpected network"));
  const report = await run();
  assert.equal(report.samples, 100);
  assert.equal(fetch.mock.callCount(), 0);
  for (const group of Object.values(report.groups)) assert.deepEqual(group.missed, []);
  assert.equal(matches("negation", { mood: "happy", excluded: [] },
    { mood: "happy", excludeMood: "sad" }), false);
  assert.equal(matches("search", { tool: "play_song", artist: "A" }, { artist: "A" }), false);
});

test("the model sees only the prompt, public tool schema and generic instructions", async t => {
  const fetch = t.mock.method(global, "fetch", async () => Response.json({ choices: [{
    finish_reason: "tool_calls", message: { tool_calls: [{
      function: { name: "create_mood_playlist", arguments: JSON.stringify({ mood: "chill", count: 7 }) },
    }] },
  }] }));
  const result = await livePlan({ provider: "groq", model: "mock", key: "mock" }, "Nhạc chill");
  assert.equal(result.count, 7);
  const body = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.deepEqual(body.messages.at(-1), { role: "user", content: "Nhạc chill" });
  assert.equal(body.tools.some(tool => tool.function.name === "search_accounts"), false);
  assert.equal(body.messages.length, 2);
});

test("sleepiness, romance, focus and country terms remain distinct", () => {
  const prompt = "Mình đang buồn ngủ và muốn nghe nhạc cho tỉnh táo";
  assert.equal(analyzeIntent(prompt).mood, "energetic");
  assert.equal(analyzeMood(prompt).mood, "energetic");
  assert.equal(analyzeMood("Mình cần tình yêu lãng mạn").mood, "romantic");
  assert.equal(analyzeMood("Nhạc dễ ngủ, đừng làm mình tỉnh táo").wakeRequest, false);
  assert.equal(resolveGenreFromPrompt("Nhạc tập trung làm việc").topicName, "Study");
  assert.equal(resolveGenreFromPrompt("Nhạc Trung Quốc").topicName, "Nhạc Hoa (C-Pop)");
  assert.equal(analyzeMood("Nhạc sau giờ làm thật thư giãn").mood, "chill");
});

test("ambiguous edits preserve the original playlist and multi-remove keeps stage order", async () => {
  const base = { songs: ["a", "b", "c", "d"].map(_id => ({
    _id, title: "Song " + _id, artists: [{ name: "Điệp" }],
  })), journey: [{ label: "A", songIds: ["a", "b"] }, { label: "B", songIds: ["c", "d"] }] };
  const edit = text => revise(base, parseEdit(text), async () => []);
  for (const text of ["Xóa bài Điệp khỏi playlist", "Bỏ 4 bài cuối", "Bỏ bài 1 và bài 9", "Bỏ 0 bài cuối"]) {
    assert.equal((await edit(text)).songs, undefined);
  }
  const result = await edit("Loại bài số một với bài thứ ba");
  assert.deepEqual(result.journey.map(stage => stage.songIds), [["b"], ["d"]]);
  assert.equal(result.partial, false);
  assert.deepEqual(base.songs.map(song => song._id), ["a", "b", "c", "d"]);
});

test("additional Vietnamese phrases match a signal instead of the default mood", () => {
  const examples = [
    ["Bật nhạc cho tỉnh ngủ khi học khuya", "energetic"],
    ["Mở nhạc để tập trung làm báo cáo", "focus"],
    ["Cho nghe nhạc nổi loạn, đang bực mình", "angry"],
    ["Cuối tuần muốn nghe gì đó êm dịu", "chill"],
    ["Bài nào lãng mạn để hẹn hò", "romantic"],
    ["Cần nhạc cho buổi tiệc tại nhà", "party"],
    ["Mình thấy cô đơn, muốn nhạc buồn", "sad"],
    ["Mở nhạc để chợp mắt một lát", "sleep"],
    ["Bật nhạc làm tôi phấn chấn lên", "energetic"],
    ["Đừng phát nhạc sôi động, cần nhạc ru ngủ", "sleep"],
    ["Bỏ nhạc buồn đi, cho vài bản vui", "happy"],
    ["Không cần lofi, cần nhạc để tập gym", "energetic"],
  ];
  for (const [prompt, target] of examples) {
    const result = analyzeMood(prompt);
    assert.equal(result.mood, target, prompt);
    assert.ok(result.score > 0, prompt);
  }
});
