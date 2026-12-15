function parseTagTime(minStr, secStr, fracStr = '0') {
  const mins = Number(minStr) || 0;
  const secs = Number(secStr) || 0;
  const frac = Number((fracStr || '0').padEnd(3, '0').slice(0, 3)) / 1000;
  return Number((mins * 60 + secs + frac).toFixed(3));
}

function parseEnhancedWords(rawText, lineStart) {
  const text = String(rawText || '');
  const matches = [...text.matchAll(/<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g)];
  if (!matches.length) {
    return { cleanText: text.trim(), words: [], lineEnd: null };
  }

  const tags = matches.map((m) => ({
    time: parseTagTime(m[1], m[2], m[3]),
    index: m.index,
    endIndex: m.index + m[0].length,
  }));

  const words = [];
  for (let i = 0; i < tags.length; i += 1) {
    const start = tags[i].time;
    const nextStart = i + 1 < tags.length ? tags[i + 1].time : null;
    const wordText = text.slice(tags[i].endIndex, nextStart !== null ? tags[i + 1].index : text.length).trim();
    if (!wordText) continue;

    const end = nextStart !== null ? Math.max(start, nextStart) : Number((start + 0.4).toFixed(3));
    words.push({ text: wordText, startTime: start, endTime: end });
  }

  const cleanText = words.length
    ? words.map((w) => w.text).join(' ')
    : text.replace(/<(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?>/g, '').trim();
  const lastTagTime = tags[tags.length - 1].time;
  const lineEnd = lastTagTime >= lineStart ? lastTagTime : null;

  return { cleanText, words, lineEnd };
}

export function parseLyrics(rawLyrics, structuredSyncedLines = []) {
  const raw = typeof rawLyrics === 'string' ? rawLyrics : '';
  const sourceLines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const syncedLines = [];
  const plainLines = [];

  sourceLines.forEach((line) => {
    if (/^\[(ti|ar|al|by|offset|length|re|ve):([^\]]*)\]$/i.test(line)) {
      return;
    }

    const timeTags = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    const rawBody = line.replace(/\[[^\]]+\]/g, '').trim();

    if (timeTags.length) {
      const firstTime = parseTagTime(timeTags[0][1], timeTags[0][2], timeTags[0][3]);
      const enhanced = parseEnhancedWords(rawBody, firstTime);
      const lyricText = enhanced.cleanText;

      timeTags.forEach((tag) => {
        const time = parseTagTime(tag[1], tag[2], tag[3]);

        // Check if we have matching structured line with word timestamps (prefer timestamp match so repeated choruses don't collide)
        const matchedStruct = Array.isArray(structuredSyncedLines)
          ? structuredSyncedLines.find((s) => Math.abs((s.startTime || s.time || 0) - time) < 0.25) ||
            structuredSyncedLines.find(
              (s) => s.text && s.text.trim() === lyricText && Math.abs((s.startTime || s.time || 0) - time) < 2.0
            )
          : null;

        const words = enhanced.words.length
          ? enhanced.words
          : Array.isArray(matchedStruct?.words)
          ? matchedStruct.words
          : [];

        syncedLines.push({
          time,
          startTime: time,
          endTime: enhanced.lineEnd || matchedStruct?.endTime || time + 3.0,
          text: lyricText || '...',
          words,
        });
      });
      return;
    }

    plainLines.push(line);
  });

  if (syncedLines.length) {
    syncedLines.sort((a, b) => a.time - b.time);
    const mergedPlain = syncedLines.map((line) => line.text).join('\n');

    return {
      isSynced: true,
      lines: syncedLines,
      plainText: mergedPlain,
    };
  }

  const fallbackLines = plainLines.length ? plainLines : (raw ? [raw] : []);

  return {
    isSynced: false,
    lines: fallbackLines.map((text, index) => ({ time: index, text, words: [] })),
    plainText: fallbackLines.join('\n'),
  };
}

export function findActiveLyricIndex(lines, currentTime) {
  if (!Array.isArray(lines) || !lines.length) return -1;

  const time = Number(currentTime) || 0;
  let activeIndex = -1;

  for (let index = 0; index < lines.length; index += 1) {
    if ((lines[index]?.time || lines[index]?.startTime || 0) <= time) {
      activeIndex = index;
    } else {
      break;
    }
  }

  return activeIndex;
}

export function findActiveWordIndex(words, currentTime) {
  if (!Array.isArray(words) || !words.length) return -1;
  const time = Number(currentTime) || 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wStart = Number(w.startTime) || 0;
    const wEnd = Number(w.endTime) || wStart + 0.3;
    if (time >= wStart && time <= wEnd) {
      return i;
    }
  }
  return -1;
}

