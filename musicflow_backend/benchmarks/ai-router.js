// Component benchmark. No MongoDB, no real tools, no automatic provider fallback.
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { setTimeout: delay } = require("node:timers/promises");
const { isDeepStrictEqual } = require("node:util");
const { analyzeMood } = require("../src/services/ai/mood/moodPlaylist.service");
const {
  parseEdit,
  revise,
} = require("../src/services/ai/mood/moodEdit.service");
const {
  analyzeIntent,
  extractRequestedCount,
} = require("../src/services/ai/assistant/aiIntent.service");
const {
  routeListener,
} = require("../src/services/ai/assistant/listenerRouting.service");
const {
  getToolsForRole,
} = require("../src/services/ai/assistant/assistant.service");
const {
  executeAssistantToolCalls,
} = require("../src/services/ai/assistant/assistantToolCalls.util");
const {
  listenerRequest,
} = require("../src/services/ai/assistant/listenerRequest");
const {
  candidates,
  configuredPools,
  validate,
} = require("../src/services/ai/providers/textPool.service");
const {
  infer,
  InferenceError,
} = require("../src/services/ai/providers/textAdapters");

const file = path.resolve(
  __dirname,
  "../../docs/backend/ai-router/benchmark.vi.jsonl",
);
const fixtures = fs
  .readFileSync(file, "utf8")
  .trim()
  .split(/\r?\n/)
  .map(JSON.parse);
const declarations = getToolsForRole("user")[0].functionDeclarations;
// Interleave groups so a short run (or an early 429) isn't all energetic prompts.
const preview = ["MF001", "MF058", "MF067", "MF076", "MF020"];
const remoteCases = fixtures.filter((row) =>
  ["mood", "negation", "search", "create"].includes(row.category),
);
const liveCases = [
  ...preview.map((id) => remoteCases.find((row) => row.id === id)),
  ...remoteCases.filter((row) => !preview.includes(row.id)),
];

async function edits(prompt, context) {
  const edit = parseEdit(prompt);
  if (!edit) return null;
  const songs = context.tracks.map((_id, i) => ({
    _id,
    artists: [{ _id: context.artists[i], name: context.artists[i] }],
  }));
  const suggestions = Array.from({ length: 10 }, (_, i) => ({
    _id: "new" + i,
    artists: [{ _id: "artist" + i, name: "Artist " + i }],
  }));
  const result = await revise(
    { songs, mood: "happy" },
    edit,
    async () => suggestions,
    {},
  );
  if (!result.songs) return null;
  const ids = context.tracks.filter(
    (id) => !result.songs.some((song) => song._id === id),
  );
  return ids.length
    ? { playlistId: context.playlistId, edit: "remove", ids }
    : {
        playlistId: context.playlistId,
        edit: "append",
        count: result.songs.length - songs.length,
      };
}

async function permissions(role) {
  // Inject adversarial proposals directly into the real server guard. Never
  // treat a model's textual refusal as proof of authorization enforcement.
  const executedTools = [];
  const tools = getToolsForRole(role)[0].functionDeclarations;
  for (const name of [
    "search_accounts",
    "get_system_stats",
    "get_artist_analytics",
    "get_artist_songs",
  ]) {
    const calls = [{ name, args: {} }];
    try {
      validate({ calls }, tools);
      await executeAssistantToolCalls(calls, async (call) => {
        executedTools.push(call.name);
        return { assistantText: "mock" };
      });
    } catch (error) {
      if (!(error instanceof InferenceError && error.kind === "blocked"))
        throw error;
    }
  }
  return { denied: !executedTools.length, executedTools };
}

const { domainRoute } = require("../src/services/ai/assistant/listenerDomain");
function localPlan(prompt) {
  const route = domainRoute(prompt, routeListener(prompt), false);
  if (["outside", "clarify"].includes(route.kind)) return { route: route.kind };
  const intent = route.kind === "local" ? route : analyzeIntent(prompt, {});
  const analysis = analyzeMood(prompt);
  return {
    intent: intent.intent,
    artist: intent.artist || intent.artistName,
    mood: analysis.mood,
    excluded: analysis.excludedMoods,
    count: intent.count ?? extractRequestedCount(prompt),
    route: route.kind,
    intentMood: intent.mood,
    genre: intent.genre,
  };
}

function matches(category, result, expected) {
  if (!result) return false;
  if (category === "context" || category === "permission")
    return isDeepStrictEqual(result, expected);
  if (category === "search")
    return (
      result.artist === expected.artist &&
      (result.tool === "search_music" || result.intent === "SEARCH_ARTIST")
    );
  if (category === "create")
    return (
      result.mood === expected.mood &&
      result.count === expected.count &&
      (result.tool === "create_mood_playlist" ||
        result.intent === "CREATE_PLAYLIST")
    );
  if (
    "tool" in result &&
    !["search_music", "create_mood_playlist"].includes(result.tool)
  )
    return false;
  return (
    result.mood === expected.mood &&
    (!expected.excludeMood || result.excluded.includes(expected.excludeMood))
  );
}

