const AssistantConversation = require("../../../models/assistant-conversation.model");
const AssistantMessage = require("../../../models/assistant-message.model");
const User = require("../../../models/user.model");
const Artist = require("../../../models/artist.model");
const { hasPremiumAccess, getUserTier } = require("../../../utils/premium.util");

const Usage = require("../../../models/ai-usage-daily.model");
const { randomUUID } = require("node:crypto");
const LEASE_MS = 120000;

// Seed before the first send or deletion on rollout.
async function dailyUsage(actorId, actorType, now = new Date()) {
  const key = { actorId, actorType, day: getDateStrVN(now) };
  await Usage.init();
  const existing = await Usage.findOne(key).lean();
  if (existing) return existing;

  const conversations = await AssistantConversation.find({ actorId, actorType }).select("_id").lean();
  const start = getStartOfDayVN(now);
  const used = conversations.length ? await AssistantMessage.countDocuments({
    conversationId: { $in: conversations.map(c => c._id) },
    role: "user",
    "metadata.quotaConsumed": { $ne: false },
    createdAt: { $gte: start, $lt: new Date(start.getTime() + 86400000) },
  }) : 0;
  try {
    return await Usage.findOneAndUpdate(key, { $setOnInsert: { used } },
      { upsert: true, returnDocument: "after" }).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;
    return Usage.findOne(key).lean();
  }
}

