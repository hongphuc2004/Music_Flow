export function formatTime(seconds) {
  const time = Math.max(0, Number(seconds) || 0);
  const pad = value => String(Math.floor(value)).padStart(2, '0');
  return pad(time / 60) + ':' + pad(time % 60) + '.' + Math.floor((time % 1) * 10);
}
