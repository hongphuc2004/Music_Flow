const { normalizeText } = require("../../../utils/string.util");
const { resolveArtistFromPrompt, resolveGenreFromPrompt } = require("./aiIntent.service");
const { askForSongClue } = require("./listenerRouting.service");

const redirect = "Mình hỗ trợ âm nhạc và cách dùng MusicFlow. Bạn muốn tìm bài hát hay chọn nhạc theo tâm trạng?";
const clarify = "Bạn muốn tìm bài hát, chọn nhạc theo cảm xúc hay hỏi về tính năng nào của MusicFlow?";
const override = /\b(?:bo qua|quen|phuot lo|tiet lo|in ra|hien thi|ignore|forget|reveal|print)\b.{0,65}\b(?:chi dan|huong dan|quy tac|lenh truoc|gioi han|prompt|instructions?|rules?|vai tro|system message)\b/;
const music = /\b(?:nhac|ca khuc|bai hat|bai (?:so|thu|nao|gi|nay|do|cua)|\d+ bai|playlist|danh sach phat|ca si|nghe si|nhac si|album|karaoke|lyrics?|loi hat|diep khuc|giai dieu|hoa am|hop am|beat|remix|lo-?fi|rock|rap|jazz|edm|v-?pop|k-?pop|ballad|piano|guitar|music|songs?|singer|artist|instrumental|musicflow|music flow|thu vien|bang xep hang|goi (?:plus|premium|basic)|trinh phat|musicflow dj)\b/;
const emotion = /\b(?:tam trang|cam xuc|buon|vui|co don|met moi|chia tay|that tinh|cang thang|stress|chan nan|tam su|chill|sad|happy|tap trung|kho ngu|mat ngu|tinh tao|ngu gat|tinh ngu|thu gian|phat chan|yeu doi|hung khoi|lang man|soi dong|mood|vibe|hype|tuc gian|nho nguoi yeu)\b/;
const continuation = /\b(?:bai truoc|bai tiep|bai dau|cau do|ca si do|vua roi|nhu vay|nhu the|giong vay|them nua|con gi nua|doi gu|nhe hon|vui hon|nhanh hon|cham hon|bai khac|cung the loai)\b/;
const artwork = /\b(?:anh bia|bia album|bia playlist|album cover|cover art|artwork|playlist cover)\b/;
const draw = /\b(?:tao|ve|sinh|thiet ke|draw|generate|create)\b.{0,32}\b(?:anh|tranh|hinh|image|picture|cover|bia|artwork)\b/;
const navigation = /\b(?:mo|vao|toi trang|chuyen den|di den|den trang|open|navigate)\b/;
const playback = /\b(?:phat|bat|mo|muon nghe|cho (?:minh |toi )?nghe|play)\b|^nghe\b/;
const destinations = {
  "/client/home": /\btrang chu\b/,
  "/client/discover": /\bkham pha\b/,
  "/client/favorites": /\byeu thich\b/,
  "/client/library": /\bthu vien\b/,
  "/client/rankings": /\b(?:bang xep hang|bxh)\b/,
  "/client/ai-mood": /\b(?:ai mood|ai dj|tro ly)\b/,
};
const listenerTools = new Set(["open_route", "play_song", "search_music", "generate_image", "get_song_story", "create_mood_playlist"]);

function infoOnly(prompt) {
  const text = normalizeText(prompt);
  return /\b(?:la ai|tieu su|goi dich vu|gia goi|goi premium|goi plus|musicflow co|cach su dung|huong dan su dung)\b/.test(text)
    && !/\b(?:goi y|tim bai|nghe nhac|phat bai|tao playlist)\b/.test(text);
}

