import { parseLyrics } from '../../utils/lyrics.js';

const clean = text => text.normalize('NFC').trim().replace(/\s+/g, ' ');

// Mirror the worker's check for old jobs and imported LRC files. A long
// instrumental break merits a listen, but does not prove words are missing.
function findGap(lines, duration) {
  if (!lines.length || !(duration > 0)) return null;
  const times = [0, ...lines.map(line => line.time), Number(duration)];
  let gap = null;
  for (let i = 1; i < times.length; i++) {
    const seconds = times[i] - times[i - 1];
    if (seconds >= Math.max(60, duration * 0.35) && seconds > (gap?.seconds || 0)) {
      gap = { start: times[i - 1], end: times[i], seconds };
    }
  }
  if (!gap) return null;
  const words = lines.reduce((n, line) => n + line.text.trim().split(/\s+/).length, 0);
  return { ...gap, severe: lines.length * 15 < duration && words * 2 < duration };
}

// This measures text at each line position, never acoustic accuracy.
export function reviewLrc(plain, lrc, job, duration) {
  if (!lrc?.trim()) return null;
  const expected = (plain || '').split(/\r?\n/).map(clean).filter(Boolean);
  const parsed = parseLyrics(lrc);
  const lines = parsed.isSynced ? parsed.lines : [];
  const total = Math.max(expected.length, lines.length);
  let matched = 0;
  let firstMismatch = 0;
  for (let i = 0; i < total; i++) {
    if (expected[i] && lines[i] && expected[i] === clean(lines[i].text)) matched++;
    else if (!firstMismatch) firstMismatch = i + 1;
  }
  const badRow = lrc.split(/\r?\n/).findIndex(row => {
    const text = row.trim();
    if (!text || /^\[(ti|ar|al|by|offset|length|re|ve):[^\]]*\]$/i.test(text)) return false;
    const tags = [...text.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    return !tags.length || tags.some(([, m, s, f = '0']) =>
      Number(s) >= 60 || (duration > 0 && Number(m) * 60 + Number(s) + Number('0.' + f) > duration));
  });
  const duplicate = lines.findIndex((line, i) => i && line.time === lines[i - 1].time);
  const status = job?.qualityStatus ?? job?.result?.qualityStatus;
  const gap = findGap(lines, duration);
  const auto = Boolean(job?.normalizedTranscript || job?.rawTranscript || job?.result?.rawTranscript);
  // Old transcription jobs have word timings but no validator report.
  const longLines = [];
  const timed = job?.result?.syncedLines || job?.syncedLines || [];
  timed.forEach((line, i) => {
    if (line.words?.some(w => (w.endTime ?? w.end) - (w.startTime ?? w.start) > 8)) {
      longLines.push(i + 1);
    }
  });
  const complete = expected.length > 0 && matched === total && badRow < 0 && duplicate < 0;
  return {
    matched, total, firstMismatch, badRow: badRow + 1, duplicate: duplicate + 1,
    hasReference: expected.length > 0,
    percent: total ? Math.floor(matched * 100 / total) : 0,
    status, complete, longLines, gap, auto, lineCount: lines.length,
    severity: complete && status === 'GOOD' && !longLines.length && !gap ? 'success' : 'warning',
  };
}
