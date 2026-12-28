const test = require("node:test");
const assert = require("node:assert/strict");
const { createTextPool, listenerPool } = require("../src/services/ai/providers/textPool.service");
const groq = require("../src/config/groq");
const { modelsUrl } = require("../src/config/gemini");

const poolIds = "groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite";
const cfId = "cloudflare:@cf/openai/gpt-oss-20b";
const orId = "openrouter:openai/gpt-oss-20b:free";
const input = {
  system: "MusicFlow",
  history: [{ role: "user", parts: [{ text: "A" }] }, { role: "model", parts: [{ text: "B" }] }],
  prompt: "C",
  declarations: [{
    name: "create_mood_playlist",
    parameters: { type: "OBJECT", required: ["mood"], properties: {
      mood: { type: "STRING", enum: ["happy"] }, count: { type: "NUMBER" },
    } },
  }],
};

function setup(t, replies) {
  const values = {
    AI_TEXT_POOL_ENABLED: "true", AI_TEXT_POOL_BASIC: poolIds, AI_TEXT_POOL_PLUS: poolIds,
    AI_TEXT_POOL_PREMIUM: "", GEMINI_API_KEY: "mock-gemini", GROQ_API_KEY: "mock-groq",
    GROQ_QUOTA_TIER: "free", GEMINI_QUOTA_TIER: "free",
    CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), CLOUDFLARE_API_TOKEN: "mock-cf",
    CLOUDFLARE_QUOTA_TIER: "free", OPENROUTER_API_KEY: "mock-or",
    OPENROUTER_QUOTA_TIER: "free", OPENROUTER_ALLOWED_PROVIDERS: "approved",
    AI_TEXT_CLOUDFLARE_RPM: "", AI_TEXT_CLOUDFLARE_RPD: "",
    AI_TEXT_OPENROUTER_RPM: "", AI_TEXT_OPENROUTER_RPD: "",
  };
  for (const [key, value] of Object.entries(values)) {
    const prev = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (prev === undefined) delete process.env[key];
      else process.env[key] = prev;
    });
  }
  const calls = [];
  let busy = false;
  t.mock.method(global, "fetch", async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), busy, auth: options.headers.Authorization });
    busy = true;
    await Promise.resolve();
    busy = false;
    return replies.shift()();
  });
  return calls;
}

const limited = () => new Response(null, { status: 429, headers: { "Retry-After": "60" } });
const down = () => new Response(null, { status: 503 });
const gemini = () => Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "OK" }] } }] });
const ok = () => Response.json({ choices: [{ finish_reason: "stop", message: { content: "OK" } }] });
const tool = (args, name = "create_mood_playlist") => () => Response.json({
  choices: [{ finish_reason: "tool_calls", message: { tool_calls: [
    { function: { name, arguments: JSON.stringify(args) } },
  ] } }],
});

test("Cloudflare takes over once and keeps the same tools and history", async t => {
  const calls = setup(t, [limited, limited, tool({ mood: "happy" }), ok]);
  process.env.AI_TEXT_POOL_BASIC = [poolIds, cfId, orId].join(",");
  const pool = createTextPool();
  const result = await pool.run("basic", input);
  assert.equal(result.modelName, "@cf/openai/gpt-oss-20b");
  assert.equal(result.calls[0].args.mood, "happy");
  await pool.run("basic", input);
  assert.equal(calls.length, 4);
  assert.equal(new URL(calls[2].url).hostname, "api.cloudflare.com");
  assert.ok(calls[2].url.endsWith("/" + "a".repeat(32) + "/ai/v1/chat/completions"));
  assert.equal(calls[2].url, calls[3].url);
  assert.equal(calls[2].auth, "Bearer mock-cf");
  assert.deepEqual(calls[2].body.messages, calls[0].body.messages);
  assert.deepEqual(calls[2].body.tools, calls[0].body.tools);
  assert.equal(calls[2].body.reasoning_effort, undefined);
  assert.equal(calls[2].body.max_tokens, 1024);
  assert.equal(calls[0].body.max_tokens, undefined);
  assert.equal(calls[0].body.max_completion_tokens, 1024);
});

test("four sequential attempts reach only the pinned free OpenRouter endpoint", async t => {
  const calls = setup(t, [limited, limited, limited, tool({ mood: "happy" }), ok]);
  process.env.AI_TEXT_POOL_BASIC = [poolIds, cfId, orId, orId].join(",");
  const pool = createTextPool();
  const result = await pool.run("basic", input);
  assert.equal(result.calls[0].name, "create_mood_playlist");
  await pool.run("basic", input);
  assert.equal(calls.length, 5);
  assert.ok(calls.every(call => !call.busy));
  const last = calls[3];
  assert.equal(last.body.max_tokens, 1024);
  assert.equal(new URL(last.url).hostname, "openrouter.ai");
  assert.equal(last.url, calls[4].url);
  assert.equal(last.auth, "Bearer mock-or");
  assert.equal(last.body.model, "openai/gpt-oss-20b:free");
  assert.deepEqual(last.body.provider, {
    only: ["approved"], allow_fallbacks: false, require_parameters: true,
    data_collection: "deny", max_price: { prompt: 0, completion: 0, request: 0 },
  });
  assert.equal(last.body.models, undefined);
});

