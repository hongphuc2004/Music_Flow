const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const axios = require("axios");
const { randomUUID } = require("node:crypto");
const { getGeminiProjects } = require("../src/config/gemini");

function useProjects(t) {
  const env = {
    GEMINI_API_KEY: randomUUID(),
    GEMINI_API_KEY_PRO: randomUUID(),
    GEMINI_PROJECT_NUMBER: "",
    GEMINI_PROJECT_NUMBER_PRO: "",
  };
  for (const [name, value] of Object.entries(env)) {
    const saved = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (saved == null) delete process.env[name];
      else process.env[name] = saved;
    });
  }
  return [env.GEMINI_API_KEY, env.GEMINI_API_KEY_PRO];
}

function exhausted(model, operation = "Generate") {
  const violations = [{
    quotaId: operation + "RequestsPerDayPerProjectPerModel-FreeTier",
    quotaDimensions: { model },
    quotaValue: "17",
  }];
  return Object.assign(new Error("Quota exceeded"), {
    status: 429, errorDetails: [{ violations }], response: { status: 429 },
  });
}

test("duplicate keys and duplicate project numbers do not create separate pools", t => {
  const [first, second] = useProjects(t);
  process.env.GEMINI_API_KEY_PRO = first;
  assert.equal(getGeminiProjects().length, 1);
  process.env.GEMINI_API_KEY_PRO = second;
  process.env.GEMINI_PROJECT_NUMBER = process.env.GEMINI_PROJECT_NUMBER_PRO = "123";
  assert.equal(getGeminiProjects().length, 1);
});

test("router switches projects only after exhausting primary models and returns after reset", async t => {
  const [first, second] = useProjects(t);
  const exists = fs.existsSync;
  t.mock.method(fs, "existsSync", path => /gemini_router_state/.test(path) ? false : exists(path));
  t.mock.method(fs, "writeFileSync", () => {});
  t.mock.method(fs, "mkdirSync", () => {});
  const schedule = global.setTimeout;
  t.mock.method(global, "setTimeout", (fn, ms) => ms === 500 ? {} : schedule(fn, 0));
  const router = require("../src/services/ai/providers/geminiRouter.service");
  const fetched = [];
  t.mock.method(axios, "get", async (_, options) => {
    const key = options.headers["x-goog-api-key"];
    fetched.push(key);
    return { data: { models: [{
      name: key === first ? "models/gemini-first" : "models/gemini-second",
      supportedGenerationMethods: ["generateContent"],
    }] } };
  });
  const sync = await router.syncDiscoveredModelsInBackground();
  assert.deepEqual(fetched, [first, second]);
  assert.deepEqual(sync.added, ["gemini-first"]);
  assert.deepEqual(sync.backup.added, ["gemini-second"]);

  for (const status of [400, 429, 503]) {
    const keys = new Set();
    await assert.rejects(router.executeWithModelRouter({
      task: async (_, __, key) => {
        keys.add(key);
        throw Object.assign(new Error("temporary"), { status });
      },
    }), { status });
    assert.deepEqual([...keys], [first]);
  }

  const attempts = [];
  const task = async (model, _, key) => {
    attempts.push([key, model]);
    if (key === first) throw exhausted(model);
    return model;
  };
  const [a, b] = router.TIER_MODEL_POOLS.basic;
  assert.equal(await router.executeWithModelRouter({ task }), a);
  assert.deepEqual(attempts, [[first, a], [first, b], [first, "gemini-first"], [second, a]]);
  attempts.length = 0;
  await router.executeWithModelRouter({ task });
  assert.deepEqual(attempts, [[second, a]]);
  await assert.rejects(router.executeWithModelRouter({
    task: async model => { throw exhausted(model); },
  }), /Không còn Gemini/);

  const RealDate = Date;
  const tomorrow = router.getNextMidnightLA().getTime() + 1000;
  global.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [tomorrow])); }
    static now() { return tomorrow; }
  };
  t.after(() => { global.Date = RealDate; });
  assert.equal(await router.executeWithModelRouter({ task: async (_, __, key) => key }), first);
});

test("embedding isolates daily exhaustion by project and keeps temporary errors local", async t => {
  const [first, second] = useProjects(t);
  const embedding = require("../src/services/ai/providers/geminiEmbedding.service");
  const attempts = [];
  let daily = false;
  t.mock.method(axios, "post", async (url, _, options) => {
    const key = options.headers["x-goog-api-key"];
    attempts.push(key);
    if (!daily) throw Object.assign(new Error("Rate limit"), { response: { status: 429 } });
    if (key === first) throw exhausted(url.split("/").pop().split(":")[0], "EmbedContent");
    return { data: { embedding: { values: [1, 2] } } };
  });
  assert.equal(await embedding.getEmbedding("temporary"), null);
  assert.deepEqual(attempts, [first, first]);
  attempts.length = 0;
  daily = true;
  assert.deepEqual((await embedding.getEmbedding("daily")).vector, [1, 2]);
  assert.deepEqual(attempts, [first, first, second]);
});
