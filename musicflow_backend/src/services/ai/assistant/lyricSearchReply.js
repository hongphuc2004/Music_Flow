const { normalizeText } = require("../../../utils/string.util");
const { listenerPool } = require("../providers/textPool.service");

// Cache only unfilled wording. The excerpt and artist stay in MusicFlow.
const replies = new Map();

async function wording(kind, askArtist, tier) {
  const followUp = askArtist
    ? "Bạn có nhớ ai hát bài này không?"
    : "Bạn có nhớ thêm câu nào ngay trước hoặc sau đoạn này không?";
  const fallback = "Tôi chưa tìm thấy bài hát nào [MATCH] trong hệ thống MusicFlow. " + followUp;
  if (!tier) return fallback;
  const key = [tier, kind, askArtist].join("/");
  const cached = replies.get(key);
  if (cached?.expires > Date.now()) return cached.text;
  try {
    const { text, calls } = await listenerPool.run(tier, {
      system: "Trả lời tự nhiên bằng hai câu tiếng Việt. Câu đầu xưng Tôi, báo chưa tìm thấy bài hát nào trong hệ thống MusicFlow. Đặt [MATCH] ngay sau 'bài hát nào' để hệ thống chèn tiêu chí. Câu hỏi sau bắt đầu bằng Bạn. Không đoán tên bài, ca sĩ hoặc lời.",
      prompt: "Tìm theo " + kind + ". " + (askArtist
        ? "Hỏi xem bạn ấy có nhớ người thể hiện bài hát không."
        : "Hỏi xem bạn ấy có nhớ thêm lời ngay trước hoặc sau phần này không. Không hỏi về ca sĩ."),
      history: [], declarations: [], maxOutputTokens: 96,
    }, Date.now() + 3000);
    const reply = text?.trim().replace(/\s+/g, " ");
    const parts = reply?.match(/^(Tôi [^.?!]{20,110})\. (Bạn [\p{Ll}\p{M} ,]{8,135}\?)$/u);
    const topic = askArtist ? /\b(?:ai hat|ca si|nghe si|the hien|trinh bay|giong hat)\b/
      : /\b(?:truoc|sau|tiep theo|ke tiep)\b/;
    const validResult = parts && parts[1].includes("chưa tìm thấy bài hát nào [MATCH]") &&
      parts[1].includes("MusicFlow") && /^[\p{Ll} ,]+$/u.test(
        parts[1].slice(1).replace("[MATCH]", "").replace("MusicFlow", ""));
    if (!calls.length && validResult && topic.test(normalizeText(parts[2]))) {
      replies.set(key, { text: reply, expires: Date.now() + 3600000 });
      return reply;
    }
  } catch {
    // A wording failure must not hide the completed catalog search.
  }
  return fallback;
}

async function lyricSearchMiss({ prompt, snippet, artist, tier }) {
  const frame = normalizeText(prompt).replace(normalizeText(snippet), " ");
  const kind = /\b(?:diep khuc|chorus|hook)\b/.test(frame) ? "điệp khúc"
    : /\b(?:cau hat|co cau|chua cau)\b/.test(frame) || /(?:^|\s)câu\s/iu.test(prompt.replace(snippet, ""))
      ? "câu hát" : "đoạn lời";
  const knowsArtist = artist || /\b(?:ca si|nghe si|do .+ (?:hat|the hien))\b/.test(frame);
  const askArtist = !knowsArtist && (kind === "điệp khúc" || /\b(?:chi nho|khong nho them)\b/.test(frame));
  const subject = artist ? " do " + artist + " thể hiện" : "";
  const reply = await wording(kind, askArtist, tier);
  return reply.replace("[MATCH]", () => (subject + " có " + kind + " “" + snippet + "”").trim());
}

module.exports = { lyricSearchMiss };