test("paid models, invalid account identifiers and missing downstream approval never dispatch", async t => {
  const calls = setup(t, []);
  process.env.AI_TEXT_POOL_BASIC = "openrouter:openai/gpt-oss-20b,openrouter:openrouter/free";
  const pool = createTextPool();
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  process.env.AI_TEXT_POOL_BASIC = [cfId, orId].join(",");
  process.env.CLOUDFLARE_ACCOUNT_ID = "../invalid";
  process.env.OPENROUTER_ALLOWED_PROVIDERS = "";
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  process.env.CLOUDFLARE_ACCOUNT_ID = "a".repeat(32);
  process.env.CLOUDFLARE_QUOTA_TIER = "paid";
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  assert.equal(calls.length, 0);
});

test("OpenRouter moderation blocks failover but temporary endpoint absence allows it", async t => {
  const calls = setup(t, [() => new Response(null, { status: 403 }),
    () => new Response(null, { status: 404 }), ok]);
  process.env.AI_TEXT_POOL_BASIC = [orId, cfId].join(",");
  const pool = createTextPool();
  await assert.rejects(pool.run("basic", input), { kind: "blocked" });
  assert.equal(calls.length, 1);
  assert.equal((await pool.run("basic", input)).modelName, "@cf/openai/gpt-oss-20b");
});

test("Cloudflare daily Neuron limit lasts until UTC midnight, busy response only waits briefly", async t => {
  const limit = code => () => Response.json({ errors: [{ code }] }, { status: 429 });
  const calls = setup(t, [limit(3036), ok, limit(3040), ok]);
  process.env.AI_TEXT_POOL_BASIC = cfId;
  let time = Date.parse("2026-12-24T12:00:00Z");
  const pool = createTextPool({ now: () => time });
  const run = () => pool.run("basic", input);
  await assert.rejects(run(), { kind: "exhausted" });
  time = Date.parse("2026-12-24T23:59:59Z");
  await assert.rejects(run(), { kind: "exhausted" });
  assert.equal(calls.length, 1);
  time += 1000;
  await run();
  await assert.rejects(run(), { kind: "exhausted" });
  time += 60000;
  await run();
  assert.equal(calls.length, 4);
});

test("OpenRouter daily response honors the later of reset and Retry-After", async t => {
  let time = Date.parse("2026-12-24T12:00:00Z");
  const calls = setup(t, [() => Response.json({ error: {
    message: "Rate limit exceeded: free-models-per-day",
    metadata: { headers: { "X-RateLimit-Reset": time + 3600000 } },
  } }, { status: 429, headers: { "retry-after": "5" } }), ok]);
  process.env.AI_TEXT_POOL_BASIC = orId;
  const pool = createTextPool({ now: () => time });
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  time += 3599999;
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  assert.equal(calls.length, 1);
  time++;
  await pool.run("basic", input);
  assert.equal(calls.length, 2);
});

test("all four endpoints failing cannot cycle through duplicate IDs", async t => {
  const calls = setup(t, [down, down, down, down]);
  process.env.AI_TEXT_POOL_BASIC = [poolIds, cfId, orId, poolIds, orId].join(",");
  await assert.rejects(createTextPool().run("basic", input), { kind: "exhausted" });
  assert.equal(new Set(calls.map(c => c.url)).size, 4);
  assert.equal(calls.length, 4);
  assert.ok(calls.every(c => !c.busy));
});

test("OpenRouter and Cloudflare use independent budgets shared across tiers", async t => {
  const calls = setup(t, [ok, ok]);
  process.env.AI_TEXT_POOL_BASIC = orId;
  process.env.AI_TEXT_POOL_PLUS = [orId, cfId].join(",");
  process.env.AI_TEXT_OPENROUTER_RPD = "1";
  process.env.AI_TEXT_CLOUDFLARE_RPD = "1";
  const pool = createTextPool();
  await pool.run("basic", input);
  assert.equal((await pool.run("plus", input)).modelName, "@cf/openai/gpt-oss-20b");
  await assert.rejects(pool.run("plus", input), { kind: "exhausted" });
  assert.equal(calls.length, 2);
});

