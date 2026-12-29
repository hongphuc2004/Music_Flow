const crypto = require("crypto");
const fs = require("fs");
const mm = require("music-metadata");
const { normalizeText } = require("./string.util");
const { toZingArtistSlug } = require("./artist.util");

/**
 * Compute SHA-256 hash of a file on disk using streaming.
 */
const computeFileSha256 = (filePath) =>
  new Promise((resolve, reject) => {
    if (!filePath) return resolve(null);
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", (err) => reject(err));
  });

const NOISE_PATTERN =
  /(\(|\[)\s*(official\s*(music\s*)?(mv|video|audio|lyric\s*video)?|lyrics?|audio|visualizer|hd|hq|4k|320kbps|128kbps|lossless|flac)\s*(\)|\])/gi;
const BARE_NOISE_PATTERN =
  /\b(official\s*(music\s*)?(video|mv|audio|lyric\s*video)|lyric\s*video|music\s*video|visualizer|320kbps|128kbps)\b/gi;
const CHAPTER_ALBUM_NOISE = /\b(chapter\s+\d+|album\s+.+|prod\.?\s+by\s+.+)$/i;
const CHANNEL_SUFFIX = /^(.*?)\s+(?:official(?: music)?|music(?: official)?|channel|records|entertainment)\s*$/i;
const same = (a, b) => Boolean(a && b && normalizeText(a) === normalizeText(b));

/**
 * Parse artist and song title from a raw audio filename.
 */
const parseSongFilename = (fileName = "", { dbArtists = [], tagTitle = "", tagArtist = "" } = {}) => {
  const withoutExt = String(fileName || "").replace(/\.[^.]+$/, "");
  const cleaned = withoutExt
    .replace(/^\d{1,3}\s*[-._]\s*/, "")
    .replace(NOISE_PATTERN, "")
    .replace(BARE_NOISE_PATTERN, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[-–—\s]+$/, "")
    .trim();

  const parts = cleaned.split(/\s+[-–—]\s+/);
  const channel = parts.length > 2 && parts.at(-1).match(CHANNEL_SUFFIX);
  if (channel) parts.pop();
  if (parts.length > 1) {
    const left = parts[0].replace(CHAPTER_ALBUM_NOISE, "").trim();
    const right = parts.slice(1).join(" - ").replace(CHAPTER_ALBUM_NOISE, "").trim();
    // Compare complete names on both sides. A short DB name inside a title
    // is not evidence that the title is an artist.
    const knownNames = new Set(dbArtists.map(a => normalizeText(a.name)));
    const evidence = (artist, title) => {
      const tokens = splitArtistTokens(artist);
      if (channel && tokens.some(name => same(name, channel[1]))) return 3;
      if (same(tagTitle, title) || splitArtistTokens(tagArtist).some(tag => tokens.some(name => same(name, tag)))) return 2;
      return tokens.some(name => knownNames.has(normalizeText(name))) ? 1 : 0;
    };
    return right && evidence(right, left) > evidence(left, right)
      ? { artistText: right, titleText: left }
      : { artistText: left, titleText: right || left };
  }
  return { artistText: "", titleText: cleaned.replace(CHAPTER_ALBUM_NOISE, "").trim() || cleaned };
};

/**
 * Split a combined artist string ("A, B feat. C & D") into individual names.
 */
const splitArtistTokens = (rawArtist = "") => {
  const tokens = String(rawArtist || "")
    .split(/,|&|\s+feat\.?\s+|\s+ft\.?\s+|\s+x\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(tokens)];
};

/**
 * Match extracted artist names against DB artists using accent-insensitive normalization.
 */
const matchArtistsInList = (tokens = [], dbArtists = []) => {
  const normalizedDb = dbArtists.map((a) => ({
    _id: String(a._id),
    name: String(a.name || "").trim(),
    norm: normalizeText(a.name || ""),
  }));

  const matchedMap = new Map();
  const unmatchedNames = [];

  for (const token of tokens) {
    const normToken = normalizeText(token);
    if (!normToken) continue;

    const hit = normalizedDb.find((a) => a.norm === normToken);

    if (hit) {
      matchedMap.set(hit._id, { _id: hit._id, name: hit.name });
    } else {
      unmatchedNames.push(token);
    }
  }

  return {
    matchedArtists: Array.from(matchedMap.values()),
    unmatchedNames,
  };
};

