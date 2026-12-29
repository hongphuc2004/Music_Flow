/**
 * aiIntent.service.js — Advanced Music Intent & Context Engine for MusicFlow.
 * 
 * Responsibilities:
 * 1. Accurately identifies 8 core music assistant intents:
 *    - SEARCH_SONG: Tìm bài hát cụ thể (theo tiêu đề, câu từ, lời bài hát / lyrics).
 *    - SEARCH_ARTIST: Tìm kiếm thông tin & bài hát của nghệ sĩ / ca sĩ.
 *    - SEARCH_GENRE: Tìm bài hát theo thể loại, chủ đề hoặc quốc gia (Nhạc Trung / C-Pop, US-UK, V-Pop, Lofi, EDM...).
 *    - RECOMMEND_SONG: Đề xuất bài hát theo sở thích, cảm xúc hoặc tâm trạng (buồn, chill, thư giãn...).
 *    - CREATE_PLAYLIST: Yêu cầu tạo playlist / danh sách phát nhạc.
 *    - PLAY_MUSIC: Yêu cầu phát nhạc cụ thể ngay lập tức.
 *    - FOLLOW_UP: Hội thoại tiếp nối dựa trên ngữ cảnh ("phát bài đầu tiên", "còn bài nào khác không", "bài của ca sĩ đó").
 *    - GENERAL_CHAT: Trò chuyện xã giao, chào hỏi, cảm ơn, hỏi năng lực AI.
 * 
 * 2. Normalizes typos, abbreviations, accents, and aliases.
 * 3. Extracts structured query objects: { intent, songTitle, artistName, genre, mood, keywords, index, referenceType, isLyrics, lyricsSnippet }.
 */

const { normalizeText, escapeRegex } = require("../../../utils/string.util");

const INTENTS = {
  SEARCH_SONG: "SEARCH_SONG",
  SEARCH_ARTIST: "SEARCH_ARTIST",
  SEARCH_GENRE: "SEARCH_GENRE",
  RECOMMEND_SONG: "RECOMMEND_SONG",
  CREATE_PLAYLIST: "CREATE_PLAYLIST",
  PLAY_MUSIC: "PLAY_MUSIC",
  FOLLOW_UP: "FOLLOW_UP",
  GENERAL_CHAT: "GENERAL_CHAT",
};

/**
 * Genre & Country Topic Mapping Dictionary
 * Maps natural Vietnamese variations & slang to standardized Topic names in DB.
 */
const GENRE_TOPIC_MAP = {
  "Nhạc Hoa (C-Pop)": [
    "trung", "trung quoc", "trung quốc", "nhac trung", "nhạc trung", "nhac hoa", "nhạc hoa", "hoa", "c-pop", "cpop",
    "hoa ngu", "hoa ngữ", "co phong", "cổ phong", "tieng trung", "tiếng trung", "c pop", "nhac hoa ngu", "nhạc hoa ngữ",
    "chinese", "chinise", "music chinese", "nhac chinese", "nhac chinise", "nhạc chinese", "nhạc chinise"
  ],
  "Nhạc Hàn (K-Pop)": [
    "k-pop", "kpop", "k pop", "nhac han", "nhạc hàn", "han quoc", "hàn quốc", "tieng han", "tiếng hàn", "korean", "music korean"
  ],
  "Nhạc Âu Mỹ (US-UK)": [
    "au my", "âu mỹ", "us-uk", "us uk", "usuk", "tieng anh", "tiếng anh",
    "nhac anh", "nhac tay", "nhạc tây", "ngoai quoc", "ngoại quốc", "english", "pop au my", "music english", "music us-uk"
  ],
  "V-Pop": [
    "viet", "việt", "viet nam", "việt nam", "v-pop", "vpop", "nhac tre",
    "nhạc trẻ", "nhac viet", "nhạc việt", "nhac que huong"
  ],
  "Việt Nam": [
    "viet nam", "việt nam", "nhac viet", "nhac que huong", "nhac cach mang", "nhac do"
  ],
  "Lofi": [
    "lofi", "lo-fi", "lo fi", "nhac lofi"
  ],
  "EDM": [
    "edm", "nhac san", "nhạc sàn", "nhac quay", "nhạc quẩy", "dien tu",
    "điện tử", "remix", "vinahouse", "vinahey", "dance"
  ],
  "Rock": [
    "rock", "nhac rock", "metal", "hard rock"
  ],
  "Chill": [
    "chill", "thu gian", "thư giãn", "nhe nhang", "nhẹ nhàng", "em dem",
    "êm đềm", "acoustic", "nhe", "nhe nhang"
  ],
  "Sad": [
    "sad", "buon", "buồn", "that tinh", "thất tình", "chia tay", "tam trang",
    "tâm trạng", "suy", "khoc", "khóc", "dau long", "đau lòng", "co don", "cô đơn"
  ],
  "Hip Hop & Rap": [
    "rap", "hip hop", "hiphop", "hip-hop", "rapper"
  ],
  "Piano": [
    "piano", "khong loi", "không lời", "hoa tau", "hòa tấu", "co dien", "cổ điển"
  ],
  "Study": [
    "study", "hoc", "học", "hoc bai", "học bài", "tap trung", "tập trung",
    "lam viec", "làm việc", "doc sach", "đọc sách"
  ],
  "Sleep": [
    "sleep", "ngu", "ngủ", "ru ngu", "ru ngủ", "ngu ngon", "ngủ ngon", "dem khuya"
  ],
  "WorkOut": [
    "workout", "work out", "gym", "tap gym", "tập gym", "chay bo", "chạy bộ",
    "the thao", "thể thao", "nang luong", "năng lượng", "dong luc", "động lực"
  ],
  "Party": [
    "party", "tiec", "tiệc", "tiec tung", "tiệc tùng", "quay banh noc"
  ],
};

/**
 * DB Topic Aliases Map
 * Ensures resilient lookup across different topic seed names in MongoDB
 */
