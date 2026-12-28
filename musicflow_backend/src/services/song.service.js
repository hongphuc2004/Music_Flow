/**
 * song.service.js — Business logic for song CRUD, streaming, play tracking,
 * download management, flowchart, and rankings.
 *
 * The controller delegates entirely to this service and only formats HTTP
 * responses. Database access goes through repositories; Cloudinary access
 * goes through cloudinary.util.
 */

const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const Song = require("../models/song.model");
const Artist = require("../models/artist.model");
const User = require("../models/user.model");
const Mv = require("../models/mv.model");
const MvPlayEvent = require("../models/mv-play-event.model");
const songRepo = require("../repositories/song.repository");
const playEventRepo = require("../repositories/play-event.repository");

const { safeUnlink, uploadAudioToCloudinary, uploadImageFileToCloudinary, uploadImageUrlToCloudinary, deleteFromCloudinary } = require("../utils/cloudinary.util");
const { isObjectIdLike, isHttpUrl, parseArrayField, toSafeSongTitleFromFileName, slugify, escapeRegex } = require("../utils/string.util");

const { ONE_HOUR_MS, getRankingPeriodRange, buildRankMap, buildHourlySlots } = require("../utils/ranking.util");
const { buildDiscoveryFallback } = require("../utils/discovery-ranking.util");
const { cache, CACHE_TTL } = require("../utils/cache.util");
const mm = require("music-metadata");

const TRACK_PLAY_COOLDOWN_MS = 3 * 60 * 1000;

const HQ_MIN_BITRATE_BPS = 256000;

const isHighQualityAudio = (format = "", bitrate = null) => {
  const lowerFormat = String(format || "").toLowerCase();
  const isLossless =
    lowerFormat.includes("wav") ||
    lowerFormat.includes("flac") ||
    lowerFormat.includes("alac") ||
    lowerFormat.includes("aiff");
  const isHQBitrate = typeof bitrate === "number" && bitrate >= HQ_MIN_BITRATE_BPS;
  return Boolean(isLossless || isHQBitrate);
};

/**
 * Thăm dò siêu dữ liệu tập tin âm thanh (format, bitrate, và độ sẵn sàng HQ).
 *
 * @param {string} filePath
 * @param {string|null} mimeType
 * @returns {Promise<{ format: string, bitrate: number|null, hasHighQualitySource: boolean }>}
 */
const probeAudioMetadata = async (filePath, mimeType = null) => {
  let format = "mp3";
  let bitrate = null;
  let hasHighQualitySource = false;

  if (!filePath) {
    return { format, bitrate, hasHighQualitySource };
  }

  try {
    let metadata = await mm.parseFile(filePath, { duration: true });
    if ((!metadata?.format?.bitrate || !metadata?.format?.container) && mimeType) {
      const streamMeta = await mm.parseStream(
        fs.createReadStream(filePath),
        { mimeType },
        { duration: true }
      );
      if (streamMeta?.format) metadata = streamMeta;
    }

    if (metadata && metadata.format) {
      format = metadata.format.container || format;
      bitrate = metadata.format.bitrate || null;
      hasHighQualitySource = isHighQualityAudio(format, bitrate);
    }
  } catch (err) {
    console.error("Error reading audio metadata via music-metadata:", err);
  }

  return { format, bitrate, hasHighQualitySource };
};

/** Fallback to Cloudinary bit_rate/format when local probe could not determine bitrate. */
const mergeCloudinaryAudioMetadata = (probed, cloudUpload) => {
  const format = probed?.format || cloudUpload?.format || "mp3";
  const cloudBitrate = Number(cloudUpload?.bit_rate || cloudUpload?.audio?.bit_rate || 0) || null;
  const bitrate = probed?.bitrate || cloudBitrate;
  return {
    format,
    bitrate,
    hasHighQualitySource: Boolean(probed?.hasHighQualitySource || isHighQualityAudio(format, bitrate)),
  };
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Resolve an optional JWT user id from the Authorization header. */
const resolveOptionalUserId = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ") || !process.env.JWT_SECRET) return null;
  try {
    const decoded = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET);
    return decoded.userId || decoded.id || decoded._id || null;
  } catch {
    return null;
  }
};

/** Build an anonymous listener key from IP + User-Agent for cooldown checks. */
const buildAnonymousListenerKey = (req) => {
  const ipAddress = req.ip || req.socket?.remoteAddress || "unknown";
  const userAgent = String(req.headers["user-agent"] || "unknown");
  return crypto
    .createHash("sha256")
    .update(`${ipAddress}|${userAgent}`)
    .digest("hex");
};

/**
 * Resolve the role of an authenticated request.
 * Falls back to a DB lookup when the JWT role field is missing / unexpected.
 */
const resolveAuthenticatedRole = async (req) => {
  const tokenRole = String(req.userRole || "").trim().toLowerCase();
  if (["admin", "user", "artist"].includes(tokenRole)) return tokenRole;

  const user = await User.findById(req.userId).select("role").lean();
  if (user?.role) return String(user.role).trim().toLowerCase();

  const artist = await Artist.findById(req.userId).select("role").lean();
  if (artist?.role) return String(artist.role).trim().toLowerCase();

  return "user";
};

/**
 * Resolve artist ObjectId array from a mixed input (ids, names, comma-list).
 * Used when creating / updating songs.
 */
const resolveArtistIds = async (rawArtists) => {
  const { escapeRegex } = require("../utils/string.util");
  const tokens = parseArrayField(rawArtists)
    .flatMap((item) => String(item || "").split(","))
    .map((item) => item.trim())
    .filter(Boolean);

  if (tokens.length === 0) return [];

  const idTokens = [...new Set(tokens.filter(isObjectIdLike))];
  const textTokens = [...new Set(tokens.filter((item) => !isObjectIdLike(item)))];

  const [byIds, byText] = await Promise.all([
    idTokens.length
      ? Artist.find({ _id: { $in: idTokens } }).select("_id").lean()
      : Promise.resolve([]),
    textTokens.length
      ? Artist.find({
          $or: textTokens.map((token) => ({
            $or: [
              { name: { $regex: new RegExp(`^${escapeRegex(token)}$`, "i") } },
              { email: { $regex: new RegExp(`^${escapeRegex(token)}$`, "i") } },
            ],
          })),
        })
          .select("_id")
          .lean()
      : Promise.resolve([]),
  ]);

  return [...new Set([...byIds, ...byText].map((a) => String(a._id)))];
};

// ---------------------------------------------------------------------------
// Stream
// ---------------------------------------------------------------------------

/**
 * Resolve the Cloudinary audio URL for a public song.
 *
 * @param {string} songId
 * @returns {Promise<string>}  the audio URL
 */
const resolveSongStreamUrl = async (songId) => {
  const song = await songRepo.findPublicById(songId, "audioUrl isPremium");
  if (!song) {
    const err = new Error("Song not found");
    err.status = 404;
    throw err;
  }
  if (song.isPremium) {
    const err = new Error("Bài hát này chỉ dành cho thành viên Premium. Vui lòng lấy vé phát nhạc.");
    err.status = 403;
    err.code = "PREMIUM_REQUIRED";
    throw err;
  }
  if (!song.audioUrl || !isHttpUrl(song.audioUrl)) {
    const err = new Error("Audio source not found");
    err.status = 404;
    throw err;
  }
  return song.audioUrl;
};

// ---------------------------------------------------------------------------
// Play tracking
// ---------------------------------------------------------------------------

/**
 * Record a qualified play event for a song.
 * Applies a per-listener cooldown to avoid inflating counts.
 *
 * @param {string} songId
 * @param {import('express').Request} req
 * @returns {Promise<{ counted: boolean, reason?: string }>}
 */
