const mongoose = require("mongoose");
const Album = require("../models/album.model");
const { escapeRegex } = require("../utils/string.util");

exports.getAlbums = async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const filter = { isPublic: true };

    if (req.query.artistId && mongoose.Types.ObjectId.isValid(req.query.artistId)) {
      filter.artists = req.query.artistId;
    }
    if (req.query.q) {
      filter.title = { $regex: escapeRegex(String(req.query.q).trim()), $options: "i" };
    }

    const [albums, total] = await Promise.all([
      Album.find(filter)
        .populate("artists", "name slug avatar")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Album.countDocuments(filter),
    ]);

    return res.json({ success: true, data: albums, total, page, limit });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getAlbumById = async (req, res) => {
  try {
    const { idOrSlug } = req.params;
    const query = mongoose.Types.ObjectId.isValid(idOrSlug)
      ? { _id: idOrSlug, isPublic: true }
      : { slug: idOrSlug, isPublic: true };

    const album = await Album.findOne(query)
      .populate("artists", "name slug avatar")
      .populate({
        path: "songs",
        match: { isPublic: true },
        populate: { path: "artists", select: "name slug avatar" },
      })
      .lean();

    if (!album) {
      return res.status(404).json({ success: false, message: "Album not found" });
    }

    return res.json({ success: true, data: album });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};
