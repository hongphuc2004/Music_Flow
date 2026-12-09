const axios = require("axios");

const normalizeYoutubeStats = (item, fetchedAt = new Date()) => {
  const toCount = (value) => {
    if (value === undefined || value === null || value === "") return null;
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  };
  const viewCount = toCount(item?.statistics?.viewCount);
  if (viewCount === null) return null;

  return {
    viewCount,
    likeCount: toCount(item.statistics.likeCount),
    commentCount: toCount(item.statistics.commentCount),
    fetchedAt,
  };
};

const fetchYoutubeStats = async (videoIds, apiKey, timeoutMs = 12000) => {
  const statsByVideoId = new Map();
  if (!apiKey || !Array.isArray(videoIds) || videoIds.length === 0) {
    return statsByVideoId;
  }

  const batchSize = 50;
  for (let offset = 0; offset < videoIds.length; offset += batchSize) {
    const ids = videoIds.slice(offset, offset + batchSize);
    const response = await axios.get("https://www.googleapis.com/youtube/v3/videos", {
      params: {
        part: "statistics",
        id: ids.join(","),
        key: apiKey,
      },
      timeout: timeoutMs,
    });

    const fetchedAt = new Date();
    for (const item of response.data?.items || []) {
      const youtubeStats = normalizeYoutubeStats(item, fetchedAt);
      if (youtubeStats) statsByVideoId.set(item.id, youtubeStats);
    }
  }

  return statsByVideoId;
};

const fetchSingleYoutubeStats = async (videoId, apiKey = process.env.YOUTUBE_API_KEY) => {
  if (!videoId || !apiKey) return null;
  try {
    const statsByVideoId = await fetchYoutubeStats([videoId], apiKey, 5000);
    return statsByVideoId.get(videoId) || null;
  } catch (error) {
    console.warn(`Fetch YouTube stats failed for ${videoId}:`, error.message);
    return null;
  }
};

module.exports = {
  normalizeYoutubeStats,
  fetchYoutubeStats,
  fetchSingleYoutubeStats,
};
