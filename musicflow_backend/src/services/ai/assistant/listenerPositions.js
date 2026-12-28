// Interpret numbers only inside command slots. Names and titles stay intact.
const units = ["khong", "mot", "hai", "ba", "bon", "nam", "sau", "bay", "tam", "chin"];
function number(value) {
  if (/^\d{1,3}$/.test(value)) return Number(value);
  if (value === "hai muoi") return 20;
  if (value === "muoi") return 10;
  const teen = value.startsWith("muoi ");
  const word = teen ? value.slice(5) : value;
  const digit = word === "tu" ? 4 : teen && word === "lam" ? 5 : units.indexOf(word);
  return digit < 0 ? null : (teen ? 10 : 0) + digit;
}

function position(value) {
  const slot = value.replace(/^(?:thu|so) /, "");
  if (["dau", "dau tien", "nhat"].includes(slot)) return 1;
  if (["cuoi", "cuoi cung"].includes(slot)) return "last";
  return number(slot);
}

function parsePlayback(command) {
  const match = command.match(/^(?:phat|mo|bat|nghe|cho (?:toi |minh )?nghe) (tu )?(?:bai(?: hat)?|ca khuc) (.+?)(?: trong (?:danh sach|playlist)(?: nay| do)?)?$/);
  if (!match) return null;
  const index = position(match[2]);
  if (index === null) return null;
  return { index, fromHere: Boolean(match[1]) };
}

module.exports = { number, position, parsePlayback };