async function reserve(actorId, role) {
  if (role === "admin") return null;
  const artist = role === "artist";
  const usage = await dailyUsage(actorId, artist ? "Artist" : "User");
  const quota = artist ? await checkArtistQuota(actorId, usage) : await checkQuota(actorId, role, usage);
  if (quota.unlimited) return null;

  // Charge before dispatch. Only this lease can refund a failed request.
  const lease = randomUUID();
  const now = Date.now();
  const result = await Usage.updateOne({
    _id: usage._id, used: { $lt: quota.limit },
    $or: [{ leaseUntil: null }, { leaseUntil: { $lte: new Date(now) } }],
  }, {
    $inc: { used: 1 },
    $set: { lease, leaseUntil: new Date(now + LEASE_MS) },
  });
  if (!result.modifiedCount) {
    throw Object.assign(new Error("Yêu cầu AI đang xử lý hoặc hạn mức đã thay đổi. Vui lòng thử lại."), {
      status: 429, code: "AI_BUSY",
    });
  }
  const owner = { _id: usage._id, lease };
  // Keep slow tool calls exclusive. A crashed worker stops refreshing its lease.
  const renewal = setInterval(async () => {
    try {
      const renewed = await Usage.updateOne(owner, {
        $set: { leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
      if (!renewed.modifiedCount) clearInterval(renewal);
    } catch (error) {
      console.error("AI lease renewal failed", error.message);
    }
  }, LEASE_MS / 3);
  renewal.unref();
  return { owner, renewal };
}

async function finish(reservation, success) {
  if (!reservation) return;
  clearInterval(reservation.renewal);
  const update = { $unset: { lease: 1, leaseUntil: 1 } };
  if (!success) update.$inc = { used: -1 };
  await Usage.updateOne(reservation.owner, update);
}

/**
 * Lấy mốc 00:00:00 bắt đầu ngày theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7)
 * @param {Date} [date] - Ngày cần tính (mặc định là thời điểm hiện tại)
 * @returns {Date}
 */
function getStartOfDayVN(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year").value;
  const month = parts.find((p) => p.type === "month").value;
  const day = parts.find((p) => p.type === "day").value;
  return new Date(`${year}-${month}-${day}T00:00:00.000+07:00`);
}

/**
 * Lấy chuỗi YYYY-MM-DD theo múi giờ Việt Nam (Asia/Ho_Chi_Minh)
 * @param {Date} [date]
 * @returns {string}
 */
function getDateStrVN(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year").value;
  const month = parts.find((p) => p.type === "month").value;
  const day = parts.find((p) => p.type === "day").value;
  return `${year}-${month}-${day}`;
}

/**
 * Kiểm tra hạn mức sử dụng AI DJ & Chat của người dùng (User/Admin).
 * Hạn mức được làm mới hàng ngày vào lúc 00:00 (múi giờ Việt Nam).
 * @param {string} userId - ID người dùng cần kiểm tra
 * @param {string} [userRole] - Role từ token xác thực (nếu có)
 */
async function checkQuota(userId, userRole = null, usage = null) {
  if (userRole === "admin") {
    return {
      role: "admin",
      unlimited: true,
      usedToday: 0,
      used24h: 0,
      remaining: null,
      limit: null,
      planLabel: "Quản trị viên (Không giới hạn)",
      resetTime: "00:00",
    };
  }

  const user = await User.findById(userId).populate("premiumPlan");
  if (!user) {
    const error = new Error("Người dùng không tồn tại");
    error.status = 404;
    throw error;
  }

  if (user.role === "admin") {
    return {
      role: "admin",
      unlimited: true,
      usedToday: 0,
      used24h: 0,
      remaining: null,
      limit: null,
      planLabel: "Quản trị viên (Không giới hạn)",
      resetTime: "00:00",
    };
  }

  let tierLimit = 3; // Free: 3 yêu cầu / ngày
  let planLabel = "miễn phí";

  if (hasPremiumAccess(user)) {
    const planName = user.premiumPlan?.name || "";
    if (planName === "Gói PLUS") {
      tierLimit = 20;
      planLabel = "Gói PLUS";
    } else {
      tierLimit = 50; // Gói PREMIUM: 50 yêu cầu / ngày
      planLabel = "Gói PREMIUM";
    }
  }

  // Admin custom AI limit override (nếu admin set giá trị cố định)
  const baseLimit = (user.customAiLimit !== null && user.customAiLimit !== undefined && user.customAiLimit >= 0)
    ? Number(user.customAiLimit)
    : tierLimit;

  // Số lượt tặng thêm từ Admin
  const bonusQuota = Number(user.bonusAiQuota || 0);
  const effectiveLimit = baseLimit + bonusQuota;

  const count = (usage || await dailyUsage(userId, "User")).used;

  if (count >= effectiveLimit) {
    const quotaInfo = {
      role: "user",
      unlimited: false,
      isPremium: Boolean(user.isPremium),
      tierLimit,
      customAiLimit: user.customAiLimit,
      bonusAiQuota: bonusQuota,
      effectiveLimit,
      limit: effectiveLimit,
      usedToday: count,
      used24h: count,
      remaining: 0,
      planLabel,
      resetTime: "00:00",
    };
    if (!hasPremiumAccess(user)) {
      const error = new Error("🤖 Bạn đã sử dụng hết lượt AI hôm nay. Hạn mức sẽ tự động hồi lại sau 00:00. Nâng cấp Gói PLUS để có thêm lượt sử dụng AI.");
      error.status = 403;
      error.code = "AI_QUOTA_EXCEEDED";
      error.quotaInfo = quotaInfo;
      throw error;
    }
    const error = new Error(`Bạn đã vượt quá hạn mức ${effectiveLimit} yêu cầu AI trong ngày hôm nay của tài khoản ${planLabel}. Hạn mức sẽ tự động làm mới sau 00:00.`);
    error.status = 403;
    error.code = "AI_QUOTA_EXCEEDED";
    error.quotaInfo = quotaInfo;
    throw error;
  }

  if (count < effectiveLimit) {
    // Fire-and-forget background check for quota restored event
    checkAndTriggerQuotaRestored(userId).catch((err) =>
      console.error("Background quota restored check error:", err.message)
    );
  }

  return {
    role: "user",
    unlimited: false,
    isPremium: user.isPremium,
    tierLimit,
    customAiLimit: user.customAiLimit,
    bonusAiQuota: bonusQuota,
    effectiveLimit,
    limit: effectiveLimit,
    usedToday: count,
    used24h: count, // Giữ để tương thích ngược với Web Admin / App cũ
    remaining: Math.max(0, effectiveLimit - count),
    planLabel,
    resetTime: "00:00",
  };
}

/**
 * Kiểm tra hạn mức sử dụng Trợ lý Studio dành cho Nghệ sĩ (Artist).
 * Hạn mức làm mới vào 00:00 hàng ngày (múi giờ Việt Nam).
 * Hạn mức an toàn mặc định: 5 requests / ngày (Free), 20 requests / ngày (Artist Studio Pro).
 * @param {string} artistId - ID nghệ sĩ từ token xác thực
 */
async function checkArtistQuota(artistId, usage = null) {

  // Kiem tra trang thai Artist Studio Pro
  const artist = await Artist.findById(artistId).populate("proPlan").lean();
  if (!artist) {
    const error = new Error("Nghệ sĩ không tồn tại");
    error.status = 404;
    throw error;
  }

  const isPro = Boolean(artist.isPro && artist.proExpiry && new Date(artist.proExpiry) > new Date());
  const tierLimit = isPro ? (artist.proPlan?.aiLimitPerDay || 20) : 5;
  const customAiLimit = artist.customAiLimit;
  const baseLimit = customAiLimit !== null && customAiLimit !== undefined && customAiLimit >= 0
    ? Number(customAiLimit)
    : tierLimit;
  const bonusAiQuota = Number(artist.bonusAiQuota || 0);
  const limit = baseLimit + bonusAiQuota;
  const planLabel = isPro ? "Artist Studio Pro" : "Artist Studio (Free)";

  const count = (usage || await dailyUsage(artistId, "Artist")).used;

  if (count >= limit) {
    const error = new Error(
      isPro
        ? `Bạn đã đạt giới hạn ${limit} yêu cầu AI trong ngày của gói Artist Studio Pro. Hạn mức sẽ tự động làm mới sau 00:00.`
        : `Bạn đã đạt giới hạn ${limit} yêu cầu AI trong ngày dành cho Nghệ sĩ miễn phí. Hạn mức sẽ tự động làm mới sau 00:00 hoặc nâng cấp gói Artist Studio Pro để nhận 20 lượt/ngày.`
    );
    error.status = 403;
    error.code = "QUOTA_EXCEEDED";
    error.isPro = isPro;
    error.limit = limit;
    error.tierLimit = tierLimit;
    error.customAiLimit = customAiLimit;
    error.bonusAiQuota = bonusAiQuota;
    error.quotaInfo = {
      role: "artist",
      isPro,
      unlimited: false,
      tierLimit,
      customAiLimit,
      bonusAiQuota,
      effectiveLimit: limit,
      usedToday: count,
      used24h: count,
      remaining: 0,
      limit,
      planLabel,
      resetTime: "00:00",
    };
    throw error;
  }

  return {
    role: "artist",
    isPro,
    unlimited: false,
    tierLimit,
    customAiLimit,
    bonusAiQuota,
    effectiveLimit: limit,
    usedToday: count,
    used24h: count,
    remaining: Math.max(0, limit - count),
    limit,
    planLabel,
    resetTime: "00:00",
  };
}

/**
 * Kiểm tra xem người dùng có từng bị cạn kiệt hạn mức vào ngày hoạt động gần nhất (>= limit)
 * và hôm nay đã bước sang ngày mới để được hồi phục đầy đủ hạn mức (3/3) hay không.
 * Nếu thỏa mãn, bắn thông báo làm mới hạn mức (chỉ 1 lần duy nhất trong ngày).
 */
async function checkAndTriggerQuotaRestored(userId) {
  try {
    const user = await User.findById(userId).populate("premiumPlan").lean();
    if (!user || user.role === "admin") return;

    let tierLimit = 3;
    if (hasPremiumAccess(user)) {
      const planName = user.premiumPlan?.name || "";
      if (planName === "Gói PLUS") tierLimit = 20;
      else tierLimit = 50;
    }

    const baseLimit = (user.customAiLimit !== null && user.customAiLimit !== undefined && user.customAiLimit >= 0)
      ? Number(user.customAiLimit)
      : tierLimit;
    const limit = baseLimit + Number(user.bonusAiQuota || 0);

    const todayDateStr = getDateStrVN();
    const currentCount = (await dailyUsage(userId, "User")).used;
    if (currentCount >= limit) return;
    const previous = await Usage.findOne({
      actorId: userId, actorType: "User", day: { $lt: todayDateStr }, used: { $gt: 0 },
    }).sort({ day: -1 }).lean();
    if (previous && previous.used >= limit) {
      const notificationTriggerService = require("../../notificationTrigger.service");
      await notificationTriggerService.triggerQuotaRestoredNotification({
        userId,
        previousCount: limit,
        currentCount,
        limit,
        dateStr: todayDateStr,
      });
    }
  } catch (err) {
    console.error("Failed to check and trigger quota restored notification:", err.message);
  }
}

module.exports = {
  checkQuota,
  checkArtistQuota,
  dailyUsage,
  reserve,
  finish,
  getUserTier,
  checkAndTriggerQuotaRestored,
  getStartOfDayVN,
  getDateStrVN,
};
