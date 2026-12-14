const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const multer = require("multer");
const fs = require("fs");
const artistController = require("../controllers/artist.controller");
const artistAnalyticsController = require("../controllers/artist-analytics.controller");
const lyricsController = require("../controllers/lyrics.controller");
const Artist = require("../models/artist.model");
const Song = require("../models/song.model");
const SongPlayEvent = require("../models/song-play-event.model");
const User = require("../models/user.model");
const authMiddleware = require("../middleware/auth.middleware");
const cloudinary = require("../config/cloudinary");
const { cloudinaryFolder } = require("../config/cloudinaryFolders");
const { findArtistBySlugOrId, toZingArtistSlug } = require("../utils/artist.util");

const upload = multer({ dest: "uploads/" });

const safeUnlink = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
  }
};

// Đăng ký artist
router.post("/register", artistController.register);
// Đăng nhập artist
router.post("/login", artistController.login);
// Đăng nhập artist bằng Google
router.post("/google", artistController.googleLogin);

router.get("/me", authMiddleware, async (req, res) => {
  try {
    const artist = await Artist.findById(req.userId);

    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    const isGoogle = artist.provider === "google" || Boolean(artist.googleId);
    const artistObj = artist.toJSON();
    artistObj.isGoogle = isGoogle;
    artistObj.hasPassword = Boolean(artist.password) && !isGoogle;

    return res.json({
      success: true,
      artist: artistObj,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get current artist failed",
      error: error.message,
    });
  }
});

router.put("/profile", authMiddleware, upload.single("avatarFile"), async (req, res) => {
  try {
    const artist = await Artist.findById(req.userId);

    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    const { name, email, bio, avatar, avatarUrl } = req.body;
    const normalizedName = typeof name === "string" ? name.trim() : undefined;
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : undefined;
    const normalizedBio = typeof bio === "string" ? bio.trim() : undefined;
    const normalizedAvatar = typeof avatar === "string" ? avatar.trim() : undefined;
    const normalizedAvatarUrl =
      typeof avatarUrl === "string" ? avatarUrl.trim() : undefined;

    if (typeof normalizedName !== "undefined") {
      if (!normalizedName) {
        return res.status(400).json({
          success: false,
          message: "Name is required",
        });
      }
      artist.name = normalizedName;
    }

    if (typeof normalizedEmail !== "undefined") {
      if (!normalizedEmail) {
        return res.status(400).json({
          success: false,
          message: "Email is required",
        });
      }

      const existingArtist = await Artist.findOne({
        email: normalizedEmail,
        _id: { $ne: artist._id },
      }).select("_id");

      if (existingArtist) {
        return res.status(409).json({
          success: false,
          message: "Email already exists",
        });
      }

      artist.email = normalizedEmail;
    }

    if (typeof normalizedBio !== "undefined") {
      artist.bio = normalizedBio;
    }

    if (req.file) {
      const uploadResult = await cloudinary.uploader.upload(req.file.path, {
        folder: cloudinaryFolder("artists"),
        transformation: [{ width: 500, height: 500, crop: "fill" }],
      });
      artist.avatar = uploadResult.secure_url;
    } else if (typeof normalizedAvatarUrl !== "undefined") {
      if (normalizedAvatarUrl.startsWith("http") && !normalizedAvatarUrl.includes("cloudinary.com")) {
        try {
          const uploadResult = await cloudinary.uploader.upload(normalizedAvatarUrl, {
            folder: cloudinaryFolder("artists"),
            transformation: [{ width: 500, height: 500, crop: "fill" }],
          });
          artist.avatar = uploadResult.secure_url;
        } catch (cloudErr) {
          console.error("Cloudinary URL upload error:", cloudErr);
          artist.avatar = normalizedAvatarUrl;
        }
      } else {
        artist.avatar = normalizedAvatarUrl;
      }
    } else if (typeof normalizedAvatar !== "undefined") {
      artist.avatar = normalizedAvatar;
    }

    await artist.save();

    return res.json({
      success: true,
      message: "Profile updated successfully",
      artist: artist.toJSON(),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Update artist profile failed",
      error: error.message,
    });
  } finally {
    safeUnlink(req.file?.path);
  }
});

