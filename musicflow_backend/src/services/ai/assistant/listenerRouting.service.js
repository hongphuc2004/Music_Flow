const { parsePlayback } = require("./listenerPositions");
const { parseSongFact } = require("./songFacts");
const { normalizeText } = require("../../../utils/string.util");
const { ARTIST_ALIASES, INTENTS, recommendationFilters, identifyLyrics, resolveGenreFromPrompt, resolveArtistFromPrompt,
  extractSpecificSongExistenceTitle, extractExplicitArtistQuery, needsSongClue } = require("./aiIntent.service");
const { journeyFor } = require("../mood/moodSelection.service");
const { analyzeMood, plainMoodRequest } = require("../mood/moodPlaylist.service");
const { emotionalSignals } = require("../../../ai/rules/intent.json");

const signals = emotionalSignals.map(normalizeText);
const artists = new Map(Object.entries(ARTIST_ALIASES).map(([alias, name]) => [normalizeText(alias), name]));
const controls = [
  [/^(?:(?:tam )?dung(?: nhac| phat nhac| lai)?|tat nhac|pause|stop(?: music)?)$/, "pause", "Tạm dừng nhạc."],
  [/^(?:phat|bat nhac|mo nhac|phat tiep|tiep tuc|tiep tuc phat|tiep tuc nghe|bat lai nhac|resume|play)(?: nhac| music)?$/, "resume", "Phát tiếp nhạc."],
  [/^(?:(?:(?:phat|mo|bat|chuyen sang) )?bai (?:tiep(?: theo)?|sau)|chuyen bai(?: hat)?|bo qua bai nay|qua bai moi|next(?: song)?|skip)$/, "next", "Chuyển sang bài tiếp theo."],
  [/^(?:(?:phat |mo |quay lai )?bai truoc|previous(?: song)?)$/, "previous", "Quay lại bài trước."],
];

