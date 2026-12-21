const { normalizeText } = require("../utils/string.util");
const { ARTIST_ALIASES, INTENTS } = require("./aiIntent.service");
const { journeyFor } = require("./moodSelection.service");
const { emotionalSignals } = require("../ai/rules/intent.json");

const signals = emotionalSignals.map(normalizeText);
const artists = new Map(Object.entries(ARTIST_ALIASES).map(([alias, name]) => [normalizeText(alias), name]));
const controls = [
  [/^(?:(?:tam )?dung nhac|tam dung|tat nhac|pause|stop music)$/, "pause", "Tạm dừng nhạc."],
  [/^(?:phat tiep|tiep tuc phat|tiep tuc nghe|bat lai nhac|resume|resume music)(?: nhac)?$/, "resume", "Phát tiếp nhạc."],
  [/^(?:bai tiep(?: theo)?|chuyen bai|bo qua bai nay|qua bai moi|next(?: song)?|skip)$/, "next", "Chuyển sang bài tiếp theo."],
  [/^(?:bai truoc|quay lai bai truoc|previous(?: song)?)$/, "previous", "Quay lại bài trước."],
];

// Only route complete, unambiguous commands locally. Keep modifiers and
// references to earlier messages intact for the conversational model.
function routeListener(prompt) {
  const text = normalizeText(prompt);
  const command = text.replace(/^(?:hay |vui long )/, "").replace(/ (?:di|nhe|giup minh|giup toi)$/, "");
  if (/^(?:(?:xin )?chao(?: ban| ai| dj)?|hi|hello|cam on(?: ban)?|thanks?|thank you)$/.test(command)) {
    return { kind: "social" };
  }
  for (const [pattern, control, reply] of controls) {
    if (pattern.test(command)) return { kind: "control", control, reply };
  }
  if (journeyFor(prompt)) return { kind: "local", intent: INTENTS.CREATE_PLAYLIST };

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

module.exports = { routeListener };