const registerPlay = async (songId, req) => {
  const song = await songRepo.findPublicById(songId, "_id artists");
  if (!song) {
    const err = new Error("Song not found");
    err.status = 404;
    throw err;
  }

  const userId = resolveOptionalUserId(req);
  const anonymousKey = userId ? null : buildAnonymousListenerKey(req);
  const cooldownStart = new Date(Date.now() - TRACK_PLAY_COOLDOWN_MS);
  const listenerFilter = userId ? { userId } : { anonymousKey };

  const recentPlay = await playEventRepo.findRecentPlay(song._id, listenerFilter, cooldownStart);
  if (recentPlay) return { counted: false, reason: "cooldown" };

  const artistIds = Array.isArray(song.artists) ? song.artists.filter(Boolean) : [];

  const playEvent = await playEventRepo.createPlayEvent({
    songId: song._id,
    artistId: artistIds[0] || null,
    artistIds,
    userId: userId || null,
    anonymousKey,
    playedAt: new Date(),
  });

  try {
    const updatedSong = await Song.findByIdAndUpdate(
      song._id,
      { $inc: { playCount: 1 } },
      { new: true, select: "title artists playCount" }
    ).lean();

    if (updatedSong) {
      const newPlayCount = updatedSong.playCount || 0;
      const oldPlayCount = newPlayCount - 1;
      const milestones = [100, 500, 1000, 5000, 10000, 50000, 100000, 500000, 1000000];
      const crossedMilestone = milestones.find((m) => oldPlayCount < m && newPlayCount >= m);

      if (crossedMilestone && Array.isArray(updatedSong.artists) && updatedSong.artists.length > 0) {
        const notificationTriggerService = require("./notificationTrigger.service");
        for (const aId of updatedSong.artists) {
          notificationTriggerService.triggerMilestoneNotification({
            artistId: aId,
            songId: updatedSong._id,
            milestoneCount: crossedMilestone,
            songTitle: updatedSong.title,
          }).catch((err) => console.error("Milestone notification trigger error:", err.message));
        }
      }
    }
  } catch (error) {
    await playEventRepo.deletePlayEventById(playEvent._id);
    throw error;
  }

  return { counted: true, playEventId: playEvent._id };
};

/**
 * Update feedback metadata for an existing play event (Stage 2 Lifecycle).
 * Verifies strict listener ownership (userId or anonymousKey).
 */
const updatePlayFeedback = async (songId, eventId, req, body = {}) => {
  const userId = resolveOptionalUserId(req);
  const anonymousKey = userId ? null : buildAnonymousListenerKey(req);
  const listenerFilter = userId ? { userId } : { anonymousKey };

  const playDuration = Math.max(0, Number(body.playDuration) || 0);
  const completionRate = Math.min(1.0, Math.max(0, Number(body.completionRate) || 0));
  const replayCount = Math.max(0, Number(body.replayCount) || 0);

  // Standardized Rules:
  const completed = Boolean(body.completed || completionRate >= 0.85);
  const skipped = Boolean(body.skipped || (playDuration < 30 && completionRate < 0.30 && !completed));

  const updatedEvent = await playEventRepo.updatePlayEventFeedback(eventId, listenerFilter, {
    playDuration,
    completionRate,
    completed,
    skipped,
    replayCount,
  });

  if (!updatedEvent) {
    const err = new Error("Play event not found or unauthorized listener");
    err.status = 403;
    throw err;
  }

  return { success: true, event: updatedEvent };
};


// ---------------------------------------------------------------------------
// Download
// ---------------------------------------------------------------------------

/**
 * Validate that a song is downloadable and log the download event.
 *
 * @param {string} songId
 * @param {string|null} userId
 * @returns {Promise<{ songId: string, title: string, audioUrl: string }>}
 */
const downloadSong = async (songId, userId) => {
  const song = await Song.findById(songId).select("_id title source allowDownload audioUrl audioPublicId audioMetadata fileSize");
  if (!song) {
    const err = new Error("Không tìm thấy bài hát");
    err.status = 404;
    throw err;
  }

  if (song.source === "user" || song.allowDownload === false) {
    const err = new Error("Bài hát này không được phép tải xuống");
    err.status = 403;
    throw err;
  }

  const SongDownloadEvent = require("../models/song-download-event.model");
  let finalAudioUrl = song.audioUrl;

  if (userId) {
    const user = await User.findById(userId).populate("premiumPlan");
    const { hasPremiumAccess, canAccessHQQuality } = require("../utils/premium.util");

    let downloadLimitBytes = 100 * 1024 * 1024; // Mặc định Free: 100MB
    let planLabel = "miễn phí";

    if (user && hasPremiumAccess(user)) {
      const planName = user.premiumPlan?.name || "";
      if (planName === "Gói PLUS") {
        downloadLimitBytes = 700 * 1024 * 1024; // PLUS: 700MB
        planLabel = "Premium PLUS";
      } else {
        downloadLimitBytes = 1024 * 1024 * 1024; // PREMIUM: 1GB (1024MB)
        planLabel = "Premium";
      }
    }

    const downloads = await SongDownloadEvent.find({ userId }).populate("songId", "fileSize");
    const seenSongIds = new Set();
    let totalDownloadedBytes = 0;
    
    for (const event of downloads) {
      if (!event.songId) continue;
      const sId = String(event.songId._id);
      if (seenSongIds.has(sId)) continue;
      seenSongIds.add(sId);
      totalDownloadedBytes += event.songId.fileSize && event.songId.fileSize > 0
        ? event.songId.fileSize
        : 4.5 * 1024 * 1024; // Fallback 4.5MB
    }

    // Chỉ tính thêm dung lượng nếu bài hát này chưa từng được tải về
    if (!seenSongIds.has(String(song._id))) {
      const newDownloadSize = song.fileSize && song.fileSize > 0
        ? song.fileSize
        : 4.5 * 1024 * 1024; // Fallback 4.5MB
      if (totalDownloadedBytes + newDownloadSize > downloadLimitBytes) {
        const limitMbStr = downloadLimitBytes >= 1024 * 1024 * 1024
          ? `${(downloadLimitBytes / (1024 * 1024 * 1024)).toFixed(0)}GB`
          : `${(downloadLimitBytes / (1024 * 1024)).toFixed(0)}MB`;

        const err = new Error("Bạn đã sử dụng hết dung lượng tải nhạc offline. Nâng cấp gói để có thêm dung lượng.");
        err.status = 403;
        err.code = "DOWNLOAD_QUOTA_EXCEEDED";
        err.limitMbStr = limitMbStr;
        throw err;
      }
    }

    // Xác định định dạng URL tải theo quyền hạn của user
    if (song.audioPublicId) {
      const cloudinary = require("../config/cloudinary");
      const isHQEligible = user && canAccessHQQuality(user) && song.audioMetadata?.hasHighQualitySource === true;
      const targetBitrate = isHQEligible ? "320k" : "128k";
      finalAudioUrl = cloudinary.url(song.audioPublicId, {
        resource_type: "video",
        secure: true,
        transformation: [{ bit_rate: targetBitrate }]
      });
    }

    SongDownloadEvent.create({
      userId,
      songId: song._id,
      downloadedAt: new Date(),
    }).catch((err) => {
      console.error("Create song download event failed:", err.message);
    });
  } else if (song.audioPublicId) {
    // Không đăng nhập / ẩn danh: Tối đa 128kbps
    const cloudinary = require("../config/cloudinary");
    finalAudioUrl = cloudinary.url(song.audioPublicId, {
      resource_type: "video",
      secure: true,
      transformation: [{ bit_rate: "128k" }]
    });
  }

  return { songId: song._id, title: song.title, audioUrl: finalAudioUrl };
};