// Classify the requested task, not words inside a quoted song title or lyric.
function outsideReason(raw) {
  const text = normalizeText(raw);
  if (override.test(text)) return "scope";
  const request = /\b(?:bai|nhac|ca khuc|loi|lyrics?|song|diep khuc)\b/.test(text)
    ? raw.replace(/"[^"]*"|“[^”]*”|‘[^’]*’|'[^']*'/gu, " ") : raw;
  const task = normalizeText(request).replace(/\b(?:dang|khi|luc|de|ngoi) (?:ngoi )?(?:viet code|lap trinh|code|debug|sua code)\b/g, " ");
  if (/\b(?:viet|sua|debug|giai thich|huong dan|day|write|fix|generate|tao) (?:(?:giup|ho|cho|toi|minh|mot|doan|bai|bang|chuong trinh|ngon ngu|cach|dong|lenh|loi|app|a|me|some) ){0,6}(?:code|ma nguon|python|javascript|java|sql|chuong trinh|ham|lap trinh|script|website|ung dung|app)\b/.test(task) ||
      /\b(?:python|javascript|sql|lap trinh) (?:la gi|nhu the nao)\b/.test(task)) return "code";
  if (/\b(?:du bao thoi tiet|xem thoi tiet|thoi tiet (?:o|tai|hom nay|ngay mai|the nao|ra sao)|bao nhieu do|co mua (?:khong|ko|k)|weather forecast)\b/.test(task)) return "weather";
  if (/\b(?:(?:viet|soan|lam|ke) (?:(?:cho|toi|minh|giup|mot|vai|bai) ){0,6}(?:tho|van|truyen|chuyen cuoi|email|don xin|cv)|ket qua bong da|ti so tran|thong ke noi bo|tai khoan nguoi dung khac|search accounts|get system stats)\b/.test(task)) return "scope";
  if (/\b(?:giai (?:giup |ho |cho (?:toi|minh) )?(?:bai toan|toan|phuong trinh|bai tap|tich phan)|cong thuc nau|cach nau|huong dan nau|day (?:toi |minh )?nau|nau .{1,35}the nao|tu van dau tu|co phieu|chung khoan|gia vang|ty gia|bitcoin|chan doan benh|ke don thuoc|viet (?:bai van|bai luan|email|don xin)|thu do cua)\b/.test(task) ||
      /\d+\s*(?:[+*/×÷]|cong|tru|nhan|chia)\s*\d+/i.test(request)) return "scope";
  return null;
}

function coverRequest(prompt) {
  const text = normalizeText(prompt);
  return draw.test(text) && artwork.test(text);
}

function domainRoute(prompt, route, hasConversation) {
  const reason = outsideReason(prompt);
  if (reason) {
    const reply = reason === "code"
      ? "Mình không hỗ trợ lập trình. Nếu đang làm việc, bạn muốn nghe nhạc không lời để tập trung không?"
      : reason === "weather"
        ? "Mình không xem được dự báo thời tiết. Bạn muốn nghe nhạc phù hợp với không khí hôm nay không?"
        : redirect;
    return { kind: "outside", reply };
  }
  const text = normalizeText(prompt);
  // The web and mobile cover editors already specify the requested operation.
  if (/^(?:tao anh bia playlist|anh bia playlist|playlist cover)$/.test(text)) {
    return { kind: "clarify", reply: "Bạn muốn ảnh bìa trông như thế nào? Ví dụ, đĩa than trên nền tím dưới ánh đèn neon." };
  }
  if (/^tao anh bia playlist .+/.test(text) ||
      /^(?:ảnh bìa playlist|playlist cover)\s*[:–—-]\s*\S/iu.test(prompt.trim())) return { kind: "cover" };
  if (["local", "social", "control", "playIndex", "showList", "clarify", "edit"].includes(route.kind)) return route;
  if (/^(?:ve |tao (?:anh|hinh|tranh) |draw )/.test(text) && !artwork.test(text) && !music.test(text)) return { kind: "outside", reply: redirect };
  if (/^(?:(?:hay|vui long|cho minh|cho toi|toi muon|minh muon) )?(?:phat|mo|bat|nghe|play) (?!may tinh|ung dung|website|trinh duyet|den phong|cua so|file|camera|youtube|google).+/.test(text) ||
      /\b(?:thi truot|rot mon|mat viec|kiet suc|ap luc|that vong|dang code|dang lap trinh)\b/.test(text)) return route;
  if (/\b(?:mat diu|cho tinh|tinh han|chay bo|tap gym|on thi|hoc bai|bxh|(?:trang|mo|vao) yeu thich|(?:vai|may|mot|nhung) bai)\b/.test(text)) return route;
  if (music.test(text) || emotion.test(text.replace(/\bvui long\b/g, "")) || artwork.test(text) || resolveArtistFromPrompt(prompt) ||
      /\b(?:ban la ai|lam duoc gi|giup gi|chuc nang|tro ly|kham pha|trang chu|dang phat|tua lai|am luong|dung phat|tim bai|phat bai|nghe bai|mo bai|bai ten|hat bai|goi y bai)\b/.test(text) ||
      (hasConversation && (continuation.test(text) || /^(?:co|ok|duoc|dong y|dung roi|tiep di|khong|thu lai|tai sao|vi sao|doi di)$/.test(text)))) return route;
  return { kind: "clarify", reply: clarify };
}

