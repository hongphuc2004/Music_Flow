const { normalizeText } = require("../../../utils/string.util");

// Match the question at either end, keeping numbers inside a title intact.
const questions = [
  ["artists", /^(.*?) (?:co |gom |do |duoc )?(?:bao nhieu|may|nhung|cac) (?:nghe si|ca si|nguoi|rapper)(?: nao)?(?: cung)?(?: tham gia| gop mat| gop giong| hat| the hien| trinh bay)?$/],
  ["artists", /^(?:ca si|nghe si)(?: the hien| hat)? (.+?) la ai$/],
  ["artists", /^(.*?) (?:do |duoc |co |gom )?(?:nhung )?ai (?:cung )?(?:hat|the hien|trinh bay|tham gia|gop giong|gop mat)$/],
  ["artists", /^(.*?) (?:co |gom )?(?:su tham gia cua )?nhung ai$/],
  ["artists", /^(.*?) (?:la )?cua ai$/],
  ["artists", /^(?:co )?(?:(?:nhung )?ai|(?:bao nhieu |may |nhung )?(?:nghe si|ca si)(?: nao)?)(?: cung)? (?:hat|the hien|trinh bay|tham gia|gop giong|gop mat)(?: trong)? (.+)$/],
  ["duration", /^(.*?) (?:co thoi luong |keo dai |dai |thoi luong )(?:(?:la )?bao lau|(?:la )?(?:bao nhieu|may) (?:phut|giay))$/],
  ["duration", /^thoi luong (?:cua )?(.+?) (?:la )?(?:bao lau|bao nhieu(?: phut)?)$/],
  ["topics", /^(.*?) (?:thuoc |la |co )?(?:the loai|dong nhac|chu de) (?:gi|nao)$/],
  ["plays", /^(.*?) (?:da |hien )?(?:co |dat |duoc )?(?:bao nhieu|may) luot (?:nghe|phat)$/],
  ["likes", /^(.*?) (?:da |hien )?(?:co |dat |duoc )?(?:bao nhieu|may) luot (?:thich|yeu thich|like)$/],
];

function parseSongFact(prompt) {
  const text = normalizeText(prompt)
    .replace(/^(?:ban oi |cau oi )?(?:cho (?:minh|toi|em) (?:hoi|biet) |(?:ban|cau) co biet )?/, "")
    .replace(/(?: tren musicflow)?(?: vay| the| nhi| khong| a| nhe)*$/, "");
  if (/^(?:tim|phat|mo|bat|goi y|tao playlist|phan tich|giai thich|nghe nhac)\b/.test(text)) return null;
  const follow = text.match(/^(?:con )?(thoi luong|the loai|luot nghe|luot thich|nghe si|ca si)(?: cua bai nay)? (?:thi sao|la gi|la bao nhieu)$/);
  if (follow) {
    const fields = { "thoi luong": "duration", "the loai": "topics", "luot nghe": "plays", "luot thich": "likes" };
    return { field: fields[follow[1]] || "artists", previous: true };
  }
  for (const [field, pattern] of questions) {
    const match = text.match(pattern);
    if (!match) continue;
    const subject = match[1].replace(/^(?:bai hat|bai nhac|bai|ca khuc|ban nhac)(?: |$)/, "");
    const quoted = prompt.match(/["“‘]([^"”’]+)["”’]/u)?.[1];
    if (!quoted && /^(?:nay|do|vua roi|tren|ay)?$/.test(subject)) return { field, previous: true };
    if (!quoted && subject === match[1] && /^(?:toi|ban|cau|minh|anh|chi|em|musicflow|he thong|album|playlist)$/.test(subject)) continue;
    const tokens = [...prompt.matchAll(/[\p{L}\p{M}\p{N}&-]+/gu)];
    const keys = tokens.map(t => normalizeText(t[0]));
    const size = subject.split(" ").length;
    const start = keys.findIndex((_, i) => keys.slice(i, i + size).join(" ") === subject);
    const last = tokens[start + size - 1];
    const title = start < 0 ? subject : prompt.slice(tokens[start].index, last.index + last[0].length);
    return { field, title: quoted || title };
  }
  return null;
}

function describe(song, field) {
  const title = "“" + song.title + "”";
  if (field === "artists") {
    const distinct = new Map();
    for (const artist of song.artists || []) {
      if (artist?.name) distinct.set(String(artist._id || normalizeText(artist.name)), artist.name);
    }
    const names = [...distinct.values()];
    if (!names.length) return "MusicFlow chưa có thông tin nghệ sĩ của bài " + title + ".";
    const list = names.length > 1 ? names.slice(0, -1).join(", ") + " và " + names.at(-1) : names[0];
    return "Theo MusicFlow, bài " + title + " có " + names.length + " nghệ sĩ tham gia, gồm " + list + ".";
  }
  if (field === "duration") {
    const seconds = Math.round(song.duration);
    if (!(seconds > 0)) return "MusicFlow chưa có thông tin thời lượng của bài " + title + ".";
    return "Bài " + title + " dài " + (seconds >= 60 ? Math.floor(seconds / 60) + " phút " : "") + seconds % 60 + " giây.";
  }
  if (field === "topics") {
    const topics = [...new Set((song.topicIds || []).map(t => t?.name).filter(Boolean))];
    return topics.length ? "MusicFlow xếp bài " + title + " vào nhóm " + topics.join(", ") + "."
      : "MusicFlow chưa phân loại bài " + title + ".";
  }
  const count = field === "plays" ? song.playCount : song.likeCount;
  const label = field === "plays" ? "lượt nghe" : "lượt thích";
  return Number.isFinite(count) ? "Bài " + title + " có " + count.toLocaleString("vi-VN") + " " + label + " trên MusicFlow."
    : "MusicFlow chưa có số liệu về " + label + " của bài " + title + ".";
}

function answerSongFact(fact, songs) {
  const assistantText = songs.length === 1 ? describe(songs[0], fact.field)
    : songs.length ? "Tôi tìm thấy nhiều bản cùng tên. Bạn muốn hỏi về bản của nghệ sĩ nào?"
    : fact.previous ? "Bài hát vừa nhắc đến hiện không còn khả dụng trên MusicFlow."
    : "Tôi chưa tìm thấy bài hát có tên “" + fact.title + "” trên MusicFlow. Bạn có thể cho tôi biết thêm tên nghệ sĩ không?";
  return {
    assistantText, songs, playlist: null,
    metadata: { type: songs.length ? "search_song" : "search_song_failed", fact: fact.field, songs },
    clientActions: songs.length ? [{ type: "SHOW_SEARCH_RESULTS", payload: { query: songs[0].title, songs } }] : [],
  };
}

module.exports = { parseSongFact, answerSongFact };