/**
 * Return a user's unique download history (newest first, deduplicated).
 *
 * @param {string} userId
 * @param {number} [limit=50]
 * @returns {Promise<object[]>}
 */
const getDownloadHistory = async (userId, limit = 50) => {
  const clampedLimit = Math.min(parseInt(limit, 10) || 50, 200);
  const events = await playEventRepo.findDownloadHistory(userId, 400);

  const uniqueSongs = [];
  const seenSongIds = new Set();

  for (const event of events) {
    const song = event.songId;
    if (!song?._id) continue;
    const songId = String(song._id);
    if (seenSongIds.has(songId)) continue;
    seenSongIds.add(songId);
    uniqueSongs.push({ ...song, downloadedAt: event.downloadedAt });
    if (uniqueSongs.length >= clampedLimit) break;
  }

  return uniqueSongs;
};

/**
 * Remove all download events for a user + song.
 *
 * @param {string} userId
 * @param {string} songId
 * @returns {Promise<number>}  deletedCount
 */
const removeFromDownloadHistory = async (userId, songId) => {
  if (!isObjectIdLike(songId)) {
    const err = new Error("SongId không hợp lệ");
    err.status = 400;
    throw err;
  }
  const result = await playEventRepo.deleteDownloads(userId, songId);
  return result.deletedCount || 0;
};

/**
 * Bulk-sync a list of song ids into the user's download history.
 * Skips ids that already exist.
 *
 * @param {string} userId
 * @param {string[]} songIds
 * @returns {Promise<{ synced: number, totalReceived: number }>}
 */
const syncDownloadHistory = async (userId, songIds) => {
  const normalizedIds = [
    ...new Set(
      (Array.isArray(songIds) ? songIds : [])
        .map((id) => String(id || "").trim())
        .filter((id) => isObjectIdLike(id))
    ),
  ];

  if (normalizedIds.length === 0) {
    const err = new Error("Danh sách songIds không hợp lệ");
    err.status = 400;
    throw err;
  }

  const existing = await playEventRepo.findExistingDownloads(userId, normalizedIds);
  const existingSet = new Set(existing.map((e) => String(e.songId)));
  const missing = normalizedIds.filter((id) => !existingSet.has(id));

  if (missing.length > 0) {
    const existingSongs = await Song.find({ _id: { $in: missing } }).select("_id").lean();
    const validIds = new Set(existingSongs.map((s) => String(s._id)));
    const docs = missing
      .filter((id) => validIds.has(id))
      .map((songId) => ({ userId, songId, downloadedAt: new Date() }));

    if (docs.length > 0) {
      await playEventRepo.insertManyDownloads(docs);
    }
  }

  return { synced: missing.length, totalReceived: normalizedIds.length };
};

// ---------------------------------------------------------------------------
// Upload / Update / Delete
// ---------------------------------------------------------------------------

/**
 * Upload a new song (audio + optional image) to Cloudinary and save metadata.
 *
 * @param {object} body       — req.body
 * @param {object} files      — req.files ({ audio: [], image: [] })
 * @param {string} userId     — req.userId
 * @param {string} userRole   — resolved role string
 * @returns {Promise<import('mongoose').Document>}
 */
const uploadSong = async (body, files, userId, userRole) => {
  const audioFile = files?.audio?.[0] || null;
  const imageFile = files?.image?.[0] || null;

  if (!audioFile) {
    const err = new Error("Audio file is required");
    err.status = 400;
    throw err;
  }

  // Kiểm tra hạn mức Upload theo gói cước
  if (userRole === "user") {
    const newFileSize = audioFile.size || 0;
    if (newFileSize > 100 * 1024 * 1024) {
      safeUnlink(audioFile.path);
      if (imageFile) safeUnlink(imageFile.path);
      const err = new Error("Tệp âm thanh vượt quá giới hạn 100MB cho tài khoản người dùng.");
      err.status = 400;
      throw err;
    }

    const user = await User.findById(userId).populate("premiumPlan");
    const { hasPremiumAccess } = require("../utils/premium.util");
    
    let uploadLimitBytes = 100 * 1024 * 1024; // Free: 100MB
    let planLabel = "miễn phí";

    if (user && hasPremiumAccess(user)) {
      const planName = user.premiumPlan?.name || "";
      if (planName === "Gói PLUS") {
        uploadLimitBytes = 500 * 1024 * 1024; // PLUS: 500MB
        planLabel = "Premium PLUS";
      } else {
        uploadLimitBytes = 1024 * 1024 * 1024; // PREMIUM: 1GB (1024MB)
        planLabel = "Premium";
      }
    }

    const userSongs = await Song.find({ uploadedBy: userId, source: "user" }).select("fileSize");
    const totalUploadedBytes = userSongs.reduce((sum, s) => sum + (s.fileSize && s.fileSize > 0 ? s.fileSize : 4.8 * 1024 * 1024), 0); // Fallback 4.8MB
    
    if (totalUploadedBytes + newFileSize > uploadLimitBytes) {
      // Dọn dẹp các tệp tạm thời multer
      safeUnlink(audioFile.path);
      if (imageFile) safeUnlink(imageFile.path);
      
      const limitMbStr = uploadLimitBytes >= 1024 * 1024 * 1024
        ? `${(uploadLimitBytes / (1024 * 1024 * 1024)).toFixed(0)}GB`
        : `${(uploadLimitBytes / (1024 * 1024)).toFixed(0)}MB`;
      const err = new Error("🔒 Dung lượng lưu trữ đã đầy — nâng cấp gói để tiếp tục tải nhạc lên.");
      err.status = 403;
      err.code = "STORAGE_QUOTA_EXCEEDED";
      err.limitMbStr = limitMbStr;
      throw err;
    }
  }

  if (userRole === "artist") {
    const artist = await Artist.findById(userId);
    const isPro = Boolean(artist && artist.isPro && artist.proExpiry && new Date(artist.proExpiry) > new Date());
    const maxSongSizeBytes = isPro ? 150 * 1024 * 1024 : 50 * 1024 * 1024;
    const maxStorageBytes = isPro ? 5 * 1024 * 1024 * 1024 : 500 * 1024 * 1024;
    const newFileSize = audioFile.size || 0;

    if (newFileSize > maxSongSizeBytes) {
      safeUnlink(audioFile.path);
      if (imageFile) safeUnlink(imageFile.path);
      const limitMb = Math.round(maxSongSizeBytes / (1024 * 1024));
      const err = new Error(
        isPro
          ? `Tệp âm thanh vượt quá giới hạn ${limitMb}MB cho tài khoản Artist Studio Pro.`
          : `Tệp âm thanh vượt quá giới hạn ${limitMb}MB cho tài khoản Artist Free. Vui lòng nâng cấp Artist Studio Pro để tải lên tệp tối đa 150MB.`
      );
      err.status = 400;
      throw err;
    }

    const artistSongs = await Song.find({ uploadedBy: userId, source: "artist" }).select("fileSize");
    const totalUploadedBytes = artistSongs.reduce((sum, s) => sum + (s.fileSize && s.fileSize > 0 ? s.fileSize : 4.8 * 1024 * 1024), 0);

    if (totalUploadedBytes + newFileSize > maxStorageBytes) {
      safeUnlink(audioFile.path);
      if (imageFile) safeUnlink(imageFile.path);
      const err = new Error("🔒 Dung lượng lưu trữ đã đầy — nâng cấp gói để tiếp tục tải nhạc lên.");
      err.status = 403;
      err.code = "STORAGE_QUOTA_EXCEEDED";
      throw err;
    }
  }

  const artists =
    userRole === "user" ? [] : await resolveArtistIds(body.artists);
  const topicIds = parseArrayField(body.topicIds);
  const imageUrlInput = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const normalizedTitle =
    String(body.title || "").trim() ||
    toSafeSongTitleFromFileName(audioFile.originalname);

  try {
    // Thăm dò siêu dữ liệu tập tin âm thanh trước khi upload
    const probedMetadata = await probeAudioMetadata(audioFile.path, audioFile.mimetype);

    // Upload audio
    const audio = await uploadAudioToCloudinary(audioFile.path);
    const audioMetadata = mergeCloudinaryAudioMetadata(probedMetadata, audio);
    safeUnlink(audioFile.path);

    // Upload image (file > url > default)
    let imageUrl = require("../config/cloudinaryFolders").defaultSongImageUrl();
    let imagePublicId = null;

    if (imageFile) {
      const img = await uploadImageFileToCloudinary(imageFile.path);
      imageUrl = img.secure_url;
      imagePublicId = img.public_id;
      safeUnlink(imageFile.path);
    } else if (imageUrlInput && isHttpUrl(imageUrlInput)) {
      const img = await uploadImageUrlToCloudinary(imageUrlInput);
      imageUrl = img.secure_url;
      imagePublicId = img.public_id;
    }

    const source =
      userRole === "admin" ? "admin" : userRole === "artist" ? "artist" : "user";

    const song = await songRepo.create({
      title: normalizedTitle,
      artists,
      topicIds,
      lyrics: body.lyrics,
      source,
      uploadedBy: userId,
      isPublic: body.isPublic === "true" || body.isPublic === true,
      isPremium: body.isPremium === "true" || body.isPremium === true,
      audioUrl: audio.secure_url,
      audioPublicId: audio.public_id,
      duration: audio.duration,
      fileSize: audioFile.size || 0,
      audioMetadata,
      imageUrl,
      imagePublicId,
    });

    // Trigger non-blocking AI Content Moderation
    const aiModerationService = require("./ai/analysis/aiModeration.service");
    aiModerationService.processSongModeration(song._id).catch((err) =>
      console.warn("[AIModeration] Async moderation error on upload:", err.message)
    );

    return song;
  } catch (error) {

    safeUnlink(audioFile?.path);
    safeUnlink(imageFile?.path);
    throw error;
  }
};