function listeningGoal(prompt) {
  const text = normalizeText(prompt);
  const shortAnswer = /^(?:(?:minh|toi) )?(?:muon |can |de )?(?:tinh tao|tinh ngu|de ngu|ngu ngon)(?: hon| di| nhe)?$/.test(text);
  if ((!shortAnswer && !/\b(nhac|bai|ca khuc|nghe|goi y|playlist|danh sach)\b/.test(text)) ||
      /["“”]/.test(prompt) ||
      /\b(?:tim|mo|phat|bat|nghe) (?:bai|ca khuc) (?!nhac )/.test(text) ||
      /\b(cua|ca si|nghe si|khong loi|giong|nhu|loi bai hat|co loi|co cau|co ten|bai ten|y nghia|phan tich|vua roi|bai nay|bai do|gu cua|nhac viet|tieng anh|nhip cham)\b/.test(text)) return null;
  const goal = analyzeMood(prompt);
  if (resolveArtistFromPrompt(prompt)) return null;
  const genre = resolveGenreFromPrompt(prompt);
  if (genre && !["Sleep", "Study", "Sad", "Chill", "WorkOut"].includes(genre.topicName)) return null;
  if (goal.wakeRequest || shortAnswer) return goal;
  if (!goal.score || goal.excludedMoods.includes(goal.mood)) return null;
  const explicit = /\b(nhac|playlist|danh sach|nghe|goi y)\b/.test(text);
  return explicit && (goal.excludedMoods.length ||
    /\b(de ngu|ru ngu|ngu ngon|chay bo|tap gym|buon ngu|muon nghe nhac|can nghe nhac)\b/.test(text)) ? goal : null;
}

function askForSongClue() {
  return { kind: "clarify", songSearch: true,
    reply: "Được chứ! Bạn còn nhớ tên bài hát, tên ca sĩ hoặc một đoạn lời nào không? Chỉ cần một manh mối là tôi có thể tìm giúp bạn." };
}

// A phrase is only a candidate. The catalog must confirm it before changing intent.
function bareLyricCandidate(prompt, route, minWords = 4) {
  if (route.songSearch || !["auto", "clarify", "enrich"].includes(route.kind)) return null;
  const snippet = prompt.replace(/^["'“‘]|["'”’]$/g, "").replace(/\s+/g, " ").trim();
  const text = normalizeText(snippet);
  const words = text.split(" ");
  if (words.length < minWords || words.length > 80 || new Set(words).size < Math.min(3, minWords)) return null;
  if (/^(?:toi|minh|tui) (?:dang|cam thay|thay|buon ngu|met|stress|rat|hoi)\b/.test(text) ||
      /\b(?:muon|can|giup) (?:tinh tao|tinh ngu|de ngu|tap trung|thu gian)\b/.test(text)) return null;
  if (/^(?:tim|kiem|goi y|cho (?:toi|minh) nghe|phat|bat|mo|tao|lam|giup|hay|vui long|musicflow|giai thich|phan tich|dich|viet|toi muon|minh muon|toi can|minh can)\b/.test(text) ||
      /\b(?:playlist|danh sach phat|bai hat|ca khuc|nghe nhac|y nghia|thong diep)\b/.test(text)) return null;
  return snippet;
}

// Called only for the immediate response to a request for a song clue.
function songClueReply(prompt) {
  const text = normalizeText(prompt);
  if (/^(?:(?:toi|minh|tui|em) )?(?:khong (?:biet|nho)(?: gi| nua| ten)?|quen roi|khong|chiu)$/.test(text)) {
    return { ...askForSongClue(), reply: "Bạn có nhớ giọng hát hoặc thể loại nhạc không? Nếu chưa nhớ ra, bạn có thể gửi lại một câu hát bất cứ lúc nào." };
  }
  if (/^(?:ok|co|duoc|vang|uh|um|dung roi|co chu)$/.test(text)) return askForSongClue();
  if (!text || text.split(" ").length > 24 || /[?？]$/.test(prompt) ||
      /^(?:tim|kiem|goi y|tao|mo|bat|phat|nghe|dung|thoi|bo qua|huy|tai sao|lam sao|ban la ai)\b/.test(text)) return null;
  const clue = prompt.replace(/^(?:(?:tên|ten)(?: bài(?: hát)?| bai(?: hat)?)?|(?:ca sĩ|ca si|nghệ sĩ|nghe si)|(?:bài hát|bai hat|bài|bai|ca khúc|ca khuc)(?: (?:có |co )?(?:tên|ten))?)(?:(?: là| la)|\s*:)?\s+/iu, "")
    .replace(/^["'“‘]|["'”’]$/g, "").trim();
  return clue ? { kind: "local", intent: INTENTS.SEARCH_SONG, songTitle: clue, action: "search" } : null;
}

// Only route complete, unambiguous commands locally. Keep modifiers and
// references to earlier messages intact for the conversational model.
function routeListener(prompt) {
  const songFact = parseSongFact(prompt);
  if (songFact) return { kind: "local", songFact };
  if (needsSongClue(prompt)) return askForSongClue();
  const snippet = identifyLyrics(prompt);
  if (snippet) return { kind: "local", intent: INTENTS.SEARCH_SONG, isLyrics: true, lyricsSnippet: snippet };
  const text = normalizeText(prompt);
  const command = text.replace(/^(?:hay |vui long )/, "").replace(/ (?:di|nhe|giup minh|giup toi)$/, "");
  if (/^(?:(?:(?:xin )?chao|hi|hello)(?: ban| cau| ai| dj| musicflow)?|cam on(?: ban| cau)?|thanks?|thank you)$/.test(command)) {
    return { kind: "social" };
  }
  for (const [pattern, control, reply] of controls) {
    if (pattern.test(command)) return { kind: "control", control, reply };
  }
  if (/^(?:(?:dung|khong) (?:phat|bat|mo)(?: nhac)? )?(?:chi )?(?:liet ke|xem lai|hien thi)(?: cac bai| danh sach| playlist)?(?: nay| do| vua roi)?(?: thoi)?(?: dung phat)?$/.test(command)) {
    return { kind: "showList" };
  }
  if (/^(?:phat|bat|mo|nghe) (?:tat ca|ca danh sach|het danh sach|playlist nay|danh sach nay|nhac ngay)$/.test(command)) {
    return { kind: "playIndex", intent: INTENTS.FOLLOW_UP, index: 1, fromHere: true };
  }
  const playback = parsePlayback(command);
  if (playback) return { kind: "playIndex", intent: INTENTS.FOLLOW_UP, ...playback };
  if (journeyFor(prompt)) return { kind: "local", intent: INTENTS.CREATE_PLAYLIST };
  if (plainMoodRequest(command) === "vi") {
    return { kind: "local", intent: INTENTS.CREATE_PLAYLIST };
  }
  const filters = recommendationFilters(prompt);
  if (filters) return { kind: "local", intent: INTENTS.RECOMMEND_SONG, ...filters };
  if (/^(?:(?:toi|minh|tui|em) )?(?:dang )?(?:hoi )?buon ngu(?: qua| roi| ghe| lam)*$/.test(command)) {
    return { kind: "clarify", reply: "Bạn muốn nghe nhạc để dễ ngủ hay cần nhạc sôi động để tỉnh táo hơn?" };
  }
  if (/^(?:(?:toi|minh|tui|em) )?(?:khong|ko|dung|tranh)(?: muon| thich| can| cho| nghe| bat| mo| phat)* nhac (?:buon|vui|chill|soi dong|de ngu)(?: nua)?$/.test(command)) {
    return { kind: "clarify", reply: "Mình sẽ tránh loại nhạc đó. Bạn muốn nghe thể loại hoặc tâm trạng nào thay thế?" };
  }
  const goal = listeningGoal(prompt);
  if (goal) {
    const playlist = /\b(playlist|danh sach)\b/.test(text);
    const play = /^(?:(?:ban|hay|vui long) )?(?:bat|mo|phat|play)\b/.test(text);
    return { kind: "local", intent: playlist ? INTENTS.CREATE_PLAYLIST : INTENTS.RECOMMEND_SONG,
      goal, action: play ? "play" : "search" };
  }

  const music = command.match(/^(?:(?:tao|lap|lam|goi y|cho toi|cho minh|phat|mo|bat|nghe) )?(?:(?:mot |1 )?(?:playlist|danh sach phat) )?(?:(\d+) (?:bai(?: hat)?|ca khuc) )?(?:nhac )?(buon|vui|chill|thu gian|tap trung|lang man|soi dong|nang luong|party|de ngu|lofi)$/);
  if (music && /\b(nhac|playlist|danh sach phat|bai|ca khuc)\b/.test(command)) {
    return { kind: "local", intent: INTENTS.CREATE_PLAYLIST, count: Number(music[1]) || null };
  }

  const request = command.match(/^(phat|mo|bat|nghe|tim|goi y) (?:nhac|bai hat)(?: cua)? (.+)$/);
  const artist = request && artists.get(request[2]);
  if (artist) {
    const action = ["tim", "goi y"].includes(request[1]) ? "search" : "play";
    return { kind: "local", intent: INTENTS.SEARCH_ARTIST, artist, action };
  }

  if (/\b(y nghia|thong diep|phan tich|loi bai hat|lyrics|diep khuc)\b/.test(text)
      || /^(tao|ve|sinh|draw|generate|create) (?:mot )?(anh|hinh|tranh|image|artwork)\b/.test(text)) {
    return { kind: "gemini" };
  }
  if (/^(?:tim|kiem|co) (?:(?:(?:cho|giup) (?:toi|minh) )?(?:(?:mot|1) )?(?:bai(?: hat)?|ca khuc)|ca si|nghe si) .+/.test(text)) {
    const performer = extractExplicitArtistQuery(prompt);
    if (performer) return { kind: "local", intent: INTENTS.SEARCH_ARTIST, artist: performer, action: "search" };
    if (extractSpecificSongExistenceTitle(prompt)) return { kind: "local", intent: INTENTS.SEARCH_SONG };
  }
  const directPlay = prompt.trim().match(/^(?:(?:hãy|hay|vui lòng|vui long)\s+)?(?:phát|phat|bật|bat|mở|mo|play)\s+(?:(?:bài|bai)(?: hát| hat)?|ca khúc|ca khuc)\s+(.+)$/i);
  if (directPlay && !/\b(?:ngau nhien|bat ky|trong danh sach|cua toi|vua roi|dau tien|bai nay|bai do|bai cua|bai hat cua|bai khac|nhung|roi phat|sau do)\b/.test(text)) {
    const songTitle = directPlay[1].replace(/["“”]/g, "").replace(/[?!.]+$/, "").trim();
    if (songTitle) return { kind: "local", intent: INTENTS.PLAY_MUSIC, action: "play", songTitle };
  }
  const words = " " + text + " ";
  if (signals.some(signal => words.includes(" " + signal + " "))) return { kind: "enrich" };
  if (/^(?:(?:tao|lap|lam|goi y|cho toi|cho minh|phat|mo|bat|nghe|tim) )?(?:playlist|danh sach phat|nhac|bai hat|ca khuc|bai)\b/.test(command)
      || /^(?:phat|bat|mo|tim|play|find|search) /.test(command)) {
    return { kind: "gemini" };
  }
  return { kind: "auto" };
}

module.exports = { routeListener, listeningGoal, askForSongClue, songClueReply, bareLyricCandidate };
