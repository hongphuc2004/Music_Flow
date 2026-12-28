// Opt-in. Run only against a disposable local MongoDB (see PHASE_2.md).
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");
const State = require("../src/models/ai-text-pool-state.model");
const { mongoStore } = require("../src/services/ai/providers/textPoolStore");
const { createQuota } = require("../src/services/ai/providers/textQuota.service");

async function verify() {
  const port = Number(process.env.MF_TEST_MONGO_PORT);
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  const id = randomUUID();
  const connections = [];
  let time = 0;
  async function connect() {
    const db = await mongoose.createConnection("mongodb://127.0.0.1:" + port + "/mf_quota_test", {
      serverSelectionTimeoutMS: 3000,
    }).asPromise();
    connections.push(db);
    const model = db.model(State.modelName, State.schema);
    return createQuota({ store: mongoStore(model, id), now: () => time,
      limits: () => ({ rpm: 1, rpd: 5 }) });
  }
  try {
    const clients = await Promise.all([connect(), connect()]);
    const results = await Promise.all(Array.from({ length: 100 }, (_, i) =>
      clients[i % 2].reserve("basic", ["groq"])));
    assert.equal(results.filter(Boolean).length, 1);
    await clients[0].finish(results.find(Boolean), { kind: "limited", retryAfter: "120" });
    const backup = await clients[1].reserve("basic", ["groq", "gemini"]);
    assert.equal(backup.provider, "gemini");
    await clients[1].finish(backup);
    await Promise.all(connections.map(db => db.close()));
    time = 61000;
    const restarted = await connect();
    assert.equal(await restarted.reserve("plus", ["groq"]), null);
    time = 121000;
    assert.equal((await restarted.reserve("basic", ["groq", "gemini"])).provider, "gemini");
    assert.ok(await restarted.reserve("plus", ["groq"]));
    console.log("PASS MongoDB: 1/100 admitted, cooldown and active provider survived reconnect");
  } finally {
    await Promise.all(connections.map(db => db.close()));
  }
}

require("node:test")("isolated MongoDB quota contention and reconnect", {
  skip: !process.env.MF_TEST_MONGO_PORT,
}, verify);