/**
 * Update an existing song's metadata and/or files.
 * Only the uploader or an artist listed on the song may update it.
 *
 * @param {string} songId
 * @param {object} body    — req.body
 * @param {object} files   — req.files
 * @param {string} userId  — req.userId
 * @param {string} userRole — resolved role string
 * @returns {Promise<import('mongoose').Document>}
 */
const updateSong = async (songId, body, files, userId, userRole) => {
  const audioFile = files?.audio?.[0] || null;
  const imageFile = files?.image?.[0] || null;

  const song = await songRepo.findById(songId);
  if (!song) {
    const err = new Error("Không tìm thấy bài hát");
    err.status = 404;
    throw err;
  }

  const isUploader =
    song.uploadedBy &&
    (song.uploadedBy.toString() === userId ||
      song.uploadedBy._id?.toString() === userId);
  const isArtist =
    song.artists &&
    song.artists.some(
      (a) => a.toString() === userId || a._id?.toString() === userId
    );

  if (!isUploader && !isArtist) {
    const err = new Error("Bạn không có quyền sửa bài hát này");
    err.status = 403;
    throw err;
  }

  const canEditArtists = userRole === "admin" || userRole === "artist";
  const parsedArtists = canEditArtists
    ? await resolveArtistIds(body.artists)
    : song.artists;
  const parsedTopicIds = parseArrayField(body.topicIds);
  const imageUrlInput = typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";

  if (typeof body.title !== "undefined") song.title = String(body.title).trim();
  if (typeof body.artists !== "undefined" && canEditArtists)
    song.artists = parsedArtists;
  if (typeof body.lyrics !== "undefined") song.lyrics = body.lyrics;
  if (typeof body.topicIds !== "undefined") song.topicIds = parsedTopicIds;
  if (typeof body.isPublic !== "undefined")
    song.isPublic = body.isPublic === "true" || body.isPublic === true;
  if (typeof body.isPremium !== "undefined")
    song.isPremium = body.isPremium === "true" || body.isPremium === true;

  try {
    if (audioFile) {
      const probedMetadata = await probeAudioMetadata(audioFile.path, audioFile.mimetype);
      const audio = await uploadAudioToCloudinary(audioFile.path);
      song.audioUrl = audio.secure_url;
      song.audioPublicId = audio.public_id;
      song.duration = audio.duration;
      song.audioMetadata = mergeCloudinaryAudioMetadata(probedMetadata, audio);
    }

    if (imageFile) {
      const img = await uploadImageFileToCloudinary(imageFile.path);
      song.imageUrl = img.secure_url;
      song.imagePublicId = img.public_id;
    } else if (imageUrlInput && isHttpUrl(imageUrlInput)) {
      const img = await uploadImageUrlToCloudinary(imageUrlInput);
      song.imageUrl = img.secure_url;
      song.imagePublicId = img.public_id;
    }

    await song.save();

    // Trigger non-blocking AI Content Moderation
    const aiModerationService = require("./ai/analysis/aiModeration.service");
    aiModerationService.processSongModeration(song._id).catch((err) =>
      console.warn("[AIModeration] Async moderation error on update:", err.message)
    );

    return song;
  } finally {

    safeUnlink(audioFile?.path);
    safeUnlink(imageFile?.path);
  }
};

/**
 * Toggle a song's isPublic flag.
 * Only the uploader or an artist on the song may do this.
 *
 * @param {string} songId
 * @param {string} userId
 * @returns {Promise<{ isPublic: boolean, message: string }>}
 */
const togglePublic = async (songId, userId) => {
  const song = await songRepo.findById(songId);
  if (!song) {
    const err = new Error("Không tìm thấy bài hát");
    err.status = 404;
    throw err;
  }

  const isUploader =
    song.uploadedBy &&
    (song.uploadedBy.toString() === userId ||
      song.uploadedBy._id?.toString() === userId);
  const isArtist =
    song.artists &&
    song.artists.some(
      (a) => a.toString() === userId || a._id?.toString() === userId
    );

  if (!isUploader && !isArtist) {
    const err = new Error("Bạn không có quyền thay đổi");
    err.status = 403;
    throw err;
  }

  song.isPublic = !song.isPublic;
  await song.save();

  return {
    isPublic: song.isPublic,
    message: song.isPublic ? "Đã công khai bài hát" : "Đã chuyển sang riêng tư",
  };
};

/**
 * Toggle a song's isPremium flag.
 * Only the uploader or an artist on the song may do this.
 *
 * @param {string} songId
 * @param {string} userId
 * @param {boolean} [requestedStatus]
 * @returns {Promise<{ isPremium: boolean, message: string }>}
 */
const togglePremium = async (songId, userId, requestedStatus) => {
  const song = await songRepo.findById(songId);
  if (!song) {
    const err = new Error("Không tìm thấy bài hát");
    err.status = 404;
    throw err;
  }

  const isUploader =
    song.uploadedBy &&
    (song.uploadedBy.toString() === userId ||
      song.uploadedBy._id?.toString() === userId);
  const isArtist =
    song.artists &&
    song.artists.some(
      (a) => a.toString() === userId || a._id?.toString() === userId
    );

  if (!isUploader && !isArtist) {
    const err = new Error("Bạn không có quyền thay đổi trạng thái Premium");
    err.status = 403;
    throw err;
  }

  song.isPremium =
    typeof requestedStatus !== "undefined"
      ? Boolean(requestedStatus)
      : !song.isPremium;
  await song.save();

  return {
    isPremium: song.isPremium,
    message: song.isPremium
      ? "Đã chuyển thành bài hát Premium (VIP)"
      : "Đã chuyển thành bài hát thường (Miễn phí)",
  };
};

