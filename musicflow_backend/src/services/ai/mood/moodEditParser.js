const { number, position } = require("../assistant/listenerPositions");
const { normalizeText } = require("../../../utils/string.util");

function parseArtistAddition(text) {
  const match = text.match(/^(tron(?: lan)?|xen ke|chen|mix|them|bo sung)(?: them)?(?: cho (?:toi|minh))? (?:(hai muoi|muoi [a-z]+|[a-z]+|\d{1,3}) )?(?:bai(?: hat)?|ca khuc|nhac)(?: nua)? cua (?:ca si |nghe si )?(.+?)(?: vao (?:do|day|playlist|danh sach(?: phat)?)(?: nay| tren| vua roi)?)?$/);
  if (!match) return null;
  const [, verb, amount, artistName] = match;
  const count = !amount ? 5 : number(amount);
  if (count === null) return null;
  return { kind: "add", artistName, count, interleave: !["them", "bo sung"].includes(verb) };
}

function parseStep(prompt, hasConversation) {
  const text = normalizeText(prompt).replace(/^(?:hay |giup toi |ban |cho minh |cho (?=them ))+/, "")
    .replace(/ (?:nhe|nha|di|giup minh|giup toi|cho toi|cho minh)$/, "")
    .replace(/^(them|bo sung|bo|xoa|loai|giu|chi giu) (.+?) (?=bai\b)/, (all, verb, word) =>
      number(word) !== null ? verb + " " + number(word) + " " : all)
    .replace(/^(them|bo sung) (\d+) bai (?:vao do|cung phong cach|cung the loai)$/, "$1 $2 bai");
  if (hasConversation && /^(?:(?:doi|chuyen|thay)(?: playlist| danh sach)?(?: sang| thanh| bang)? |cho toi |chi lay |chi )?(?:nhac viet(?: nam)?|nhac tieng viet|tieng viet|v[ -]?pop)(?: thoi| co)?$/.test(text)) {
    return { kind: "vietnamese" };
  }
  const artistAddition = parseArtistAddition(text);
  if (artistAddition) return artistAddition;
  const add = text.match(/^(?:them|bo sung)(?: cho (?:toi|minh))?(?: (\d{1,3}))? (?:bai(?: hat)?|ca khuc)(?: nua| vao playlist(?: nay)?)?(?: uu tien (nhac viet|v pop|vpop))?$/);
  if (add) return { kind: "add", count: Number(add[1] ?? 5), preferVietnamese: Boolean(add[2]) };
  const tail = text.match(/^(?:bo|xoa|loai) (\d{1,2}) bai cuoi$/);
  if (tail) return { kind: "remove", last: Number(tail[1]) };
  const keep = text.match(/^(?:chi )?giu(?: lai)? (\d+) bai (dau|cuoi)(?: tien| cung)?$/);
  if (keep) return { kind: "keep", count: Number(keep[1]), end: keep[2] === "cuoi" };
  const only = text.match(/^(?:chi )?giu(?: lai)? (?:cac )?(?:bai(?: hat)?|nhac) cua (.+)$/);
  if (only) return { kind: "keep", artist: only[1] };
  if (/^(?:xao tron|tron deu|dao thu tu|shuffle)(?: danh sach| playlist)?(?: nay)?$/.test(text)) return { kind: "shuffle" };
  if (/^(?:hoan tac|quay lai (?:danh sach|playlist) truoc)$/.test(text)) return { kind: "undo" };
  const track = text.match(/^(doi|thay|bo|xoa|loai) (?:cac )?(?:bai(?: hat)?|ca khuc) (.+?)(?: (?:thanh|bang) (?:bai khac|(?:bai(?: hat)?|nhac) cua (.+)))?$/);
  if (track) {
    const remove = ["bo", "xoa", "loai"].includes(track[1]);
    const values = track[2].split(/ (?:va|voi) (?:bai )?/).map(position);
    if (values.every(n => n !== null) && (remove || values.length === 1)) {
      const indexes = values.map(n => n === "last" ? n : n - 1);
      if (indexes.length > 1) return { kind: "remove", indexes: [...new Set(indexes)] };
      return { kind: remove ? "remove" : "replace", index: indexes[0],
        ...(track[3] && !remove && { artistName: track[3] }) };
    }
  }
  const artist = text.match(/^(?:bo|loai|xoa|khong lay|khong nghe) (?:tat ca )?(?:(?:cac|nhung|may) )?(?:bai(?: hat)?|nhac|ca khuc) (?:cua (.+)|do (.+) hat)$/);
  if (artist) return { kind: "artist", artist: artist[1] || artist[2] };
  const namedArtist = text.match(/^(?:bo|loai|xoa) nhac (.+) khoi (?:playlist|danh sach)(?: nay)?$/);
  if (namedArtist) return { kind: "artist", artist: namedArtist[1] };
  const namedTrack = text.match(/^(?:bo|loai|xoa) bai (.+) khoi (?:do|playlist|danh sach)(?: nay)?$/);
  if (namedTrack) return { kind: "remove", trackName: namedTrack[1] };
  if (/^(?:tao lai|doi|lam lai) (?:toan bo )?(?:playlist|danh sach phat)(?: nay| khac)?$/.test(text)) return { kind: "renew" };
  return null;
}

function parseEdit(prompt, hasConversation = true) {
  const text = normalizeText(prompt.replace(/(\d)\s*,\s*(?=\d)/g, "$1 va "));
  const clauses = text.split(/ (?:roi|sau do|va) (?=(?:them|bo|loai|xoa|doi|thay|giu|chi giu|xao tron|(?:\d+|[a-z]+(?: [a-z]+)?) bai cua) )/);
  if (clauses.length === 1) return parseStep(text, hasConversation);
  const steps = [];
  for (const clause of clauses) {
    const step = parseStep(clause, hasConversation) ||
      (steps.at(-1)?.artistName && parseArtistAddition("them " + clause));
    if (!step || step.kind === "undo") return null;
    steps.push(step);
  }
  return { kind: "batch", steps };
}

module.exports = { parseEdit };