/**
 * Validate that a candidate track (title + artist) genuinely matches the search query
 * to prevent hallucinated / unrelated matches.
 */
const isTrackMatchReliable = (query = "", candidateTitle = "", candidateArtist = "") => {
  const normQuery = normalizeText(query);
  const queryWords = new Set(normQuery.split(" ").filter(Boolean));
  const titleWords = normalizeText(candidateTitle).split(" ").filter(Boolean);
  if (titleWords.length === 0 || queryWords.size === 0) return false;

  const matchedTitleWords = titleWords.filter((w) => queryWords.has(w)).length;
  const titleRatio = matchedTitleWords / titleWords.length;

  // Require full match for 1-2 word titles, or >= 65% word overlap for longer titles
  const minTitleRatio = titleWords.length <= 2 ? 1 : 0.65;
  if (titleRatio < minTitleRatio) return false;

  // If query has remaining words after removing title words, ensure at least 1 artist word overlaps
  const titleWordSet = new Set(titleWords);
  const remainingQueryWords = [...queryWords].filter((w) => !titleWordSet.has(w));
  const artistWords = normalizeText(candidateArtist).split(" ").filter(Boolean);
  if (remainingQueryWords.length > 0 && artistWords.length > 0) {
    const hasArtistOverlap = artistWords.some((w) => queryWords.has(w));
    if (!hasArtistOverlap) return false;
  }

  return true;
};

/**
 * Look up track title, artist, and high-res cover image on iTunes Search API.
 */