/**
 * Delete a song from DB and Cloudinary.
 * Only the uploader or an artist on the song may do this.
 *
 * @param {string} songId
 * @param {string} userId
 * @returns {Promise<void>}
 */
const deleteSong = async (songId, userId) => {
  const song = await songRepo.findById(songId, "_id uploadedBy artists audioPublicId imagePublicId");
  if (!song) {
    const err = new Error("Không tìm thấy bài hát");
    err.status = 404;
    throw err;
  }

  const isUploader =
    song.uploadedBy &&
    (song.uploadedBy.toString() === userId ||
      song.uploadedBy._id?.toString() === userId);
  const isArtist =
    song.artists &&
    song.artists.some(
      (a) => a.toString() === userId || a._id?.toString() === userId
    );

  if (!isUploader && !isArtist) {
    const err = new Error("Bạn không có quyền xóa bài hát này");
    err.status = 403;
    throw err;
  }

  // Delete Cloudinary assets (non-blocking errors logged, not thrown)
  try {
    if (song.audioPublicId)
      await deleteFromCloudinary(song.audioPublicId, "video");
    if (song.imagePublicId)
      await deleteFromCloudinary(song.imagePublicId, "image");
  } catch (cloudErr) {
    console.error("Cloudinary delete error:", cloudErr);
  }

  await songRepo.deleteById(songId);
};

// ---------------------------------------------------------------------------
// Lyrics
// ---------------------------------------------------------------------------

/**
 * @param {string} songId
 * @returns {Promise<{ songId, title, artists, lyrics, isSynced, syncedLines, status }>}
 */
const getLyrics = async (songId) => {
  const lyricsService = require("./lyrics.service");
  return await lyricsService.getPublishedLyricsForClient(songId);
};

// ---------------------------------------------------------------------------
// Flowchart
// ---------------------------------------------------------------------------

/**
 * Compute hourly-stream chart data for the top songs over a sliding window.
 *
 * @param {{ hours?: number, limit?: number, mode?: string }} opts
 */
const getFlowchart = async ({ hours: rawHours, limit: rawLimit, mode: rawMode } = {}) => {
  const requestedHours = parseInt(rawHours, 10);
  const requestedLimit = parseInt(rawLimit, 10);
  const requestedMode = String(rawMode || "flow").trim().toLowerCase();
  const rankingMode = requestedMode === "rising" ? "rising" : "flow";

  const hours = Number.isFinite(requestedHours)
    ? Math.min(Math.max(requestedHours, 6), 48)
    : 12;
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 10), 50)
    : 50;

  const cacheKey = `flowchart:${hours}:${limit}:${rankingMode}`;

  return cache.wrap(cacheKey, CACHE_TTL.FLOWCHART, async () => {
    const publicSongs = await songRepo.findPublicForRanking();
    const songIds = publicSongs.map((s) => s._id.toString());

    const now = new Date();
    const day24Ms = 24 * ONE_HOUR_MS;
    const startLast24h = new Date(now.getTime() - day24Ms);
    const startPrev24h = new Date(now.getTime() - 2 * day24Ms);

    const defaultMetricsBySongId = new Map(
      publicSongs.map((s) => [
        s._id.toString(),
        { last24h: 0, previous24h: 0, risingScore: 0 },
      ])
    );

    if (songIds.length > 0) {
      const recentEvents = await playEventRepo.findPlayEventsInRange(songIds, startPrev24h);

      for (const event of recentEvents) {
        const songId = event.songId?.toString();
        if (!songId || !defaultMetricsBySongId.has(songId)) continue;

        const metric = defaultMetricsBySongId.get(songId);
        const playedAt = new Date(event.playedAt);
        if (playedAt >= startLast24h) {
          metric.last24h += 1;
        } else {
          metric.previous24h += 1;
        }
      }

      for (const metric of defaultMetricsBySongId.values()) {
        metric.risingScore = metric.last24h - metric.previous24h;
      }
    }

    const rankedSongIds = [...publicSongs]
      .sort((a, b) => {
        const mA = defaultMetricsBySongId.get(a._id.toString()) || { last24h: 0, previous24h: 0, risingScore: 0 };
        const mB = defaultMetricsBySongId.get(b._id.toString()) || { last24h: 0, previous24h: 0, risingScore: 0 };

        if (rankingMode === "rising") {
          if (mB.risingScore !== mA.risingScore) return mB.risingScore - mA.risingScore;
          if (mB.last24h !== mA.last24h) return mB.last24h - mA.last24h;
        }
        if (b.playCount !== a.playCount) return b.playCount - a.playCount;
        return (b.likeCount || 0) - (a.likeCount || 0);
      })
      .slice(0, limit)
      .map((s) => s._id.toString());

    const rankedSongs = await songRepo.findByIds(rankedSongIds);
    const songById = new Map(rankedSongs.map((s) => [s._id.toString(), s]));
    const topSongs = rankedSongIds.map((id) => songById.get(id)).filter(Boolean);

    if (topSongs.length === 0) {
      return { rankingMode, hours, limit, timeSlots: [], timeSlotTimestamps: [], topSongs: [], chartSeries: [], songMetrics: [], generatedAt: new Date().toISOString() };
    }

    const slots = buildHourlySlots(hours);
    const startTime = slots[0];
    const songIdSet = topSongs.map((s) => s._id.toString());

    const events = await playEventRepo.findPlayEventsInRange(songIdSet, startTime);

    const { truncateToHour } = require("../utils/ranking.util");
    const seriesBySongId = new Map(songIdSet.map((id) => [id, Array(hours).fill(0)]));

    for (const event of events) {
      const songId = event.songId?.toString();
      if (!songId || !seriesBySongId.has(songId)) continue;
      const eventHour = truncateToHour(event.playedAt).getTime();
      const index = Math.floor((eventHour - startTime.getTime()) / ONE_HOUR_MS);
      if (index < 0 || index >= hours) continue;
      seriesBySongId.get(songId)[index] += 1;
    }

    const chartSeries = topSongs.map((song) => ({
      songId: song._id.toString(),
      points: seriesBySongId.get(song._id.toString()) || Array(hours).fill(0),
    }));

    const songMetrics = topSongs.map((song) => {
      const metric = defaultMetricsBySongId.get(song._id.toString()) || { last24h: 0, previous24h: 0, risingScore: 0 };
      return { songId: song._id.toString(), ...metric };
    });

    return {
      rankingMode, hours, limit,
      timeSlots: slots.map((s) => s.getHours().toString().padStart(2, "0")),
      timeSlotTimestamps: slots.map((s) => s.toISOString()),
      topSongs, chartSeries, songMetrics,
      generatedAt: new Date().toISOString(),
    };
  });
};

// ---------------------------------------------------------------------------
// Rankings
// ---------------------------------------------------------------------------

/**
 * Compute period-based rankings with trend indicators.
 *
 * @param {{ period?: string }} opts
 */
