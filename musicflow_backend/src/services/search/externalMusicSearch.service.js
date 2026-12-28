const axios = require("axios");
const { normalizeText } = require("../../utils/string.util");

const SEARCH_TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 30 * 60 * 1000;
const NEGATIVE_CACHE_TTL_MS = 2 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
const externalLinkCache = new Map();
let spotifyToken = null;
let spotifyTokenExpiresAt = 0;

function buildExternalMusicSearchLinks(query, artist = "") {
  const searchTerms = [query, artist]
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(" ")
    .slice(0, 200);

  if (!searchTerms) return [];

  const encodedQuery = encodeURIComponent(searchTerms);
  return [
    {
      provider: "youtube_music",
      platformName: "YouTube Music",
      label: "Tìm trên YouTube Music",
      url: `https://music.youtube.com/search?q=${encodedQuery}`,
      isDirectMatch: false,
    },
    {
      provider: "spotify",
      platformName: "Spotify",
      label: "Tìm trên Spotify",
      url: `https://open.spotify.com/search/${encodedQuery}`,
      isDirectMatch: false,
    },
  ];
}

function isAllowedHttpsUrl(value, hostnames) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && hostnames.includes(url.hostname);
  } catch {
    return false;
  }
}

function matchesArtist(candidateArtist, requestedArtist) {
  if (!requestedArtist) return true;
  const candidate = normalizeText(candidateArtist || "");
  const requested = normalizeText(requestedArtist);
  return Boolean(candidate && requested && (` ${candidate} `).includes(` ${requested} `));
}

function isExactTrackTitle(candidateTitle, requestedTitle) {
  const candidate = normalizeText(candidateTitle || "");
  const requested = normalizeText(requestedTitle || "");
  return Boolean(candidate && requested && candidate === requested);
}

function hasMultipleArtists(items, getArtistNames) {
  const artists = new Set(
    items.flatMap(getArtistNames)
      .map((artist) => normalizeText(artist))
      .filter(Boolean)
  );
  return artists.size > 1;
}

function normalizeYoutubeTitle(value, artist = "") {
  let title = String(value || "")
    .replace(/\([^)]*(official|lyric|audio|music video|\bmv\b)[^)]*\)/gi, " ")
    .replace(/\[[^\]]*(official|lyric|audio|music video|\bmv\b)[^\]]*\]/gi, " ")
    .replace(/(?:\s*[|:–—-]\s*|\s+)(?:official\s+(?:music\s+)?video|official\s+audio|official\s+mv|music\s+video|lyrics?\s+video|lyrics?|audio|mv)\s*$/i, " ")
    .replace(/^(?:official\s+(?:music\s+)?video|official\s+audio|official\s+mv|music\s+video|lyrics?\s+video|lyrics?|audio|mv)\s*[|:–—-]\s*/i, " ")
    .replace(/[|:–—]/g, " ");
  let normalized = normalizeText(title);
  const targetArtist = normalizeText(artist);

  if (targetArtist && normalized.startsWith(`${targetArtist} `)) {
    normalized = normalized.slice(targetArtist.length).trim();
  }
  if (targetArtist && normalized.endsWith(` ${targetArtist}`)) {
    normalized = normalized.slice(0, -targetArtist.length).trim();
  }
  return normalized.replace(/^[\s&-]+|[\s&-]+$/g, "");
}

function createDirectLink({ provider, platformName, label, url, title, artist }) {
  return {
    provider,
    platformName,
    label,
    url,
    title,
    artist,
    isDirectMatch: true,
  };
}

function selectAppleMusicTrack(results = [], title, artist = "") {
  const tracks = results.filter((item) =>
    item.kind === "song" &&
    isExactTrackTitle(item.trackName, title) &&
    matchesArtist(item.artistName, artist) &&
    isAllowedHttpsUrl(item.trackViewUrl, ["music.apple.com", "itunes.apple.com"])
  );
  if (!artist && hasMultipleArtists(tracks, (item) => [item.artistName])) return null;
  const track = tracks[0];
  if (!track) return null;

  return createDirectLink({
    provider: "apple_music",
    platformName: "Apple Music",
    label: "Mở trên Apple Music",
    url: track.trackViewUrl,
    title: track.trackName,
    artist: track.artistName,
  });
}

function selectSpotifyTrack(tracks = [], title, artist = "") {
  const matches = tracks.filter((item) => {
    const artists = Array.isArray(item.artists) ? item.artists : [];
    return isExactTrackTitle(item.name, title) &&
      (!artist || artists.some((itemArtist) => matchesArtist(itemArtist.name, artist))) &&
      isAllowedHttpsUrl(item.external_urls?.spotify, ["open.spotify.com"]);
  });
  if (!artist && hasMultipleArtists(matches, (item) => (item.artists || []).map((artistItem) => artistItem.name))) return null;
  const track = matches[0];
  if (!track) return null;

  return createDirectLink({
    provider: "spotify",
    platformName: "Spotify",
    label: "Mở bài hát trên Spotify",
    url: track.external_urls.spotify,
    title: track.name,
    artist: (track.artists || []).map((item) => item.name).filter(Boolean).join(", "),
  });
}