const fetchItunesTrackInfo = async (query) => {
  const term = String(query || "").trim();
  if (!term) return null;

  try {
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&limit=5`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const data = await res.json();
    const results = Array.isArray(data?.results) ? data.results : [];
    const matched = results.find((item) =>
      isTrackMatchReliable(term, item?.trackName, item?.artistName)
    );
    if (!matched) return null;

    const artwork = matched.artworkUrl100
      ? String(matched.artworkUrl100).replace(/100x100bb/i, "600x600bb")
      : "";

    return {
      title: String(matched.trackName || "").trim(),
      artist: String(matched.artistName || "").trim(),
      imageUrl: artwork,
      genre: String(matched.primaryGenreName || "").trim(),
    };
  } catch {
    return null;
  }
};

const LOIVIET_HEADERS = {
  "User-Agent": "MusicFlow-MetadataMatcher/1.0 (+https://github.com/musicflow)",
  Accept: "text/html,application/xhtml+xml",
};

/**
 * Pick the best /bai-hat/... candidate path from loiviet.com search HTML.
 * Returns null when no candidate meets minimum word-overlap confidence.
 */
const pickBestLoivietSongPath = (html, query) => {
  const paths = [
    ...new Set(
      [...String(html || "").matchAll(/href="(\/bai-hat\/[^"#?]+)"/gi)].map(
        (m) => m[1]
      )
    ),
  ];
  if (paths.length === 0) return null;

  const queryTokens = normalizeText(query).split(" ").filter(Boolean);
  if (queryTokens.length === 0) return null;

  let bestPath = null;
  let bestScore = 0;
  for (const p of paths.slice(0, 12)) {
    const slugWords = new Set(p.replace(/^\/bai-hat\//, "").split("-").filter(Boolean));
    const score = queryTokens.reduce(
      (acc, tok) => acc + (slugWords.has(tok) ? 1 : 0),
      0
    );
    if (score > bestScore) {
      bestScore = score;
      bestPath = p;
    }
  }

  const minRequired = queryTokens.length <= 2
    ? queryTokens.length
    : Math.max(2, Math.ceil(queryTokens.length * 0.45));

  return bestScore >= minRequired ? bestPath : null;
};

/**
 * Parse MusicRecording JSON-LD + fallback cover image from a loiviet.com song page.
 */
const parseLoivietSongHtml = (html) => {
  const blocks = String(html || "").matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );

  for (const match of blocks) {
    try {
      const parsed = JSON.parse(match[1]);
      const items = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.["@graph"])
          ? parsed["@graph"]
          : [parsed];

      const rec = items.find((item) => item && item["@type"] === "MusicRecording");
      if (!rec) continue;

      const byArtist = Array.isArray(rec.byArtist)
        ? rec.byArtist
        : rec.byArtist
          ? [rec.byArtist]
          : [];
      const artist = byArtist
        .map((a) => String(a?.name || "").trim())
        .filter(Boolean)
        .join(", ");
      const lyrics = String(rec.recordingOf?.lyrics?.text || "").trim();

      let imageUrl = typeof rec.image === "string" ? rec.image.trim() : "";
      if (!imageUrl) {
        const imgMatch = [...String(html || "").matchAll(/<img[^>]*src="(https:\/\/[^"]+)"[^>]*>/gi)]
          .map((m) => m[1].replace(/&amp;/g, "&"))
          .find((u) => !u.includes("logo") && !u.includes("icon"));
        if (imgMatch) imageUrl = imgMatch;
      }

      const rawGenres = Array.isArray(rec.genre)
        ? rec.genre
        : String(rec.genre || "").split(",");
      const genres = [
        ...new Set(rawGenres.map((g) => String(g || "").trim()).filter(Boolean)),
      ];

      const inAlbumObj = Array.isArray(rec.inAlbum) ? rec.inAlbum[0] : rec.inAlbum;
      const rawAlbumUrl = typeof inAlbumObj?.url === "string" ? inAlbumObj.url.trim() : "";
      let albumPath = "";
      if (rawAlbumUrl) {
        const m = rawAlbumUrl.match(/(\/album\/[^"#?]+)/i);
        if (m) albumPath = m[1];
      }
      if (!albumPath) {
        const m = String(html || "").match(/href="(\/album\/[^"#?]+)"/i);
        if (m) albumPath = m[1];
      }

      return {
        title: String(rec.name || "").trim(),
        artist,
        lyrics,
        imageUrl,
        genres,
        albumPath,
        albumTitle: String(inAlbumObj?.name || "").trim(),
      };
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }
  return null;
};

/**
 * Fetch artist avatar & bio from loiviet.com/ca-si/<slug>.
 */
const fetchLoivietArtistProfile = async (artistName = "") => {
  const slug = normalizeText(artistName)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!slug) return null;

  try {
    const res = await fetch(`https://loiviet.com/ca-si/${slug}`, {
      headers: LOIVIET_HEADERS,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;

    const html = await res.text();
    const blocks = html.matchAll(
      /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
    );
    for (const match of blocks) {
      try {
        const parsed = JSON.parse(match[1]);
        const items = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.["@graph"])
            ? parsed["@graph"]
            : [parsed];
        const artist = items.find(
          (it) => it && (it["@type"] === "MusicGroup" || it["@type"] === "Person")
        );
        if (!artist) continue;
        return {
          avatar: typeof artist.image === "string" ? artist.image.trim() : "",
          bio: typeof artist.description === "string" ? artist.description.trim() : "",
        };
      } catch {
        // Ignore malformed JSON-LD
      }
    }
    return null;
  } catch {
    return null;
  }
};

/**
 * Fetch artist bio from ZingMP3 public artist page (zingmp3.vn/nghe-si/<slug>).
 */
