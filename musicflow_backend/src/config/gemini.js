const service = "generativelanguage.googleapis.com";

// Keep secrets out of cache keys, filenames and logs.
const primary = {
  id: "primary",
  get apiKey() { return process.env.GEMINI_API_KEY?.trim(); },
  get number() { return process.env.GEMINI_PROJECT_NUMBER?.trim(); },
};
const backup = {
  id: "backup",
  get apiKey() { return process.env.GEMINI_API_KEY_PRO?.trim(); },
  get number() { return process.env.GEMINI_PROJECT_NUMBER_PRO?.trim(); },
};

function getGeminiProjects() {
  const projects = primary.apiKey ? [primary] : [];
  if (backup.apiKey && backup.apiKey !== primary.apiKey &&
      (!primary.apiKey || !backup.number || primary.number !== backup.number)) {
    projects.push(backup);
  }
  return projects;
}

module.exports = {
  primary,
  backup,
  getGeminiProjects,
  embeddingUrl: (model) => `https://${service}/v1beta/${model}:embedContent`,
  modelsUrl: `https://${service}/v1beta/models`,
  quotaUrl: (project) =>
    `https://serviceusage.googleapis.com/v1beta1/projects/${project}/services/${service}/consumerQuotaMetrics`,
  quotaScope: "https://www.googleapis.com/auth/cloud-platform.read-only",
};