const getRankings = async ({
  period: rawPeriod,
  includeDiscoveryFallback = false,
} = {}) => {
  const period = ["today", "week", "month"].includes(rawPeriod) ? rawPeriod : "today";
  const cacheKey = `rankings:${period}${includeDiscoveryFallback ? ":discovery" : ""}`;

  return cache.wrap(cacheKey, CACHE_TTL.RANKINGS, async () => {
    const { currentStart, currentEnd, previousStart, previousEnd } = getRankingPeriodRange(period);

    const eventCounts = await playEventRepo.aggregatePeriodCounts(previousStart, currentEnd, currentStart);

    const countsBySongId = new Map();
    for (const item of eventCounts) {
      const songId = item._id.songId?.toString();
      if (!songId) continue;
      if (!countsBySongId.has(songId)) countsBySongId.set(songId, { current: 0, previous: 0 });
      countsBySongId.get(songId)[item._id.bucket] = item.count;
    }

    const publicSongs = await songRepo.findPublicForRankingFull();

    const toRankItem = (song, bucket) => ({
      songId: song._id,
      count: countsBySongId.get(song._id.toString())?.[bucket] || 0,
      totalPlayCount: song.playCount || 0,
      likeCount: song.likeCount || 0,
    });
    const sortRankItems = (a, b) =>
      b.count - a.count || b.totalPlayCount - a.totalPlayCount || b.likeCount - a.likeCount;

    const rankedCurrent = publicSongs.map((s) => toRankItem(s, "current")).sort(sortRankItems);
    const rankedPrevious = publicSongs
      .map((s) => toRankItem(s, "previous"))
      .filter((i) => i.count > 0)
      .sort(sortRankItems);

    const previousRankMap = buildRankMap(rankedPrevious);
    const songById = new Map(publicSongs.map((s) => [s._id.toString(), s]));

    const rankings = rankedCurrent.slice(0, 30).map((item, index) => {
      const songId = item.songId.toString();
      const previousRank = previousRankMap.get(songId);
      const rank = index + 1;
      let trend = "stable";
      let difference = 0;

      if (item.count > 0 && previousRank === undefined) {
        trend = "new";
      } else if (previousRank !== undefined && rank < previousRank) {
        trend = "rise";
        difference = previousRank - rank;
      } else if (previousRank !== undefined && rank > previousRank) {
        trend = "drop";
        difference = rank - previousRank;
      }

      return {
        ...songById.get(songId),
        rank,
        periodPlayCount: item.count,
        previousPeriodPlayCount: countsBySongId.get(songId)?.previous || 0,
        trend,
        difference,
      };
    });

    const buildArtistStats = (items) => {
      const stats = new Map();
      for (const item of items) {
        if (item.count <= 0) continue;
        const song = songById.get(item.songId.toString());
        if (!song || !Array.isArray(song.artists)) continue;
        for (const artist of song.artists) {
          const artistId = artist?._id?.toString();
          if (!artistId) continue;
          if (!stats.has(artistId)) {
            stats.set(artistId, {
              _id: artist._id,
              name: artist.name || "Nghệ sĩ ẩn danh",
              slug: artist.slug || "",
              avatar: artist.avatar || "",
              periodPlayCount: 0,
              songCount: 0,
            });
          }
          const stat = stats.get(artistId);
          stat.periodPlayCount += item.count;
          stat.songCount += 1;
        }
      }
      return [...stats.values()].sort(
        (a, b) => b.periodPlayCount - a.periodPlayCount || b.songCount - a.songCount
      );
    };

    const currentArtistStats = buildArtistStats(rankedCurrent);
    const previousArtistStats = buildArtistStats(rankedPrevious);
    const previousArtistRank = new Map(
      previousArtistStats.map((artist, index) => [artist._id.toString(), index + 1])
    );
    const artistRankings = currentArtistStats.slice(0, 30).map((artist, index) => {
      const rank = index + 1;
      const previousRank = previousArtistRank.get(artist._id.toString());
      const trend = previousRank === undefined ? "new" : rank < previousRank ? "rise" : rank > previousRank ? "drop" : "stable";
      return {
        ...artist,
        rank,
        previousPeriodPlayCount: previousArtistStats.find(
          (previous) => previous._id.toString() === artist._id.toString()
        )?.periodPlayCount || 0,
        trend,
        difference: previousRank === undefined ? 0 : Math.abs(previousRank - rank),
      };
    });
    const trendingArtists = artistRankings.slice(0, 5);

    const mvEventCounts = await MvPlayEvent.aggregate([
      {
        $match: {
          playedAt: { $gte: previousStart, $lt: currentEnd },
        },
      },
      {
        $group: {
          _id: {
            mvId: "$mvId",
            bucket: {
              $cond: [{ $gte: ["$playedAt", currentStart] }, "current", "previous"],
            },
          },
          count: { $sum: 1 },
        },
      },
    ]);
    const countsByMvId = new Map();
    for (const item of mvEventCounts) {
      const mvId = item._id.mvId?.toString();
      if (!mvId) continue;
      if (!countsByMvId.has(mvId)) countsByMvId.set(mvId, { current: 0, previous: 0 });
      countsByMvId.get(mvId)[item._id.bucket] = item.count;
    }

    const mvFilter = includeDiscoveryFallback
      ? { isPublic: true }
      : { isPublic: true, _id: { $in: [...countsByMvId.keys()] } };
    const mvs = await Mv.find(mvFilter)
      .select("_id title slug youtubeId thumbnail artists playCount youtubeStats createdAt")
      .populate("artists", "name slug avatar")
      .lean();
    const mvById = new Map(mvs.map((mv) => [mv._id.toString(), mv]));
    const rankedMvsCurrent = [...countsByMvId.entries()]
      .filter(([, counts]) => counts.current > 0)
      .map(([mvId, counts]) => ({
        ...mvById.get(mvId),
        periodPlayCount: counts.current,
        previousPeriodPlayCount: counts.previous,
      }))
      .filter((mv) => mv._id)
      .sort((a, b) => b.periodPlayCount - a.periodPlayCount || b.playCount - a.playCount || a.title.localeCompare(b.title));
    const rankedMvsPrevious = [...countsByMvId.entries()]
      .filter(([, counts]) => counts.previous > 0)
      .map(([mvId, counts]) => ({
        ...mvById.get(mvId),
        periodPlayCount: counts.previous,
      }))
      .filter((mv) => mv._id)
      .sort((a, b) => b.periodPlayCount - a.periodPlayCount || b.playCount - a.playCount || a.title.localeCompare(b.title));
    const previousMvRank = new Map(
      rankedMvsPrevious.map((mv, index) => [mv._id.toString(), index + 1])
    );
    const mvRankings = rankedMvsCurrent.slice(0, 30).map((mv, index) => {
      const rank = index + 1;
      const previousRank = previousMvRank.get(mv._id.toString());
      return {
        ...mv,
        rank,
        trend: previousRank === undefined ? "new" : rank < previousRank ? "rise" : rank > previousRank ? "drop" : "stable",
        difference: previousRank === undefined ? 0 : Math.abs(previousRank - rank),
      };
    });

    const newReleases = [...publicSongs]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 5);

    return {
      period,
      range: { currentStart, currentEnd, previousStart, previousEnd },
      rankings,
      artistRankings,
      mvRankings,
      trendingArtists,
      newReleases,
      ...(includeDiscoveryFallback
        ? { discoveryFallback: buildDiscoveryFallback({ songs: publicSongs, mvs }) }
        : {}),
      generatedAt: new Date().toISOString(),
    };
  });
};

/**
 * Cấp vé phát nhạc ngắn hạn (60 giây) để bắt đầu stream.
 * Hỗ trợ Optional Auth: nếu có Token, kiểm tra phân quyền Premium.
 * 
 * @param {string} songId 
 * @param {string} quality 'hq' | 'std'
 * @param {string|null} token Authorization token truyền từ header
 * @returns {Promise<{ ticket: string }>}
 */