const fetchZingArtistBio = async (artistName = "") => {
  const slug = toZingArtistSlug(artistName);
  if (!slug || slug === "artist") return "";

  try {
    const res = await fetch(`https://zingmp3.vn/nghe-si/${slug}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return "";

    const html = await res.text();
    const rawDesc =
      html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["']/i)?.[1] ||
      html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([\s\S]*?)["']/i)?.[1] ||
      "";

    const clean = rawDesc
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();

    if (!clean || clean.includes("Tận hưởng âm nhạc chất lượng cao")) {
      return "";
    }
    return clean;
  } catch {
    return "";
  }
};

/**
 * Fetch album title, slug, coverImage, and sourceUrl from loiviet.com/album/<slug>.
 */
const fetchLoivietAlbumInfo = async (albumPath = "") => {
  const cleanPath = String(albumPath || "").trim();
  if (!cleanPath.startsWith("/album/")) return null;

  const fullUrl = `https://loiviet.com${cleanPath}`;
  const slugFallback = cleanPath.replace(/^\/album\//, "").replace(/[?#].*$/, "").trim();

  try {
    const res = await fetch(fullUrl, {
      headers: LOIVIET_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;

    const html = await res.text();
    const { parseAlbumJsonLd } = require("../scripts/crawl-loiviet-albums");
    const parsed = parseAlbumJsonLd(html, fullUrl);
    if (!parsed || !parsed.title) return null;

    return {
      title: parsed.title,
      slug: parsed.slug || slugFallback,
      coverImage: parsed.coverImage || "",
      sourceUrl: parsed.sourceUrl || fullUrl,
    };
  } catch {
    return null;
  }
};

/**
 * Search loiviet.com by song/artist query and return title, artist, lyrics, and image.
 */
const fetchLoivietTrackInfo = async (query) => {
  const term = String(query || "").trim();
  if (!term) return null;

  try {
    const searchUrl = `https://loiviet.com/tim-kiem?q=${encodeURIComponent(term)}`;
    const searchRes = await fetch(searchUrl, {
      headers: LOIVIET_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!searchRes.ok) return null;

    const searchHtml = await searchRes.text();
    const songPath = pickBestLoivietSongPath(searchHtml, term);
    if (!songPath) return null;

    const songRes = await fetch(`https://loiviet.com${songPath}`, {
      headers: LOIVIET_HEADERS,
      signal: AbortSignal.timeout(7000),
    });
    if (!songRes.ok) return null;

    const songHtml = await songRes.text();
    const parsed = parseLoivietSongHtml(songHtml);
    if (!parsed || !isTrackMatchReliable(term, parsed.title, parsed.artist)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

/**
 * Match extracted genres against DB topics using accent-insensitive normalization.
 */
const matchTopicInList = (genres = [], dbTopics = []) => {
  const normalizedTopics = dbTopics.map((t) => ({
    _id: String(t._id),
    name: String(t.name || "").trim(),
    norm: normalizeText(t.name || ""),
  }));

  for (const genre of genres) {
    const normGenre = normalizeText(genre);
    if (!normGenre) continue;

    let hit = normalizedTopics.find((t) => t.norm === normGenre);
    if (!hit && normGenre.length >= 3) {
      hit = normalizedTopics.find(
        (t) => t.norm.includes(normGenre) || normGenre.includes(t.norm)
      );
    }
    if (hit) return { _id: hit._id, name: hit.name };
  }
  return null;
};

/**
 * Extract ID3 metadata from audio file, fall back to filename + loiviet.com + iTunes lookup,
 * and match artists + topics against the database lists.
 */
const extractAudioAndMatchMetadata = async ({
  filePath,
  originalname,
  dbArtists = [],
  dbTopics = [],
}) => {
  let tagTitle = "";
  let tagArtist = "";
  let tagLyrics = "";
  let embeddedImageDataUrl = "";
  let duration = null;
  let audioHash = null;

  if (filePath) {
    try {
      const [metadata, hash] = await Promise.all([
        mm.parseFile(filePath),
        computeFileSha256(filePath),
      ]);
      audioHash = hash;
      duration = metadata?.format?.duration ? Math.round(metadata.format.duration) : null;
      const common = metadata?.common || {};
      tagTitle = String(common.title || "").trim();
      tagArtist = Array.isArray(common.artists) && common.artists.length
        ? common.artists.join(", ")
        : String(common.artist || "").trim();

      if (Array.isArray(common.lyrics) && common.lyrics.length > 0) {
        const firstLyric = common.lyrics[0];
        tagLyrics =
          typeof firstLyric === "string"
            ? firstLyric.trim()
            : String(firstLyric?.text || "").trim();
      }

      const pic = Array.isArray(common.picture) ? common.picture[0] : null;
      if (pic?.data && pic?.format) {
        embeddedImageDataUrl = `data:${pic.format};base64,${Buffer.from(pic.data).toString("base64")}`;
      }
    } catch {
      // Fallback to filename parsing when ID3 tags cannot be read
    }
  }

  const fromName = parseSongFilename(originalname, { dbArtists, tagTitle, tagArtist });
  // Some downloaders store the two filename fields backwards in ID3 as well.
  if (same(tagTitle, fromName.artistText)) tagTitle = fromName.titleText;
  if (fromName.artistText && same(tagArtist, fromName.titleText)) tagArtist = fromName.artistText;
  let title = tagTitle || fromName.titleText;
  let artistRaw = tagArtist || fromName.artistText;
  let lyrics = tagLyrics;
  let imageUrl = "";

  const primaryQuery = [artistRaw, title].filter(Boolean).join(" ") || fromName.titleText;
  const shortFallbackQuery = fromName.artistText && primaryQuery !== fromName.artistText
    ? `${fromName.artistText} ${fromName.titleText.split(" ").slice(0, 3).join(" ")}`.trim()
    : "";

  const needLoiviet = !lyrics || !artistRaw || !title || !embeddedImageDataUrl || dbTopics.length > 0;
  const needItunes = !embeddedImageDataUrl || !artistRaw || !title;

  let [loiviet, itunes] = await Promise.all([
    needLoiviet ? fetchLoivietTrackInfo(primaryQuery) : Promise.resolve(null),
    needItunes ? fetchItunesTrackInfo(primaryQuery) : Promise.resolve(null),
  ]);

  // Retry with shorter/left-segment query if YouTube-style filename had extra chapter/album words
  if ((!loiviet && needLoiviet) || (!itunes && needItunes)) {
    const fallbackQ = shortFallbackQuery || fromName.artistText || primaryQuery.split(" ").slice(0, 5).join(" ");
    if (fallbackQ && fallbackQ !== primaryQuery) {
      const [lv2, it2] = await Promise.all([
        !loiviet && needLoiviet ? fetchLoivietTrackInfo(fallbackQ) : Promise.resolve(null),
        !itunes && needItunes ? fetchItunesTrackInfo(fallbackQ) : Promise.resolve(null),
      ]);
      if (!loiviet) loiviet = lv2;
      if (!itunes) itunes = it2;
    }
  }

  // Use a provider's title and artist together when they confirm the reverse
  // order and neither the tags, channel nor catalog already identify the artist.
  const reverse = [loiviet, itunes].find(track =>
    same(track?.title, artistRaw) && same(track?.artist, title));
  const suffix = String(originalname || "").replace(/\.[^.]+$/, "").split(/\s+[-–—]\s+/).at(-1);
  if (reverse && !tagTitle && !tagArtist && !same(suffix.match(CHANNEL_SUFFIX)?.[1], artistRaw) &&
      !matchArtistsInList(splitArtistTokens(artistRaw), dbArtists).matchedArtists.length) {
    title = reverse.title;
    artistRaw = reverse.artist;
  }
  if (loiviet && (!artistRaw || same(loiviet.title, title))) {
    if (!tagTitle && loiviet.title) title = loiviet.title;
    if (!tagArtist && loiviet.artist && (!artistRaw || splitArtistTokens(artistRaw).every(name =>
      splitArtistTokens(loiviet.artist).some(candidate => same(name, candidate))))) {
      artistRaw = loiviet.artist;
    }
  }
  if (!title) title = itunes?.title || "";
  if (!artistRaw) artistRaw = itunes?.artist || "";

  if (!lyrics && loiviet?.lyrics) {
    lyrics = loiviet.lyrics;
  }

  if (!embeddedImageDataUrl) {
    imageUrl = itunes?.imageUrl || loiviet?.imageUrl || "";
  }

  const artistTokens = splitArtistTokens(artistRaw);
  const { matchedArtists, unmatchedNames } = matchArtistsInList(
    artistTokens,
    dbArtists
  );

  const genreNames = [
    ...new Set([
      ...(Array.isArray(loiviet?.genres) ? loiviet.genres : []),
      ...(itunes?.genre ? [itunes.genre] : []),
    ]),
  ];
  const matchedTopic = matchTopicInList(genreNames, dbTopics);

  let album = null;
  if (loiviet?.albumPath) {
    album = await fetchLoivietAlbumInfo(loiviet.albumPath);
    if (!album && loiviet.albumTitle) {
      const slug = loiviet.albumPath.replace(/^\/album\//, "").replace(/[?#].*$/, "").trim();
      if (slug) {
        album = {
          title: loiviet.albumTitle,
          slug,
          coverImage: "",
          sourceUrl: `https://loiviet.com${loiviet.albumPath}`,
        };
      }
    }
  }

  return {
    matchFound: Boolean(loiviet || itunes),
    matchSource: loiviet ? "loiviet" : itunes ? "itunes" : "none",
    title: title || fromName.titleText || "Untitled",
    artistTokens,
    matchedArtists,
    unmatchedArtistNames: unmatchedNames,
    imageUrl,
    embeddedImageDataUrl,
    lyrics,
    genreNames,
    matchedTopic,
    album,
    duration,
    audioHash,
  };
};

/**
 * Check if a song is a duplicate by:
 * 1. Exact SHA-256 audio file hash
 * 2. Matching (artists + normalized title/lyrics + duration within 3s)
 */
const findDuplicateSong = async ({
  Song,
  audioHash = null,
  title = "",
  artistIds = [],
  duration = null,
  lyrics = "",
}) => {
  if (audioHash) {
    const exact = await Song.findOne({ audioHash })
      .populate("artists", "name")
      .select("_id title artists duration audioMetadata isPublic")
      .lean();
    if (exact) {
      return {
        isDuplicate: true,
        reason: "exact_audio",
        message: "File audio trùng khớp hoàn toàn (SHA-256) với bài hát đã có.",
        existingSong: exact,
      };
    }
  }

  const normTitle = normalizeText(title);
  const normLyricsHead = normalizeText(lyrics).slice(0, 80);
  if ((!normTitle && !normLyricsHead) || !Array.isArray(artistIds) || artistIds.length === 0) {
    return { isDuplicate: false };
  }

  const candidates = await Song.find({ artists: { $in: artistIds } })
    .populate("artists", "name")
    .select("_id title artists duration lyrics audioMetadata isPublic")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  for (const cand of candidates) {
    const candDuration = Number(cand.duration) || 0;
    const targetDuration = Number(duration) || 0;
    const durationClose =
      !candDuration || !targetDuration || Math.abs(candDuration - targetDuration) <= 3;
    if (!durationClose) continue;

    const candNormTitle = normalizeText(cand.title);
    const sameTitle =
      normTitle &&
      candNormTitle &&
      (candNormTitle === normTitle ||
        (normTitle.length >= 6 &&
          candNormTitle.length >= 6 &&
          (candNormTitle.includes(normTitle) || normTitle.includes(candNormTitle))));

    const candLyricsHead = normalizeText(cand.lyrics).slice(0, 80);
    const sameLyrics =
      normLyricsHead.length >= 40 &&
      candLyricsHead.length >= 40 &&
      candLyricsHead === normLyricsHead;

    if (sameTitle || sameLyrics) {
      return {
        isDuplicate: true,
        reason: sameLyrics && !sameTitle ? "same_lyrics_duration" : "same_song_metadata",
        message: "Phát hiện bài hát trùng tên/lời, nghệ sĩ và thời lượng với bài đã có.",
        existingSong: {
          _id: cand._id,
          title: cand.title,
          artists: cand.artists,
          duration: cand.duration,
          audioMetadata: cand.audioMetadata,
          isPublic: cand.isPublic,
        },
      };
    }
  }

  return { isDuplicate: false };
};

module.exports = {
  parseSongFilename,
  splitArtistTokens,
  matchArtistsInList,
  fetchItunesTrackInfo,
  fetchLoivietTrackInfo,
  fetchLoivietArtistProfile,
  fetchZingArtistBio,
  fetchLoivietAlbumInfo,
  computeFileSha256,
  findDuplicateSong,
  extractAudioAndMatchMetadata,
};