const TOPIC_DB_ALIASES = {
  "Nhạc Hoa (C-Pop)": ["Nhạc Hoa (C-Pop)", "Music Chinese", "Nhạc Hoa", "C-Pop", "cpop", "Nhạc Trung", "Chinese", "Chinise", "nation-cpop"],
  "Nhạc Âu Mỹ (US-UK)": ["Nhạc Âu Mỹ (US-UK)", "US-UK", "usuk", "Nhạc Âu Mỹ", "Pop Âu Mỹ", "English", "nation-usuk"],
  "V-Pop": ["V-Pop", "vpop", "Việt Nam", "Nhạc Trẻ", "Nhạc Việt", "nation-vn"],
  "Việt Nam": ["Việt Nam", "V-Pop", "vpop", "Nhạc Việt", "nation-vn"],
  "Nhạc Hàn (K-Pop)": ["Nhạc Hàn (K-Pop)", "K-Pop", "kpop", "Nhạc Hàn", "Korean", "nation-kpop"],
  "Lofi": ["Lofi", "Lo-Fi", "lo fi"],
  "EDM": ["EDM", "Dance", "Remix", "Electronic", "Vinahouse"],
  "Chill": ["Chill", "Thư Giãn"],
  "Sad": ["Sad", "Buồn", "Tâm Trạng"],
  "Rock": ["Rock", "Nhạc Rock"],
  "Hip Hop & Rap": ["Hip Hop & Rap", "Rap", "Hip Hop"],
  "Piano": ["Piano", "Không Lời"],
  "Study": ["Study", "Học Tập"],
  "Sleep": ["Sleep", "Ngủ Ngon"],
  "WorkOut": ["WorkOut", "Gym"],
  "Party": ["Party", "Tiệc Tùng"],
};

/**
 * Standard Artist Aliases for resilient fuzzy matching
 */
const ARTIST_ALIASES = {
  "sơn tùng": "Sơn Tùng M-TP",
  "sơn tùng m-tp": "Sơn Tùng M-TP",
  "sơn tùng mtp": "Sơn Tùng M-TP",
  "son tung": "Sơn Tùng M-TP",
  "sontung": "Sơn Tùng M-TP",
  "mtp": "Sơn Tùng M-TP",
  "m-tp": "Sơn Tùng M-TP",
  "jack": "JACK - J97",
  "j97": "JACK - J97",
  "jack - j97": "JACK - J97",
  "đen": "Đen",
  "đen vâu": "Đen",
  "den vau": "Đen",
  "den": "Đen",
  "charlie puth": "Charlie Puth",
  "charlie": "Charlie Puth",
  "charli puth": "Charlie Puth",
  "trung quân": "Trung Quân",
  "trung quân idol": "Trung Quân",
  "trung quan": "Trung Quân",
  "b ray": "B Ray",
  "bray": "B Ray",
  "soobin": "Soobin Hoàng Sơn",
  "soobin hoàng sơn": "Soobin Hoàng Sơn",
  "vicetone": "Vicetone",
  "viceton": "Vicetone",
  "thefatrat": "TheFatRat",
  "the fat rat": "TheFatRat",
  "noo phước thịnh": "Noo Phước Thịnh",
  "noo": "Noo Phước Thịnh",
  "hà anh tuấn": "Hà Anh Tuấn",
  "phan mạnh quỳnh": "Phan Mạnh Quỳnh",
  "khánh phương": "Khánh Phương",
  "vũ": "Vũ",
  "hoàng thái vũ": "Vũ",
  "erik": "ERIK",
  "đức phúc": "Đức Phúc",
  "duc phuc": "Đức Phúc",
  "phi nhung": "Phi Nhung",
  "silence wang": "Silence Wang 汪苏泷",
  "uông tô lang": "Silence Wang 汪苏泷",
  "li yuanjie": "Li Yuanjie 李袁杰",
  "lý viên kiệt": "Li Yuanjie 李袁杰",
};

/**
 * Normalizes input text and common Vietnamese chat abbreviations/slang
 */
function cleanText(text = "") {
  if (!text || typeof text !== "string") return "";
  let s = text.trim();

  // ASCII word boundaries split Vietnamese tokens such as "kê" after "k".
  const shorthand = {
    ko: "không", k: "không", hok: "không", hổng: "không", đc: "được", dc: "được",
    vs: "với", bùn: "buồn", bun: "buồn", đê: "đi", nhe: "đi", nhó: "đi",
    cx: "cũng", ntn: "như thế nào", thui: "thôi", mún: "muốn", mun: "muốn",
    mik: "mình", mk: "mình", chx: "chưa", j: "gì",
  };
  s = s.replace(/[\p{L}\p{M}\p{N}_]+/gu, word => {
         const key = word.toLowerCase();
         return Object.hasOwn(shorthand, key) ? shorthand[key] : word;
       })
       .replace(/\s+/g, " ");

  return s;
}

