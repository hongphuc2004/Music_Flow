const { createHmac, timingSafeEqual } = require("node:crypto");
const Job = require("../models/lyrics-alignment-job.model");

const enabled = () => process.env.LYRICS_WORKER_MODE === "fargate";
const active = ["pending", "processing"];
const timeoutMs = 15 * 60_000;
const launchGraceMs = 5 * 60_000;
const slotIndex = { unique: true, partialFilterExpression: { ecsSlot: { $exists: true } } };

function configuration(env = process.env) {
  const requireValue = key => {
    if (!env[key]?.trim()) throw new Error("Missing " + key);
    return env[key].trim();
  };
  const url = new URL(requireValue("LYRICS_CALLBACK_ORIGIN"));
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/") {
    throw new Error("LYRICS_CALLBACK_ORIGIN must be an HTTPS origin");
  }
  const secret = requireValue("LYRICS_CALLBACK_SECRET");
  if (secret.length < 32) throw new Error("LYRICS_CALLBACK_SECRET too short");
  return {
    origin: url.origin, secret, region: requireValue("AWS_REGION"),
    cluster: requireValue("LYRICS_ECS_CLUSTER"),
    taskDefinition: requireValue("LYRICS_ECS_TASK_DEFINITION"),
    subnets: requireValue("LYRICS_ECS_SUBNETS").split(",").map(s => s.trim()),
    group: requireValue("LYRICS_ECS_SECURITY_GROUP"),
  };
}

// Only a per-job capability goes to ECS. Never send the signing secret or Atlas URI.
function tokenFor(secret, id) {
  return createHmac("sha256", secret).update("lyrics:" + id).digest("hex");
}

