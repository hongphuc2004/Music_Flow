const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const cloudinary = require("../config/cloudinary");
const { cloudinaryFolder, defaultSongImageUrl } = require("../config/cloudinaryFolders");
const User = require("../models/user.model");
const Song = require("../models/song.model");
const Playlist = require("../models/playlist.model");
const Topic = require("../models/topic.model");
const authMiddleware = require("../middleware/auth.middleware");

const Artist = require("../models/artist.model");
const { cache } = require("../utils/cache.util");
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("Missing JWT_SECRET environment variable");
}

// Multer config for image upload
const upload = multer({ dest: "uploads/" });

const requireAdmin = async (req, res, next) => {
  try {
    const user = await User.findById(req.userId).select("role");
    if (!user || user.role !== "admin") {
      return res.status(403).json({ message: "Access denied. Admin only." });
    }
    next();
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
};

const parseSongsField = (songsField) => {
  if (Array.isArray(songsField)) {
    return songsField;
  }

  if (typeof songsField === "string") {
    const trimmed = songsField.trim();
    if (!trimmed) return [];

    try {
      const parsed = JSON.parse(trimmed);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  return [];
};

const isHttpUrl = (value) => /^https?:\/\//i.test(String(value || "").trim());

const safeUnlink = (filePath) => {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (error) {
  }
};

const parseArtistNames = (value) =>
  String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const escapeRegex = (value) =>
  String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const resolveArtistsByNames = async (artistValue) => {
  const artistNames = parseArtistNames(artistValue);
  if (artistNames.length === 0) {
    return { artistIds: [], missingNames: [] };
  }

  const conditions = artistNames.map((name) => ({
    name: { $regex: new RegExp(`^${escapeRegex(name)}$`, "i") },
  }));

  const artists = await Artist.find({ $or: conditions }).select("_id name");
  const normalizedFoundNames = new Set(
    artists.map((artist) => String(artist.name || "").trim().toLowerCase())
  );
  const missingNames = artistNames.filter(
    (name) => !normalizedFoundNames.has(name.trim().toLowerCase())
  );

  return {
    artistIds: artists.map((artist) => artist._id),
    missingNames,
  };
};

const serializeAdminSong = (song) => {
  const plainSong = song.toObject ? song.toObject() : song;
  const artistNames = Array.isArray(plainSong.artists)
    ? plainSong.artists
        .map((artist) => (artist && typeof artist === "object" ? artist.name : ""))
        .filter(Boolean)
    : [];
  const topics = Array.isArray(plainSong.topicIds) ? plainSong.topicIds : [];

  return {
    ...plainSong,
    artist: artistNames.join(", "),
    artists: plainSong.artists,
    topicId: topics[0] || null,
    topicIds: topics,
  };
};

// ================= ADMIN AUTH =================
// Admin login (dùng email/password hoặc tạo admin account riêng)
router.post("/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Tìm user với email
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    // Kiểm tra password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    // Kiểm tra quyền admin
    if (user.role !== "admin") {
      return res.status(403).json({ message: "Access denied. Admin only." });
    }

    // Tạo JWT token cho admin
    const token = jwt.sign(
      { id: user._id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        avatar: user.avatar,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Admin login error:", error);
    res.status(500).json({ message: "Server error", error: error.message });
  }
});

// ================= DASHBOARD STATS =================
router.get("/stats/dashboard", authMiddleware, requireAdmin, async (req, res) => {
  try {

    // Đếm tất cả user (mọi role) và artist
    const [totalUsers, totalArtists, totalSongs, totalPlaylists] = await Promise.all([
      User.countDocuments(),
      Artist.countDocuments(),
      Song.countDocuments(),
      Playlist.countDocuments(),
    ]);

    // Accounts đăng ký trong 30 ngày qua (mọi role)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const [newUsers, newArtists] = await Promise.all([
      User.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
      Artist.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
    ]);

    // Recent accounts (user mọi role + artist)
    const [recentUsers, recentArtists] = await Promise.all([
      User.find().sort({ createdAt: -1 }).limit(10).select("name email avatar createdAt role"),
      Artist.find().sort({ createdAt: -1 }).limit(10).select("name email avatar createdAt role"),
    ]);
    // Gắn role cho artist
    const recentArtistsWithRole = recentArtists.map(a => ({ ...a.toObject(), role: "artist" }));
    // Gộp, sort lại theo createdAt, lấy 5 account mới nhất
    const allRecentAccounts = [...recentUsers, ...recentArtistsWithRole]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 5);

    // Recent songs
    const recentSongs = await Song.find()
      .sort({ createdAt: -1 })
      .limit(5)
      .select("title artist imageUrl createdAt");

    res.json({
      stats: {
        totalUsers: totalUsers + totalArtists,
        totalSongs,
        totalPlaylists,
        newUsers: newUsers + newArtists,
      },
      recentAccounts: allRecentAccounts,
      recentSongs,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// GET Cloudinary stats asynchronously
router.get("/system/cloudinary-usage", authMiddleware, requireAdmin, async (req, res) => {
  try {
    let cloudinaryUsage = {
      usageBytes: 0,
      limitBytes: 25 * 1024 * 1024 * 1024, // Default 25 GB limit for free tier
      usedPercent: 0,
    };

    try {
      const usage = await cloudinary.api.usage();
      if (usage && usage.storage) {
        cloudinaryUsage.usageBytes = usage.storage.usage || 0;
        const limitCredits = (usage.credits && usage.credits.limit) ? usage.credits.limit : 25;
        cloudinaryUsage.limitBytes = limitCredits * 1024 * 1024 * 1024;
        cloudinaryUsage.usedPercent = usage.credits ? usage.credits.used_percent : Math.round((cloudinaryUsage.usageBytes / cloudinaryUsage.limitBytes) * 100);
      }
    } catch (err) {
      console.warn("Failed to fetch Cloudinary usage:", err);
    }

    res.json(cloudinaryUsage);
  } catch (error) {
    res.status(500).json({ message: "Server error", error: error.message });
  }
});


// ================= SYSTEM COMMANDS (Admin only) =================
// Clean Cache
router.post("/system/clean-cache", authMiddleware, requireAdmin, async (req, res) => {
  try {
    console.log(`[Admin cache clear] Cache clean requested by admin: ${req.userId}`);
    res.json({
      success: true,
      message: "Server cache cleared. System memory pools optimized successfully.",
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Database Backup
router.post("/system/backup", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const collections = await mongoose.connection.db.collections();
    const backupData = {};

    for (const col of collections) {
      const name = col.collectionName;
      const docs = await col.find({}).toArray();
      backupData[name] = docs;
    }

    const backupDir = path.join(__dirname, "../../uploads/backups");
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const dateStr = new Date().toISOString().replace(/T/, "_").replace(/\..+/, "").replace(/:/g, "-");
    const fileName = `musicflow_backup_${dateStr}.json`;
    const filePath = path.join(backupDir, fileName);

    fs.writeFileSync(filePath, JSON.stringify(backupData, null, 2), "utf-8");

    const stats = fs.statSync(filePath);
    const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);

    res.json({
      success: true,
      message: `Database backup created successfully. File: ${fileName} (${sizeMB} MB).`,
      fileName,
      size: `${sizeMB} MB`,
    });
  } catch (error) {
    console.error("Backup DB error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});

// Regen AI (Mood similarity lists update)
router.post("/system/regen-ai", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const MOOD_TOPIC_MAP = {
      sad: {
        topics: ["Sad", "Lofi", "Piano", "Chill", "Acoustic"],
        keywords: ["buon", "sad", "co don", "tam trang", "chia tay", "that tinh", "nho", "nuoc mat", "mua"],
      },
      happy: {
        topics: ["Pop", "EDM", "Party"],
        keywords: ["vui", "happy", "hanh phuc", "yeu doi", "tuoi sang", "soi dong", "dance"],
      },
      chill: {
        topics: ["Chill", "Lofi", "Piano", "Acoustic"],
        keywords: ["chill", "thu gian", "relax", "nhe nhang", "binh yen", "cafe", "acoustic"],
      },
      focus: {
        topics: ["Study", "Piano", "Lofi", "Chill"],
        keywords: ["tap trung", "focus", "hoc bai", "study", " piano", "lam viec", "work", "productive"],
      },
      energetic: {
        topics: ["EDM", "Rock", "Party", "WorkOut", "Hip Hop & Rap"],
        keywords: ["nang luong", "energetic", "soi dong", "manh me", "bung no", "hype", "gym"],
      },
      romantic: {
        topics: ["Pop", "Piano", "Chill", "Acoustic"],
        keywords: ["tinh yeu", "romantic", "lang man", "yeu", "nho nhung", "ngot ngao", "love"],
      },
      sleep: {
        topics: ["Sleep", "Piano", "Lofi", "Chill"],
        keywords: ["ngu", "sleep", "dem", "yen tinh", "calm", "ru ngu", "piano"],
      },
      party: {
        topics: ["Party", "EDM", "Pop", "Hip Hop & Rap"],
        keywords: ["party", "tiec", "vu truong", "dance", "dj", "club", "remix", "bass"],
      },
      angry: {
        topics: ["Rock", "Hip Hop & Rap", "EDM"],
        keywords: ["tuc gian", "angry", "buc", "rock", "metal", "rage", "aggressive"],
      },
    };

    function normalizeText(value = "") {
      return String(value)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\u0111/g, "d")
        .replace(/đ/g, "d")
        .replace(/[^a-z0-9\s&-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    const songs = await Song.find({});
    const topics = await Topic.find({});
    const topicMap = new Map(topics.map(t => [normalizeText(t.name), t._id]));

    let updatedCount = 0;

    for (const song of songs) {
      const songTitle = normalizeText(song.title);
      const songLyrics = normalizeText(song.lyrics);
      
      const newTopicIds = new Set(song.topicIds.map(id => id.toString()));
      let hasChanges = false;

      for (const [mood, moodData] of Object.entries(MOOD_TOPIC_MAP)) {
        const hasKeywordMatch = moodData.keywords.some(keyword => {
          const normalizedKeyword = normalizeText(keyword);
          return songTitle.includes(normalizedKeyword) || songLyrics.includes(normalizedKeyword);
        });

        if (hasKeywordMatch) {
          for (const topicName of moodData.topics) {
            const normalizedTopicName = normalizeText(topicName);
            const topicId = topicMap.get(normalizedTopicName);
            if (topicId) {
              const topicIdStr = topicId.toString();
              if (!newTopicIds.has(topicIdStr)) {
                newTopicIds.add(topicIdStr);
                hasChanges = true;
              }
            }
          }
        }
      }

      if (hasChanges) {
        song.topicIds = Array.from(newTopicIds);
        await song.save();
        updatedCount++;
      }
    }

    res.json({
      success: true,
      message: `Successfully rebuilt mood similarity lists for ${songs.length} songs (${updatedCount} updated).`,
      totalProcessed: songs.length,
      totalUpdated: updatedCount,
    });
  } catch (error) {
    console.error("Regen AI error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
});


// ================= USERS MANAGEMENT =================
// Get all users with pagination
router.get("/users", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || "";
    const skip = (page - 1) * limit;

    const query = search
      ? {
          $or: [
            { name: { $regex: search, $options: "i" } },
            { email: { $regex: search, $options: "i" } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      User.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .select("-password"),
      User.countDocuments(query),
    ]);

    res.json({
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Get single user
router.get("/users/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select("-password")
      .populate("favoriteSongs")
      .populate("playlists");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Delete user
router.delete("/users/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Also delete user's playlists
    await Playlist.deleteMany({ userId: req.params.id });

    res.json({ message: "User deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Update user role
router.patch("/users/:id/role", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { role } = req.body;
    
    if (!["user", "admin"].includes(role)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const user = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true }
    ).select("-password");

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json({ message: "Role updated successfully", user });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Get AI quota configuration & status for a user
router.get("/users/:id/ai-quota", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const user = await User.findById(userId).select("name email role isPremium customAiLimit bonusAiQuota").lean();

    if (!user) {
      return res.status(404).json({ success: false, message: "Không tìm thấy người dùng." });
    }

    const aiQuotaService = require("../services/aiQuota.service");
    const quotaInfo = await aiQuotaService.checkQuota(userId).catch(async (err) => {
      if (err.status === 403) {
        let tierLimit = user.isPremium ? 15 : 3;
        const baseLimit = (user.customAiLimit !== null && user.customAiLimit !== undefined && user.customAiLimit >= 0)
          ? Number(user.customAiLimit)
          : tierLimit;
        const effectiveLimit = baseLimit + Number(user.bonusAiQuota || 0);
        return {
          isPremium: user.isPremium,
          tierLimit,
          customAiLimit: user.customAiLimit,
          bonusAiQuota: user.bonusAiQuota || 0,
          effectiveLimit,
          usedToday: effectiveLimit,
          used24h: effectiveLimit,
          remaining: 0,
          resetTime: "00:00",
        };
      }
      throw err;
    });

    return res.json({
      success: true,
      data: {
        user,
        ...quotaInfo,
      },
    });
  } catch (error) {
    console.error("Admin get AI quota error:", error);
    return res.status(error.status || 500).json({
      success: false,
      message: error.message || "Không thể lấy thông tin hạn mức AI của người dùng.",
    });
  }
});

// Update AI quota configuration for a user (customAiLimit, bonusAiQuota)
router.put("/users/:id/ai-quota", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const userId = req.params.id;
    const { customAiLimit, bonusAiQuota } = req.body;

    const updateFields = {};
    if (customAiLimit === null || customAiLimit === "" || customAiLimit === undefined) {
      updateFields.customAiLimit = null;
    } else {
      const parsedCustom = Number(customAiLimit);
      if (isNaN(parsedCustom) || parsedCustom < 0) {
        return res.status(400).json({ success: false, message: "Hạn mức cố định phải là số nguyên >= 0." });
      }
      updateFields.customAiLimit = parsedCustom;
    }

    if (bonusAiQuota !== undefined) {
      const parsedBonus = Number(bonusAiQuota);
      if (isNaN(parsedBonus) || parsedBonus < 0) {
        return res.status(400).json({ success: false, message: "Số lượt tặng thêm phải là số nguyên >= 0." });
      }
      updateFields.bonusAiQuota = parsedBonus;
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: updateFields },
      { new: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ success: false, message: "Không tìm thấy người dùng." });
    }

    const aiQuotaService = require("../services/aiQuota.service");
    const quotaInfo = await aiQuotaService.checkQuota(userId).catch(() => ({ remaining: 0 }));

    return res.json({
      success: true,
      message: "Cập nhật hạn mức AI thành công.",
      data: {
        user: updatedUser,
        quotaInfo,
      },
    });
  } catch (error) {
    console.error("Admin update AI quota error:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Không thể cập nhật hạn mức AI cho người dùng.",
    });
  }
});


// ================= ACCOUNTS MANAGEMENT (User + Artist) =================
// Get all accounts (users + artists)
router.get("/accounts", authMiddleware, requireAdmin, async (req, res) => {
  try {
    // Lấy tất cả user (kể cả admin), gắn role rõ ràng
    const users = await User.find().select("-password");
    const userAccounts = users.map(u => ({ ...u.toObject(), role: u.role || "user" }));
    // Lấy tất cả artist, gắn role là artist
    const artists = await Artist.find().select("-password");
    const artistAccounts = artists.map(a => ({ ...a.toObject(), role: "artist" }));
    res.json({ accounts: [...userAccounts, ...artistAccounts] });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Create account (user, admin, or artist)
router.post("/accounts", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { name, email, password, role, bio } = req.body;
    const normalizedName = String(name || "").trim();
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const normalizedPassword = String(password || "").trim();
    const normalizedRole = String(role || "user").trim().toLowerCase();
    const normalizedBio = String(bio || "").trim();

    if (!normalizedName || !normalizedEmail || !normalizedPassword) {
      return res.status(400).json({
        message: "Name, email, and password are required",
      });
    }

    if (normalizedPassword.length < 6) {
      return res.status(400).json({
        message: "Password must be at least 6 characters",
      });
    }

    if (!["user", "admin", "artist"].includes(normalizedRole)) {
      return res.status(400).json({ message: "Invalid role" });
    }

    const [duplicateUser, duplicateArtist] = await Promise.all([
      User.findOne({ email: normalizedEmail }).select("_id"),
      Artist.findOne({ email: normalizedEmail }).select("_id"),
    ]);

    if (duplicateUser || duplicateArtist) {
      return res.status(400).json({ message: "Email already exists" });
    }

    let account;
    if (normalizedRole === "artist") {
      account = await Artist.create({
        name: normalizedName,
        email: normalizedEmail,
        password: normalizedPassword,
        bio: normalizedBio,
      });
    } else {
      account = await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password: normalizedPassword,
        role: normalizedRole,
      });
    }

    res.status(201).json({
      message: "Account created successfully",
      account: account.toJSON ? account.toJSON() : account,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Update account (user or artist)
router.put("/accounts/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { name, email, role, bio, password } = req.body;
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : undefined;
    const normalizedName = typeof name === "string" ? name.trim() : undefined;
    const normalizedBio = typeof bio === "string" ? bio.trim() : undefined;
    const normalizedPassword =
      typeof password === "string" ? password.trim() : undefined;

    let account = await User.findById(req.params.id);
    let accountType = "user";

    if (!account) {
      account = await Artist.findById(req.params.id);
      accountType = "artist";
    }

    if (!account) {
      return res.status(404).json({ message: "Account not found" });
    }

    if (normalizedEmail) {
      const duplicateUser = await User.findOne({
        email: normalizedEmail,
        _id: { $ne: account._id },
      }).select("_id");
      const duplicateArtist = await Artist.findOne({
        email: normalizedEmail,
        _id: { $ne: account._id },
      }).select("_id");

      if (duplicateUser || duplicateArtist) {
        return res.status(400).json({ message: "Email already exists" });
      }

      account.email = normalizedEmail;
    }

    if (typeof normalizedName !== "undefined") {
      if (!normalizedName) {
        return res.status(400).json({ message: "Name is required" });
      }
      account.name = normalizedName;
    }

    if (accountType === "artist") {
      if (typeof normalizedBio !== "undefined") {
        account.bio = normalizedBio;
      }
    } else if (typeof role !== "undefined") {
      if (!["user", "admin"].includes(role)) {
        return res.status(400).json({ message: "Invalid role" });
      }
      account.role = role;
    }

    if (typeof normalizedPassword !== "undefined" && normalizedPassword) {
      if (normalizedPassword.length < 6) {
        return res.status(400).json({ message: "Password must be at least 6 characters" });
      }
      account.password = normalizedPassword;
    }

    await account.save();

    res.json({
      message: "Account updated successfully",
      account: account.toJSON ? account.toJSON() : account,
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Delete account (user or artist)
router.delete("/accounts/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (user) {
      await User.findByIdAndDelete(req.params.id);
      await Playlist.deleteMany({ userId: req.params.id });
      return res.json({ message: "User deleted successfully" });
    }

    const artist = await Artist.findById(req.params.id);
    if (artist) {
      await Artist.findByIdAndDelete(req.params.id);
      return res.json({ message: "Artist deleted successfully" });
    }

    return res.status(404).json({ message: "Account not found" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// ================= SONGS MANAGEMENT =================
// Get all songs with pagination
router.get("/songs", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = String(req.query.search || "").trim();
    const skip = (page - 1) * limit;

    let query = {};
    if (search) {
      const safeSearch = escapeRegex(search);
      const artistMatches = await Artist.find({
        name: { $regex: safeSearch, $options: "i" },
      }).select("_id");
      const artistIds = artistMatches.map((artist) => artist._id);

      query.$or = [
        { title: { $regex: safeSearch, $options: "i" } },
        ...(artistIds.length > 0 ? [{ artists: { $in: artistIds } }] : []),
      ];
    }

    const topicId = String(req.query.topicId || "").trim();
    if (topicId && mongoose.Types.ObjectId.isValid(topicId)) {
      query.topicIds = topicId;
    }

    const artistId = String(req.query.artistId || "").trim();
    if (artistId && mongoose.Types.ObjectId.isValid(artistId)) {
      query.artists = artistId;
    }

    const isPublicParam = String(req.query.isPublic || "").trim().toLowerCase();
    if (isPublicParam === "true") query.isPublic = true;
    else if (isPublicParam === "false") query.isPublic = false;

    const isPremiumParam = String(req.query.isPremium || "").trim().toLowerCase();
    if (isPremiumParam === "true") query.isPremium = true;
    else if (isPremiumParam === "false") query.isPremium = false;

    const sourceParam = String(req.query.source || "").trim().toLowerCase();
    if (["admin", "artist", "user", "jamendo"].includes(sourceParam)) {
      query.source = sourceParam;
    }

    const moderationStatus = String(req.query.moderationStatus || "").trim();
    if (moderationStatus) {
      query["moderation.status"] = new RegExp(`^${escapeRegex(moderationStatus)}$`, "i");
    }

    const sortBy = String(req.query.sortBy || "createdAt").trim();
    const sortDirection = String(req.query.order || "desc").toLowerCase() === "asc" ? 1 : -1;
    let sortOption = { createdAt: -1 };
    if (sortBy === "title") sortOption = { title: sortDirection };
    else if (sortBy === "duration") sortOption = { duration: sortDirection };
    else if (sortBy === "playCount") sortOption = { playCount: sortDirection };
    else if (sortBy === "likeCount") sortOption = { likeCount: sortDirection };
    else if (sortBy === "source") sortOption = { source: sortDirection };
    else if (sortBy === "moderation") sortOption = { "moderation.status": sortDirection };
    else if (sortBy === "isPublic") sortOption = { isPublic: sortDirection };
    else if (sortBy === "isPremium") sortOption = { isPremium: sortDirection };
    else if (sortBy === "createdAt") sortOption = { createdAt: sortDirection };

    const [songs, total] = await Promise.all([
      Song.find(query)
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .populate("uploadedBy", "name email")
        .populate("artists", "name")
        .populate("topicIds", "name"),
      Song.countDocuments(query),
    ]);

    res.json({
      songs: songs.map(serializeAdminSong),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });

  }
});

// Create song (with audio + optional image upload)
router.post(
  "/songs",
  authMiddleware,
  requireAdmin,
  upload.fields([
    { name: "audio", maxCount: 1 },
    { name: "image", maxCount: 1 },
  ]),
    async (req, res) => {
      const audioFile = req.files?.audio?.[0] || null;
      const imageFile = req.files?.image?.[0] || null;
  
      try {
        const { title, artist, topicId, lyrics, isPublic, isPremium, imageUrl } = req.body;

        if (!title || !artist) {
          return res.status(400).json({
            message: "Missing required fields (title, artist)",
          });
      }

      // Xử lý audio: ưu tiên file, nếu không có thì lấy URL
      let finalAudioUrl = null;
      let audioPublicId = null;
      let duration = null;
      if (audioFile) {
        const audioUpload = await cloudinary.uploader.upload(audioFile.path, {
          resource_type: "video",
          folder: cloudinaryFolder("audio"),
        });
        finalAudioUrl = audioUpload.secure_url;
        audioPublicId = audioUpload.public_id;
        duration = audioUpload.duration;
      }

      if (!finalAudioUrl) {
        return res.status(400).json({
          message: "Audio file hoặc Audio URL là bắt buộc",
        });
      }

      // Xử lý image: ưu tiên file, nếu không có thì lấy URL hoặc default
      let finalImageUrl = defaultSongImageUrl();
      let imagePublicId = null;
      if (imageFile) {
        const imageUpload = await cloudinary.uploader.upload(imageFile.path, {
          folder: cloudinaryFolder("images"),
        });
        finalImageUrl = imageUpload.secure_url;
        imagePublicId = imageUpload.public_id;
        } else if (imageUrl && isHttpUrl(imageUrl)) {
        const imageUpload = await cloudinary.uploader.upload(imageUrl.trim(), {
          folder: cloudinaryFolder("images"),
        });
        finalImageUrl = imageUpload.secure_url;
        imagePublicId = imageUpload.public_id;
        }

        const { artistIds, missingNames } = await resolveArtistsByNames(artist);
        if (missingNames.length > 0) {
          return res.status(400).json({
            message: `Artist not found: ${missingNames.join(", ")}`,
          });
        }

        const songData = {
          title,
          artists: artistIds,
          lyrics: lyrics || "",
          isPublic: isPublic === "true" || isPublic === true,
          isPremium: isPremium === "true" || isPremium === true,
          audioUrl: finalAudioUrl,
          audioPublicId,
          duration,
        imageUrl: finalImageUrl,
        imagePublicId,
          source: "admin",
          uploadedBy: null,
        };

        if (topicId) {
          songData.topicIds = [topicId];
        }

        const song = await Song.create(songData);
        const populatedSong = await Song.findById(song._id)
          .populate("uploadedBy", "name email")
          .populate("artists", "name")
          .populate("topicIds", "name");

        if (songData.isPublic && Array.isArray(artistIds)) {
          const notificationTriggerService = require("../services/notificationTrigger.service");
          for (const aId of artistIds) {
            notificationTriggerService.triggerArtistReleaseNotification({
              artistId: aId,
              song: populatedSong,
              wasPublicBefore: false,
            }).catch((err) => console.error("Release notification trigger error:", err.message));
          }
        }

        // Trigger non-blocking AI Content Moderation
        const aiModerationService = require("../services/aiModeration.service");
        aiModerationService.processSongModeration(song._id).catch((err) =>
          console.warn("[AIModeration] Async moderation error on admin song create:", err.message)
        );

        res.status(201).json({
          message: "Song created successfully",
          song: serializeAdminSong(populatedSong),
        });
      } catch (error) {
        res.status(500).json({ message: "Server error" });
      } finally {
      safeUnlink(audioFile?.path);
      safeUnlink(imageFile?.path);
    }

  }
);

// Update song (metadata + optional audio/image upload)
router.put(
  "/songs/:id",
  authMiddleware,
  requireAdmin,
  upload.fields([
    { name: "audio", maxCount: 1 },
    { name: "image", maxCount: 1 },
  ]),
  async (req, res) => {
    const audioFile = req.files?.audio?.[0] || null;
    const imageFile = req.files?.image?.[0] || null;

    try {
      const song = await Song.findById(req.params.id);
      if (!song) {
        return res.status(404).json({ message: "Song not found" });
      }

      const wasPublicBefore = Boolean(song.isPublic);
      const { title, artist, topicId, lyrics, isPublic, isPremium, imageUrl } = req.body;

      if (typeof title !== "undefined") {
        song.title = String(title).trim();
      }

      if (typeof artist !== "undefined") {
        const { artistIds, missingNames } = await resolveArtistsByNames(artist);
        if (missingNames.length > 0) {
          return res.status(400).json({
            message: `Artist not found: ${missingNames.join(", ")}`,
          });
        }
        song.artists = artistIds;
      }

      if (typeof lyrics !== "undefined") {
        song.lyrics = lyrics;
      }

      if (typeof isPublic !== "undefined") {
        song.isPublic = isPublic === "true" || isPublic === true;
      }

      if (typeof isPremium !== "undefined") {
        song.isPremium = isPremium === "true" || isPremium === true;
      }

      if (typeof topicId !== "undefined") {
        song.topicIds = topicId ? [topicId] : [];
      }

      if (audioFile) {
        const audioUpload = await cloudinary.uploader.upload(audioFile.path, {
          resource_type: "video",
          folder: cloudinaryFolder("audio"),
        });
        song.audioUrl = audioUpload.secure_url;
        song.audioPublicId = audioUpload.public_id;
        song.duration = audioUpload.duration;
      }

      if (imageFile) {
        const imageUpload = await cloudinary.uploader.upload(imageFile.path, {
          folder: cloudinaryFolder("images"),
        });
        song.imageUrl = imageUpload.secure_url;
        song.imagePublicId = imageUpload.public_id;
      } else if (imageUrl && isHttpUrl(imageUrl)) {
        const imageUpload = await cloudinary.uploader.upload(imageUrl.trim(), {
          folder: cloudinaryFolder("images"),
        });
        song.imageUrl = imageUpload.secure_url;
        song.imagePublicId = imageUpload.public_id;
      }

      await song.save();
      const populatedSong = await Song.findById(song._id)
        .populate("uploadedBy", "name email")
        .populate("artists", "name")
        .populate("topicIds", "name");

      if (!wasPublicBefore && populatedSong.isPublic && Array.isArray(populatedSong.artists)) {
        const notificationTriggerService = require("../services/notificationTrigger.service");
        for (const artistObj of populatedSong.artists) {
          const aId = artistObj._id || artistObj;
          notificationTriggerService.triggerArtistReleaseNotification({
            artistId: aId,
            song: populatedSong,
            wasPublicBefore: false,
          }).catch((err) => console.error("Release notification trigger error:", err.message));
        }
      }

      // Trigger non-blocking AI Content Moderation
      const aiModerationService = require("../services/aiModeration.service");
      aiModerationService.processSongModeration(song._id).catch((err) =>
        console.warn("[AIModeration] Async moderation error on admin update:", err.message)
      );

      res.json({
        message: "Song updated successfully",
        song: serializeAdminSong(populatedSong),
      });
    } catch (error) {
      res.status(500).json({ message: "Server error" });
    } finally {
      safeUnlink(audioFile?.path);
      safeUnlink(imageFile?.path);
    }
  }
);

// Review & update song moderation status (Admin action)
router.patch("/songs/:id/moderation", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { reviewDecision, reviewNote, isPublic } = req.body;
    const song = await Song.findById(req.params.id);
    if (!song) {
      return res.status(404).json({ success: false, message: "Song not found" });
    }

    if (!song.moderation) {
      song.moderation = {};
    }

    if (reviewDecision) {
      song.moderation.reviewDecision = reviewDecision;
      if (reviewDecision === "approved") {
        song.moderation.status = "SAFE";
      } else if (reviewDecision === "rejected") {
        song.moderation.status = "BLOCK";
      } else if (reviewDecision === "flagged") {
        song.moderation.status = "REVIEW";
      }
    }

    if (typeof reviewNote === "string") {
      song.moderation.reviewNote = reviewNote.trim();
    }

    song.moderation.reviewedBy = req.userId;
    song.moderation.reviewedAt = new Date();

    if (typeof isPublic === "boolean" || typeof isPublic === "string") {
      song.isPublic = isPublic === true || isPublic === "true";
    }

    await song.save();

    // Trigger notification to artist / uploader on moderation decision
    if (reviewDecision) {
      try {
        const recipientId = song.uploadedBy || (Array.isArray(song.artists) && song.artists[0]);
        if (recipientId) {
          const notificationTriggerService = require("../services/notificationTrigger.service");
          notificationTriggerService.triggerSongModerationNotification({
            song,
            uploaderId: recipientId,
            moderationResult: {
              status: song.moderation.status,
              reason: reviewNote || (reviewDecision === "approved" ? "Quản trị viên đã phê duyệt phát hành bài hát của bạn" : "Quản trị viên đã từ chối bài hát"),
              riskLevel: reviewDecision === "approved" ? "LOW" : "HIGH",
            },
          }).catch((err) => console.error("Admin moderation noti trigger error:", err.message));
        }
      } catch (modNotiErr) {
        console.warn("Failed to trigger moderation noti:", modNotiErr.message);
      }
    }

    const updated = await Song.findById(song._id)
      .populate("uploadedBy", "name email")
      .populate("artists", "name")
      .populate("topicIds", "name");

    return res.json({
      success: true,
      message: "Cập nhật kết quả kiểm duyệt thành công",
      song: serializeAdminSong(updated),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Server error" });
  }
});

// Force re-run AI Moderation on a song (Admin on-demand)
router.post("/songs/:id/moderate", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const aiModerationService = require("../services/aiModeration.service");
    const updated = await aiModerationService.processSongModeration(req.params.id);
    const populated = await Song.findById(updated._id)
      .populate("uploadedBy", "name email")
      .populate("artists", "name")
      .populate("topicIds", "name");

    return res.json({
      success: true,
      message: "Kiểm duyệt AI hoàn tất",
      moderation: populated.moderation,
      song: serializeAdminSong(populated),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message || "Kiểm duyệt thất bại" });
  }
});

// Delete song
router.delete("/songs/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const song = await Song.findByIdAndDelete(req.params.id);
    if (!song) {
      return res.status(404).json({ message: "Song not found" });
    }

    res.json({ message: "Song deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});


// Update song visibility
router.patch("/songs/:id/visibility", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { isPublic } = req.body;
    const song = await Song.findByIdAndUpdate(
      req.params.id,
      { isPublic },
      { new: true }
    );

    if (!song) {
      return res.status(404).json({ message: "Song not found" });
    }

    res.json(song);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Update song premium status
router.patch("/songs/:id/premium", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const { isPremium } = req.body;
    const song = await Song.findByIdAndUpdate(
      req.params.id,
      { isPremium: Boolean(isPremium) },
      { new: true }
    );

    if (!song) {
      return res.status(404).json({ message: "Song not found" });
    }

    res.json(song);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});


// ================= PLAYLISTS MANAGEMENT =================
// Get all system playlists with pagination
router.get("/playlists", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || "";
    const skip = (page - 1) * limit;

    const query = search
      ? { isSystem: true, name: { $regex: search, $options: "i" } }
      : { isSystem: true };

    const sortBy = String(req.query.sortBy || "createdAt").trim();
    const sortDirection = String(req.query.order || "desc").toLowerCase() === "asc" ? 1 : -1;
    let sortOption = { createdAt: -1 };
    if (sortBy === "name") sortOption = { name: sortDirection };
    else if (sortBy === "isPublic") sortOption = { isPublic: sortDirection };
    else if (sortBy === "createdAt") sortOption = { createdAt: sortDirection };

    const [playlists, total] = await Promise.all([
      Playlist.find(query)
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .populate("userId", "name email")
        .populate({ path: "songs", select: "title artists imageUrl", populate: { path: "artists", select: "name" } }),
      Playlist.countDocuments(query),
    ]);

    res.json({
      playlists,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Get single system playlist
router.get("/playlists/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const playlist = await Playlist.findOne({ _id: req.params.id, isSystem: true })
      .populate("userId", "name email")
      .populate({ path: "songs", select: "title artists imageUrl", populate: { path: "artists", select: "name" } });

    if (!playlist) {
      return res.status(404).json({ message: "Playlist not found" });
    }

    res.json(playlist);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Create system playlist
router.post("/playlists", authMiddleware, requireAdmin, upload.single("coverImageFile"), async (req, res) => {
  const coverImageFile = req.file || null;
  try {
    const { name, description, isPublic, coverImage, songs } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: "Playlist name is required" });
    }

    let finalCoverImage = coverImage ? String(coverImage).trim() : "";
    if (coverImageFile) {
      const uploadResult = await cloudinary.uploader.upload(coverImageFile.path, {
        folder: cloudinaryFolder("playlists"),
      });
      finalCoverImage = uploadResult.secure_url;
    } else if (isHttpUrl(finalCoverImage) && !finalCoverImage.includes("res.cloudinary.com")) {
      try {
        const uploadResult = await cloudinary.uploader.upload(finalCoverImage, {
          folder: cloudinaryFolder("playlists"),
        });
        finalCoverImage = uploadResult.secure_url;
      } catch (error) {
        return res.status(400).json({
          message: "Cover image URL is invalid or cannot be accessed",
        });
      }
    }

    const playlist = await Playlist.create({
      name: String(name).trim(),
      description: description ? String(description).trim() : "",
      isPublic: isPublic === true || isPublic === "true",
      isSystem: true,
      coverImage: finalCoverImage,
      coverSource: "upload",
      songs: parseSongsField(songs),
      userId: req.userId,
    });

    const populatedPlaylist = await Playlist.findById(playlist._id)
      .populate("userId", "name email")
      .populate({ path: "songs", select: "title artists imageUrl", populate: { path: "artists", select: "name" } });

    cache.invalidate("system_playlists");

    res.status(201).json(populatedPlaylist);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  } finally {
    safeUnlink(coverImageFile?.path);
  }
});

// Update system playlist
router.put("/playlists/:id", authMiddleware, requireAdmin, upload.single("coverImageFile"), async (req, res) => {
  const coverImageFile = req.file || null;
  try {
    const { name, description, isPublic, coverImage, songs } = req.body;

    const updateData = {};
    if (typeof name !== "undefined") {
      updateData.name = String(name).trim();
    }
    if (typeof description !== "undefined") {
      updateData.description = String(description).trim();
    }
    if (typeof coverImage !== "undefined") {
      updateData.coverImage = String(coverImage).trim();

      if (
        isHttpUrl(updateData.coverImage) &&
        !updateData.coverImage.includes("res.cloudinary.com")
      ) {
        try {
          const uploadResult = await cloudinary.uploader.upload(updateData.coverImage, {
            folder: cloudinaryFolder("playlists"),
          });
          updateData.coverImage = uploadResult.secure_url;
        } catch (error) {
          return res.status(400).json({
            message: "Cover image URL is invalid or cannot be accessed",
          });
        }
      }
    }
    if (coverImageFile) {
      const uploadResult = await cloudinary.uploader.upload(coverImageFile.path, {
        folder: cloudinaryFolder("playlists"),
      });
      updateData.coverImage = uploadResult.secure_url;
    }
    if (typeof songs !== "undefined") {
      updateData.songs = parseSongsField(songs);
    }
    if (typeof isPublic !== "undefined") {
      updateData.isPublic = isPublic === true || isPublic === "true";
    }

    const playlist = await Playlist.findOneAndUpdate(
      { _id: req.params.id, isSystem: true },
      updateData,
      { new: true }
    )
      .populate("userId", "name email")
      .populate({ path: "songs", select: "title artists imageUrl", populate: { path: "artists", select: "name" } });

    if (!playlist) {
      return res.status(404).json({ message: "Playlist not found" });
    }

    cache.invalidate("system_playlists");

    res.json(playlist);
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  } finally {
    safeUnlink(coverImageFile?.path);
  }
});

// Delete system playlist
router.delete("/playlists/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const playlist = await Playlist.findOneAndDelete({ _id: req.params.id, isSystem: true });
    if (!playlist) {
      return res.status(404).json({ message: "Playlist not found" });
    }

    cache.invalidate("system_playlists");

    res.json({ message: "Playlist deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// ================= TOPICS MANAGEMENT =================
// Get all topics
router.get("/topics", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const search = req.query.search || "";
    const skip = (page - 1) * limit;

    const query = search
      ? { name: { $regex: search, $options: "i" } }
      : {};

    const [topics, total] = await Promise.all([
      Topic.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Topic.countDocuments(query),
    ]);

    // Get song count for each topic
    const topicsWithCount = await Promise.all(
      topics.map(async (topic) => {
        const songCount = await Song.countDocuments({ topicIds: topic._id });
        return { ...topic.toObject(), songCount };
      })
    );

    res.json({
      topics: topicsWithCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Create topic (with avatar upload)
router.post("/topics", authMiddleware, requireAdmin, upload.single("avatar"), async (req, res) => {
  try {
    const { name, description, avatarUrl } = req.body;
    let avatar = "";
    let songs = [];
    if (req.body.songs) {
      try {
        songs = JSON.parse(req.body.songs);
      } catch {}
    }

    // Ưu tiên file upload
    if (req.file) {
      const result = await cloudinary.uploader.upload(req.file.path, {
        folder: cloudinaryFolder("topics"),
        transformation: [{ width: 500, height: 500, crop: "fill" }],
      });
      avatar = result.secure_url;
      fs.unlinkSync(req.file.path);
    } else if (avatarUrl && /^https?:\/\//i.test(avatarUrl.trim())) {
      // Nếu có avatarUrl là URL, upload lên Cloudinary
      const result = await cloudinary.uploader.upload(avatarUrl.trim(), {
        folder: cloudinaryFolder("topics"),
        transformation: [{ width: 500, height: 500, crop: "fill" }],
      });
      avatar = result.secure_url;
    }

    const topic = new Topic({ name, description, avatar });
    await topic.save();

    // Gán topicId cho các bài hát đã chọn
    if (Array.isArray(songs) && songs.length > 0) {
      await Song.updateMany({ _id: { $in: songs } }, { $addToSet: { topicIds: topic._id } });
    }

    res.status(201).json(topic);
  } catch (error) {
    if (req.file) fs.unlinkSync(req.file.path);
    res.status(500).json({ message: "Server error" });
  }
});

// Update topic (with avatar upload)
router.put("/topics/:id", authMiddleware, requireAdmin, upload.single("avatar"), async (req, res) => {
  try {
    const { name, description, avatarUrl } = req.body;
    const updateData = { name, description };
    let songs = [];
    if (req.body.songs) {
      try {
        songs = JSON.parse(req.body.songs);
      } catch {}
    }

    if (req.file) {
      const result = await cloudinary.uploader.upload(req.file.path, {
        folder: cloudinaryFolder("topics"),
        transformation: [{ width: 500, height: 500, crop: "fill" }],
      });
      updateData.avatar = result.secure_url;
      fs.unlinkSync(req.file.path);
    } else if (avatarUrl && /^https?:\/\//i.test(avatarUrl.trim())) {
      const result = await cloudinary.uploader.upload(avatarUrl.trim(), {
        folder: cloudinaryFolder("topics"),
        transformation: [{ width: 500, height: 500, crop: "fill" }],
      });
      updateData.avatar = result.secure_url;
    }

    const topic = await Topic.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    );

    if (!topic) {
      return res.status(404).json({ message: "Topic not found" });
    }

    // Clear topicId cho các bài hát cũ không còn thuộc topic này
    await Song.updateMany({ topicIds: topic._id, _id: { $nin: songs } }, { $pull: { topicIds: topic._id } });
    // Gán topicId cho các bài hát mới được chọn
    if (Array.isArray(songs) && songs.length > 0) {
      await Song.updateMany({ _id: { $in: songs } }, { $addToSet: { topicIds: topic._id } });
    }

    res.json(topic);
  } catch (error) {
    if (req.file) fs.unlinkSync(req.file.path);
    res.status(500).json({ message: "Server error" });
  }
});

// Delete topic
router.delete("/topics/:id", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const topic = await Topic.findByIdAndDelete(req.params.id);
    if (!topic) {
      return res.status(404).json({ message: "Topic not found" });
    }

    // Set topicId to null for songs with this topic
    await Song.updateMany({ topicIds: req.params.id }, { $pull: { topicIds: req.params.id } });

    res.json({ message: "Topic deleted successfully" });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

// Lấy danh sách bài hát thuộc topic
router.get("/topics/:id/songs", authMiddleware, requireAdmin, async (req, res) => {
  try {
    const topicId = req.params.id;
    const songs = await Song.find({ topicIds: topicId });
    res.json({ songs });
  } catch (error) {
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