const issuePlaybackTicket = async (songId, quality, token) => {
  const Song = require("../models/song.model");
  const User = require("../models/user.model");
  const { hasPremiumAccess, canAccessHQQuality } = require("../utils/premium.util");

  const song = await Song.findById(songId);
  if (!song) {
    const err = new Error("Song not found");
    err.status = 404;
    throw err;
  }

  // Phân giải thông tin user từ token nếu có
  let user = null;
  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const resolvedUserId = decoded.userId || decoded.id || decoded._id || null;
      if (resolvedUserId) {
        user = await User.findById(resolvedUserId).populate("premiumPlan");
      }
    } catch (err) {
      console.warn("JWT verification in ticket issuance failed:", err.message);
    }
  }

  // Cho phép phát bản Standard (45s preview phía client nếu là bài Premium chưa nâng cấp);
  // chỉ chặn chất lượng HQ 320kbps nếu chưa đủ gói Plus/Premium.
  const isHQEligible = user && canAccessHQQuality(user);

  // Nếu người dùng yêu cầu chất lượng cao (HQ 320kbps)
  if (quality === "hq") {
    if (!isHQEligible) {
      const err = new Error("Yêu cầu tài khoản Gói PLUS hoặc PREMIUM để nghe chất lượng HQ 320kbps.");
      err.status = 403;
      err.code = "PLUS_OR_PREMIUM_REQUIRED";
      throw err;
    }

    if (!song.audioPublicId || !song.audioMetadata || !song.audioMetadata.hasHighQualitySource) {
      const err = new Error("Chất lượng HQ không khả dụng cho bài hát này.");
      err.status = 400;
      err.code = "HQ_NOT_AVAILABLE";
      throw err;
    }
  }

  const PLAYBACK_TICKET_SECRET = process.env.PLAYBACK_TICKET_SECRET || process.env.JWT_SECRET;
  if (!PLAYBACK_TICKET_SECRET) {
    throw new Error("Missing PLAYBACK_TICKET_SECRET and JWT_SECRET environment variables");
  }

  // Ký vé ngắn hạn có type: "playback", songId, permittedQuality
  const ticket = jwt.sign(
    {
      type: "playback",
      songId: song._id.toString(),
      permittedQuality: (quality === "hq" && isHQEligible) ? "hq" : "std",
      userId: user ? user._id.toString() : null
    },
    PLAYBACK_TICKET_SECRET,
    { expiresIn: 60 } // Thời gian sống 60 giây cho handshake/redirect
  );

  return { ticket };
};

/**
 * Phân giải đường dẫn stream Cloudinary bằng vé phát nhạc hợp lệ.
 * 
 * @param {string} songId 
 * @param {string} ticket Vé phát nhạc ngắn hạn nhận được từ Query string
 * @returns {Promise<string>}
 */
const resolveStreamUrlByTicket = async (songId, ticket) => {
  if (!ticket) {
    const err = new Error("Không tìm thấy vé phát nhạc");
    err.status = 410;
    throw err;
  }

  const PLAYBACK_TICKET_SECRET = process.env.PLAYBACK_TICKET_SECRET || process.env.JWT_SECRET;
  if (!PLAYBACK_TICKET_SECRET) {
    throw new Error("Missing PLAYBACK_TICKET_SECRET and JWT_SECRET environment variables");
  }

  let decoded;
  try {
    decoded = jwt.verify(ticket, PLAYBACK_TICKET_SECRET);
  } catch (err) {
    const error = new Error("Vé phát nhạc hết hạn hoặc không hợp lệ");
    error.status = 410;
    throw error;
  }

  // Xác thực các dải thông tin bắt buộc trong vé
  if (
    decoded.type !== "playback" ||
    decoded.songId !== songId
  ) {
    const error = new Error("Vé phát nhạc không hợp lệ");
    error.status = 403;
    throw error;
  }

  const Song = require("../models/song.model");
  const song = await Song.findById(songId);
  if (!song) {
    const error = new Error("Song not found");
    error.status = 404;
    throw error;
  }

  let streamUrl = song.audioUrl;
  
  if (song.audioPublicId) {
    const cloudinary = require("../config/cloudinary");
    const targetBitrate = decoded.permittedQuality === "hq" ? "320k" : "128k";
    streamUrl = cloudinary.url(song.audioPublicId, {
      resource_type: "video",
      secure: true,
      transformation: [{ bit_rate: targetBitrate }]
    });
  }

  return streamUrl;
};

/**
 * Lấy danh sách bài hát liên quan thông minh (Intelligent Related Songs).
 * Ưu tiên cao:
 * 1. Cùng nghệ sĩ (Same artist) - bảo đảm người nghe nhận diện được các tác phẩm khác của cùng ca sĩ/nhạc sĩ.
 * 2. Cùng chủ đề/thể loại (Shared topics) - sắp xếp theo số lượng topic trùng lặp nhiều nhất.
 * 3. Điểm cộng đặc biệt cho bài hát vừa cùng nghệ sĩ vừa cùng topic.
 * 4. Lượt nghe (playCount) chỉ đóng vai trò phân định thứ hạng (tie-breaker), không lấn át độ liên quan thực tế.
 */
const fetchIntelligentRelatedSongs = async (targetSong, limit = 6) => {
  if (!targetSong) return [];

  const targetId = targetSong._id ? targetSong._id.toString() : targetSong.id?.toString();

  const artistIds = Array.isArray(targetSong.artists)
    ? targetSong.artists.map((a) => (a?._id || a).toString()).filter(Boolean)
    : [];
  const topicIds = Array.isArray(targetSong.topicIds)
    ? targetSong.topicIds.map((t) => (t?._id || t).toString()).filter(Boolean)
    : [];

  const targetArtistSet = new Set(artistIds);
  const targetTopicSet = new Set(topicIds);

  const orConditions = [];
  if (artistIds.length > 0) {
    orConditions.push({ artists: { $in: artistIds } });
  }
  if (topicIds.length > 0) {
    orConditions.push({ topicIds: { $in: topicIds } });
  }

  const baseFilter = {
    _id: { $ne: targetSong._id },
    isPublic: true,
    "moderation.status": { $ne: "BLOCK" },
  };

  let candidateFilter = { ...baseFilter };
  if (orConditions.length > 0) {
    candidateFilter.$or = orConditions;
  }

  // Fetch candidate pool (up to 40 candidates for scoring)
  let candidates = await Song.find(candidateFilter)
    .populate("artists", "name avatar bio slug")
    .populate("topicIds", "name")
    .limit(40)
    .lean();

  // If candidate pool has fewer than limit, supplement with top public songs
  if (candidates.length < limit) {
    const existingIds = new Set([targetId, ...candidates.map((c) => c._id.toString())]);
    const fallbackSongs = await Song.find({
      ...baseFilter,
      _id: { $nin: Array.from(existingIds) },
    })
      .populate("artists", "name avatar bio slug")
      .populate("topicIds", "name")
      .sort({ playCount: -1, createdAt: -1 })
      .limit(limit - candidates.length)
      .lean();
    candidates = candidates.concat(fallbackSongs);
  }

  // Score candidate songs
  const scoredCandidates = candidates.map((candidate) => {
    let score = 0;
    const cArtistIds = Array.isArray(candidate.artists)
      ? candidate.artists.map((a) => (a?._id || a).toString())
      : [];
    const cTopicIds = Array.isArray(candidate.topicIds)
      ? candidate.topicIds.map((t) => (t?._id || t).toString())
      : [];

    const matchingArtists = cArtistIds.filter((id) => targetArtistSet.has(id));
    const matchingTopics = cTopicIds.filter((id) => targetTopicSet.has(id));

    const isSameArtist = matchingArtists.length > 0;
    const matchTopicCount = matchingTopics.length;

    // 1. Same artist bonus
    if (isSameArtist) {
      score += 100;
    }

    // 2. Shared topics score (25 pts per shared topic)
    score += matchTopicCount * 25;

    // 3. Overlap ratio bonus
    if (targetTopicSet.size > 0) {
      const overlapRatio = matchTopicCount / targetTopicSet.size;
      score += overlapRatio * 20;
    }

    // 4. Bonus if both same artist and matching topic
    if (isSameArtist && matchTopicCount > 0) {
      score += 40;
    }

    // 5. Popularity tie-breaker (capped at 10 pts to never override relevance)
    const playScore = Math.min(10, Math.log10((candidate.playCount || 0) + 1) * 3);
    score += playScore;

    return {
      candidate,
      score,
      isSameArtist,
      matchTopicCount,
    };
  });

  // Sort by score descending
  scoredCandidates.sort((a, b) => b.score - a.score);

  // Balanced selection:
  // If we have same-artist songs AND topic-matching songs, balance them nicely
  const sameArtistPool = scoredCandidates.filter((s) => s.isSameArtist);
  const otherTopicPool = scoredCandidates.filter((s) => !s.isSameArtist && s.matchTopicCount > 0);

  const selected = [];
  const selectedIds = new Set();

  const addSong = (item) => {
    if (!item || !item.candidate) return;
    const id = item.candidate._id.toString();
    if (!selectedIds.has(id) && selected.length < limit) {
      selectedIds.add(id);
      selected.push(item.candidate);
    }
  };

  // If there are same-artist songs and topic matches, take up to 3 same-artist first, then 3 topic matches
  if (sameArtistPool.length > 0 && otherTopicPool.length > 0) {
    sameArtistPool.slice(0, 3).forEach(addSong);
    otherTopicPool.slice(0, 3).forEach(addSong);
  }

  // Fill remaining slots from the highest-scoring candidates
  scoredCandidates.forEach(addSong);

  return selected;
};

