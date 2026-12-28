const { memoryStore, mongoStore } = require("./textPoolStore");
const { getNextMidnightLA } = require("./quotaClock");

const minute = 60000;
const day = 24 * 60 * minute;

function cap(name, fallback) {
  const value = process.env[name]?.trim();
  if (!value) return fallback;
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : 0;
}

function limitsFor(provider) {
  switch (provider) {
    case "groq": return { rpm: cap("AI_TEXT_GROQ_RPM", 10), rpd: cap("AI_TEXT_GROQ_RPD", 100) };
    case "gemini": return { rpm: cap("AI_TEXT_GEMINI_RPM", Infinity), rpd: cap("AI_TEXT_GEMINI_RPD", Infinity) };
    case "cloudflare": return { rpm: cap("AI_TEXT_CLOUDFLARE_RPM", Infinity), rpd: cap("AI_TEXT_CLOUDFLARE_RPD", Infinity) };
    case "openrouter": return {
      rpm: Math.min(20, cap("AI_TEXT_OPENROUTER_RPM", 20)),
      rpd: Math.min(50, cap("AI_TEXT_OPENROUTER_RPD", 50)),
    };
    default: return { rpm: 0, rpd: 0 };
  }
}

function nextReset(provider, now) {
  if (provider === "cloudflare") return (Math.floor(now / day) + 1) * day;
  if (provider === "gemini") return getNextMidnightLA(new Date(now)).getTime();
  return null;
}

function retryMs(header, now) {
  if (/^\d+(\.\d+)?$/.test(header)) return Math.max(1000, Math.ceil(Number(header) * 1000));
  const date = Date.parse(header);
  return date > now ? date - now : minute;
}

function credentialVersion(provider) {
  const version = process.env["AI_TEXT_" + provider.toUpperCase() + "_CREDENTIAL_VERSION"];
  return /^\d{1,9}$/.test(version || "") ? Number(version) : 0;
}

function reserveSlot(bucket, provider, now, limits) {
  // Only a newer operator-specified revision can probe disabled credentials.
  // A rolling deployment with older settings must not disable the new version.
  const version = credentialVersion(provider);
  if (version < (bucket.credentialVersion || 0)) return false;
  if (version > (bucket.credentialVersion || 0)) {
    bucket.credentialVersion = version;
    bucket.epoch++;
    bucket.probeUntil = 0;
    if (bucket.disabled) {
      bucket.disabled = false;
      bucket.needsProbe = true;
    }
  }
  if (bucket.disabled || bucket.waitUntil > now || bucket.probeUntil > now) return false;
  const { rpm, rpd } = limits;
  const calendarDay = provider === "gemini" || provider === "cloudflare";
  if (calendarDay && !(bucket.resetAt > now)) {
    bucket.resetAt = nextReset(provider, now);
    bucket.used = 0;
  }
  // Providers without a known reset boundary use a rolling 24h budget.
  const windowMs = calendarDay ? minute : day;
  bucket.recent = (bucket.recent || []).filter(time => time > now - windowMs);
  const used = calendarDay ? bucket.used : bucket.recent.length;
  if (used >= rpd || bucket.recent.filter(time => time > now - minute).length >= rpm) return false;
  bucket.recent.push(now);
  if (calendarDay) bucket.used++;
  if (bucket.waitUntil || bucket.needsProbe) {
    // One real request probes after cooldown. Recover if its process dies.
    bucket.probeUntil = now + minute;
    bucket.epoch++;
  }
  return true;
}

function createQuota({ store = memoryStore(), now = Date.now, limits = limitsFor } = {}) {
  async function reserve(tier, providers, deadline = Infinity) {
    if (!providers.length) return null;
    return store(state => {
      const time = now();
      if (time >= deadline) return null;
      state.active ||= {};
      state.buckets ||= {};
      const active = tier && state.active[tier];
      const order = providers.includes(active?.provider)
        ? [active.provider, ...providers.filter(p => p !== active.provider)] : providers;
      for (const provider of order) {
        const bucket = state.buckets[provider] ||= { epoch: 0, failures: 0 };
        if (!reserveSlot(bucket, provider, time, limits(provider))) continue;
        return { provider, tier, epoch: bucket.epoch, version: active?.version || 0,
          credentialVersion: bucket.credentialVersion || 0 };
      }
      return null;
    }, deadline);
  }

  async function finish(ticket, error = null) {
    const { provider, tier, version, epoch } = ticket;
    return store(state => {
      const bucket = state.buckets?.[provider];
      if (!bucket || (ticket.credentialVersion || 0) !== (bucket.credentialVersion || 0)) return false;
      const time = now();
      if (error?.kind === "disabled") {
        bucket.disabled = true;
        bucket.epoch++;
        return true;
      }
      if (error?.kind === "limited") {
        let until = time + retryMs(error.retryAfter, time);
        const midnight = error.daily && nextReset(provider, time);
        if (midnight) {
          until = error.retryAfter ? Math.max(midnight, until) : midnight;
        } else if (error.daily && !error.retryAfter) {
          until = time + day;
        }
        if (error.headerDelay) until = Math.max(until, time + retryMs(error.headerDelay, time));
        bucket.waitUntil = Math.max(bucket.waitUntil || 0, until);
        bucket.probeUntil = 0;
        bucket.epoch++;
        return true;
      }
      // A late success must never clear a newer cooldown or a newer probe.
      if (bucket.epoch !== epoch || bucket.disabled) return false;
      bucket.probeUntil = 0;
      if (error?.kind === "unavailable" || error?.kind === "invalid") {
        bucket.failures++;
        if (bucket.failures >= 3 || bucket.waitUntil || bucket.needsProbe) {
          bucket.waitUntil = time + Math.min(300000, 30000 * 2 ** Math.max(0, bucket.failures - 3));
          bucket.epoch++;
        }
        return true;
      }
      bucket.waitUntil = 0;
      bucket.needsProbe = false;
      bucket.failures = 0;
      if (!error && tier && (state.active[tier]?.version || 0) === version &&
          state.active[tier]?.provider !== provider) {
        state.active[tier] = { provider, version: version + 1 };
      }
      return true;
    });
  }
  return { reserve, finish };
}

const sharedQuota = createQuota({ store: mongoStore() });
module.exports = { createQuota, sharedQuota };
