const { dailyViolation } = require("./geminiQuota.service");

function duration(value) {
  if (!value || !/^(?:\d+(?:\.\d+)?(?:ms|s|m|h|d))+$/.test(value)) return 0;
  const unit = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400 };
  return [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)]
    .reduce((sum, [, n, suffix]) => sum + Number(n) * unit[suffix], 0);
}

function groqLimit(headers, promptTokens = 0) {
  const daily = headers.get("x-ratelimit-remaining-requests") === "0";
  const remaining = headers.get("x-ratelimit-remaining-tokens");
  const reset = duration(headers.get("x-ratelimit-reset-tokens"));
  // A second prompt of similar size would exceed the remaining budget.
  // Only anticipate a cooldown when the provider supplies a reset time.
  const tokens = remaining === "0" ||
    (reset > 0 && /^\d+$/.test(remaining) && Number(remaining) < promptTokens);
  if (!daily && !tokens) return null;
  const seconds = Math.max(
    daily ? duration(headers.get("x-ratelimit-reset-requests")) : 0,
    tokens ? reset : 0
  );
  return { kind: "limited", daily, retryAfter: seconds ? String(seconds) : null };
}

function geminiLimit(error, model) {
  const details = error.errorDetails || error.response?.data?.error?.details;
  const info = Array.isArray(details) && details.find(item => item?.retryDelay);
  const seconds = duration(info?.retryDelay);
  return {
    kind: "limited",
    daily: Boolean(dailyViolation(error, model)),
    retryAfter: error.response?.headers?.["retry-after"] || (seconds ? String(seconds) : null),
  };
}

async function readLimit(response, provider, model) {
  let limit;
  if (provider === "gemini") {
    const body = await response.json().catch(() => null);
    limit = geminiLimit({ errorDetails: body?.error?.details }, model);
  } else if (provider === "cloudflare") {
    const body = await response.json().catch(() => null);
    const code = body?.errors?.[0]?.code ?? body?.error?.code;
    limit = { kind: "limited", daily: Number(code) === 3036 };
  } else if (provider === "openrouter") {
    const body = await response.json().catch(() => null);
    const message = body?.error?.message || "";
    limit = { kind: "limited", daily: /free-models-per-day|daily free model limit/i.test(message) };
    const metadata = body?.error?.metadata?.headers;
    const reset = Number(response.headers.get("x-ratelimit-reset") ??
      metadata?.["X-RateLimit-Reset"] ?? metadata?.["x-ratelimit-reset"]);
    if (limit.daily && Number.isFinite(reset) && reset >= 1e9 && reset < 8.64e15) {
      const ms = reset < 1e12 ? reset * 1000 : reset;
      limit.retryAfter = new Date(ms).toUTCString();
    }
  } else {
    limit = groqLimit(response.headers) || { kind: "limited" };
    await response.body?.cancel().catch(() => {});
  }
  const header = response.headers.get("retry-after");
  if (header) {
    limit.headerDelay = limit.retryAfter;
    limit.retryAfter = header;
  }
  return limit;
}

module.exports = { readLimit, geminiLimit, groqLimit };
