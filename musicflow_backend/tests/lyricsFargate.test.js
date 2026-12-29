const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { configuration, taskInput, createDispatcher, jobFields } = require("../src/services/lyricsFargate");
const { router, completion } = require("../src/routes/lyricsWorker.route");
const Job = require("../src/models/lyrics-alignment-job.model");
const Draft = require("../src/models/song-lyrics.model");

const env = {
  LYRICS_CALLBACK_ORIGIN: "https://backend.example.org", LYRICS_CALLBACK_SECRET: "a".repeat(48),
  AWS_REGION: "ap-south-1", LYRICS_ECS_CLUSTER: "cluster", LYRICS_ECS_TASK_DEFINITION: "family:1",
  LYRICS_ECS_SUBNETS: "sub-a,sub-b", LYRICS_ECS_SECURITY_GROUP: "sg-test",
};
const cfg = configuration(env);
const id = "1".repeat(24);

test("polling is the default, Fargate rejects insecure callback origins", () => {
  assert.deepEqual(jobFields(), {});
  assert.throws(() => configuration({ ...env, LYRICS_CALLBACK_ORIGIN: "http://example.org" }));
  assert.throws(() => configuration({ ...env, LYRICS_CALLBACK_SECRET: "weak" }));
});

test("one idempotent task, per-job credentials, no Atlas or signing secret", () => {
  const input = taskInput(cfg, id);
  assert.equal(input.clientToken, id);
  assert.equal(input.launchType, "FARGATE");
  assert.equal(input.count, 1);
  assert.deepEqual(input.networkConfiguration.awsvpcConfiguration.subnets, ["sub-a", "sub-b"]);
  assert.ok(!JSON.stringify(input).includes(cfg.secret));
  assert.deepEqual(input.overrides.containerOverrides[0].environment.map(x => x.name), ["JOB_URL", "JOB_TOKEN"]);
});

test("queue only dispatches two occupied slots, stops cancellation, releases on STOPPED", async () => {
  const jobs = [1, 2, 3].map(i => ({ _id: String(i), status: "pending" }));
  const calls = [];
  let stopped = false;
  const driver = {
    find: () => ({ toArray: async () => jobs.filter(j => j.ecsSlot != null) }),
    findOne: async q => jobs.find(j => j.ecsSlot === q.ecsSlot),
    findOneAndUpdate: async (q, op) => {
      assert.equal(q.dispatchMode, "fargate");
      const job = jobs.find(j => j.ecsSlot == null && j.status === q.status);
      return job && Object.assign(job, op.$set);
    },
    updateOne: async (q, op) => {
      const job = jobs.find(j => j._id === q._id);
      if (op.$unset) delete job.ecsSlot;
      else Object.assign(job, op.$set);
    },
  };
  const tick = createDispatcher(driver, { send: async cmd => {
    calls.push(cmd.constructor.name);
    return { tasks: [{ taskArn: "arn", lastStatus: stopped ? "STOPPED" : "RUNNING" }] };
  } }, cfg);
  await Promise.all([tick(), tick()]);
  assert.equal(calls.length, 2);
  jobs[0].status = "failed";
  jobs[1].processingStartedAt = new Date(0);
  await tick();
  assert.equal(calls.filter(c => c === "StopTaskCommand").length, 2);
  assert.equal(jobs[1].errorCode, "WORKER_TIMEOUT");
  assert.equal(jobs[2].ecsSlot, undefined);
  stopped = true;
  await tick();
  assert.equal(jobs[2].ecsSlot, 0);
});

test("reject invalid completion, keep transcription and drop arbitrary fields", () => {
  assert.throws(() => completion({ status: "succeeded" }, {}));
  const result = { syncedLines: [{}], lrcData: "test" };
  const data = completion({ status: "succeeded", result, rawTranscript: "sample", songId: "override" },
    { pipelineMode: "auto_transcribe" });
  assert.equal(data.rawTranscript, "sample");
  assert.equal(data.songId, undefined);
});

test("HTTP callback scope, cancellation and draft version protection", async t => {
  Object.assign(process.env, env, { LYRICS_WORKER_MODE: "fargate" });
  t.after(() => { delete process.env.LYRICS_WORKER_MODE; });
  const app = express();
  app.use("/jobs", router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const job = { _id: id, songId: "song", expectedDraftVersion: 7, pipelineMode: "lyrics_provided", status: "processing" };
  t.mock.method(Job.db, "transaction", callback => callback({}));
  t.mock.method(Job, "findOne", () => ({ session: () => ({ lean: async () => job }) }));
  let committed;
  t.mock.method(Draft.collection, "updateOne", async query => {
    assert.equal(query.version, 7);
    return { modifiedCount: 0 };
  });
  t.mock.method(Job.collection, "updateOne", async (_, op) => { committed = op.$set; });
  const post = token => fetch("http://127.0.0.1:" + server.address().port + "/jobs/" + id + "/finish", {
    method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify({ worker: "b".repeat(32), data: { status: "succeeded",
      result: { syncedLines: [{ text: "test" }], lrcData: "test" } } }),
  });
  const token = key => taskInput(cfg, key).overrides.containerOverrides[0].environment[1].value;
  assert.equal((await post(token("other"))).status, 401);
  assert.equal((await post(token(id))).status, 200);
  assert.equal(committed.result.qualityStatus, "WARNING");
  job.status = "failed";
  assert.equal((await post(token(id))).status, 409);
});