/**
 * Return real word-level timestamps if present; otherwise distribute [startTime, endTime]
 * across words proportionally by character length so Karaoke mode never drops to whole-line mid-song.
 */
export function getKaraokeWords(line, nextLine = null) {
  if (!line) return [];
  if (Array.isArray(line.words) && line.words.length > 0) {
    return line.words;
  }

  const tokens = String(line.text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return [];

  const start = Number(line.startTime ?? line.time) || 0;
  const nextStart = nextLine ? Number(nextLine.startTime ?? nextLine.time) : null;
  const rawEnd = Number(line.endTime);
  const end =
    nextStart && nextStart > start
      ? Math.min(rawEnd > start ? rawEnd : nextStart, nextStart)
      : rawEnd > start
      ? rawEnd
      : start + Math.max(1.5, tokens.length * 0.35);

  const totalDur = Math.max(0.4, end - start);
  const totalWeight = tokens.reduce((sum, t) => sum + t.length + 1, 0);

  let cursor = start;
  return tokens.map((token, idx) => {
    const share = ((token.length + 1) / totalWeight) * totalDur;
    const wStart = Number(cursor.toFixed(3));
    const wEnd = idx === tokens.length - 1 ? Number(end.toFixed(3)) : Number((cursor + share).toFixed(3));
    cursor += share;
    return { text: token, startTime: wStart, endTime: Math.max(wStart + 0.05, wEnd) };
  });
}

function parseTtmlTimeSec(raw) {
  if (raw == null) return null;
  const s = String(raw).trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?s$/i.test(s)) return Number(parseFloat(s).toFixed(3));
  const parts = s.split(':').map(Number);
  if (parts.some(Number.isNaN)) return null;
  if (parts.length === 3) return Number((parts[0] * 3600 + parts[1] * 60 + parts[2]).toFixed(3));
  if (parts.length === 2) return Number((parts[0] * 60 + parts[1]).toFixed(3));
  if (parts.length === 1) return Number(parts[0].toFixed(3));
  return null;
}

function formatTagDigits(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(total / 60);
  const secs = Math.floor(total % 60);
  const centis = Math.floor((total % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

/**
 * Convert a TTML XML string (e.g. downloaded from lrc.red) into Enhanced LRC + plain text.
 */
export function parseTtmlToEnhancedLrc(ttmlXml) {
  const doc = new DOMParser().parseFromString(String(ttmlXml || ''), 'application/xml');
  if (doc.querySelector('parsererror')) return null;

  const pElements = [...doc.querySelectorAll('p')];
  if (!pElements.length) return null;

  const lrcLines = [];
  const plainLines = [];

  pElements.forEach((p) => {
    const lineBegin = parseTtmlTimeSec(p.getAttribute('begin'));
    const lineEnd = parseTtmlTimeSec(p.getAttribute('end'));
    const spans = [...p.querySelectorAll('span')].filter((sp) => {
      const role = sp.getAttribute('ttm:role') || sp.getAttribute('role') || '';
      return role !== 'x-translation' && role !== 'x-roman';
    });

    const words = spans
      .map((sp) => ({
        text: (sp.textContent || '').trim(),
        start: parseTtmlTimeSec(sp.getAttribute('begin')),
        end: parseTtmlTimeSec(sp.getAttribute('end')),
      }))
      .filter((w) => w.text && w.start !== null);

    if (words.length > 0) {
      const start = lineBegin !== null ? lineBegin : words[0].start;
      const lastEnd = words[words.length - 1].end ?? lineEnd;
      const wordBody = words.map((w) => `<${formatTagDigits(w.start)}>${w.text}`).join(' ');
      const endSuffix = lastEnd !== null ? ` <${formatTagDigits(lastEnd)}>` : '';
      lrcLines.push(`[${formatTagDigits(start)}]${wordBody}${endSuffix}`);
      plainLines.push(words.map((w) => w.text).join(' '));
      return;
    }

    const lineText = (p.textContent || '').replace(/\s+/g, ' ').trim();
    if (!lineText) return;
    plainLines.push(lineText);
    if (lineBegin !== null) {
      lrcLines.push(`[${formatTagDigits(lineBegin)}] ${lineText}`);
    }
  });

  if (!lrcLines.length) return null;
  return {
    lrcData: lrcLines.join('\n'),
    plainText: plainLines.join('\n'),
  };
}

