// Only reviewed endpoints can enter the pool. Never accept a URL or model
// from the client. An API token alone does not opt an account into routing.
function freeTextProviders(env = process.env) {
  const options = [];
  const account = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (/^[a-f0-9]{32}$/i.test(account || "")) {
    options.push({
      provider: "cloudflare",
      model: "@cf/openai/gpt-oss-20b",
      endpoint: `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
      key: env.CLOUDFLARE_API_TOKEN?.trim(),
      tier: env.CLOUDFLARE_QUOTA_TIER,
    });
  }
  const only = env.OPENROUTER_ALLOWED_PROVIDERS?.split(",").map(s => s.trim()).filter(Boolean);
  if (only?.length && only.every(slug => /^[a-z0-9][a-z0-9._/-]*$/i.test(slug))) {
    const approved = {
      provider: "openrouter",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      key: env.OPENROUTER_API_KEY?.trim(),
      tier: env.OPENROUTER_QUOTA_TIER,
      only,
    };
    options.push({ ...approved, model: "google/gemma-4-31b-it:free" },
      { ...approved, model: "openai/gpt-oss-20b:free" });
  }
  return options;
}

module.exports = { freeTextProviders };