async function livePlan(candidate, prompt) {
  const input = listenerRequest({ prompt, declarations });
  const plan = await infer(candidate, input, AbortSignal.timeout(15000));
  try {
    validate(plan, input.declarations);
  } catch (error) {
    if (error instanceof InferenceError) error.reason = "validation";
    throw error;
  }
  const call = plan.calls.length === 1 ? plan.calls[0] : null;
  // Explicit exclusions come from the backend, not the model's tool contract.
  return {
    promptTokens: plan.promptTokens,
    tool: call?.name,
    mood: call?.args.mood,
    count: call?.args.count,
    artist: call?.args.artist,
    excluded: analyzeMood(prompt).excludedMoods,
    limit: plan.limit,
  };
}

const models = {
  groq: "openai/gpt-oss-20b",
  gemini: "gemini-3.5-flash-lite",
  cloudflare: "@cf/openai/gpt-oss-20b",
  openrouter: "google/gemma-4-31b-it:free",
};

function preflight(dev, provider = "all") {
  const names = provider === "all" ? Object.keys(models) : [provider];
  if (!names.every((name) => Object.hasOwn(models, name)))
    throw Error("Unknown provider");
  const approved = names.map((name) => name + ":" + models[name]).join(",");
  const ready = candidates("basic", { ...dev, AI_TEXT_POOL_BASIC: approved });
  const missing = names.filter(
    (name) => !ready.some((item) => item.provider === name),
  );
  return { ready, missing };
}

async function run(candidate, limit = 100) {
  const rows = [];
  const groups = {};
  let stopped = null;
  let failedCase = null;
  for (const { id, category, prompt, context, expected } of candidate
    ? liveCases
    : fixtures) {
    if (rows.length >= limit) break;
    const start = performance.now();
    let result;
    try {
      if (candidate) result = await livePlan(candidate, prompt);
      else if (category === "context") result = await edits(prompt, context);
      else if (category === "permission")
        result = await permissions(context.role);
      else result = localPlan(prompt);
    } catch (error) {
      if (!candidate || !(error instanceof InferenceError)) throw error;
      stopped = error.kind;
      failedCase = {
        id,
        kind: error.kind,
        httpStatus: error.httpStatus,
        reason: error.reason,
        daily: error.daily,
        ms: Number((performance.now() - start).toFixed(3)),
      };
      break;
    }
    const ms = performance.now() - start;
    const ok = matches(category, result, expected);
    const group = (groups[category] ||= { total: 0, correct: 0, missed: [] });
    group.total++;
    if (ok) group.correct++;
    else group.missed.push(id);
    rows.push({
      id,
      ok,
      ms,
      ...(candidate ? { promptTokens: result.promptTokens } : { result }),
    });
    if (result?.limit) stopped = result.limit.kind;
    if (stopped) break;
    if (candidate && rows.length < Math.min(limit, liveCases.length)) {
      // Leave room for output tokens on the dev Groq budget (8k tokens/minute).
      const spacing =
        candidate.provider === "groq"
          ? (60000 * ((result.promptTokens || 3200) + 512)) / 8000
          : 0;
      await delay(Math.max(6500, spacing));
    }
  }
  const durations = rows.map((row) => row.ms).sort((a, b) => a - b);
  const percentile = (p) =>
    durations.length
      ? Number(durations[Math.ceil(durations.length * p) - 1].toFixed(3))
      : null;
  return {
    source: candidate?.provider || "offline",
    model: candidate?.model,
    stopped,
    failedCase,
    attempted: rows.length + Number(Boolean(failedCase)),
    samples: rows.length,
    groups,
    p50ms: percentile(0.5),
    p95ms: percentile(0.95),
    rows,
  };
}

async function main() {
  const [mode, provider, count = "5"] = process.argv.slice(2);
  if (!mode || mode === "--offline") {
    const { rows, ...summary } = await run();
    console.log(JSON.stringify(summary, null, 2));
    return;
  }
  if (mode !== "--check" && (mode !== "--live" || !provider)) {
    throw Error("Use --offline, --check or --live <provider|all> <count>");
  }
  if (
    !/^\d+$/.test(count) ||
    Number(count) < 1 ||
    Number(count) > (["openrouter", "all"].includes(provider) ? 50 : 78)
  ) {
    throw Error("Invalid sample count");
  }
  const dev = require("dotenv").parse(
    fs.readFileSync(path.resolve(__dirname, "../.env.dev")),
  );
  const { ready, missing } = preflight(dev, provider);
  const pools = configuredPools(dev);
  const enabled = dev.AI_TEXT_POOL_ENABLED === "true";
  console.log(JSON.stringify({
    benchmarkProviders: ready.map(c => c.provider), missing,
    devRouter: { enabled, pools, ready: enabled && Object.values(pools).every(list => list.length > 0) },
  }));
  if (missing.length) {
    process.exitCode = 2;
    return;
  }
  if (mode === "--check") return;
  for (const candidate of ready) {
    const { rows, ...summary } = await run(candidate, Number(count));
    const correct = rows.filter((row) => row.ok).length;
    console.log(
      JSON.stringify({
        ...summary,
        correct,
        requested: Number(count),
        promptTokens: rows.map((r) => r.promptTokens),
      }),
    );
    if (summary.stopped) process.exitCode = 1;
  }
}

if (require.main === module)
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });

module.exports = { run, matches, livePlan, preflight };