// Match conversational framing without accents, then slice the original words.
// Only remove a salutation when there is independent evidence of a song question.
function lyricFrame(text) {
  const tokens = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const words = tokens.map(token => normalizeText(token[0])).join(" ");
  const rest = words
    .replace(/^(?:ban|cau|ad|ai|anh|chi|em|dj|musicflow) oi /, "")
    .replace(/^(?:ban|cau|ad|ai|anh|chi|em|dj|musicflow|co ai) (?:co )?(?:biet|nhan ra|nho)(?: duoc)? /, "")
    .replace(/^(?:(?:cho|giup) (?:minh|toi|tui|em) (?:hoi|biet)|(?:minh|toi|tui|em) (?:muon hoi|thac mac)|(?:ban|cau) (?:tim|kiem) (?:giup|cho) (?:minh|toi|tui|em)) /, "");
  const first = tokens.length - rest.split(" ").length;
  const core = rest.replace(/(?: (?:vay|the|khong|ko|k|a|ha|nhi|nha|nhe|hong|voi|ban|cau|oi))+$/, "");
  const end = core.match(/ (?:(?:la|thuoc|nam trong|trong)(?: loi cua| loi)? (?:bai(?: hat| nhac)?|ca khuc|ban nhac)(?: co)?(?: ten)?(?: la)? (?:gi|nao)|(?:bai(?: hat)?|ca khuc) (?:nay |do )?(?:co )?ten (?:la )?gi)$/);
  let last = tokens.length;
  if (end) {
    const clue = core.slice(0, end.index)
      .replace(/ (?:cau|ban|ai) (?:co )?(?:biet|nhan ra|tim|kiem)(?: duoc)?(?:(?: giup| cho) (?:minh|toi|tui|em))?(?: do| day)?$/, "");
    last = first + clue.split(" ").length;
  }
  const fragment = last > first ? text.slice(tokens[first].index, tokens[last - 1].index + tokens[last - 1][0].length) : "";
  return { fragment, question: Boolean(end), introductory: first > 0 };
}

// Identify a quoted or explicitly introduced lyric before interpreting words
// inside it as emotions, genres, playback commands or conversation references.
function identifyLyrics(prompt = "") {
  const text = String(prompt || "").trim();
  const quote = text.match(/["“'‘]([^"”'’]+)["”'’]/);
  const outside = normalizeText(quote ? text.replace(quote[0], " ") : text);
  const { fragment, question, introductory } = lyricFrame(text);
  const cue = /\b(?:bai(?: hat)?|ca khuc)(?: nao| gi)? (?:co|chua) (?:loi|cau|doan)|\b(?:tim|kiem|tra)(?: bai(?: hat)?)? theo loi\b|\b(?:doan loi|cau hat|diep khuc|loi co cau|lyrics?)\b/.test(outside);
  if (!cue && !question && !(quote && /\b(?:la|thuoc|trong) (?:bai(?: hat)?|ca khuc) (?:gi|nao)\b/.test(outside))) return null;
  if (/^(?:giai thich|phan tich|y nghia|dich|viet|sang tac)\b/.test(outside)) return null;
  if (quote) return normalizeText(quote[1]) ? quote[1].trim() : null;
  if (!question && /\bco loi (vui ve|tich cuc|y nghia|hay|de nghe|buon|lang man)\b/.test(outside)) return null;
  const marker = /^(?:(?:tìm|tim|kiếm|kiem|tra)(?: (?:giúp|giup|cho) (?:mình|minh|tôi|toi))? )?(?:(?:bài|bai)(?: hát| hat)?|ca khúc|ca khuc)?\s*(?:nào|nao|gì|gi)?\s*(?:có|co|chứa|chua|theo)\s+(?:lời|loi|câu|cau|đoạn|doan)(?: (?:là|la|hát|hat))?\s*[:,-]?\s+/i;
  const body = fragment.replace(/^(?:lời |loi |có |co )(?=bài |bai )/i, "")
    .replace(/^(?:(?:mình|minh|tôi|toi|tui|em) )?(?:(?:có|co|chỉ|chi|còn|con) )?(?:nhớ|nho) (?:(?:một|mot|1) )?/i, "")
    .replace(marker, "")
    .replace(/^(?:(?:đoạn|doan) (?:lời(?: bài hát)?|loi(?: bai hat)?)|câu hát|cau hat|(?:(?:đoạn|doan) )?(?:điệp khúc|diep khuc)|(?:(?:đoạn|doan|câu|cau) )?lyrics?)(?: là| la)?(?:\s*[:：,–—-]\s*|\s+)/i, "")
    .replace(/^(?:(?:có|co) )?(?:câu|cau|đoạn|doan)(?: này| nay)?[\s:：,-]+/i, "");
  if (body === fragment && !question) return null;
  const snippet = !question && (introductory || /^(có|co) /i.test(text))
    ? body.replace(/ (?:không|khong|ko|k)$/i, "").trim() : body.trim();
  return normalizeText(snippet).split(" ").length >= 2 ? snippet : null;
}

function extractLyricsSnippet(prompt = "") {
  const identified = identifyLyrics(prompt);
  if (identified) return identified;
  const text = prompt.trim();
  const quoteMatch = text.match(/["'“]([^"'”]+)["'”]/);
  if (quoteMatch && quoteMatch[1].trim().length >= 3) {
    return quoteMatch[1].trim();
  }

  if (text.includes(":")) {
    const afterColon = text.split(":").slice(1).join(":").trim();
    if (afterColon.length >= 3) {
      return afterColon;
    }
  }

  const cleaned = text
    .replace(/^(tôi|mình|em|anh)?\s*(nhớ|biết|nghe)?\s*(1|một)?\s*(đoạn|câu)?\s*(lyrics|lyric|lời|lời bài hát|lời bài|giai điệu của bài hát|giai điệu bài hát|giai điệu)\s*(là|thế này|như này|sau|này)?\s*:?\s*/i, "")
    .replace(/^(bài gì|bài hát gì|bài nào|tìm bài|tìm bài hát|tìm bài có|có bài gì|có bài nào)?\s*(có|chứa|hát|lời)?\s*(câu|đoạn|lời|lyrics|giai điệu)?\s*:?\s*/i, "")
    .replace(/^(lời bài hát có câu|lời có câu|câu hát là|đoạn hát là|đoạn lời là|giai điệu là)\s*:?\s*/i, "")
    .replace(/\s*(là bài gì á|là bài gì thế|là bài gì|là bài nào|tên là gì|tên gì|thuộc bài nào|thuộc bài gì|hả bạn|hả cậu|\?)\s*$/i, "")
    .trim();

  return cleaned || text;
}

/**
 * Resolves matched Topic / Genre from prompt using synonym/alias table
 */
