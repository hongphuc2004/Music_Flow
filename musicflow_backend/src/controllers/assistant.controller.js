const { populateSongs, refresh } = require("../services/ai/assistant/assistantSongHistory");
const { dailyUsage } = require("../services/ai/assistant/aiQuota.service");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const AssistantService = require("../services/ai/assistant/assistant.service");
const AssistantConversation = require("../models/assistant-conversation.model");
const AssistantMessage = require("../models/assistant-message.model");
const MoodPlaylist = require("../models/mood-playlist.model");

const Playlist = require("../models/playlist.model");
const Song = require("../models/song.model");
const User = require("../models/user.model");
const pendingMessages = new Set();

// Login and refresh issue userId-only tokens. Resolve a missing role on the server.
async function isListener(req) {
  if (req.userRole != null) return req.userRole === "user";
  return Boolean(await User.exists({ _id: req.userId, role: "user" }));
}

const moodEdit = require("../services/ai/mood/moodEdit.service");

function listenerAction(handler) {
  return async (req, res) => {
    try {
      if (!mongoose.isObjectIdOrHexString(req.params.id)) {
        return res.status(400).json({ success: false, message: "Mã playlist không hợp lệ." });
      }
      if (!(await isListener(req))) {
        return res.status(403).json({ success: false, message: "Chỉ dành cho người nghe." });
      }
      return await handler(req, res);
    } catch {
      return res.status(500).json({ success: false, message: "Không thể cập nhật phiên DJ." });
    }
  };
}

exports.continuePlaylist = listenerAction(async (req, res) => {
  const queueIds = req.body?.queueIds;
  if (!Array.isArray(queueIds) || queueIds.length > 200 || !queueIds.every(id => mongoose.isObjectIdOrHexString(id))) {
    return res.status(400).json({ success: false, message: "Hàng đợi không hợp lệ." });
  }
  const songs = await moodEdit.continuePlaylist(req.userId, req.params.id, queueIds);
  if (!songs) return res.status(404).json({ success: false, message: "Không tìm thấy playlist." });
  return res.json({ success: true, data: { songs } });
});

exports.skipTrack = listenerAction(async (req, res) => {
  const songId = req.body?.songId;
  if (!mongoose.isObjectIdOrHexString(songId)) {
    return res.status(400).json({ success: false, message: "Mã bài hát không hợp lệ." });
  }
  const track = await Song.findOne({ _id: songId, ...populateSongs.match }).select("artists").lean();
  if (!track) return res.status(404).json({ success: false, message: "Bài hát không khả dụng." });
  const skip = { songId, artistIds: track.artists, at: new Date() };
  const result = await MoodPlaylist.updateOne({ _id: req.params.id, userId: req.userId },
    { $push: { earlySkips: { $each: [skip], $slice: -30 } } });
  if (!result.matchedCount) return res.status(404).json({ success: false, message: "Không tìm thấy playlist." });
  return res.json({ success: true });
});

exports.savePlaylist = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.isObjectIdOrHexString(id)) return res.status(400).json({ success: false, message: "Mã playlist không hợp lệ." });
  try {
    if (!(await isListener(req))) {
      return res.status(403).json({ success: false, message: "Chỉ dành cho người nghe." });
    }
    const userId = req.userId;
    const source = await MoodPlaylist.findOne({ _id: id, userId })
      .select("title songs").populate({ path: "songs", match: populateSongs.match, select: "_id" }).lean();
    if (!source) return res.status(404).json({ success: false, message: "Không tìm thấy playlist." });
    if (!source.songs.length) return res.status(409).json({ success: false, message: "Playlist không còn bài nào khả dụng." });
    // A fixed id per version makes repeated saves safe without overwriting library edits.
    const saved = await Playlist.findOneAndUpdate({ _id: id, userId }, {
      $setOnInsert: { name: source.title, songs: source.songs.map(song => song._id), isPublic: false },
    }, { upsert: true, returnDocument: "after", runValidators: true }).select("_id name").lean();
    await User.updateOne({ _id: userId }, { $addToSet: { playlists: saved._id } });
    return res.json({ success: true, data: saved });
  } catch {
    return res.status(500).json({ success: false, message: "Không thể lưu playlist vào thư viện." });
  }
};

