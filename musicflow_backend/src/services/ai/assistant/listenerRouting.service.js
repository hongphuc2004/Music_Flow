const { parsePlayback } = require("./listenerPositions");
const { normalizeText } = require("../../../utils/string.util");
const { ARTIST_ALIASES, INTENTS, recommendationFilters, identifyLyrics, resolveGenreFromPrompt, resolveArtistFromPrompt } = require("./aiIntent.service");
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

// Only route complete, unambiguous commands locally. Keep modifiers and
// references to earlier messages intact for the conversational model.
function routeListener(prompt) {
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
  const words = " " + text + " ";
  if (signals.some(signal => words.includes(" " + signal + " "))) return { kind: "enrich" };
  if (/^(?:(?:tao|lap|lam|goi y|cho toi|cho minh|phat|mo|bat|nghe|tim) )?(?:playlist|danh sach phat|nhac|bai hat|ca khuc|bai)\b/.test(command)
      || /^(?:phat|bat|mo|tim|play|find|search) /.test(command)) {
    return { kind: "gemini" };
  }
  return { kind: "auto" };
}

module.exports = { routeListener, listeningGoal };