test("sticky success, shared 429 cooldown, same context, no automatic switch back", async t => {
  const calls = setup(t, [ok, ok, limited, gemini, gemini, gemini, down, ok]);
  let clock = 0;
  const pool = createTextPool({ now: () => clock });
  for (const tier of ["basic", "basic", "basic", "plus"]) await pool.run(tier, input);
  clock = 61000;
  await pool.run("basic", input);
  await pool.run("basic", input);
  const a = groq.endpoint;
  const b = modelsUrl + "/gemini-3.5-flash-lite:generateContent";
  assert.deepEqual(calls.map(c => c.url), [a, a, a, b, b, b, b, a]);
  assert.ok(calls.every(c => !c.busy));
  assert.deepEqual(calls[2].body.messages.map(m => m.content), ["MusicFlow", "A", "B", "C"]);
  assert.deepEqual(calls[3].body.contents, [...input.history, { role: "user", parts: [{ text: "C" }] }]);
  assert.equal(calls[3].body.generationConfig.maxOutputTokens, 2048);
  assert.equal(calls[2].body.tools[0].function.parameters.properties.mood.type, "string");
  assert.equal(calls[3].body.tools[0].functionDeclarations[0].parameters.type, "OBJECT");
});

test("unknown IDs, missing credentials, unapproved tiers and duplicate entries fail closed", async t => {
  const calls = setup(t, [down]);
  const pool = createTextPool();
  process.env.AI_TEXT_POOL_BASIC = poolIds + "," + poolIds + ",groq:other";
  delete process.env.GEMINI_API_KEY;
  for (const tier of ["premium", "unknown", "basic"]) {
    await assert.rejects(pool.run(tier, input), { kind: "exhausted" });
  }
  assert.deepEqual(calls.map(c => c.url), [groq.endpoint]);
});

test("paid and unconfirmed plans are skipped before dispatch", async t => {
  const calls = setup(t, []);
  process.env.GEMINI_QUOTA_TIER = "paid";
  delete process.env.GROQ_QUOTA_TIER;
  await assert.rejects(createTextPool().run("basic", input), { kind: "exhausted" });
  assert.equal(calls.length, 0);
});

test("invalid tool data can fail over, unauthorized tools and safety blocks stop immediately", async t => {
  const calls = setup(t, [
    tool({ mood: "happy", count: 21 }), gemini,
    tool({}, "search_accounts"), () => new Response(null, { status: 400 }),
    () => Response.json({ promptFeedback: { blockReason: "SAFETY" } }),
  ]);
  assert.equal((await createTextPool().run("basic", input)).text, "OK");
  await assert.rejects(createTextPool().run("basic", input), { kind: "blocked" });
  await assert.rejects(createTextPool().run("basic", input), { kind: "rejected" });
  delete process.env.GROQ_API_KEY;
  await assert.rejects(createTextPool().run("basic", input), { kind: "blocked" });
  assert.equal(calls.length, 5);
});

test("dev usage records every provider attempt without logging prompt, key or response", async t => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "development";
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  const info = t.mock.method(console, "info", () => {});
  setup(t, [limited, () => Response.json({
    candidates: [{ finishReason: "STOP", content: { parts: [{ text: "sensitive" }] } }],
    usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 8, thoughtsTokenCount: 10, totalTokenCount: 138 },
  })]);
  await createTextPool().run("basic", input);
  const logs = info.mock.calls.map(call => JSON.parse(call.arguments[1]));
  assert.deepEqual(logs, [
    { provider: "groq", status: 429, input: null, output: null, thoughts: null, total: null },
    { provider: "gemini", status: 200, input: 120, output: 8, thoughts: 10, total: 138 },
  ]);
});

test("Groq works without Gemini, including a validated playlist tool", async t => {
  const calls = setup(t, [tool({ mood: "happy" })]);
  delete process.env.GEMINI_API_KEY;
  const plan = await createTextPool().run("basic", input);
  assert.equal(plan.calls[0].args.mood, "happy");
  assert.equal(calls.length, 1);
});

test("one attempt per endpoint and no active retry after the deadline", async t => {
  const calls = setup(t, [down, down]);
  await assert.rejects(createTextPool().run("basic", input), { kind: "exhausted" });
  assert.equal(calls.length, 2);
  let clock = 0;
  let attempts = 0;
  const pool = createTextPool({
    now: () => clock,
    request: async () => {
      attempts++;
      clock += 30001;
      return { text: "late", calls: [] };
    },
  });
  await assert.rejects(pool.run("basic", input), { kind: "exhausted" });
  assert.equal(attempts, 1);
});

test("repeated playlist commands are rejected before any tool runs", async t => {
  const duplicate = { functionCall: { name: "create_mood_playlist", args: { mood: "happy" } } };
  const calls = setup(t, [() => Response.json({
    candidates: [{ finishReason: "STOP", content: { parts: [duplicate, duplicate] } }],
  })]);
  delete process.env.GROQ_API_KEY;
  await assert.rejects(createTextPool().run("basic", input), { kind: "exhausted" });
  assert.equal(calls.length, 1);
});

