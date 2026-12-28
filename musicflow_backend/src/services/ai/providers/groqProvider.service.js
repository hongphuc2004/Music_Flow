const { endpoint, model } = require("../../../config/groq");

const { sharedQuota } = require("./textQuota.service");
const { groqLimit, readLimit } = require("./providerLimits");

let retryAt = 0;

async function chatCompletion({ messages }) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return { success: false, errorType: "not_configured" };
  const shared = process.env.AI_TEXT_POOL_ENABLED === "true";
  const ticket = shared ? await sharedQuota.reserve(null, ["groq"]).catch(() => null) : null;
  if (shared ? !ticket : Date.now() < retryAt) return { success: false, errorType: "cooldown" };
  let outcome = null;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
      body: JSON.stringify({
        model, messages, reasoning_effort: "low", include_reasoning: false,
        response_format: { type: "json_object" }, max_completion_tokens: 768,
        temperature: 0.1,
      }),
      signal: AbortSignal.timeout(1800),
    });
    if (!response.ok) {
      if (ticket) {
        outcome = response.status === 429 ? await readLimit(response, "groq", model)
          : { kind: response.status >= 500 ? "unavailable" : "rejected" };
      } else if (response.status === 429) {
        const seconds = Number(response.headers.get("retry-after")) || 60;
        retryAt = Date.now() + Math.max(1, seconds) * 1000;
      } else if ([401, 402, 403].includes(response.status)) {
        retryAt = Date.now() + 300000;
      }
      return { success: false, errorType: "http_" + response.status };
    }
    if (ticket) outcome = groqLimit(response.headers);
    const body = await response.json();
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      return { success: false, errorType: "empty_response" };
    }
    return { success: true, data: { content, usage: body.usage } };
  } catch (err) {
    outcome = { kind: "unavailable" };
    return { success: false, errorType: err.name === "TimeoutError" ? "timeout" : "request_failed" };
  } finally {
    if (ticket) await sharedQuota.finish(ticket, outcome).catch(() => console.warn("AI quota update unavailable"));
  }
}

module.exports = { chatCompletion, model };