function resolveGenreFromPrompt(prompt = "") {
  // Sleepiness describes the listener, not the genre they want.
  const norm = normalizeText(prompt).replace(/\b(buon ngu|tinh ngu|ngu gat)\b/g, " ")
    .replace(/\b(?:dung|khong|ko|tranh)(?: cho| muon| nghe| bat| mo| phat| can| thich| nhac){0,5} (?:buon|vui|chill|soi dong|ngu|sad|sleep)\b/g, " ");

  // Exact word / phrase boundary check to avoid partial false positives
  for (const [topicName, aliases] of Object.entries(GENRE_TOPIC_MAP)) {
    for (const alias of aliases) {
      const normAlias = normalizeText(alias);
      if (!normAlias) continue;
      if (normAlias === "trung" && !/\btrung\b/.test(norm.replace(/\btap trung\b/g, ""))) continue;

      // Word boundary regex check
      const pattern = new RegExp(`(^|\\s)${escapeRegex(normAlias)}(\\s|$)`, "i");
      if (pattern.test(norm)) {
        return {
          topicName,
          matchedKeyword: alias,
        };
      }
    }
  }

  return null;
}

/**
 * Extracts a likely specific song title from existence/check queries.
 * Keeps broad requests such as "có bài nào", mood/genre requests and generic
 * recommendations out of the specific-song path.
 */
// Remove the request frame only. A title, artist, mood or other modifier
// remaining after the music noun must still go through normal routing.
function referencesPreviousLyric(prompt) {
  if (/["“‘'][^"”’']+["”’']/.test(prompt)) return false;
  const text = normalizeText(cleanText(prompt));
  const reference = /\b(?:cau(?: hat)?|doan(?: loi| lyrics?| diep khuc)?|loi(?: bai hat)?|lyrics?|diep khuc|tin nhan) (?:do|day|nay|tren|truoc|vua roi|(?:toi |minh |tui )?(?:da |vua )?(?:gui|noi|nhap|viet)(?: o tren| luc nay| vua roi)?)\b/;
  if (!reference.test(text) || /\b(?:giai thich|phan tich|y nghia|dich|viet tiep|sang tac|co ten|bai ten)\b/.test(text)) return false;
  return /\b(?:tim|kiem|tra cuu|nhan dien)\b/.test(text) ||
    /\b(?:bai(?: hat)?|ca khuc) (?:nao|gi)\b/.test(text) ||
    /^(?:dua (?:vao|tren)|theo|tu) /.test(text);
}

function needsSongClue(prompt) {
  if (referencesPreviousLyric(prompt)) return true;
  if (/\snhẹ(?:\s|$|[?.!])/iu.test(prompt)) return false;
  const text = normalizeText(cleanText(prompt));
  if (!/\b(?:tim|kiem|tra cuu)\b/.test(text) || /["“‘'][^"”’']+["”’']/.test(prompt)) return false;
  const request = text
    .replace(/^(?:xin chao |chao )?(?:(?:ban|cau|ad|dj|musicflow|anh|chi|em) (?:oi )?)?/, "")
    .replace(/^(?:(?:toi|minh|tui|em|anh|chi) (?:dang |rat )?(?:muon|can|nho|dinh) (?:ban |cau )?)?/, "")
    .replace(/^(?:(?:co the|co|hay|vui long|lam on|giup|ho|cho|minh|toi|tui|em|anh|chi) )+/, "")
    .replace(/^(?:tim kiem|tim|kiem|tra cuu)(?: (?:dum|gium|ho|giup|cho|toi|minh|tui|em|anh|chi|voi))* /, "")
    .replace(/(?: (?:duoc (?:khong|hong|khum)|khong|voi|nhe|nha|nhi|a|di|ban oi|cau oi|(?:giup|ho|dum|gium|cho) (?:toi|minh|tui|em|anh|chi)))+$/, "");
  return /^(?:(?:1|mot) )?(?:ten )?(?:bai(?: hat| nhac)?|ca khuc|ban nhac|song)(?: theo (?:loi(?: bai hat)?|lyrics?|giai dieu)| ma (?:toi|minh) (?:quen|khong nho) ten)?$/.test(request);
}

