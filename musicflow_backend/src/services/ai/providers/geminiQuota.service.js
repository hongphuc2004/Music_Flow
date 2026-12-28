const { GoogleAuth } = require("google-auth-library");
const { quotaUrl, quotaScope } = require("../../../config/gemini");

function parseLimit(value) {
  if (!/^\d+$/.test(String(value))) return null;
  return Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

// Only use an exact model bucket. A project default or regional quota
// cannot tell us the model's global request limit.
async function fetchProjectRpd(project, tier) {
  if (!/^\d+$/.test(project) || !["free", "paid"].includes(tier)) {
    throw new Error("Invalid Gemini quota configuration");
  }
  const auth = new GoogleAuth({ scopes: [quotaScope] });
  const client = await auth.getClient();
  const limits = new Map();
  const target = `generativelanguage.googleapis.com/generate_content_${tier}_tier_requests`;
  let pageToken;
  do {
    const { data } = await client.request({
      url: quotaUrl(project),
      params: { view: "FULL", pageToken },
      timeout: 8000,
    });
    for (const metric of data.metrics || []) {
      if (metric.metric !== target) continue;
      for (const limit of metric.consumerQuotaLimits || []) {
        const unit = (limit.unit || "").split("/");
        if (unit[0] !== "1" || unit[1] !== "d" || !unit.includes("{project}")) continue;
        if (unit.slice(2).some(part => !["{project}", "{model}", "{location}"].includes(part))) continue;
        for (const bucket of limit.quotaBuckets || []) {
          const { model, location = "global", ...other } = bucket.dimensions || {};
          if (!model || model === "*" || location !== "global" || Object.keys(other).length) continue;
          const value = parseLimit(bucket.effectiveLimit);
          if (value !== null) limits.set(model, Math.min(value, limits.get(model) ?? Infinity));
        }
      }
    }
    pageToken = data.nextPageToken;
  } while (pageToken);
  return limits;
}

function dailyViolation(error, model, operation = "generate") {
  const dailyId = operation === "embed"
    ? /^Embed(?:Content)?Requests.*PerDay/i
    : /^Generate(?:Content)?Requests.*PerDay/i;
  const details = error.errorDetails || error.response?.data?.error?.details || [];
  for (const detail of Array.isArray(details) ? details : []) {
    if (!Array.isArray(detail.violations)) continue;
    for (const violation of detail.violations) {
      const id = violation.quotaId || "";
      if (!dailyId.test(id) || /PerUser/i.test(id)) continue;
      const target = violation.quotaDimensions?.model;
      if (target && target !== model) continue;
      return { action: "exhaust", limit: parseLimit(violation.quotaValue) };
    }
  }
  return null;
}

module.exports = { fetchProjectRpd, dailyViolation };