function selectYoutubeVideo(items = [], title, artist = "") {
  const matches = items.filter((item) => {
    const videoId = item.id?.videoId;
    const snippet = item.snippet || {};
    const titleMatches = normalizeYoutubeTitle(snippet.title, artist) === normalizeText(title);
    const artistMatches = !artist ||
      matchesArtist(snippet.channelTitle, artist) ||
      matchesArtist(snippet.title, artist);
    return /^[a-zA-Z0-9_-]{11}$/.test(videoId || "") && titleMatches && artistMatches;
  });
  if (!artist && hasMultipleArtists(matches, (item) => [item.snippet?.channelTitle])) return null;
  const video = matches[0];
  if (!video) return null;

  return createDirectLink({
    provider: "youtube",
    platformName: "YouTube",
    label: "Mở bài hát trên YouTube",
    url: `https://www.youtube.com/watch?v=${video.id.videoId}`,
    title: video.snippet.title,
    artist: video.snippet.channelTitle || "",
  });
}

async function searchAppleMusic(title, artist) {
  const response = await axios.get("https://itunes.apple.com/search", {
    params: {
      term: [title, artist].filter(Boolean).join(" ").slice(0, 200),
      entity: "song",
      country: "VN",
      limit: 10,
    },
    timeout: SEARCH_TIMEOUT_MS,
  });
  return selectAppleMusicTrack(response.data?.results || [], title, artist);
}

async function getSpotifyAccessToken() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;
  if (spotifyToken && spotifyTokenExpiresAt > Date.now()) return spotifyToken;

  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await axios.post(
    "https://accounts.spotify.com/api/token",
    new URLSearchParams({ grant_type: "client_credentials" }).toString(),
    {
      headers: {
        Authorization: `Basic ${credentials}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      timeout: SEARCH_TIMEOUT_MS,
    }
  );

  spotifyToken = response.data?.access_token || null;
  spotifyTokenExpiresAt = Date.now() + Math.max(0, Number(response.data?.expires_in || 0) - 60) * 1000;
  return spotifyToken;
}

async function searchSpotify(title, artist) {
  const token = await getSpotifyAccessToken();
  if (!token) return null;

  const response = await axios.get("https://api.spotify.com/v1/search", {
    headers: { Authorization: `Bearer ${token}` },
    params: {
      q: [title, artist].filter(Boolean).join(" ").slice(0, 200),
      type: "track",
      limit: 10,
      market: "VN",
    },
    timeout: SEARCH_TIMEOUT_MS,
  });
  return selectSpotifyTrack(response.data?.tracks?.items || [], title, artist);
}

async function searchYoutube(title, artist) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return null;

  const response = await axios.get("https://www.googleapis.com/youtube/v3/search", {
    params: {
      key: apiKey,
      part: "snippet",
      type: "video",
      maxResults: 10,
      q: [title, artist].filter(Boolean).join(" ").slice(0, 200),
    },
    timeout: SEARCH_TIMEOUT_MS,
  });
  return selectYoutubeVideo(response.data?.items || [], title, artist);
}

function getCachedLinks(key) {
  const cached = externalLinkCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    externalLinkCache.delete(key);
    return null;
  }
  return cached.links;
}

function cacheLinks(key, links) {
  if (externalLinkCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = externalLinkCache.keys().next().value;
    if (oldestKey) externalLinkCache.delete(oldestKey);
  }
  const ttl = links.some((link) => link.isDirectMatch) ? CACHE_TTL_MS : NEGATIVE_CACHE_TTL_MS;
  externalLinkCache.set(key, { links, expiresAt: Date.now() + ttl });
}

async function findExternalMusicLinks(title, artist = "") {
  const cleanTitle = String(title || "").trim().slice(0, 200);
  const cleanArtist = String(artist || "").trim().slice(0, 100);
  if (!cleanTitle) return [];

  const cacheKey = normalizeText(`${cleanTitle} ${cleanArtist}`);
  const cachedLinks = getCachedLinks(cacheKey);
  if (cachedLinks) return cachedLinks;

  const providers = [
    ["Apple Music", () => searchAppleMusic(cleanTitle, cleanArtist)],
    ["Spotify", () => searchSpotify(cleanTitle, cleanArtist)],
    ["YouTube", () => searchYoutube(cleanTitle, cleanArtist)],
  ];
  const directLinks = (await Promise.all(providers.map(async ([provider, search]) => {
    try {
      return await search();
    } catch (error) {
      console.warn(`[External Music Search] ${provider} lookup failed: ${error.message}`);
      return null;
    }
  }))).filter(Boolean);

  const directProviders = new Set(directLinks.map((link) => link.provider));
  const fallbackLinks = buildExternalMusicSearchLinks(cleanTitle, cleanArtist)
    .filter((link) => {
      if (link.provider === "spotify" && directProviders.has("spotify")) return false;
      if (link.provider === "youtube_music" && directProviders.has("youtube")) return false;
      return true;
    });
  const links = [...directLinks, ...fallbackLinks];
  cacheLinks(cacheKey, links);
  return links;
}

module.exports = {
  buildExternalMusicSearchLinks,
  findExternalMusicLinks,
  isExactTrackTitle,
  normalizeYoutubeTitle,
  selectAppleMusicTrack,
  selectSpotifyTrack,
  selectYoutubeVideo,
};
