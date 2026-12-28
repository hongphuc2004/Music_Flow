const { modelsUrl, primary, backup, getGeminiProjects } = require("../../../config/gemini");
const { fetchProjectRpd, dailyViolation } = require("./geminiQuota.service");
const axios = require("axios");
const fs = require("fs");
const path = require("path");

// Model pools mapped strictly per MusicFlow subscription tier
const TIER_MODEL_POOLS = {
  premium: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-helium"],
  plus: ["gemini-3-flash-preview", "gemini-4-helium", "gemini-3.1-flash-lite"],
  basic: ["gemini-2.5-flash", "gemini-flash-lite-latest"],
};

// Helper to delay execution
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const { getNextMidnightLA } = require("./quotaClock");
const { sharedQuota } = require("./textQuota.service");
const { geminiLimit } = require("./providerLimits");

const NO_MODELS = Symbol("no eligible Gemini models");

function createProjectRouter(project) {
  // Memory cache for models
  let modelCache = null;
  let cacheExpiry = 0; // timestamp
  const CACHE_DURATION_MS = 60 * 60 * 1000; // 1 hour

  // Memory structures for model state
  const exhaustedModels = new Map(); // modelName -> unavailableUntil Date
  const prunedModels = new Set(); // modelNames that returned 404
  const discoveredModels = new Map(); // cleanName -> { discoveredAt }
  const NON_TEXT_CHAT_PATTERNS = /(image|tts|transcribe|robotics|computer-use|banana|lyria|genie|live|decision|antigravity|deep-research|embedding|aqa|bisheng)/i;

  let projectLimits = new Map();
  const dailyLimits = new Map();

  // Store outside src/ so nodemon does NOT watch it and restart the server on every Gemini model fetch
  const suffix = project === primary ? "" : "_pro";
  const LAST_KNOWN_GOOD_PATH = path.join(__dirname, `../../../../data/last_known_good_models${suffix}.json`);
  const ROUTER_STATE_PATH = path.join(__dirname, `../../../../data/gemini_router_state${suffix}.json`);

  // Local RPD usage tracking counter (modelCleanName -> localUsedCount)
  const modelRpdTracker = new Map();
  let nextResetDate = getNextMidnightLA();
  let persistTimer = null;

  function loadRouterState() {
    try {
      if (!fs.existsSync(ROUTER_STATE_PATH)) return;
      const raw = JSON.parse(fs.readFileSync(ROUTER_STATE_PATH, "utf8"));
      const savedReset = raw?.nextResetDate ? new Date(raw.nextResetDate) : null;
      if (!savedReset || Number.isNaN(savedReset.getTime()) || new Date() >= savedReset) {
        return;
      }
      nextResetDate = savedReset;
      for (const [name, value] of Object.entries(raw.dailyLimits || {})) {
        if (Number.isSafeInteger(value) && value >= 0) dailyLimits.set(name, value);
      }
      if (raw.rpdUsage && typeof raw.rpdUsage === "object") {
        for (const [k, v] of Object.entries(raw.rpdUsage)) {
          if (typeof v === "number" && v > 0) modelRpdTracker.set(k, v);
        }
      }
      if (raw.exhausted && typeof raw.exhausted === "object") {
        const now = new Date();
        for (const [k, iso] of Object.entries(raw.exhausted)) {
          const dt = new Date(iso);
          if (!Number.isNaN(dt.getTime()) && now < dt) {
            exhaustedModels.set(k, dt);
          }
        }
      }
      if (Array.isArray(raw.pruned)) {
        for (const p of raw.pruned) {
          if (typeof p === "string" && p) prunedModels.add(p);
        }
      }
      if (raw.discovered && typeof raw.discovered === "object") {
        for (const [k, info] of Object.entries(raw.discovered)) {
          if (k && info && typeof info === "object") {
            discoveredModels.set(k, {
              discoveredAt: info.discoveredAt || null,
            });
          }
        }
      }
    } catch (err) {
      console.warn("Failed to load gemini router state:", err.message);
    }
  }

  function schedulePersistRouterState() {
    if (persistTimer) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      try {
        const dir = path.dirname(ROUTER_STATE_PATH);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const payload = {
          nextResetDate: nextResetDate.toISOString(),
          dailyLimits: Object.fromEntries(dailyLimits),
          rpdUsage: Object.fromEntries(modelRpdTracker.entries()),
          exhausted: Object.fromEntries(
            Array.from(exhaustedModels.entries()).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])
          ),
          pruned: Array.from(prunedModels),
          discovered: Object.fromEntries(discoveredModels.entries()),
        };
        fs.writeFileSync(ROUTER_STATE_PATH, JSON.stringify(payload, null, 2), "utf8");
      } catch (err) {
        console.warn("Failed to persist gemini router state:", err.message);
      }
    }, 500);
    if (typeof persistTimer.unref === "function") {
      persistTimer.unref();
    }
  }

  loadRouterState();

  /**
   * Resets local RPD usage tracker if LA midnight has passed.
   */
  function checkAndResetRpdTracker() {
    if (new Date() >= nextResetDate) {
      modelRpdTracker.clear();
      dailyLimits.clear();
      exhaustedModels.clear();
      prunedModels.clear();
      nextResetDate = getNextMidnightLA();
      schedulePersistRouterState();
      console.log("modelRpdTracker reset at America/Los_Angeles midnight:", nextResetDate.toISOString());
    }
  }

  function getModelRpdLimit(cleanName) {
    checkAndResetRpdTracker();
    return dailyLimits.get(cleanName) ?? projectLimits.get(cleanName) ?? null;
  }

  /**
   * Calculates remaining RPD for a given model clean name based on local usage tracker.
   * Returns Infinity when the real RPD limit is unknown (governed by live 429 from Google).
   */
  function getRemainingRpd(modelName) {
    const cleanName = modelName.replace(/^models\//, "");
    const limit = getModelRpdLimit(cleanName);
    if (isModelExhausted(cleanName)) return 0;
    if (limit === null) return Infinity;
    const used = modelRpdTracker.get(cleanName) || 0;
    return Math.max(0, limit - used);
  }

  /**
   * Increments local RPD usage tracker when an API request is actually dispatched.
   */
  function incrementRpdUsage(modelName) {
    checkAndResetRpdTracker();
    const cleanName = modelName.replace(/^models\//, "");
    const current = modelRpdTracker.get(cleanName) || 0;
    modelRpdTracker.set(cleanName, current + 1);
    schedulePersistRouterState();
  }

  /**
   * Marks a model as RPD exhausted until LA midnight.
   */
  function markRpdExhausted(modelName, observedLimit = null) {
    checkAndResetRpdTracker();
    const cleanName = modelName.replace(/^models\//, "");
    if (Number.isSafeInteger(observedLimit) && observedLimit >= 0) {
      dailyLimits.set(cleanName, observedLimit);
    }
    const resetTime = nextResetDate;
    exhaustedModels.set(cleanName, resetTime);
    exhaustedModels.set(`models/${cleanName}`, resetTime);
    schedulePersistRouterState();
  }

  /**
   * Persists a list of model names to the Last Known Good file.
   */
  function saveLastKnownGoodPool(modelNames) {
    try {
      const configDir = path.dirname(LAST_KNOWN_GOOD_PATH);
      if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
      }
      fs.writeFileSync(LAST_KNOWN_GOOD_PATH, JSON.stringify(modelNames, null, 2), "utf8");
    } catch (err) {
      console.error("Failed to save last known good models:", err.message);
    }
  }

  /**
   * Loads model names from the Last Known Good file.
   */
  function loadLastKnownGoodPool() {
    try {
      if (fs.existsSync(LAST_KNOWN_GOOD_PATH)) {
        const data = fs.readFileSync(LAST_KNOWN_GOOD_PATH, "utf8");
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn("Failed to read last known good models, falling back to safe fallback:", err.message);
    }
    return null;
  }

  /**
   * Fetches available models from Gemini API or falls back to caches.
   */
  async function fetchModels() {
    const now = Date.now();
    if (modelCache && now < cacheExpiry) {
      return modelCache;
    }

    const apiKey = project.apiKey;
    if (!apiKey) {
      console.warn("No GEMINI_API_KEY env variable found. Using fallback pool.");
      return loadFallbackPool();
    }

    try {
      const modelsList = [];
      let pageToken;
      do {
        const { data } = await axios.get(modelsUrl, {
          headers: { "x-goog-api-key": apiKey },
          params: { pageSize: 1000, pageToken },
          timeout: 8000,
        });
        if (!Array.isArray(data.models)) return loadFallbackPool();
        modelsList.push(...data.models);
        pageToken = data.nextPageToken;
      } while (pageToken);

      if (modelsList.length) {
        const rawModelNames = modelsList.map(m => m.name);
        saveLastKnownGoodPool(rawModelNames);

        modelCache = modelsList;
        cacheExpiry = now + CACHE_DURATION_MS;
        return modelCache;
      }
    } catch (err) {
      console.warn("Failed to fetch live Gemini model pool, trying fallback levels:", err.message);
    }

    return loadFallbackPool();
  }

  /**
   * Loads models from local file or tier pools if API cannot be reached, formatted as mock API response.
   */
  function loadFallbackPool() {
    const goodPool = loadLastKnownGoodPool();
    const allTierModels = [
      ...TIER_MODEL_POOLS.premium,
      ...TIER_MODEL_POOLS.plus,
      ...TIER_MODEL_POOLS.basic,
    ];
    const poolToUse = goodPool || allTierModels;

    return poolToUse.map((name) => {
      const fullName = name.startsWith("models/") ? name : `models/${name}`;
      return {
        name: fullName,
        supportedGenerationMethods: ["generateContent"],
        displayName: name,
      };
    });
  }

  /**
   * Checks if a model is currently marked as exhausted.
   */
  function isModelExhausted(modelName) {
    const cleanName = modelName.replace(/^models\//, "");
    if (exhaustedModels.has(cleanName) || exhaustedModels.has(`models/${cleanName}`)) {
      const unavailableUntil = exhaustedModels.get(cleanName) || exhaustedModels.get(`models/${cleanName}`);
      if (new Date() < unavailableUntil) {
        return true;
      }
      exhaustedModels.delete(cleanName);
      exhaustedModels.delete(`models/${cleanName}`);
    }
    return false;
  }

  /**
   * Classifies the error thrown by the Gemini API.
   */
  function classifyError(error, modelName) {
    const msg = (error.message || "").toLowerCase();
    const status = error.status || (error.response ? error.response.status : null);
    const responseData = error.response ? JSON.stringify(error.response.data || "").toLowerCase() : "";
    const fullText = `${msg} ${responseData}`;

    // 1. Not Found (404)
    if (status === 404 || (!status && /not found|\b404\b/.test(msg))) {
      return { action: "prune" };
    }

    // 2. Bad Request (400) - Client issue (no fallback/retry)
    if (status === 400 || (!status && /\b400\b|invalid argument|invalid request/.test(msg))) {
      return { action: "throw" };
    }

    // 3. Quota / Rate Limit (429)
    if (status === 429 || fullText.includes("429") || fullText.includes("resource_exhausted") || fullText.includes("quota")) {
      const daily = dailyViolation(error, modelName);
      if (daily) return daily;

      const isRpmOrTpm =
        fullText.includes("rpm") ||
        fullText.includes("tpm") ||
        fullText.includes("per minute") ||
        fullText.includes("requests per minute") ||
        fullText.includes("tokens per minute");

      let retryAfterSecs = null;
      if (error.response && error.response.headers && error.response.headers["retry-after"]) {
        retryAfterSecs = parseInt(error.response.headers["retry-after"]);
      }

      if (isRpmOrTpm) {
        return { action: "retry", subType: "rpm_tpm", delayMs: retryAfterSecs ? retryAfterSecs * 1000 : null };
      }

      // Uncertain 429: DO NOT mark RPD exhausted! Retry/backoff first.
      return { action: "retry", subType: "uncertain", delayMs: retryAfterSecs ? retryAfterSecs * 1000 : null };
    }

    // 4. Overloaded / Service Unavailable (503)
    if (status === 503 || fullText.includes("503") || fullText.includes("unavailable") || fullText.includes("overloaded")) {
      return { action: "retry", subType: "503" };
    }

    // 5. Generic Error
    return { action: "fallback" };
  }

  // Unknown limits allow routing but do not imply unlimited capacity.
  function compareRemaining(a, b) {
    const score = (value) => Number.isFinite(value) ? value : 0;
    return score(b.remainingRpd) - score(a.remainingRpd);
  }

  /**
   * Resolves list of candidate models matching the user subscription tier.
   */
  async function getCandidateModels({ requiresTools = false, preferredModel = null, userTier = "basic" }) {
    checkAndResetRpdTracker();
    const rawPool = await fetchModels();

    const normalizedTier = (userTier || "basic").toLowerCase();
    const poolNames = TIER_MODEL_POOLS[normalizedTier] || TIER_MODEL_POOLS.basic;

    const availableSet = new Set(
      rawPool
        .filter((m) => {
          const cleanName = m.name.replace(/^models\//, "");
          if (Array.isArray(m.supportedGenerationMethods) && !m.supportedGenerationMethods.includes("generateContent")) {
            return false;
          }
          if (requiresTools && cleanName.startsWith("gemma")) {
            return false;
          }
          return true;
        })
        .map((m) => m.name.replace(/^models\//, ""))
    );

    const candidateList = [];

    for (const modelName of poolNames) {
      const cleanName = modelName.replace(/^models\//, "");

      if (prunedModels.has(cleanName) || prunedModels.has(`models/${cleanName}`)) continue;
      if (isModelExhausted(cleanName) || isModelExhausted(`models/${cleanName}`)) continue;

      const remainingRpd = getRemainingRpd(cleanName);
      if (remainingRpd <= 0) continue;

      candidateList.push({
        cleanName,
        remainingRpd,
        isAvailableInApi: availableSet.has(cleanName),
      });
    }

    // Fallback to poolNames if fetchModels was empty / mocked, filtering pruned & exhausted
    const validCandidates = candidateList.length > 0
      ? candidateList
      : poolNames
          .map((name) => name.replace(/^models\//, ""))
          .filter((cleanName) => {
            if (prunedModels.has(cleanName) || isModelExhausted(cleanName)) return false;
            return getRemainingRpd(cleanName) > 0;
          })
          .map((cleanName) => ({ cleanName, remainingRpd: getRemainingRpd(cleanName) }));

    // Sort descending by remaining RPD
    validCandidates.sort(compareRemaining);

    let candidates = validCandidates.map((c) => c.cleanName);

    // Append dynamically discovered text-chat models as automatic fallback
    const candidateSet = new Set(candidates);
    const dynamicFallbacks = [];
    for (const cleanName of new Set([...discoveredModels.keys(), ...availableSet])) {
      if (candidateSet.has(cleanName)) continue;
      if (!isTextChatModelCandidate(cleanName, requiresTools)) continue;
      if (prunedModels.has(cleanName) || isModelExhausted(cleanName)) continue;
      if (getRemainingRpd(cleanName) <= 0) continue;
      dynamicFallbacks.push({
        cleanName,
        isDiscovered: discoveredModels.has(cleanName) ? 1 : 0,
        isLite: cleanName.includes("flash-lite") ? 1 : 0,
        remainingRpd: getRemainingRpd(cleanName),
      });
    }
    dynamicFallbacks.sort((a, b) =>
      b.isDiscovered - a.isDiscovered ||
      b.isLite - a.isLite ||
      compareRemaining(a, b)
    );
    candidates.push(...dynamicFallbacks.map((d) => d.cleanName));

    // If preferredModel is supplied and not pruned, force it to front
    if (preferredModel) {
      const cleanPref = preferredModel.replace(/^models\//, "");
      if (!prunedModels.has(cleanPref) && getRemainingRpd(cleanPref) > 0) {
        candidates = candidates.filter((c) => c !== cleanPref);
        candidates.unshift(cleanPref);
      }
    }

    return candidates;
  }

  /**
   * Centralized wrapper to execute a block of Gemini code with routing, retries, and fallbacks.
   */
  async function executeWithModelRouter({ task, deadline = Infinity, requiresTools = true, preferredModel = null, userTier = "basic" }) {
    const candidates = await getCandidateModels({ requiresTools, preferredModel, userTier });

    let lastError = null;
    for (const modelName of candidates) {
      if (isModelExhausted(modelName) || getRemainingRpd(modelName) <= 0) {
        continue;
      }

      let attempts = 0;
      const maxRetries = 2;
      let delayMs = 1000;

      while (attempts <= maxRetries) {
        if (getRemainingRpd(modelName) <= 0) break;
        const remainingMs = deadline - Date.now();
        if (remainingMs <= 0) throw new Error("Gemini deadline exceeded");
        // Aliases of the listener endpoint consume the same primary project budget.
        const shared = process.env.AI_TEXT_POOL_ENABLED === "true" && project === primary &&
          ["gemini-3.5-flash-lite", "gemini-2.5-flash"].includes(modelName);
        const ticket = shared ? await sharedQuota.reserve(null, ["gemini"], deadline).catch(() => null) : null;
        if (shared && (!ticket || Date.now() >= deadline)) break;
        const requestDay = nextResetDate;
        try {
          // Reserve a slot before dispatch so concurrent requests see it.
          incrementRpdUsage(modelName);

          // Run the task and return result immediately on success
          const budget = shared ? deadline - Date.now() : remainingMs;
          const result = await task(modelName, Number.isFinite(budget) ? Math.max(1, budget) : undefined, project.apiKey);
          if (ticket) await sharedQuota.finish(ticket).catch(() => console.warn("AI quota update unavailable"));
          return result;
        } catch (error) {
          const errorInfo = classifyError(error, modelName);
          if (ticket) {
            const status = error.status ?? error.response?.status;
            const failure = status === 429 ? geminiLimit(error, modelName)
              : { kind: status >= 500 ? "unavailable" : "rejected" };
            await sharedQuota.finish(ticket, failure).catch(() => console.warn("AI quota update unavailable"));
          }
          if ((error.status ?? error.response?.status) === 429 && requestDay === nextResetDate) {
            // Google rejected this attempt. Do not count it against local RPD.
            modelRpdTracker.set(modelName, Math.max(0, (modelRpdTracker.get(modelName) || 0) - 1));
            schedulePersistRouterState();
          }

          if (errorInfo.action === "prune") {
            console.warn(`Pruning Gemini model ${modelName} due to 404/Not Found`);
            prunedModels.add(modelName);
            prunedModels.add(`models/${modelName}`);
            const goodPool = loadLastKnownGoodPool();
            if (goodPool) {
              const updatedPool = goodPool.filter(n => n !== modelName && n !== `models/${modelName}`);
              saveLastKnownGoodPool(updatedPool);
            }
            break; // Fallback to next candidate in tier
          }

          if (errorInfo.action === "exhaust") {
            if (requestDay !== nextResetDate || Date.now() >= requestDay.getTime()) break;
            console.warn(`Daily RPD quota limit hit for ${modelName}. Marking unavailable until LA midnight.`);
            markRpdExhausted(modelName, errorInfo.limit);
            break; // Fallback immediately to next model in tier
          }

          if (errorInfo.action === "throw") {
            throw error; // Bad request, do not retry or fallback
          }

          if (!ticket && errorInfo.action === "retry" && attempts < maxRetries) {
            attempts++;
            const waitTime = errorInfo.delayMs || delayMs;
            console.warn(`Gemini API retry on ${modelName} (Reason: ${errorInfo.subType || "rate_limit"}). Attempt ${attempts}/${maxRetries} in ${waitTime}ms...`);
            if (Date.now() + waitTime >= deadline) throw error;
            await sleep(waitTime);
            delayMs *= 2;
            continue; // Loop and retry same model
          }

          // Generic fallback or exhausted retries for RPM/TPM/503/uncertain
          console.warn(`Failed execution on ${modelName} (Attempts: ${attempts + 1}). Fallback to next candidate in tier.`);
          lastError = error;
          break; // Break retry loop, move to next model in tier
        }
      }
    }

    if (lastError) throw lastError;
    return NO_MODELS;
  }

  function isTextChatModelCandidate(cleanName, requiresTools = true) {
    if (!cleanName || NON_TEXT_CHAT_PATTERNS.test(cleanName)) return false;
    if (requiresTools && cleanName.startsWith("gemma")) return false;
    return cleanName.startsWith("gemini") || cleanName.startsWith("gemma");
  }

  let isSyncRunning = false;

  // A successful generation would not reveal RPD. Use metadata only.
  async function refreshProjectLimits() {
    if (!project.number) return;
    const tier = process.env.GEMINI_QUOTA_TIER || "free";
    try {
      projectLimits = await fetchProjectRpd(project.number, tier);
      console.log("[GeminiRouter]", project.id, "Google Cloud model RPD limits:", Object.fromEntries(projectLimits));
    } catch (error) {
      console.warn("[GeminiRouter] Quota sync failed. Check project, tier and ADC.", error.response?.status);
    }
  }

  async function syncDiscoveredModelsInBackground() {
    if (isSyncRunning || !project.apiKey) return { skipped: true };
    isSyncRunning = true;
    try {
      cacheExpiry = 0; // Force fresh model list fetch
      const [rawPool] = await Promise.all([fetchModels(), refreshProjectLimits()]);
      const textModels = rawPool
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((cleanName) => isTextChatModelCandidate(cleanName, true));

      const configured = new Set(Object.values(TIER_MODEL_POOLS).flat());
      const added = [];
      for (const cleanName of textModels) {
        if (configured.has(cleanName) || discoveredModels.has(cleanName) || prunedModels.has(cleanName)) continue;
        discoveredModels.set(cleanName, { discoveredAt: new Date().toISOString() });
        added.push(cleanName);
      }

      if (added.length > 0) {
        console.log(`[GeminiRouter] ${project.id} auto-discovered ${added.length} new text model(s): ${added.join(", ")}`);
      }
      schedulePersistRouterState();
      return { checked: textModels.length, added };
    } catch (err) {
      console.warn("[GeminiRouter] Background model sync failed:", err.message);
      return { error: err.message };
    } finally {
      isSyncRunning = false;
    }
  }

  return {
    executeWithModelRouter, getCandidateModels, getRemainingRpd, incrementRpdUsage,
    markRpdExhausted, isTextChatModelCandidate, syncDiscoveredModelsInBackground,
    getModelRpdLimit, discoveredModels, prunedModels, exhaustedModels,
  };
}

const routers = {
  primary: createProjectRouter(primary),
  backup: createProjectRouter(backup),
};

async function executeWithModelRouter(options) {
  if (typeof options.task !== "function") throw new TypeError("Missing Gemini task");
  for (const project of getGeminiProjects()) {
    if (Date.now() >= options.deadline) throw new Error("Gemini deadline exceeded");
    const result = await routers[project.id].executeWithModelRouter(options);
    // Only terminal model failures or an empty pool permit changing projects.
    if (result !== NO_MODELS) return result;
  }
  throw new Error("Không còn Gemini model khả dụng cho yêu cầu này");
}

async function syncDiscoveredModelsInBackground() {
  const results = await Promise.all(getGeminiProjects().map(project =>
    routers[project.id].syncDiscoveredModelsInBackground()
  ));
  return results[0] ? { ...results[0], backup: results[1] } : { skipped: true };
}

let syncTimer = null;
/**
 * Starts non-blocking background auto-discovery (5s after boot, then every 6h).
 */
function startAutoModelSync({ intervalMs = 6 * 60 * 60 * 1000, initialDelayMs = 5000 } = {}) {
  if (syncTimer || !getGeminiProjects().length) return;
  const bootTimer = setTimeout(() => {
    syncDiscoveredModelsInBackground();
  }, initialDelayMs);
  if (typeof bootTimer.unref === "function") bootTimer.unref();

  syncTimer = setInterval(() => {
    syncDiscoveredModelsInBackground();
  }, intervalMs);
  if (typeof syncTimer.unref === "function") syncTimer.unref();
}

module.exports = {
  ...routers.primary,
  executeWithModelRouter,
  syncDiscoveredModelsInBackground,
  startAutoModelSync,
  getNextMidnightLA,
  TIER_MODEL_POOLS,
};