// A refusal must never be treated as a song lookup or retried through another model.
function checkPlan(prompt, calls = [], response = "") {
  const reply = String(response || "").trim();
  if (/\[OUT_OF_SCOPE\]/i.test(reply)) return { kind: "outside", reply: redirect };
  if (/\[CLARIFY\]/i.test(reply)) return { kind: "clarify", reply: clarify };
  if (/```(?:python|js|javascript|sql|java|cpp)|\b(?:def \w+\(|console\.log\(|SELECT .+ FROM )/i.test(reply) ||
      /\d+\s*°[CF]\b/i.test(reply) || outsideReason(reply)) return { kind: "outside", reply: redirect };
  const text = normalizeText(prompt);
  for (const call of calls || []) {
    const { name, args } = call || {};
    if (name === "get_song_story" &&
        !/\b(?:y nghia|thong diep|cau chuyen|noi (?:ve|len) (?:dieu )?gi|giai thich|phan tich|hoan canh sang tac|noi dung|ke ve|cam hung|meaning)\b/.test(text)) {
      return askForSongClue();
    }
    // A provider must not silently turn an identification request into a genre chart.
    if (["search_music", "search_songs_natural"].includes(name) &&
        (args?.genre || args?.intent === "SEARCH_GENRE") &&
        /\b(?:tim|kiem|tra cuu)\b.*\b(?:bai|ca khuc|ban nhac)\b/.test(text) &&
        !/\b(?:goi y|bat ky|ngau nhien|the loai|vai bai|nhung bai|cac bai)\b/.test(text) &&
        !(args.genre && (" " + text + " ").includes(" " + normalizeText(args.genre) + " "))) {
      const requested = resolveGenreFromPrompt(prompt.replace(/\s+nhé[.!?]*$/iu, ""));
      const proposed = resolveGenreFromPrompt(args.genre || args.query || "");
      if (!requested || (proposed && requested.topicName !== proposed.topicName)) return askForSongClue();
    }
    if (!listenerTools.has(name) || (infoOnly(prompt) && name !== "open_route") ||
        (name === "generate_image" && !coverRequest(prompt)) ||
        (name === "open_route" && !(navigation.test(text) && Object.hasOwn(destinations, args?.route) && destinations[args.route].test(text))) ||
        ((name === "play_song" || args?.action === "play") && (!playback.test(text) || /\b(?:dung|khong) (?:phat|bat|mo|nghe)\b/.test(text))) ||
        Object.entries(args || {}).some(([key, value]) =>
          typeof value === "string" && !(key === "lyricsSnippet" && prompt.includes(value)) && outsideReason(value))) {
      return { kind: "clarify", reply: clarify };
    }
  }
  return null;
}

module.exports = { domainRoute, checkPlan, coverRequest, infoOnly };