router.get("/profile", async (req, res) => {
  try {
    const { id, name } = req.query;
    const targetKey = id || name;

    if (!targetKey) {
      return res.status(400).json({
        success: false,
        message: "Missing artist id or name",
      });
    }

    const artist = await findArtistBySlugOrId(targetKey);
    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    const publicSongFilter = { artists: artist._id, isPublic: true };

    const [songs, totalSongs, followerCount, totalLikesAgg] = await Promise.all([
      Song.find(publicSongFilter)
        .populate("artists", "name avatar")
        .sort({ createdAt: -1 })
        .limit(20),
      Song.countDocuments(publicSongFilter),
      User.countDocuments({ followedArtists: artist._id }),
      Song.aggregate([
        { $match: publicSongFilter },
        { $group: { _id: null, totalLikes: { $sum: { $ifNull: ["$likeCount", 0] } } } },
      ]),
    ]);

    const totalLikes = (totalLikesAgg[0]?.totalLikes || 0);
    const monthlyListeners = artist.monthlyListeners || 0;

    // Cache updated stats back to the Artist document
    await Artist.updateOne(
      { _id: artist._id },
      { $set: { followersCount: followerCount } }
    );

    return res.json({
      success: true,
      artist: {
        _id: artist._id,
        name: artist.name,
        slug: artist.slug || (artist.name ? toZingArtistSlug(artist.name) : ""),
        avatar: artist.avatar || "",
        coverUrl: artist.avatar || "",
        bio: artist.bio || "",
        isVerified: artist.isVerified || false,
        totalSongs,
        totalLikes,
        monthlyListeners,
        followers: followerCount,
        latestReleaseLabel:
          songs.length > 0 && songs[0].createdAt
            ? new Date(songs[0].createdAt).toLocaleDateString("vi-VN")
            : "Chua cap nhat",
        songs,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get artist profile failed",
      error: error.message,
    });
  }
});

// Gợi ý nghệ sĩ tương tự (Similar people):
// Ưu tiên 1: Các nghệ sĩ có tham gia chung bài hát với nghệ sĩ hiện tại
// Ưu tiên 2: Các nghệ sĩ có followers / lượt nghe cao
router.get("/suggestions", async (req, res) => {
  try {
    const { artistId, artistName, limit = 4 } = req.query;

    let targetArtist = null;
    const key = artistId || artistName;
    if (key) {
      targetArtist = await findArtistBySlugOrId(key);
    }

    let currentUserId = null;
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
      try {
        const jwt = require("jsonwebtoken");
        const decoded = jwt.verify(
          req.headers.authorization.split(" ")[1],
          process.env.JWT_SECRET
        );
        currentUserId = decoded.id;
      } catch (_) {}
    }

    let followedSet = new Set();
    if (currentUserId) {
      const user = await User.findById(currentUserId).select("followedArtists");
      if (user && Array.isArray(user.followedArtists)) {
        followedSet = new Set(user.followedArtists.map((id) => id.toString()));
      }
    }

    const suggestions = [];
    const seenArtistIds = new Set();
    const seenArtistNames = new Set();

    if (targetArtist) {
      seenArtistIds.add(targetArtist._id.toString());
      if (targetArtist.name) {
        seenArtistNames.add(targetArtist.name.trim().toLowerCase());
      }
    }

    // 1. ƯU TIÊN 1: Nghệ sĩ hợp tác chung bài hát
    if (targetArtist) {
      const collabSongs = await Song.find({
        artists: targetArtist._id,
        isPublic: true,
      })
        .populate("artists", "_id name avatar isVerified followersCount monthlyListeners")
        .limit(30)
        .lean();

      const collabCounts = {};
      const collabMap = {};

      for (const song of collabSongs) {
        if (!Array.isArray(song.artists)) continue;
        for (const a of song.artists) {
          if (!a || !a._id) continue;
          const aid = a._id.toString();
          const aname = (a.name || "").trim().toLowerCase();
          if (aid === targetArtist._id.toString() || aname === targetArtist.name.trim().toLowerCase()) {
            continue;
          }

          collabCounts[aid] = (collabCounts[aid] || 0) + 1;
          collabMap[aid] = a;
        }
      }

      const sortedCollabIds = Object.keys(collabCounts).sort(
        (a, b) => collabCounts[b] - collabCounts[a]
      );

      for (const aid of sortedCollabIds) {
        if (suggestions.length >= Number(limit)) break;
        const a = collabMap[aid];
        seenArtistIds.add(aid);
        if (a.name) seenArtistNames.add(a.name.trim().toLowerCase());

        suggestions.push({
          _id: a._id,
          name: a.name,
          avatar: a.avatar || "",
          isVerified: a.isVerified || false,
          followersCount: a.followersCount || 0,
          monthlyListeners: a.monthlyListeners || 0,
          type: "collab",
          role: `Hợp tác · ${collabCounts[aid]} bài hát`,
          isFollowing: followedSet.has(aid),
        });
      }
    }

    // 2. ƯU TIÊN 2: Nghệ sĩ có nhiều followers / lượt nghe nhất (fallback)
    if (suggestions.length < Number(limit)) {
      const remainingLimit = Number(limit) - suggestions.length;
      const topArtists = await Artist.find({
        _id: { $nin: Array.from(seenArtistIds) },
      })
        .sort({ followersCount: -1, monthlyListeners: -1 })
        .limit(remainingLimit * 2)
        .select("_id name avatar isVerified followersCount monthlyListeners")
        .lean();

      for (const a of topArtists) {
        if (suggestions.length >= Number(limit)) break;
        const aid = a._id.toString();
        const aname = (a.name || "").trim().toLowerCase();
        if (seenArtistIds.has(aid) || seenArtistNames.has(aname)) continue;

        seenArtistIds.add(aid);
        seenArtistNames.add(aname);

        suggestions.push({
          _id: a._id,
          name: a.name,
          avatar: a.avatar || "",
          isVerified: a.isVerified || false,
          followersCount: a.followersCount || 0,
          monthlyListeners: a.monthlyListeners || 0,
          type: "popular",
          role: a.followersCount > 0
            ? `${a.followersCount} người theo dõi`
            : "Nghệ sĩ đề xuất",
          isFollowing: followedSet.has(aid),
        });
      }
    }

    return res.json({
      success: true,
      suggestions,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get artist suggestions failed",
      error: error.message,
    });
  }
});

