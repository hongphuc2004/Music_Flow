const mongoose = require("mongoose");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const Mv = require("../models/mv.model");
const MvPlayEvent = require("../models/mv-play-event.model");
const { cache } = require("../utils/cache.util");
const { escapeRegex, normalizeText } = require("../utils/string.util");
const { fetchSingleYoutubeStats } = require("../utils/youtube-stats.util");

const MV_PLAY_COOLDOWN_MS = 3 * 60 * 1000;

const getListener = (req) => {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (token && process.env.JWT_SECRET) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const userId = decoded.userId || decoded.id || decoded._id;
      if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        return { userId, anonymousKey: null };
      }
    } catch {
      // Invalid optional tokens are treated as anonymous for public playback.
    }
  }

  const ipAddress = req.ip || req.socket?.remoteAddress || "unknown";
  const userAgent = String(req.headers["user-agent"] || "unknown");
  const anonymousKey = crypto
    .createHash("sha256")
    .update(`${ipAddress}|${userAgent}`)
    .digest("hex");
  return { userId: null, anonymousKey };
};

const extractYoutubeId = (input = "") => {
  const raw = String(input).trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
  const match = raw.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return match ? match[1] : "";
};

const toSlug = (text = "") =>
  normalizeText(text)
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || `mv-${Date.now()}`;

exports.extractYoutubeId = extractYoutubeId;

exports.getMvs = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter = { isPublic: true };

    if (req.query.artistId && mongoose.Types.ObjectId.isValid(req.query.artistId)) {
      filter.artists = req.query.artistId;
    }
    if (req.query.songId && mongoose.Types.ObjectId.isValid(req.query.songId)) {
      filter.songId = req.query.songId;
    }
    if (req.query.q) {
      filter.title = { $regex: escapeRegex(String(req.query.q).trim()), $options: "i" };
    }

    const [mvs, total] = await Promise.all([
      Mv.find(filter)
        .populate("artists", "name slug avatar")
        .populate("songId", "title slug imageUrl")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Mv.countDocuments(filter),
    ]);

    return res.json({ success: true, data: mvs, total, page, limit });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getMvById = async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const query = mongoose.Types.ObjectId.isValid(idOrSlug)
      ? { _id: idOrSlug, isPublic: true }
      : { slug: idOrSlug, isPublic: true };

    const mv = await Mv.findOne(query)
      .populate("artists", "name slug avatar")
      .populate("songId", "title slug imageUrl audioUrl")
      .lean();

    if (!mv) {
      return res.status(404).json({ success: false, message: "MV not found" });
    }

    return res.json({ success: true, data: mv });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.incrementMvView = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid MV id" });
    }
    const mv = await Mv.findByIdAndUpdate(
      req.params.id,
      { $inc: { viewCount: 1 } },
      { new: true }
    ).select("viewCount");

    if (!mv) {
      return res.status(404).json({ success: false, message: "MV not found" });
    }
    return res.json({ success: true, data: mv });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.registerMvPlay = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid MV id" });
    }

    const mv = await Mv.findOne({ _id: id, isPublic: true }).select("_id playCount").lean();
    if (!mv) {
      return res.status(404).json({ success: false, message: "MV not found" });
    }

    const listener = getListener(req);
    const cooldownStart = new Date(Date.now() - MV_PLAY_COOLDOWN_MS);
    const recentPlay = await MvPlayEvent.findOne({
      mvId: mv._id,
      ...(listener.userId ? { userId: listener.userId } : { anonymousKey: listener.anonymousKey }),
      playedAt: { $gte: cooldownStart },
    }).select("_id").lean();

    if (recentPlay) {
      return res.json({
        success: true,
        data: { counted: false, playCount: mv.playCount || 0 },
      });
    }

    const playEvent = await MvPlayEvent.create({
      mvId: mv._id,
      userId: listener.userId,
      anonymousKey: listener.anonymousKey,
      playedAt: new Date(),
    });

    try {
      const updatedMv = await Mv.findByIdAndUpdate(
        mv._id,
        { $inc: { playCount: 1 } },
        { new: true, select: "playCount" }
      ).lean();

      if (!updatedMv) {
        await MvPlayEvent.deleteOne({ _id: playEvent._id });
        return res.status(404).json({ success: false, message: "MV not found" });
      }

      cache.invalidate("rankings:");
      return res.json({
        success: true,
        data: { counted: true, playCount: updatedMv.playCount || 0 },
      });
    } catch (error) {
      await MvPlayEvent.deleteOne({ _id: playEvent._id });
      throw error;
    }
  } catch (error) {
    console.error("Register MV play error:", error);
    return res.status(500).json({ success: false, message: "Could not register MV play" });
  }
};

exports.createMv = async (req, res) => {
  try {
    if (req.userRole !== "admin" && req.userRole !== "artist") {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }

    const { title, youtubeUrl, youtubeId: rawId, thumbnail, artists, songId, isPublic } = req.body;
    const youtubeId = extractYoutubeId(rawId || youtubeUrl);
    if (!title || !youtubeId) {
      return res.status(400).json({ success: false, message: "title and valid YouTube URL/ID are required" });
    }

    const artistIds = req.userRole === "artist"
      ? [req.userId]
      : (Array.isArray(artists) ? artists.filter((id) => mongoose.Types.ObjectId.isValid(id)) : []);

    const youtubeStats = await fetchSingleYoutubeStats(youtubeId);

    const mv = await Mv.create({
      title: String(title).trim(),
      slug: `${toSlug(title)}-${youtubeId.slice(0, 6).toLowerCase()}`,
      youtubeId,
      thumbnail: thumbnail?.trim() || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      artists: artistIds,
      songId: mongoose.Types.ObjectId.isValid(songId) ? songId : null,
      isPublic: isPublic !== undefined ? Boolean(isPublic) : true,
      ...(youtubeStats ? { youtubeStats } : {}),
    });

    if (mv.isPublic) {
      cache.invalidate("rankings:");
    }

    return res.status(201).json({ success: true, data: mv });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: "MV này đã tồn tại trên hệ thống" });
    }
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.deleteMv = async (req, res) => {
  try {
    if (req.userRole !== "admin" && req.userRole !== "artist") {
      return res.status(403).json({ success: false, message: "Forbidden" });
    }
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid MV id" });
    }
    const mv = await Mv.findById(req.params.id);
    if (!mv) {
      return res.status(404).json({ success: false, message: "MV not found" });
    }
    const isOwner = mv.artists.some((a) => String(a) === String(req.userId));
    if (req.userRole !== "admin" && !isOwner) {
      return res.status(403).json({ success: false, message: "Not authorized to delete this MV" });
    }
    await mv.deleteOne();
    return res.json({ success: true, message: "Deleted successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
