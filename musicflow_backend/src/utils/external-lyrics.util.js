/**
 * external-lyrics.util.js
 * Waterfall external lyrics fetcher for Artist Draft auto-fill:
 *   1. Primary: BetterLyrics / lrc.red (TTML with word-level timing)
 *   2. Fallback: LiriQo multi-provider aggregator (word/line/plain JSON)
 */

const LRC_RED_BASE_URL = process.env.LRC_RED_BASE_URL || "https://lrc.red";
const LRC_RED_USER_AGENT =
  process.env.LRC_RED_USER_AGENT || "MusicFlow/1.0 (https://github.com)";
const LIRIQO_API_URL =
  process.env.LIRIQO_API_URL || "https://api.liriqo-alfarrizi.my.id/v1/lyrics";
const FETCH_TIMEOUT_MS = 8000;

const VIDEO_NOISE_REGEX =
  /\s*[\(\[]\s*(official\s*(music\s*)?(video|mv|audio|visualizer)|lyrics?\s*video|hd|4k|mv)\s*[\)\]]/gi;

function stripTitleNoise(title) {
  return String(title || "")
    .replace(VIDEO_NOISE_REGEX, "")
    .replace(/\s+/g, " ")
    .trim();
}

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function formatLrcTimestamp(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  const centis = Math.floor((total % 1) * 100);
  return `[${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}]`;
}

function linesToLrc(syncedLines) {
  return (syncedLines || [])
    .map((line) => `${formatLrcTimestamp(line.startTime)} ${line.text}`)
    .join("\n");
}

function parseTtmlTime(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?s$/i.test(s)) {
    return Number(parseFloat(s).toFixed(3));
  }
  const parts = s.split(":").map(Number);
  if (parts.some(Number.isNaN)) return null;
  if (parts.length === 3) {
    return Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(3));
  }
  if (parts.length === 2) {
    return Number((parts[0] * 60 + parts[1]).toFixed(3));
  }
  if (parts.length === 1) {
    return Number(parts[0].toFixed(3));
  }
  return null;
}

function parseAttributes(attrString) {
  const attrs = {};
  const regex = /([a-zA-Z0-9:_-]+)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1]] = match[2];
  }
  return attrs;
}

/**
 * Parse BetterLyrics / Apple Music TTML into MusicFlow's syncedLines & LRC format.
 */
