const test = require("node:test");
const assert = require("node:assert/strict");
const { createQuota } = require("../src/services/ai/providers/textQuota.service");
const { memoryStore } = require("../src/services/ai/providers/textPoolStore");
const { readLimit, groqLimit } = require("../src/services/ai/providers/providerLimits");

function fixture({ rpm = 100, rpd = 100, start = 0 } = {}) {
  let clock = start;
  const store = memoryStore();
  const connect = () => createQuota({ store, now: () => clock, limits: () => ({ rpm, rpd }) });
  return { connect, advance(ms) { clock += ms; } };
}

test("100 simultaneous requests share one final slot across tiers and legacy callers", async () => {
  const { connect, advance } = fixture({ rpm: 1, rpd: 2 });
  const clients = [connect(), connect()];
  const reserve = i => clients[i % 2].reserve(["basic", null, "plus"][i % 3], ["groq"]);
  const results = await Promise.all(Array.from({ length: 100 }, (_, i) => reserve(i)));
  assert.equal(results.filter(Boolean).length, 1);
  advance(60000);
  assert.ok(await reserve(1));
  advance(60000);
  assert.equal(await reserve(2), null);
  advance(86400000 - 120000);
  assert.ok(await reserve(3));
});

test("429 persists, stale successes cannot cancel it, only one recovery probe is admitted", async () => {
  const { connect, advance } = fixture();
  const a = connect();
  const old = await a.reserve("basic", ["groq"]);
  const current = await a.reserve("plus", ["groq"]);
  await a.finish(current, { kind: "limited", retryAfter: new Date(60000).toUTCString() });
  await a.finish(old);
  const b = connect();
  const backup = await b.reserve("basic", ["groq", "gemini"]);
  assert.equal(backup.provider, "gemini");
  await b.finish(backup);
  advance(60000);
  const probes = await Promise.all([a, b].map(q => q.reserve("plus", ["groq"])));
  assert.equal(probes.filter(Boolean).length, 1);
  await a.finish(probes.find(Boolean));
  assert.equal((await connect().reserve("basic", ["groq", "gemini"])).provider, "gemini");
  assert.ok(await b.reserve("plus", ["groq"]));
});

test("Gemini daily violations wait until Pacific midnight across both DST transitions", async () => {
  const limit = await readLimit(Response.json({ error: { details: [
    { violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] },
    { retryDelay: "2s" },
  ] } }, { status: 429 }), "gemini", "gemini-3.5-flash-lite");
  assert.equal(limit.daily, true);
  for (const [start, hours] of [["2026-03-08T08:00:00Z", 23], ["2026-11-01T07:00:00Z", 25]]) {
    const { connect, advance } = fixture({ start: Date.parse(start) });
    const q = connect();
    const get = () => q.reserve("plus", ["gemini"]);
    await q.finish(await get(), limit);
    advance(hours * 3600000 - 1);
    assert.equal(await get(), null);
    advance(1);
    assert.ok(await get());
  }
});

test("a corrected provider version can probe without erasing daily spend", async t => {
  const key = "AI_TEXT_GROQ_CREDENTIAL_VERSION";
  const old = process.env[key];
  t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
  process.env[key] = "0";
  const quota = fixture({ rpd: 3 }).connect();
  const reserve = () => quota.reserve("basic", ["groq"]);
  const late = await reserve();
  await quota.finish(await reserve(), { kind: "disabled" });
  assert.equal(await reserve(), null);
  process.env[key] = "1";
  const probe = await reserve();
  assert.ok(probe);
  assert.equal(await quota.finish(late, { kind: "disabled" }), false);
  await quota.finish(probe);
  assert.equal(await reserve(), null);
});

test("Groq reset headers distinguish daily requests from tokens", () => {
  const hint = groqLimit(new Headers({
    "x-ratelimit-remaining-requests": "0", "x-ratelimit-reset-requests": "2m59.56s",
    "x-ratelimit-remaining-tokens": "0", "x-ratelimit-reset-tokens": "700ms",
  }));
  assert.equal(hint.daily, true);
  assert.equal(hint.retryAfter, "179.56");
  assert.equal(groqLimit(new Headers({ "x-ratelimit-remaining-requests": "3" })), null);
});

test("Groq anticipates a token shortage only with measured usage and a reset time", () => {
  const headers = new Headers({ "x-ratelimit-remaining-tokens": "900" });
  assert.equal(groqLimit(headers, 1600), null);
  headers.set("x-ratelimit-reset-tokens", "12.5s");
  assert.equal(groqLimit(headers), null);
  assert.equal(groqLimit(headers, 800), null);
  assert.deepEqual(groqLimit(headers, 1600), { kind: "limited", daily: false, retryAfter: "12.5" });
});

test("transient failures open a circuit and a crashed probe expires", async () => {
  const { connect, advance } = fixture();
  const q = connect();
  const get = () => q.reserve("basic", ["groq"]);
  for (let i = 0; i < 3; i++) await q.finish(await get(), { kind: "unavailable" });
  assert.equal(await get(), null);
  advance(30000);
  const abandoned = await get();
  assert.ok(abandoned);
  assert.equal(await get(), null);
  advance(60000);
  const newer = await get();
  assert.ok(newer);
  await q.finish(abandoned);
  assert.equal(await get(), null);
  await q.finish(newer);
  assert.ok(await get());
});

test("legacy calls consume the shared budget without changing the active model", async t => {
  const { sharedQuota } = require("../src/services/ai/providers/textQuota.service");
  const { chatCompletion } = require("../src/services/ai/providers/groqProvider.service");
  const { connect } = fixture({ rpd: 1 });
  const q = connect();
  t.mock.method(sharedQuota, "reserve", q.reserve);
  t.mock.method(sharedQuota, "finish", q.finish);
  for (const [name, value] of Object.entries({ AI_TEXT_POOL_ENABLED: "true", GROQ_API_KEY: "mock" })) {
    const old = process.env[name];
    process.env[name] = value;
    t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
  }
  const api = t.mock.method(global, "fetch", async () => Response.json({
    choices: [{ message: { content: "OK" } }],
  }));
  assert.equal((await chatCompletion({ messages: [] })).success, true);
  const ticket = await q.reserve("basic", ["groq", "gemini"]);
  assert.equal(ticket.provider, "gemini");
  assert.equal((await chatCompletion({ messages: [] })).errorType, "cooldown");
  assert.equal(api.mock.callCount(), 1);
});

test("Gemini daily cap resets at Pacific midnight, minute cap can span midnight", async () => {
  const { connect, advance } = fixture({ start: Date.parse("2026-05-01T06:59:59Z"), rpm: 1, rpd: 1 });
  const get = () => connect().reserve("basic", ["gemini"]);
  assert.ok(await get());
  advance(1000);
  assert.equal(await get(), null);
  advance(59000);
  assert.ok(await get());
  advance(60000);
  assert.equal(await get(), null);
});