// Lấy danh sách các nghệ sĩ mà người dùng hiện tại đang theo dõi
router.get("/me/following", authMiddleware, async (req, res) => {
  try {
    const { search = "", page = 1, limit = 50 } = req.query;
    const user = await User.findById(req.userId)
      .populate({
        path: "followedArtists",
        select: "name avatar bio isVerified isPro followersCount slug",
      })
      .select("followedArtists")
      .lean();

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    let artists = (user.followedArtists || []).filter(Boolean);

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      artists = artists.filter(
        (a) =>
          a.name?.toLowerCase().includes(q) ||
          a.slug?.toLowerCase().includes(q) ||
          a.bio?.toLowerCase().includes(q)
      );
    }

    const total = artists.length;
    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));
    const startIndex = (pageNum - 1) * limitNum;
    const paginatedArtists = artists.slice(startIndex, startIndex + limitNum);

    // Bổ sung số lượng bài hát phát hành cho mỗi nghệ sĩ
    const artistIds = paginatedArtists.map((a) => a._id);
    let songCountMap = {};
    if (artistIds.length > 0) {
      const songCounts = await Song.aggregate([
        { $match: { artists: { $in: artistIds }, isPublic: true } },
        { $unwind: "$artists" },
        { $match: { artists: { $in: artistIds } } },
        { $group: { _id: "$artists", count: { $sum: 1 } } },
      ]);
      songCounts.forEach((sc) => {
        songCountMap[sc._id.toString()] = sc.count;
      });
    }

    const data = paginatedArtists.map((a) => ({
      ...a,
      songsCount: songCountMap[a._id.toString()] || 0,
      isFollowing: true,
    }));

    return res.json({
      success: true,
      total,
      page: pageNum,
      limit: limitNum,
      data,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get following artists failed",
      error: error.message,
    });
  }
});

// Lấy danh sách thính giả đang theo dõi nghệ sĩ đang đăng nhập
router.get("/me/followers", authMiddleware, async (req, res) => {
  try {
    const { search = "", page = 1, limit = 50 } = req.query;
    const filter = { followedArtists: req.userId };

    if (search && search.trim()) {
      filter.name = { $regex: search.trim(), $options: "i" };
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));

    const [followers, total] = await Promise.all([
      User.find(filter)
        .select("name email avatar createdAt")
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      User.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      total,
      page: pageNum,
      limit: limitNum,
      data: followers,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get artist followers failed",
      error: error.message,
    });
  }
});

// Lấy danh sách thính giả đang theo dõi một nghệ sĩ bất kỳ theo ID hoặc slug
router.get("/:id/followers", async (req, res) => {
  try {
    const { id } = req.params;
    const { search = "", page = 1, limit = 50 } = req.query;

    const artist = await findArtistBySlugOrId(id);
    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    const filter = { followedArtists: artist._id };
    if (search && search.trim()) {
      filter.name = { $regex: search.trim(), $options: "i" };
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10)));

    const [followers, total] = await Promise.all([
      User.find(filter)
        .select("name email avatar createdAt")
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      User.countDocuments(filter),
    ]);

    return res.json({
      success: true,
      artist: {
        _id: artist._id,
        name: artist.name,
        avatar: artist.avatar,
        followersCount: total,
      },
      total,
      page: pageNum,
      limit: limitNum,
      data: followers,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get artist followers failed",
      error: error.message,
    });
  }
});