function authenticated(req) {
  if (!enabled() || !/^[a-f0-9]{24}$/.test(req.params.id)) return false;
  const actual = Buffer.from(req.get("Authorization") || "");
  const expected = Buffer.from("Bearer " + tokenFor(configuration().secret, req.params.id));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function taskInput(config, id) {
  return {
    cluster: config.cluster, taskDefinition: config.taskDefinition, launchType: "FARGATE",
    count: 1, clientToken: id, startedBy: id,
    networkConfiguration: { awsvpcConfiguration: {
      subnets: config.subnets, securityGroups: [config.group], assignPublicIp: "ENABLED",
    } },
    overrides: { containerOverrides: [{ name: "lyrics", environment: [
      { name: "JOB_URL", value: config.origin + "/api/internal/lyrics/" + id },
      { name: "JOB_TOKEN", value: tokenFor(config.secret, id) },
    ] }] },
  };
}

function createDispatcher(jobs, ecs, config) {
  const { RunTaskCommand, DescribeTasksCommand, StopTaskCommand } = require("@aws-sdk/client-ecs");
  let busy = false;
  const fail = (_id, code) => jobs.updateOne({ _id, status: { $in: active } }, {
    $set: { status: "failed", stage: "FAILED", failedAt: new Date(), errorCode: code,
      errorMessage: code === "WORKER_TIMEOUT" ? "Quá thời gian xử lý AI." : "Worker AI chưa sẵn sàng. Vui lòng thử lại." },
  });
  const release = _id => jobs.updateOne({ _id, status: { $nin: active } }, { $unset: { ecsSlot: "" } });

  async function launch(job) {
    const id = String(job._id);
    let arn;
    try {
      const { tasks } = await ecs.send(new RunTaskCommand(taskInput(config, id)));
      if (!tasks?.[0]?.taskArn) throw new Error("Missing ECS task");
      arn = tasks[0].taskArn;
    } catch (err) {
      console.error("[lyrics] RunTask", id, err.name);
      // Unknown delivery: replay the same ECS clientToken on the next tick.
      if (err.$retryable || err.$metadata?.httpStatusCode >= 500 ||
          ["TimeoutError", "NetworkingError", "ECONNRESET", "ETIMEDOUT"].includes(err.code || err.name)) return;
      await fail(job._id, "WORKER_LAUNCH_FAILED");
      return release(job._id);
    }
    await jobs.updateOne({ _id: job._id }, { $set: { ecsArn: arn } });
  }

  async function reconcile(job) {
    const running = active.includes(job.status);
    const age = Date.now() - job.ecsStartedAt.getTime();
    if (!job.ecsArn) {
      if (age < 60000) return;
      if (running && age < launchGraceMs) return launch(job);
      await fail(job._id, "WORKER_LAUNCH_FAILED");
      return release(job._id);
    }
    const target = { cluster: config.cluster, task: job.ecsArn };
    const { tasks, failures } = await ecs.send(new DescribeTasksCommand({
      cluster: config.cluster, tasks: [job.ecsArn],
    }));
    const task = tasks?.[0];
    if (task?.lastStatus === "STOPPED" || (!task && age > 60000 && failures?.[0]?.reason === "MISSING")) {
      if (task) console.info("[lyrics] stopped", String(job._id), {
        exitCode: task.containers?.[0]?.exitCode,
        pullMs: task.pullStoppedAt - task.pullStartedAt,
        runtimeMs: task.stoppedAt - task.startedAt,
      });
      if (running) await fail(job._id, "WORKER_STOPPED");
      return release(job._id);
    }
    const expired = job.processingStartedAt
      ? Date.now() - job.processingStartedAt.getTime() > timeoutMs
      : age > launchGraceMs;
    if (expired && running) await fail(job._id, "WORKER_TIMEOUT");
    if ((expired || ["failed", "cancelled"].includes(job.status)) && task?.desiredStatus !== "STOPPED") {
      await ecs.send(new StopTaskCommand(target));
    }
  }

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      const occupied = await jobs.find({ ecsSlot: { $exists: true } },
        { projection: { status: 1, ecsStartedAt: 1, ecsArn: 1, processingStartedAt: 1 } }).toArray();
      for (const job of occupied) {
        try { await reconcile(job); }
        catch (err) {
          if (Date.now() - job.ecsStartedAt.getTime() > timeoutMs + launchGraceMs) {
            await fail(job._id, "WORKER_TIMEOUT");
            await release(job._id);
          }
          console.error("[lyrics] reconcile", err.name);
        }
      }
      for (const slot of [0, 1]) {
        if (await jobs.findOne({ ecsSlot: slot }, { projection: { _id: 1 } })) continue;
        try {
          const job = await jobs.findOneAndUpdate(
            { dispatchMode: "fargate", status: "pending", ecsSlot: { $exists: false } },
            { $set: { ecsSlot: slot, ecsStartedAt: new Date(), stage: "STARTING",
              progressMessage: "Đang khởi động worker AI…" } },
            { sort: { createdAt: 1 }, returnDocument: "after", includeResultMetadata: false });
          if (!job) break;
          await launch(job);
        } catch (err) {
          if (err.code !== 11000) throw err;
        }
      }
    } catch (err) {
      console.error("[lyrics] dispatch", err.name, err.code);
    } finally {
      busy = false;
    }
  }
  return tick;
}

let tick;
async function start() {
  if (!enabled()) return;
  const { ECSClient } = require("@aws-sdk/client-ecs");
  const config = configuration();
  const jobs = Job.db.db.collection(Job.collection.name);
  await jobs.createIndex({ ecsSlot: 1 }, slotIndex);
  const ecs = new ECSClient({ region: config.region, maxAttempts: 2,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 20000, throwOnRequestTimeout: true } });
  tick = createDispatcher(jobs, ecs, config);
  setInterval(tick, 15000).unref();
  void tick();
}

function jobFields() {
  if (!enabled()) return {};
  if (!tick) throw Object.assign(new Error("Worker AI chưa sẵn sàng"), { status: 503 });
  return { dispatchMode: "fargate", progressMessage: "Đang chờ worker AI…" };
}

module.exports = { enabled, authenticated, start, jobFields, wake: () => tick?.(),
  configuration, taskInput, createDispatcher };