exports.sendMessage = async (req, res) => {
  let pendingKey;
  try {
    const { sourcePlaylistId, targetSongId, prompt, conversationId, scope = "global", model, mode } = req.body;
    const actorId = req.userId;
    const actorRole = req.userRole || "user";
    const actorType = actorRole === "artist" ? "Artist" : "User";

    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập nội dung tin nhắn.",
      });
    }

    if (actorRole === "user") {
      const key = JSON.stringify([actorId, conversationId || scope, prompt.trim(), sourcePlaylistId, targetSongId]);
      if (pendingMessages.has(key)) return res.status(409).json({ success: false, message: "Yêu cầu này đang được xử lý." });
      pendingKey = key;
      pendingMessages.add(key);
    }
    const result = await AssistantService.processMessage({
      requestId: req.body.requestId,
      sourcePlaylistId,
      targetSongId,
      prompt,
      conversationId,
      actorId,
      actorType,
      actorRole,
      scope,
      preferredModel: model,
      mode,
    });

    return res.json({
      success: true,
      data: {
        conversation: result.conversation,
        messages: result.messages,
        message: result.messages[1] || null,
        playlist: result.playlist,
        songs: result.songs,
        clientActions: result.clientActions,
        pendingConfirmations: result.pendingConfirmations || [],
        assistantMessage: result.assistantMessage,
        metadata: result.metadata,
        replayed: Boolean(result.replayed),
      },
    });
  } catch (error) {
    console.error("Assistant sendMessage error:", error);
    const status = error.status || 500;
    return res.status(status).json({
      code: error.code,
      success: false,
      message: error.message || "Đã xảy ra lỗi khi trợ lý xử lý tin nhắn.",
    });
  } finally {
    if (pendingKey) pendingMessages.delete(pendingKey);
  }
};

exports.ratePlaylist = async (req, res) => {
  const { id } = req.params;
  const feedback = req.body?.feedback;
  if (req.userRole === "artist") {
    return res.status(403).json({ success: false, message: "Chỉ dành cho người nghe." });
  }
  if (!mongoose.isObjectIdOrHexString(id) || !["like", "dislike", null].includes(feedback)) {
    return res.status(400).json({ success: false, message: "Phản hồi không hợp lệ." });
  }
  try {
    const playlist = await MoodPlaylist.findOneAndUpdate(
      { _id: id, userId: req.userId, "songs.0": { $exists: true } },
      { $set: { feedback, feedbackAt: feedback ? new Date() : null } },
      { returnDocument: "after", runValidators: true }
    ).select("feedback").lean();
    if (!playlist) {
      return res.status(404).json({ success: false, message: "Không tìm thấy playlist." });
    }
    return res.json({ success: true, data: playlist });
  } catch {
    return res.status(500).json({ success: false, message: "Không thể lưu phản hồi." });
  }
};

exports.getConversations = async (req, res) => {
  try {
    const actorId = req.userId;
    const { scope } = req.query;

    const filter = { actorId, actorType: req.userRole === "artist" ? "Artist" : "User" };
    if (scope && scope !== "all") {
      filter.scope = scope;
    }

    const conversations = await AssistantConversation.find(filter)
      .sort({ updatedAt: -1 })
      .lean();

    return res.json({
      success: true,
      data: conversations,
    });
  } catch (error) {
    console.error("Assistant getConversations error:", error);
    return res.status(500).json({
      success: false,
      message: "Không thể tải danh sách cuộc hội thoại.",
    });
  }
};

exports.getConversationDetail = async (req, res) => {
  try {
    const { id } = req.params;
    const actorId = req.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "ID cuộc hội thoại không hợp lệ.",
      });
    }

    const actorType = req.userRole === "artist" ? "Artist" : "User";
    const conversation = await AssistantConversation.findOne({ _id: id, actorId, actorType }).lean();
    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy cuộc hội thoại.",
      });
    }

    const [messages, playlists] = await Promise.all([
      AssistantMessage.find({ conversationId: id }).sort({ createdAt: 1, _id: 1 }).lean(),
      MoodPlaylist.find({ conversationId: id })
        .select("-songSnapshots -earlySkips").populate(populateSongs)
        .populate("matchedTopicIds", "name description")
        .populate("matchedArtistIds", "name avatar")
        .sort({ createdAt: 1 })
        .lean(),
    ]);

    if (playlists.length && await isListener(req)) {
      const saved = await Playlist.find({ userId: actorId, _id: { $in: playlists.map(p => p._id) } })
        .select("_id").lean();
      const ids = new Set(saved.map(p => String(p._id)));
      for (const playlist of playlists) {
        if (ids.has(String(playlist._id))) playlist.libraryStatus = "saved";
      }
    }
    await refresh(messages, req.userRole === "artist" ? actorId : null);
    return res.json({
      success: true,
      data: {
        conversation,
        messages,
        playlists,
      },
    });
  } catch (error) {
    console.error("Assistant getConversationDetail error:", error);
    return res.status(500).json({
      success: false,
      message: "Không thể tải thông tin cuộc hội thoại.",
    });
  }
};