test("only a recognized Groq generation failure retries HTTP 400", async t => {
  const bad = code => () => Response.json({ error: { code } }, { status: 400 });
  const calls = setup(t, [bad("invalid_request"), bad("tool_use_failed"), gemini]);
  const pool = createTextPool();
  await assert.rejects(pool.run("basic", input), { kind: "rejected" });
  assert.equal(calls.length, 1);
  assert.equal((await pool.run("basic", input)).modelName, "gemini-3.5-flash-lite");
  assert.equal(calls.length, 3);
});

test("listener failover creates one playlist, charges one turn and bypasses the enricher", async t => {
  const playlistReply = () => Response.json({
    candidates: [{ finishReason: "STOP", content: { parts: [
      { functionCall: { name: "create_mood_playlist", args: { mood: "energetic", count: 5 } } },
    ] } }],
  });
  const calls = setup(t, [limited, playlistReply, playlistReply]);
  t.mock.method(listenerPool, "run", createTextPool().run);
  const assistant = require("../src/services/ai/assistant/assistant.service");
  const quota = require("../src/services/ai/assistant/aiQuota.service");
  const Conversation = require("../src/models/assistant-conversation.model");
  const Message = require("../src/models/assistant-message.model");
  const User = require("../src/models/user.model");
  const profile = require("../src/services/recommendation/personalization.service");
  const orchestrator = require("../src/services/ai/assistant/aiOrchestrator.service");
  const enrich = t.mock.method(orchestrator, "processUserRequest", async () => null);
  const reserve = t.mock.method(quota, "reserve", async () => "reservation");
  const finish = t.mock.method(quota, "finish", async () => {});
  t.mock.method(Conversation, "create", async data => ({ ...data, _id: "P", save: async () => {} }));
  t.mock.method(Message, "create", async data => data);
  t.mock.method(Message, "find", () => ({ sort() { return this; }, limit() { return this; }, lean: async () => [] }));
  t.mock.method(User, "findById", () => ({ populate() { return this; }, lean: async () => ({}) }));
  t.mock.method(profile, "getUserMusicProfile", async () => null);
  const create = t.mock.method(assistant, "generatePlaylistInternal", async () => ({
    playlist: { _id: "P", mood: "energetic" }, songs: [{ _id: "s1", title: "Song" }], assistantText: "OK",
  }));
  const send = () => assistant.processMessage({
    actorId: "listener", actorType: "User", actorRole: "user", prompt: "Tôi buồn ngủ quá muốn tỉnh táo",
  });
  const result = await send();
  assert.equal(result.playlist?._id, "P");
  assert.equal(create.mock.callCount(), 1);
  assert.equal(create.mock.calls[0].arguments[0].mood, "energetic");
  assert.equal(calls.length, 2);
  assert.equal(enrich.mock.callCount(), 0);
  assert.equal(reserve.mock.callCount(), 1);
  assert.deepEqual(finish.mock.calls.map(c => c.arguments), [["reservation", true]]);

  // Simulate a committed write followed by a lost acknowledgement.
  let writes = 0;
  create.mock.mockImplementation(async () => {
    writes++;
    throw new Error("lost acknowledgement");
  });
  t.mock.method(console, "error", () => {});
  const failed = await send();
  assert.equal(failed.metadata.type, "tool_execution_failed");
  assert.equal(writes, 1);
  assert.equal(calls.length, 3);
  assert.equal(calls[2].url, calls[1].url);
  assert.equal(finish.mock.callCount(), 2);
  assert.equal(finish.mock.calls[1].arguments[1], false);

  const { InferenceError } = require("../src/services/ai/providers/textPool.service");
  listenerPool.run.mock.mockImplementation(async () => { throw new InferenceError("rejected"); });
  assert.equal((await send()).metadata.quotaConsumed, false);
  listenerPool.run.mock.mockImplementation(async () => { throw new InferenceError("exhausted"); });
  const fallback = t.mock.method(assistant, "executeMusicAction", async () => ({
    assistantText: "Unavailable", metadata: { type: "search_music_failed" }, songs: [], clientActions: [],
  }));
  assert.equal((await send()).metadata.quotaConsumed, false);
  fallback.mock.mockImplementation(async () => ({
    assistantText: "OK", metadata: {}, songs: [{ _id: "s1" }], playlist: { _id: "p" }, clientActions: [],
  }));
  assert.equal((await send()).metadata.quotaConsumed, true);
  assert.deepEqual(finish.mock.calls.map(c => c.arguments[1]), [true, false, false, false, true]);
});
