const groq = require("../../../config/groq");
const gemini = require("../../../config/gemini");
const { groqLimit, readLimit } = require("./providerLimits");

class InferenceError extends Error {
  constructor(kind, retryAfter = null, reason = null) {
    super(kind);
    this.kind = kind;
    this.retryAfter = retryAfter;
    this.reason = reason;
  }
}

// All providers receive the same listener history and role-scoped tools.
// Only inference is allowed here. No tool execution or implicit retries.
function chatPayload(candidate, input) {
  const tools = input.declarations.map(({ name, description, parameters }) => ({
    type: "function",
    function: {
      name, description,
      parameters: {
        ...parameters, type: "object",
        properties: Object.fromEntries(Object.entries(parameters.properties)
          .map(([key, field]) => [key, { ...field, type: field.type.toLowerCase() }])),
      },
    },
  }));
  return {
    model: candidate.model,
    // Leave room for reasoning and a complete JSON tool call.
    ...(candidate.provider === "groq" ? { max_completion_tokens: input.maxOutputTokens || 1024 } : { max_tokens: input.maxOutputTokens || 1024 }),
    ...(candidate.provider === "groq" && { reasoning_effort: "low", include_reasoning: false }),
    ...(candidate.provider === "openrouter" && {
      provider: {
        only: candidate.only, allow_fallbacks: false, require_parameters: true,
        data_collection: "deny", max_price: { prompt: 0, completion: 0, request: 0 },
      },
    }),
    messages: [
      { role: "system", content: input.system },
      ...input.history.map(({ role, parts }) => ({
        role: role === "model" ? "assistant" : "user",
        content: parts.map(part => part.text).join("\n"),
      })),
      { role: "user", content: input.prompt },
    ],
    ...(tools.length && { tools }),
  };
}

function parseChat(body) {
  const choice = body?.choices?.[0];
  if (choice?.message?.refusal || choice?.finish_reason === "content_filter") {
    throw new InferenceError("blocked");
  }
  if (!["stop", "tool_calls"].includes(choice?.finish_reason)) throw new InferenceError("invalid", null, "finish_reason");
  const calls = (choice.message?.tool_calls ?? []).map(({ function: fn }) => ({
    name: fn.name, args: typeof fn.arguments === "string" ? JSON.parse(fn.arguments) : fn.arguments,
  }));
  if (choice.finish_reason === "tool_calls" && !calls.length) throw new InferenceError("invalid", null, "empty_calls");
  return { calls, text: choice.message?.content };
}

function parseGemini(body) {
  const result = body?.candidates?.[0];
  if (body?.promptFeedback?.blockReason ||
      (result?.finishReason && !["STOP", "MAX_TOKENS", "MALFORMED_FUNCTION_CALL"].includes(result.finishReason))) {
    throw new InferenceError("blocked");
  }
  if (result?.finishReason !== "STOP") throw new InferenceError("invalid", null, "finish_reason");
  const parts = result.content.parts.filter(part => !part.thought);
  return {
    calls: parts.filter(part => part.functionCall).map(({ functionCall }) => ({
      name: functionCall.name, args: functionCall.args ?? {},
    })),
    text: parts.map(part => part.text || "").join(""),
  };
}

function logUsage(provider, status, body) {
  if (process.env.NODE_ENV !== "development") return;
  const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
  const usage = body?.usage;
  const meta = body?.usageMetadata;
  console.info("[AI tokens]", JSON.stringify({
    provider, status,
    input: count(meta?.promptTokenCount ?? usage?.prompt_tokens),
    output: count(meta?.candidatesTokenCount ?? usage?.completion_tokens),
    thoughts: count(meta?.thoughtsTokenCount ?? usage?.completion_tokens_details?.reasoning_tokens),
    total: count(meta?.totalTokenCount ?? usage?.total_tokens),
  }));
}

async function infer(candidate, input, signal) {
  const isGemini = candidate.provider === "gemini";
  const url = isGemini ? gemini.modelsUrl + "/" + candidate.model + ":generateContent"
    : candidate.provider === "groq" ? groq.endpoint : candidate.endpoint;
  const auth = isGemini ? { "x-goog-api-key": candidate.key } : { Authorization: "Bearer " + candidate.key };
  const payload = isGemini ? {
    generationConfig: { maxOutputTokens: input.maxOutputTokens || 2048 },
    systemInstruction: { parts: [{ text: input.system }] },
    contents: [...input.history, { role: "user", parts: [{ text: input.prompt }] }],
    ...(input.declarations.length && { tools: [{ functionDeclarations: input.declarations }] }),
  } : chatPayload(candidate, input);
  let response;
  try {
    response = await fetch(url, {
      method: "POST", redirect: "error", signal,
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    logUsage(candidate.provider, signal?.aborted ? "timeout" : "network");
    throw new InferenceError("unavailable", null, signal?.aborted ? "timeout" : "network");
  }
  if (!response.ok) {
    const status = response.status;
    logUsage(candidate.provider, status);
    const failure = kind => Object.assign(new InferenceError(kind), { httpStatus: status });
    if (status === 429) {
      const limit = await readLimit(response, candidate.provider, candidate.model);
      throw Object.assign(failure("limited"), limit);
    }
    if (status === 400 && candidate.provider === "groq") {
      const body = await response.json().catch(() => null);
      // Only malformed generated tool calls are retryable, never arbitrary
      // invalid requests or moderation refusals. Discard raw model output.
      if (body?.error?.code === "tool_use_failed") throw failure("invalid");
      throw failure("rejected");
    }
    await response.body?.cancel().catch(() => {});
    // A moderation rejection must not be retried through another provider.
    if (status === 403 && candidate.provider === "openrouter") throw failure("blocked");
    // A free endpoint with the requested privacy/tool constraints may be temporarily absent.
    if (status === 404 && candidate.provider === "openrouter") throw failure("unavailable");
    if ([401, 402, 403, 404].includes(status)) throw failure("disabled");
    if ([408, 500, 502, 503, 504].includes(status)) throw failure("unavailable");
    throw failure("rejected");
  }
  try {
    const body = await response.json();
    logUsage(candidate.provider, response.status, body);
    if (body?.error?.code === 403) throw new InferenceError("blocked");
    const plan = isGemini ? parseGemini(body) : parseChat(body);
    const tokens = isGemini ? body.usageMetadata?.promptTokenCount : body.usage?.prompt_tokens;
    if (Number.isSafeInteger(tokens) && tokens > 0) plan.promptTokens = tokens;
    if (candidate.provider === "groq") plan.limit = groqLimit(response.headers, plan.promptTokens);
    return plan;
  } catch (error) {
    if (error instanceof InferenceError) throw error;
    throw new InferenceError("invalid", null, error instanceof SyntaxError ? "json" : "structure");
  }
}

module.exports = { infer, InferenceError };