exports.deleteConversation = async (req, res) => {
  try {
    const { id } = req.params;
    const actorId = req.userId;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "ID cuộc hội thoại không hợp lệ.",
      });
    }

    const actorType = req.userRole === "artist" ? "Artist" : "User";
    const existing = await AssistantConversation.findOne({ _id: id, actorId, actorType }).select("_id actorType");
    if (!existing) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy cuộc hội thoại hoặc bạn không có quyền xóa.",
      });
    }

    await dailyUsage(req.userId, existing.actorType);
    await Promise.all([
      AssistantMessage.deleteMany({ conversationId: id }),
      MoodPlaylist.deleteMany({ conversationId: id }),
      AssistantConversation.deleteOne({ _id: id, actorId }),
    ]);

    return res.json({
      success: true,
      message: "Đã xóa cuộc hội thoại thành công.",
    });
  } catch (error) {
    console.error("Assistant deleteConversation error:", error);
    return res.status(500).json({
      success: false,
      message: "Không thể xóa cuộc hội thoại.",
    });
  }
};

exports.confirmAction = async (req, res) => {
  try {
    const { actionId } = req.params;
    if (!actionId) {
      return res.status(400).json({
        success: false,
        message: "Thiếu Action ID để xác nhận.",
      });
    }

    // Verify Action ID (JWT short-lived token)
    const decoded = jwt.verify(actionId, process.env.JWT_SECRET);
    if (!decoded || !decoded.type) {
      return res.status(400).json({
        success: false,
        message: "Hành động xác nhận không hợp lệ.",
      });
    }

    // Process action based on decoded type
    // Note: Actions will be expanded in future versions.
    let responseData = null;

    if (decoded.type === "CREATE_PLAYLIST") {
      // Stub for creating playlist action confirmation
      responseData = {
        action: "CREATE_PLAYLIST",
        status: "completed",
      };
    }

    return res.json({
      success: true,
      message: "Xác nhận hành động thành công.",
      data: responseData,
    });
  } catch (error) {
    console.error("Assistant confirmAction error:", error);
    if (error.name === "TokenExpiredError") {
      return res.status(400).json({
        success: false,
        message: "Yêu cầu xác nhận đã hết hạn (giới hạn trong 5 phút).",
      });
    }
    return res.status(400).json({
      success: false,
      message: "Không thể xác nhận hành động này.",
    });
  }
};

exports.getQuota = async (req, res) => {
  try {
    const actorId = req.userId;
    const actorRole = req.userRole || "user";
    const aiQuotaService = require("../services/ai/assistant/aiQuota.service");

    if (actorRole === "admin") {
      return res.json({
        success: true,
        data: {
          role: "admin",
          unlimited: true,
          usedToday: 0,
          used24h: 0,
          remaining: null,
          limit: null,
          planLabel: "Quản trị viên (Không giới hạn)",
          resetTime: "00:00",
        },
      });
    }

    if (actorRole === "artist") {
      const quotaInfo = await aiQuotaService.checkArtistQuota(actorId).catch((err) => {
        if (err.status === 403) {
          if (err.quotaInfo) return { ...err.quotaInfo, isExhausted: true };
          const limit = err.limit || (err.isPro ? 70 : 10);
          return {
            role: "artist",
            isPro: Boolean(err.isPro),
            unlimited: false,
            tierLimit: err.tierLimit || (err.isPro ? 70 : 10),
            customAiLimit: err.customAiLimit,
            bonusAiQuota: err.bonusAiQuota || 0,
            effectiveLimit: limit,
            usedToday: limit,
            used24h: limit,
            remaining: 0,
            limit: limit,
            isExhausted: true,
            planLabel: err.isPro ? "Artist Studio Pro" : "Artist Studio (Free)",
            resetTime: "00:00",
          };
        }
        throw err;
      });

      return res.json({
        success: true,
        data: quotaInfo,
      });
    }

    const quotaInfo = await aiQuotaService.checkQuota(actorId, actorRole);
    return res.json({
      success: true,
      data: quotaInfo,
    });
  } catch (error) {
    if (error.status === 403) {
      return res.json({
        success: true,
        data: error.quotaInfo || {
          role: req.userRole || "user",
          unlimited: false,
          remaining: 0,
          limit: 5,
          usedToday: 5,
          used24h: 5,
          isExhausted: true,
          resetTime: "00:00",
        },
      });
    }
    return res.status(error.status || 500).json({
      success: false,
      message: error.message || "Không thể kiểm tra hạn mức AI.",
    });
  }
};