/**
 * Lấy chi tiết bài hát công khai theo ID (bao gồm thông tin artist, topic và relatedSongs).
 */
const getSongById = async (songId) => {
  if (!songId || !isObjectIdLike(songId)) {
    const error = new Error("Mã bài hát không hợp lệ");
    error.status = 400;
    throw error;
  }

  const song = await Song.findById(songId)
    .populate("artists", "name avatar bio")
    .populate("topicIds", "name")
    .populate("uploadedBy", "name")
    .lean();

  if (!song) {
    const error = new Error("Bài hát không tồn tại");
    error.status = 404;
    throw error;
  }

  // Security checks:
  if (!song.isPublic) {
    const error = new Error("Bài hát này hiện ở chế độ riêng tư hoặc chưa được phát hành công khai");
    error.status = 403;
    throw error;
  }

  if (song.moderation && String(song.moderation.status).toUpperCase() === "BLOCK") {
    const error = new Error("Bài hát này đã bị tạm dừng phát hành do vi phạm tiêu chuẩn cộng đồng");
    error.status = 403;
    throw error;
  }

  // Fetch up to 6 related songs with intelligent relevance scoring
  let relatedSongs = [];
  try {
    relatedSongs = await fetchIntelligentRelatedSongs(song, 6);
  } catch (err) {
    console.warn("Failed to fetch related songs for song detail:", err.message);
  }

  return { song, relatedSongs };
};

/**
 * Lấy chi tiết bài hát công khai theo artistSlug và songSlug (SoundCloud-style).
 */
const getSongBySlug = async (artistSlug, songSlug) => {
  if (!artistSlug || !songSlug) {
    const error = new Error("Đường dẫn bài hát không hợp lệ");
    error.status = 400;
    throw error;
  }

  const cleanArtistSlug = String(artistSlug).trim().toLowerCase();
  const cleanSongSlug = String(songSlug).trim().toLowerCase();

  // 1. Find matching artist (by slug or computed slugify)
  let artists = await Artist.find({
    $or: [
      { slug: cleanArtistSlug },
      { name: new RegExp(`^${escapeRegex(cleanArtistSlug.replace(/-/g, " "))}$`, "i") },
    ],
  }).lean();

  if (!artists || artists.length === 0) {
    const allArtists = await Artist.find({}).select("_id name slug").lean();
    artists = allArtists.filter((a) => (a.slug || slugify(a.name)) === cleanArtistSlug);
  }

  const artistIds = artists.map((a) => a._id);

  // 2. Query candidate songs by artist or all songs
  const query = artistIds.length > 0 ? { artists: { $in: artistIds } } : {};
  let candidateSongs = await Song.find(query)
    .populate("artists", "name avatar bio slug")
    .populate("topicIds", "name")
    .populate("uploadedBy", "name")
    .lean();

  let matchedSong = candidateSongs.find(
    (s) => s.slug === cleanSongSlug || slugify(s.title) === cleanSongSlug
  );

  if (!matchedSong) {
    const allSongs = await Song.find({})
      .populate("artists", "name avatar bio slug")
      .populate("topicIds", "name")
      .populate("uploadedBy", "name")
      .lean();

    matchedSong = allSongs.find(
      (s) => (s.slug === cleanSongSlug || slugify(s.title) === cleanSongSlug) &&
             Array.isArray(s.artists) &&
             s.artists.some((a) => (a.slug || slugify(a.name)) === cleanArtistSlug)
    ) || allSongs.find((s) => s.slug === cleanSongSlug || slugify(s.title) === cleanSongSlug);
  }

  if (!matchedSong) {
    const error = new Error("Bài hát không tồn tại hoặc đã bị ẩn");
    error.status = 404;
    throw error;
  }

  // Security checks:
  if (!matchedSong.isPublic) {
    const error = new Error("Bài hát này hiện ở chế độ riêng tư hoặc chưa được phát hành công khai");
    error.status = 403;
    throw error;
  }

  if (matchedSong.moderation && String(matchedSong.moderation.status).toUpperCase() === "BLOCK") {
    const error = new Error("Bài hát này đã bị tạm dừng phát hành do vi phạm tiêu chuẩn cộng đồng");
    error.status = 403;
    throw error;
  }

  // Fetch related songs with intelligent relevance scoring
  let relatedSongs = [];
  try {
    relatedSongs = await fetchIntelligentRelatedSongs(matchedSong, 6);
  } catch (err) {
    console.warn("Failed to fetch related songs for slug:", err.message);
  }

  return { song: matchedSong, relatedSongs };
};


/**
 * Ghi nhận sự kiện chia sẻ bài hát (Share Event Tracking).
 */
const recordShareEvent = async ({ songId, source, medium, campaign, si, userId, ip, userAgent }) => {
  if (!songId || !isObjectIdLike(songId)) return null;

  try {
    const SongShareEvent = require("../models/share-event.model");
    const [event] = await Promise.all([
      SongShareEvent.create({
        songId,
        source: source || "clipboard",
        medium: medium || "share",
        campaign: campaign || "social_sharing",
        si: si || null,
        userId: userId || null,
        ip: ip || null,
        userAgent: userAgent || null,
      }),
      Song.findByIdAndUpdate(songId, { $inc: { shareCount: 1 } }),
    ]);
    return event;
  } catch (err) {
    console.warn("Failed to record song share event:", err.message);
    return null;
  }
};

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

module.exports = {
  fetchIntelligentRelatedSongs,
  getSongById,
  getSongBySlug,
  recordShareEvent,
  resolveSongStreamUrl,
  issuePlaybackTicket,
  resolveStreamUrlByTicket,
  registerPlay,
  updatePlayFeedback,
  downloadSong,

  getDownloadHistory,
  removeFromDownloadHistory,
  syncDownloadHistory,
  uploadSong,
  updateSong,
  probeAudioMetadata,
  mergeCloudinaryAudioMetadata,
  isHighQualityAudio,
  togglePublic,
  togglePremium,
  deleteSong,
  getLyrics,
  getFlowchart,
  getRankings,
  resolveAuthenticatedRole,
};