router.get("/:id/follow-status", authMiddleware, async (req, res) => {
  try {
    const [artist, user] = await Promise.all([
      Artist.findById(req.params.id).select("_id"),
      User.findById(req.userId).select("followedArtists"),
    ]);

    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isFollowing = (user.followedArtists || []).some(
      (artistId) => artistId.toString() === req.params.id,
    );

    return res.json({
      success: true,
      isFollowing,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Get follow status failed",
      error: error.message,
    });
  }
});

router.post("/:id/follow", authMiddleware, async (req, res) => {
  try {
    const [artist, user] = await Promise.all([
      Artist.findById(req.params.id).select("_id name"),
      User.findById(req.userId),
    ]);

    if (!artist) {
      return res.status(404).json({
        success: false,
        message: "Artist not found",
      });
    }

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!user.followedArtists) {
      user.followedArtists = [];
    }

    const artistId = artist._id.toString();
    const alreadyFollowing = user.followedArtists.some(
      (followedArtistId) => followedArtistId.toString() === artistId,
    );

    if (alreadyFollowing) {
      user.followedArtists = user.followedArtists.filter(
        (followedArtistId) => followedArtistId.toString() !== artistId,
      );
    } else {
      user.followedArtists.push(artist._id);
    }

    await user.save();

    const followers = await User.countDocuments({ followedArtists: artist._id });

    // Cache followers count back to the Artist document
    await Artist.updateOne(
      { _id: artist._id },
      { $set: { followersCount: followers } }
    );

    // Trigger notification to artist when followed
    if (!alreadyFollowing) {
      const notificationTriggerService = require("../services/notificationTrigger.service");
      notificationTriggerService.triggerArtistFollowNotification({
        artistId: artist._id,
        followerId: user._id,
        followerName: user.name,
      }).catch((err) => console.error("Follow notification trigger error:", err.message));
    }

    return res.json({
      success: true,
      isFollowing: !alreadyFollowing,
      followers,
      message: alreadyFollowing
        ? `Đã bỏ theo dõi ${artist.name}`
        : `Đã theo dõi ${artist.name}`,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Toggle follow artist failed",
      error: error.message,
    });
  }
});

// Bulk check follow statuses for a list of artist IDs
router.post("/follow-statuses", authMiddleware, async (req, res) => {
  try {
    const { artistIds } = req.body;
    if (!Array.isArray(artistIds)) {
      return res.status(400).json({
        success: false,
        message: "artistIds must be an array",
      });
    }

    const user = await User.findById(req.userId).select("followedArtists");
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const followedSet = new Set(
      (user.followedArtists || []).map((id) => id.toString())
    );

    const followStatusMap = {};
    for (const id of artistIds) {
      if (id) {
        followStatusMap[id] = followedSet.has(id.toString());
      }
    }

    return res.json({
      success: true,
      followStatusMap,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Batch checking follow statuses failed",
      error: error.message,
    });
  }
});

// =================================================
// 📊 ARTIST DASHBOARD & ANALYTICS MODULE (AUTH REQUIRED)
// =================================================
router.get("/analytics/summary", authMiddleware, artistAnalyticsController.getSummary);
router.get("/analytics/timeseries", authMiddleware, artistAnalyticsController.getTimeseries);
router.get("/analytics/top-songs", authMiddleware, artistAnalyticsController.getTopSongs);
router.get("/analytics/discovery-sources", authMiddleware, artistAnalyticsController.getDiscoverySources);

// =================================================
// 📝 LYRICS & LRC MANAGEMENT MODULE (AUTH REQUIRED)
// =================================================
router.get("/songs/:id/lyrics", authMiddleware, lyricsController.getSongLyrics);
router.put("/songs/:id/lyrics/draft", authMiddleware, lyricsController.saveDraftLyrics);
router.post("/songs/:id/lyrics/publish", authMiddleware, lyricsController.publishLyrics);
router.post("/songs/:id/lyrics/unpublish", authMiddleware, lyricsController.unpublishLyrics);
router.post("/songs/:id/lyrics/auto-fetch", authMiddleware, lyricsController.autoFetchLyrics);
router.post("/songs/:id/lyrics/alignment", authMiddleware, lyricsController.triggerAlignment);
router.post("/songs/:id/lyrics/alignment/cancel", authMiddleware, lyricsController.cancelAlignment);
router.get("/songs/:id/lyrics/alignment/status", authMiddleware, lyricsController.getAlignmentStatus);
router.post("/songs/:id/lyrics/transcribe", authMiddleware, lyricsController.triggerTranscription);
router.get("/songs/:id/lyrics/transcription/status", authMiddleware, lyricsController.getTranscriptionStatus);

module.exports = router;
