const { normalizeText } = require("../../../utils/string.util");
const { buildSystemInstruction } = require("../../../ai/promptBuilder.service");

// Narrow only self-contained requests. A null scope preserves the conversation.
function listenerScope(prompt) {
  const text = normalizeText(prompt);
  if (
    /\b(nay|do|ay|kia|vua|truoc|tren|dang phat|tiep|khac|them|nhu|giong|lai|tung nghe|gu|thuong nghe|va|roi|sau do|bai (thu )?(\d+|dau|cuoi))\b/.test(
      text,
    ) ||
    /\b(hop voi (toi|minh)|so thich|yeu thich cua|ca nhan|toi thich|minh thich|lan truoc|hom qua|vua nghe|danh cho toi|ke tiep|tien the|dong thoi)\b/.test(
      text,
    ) ||
    /\b(cua ho|cua anh ta|cua co ta|tuong tu|thu hai|thu ba|dau tien|cuoi cung)\b/.test(
      text,
    ) ||
    /[;&+]/.test(prompt)
  )
    return null;
  if (
    /^(mo|den|vao|chuyen den) (trang )?(thu vien|kham pha|bang xep hang|yeu thich|trang chu)$/.test(
      text,
    )
  ) {
    return "open_route";
  }
  if (
    /^(tao|ve|sinh|draw|generate|thiet ke) (mot )?(anh|hinh|tranh|artwork|image) .+/.test(
      text,
    ) &&
    !/\b(tao playlist|tim nhac|phat nhac|mo nhac)\b/.test(text)
  ) {
    return "generate_image";
  }
  if (
    /\b(anh bia|hinh anh|ve tranh|mo trang|thu vien|bang xep hang)\b/.test(text)
  )
    return null;
  if (
    /^(giai thich |phan tich )?(y nghia|thong diep|cau chuyen) (cua )?(bai |ca khuc ).+/.test(
      text,
    )
  ) {
    return "get_song_story";
  }
  if (/\b(y nghia|thong diep|phan tich|cau chuyen)\b/.test(text)) return null;
  if (
    /^(tao|lap|lam) (cho (toi|minh) )?(mot |1 )?(playlist|danh sach phat) .+/.test(
      text,
    )
  ) {
    return "create_mood_playlist";
  }
  if (
    /\b(playlist|danh sach|\d+ (bai|ca khuc)|phat bai|mo bai|nghe bai)\b/.test(
      text,
    )
  )
    return null;
  if (
    /^(tim|kiem|tra) (giup (toi|minh) )?(bai hat|ca khuc|nhac|loi bai hat) .+/.test(
      text,
    ) ||
    /\b(co|cho|goi y|bat|nghe|mo) nhac .+/.test(text)
  )
    return "search_music";
  return null;
}

const descriptions = {
  play_song: "Phát bài theo tên hoặc vị trí trong danh sách vừa gợi ý.",
  search_music:
    "Tìm hoặc gợi ý nhạc. Chỉ dùng action play khi yêu cầu phát ngay.",
  create_mood_playlist:
    "Tạo playlist theo yêu cầu. Chỉ dùng count khi có số lượng, tối đa 20.",
  open_route: "Mở trang người nghe.",
  generate_image: "Chỉ tạo ảnh bìa nhạc khi được yêu cầu rõ ràng.",
  get_song_story: "Giải thích ý nghĩa bài hát.",
};

const fields = {
  index: "Thứ tự từ 1.",
  query: "Từ khóa ngắn.",
  isLyrics: "Tìm bằng lời bài hát.",
  artist: "Giữ nguyên tên nghệ sĩ, không thêm dấu chấm.",
  genre: "Thể loại hoặc quốc gia.",
  lyricsSnippet: "Chỉ trích phần lời bài hát.",
  empathyIntro: "Một câu đồng cảm bằng tiếng Việt.",
};

function scopedTool(tool) {
  const properties = {};
  for (const [key, field] of Object.entries(tool.parameters.properties)) {
    const { description, ...schema } = field;
    if (fields[key]) schema.description = fields[key];
    if (key === "route")
      schema.enum = schema.enum.filter((route) => route.startsWith("/client/"));
    properties[key] = schema;
  }
  return {
    ...tool,
    description: descriptions[tool.name],
    parameters: { ...tool.parameters, properties },
  };
}

// Bound only the context sent upstream. Keep the original turn and DB history intact.
function clip(text, limit) {
  if (text.length <= limit) return text;
  return text.slice(0, limit - 1).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

function recentHistory(history) {
  const recent = history.slice(-6);
  const start = recent.findIndex(message => message.role === "user");
  if (start < 0) return [];
  return recent.slice(start).map(({ role, parts }) => ({
    role, parts: [{ text: clip(parts.map(part => part.text).join("\n"), 400) }],
  }));
}

function listenerRequest({
  prompt,
  scope = listenerScope(prompt),
  declarations,
  history = [],
  summary = "",
  aiMemory,
  mode = "chat",
  pool = true,
}) {
  const tool = scope && declarations.find((item) => item.name === scope);
  const selected = (tool ? [tool] : declarations).map(item =>
    Object.hasOwn(descriptions, item.name) ? scopedTool(item) : item);
  const system = buildSystemInstruction("user", {
    listenerPool: pool,
    mode,
    scope: tool?.name,
    aiMemory: tool ? undefined : aiMemory,
  });
  return {
    declarations: selected,
    system,
    prompt: !tool && summary ? clip(summary, 1200) + "\n" + prompt : prompt,
    history: tool ? [] : recentHistory(history),
  };
}

module.exports = { listenerScope, listenerRequest };
