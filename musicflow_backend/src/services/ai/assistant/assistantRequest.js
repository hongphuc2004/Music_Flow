const { createHash } = require("node:crypto");
const Request = require("../../../models/assistant-request.model");
const Conversation = require("../../../models/assistant-conversation.model");
const Message = require("../../../models/assistant-message.model");
const Playlist = require("../../../models/mood-playlist.model");
const history = require("./assistantSongHistory");

function conflict(message) {
  return Object.assign(new Error(message), { status: 409, code: "AI_REQUEST_CONFLICT" });
}

async function replay(record, input) {
  if (!record?.conversation) throw conflict("Yêu cầu đang xử lý hoặc chưa xác nhận được kết quả. Hãy kiểm tra lịch sử.");
  const conversation = await Conversation.findOne({
    _id: record.conversation, actorId: input.actorId, actorType: "User", scope: input.scope || "global",
  });
  if (!conversation) throw conflict("Hội thoại không còn khả dụng.");
  const messages = await Promise.all(record.messages.map(_id =>
    Message.findOne({ _id, conversationId: conversation._id }).lean()));
  if (messages.length !== 2 || messages.some(m => !m)) throw conflict("Tin nhắn không còn khả dụng.");
  await history.refresh(messages);
  const playlist = record.playlist ? await Playlist.findOne({
    _id: record.playlist, userId: input.actorId, conversationId: conversation._id,
  }).populate(history.populateSongs) : null;
  const metadata = messages[1].metadata || {};
  const songs = playlist?.songs || metadata.songs || [];
  // Do not replay playback, navigation or other side effects on a duplicate.
  return { conversation, messages, playlist, songs, metadata, clientActions: [],
    assistantMessage: messages[1].content, assistantText: messages[1].content, replayed: true };
}

async function executeOnce(input, invoke) {
  const { requestId, actorId, actorRole, prompt, conversationId, scope = "global",
    sourcePlaylistId, targetSongId, preferredModel, mode = "chat" } = input;
  if (actorRole !== "user" || requestId == null) return invoke();
  if (typeof requestId !== "string" || !/^[a-zA-Z0-9_-]{12,96}$/.test(requestId)) {
    throw Object.assign(new Error("Mã yêu cầu không hợp lệ."), { status: 400 });
  }
  const _id = actorId + ":" + requestId;
  const fingerprint = createHash("sha256").update(JSON.stringify([
    prompt.trim(), conversationId, scope, sourcePlaylistId, targetSongId, preferredModel, mode,
  ])).digest("hex");
  try {
    await Request.create({ _id, fingerprint, expiresAt: new Date(Date.now() + 86400000) });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const record = await Request.findById(_id).lean();
    if (record?.fingerprint !== fingerprint) throw conflict("Mã yêu cầu đã dùng cho nội dung khác.");
    return replay(record, input);
  }
  let result;
  try {
    result = await invoke();
  } catch (error) {
    // An ambiguous failure after a write must never cause another playlist.
    if (["AI_BUSY", "AI_QUOTA_EXCEEDED", "QUOTA_EXCEEDED", "COVER_PROVIDER_LIMIT",
      "COVER_UNAVAILABLE", "COVER_EMPTY", "COVER_STORAGE"].includes(error.code) ||
        [400, 403, 404].includes(error.status)) {
      await Request.deleteOne({ _id, fingerprint });
    }
    throw error;
  }
  await Request.updateOne({ _id, fingerprint }, { $set: {
    conversation: result.conversation._id, messages: result.messages.map(m => m._id),
    playlist: result.playlist?._id || null,
  } }).catch(() => console.warn("Assistant receipt unavailable, duplicate replay disabled"));
  return result;
}

module.exports = { executeOnce };