function extractSpecificSongExistenceTitle(prompt = "") {
  const text = cleanText(prompt).trim();
  if (!text) return null;
  if (needsSongClue(text) || identifyLyrics(text) || recommendationFilters(text) || (extractRequestedCount(text) > 1 && !/["“”]/.test(text))) return null;

  const norm = normalizeText(text);
  if (extractExplicitArtistQuery(text)) return null;
  if (/^(?:tim |kiem )?nhac tap trung\b/.test(norm)) return null;
  if (/\b(bai nao|bai gi|nhac nao|nhac gi|nghe bai nao|co bai nao|co bai gi)\b/i.test(norm)) {
    return null;
  }

  const isExistenceQuery = /^(co|co trong|tim|kiem|tìm|kiểm|bai|bài|nhac|nhạc|ca khuc|ca khúc)\b/i.test(norm) ||
    /\b(trong he thong|trong musicflow|co trong|đang có|da co|đã có)\b/i.test(norm);
  if (!isExistenceQuery) return null;

  let title = text
    .replace(/["'“”]/g, "")
    .replace(/^(?:có|co|tìm|tim|kiếm|kiem)\s+/i, "")
    .replace(/^(?:(?:cho|giúp|giup)\s+(?:mình|minh|tôi|toi)\s+)?(?:(?:1|một|mot)\s+)?(?=bài\s|bai\s|ca khúc\s|ca khuc\s)/i, "")
    .replace(/^(?:bài\s+hát|bai\s+hat|bài|bai|ca\s+khúc|ca\s+khuc|nhạc|nhac)\s+/i, "")
    .replace(/^(?:(?:có|co)\s+)?(?:tên|ten)(?:\s+(?:là|la))?\s+/i, "")
    .replace(/[?!.]+$/, "")
    .replace(/\s+(?:có\s+trong|đang\s+có\s+trong|trong)\s+(?:hệ\s+thống\s+)?(?:musicflow|hệ thống|app|ở đây)\s*(?:không|ko|k|không có)?\s*\??$/i, "")
    .replace(/\s+(?:không|ko|k|không\s+có|có\s+không|nao|nào)\s*\??$/i, "")
    .replace(/\b(?:musicflow|hệ thống|app)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!title || title.length < 2) return null;
  if (resolveGenreFromPrompt(title) && !/(bài|bai|ca khuc|ca khúc|có bài|co bai)/i.test(text)) {
    return null;
  }

  return title;
}

function isExactSongTitleMatch(candidateTitle = "", requestedTitle = "") {
  const candidate = normalizeText(candidateTitle);
  const requested = normalizeText(requestedTitle);
  return Boolean(candidate && requested && candidate === requested);
}

/**
 * Resolves Artist name from prompt using alias dictionary or keywords
 */
function resolveArtistFromPrompt(prompt = "") {
  const norm = normalizeText(prompt);

  // 1. Direct alias check
  for (const [alias, standardName] of Object.entries(ARTIST_ALIASES)) {
    const normAlias = normalizeText(alias);
    const pattern = new RegExp(`(^|\\s)${escapeRegex(normAlias)}(\\s|$)`, "i");
    if (pattern.test(norm)) {
      return standardName;
    }
  }

  // 2. Pattern extraction: "ca sĩ X có bài nào không", "nhạc của X", "bài của X"
  const artistMatch = prompt.match(/(?:ca\s+sĩ|ca\s+si|nghệ\s+sĩ|nghe\s+si|nhạc\s+của|nhac\s+cua|bài\s+của|bai\s+cua)\s+([A-ZÀ-Ỹa-zà-ỹ0-9\s._-]+?)(?:\s+có\s+|\s+hát\s+|\s+không|\s+k\b|\s+ko\b|\s*\?|$)/i);
  if (artistMatch && artistMatch[1]) {
    const candidate = artistMatch[1].trim();
    if (candidate.length >= 2 && !/(nhạc|bài|gì|nào|đó|kia|thế)/i.test(candidate)) {
      return candidate;
    }
  }

  return null;
}

function extractExplicitArtistQuery(prompt = "") {
  const clean = cleanText(prompt);
  const norm = normalizeText(clean);
  const catalog = clean.match(/^(?:tìm|tim|tra|kiếm|kiem|có|co)\s+(?:(?:các|cac|những|nhung)\s+)?(?:bài|bai|ca khúc|ca khuc|nhạc|nhac)(?:\s+(?:hát|hat|nào|nao))?\s+(?:của|cua)\s+(.+?)(?:\s+(?:không|khong))?[?!.]*$/i);
  if (catalog) return catalog[1].replace(/^(?:ca sĩ|ca si|nghệ sĩ|nghe si)\s+/i, "").trim();
  const startsWithArtistEntity = /^(?:(?:co|tim|kiem)\s+)?(?:ca si|nghe si|artist|singer)\b/.test(norm);
  const startsWithArtistMusic = /^(?:co|tim|kiem)\s+(?:nhac\s+cua|bai\s+cua|bai\s+hat\s+cua|ca\s+khuc\s+cua)\b/.test(norm);

  if (!startsWithArtistEntity && !startsWithArtistMusic) return null;
  return resolveArtistFromPrompt(clean);
}

/**
 * Extracts ordinal or contextual follow-up reference
 */
function extractContextReference(prompt = "", context = {}) {
  const text = normalizeText(prompt);

  // 1. Ordinal: "bài đầu tiên", "bài 1", "bài thứ 1", "bài thứ nhất"
  const isFirst = /\b(bai\s+(dau\s+tien|1|thu\s+1|thu\s+nhat))\b/.test(text) ||
                  /\b(mo|phat|nghe|bat)\s+(bai\s+dau|bai\s+1|bai\s+dau\s+tien)\b/.test(text);
  if (isFirst) {
    return {
      referenceType: "first",
      index: 1,
      targetSong: context?.recentSongs?.[0] || null,
    };
  }

  // "bài thứ 2", "bài 2", "bài hai", "bài thứ hai"
  const isSecond = /\b(bai\s+(2|thu\s+2|hai|thu\s+hai))\b/.test(text) ||
                   /\b(mo|phat|nghe|bat)\s+(bai\s+2|bai\s+thu\s+2)\b/.test(text);
  if (isSecond) {
    return {
      referenceType: "ordinal",
      index: 2,
      targetSong: context?.recentSongs?.[1] || null,
    };
  }

  // "bài thứ 3", "bài 3", "bài ba", "bài thứ ba"
  const isThird = /\b(bai\s+(3|thu\s+3|ba|thu\s+ba))\b/.test(text) ||
                  /\b(mo|phat|nghe|bat)\s+(bai\s+3|bai\s+thu\s+3)\b/.test(text);
  if (isThird) {
    return {
      referenceType: "ordinal",
      index: 3,
      targetSong: context?.recentSongs?.[2] || null,
    };
  }

  // "còn bài nào khác không", "gợi ý thêm bài", "thêm bài khác", "bài khác đi"
  const isMore = /\b(con\s+bai\s+nao\s+(khac|nua)|bai\s+khac|them\s+bai|goi\s+y\s+them)\b/.test(text);
  if (isMore) {
    return {
      referenceType: "more",
    };
  }

  // "bài của ca sĩ đó ấy", "của ca sĩ đó", "của người đó"
  const isArtistRef = /\b(cua\s+ca\s+si\s+do|cua\s+nguoi\s+do|cua\s+ca\s+si\s+nay)\b/.test(text);
  if (isArtistRef) {
    return {
      referenceType: "artist_ref",
      lastArtist: context?.lastSong?.artists?.[0] || null,
    };
  }

  // Pronoun: "mở nó đi", "phát nó", "bài này", "bài đó"
  const isPronoun = /\b(mo|phat|nghe|bat)\s+(no|cai\s+do|bai\s+do|bai\s+nay)\b/.test(text) ||
                    /\b(bai\s+nay|cai\s+nay|no)\b/.test(text);
  if (isPronoun) {
    return {
      referenceType: "pronoun",
      targetSong: context?.lastSong || context?.recentSongs?.[0] || null,
    };
  }

  // Affirmative confirmations: "có", "bật đi", "phát đi", "mở đi", "ừ", "ok", "nghe luôn"
  const isConfirm = /\b(bat di|phat di|mo di|nghe di|phat luon|bat luon|mo luon)\b/.test(text);
  if (isConfirm) {
    return {
      referenceType: "pronoun",
      targetSong: context?.lastSong || context?.recentSongs?.[0] || null,
    };
  }

  return null;
}

/**
 * Extracts requested number of songs from user prompt (e.g. "cỡ 20 bài", "khoảng 15 bài hát", "10 ca khúc").
 * Returns null if no specific song count is requested.
 */
function extractRequestedCount(prompt = "") {
  if (!prompt || typeof prompt !== "string") return null;

  // 1. Direct digit matching (e.g. "cỡ 20 bài", "khoảng 15 bài hát", "20 ca khúc", "10 track", "5 bài")
  // Ensures we don't accidentally match "1 playlist"
  const match = normalizeText(prompt).match(/\b(\d+)\s*(?:bai|ban|ca khuc|tracks?)\b/);
  if (match && match[1]) {
    const num = parseInt(match[1], 10);
    if (!isNaN(num) && num > 0) return num;
  }

  // 2. Text number in Vietnamese (ordered from longest/multi-word to single-word)
  const norm = normalizeText(prompt);
  const wordMap = [
    { regex: /\b(hai lam|hai mươi lăm|hai nam)\s*(?:bai|ca khuc|track)/i, val: 25 },
    { regex: /\b(hai muoi|hai mươi)\s*(?:bai|ca khuc|track)/i, val: 20 },
    { regex: /\b(ba muoi|ba mươi)\s*(?:bai|ca khuc|track)/i, val: 30 },
    { regex: /\b(muoi lam|mười lăm)\s*(?:bai|ca khuc|track)/i, val: 15 },
    { regex: /\b(muoi|mười)\s*(?:bai|ca khuc|track)/i, val: 10 },
    { regex: /\b(nam|năm)\s*(?:bai|ca khuc|track)/i, val: 5 },
    { regex: /\bhai\s+(?:bai|ca khuc|tracks?)\b/, val: 2 },
    { regex: /\bba\s+(?:bai|ca khuc|tracks?)\b/, val: 3 },
    { regex: /\bbon\s+(?:bai|ca khuc|tracks?)\b/, val: 4 },
  ];
  for (const item of wordMap) {
    if (item.regex.test(norm)) return item.val;
  }

  return null;
}

// A request for a set of songs is not a catalog title, even when it starts with "tìm".
function recommendationFilters(prompt = "") {
  const text = normalizeText(prompt);
  if (!/^(?:(?:ban |hay |vui long )?(?:tim|kiem|goi y|de xuat|cho|xin|chon|can)|(?:minh|toi) (?:can|muon tim|xin)|(?:toi |minh )?dang (?:code|lap trinh) (?:can|muon|cho))\b/.test(text)
      || !/\b(nhac|bai|ca khuc|tracks?|\d+ ban)\b/.test(text)
      || /["“”]/.test(prompt)
      || /\b(playlist|danh sach|loi bai hat|lyrics|doan loi|cau hat|bai ten|co ten|bai thu|bai so|ca si|nghe si|cua|nhu|giong|truoc do|vua roi|dung|tranh|ngoai tru|khong phai|khong thich|khong muon)\b/.test(text)) return null;
  const count = extractRequestedCount(prompt);
  if ((!count || count === 1) && /^(tim|kiem) (?:cho (?:toi|minh) )?(?:mot |1 )?(bai|ca khuc) (?!nhac |khong loi |co vibe )/.test(text)) return null;
  if (/\b(khong can|khong lay|khong co|khong nghe|khong dung|khong chill|khong buon|khong vui|khong cham|khong phat)\b/.test(text)) return null;
  const instrumental = /\b(khong loi|instrumental|no vocals?)\b/.test(text);
  const slow = /\b(nhip cham|tiet tau cham|tempo cham|cham rai|slow|downtempo)\b/.test(text);
  const coding = /\b(code|coding|lap trinh|viet ma)\b/.test(text);
  const chill = /\b(chill|thu gian|chillout)\b/.test(text);
  const focus = /\b(tap trung|focus|de hoc|hoc bai|on thi)\b/.test(text);
  const genre = text.match(/\b(lo[ -]?fi|piano|guitar|jazz|rock|rap|edm|remix)\b/)?.[1]?.replace(/[ -]/g, "");
  const mood = chill ? "chill" : focus ? "focus" :
    /\b(buon|sad)\b/.test(text) && !/\bbuon ngu\b/.test(text) ? "sad" :
    /\b(vui|happy)\b/.test(text.replace(/^vui long /, "")) ? "happy" :
    /\b(soi dong|energetic)\b/.test(text) ? "energetic" : coding ? "focus" : null;
  if (!instrumental && !slow && !mood && !genre) return null;
  if (!count && !/\b(nhac|vibe|vai bai|mot so bai|cac bai|nhung bai|goi y|de xuat)\b/.test(text)) return null;
  if (/\b(buon ngu|tinh tao|tieng anh|tieng viet|nhac viet|nhac trung|nhac han|tu buon den vui)\b/.test(text)) return null;
  return { count: count || 5, instrumental, mood, ...(genre && { genre }),
    ...(slow && /\b(bat buoc|nhat dinh|chi lay|chi chon|chi nhan|phai co|chi nhac)\b/.test(text) && { strictTempo: true }),
    tempo: slow ? "slow" : null, context: coding ? "coding" : null };
}

/**
 * Master Intent Analyzer
 * Takes raw prompt and conversation context, returns structured Intent & Entities.
 */
function analyzeIntent(prompt = "", context = {}) {
  if (needsSongClue(prompt)) return { intent: INTENTS.SEARCH_SONG, needsClarification: true, prompt };
  const identified = identifyLyrics(prompt);
  if (identified) return { intent: INTENTS.SEARCH_SONG, isLyrics: true,
    lyricsSnippet: identified, query: identified, prompt };
  const clean = cleanText(prompt);
  const norm = normalizeText(clean);

  // 1. General Social Chit-Chat / Capabilities / Gratitude
  const isThanks = /\b(cam on|cảm ơn|thank|thanks|cảm ơn nhé|cảm ơn bạn|cam on nhe)\b/.test(norm);
  const isGreeting = /^(chao|xin chao|hi|hello|helo|hey|chao ban|chao em|chao anh)\b/.test(norm);
  const isCapability = /(giup gi|lam duoc gi|khap nang|ban la ai|tro ly gi|chuc nang|co the giup gi)/.test(norm);

  if (isThanks || isGreeting || isCapability) {
    return {
      intent: INTENTS.GENERAL_CHAT,
      subType: isThanks ? "thanks" : isGreeting ? "greeting" : "capability",
      prompt: clean,
    };
  }

  // 2. Multi-turn Follow-up Context Check
  const followUpRef = extractContextReference(clean, context);
  if (followUpRef) {
    return {
      intent: INTENTS.FOLLOW_UP,
      referenceType: followUpRef.referenceType,
      index: followUpRef.index || null,
      targetSong: followUpRef.targetSong || null,
      lastArtist: followUpRef.lastArtist || null,
      prompt: clean,
    };
  }

  // 3. Lyrics Search Check
  const isLyrics = /\b(lyrics|lyric|loi bai hat|loi bai|doan loi|cau hat|doan hat|loi co cau|cau hat la|nho mot doan|nho 1 doan|bai gi co cau|bai nao co cau|bai hat co loi|tim bai theo loi)\b/i.test(norm) ||
                   /\b(la bai gi|thuoc bai nao|thuoc bai gi)\b/i.test(norm);
  if (isLyrics) {
    const snippet = extractLyricsSnippet(clean);
    return {
      intent: INTENTS.SEARCH_SONG,
      isLyrics: true,
      lyricsSnippet: snippet,
      query: snippet,
      prompt: clean,
    };
  }

  const explicitArtist = extractExplicitArtistQuery(clean);
  if (explicitArtist) {
    const isPlayDirect = /\b(phat|bat|mo|play)\b/i.test(norm);
    return {
      intent: INTENTS.SEARCH_ARTIST,
      artistName: explicitArtist,
      action: isPlayDirect ? "play" : "search",
      prompt: clean,
    };
  }

  // Specific existence checks must be resolved before genre/country matching.
  const filters = recommendationFilters(clean);
  if (filters) return { intent: INTENTS.RECOMMEND_SONG, ...filters, prompt: clean };
  // Otherwise titles containing aliases such as "Việt", "Hoa", "Chinese" can
  // be converted into broad genre searches and return unrelated songs.
  const existenceTitle = extractSpecificSongExistenceTitle(clean);
  if (existenceTitle) {
    return {
      intent: INTENTS.SEARCH_SONG,
      songTitle: existenceTitle,
      query: existenceTitle,
      action: "search",
      prompt: clean,
    };
  }

  // 4. Create Playlist Intent
  const wantsWakeUp = /\bbuon ngu\b/.test(norm) && /\b(tinh tao|tinh ngu|bung tinh|tinh han|het buon ngu)\b/.test(norm)
    && !/\b(khong|dung|tranh) (?:muon |can )?(?:tinh tao|tinh ngu|bung tinh|tinh han)\b/.test(norm);
  const moodPattern = /\b(buon|sad|chill|vui|happy|soi dong|energetic|tap trung|focus|ngu|sleep|lang man|romantic|party|thu gian)\b/i;
  const isCreatePlaylist = /\b(tao playlist|tao danh sach|lap danh sach phat|lap playlist|lam playlist|build playlist|tao 1 playlist|tao mot playlist|goi y playlist|de xuat playlist)\b/i.test(norm) ||
    (/\b(cho toi|cho minh|cho em|nghe)\s+(?:1\s+|mot\s+)?(?:nhac|playlist)\b/i.test(norm) && moodPattern.test(norm)) ||
    (/\b(?:playlist|danh sach|tuyen tap)\b/i.test(norm) && moodPattern.test(norm));
  if (isCreatePlaylist) {
    const genreInfo = resolveGenreFromPrompt(clean);
    const moodMatch = norm.replace(/\bbuon ngu\b/g, "buonngu").match(moodPattern);
    const count = extractRequestedCount(clean);
    return {
      intent: INTENTS.CREATE_PLAYLIST,
      genre: wantsWakeUp ? null : genreInfo?.topicName || null,
      mood: wantsWakeUp ? "energetic" : moodMatch?.[1] || null,
      count: count || null,
      prompt: clean,
    };
  }

  // 5. Search by Artist
  // e.g. "Ca sĩ Phi Nhung có bài nào không?", "có nhạc Sơn Tùng không?", "bài của Đen Vâu"
  const isArtistQuery = /\b(ca si|nghe si|artist|singer|nhac cua|bai cua|bai hat cua|ca khuc cua)\b/i.test(norm) ||
                        /\b(co bai nao khong|co nhac cua|co bai cua)\b/i.test(norm);
  const detectedArtist = resolveArtistFromPrompt(clean);
  if (isArtistQuery && detectedArtist) {
    const isPlayDirect = /\b(phat|bat|mo|play)\b/i.test(norm);
    return {
      intent: INTENTS.SEARCH_ARTIST,
      artistName: detectedArtist,
      action: isPlayDirect ? "play" : "search",
      prompt: clean,
    };
  }

  // 8. Play Specific Music Command (Checked before generic genre match if it specifies a title)
  // e.g. "phát bài Lạc Trôi", "bật bài Nơi Này Có Anh", "mở ca khúc Ánh Nắng Của Anh", "phát nhạc Sơn Tùng"
  const isPlayCommand = /^(phat|phát|bat|bật|mo|mở|play)\s+(bai|bài|ca\s+khuc|ca\s+khúc|bai\s+hat|bài\s+hát|nhac|nhạc)?\s+/i.test(clean);
  if (isPlayCommand) {
    const rawTitle = clean
      .replace(/^(phat|phát|bat|bật|mo|mở|play)\s+(bai|bài|ca\s+khuc|ca\s+khúc|bai\s+hat|bài\s+hát|nhac|nhạc)?\s+/i, "")
      .replace(/\s*(di|đi|luon|luôn|nghe|nha|nhé)\s*$/i, "")
      .trim();

    // Check if the target is actually an artist or genre (e.g. "phát nhạc Trung", "phát nhạc Sơn Tùng")
    const genreInPlay = resolveGenreFromPrompt(rawTitle);
    const artistInPlay = resolveArtistFromPrompt(rawTitle);

    if (genreInPlay) {
      return {
        intent: INTENTS.PLAY_MUSIC,
        genre: genreInPlay.topicName,
        action: "play",
        prompt: clean,
      };
    }
    if (artistInPlay) {
      return {
        intent: INTENTS.PLAY_MUSIC,
        artistName: artistInPlay,
        action: "play",
        prompt: clean,
      };
    }

    return {
      intent: INTENTS.PLAY_MUSIC,
      songTitle: rawTitle,
      query: rawTitle,
      action: "play",
      prompt: clean,
    };
  }

  // 6. Search by Genre / Country / Category
  if (wantsWakeUp) return { intent: INTENTS.RECOMMEND_SONG, mood: "energetic", prompt: clean };
  // e.g. "Muốn nghe nhạc Trung thì nghe bài nào?", "gợi ý nhạc US-UK", "nhạc EDM nghe bài nào"
  const genreMatch = resolveGenreFromPrompt(clean);
  if (genreMatch) {
    const isPlayDirect = /\b(phat|phát|bat|bật|mo|mở|play)\b/i.test(norm);
    const isRecommend = /\b(goi y|gợi ý|de xuat|đề xuất|recommend|nghe bai nao|nghe bài nào|co bai gi|có bài gì|bai nao hay|bài nào hay|muon nghe|muốn nghe)\b/i.test(norm);
    return {
      intent: isRecommend ? INTENTS.RECOMMEND_SONG : (isPlayDirect ? INTENTS.PLAY_MUSIC : INTENTS.SEARCH_GENRE),
      genre: genreMatch.topicName,
      genreKeyword: genreMatch.matchedKeyword,
      mood: genreMatch.topicName === "Sad" ? "sad" : (genreMatch.topicName === "Chill" ? "chill" : null),
      action: isPlayDirect ? "play" : "search",
      prompt: clean,
    };
  }

  // 7. Recommend Songs by Mood / Feelings
  // e.g. "Có bài nào buồn buồn không?", "có bài chill nào không?", "cho xin vài bài nghe lúc tâm trạng"
  const isMoodRecommend = /\b(bai nao|co bai|goi y|de xuat|cho|muon nghe|nghe bai)\b/i.test(norm) &&
                          /\b(buon|buon buon|chill|vui|tam trang|suy|thu gian|nhe nhang|nhe|soi dong)\b/i.test(norm);
  if (isMoodRecommend) {
    let targetMood = "chill";
    if (/\b(buon|buon buon|suy|tam trang|khoc|that tinh)\b/i.test(norm)) targetMood = "sad";
    else if (/\b(vui|soi dong|quay|nang luong)\b/i.test(norm)) targetMood = "energetic";
    else if (/\b(tap trung|hoc)\b/i.test(norm)) targetMood = "focus";

    return {
      intent: INTENTS.RECOMMEND_SONG,
      mood: targetMood,
      genre: targetMood === "sad" ? "Sad" : (targetMood === "chill" ? "Chill" : null),
      prompt: clean,
    };
  }

  // 9. Specific Song Search by Title
  // e.g. "tìm bài Lạc Trôi", "bài Em Của Ngày Hôm Qua"
  const isSongSearch = /\b(tim|kiem|co bai|ten la|co ten)\b/i.test(norm);
  if (isSongSearch) {
    const cleanedTitle = clean
      .replace(/\b(tìm|kiếm|cho tôi|bài hát|bài|ca khúc|tên là|có tên|có chữ)\b/gi, "")
      .trim();
    return {
      intent: INTENTS.SEARCH_SONG,
      songTitle: cleanedTitle || clean,
      query: cleanedTitle || clean,
      action: "search",
      prompt: clean,
    };
  }

  // Default: Treat as general music recommendation / search
  return {
    intent: detectedArtist ? INTENTS.SEARCH_ARTIST : INTENTS.RECOMMEND_SONG,
    artistName: detectedArtist || null,
    query: clean,
    prompt: clean,
  };
}

module.exports = {
  INTENTS,
  GENRE_TOPIC_MAP,
  TOPIC_DB_ALIASES,
  ARTIST_ALIASES,
  cleanText,
  resolveGenreFromPrompt,
  extractExplicitArtistQuery,
  needsSongClue,
  referencesPreviousLyric,
  extractSpecificSongExistenceTitle,
  isExactSongTitleMatch,
  resolveArtistFromPrompt,
  extractContextReference,
  extractLyricsSnippet,
  identifyLyrics,
  extractRequestedCount,
  recommendationFilters,
  analyzeIntent,
};
