const { infer, InferenceError } = require("./textAdapters");
const { MAX_ASSISTANT_TOOL_CALLS } = require("../assistant/assistantToolCalls.util");
const groq = require("../../../config/groq");
const { freeTextProviders } = require("../../../config/freeTextProviders");

// Opt-in per tier. A configured endpoint must have been checked for free usage
// and permission to process listener data by the deployment operator.
function candidates(tier, env = process.env) {
  if (!["basic", "plus", "premium"].includes(tier)) return [];
  const approved = (env["AI_TEXT_POOL_" + tier.toUpperCase()] || "").split(",");
  const options = [
    { provider: "groq", model: groq.model, key: env.GROQ_API_KEY?.trim(), tier: env.GROQ_QUOTA_TIER },
    { provider: "gemini", model: "gemini-3.5-flash-lite", key: env.GEMINI_API_KEY?.trim(), tier: env.GEMINI_QUOTA_TIER },
    ...freeTextProviders(env),
  ];
  return [...new Set(approved.map(value => value.trim()))]
    .map(id => options.find(c => id === c.provider + ":" + c.model && c.key && c.tier === "free"))
    .filter(Boolean)
    .filter((item, index, list) => list.findIndex(c => c.provider === item.provider) === index);
}

function validate(plan, declarations) {
  if (!plan.calls.length) {
    if (typeof plan.text !== "string" || !plan.text.trim()) throw new InferenceError("invalid");
    return;
  }
  if (plan.calls.length > MAX_ASSISTANT_TOOL_CALLS) throw new InferenceError("invalid");
  // Even search/image handlers can resolve to a playlist for a playlist prompt.
  // Never accept a batch with several potentially mutating operations.
  let writes = 0;
  for (const { name, args } of plan.calls) {
    const schema = declarations.find(tool => tool.name === name)?.parameters;
    if (!schema) throw new InferenceError("blocked");
    if (!args || typeof args !== "object" || Array.isArray(args) ||
        schema.required?.some(key => !Object.hasOwn(args, key))) throw new InferenceError("invalid");
    for (const [key, value] of Object.entries(args)) {
      const field = schema.properties[key];
      if (!Object.hasOwn(schema.properties, key) || typeof value !== field.type.toLowerCase() ||
          (field.enum && !field.enum.includes(value)) ||
          (typeof value === "string" && (!value.trim() || value.length > 4096)) ||
          (typeof value === "number" && (!Number.isSafeInteger(value) || value < 1 || (key === "count" && value > 20)))) {
        throw new InferenceError("invalid");
      }
    }
    if (name === "open_route" && !args.route.startsWith("/client/")) throw new InferenceError("blocked");
    if (["generate_image", "create_mood_playlist", "search_music", "play_song"].includes(name)) {
      if (++writes > 1) throw new InferenceError("invalid");
    }
  }
}

const { createQuota, sharedQuota } = require("./textQuota.service");

function configuredPools(env = process.env) {
  return Object.fromEntries(["basic", "plus", "premium"].map(tier =>
    [tier, candidates(tier, env).map(c => c.provider)]));
}

function createTextPool({ now = Date.now, request = infer, quota = createQuota({ now }) } = {}) {
  async function run(tier, input, deadline = now() + 20000) {
    const remaining = candidates(tier);
    // One attempt per approved provider, always sequential and within the same deadline.
    while (remaining.length && now() < deadline) {
      const ticket = await quota.reserve(tier, remaining.map(c => c.provider), deadline)
        .catch(() => {
          console.warn("AI quota reservation unavailable, skipping external text inference");
          return null;
        });
      if (!ticket || now() >= deadline) break;
      const index = remaining.findIndex(c => c.provider === ticket.provider);
      const [candidate] = remaining.splice(index, 1);
      let plan;
      let failure = null;
      try {
        const slice = Math.floor((deadline - now()) / (remaining.length + 1));
        const signal = AbortSignal.timeout(Math.max(1, Math.min(15000, slice)));
        plan = await request(candidate, input, signal);
        if (signal.aborted || now() >= deadline) throw new InferenceError("unavailable");
        validate(plan, input.declarations);
      } catch (error) {
        failure = error;
      }
      // Never replay a successful inference because a quota write failed.
      await quota.finish(ticket, failure || plan?.limit).catch(() => console.warn("AI quota update unavailable"));
      if (!failure) return { ...plan, modelName: candidate.model };
      if (!(failure instanceof InferenceError) ||
          !["limited", "disabled", "invalid", "unavailable"].includes(failure.kind)) throw failure;
    }
    throw new InferenceError("exhausted");
  }
  return { run };
}

module.exports = {
  createTextPool, listenerPool: createTextPool({ quota: sharedQuota }), InferenceError,
  candidates, validate, configuredPools,
};
