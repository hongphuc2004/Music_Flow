const mongoose = require("mongoose");
const Mv = require("../models/mv.model");
const { escapeRegex, normalizeText } = require("../utils/string.util");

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

    const mv = await Mv.create({
      title: String(title).trim(),
      slug: `${toSlug(title)}-${youtubeId.slice(0, 6).toLowerCase()}`,
      youtubeId,
      thumbnail: thumbnail?.trim() || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
      artists: artistIds,
      songId: mongoose.Types.ObjectId.isValid(songId) ? songId : null,
      isPublic: isPublic !== undefined ? Boolean(isPublic) : true,
    });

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
