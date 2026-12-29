const express = require("express");
const Job = require("../models/lyrics-alignment-job.model");
const Draft = require("../models/song-lyrics.model");
const Song = require("../models/song.model");
const fargate = require("../services/lyricsFargate");

const router = express.Router();
const conflict = () => Object.assign(new Error("Inactive job"), { status: 409 });
const pick = (obj, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(obj, k)).map(k => [k, obj[k]]));

async function claim(id, worker) {
  const now = new Date();
  const job = await Job.findOneAndUpdate(
    { _id: id, dispatchMode: "fargate", ecsSlot: { $exists: true }, status: "pending" },
    { $set: { status: "processing", processingStartedAt: now, lastHeartbeatAt: now, workerId: worker },
      $inc: { attemptCount: 1 } }, { new: true }
  ).lean() || await Job.findOne({ _id: id, workerId: worker, status: "processing", dispatchMode: "fargate" }).lean();
  if (!job) throw conflict();
  const song = await Song.findById(job.songId).select("title artists duration audioPublicId audioUrl")
    .populate("artists", "name").lean();
  if (!song?.audioUrl || (song.audioPublicId || song.audioUrl) !== job.audioPublicId) throw conflict();
  const draft = job.pipelineMode === "lyrics_provided"
    ? await Draft.findOne({ songId: job.songId, version: job.expectedDraftVersion }).select("plainLyrics").lean()
    : {};
  if (!draft) throw conflict();
  return {
    job: pick(job, ["_id", "songId", "audioPublicId", "pipelineMode", "transcriptionModel", "language", "expectedDraftVersion"]),
    song: { ...pick(song, ["title", "duration", "audioPublicId", "audioUrl"]),
      artistName: song.artists?.map(a => a.name).join(", ") },
    draft: { plainLyrics: draft.plainLyrics },
  };
}

function completion(data, job) {
  if (data.status === "failed") return {
    status: "failed", stage: "FAILED", failedAt: new Date(),
    errorCode: String(data.errorCode || "WORKER_FAILED").slice(0, 80),
    errorMessage: "Không thể xử lý lời bài hát. Vui lòng kiểm tra bản thu và thử lại.",
  };
  const result = data.result;
  if (data.status !== "succeeded" || !Array.isArray(result?.syncedLines) ||
      !result.syncedLines.length || typeof result.lrcData !== "string" || !result.lrcData.trim()) {
    throw Object.assign(new Error("Invalid worker result"), { status: 400 });
  }
  const fields = job.pipelineMode === "auto_transcribe"
    ? pick(data, ["rawTranscript", "normalizedTranscript", "transcriptionSegments", "alignmentMode",
      "audioHash", "language", "transcriptionModel", "transcriptionProvider", "transcriptionConfidence"])
    : pick(data, ["metadata.alignmentMethod", "metadata.modelName", "metadata.pipelineVersion",
      "metadata.separationTimeSec", "metadata.alignmentTimeSec", "metadata.totalDurationSec", "metadata.performance"]);
  return { ...fields, status: "succeeded", stage: "COMPLETED", completedAt: new Date(),
    progressPercent: 100, progressMessage: "Đã hoàn tất xử lý lời bài hát.", result };
}

async function finish(filter, data) {
  await Job.db.transaction(async session => {
    const job = await Job.findOne(filter).session(session).lean();
    if (!job) throw conflict();
    if (job.status === data.status && ["succeeded", "failed"].includes(job.status)) return;
    if (job.status !== "processing") throw conflict();
    const update = completion(data, job);
    if (update.status === "succeeded" && job.pipelineMode === "lyrics_provided") {
      const saved = await Draft.collection.updateOne(
        { songId: job.songId, version: job.expectedDraftVersion },
        { $set: { lyricsType: "synced", syncSource: "ai_alignment", lastAlignmentJobId: job._id,
          lrcData: update.result.lrcData, syncedLines: update.result.syncedLines, updatedAt: new Date() },
          $inc: { version: 1 } }, { session });
      if (!saved.modifiedCount) {
        update.result.qualityStatus = "WARNING";
        update.result.qualityNotes = [...(update.result.qualityNotes || []),
          "DRAFT_MODIFIED_DURING_ALIGNMENT: Bản nháp đã thay đổi và được giữ nguyên."];
      }
    }
    await Job.collection.updateOne({ _id: job._id, status: "processing", workerId: filter.workerId },
      { $set: { ...update, updatedAt: new Date() } }, { session });
  });
}

router.post("/:id/:action", (req, res, next) => {
  if (!fargate.authenticated(req)) return res.sendStatus(401);
  next();
}, express.json({ limit: "4mb" }), async (req, res) => {
  const { id, action } = req.params;
  const { worker, data } = req.body || {};
  if (typeof worker !== "string" || !/^[a-f0-9]{32}$/.test(worker)) return res.sendStatus(400);
  const filter = { _id: id, workerId: worker, dispatchMode: "fargate" };
  try {
    if (action === "claim") return res.json(await claim(id, worker));
    if (!data || typeof data !== "object") return res.sendStatus(400);
    if (action === "finish") {
      await finish(filter, data);
    } else if (action === "progress") {
      const changes = pick(data, ["stage", "progressPercent", "progressMessage"]);
      const result = await Job.updateOne({ ...filter, status: "processing" },
        { $set: { ...changes, lastHeartbeatAt: new Date() } });
      if (!result.matchedCount) throw conflict();
    } else return res.sendStatus(404);
    return res.json({ ok: true });
  } catch (err) {
    if ([400, 409].includes(err.status)) return res.sendStatus(err.status);
    console.error("[lyrics] callback", id, action, err.name);
    return res.sendStatus(500);
  }
});

module.exports = { router, completion };