function parseTtmlLyrics(ttml) {
  const xml = String(ttml || "");
  if (!xml.includes("<p")) {
    return null;
  }

  const syncedLines = [];
  const plainLines = [];
  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let pMatch;

  while ((pMatch = pRegex.exec(xml)) !== null) {
    const pAttrs = parseAttributes(pMatch[1]);
    const inner = pMatch[2];
    const lineStart = parseTtmlTime(pAttrs.begin);
    const lineEnd = parseTtmlTime(pAttrs.end);

    const words = [];
    const spanRegex = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
    let spanMatch;

    while ((spanMatch = spanRegex.exec(inner)) !== null) {
      const sAttrs = parseAttributes(spanMatch[1]);
      // Skip non-lyric role annotations if present (e.g. translations/transliterations)
      if (sAttrs["ttm:role"] === "x-translation" || sAttrs["ttm:role"] === "x-roman") {
        continue;
      }
      const wordText = decodeXmlEntities(spanMatch[2].replace(/<[^>]+>/g, "")).trim();
      const wStart = parseTtmlTime(sAttrs.begin);
      const wEnd = parseTtmlTime(sAttrs.end);
      if (wordText && wStart !== null && wEnd !== null) {
        words.push({ text: wordText, startTime: wStart, endTime: wEnd });
      }
    }

    const lineText =
      words.length > 0
        ? words.map((w) => w.text).join(" ")
        : decodeXmlEntities(inner.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

    if (!lineText) continue;

    plainLines.push(lineText);

    const resolvedStart = lineStart !== null ? lineStart : words[0]?.startTime ?? null;
    if (resolvedStart !== null) {
      const resolvedEnd =
        lineEnd !== null ? lineEnd : words[words.length - 1]?.endTime ?? Number((resolvedStart + 3).toFixed(3));
      syncedLines.push({
        startTime: resolvedStart,
        endTime: resolvedEnd,
        text: lineText,
        words,
      });
    }
  }

  if (plainLines.length === 0) return null;

  if (syncedLines.length > 0) {
    syncedLines.sort((a, b) => a.startTime - b.startTime);
    return {
      lyricsType: "synced",
      plainLyrics: plainLines.join("\n"),
      lrcData: linesToLrc(syncedLines),
      syncedLines,
      syncLevel: syncedLines.some((l) => l.words.length > 0) ? "word" : "line",
    };
  }

  return {
    lyricsType: "plain",
    plainLyrics: plainLines.join("\n"),
    lrcData: "",
    syncedLines: [],
    syncLevel: "plain",
  };
}

/**
 * Normalize LiriQo /v1/lyrics JSON response into MusicFlow's syncedLines & LRC format.
 */
function normalizeLiriqoResponse(json) {
  const primary = json?.primary;
  if (!primary) return null;

  if (Array.isArray(primary.timed) && primary.timed.length > 0) {
    const syncedLines = primary.timed
      .map((item) => {
        const text = String(item.text || "").trim();
        const startTime = typeof item.start === "number" ? Number((item.start / 1000).toFixed(3)) : null;
        if (!text || startTime === null) return null;

        const endTime =
          typeof item.end === "number"
            ? Number((item.end / 1000).toFixed(3))
            : Number((startTime + 3).toFixed(3));

        const words = Array.isArray(item.words)
          ? item.words
              .map((w) => {
                const wText = String(w.text || "").trim();
                const wStart = typeof w.start === "number" ? Number((w.start / 1000).toFixed(3)) : null;
                const wEnd = typeof w.end === "number" ? Number((w.end / 1000).toFixed(3)) : null;
                if (!wText || wStart === null || wEnd === null) return null;
                return { text: wText, startTime: wStart, endTime: wEnd };
              })
              .filter(Boolean)
          : [];

        return { startTime, endTime, text, words };
      })
      .filter(Boolean);

    if (syncedLines.length > 0) {
      const plainLyrics =
        String(primary.plain || "").trim() || syncedLines.map((l) => l.text).join("\n");
      return {
        lyricsType: "synced",
        plainLyrics,
        lrcData: linesToLrc(syncedLines),
        syncedLines,
        providerDuration: typeof primary.duration === "number" ? primary.duration : null,
        providerName: primary.provider || "liriqo",
        syncLevel: primary.syncLevel || (syncedLines.some((l) => l.words.length > 0) ? "word" : "line"),
      };
    }
  }

  const plainText = String(primary.plain || "").trim();
  if (plainText) {
    return {
      lyricsType: "plain",
      plainLyrics: plainText,
      lrcData: "",
      syncedLines: [],
      providerDuration: typeof primary.duration === "number" ? primary.duration : null,
      providerName: primary.provider || "liriqo",
      syncLevel: "plain",
    };
  }

  return null;
}

function normalizeMatchText(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickBestLrcRedHit(hits, title, artist, duration) {
  if (!Array.isArray(hits) || hits.length === 0) return null;

  const normTitle = normalizeMatchText(title);
  const normArtist = normalizeMatchText(artist);

  let bestHit = null;
  let bestScore = -Infinity;

  for (const hit of hits) {
    if (!hit?.isrc) continue;
    const hTitle = normalizeMatchText(hit.title);
    const hArtist = normalizeMatchText(hit.artist);

    let score = 0;
    if (hTitle === normTitle) score += 50;
    else if (hTitle.includes(normTitle) || normTitle.includes(hTitle)) score += 20;

    if (hArtist === normArtist) score += 30;
    else if (hArtist.includes(normArtist) || normArtist.includes(hArtist)) score += 15;

    if (typeof duration === "number" && duration > 0 && typeof hit.duration === "number" && hit.duration > 0) {
      const diff = Math.abs(duration - hit.duration);
      score -= Math.min(diff, 60);
    }

    if (score > bestScore) {
      bestScore = score;
      bestHit = hit;
    }
  }

  return bestHit;
}

async function fetchFromLrcRed(title, artist, duration) {
  const headers = {
    "User-Agent": LRC_RED_USER_AGENT,
    Accept: "application/json",
  };
  const q = `${title} ${artist}`.trim();
  const searchRes = await fetch(
    `${LRC_RED_BASE_URL}/search.json?q=${encodeURIComponent(q)}`,
    { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
  );
  if (!searchRes.ok) return null;

  const searchJson = await searchRes.json();
  const bestHit = pickBestLrcRedHit(searchJson?.hits, title, artist, duration);
  if (!bestHit?.isrc) return null;

  const ttmlRes = await fetch(
    `${LRC_RED_BASE_URL}/s/${encodeURIComponent(bestHit.isrc)}.ttml`,
    {
      headers: { "User-Agent": LRC_RED_USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }
  );
  if (!ttmlRes.ok) return null;

  const ttmlXml = await ttmlRes.text();
  const parsed = parseTtmlLyrics(ttmlXml);
  if (!parsed) return null;

  return {
    source: "lrc_red",
    providerName: `lrc.red (${bestHit.isrc})`,
    providerDuration: typeof bestHit.duration === "number" ? bestHit.duration : null,
    ...parsed,
  };
}

async function fetchFromLiriqo(title, artist) {
  const params = new URLSearchParams({ title, artist });
  const res = await fetch(`${LIRIQO_API_URL}?${params.toString()}`, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const normalized = normalizeLiriqoResponse(data);
  if (!normalized) return null;
  return {
    source: "liriqo",
    ...normalized,
  };
}

/**
 * Fetch lyrics using Primary (lrc.red direct) -> Fallback (LiriQo).
 */
async function fetchExternalLyrics({ title, artist, duration = null }) {
  const cleanTitle = stripTitleNoise(title);
  const cleanArtist = String(artist || "").trim();

  if (!cleanTitle || !cleanArtist) {
    return null;
  }

  let result = null;
  try {
    result = await fetchFromLrcRed(cleanTitle, cleanArtist, duration);
  } catch (err) {
    console.warn(`[ExternalLyrics] lrc.red failed: ${err.message}`);
  }

  if (!result) {
    try {
      result = await fetchFromLiriqo(cleanTitle, cleanArtist);
    } catch (err) {
      console.warn(`[ExternalLyrics] LiriQo fallback failed: ${err.message}`);
    }
  }

  if (!result) return null;

  let durationWarning = null;
  if (
    typeof duration === "number" &&
    duration > 0 &&
    typeof result.providerDuration === "number" &&
    result.providerDuration > 0
  ) {
    const diff = Math.abs(duration - result.providerDuration);
    if (diff > 8) {
      durationWarning = `Thời lượng bản gốc (${Math.round(duration)}s) lệch ${Math.round(diff)}s so với nguồn ngoài (${Math.round(result.providerDuration)}s). Vui lòng nghe thử trước khi xuất bản.`;
    }
  }

  return {
    ...result,
    durationWarning,
  };
}

module.exports = {
  stripTitleNoise,
  parseTtmlTime,
  parseTtmlLyrics,
  normalizeLiriqoResponse,
  linesToLrc,
  fetchExternalLyrics,
};
