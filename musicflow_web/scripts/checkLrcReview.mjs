import assert from 'node:assert/strict';
import { reviewLrc } from '../src/features/lyricsSync/lrcReview.js';

const text = 'A\nB\nA';
const lrc = '[00:01.00]A\n[00:02.00]B\n[00:03.00]A';
const good = { qualityStatus: 'GOOD' };
const check = (plain, raw, job = good) => reviewLrc(plain, raw, job, 5);
assert.equal(check(text, lrc).severity, 'success');
assert.equal(check(text, lrc).percent, 100);
assert.equal(check('A\nB\nC', lrc).firstMismatch, 3);
assert.equal(check('A\nB\nC', lrc).percent, 66);
assert.equal(check(text, lrc + '\n[00:04]A').severity, 'warning');
assert.equal(check(text, lrc.replace('03.', '02.')).duplicate, 3);
assert.equal(check(text, lrc.replace('03.', '10.')).badRow, 3);
assert.equal(check(text, lrc + '\nA').badRow, 4);
assert.equal(check('', lrc).severity, 'warning');
for (const qualityStatus of ['WARNING', 'FAILED', null]) {
  assert.equal(check(text, lrc, { qualityStatus, transcriptionConfidence: 0.95 }).severity, 'warning');
}
const legacy = check(text, lrc, { syncedLines: [
  { words: [{ startTime: 1, endTime: 10 }] }, {}, { words: [{ start: 11, end: 22 }] },
] });
assert.deepEqual(legacy.longLines, [1, 3]);
assert.equal(legacy.severity, 'warning');

const times = ['00:01.24', '00:04.89', '00:07.23', '00:10.46', '00:16.37', '03:53.42'];
const short = reviewLrc(times.map(() => 'test').join('\n'),
  times.map(time => '[' + time + ']test').join('\n'), { ...good, rawTranscript: 'test' }, 241.752);
assert.equal(short.auto, true);
assert.equal(short.gap.severe, true);
assert.equal(short.gap.start, 16.37);
assert.equal(short.gap.end, 233.42);
assert.equal(short.severity, 'warning');
assert.equal(reviewLrc(text, lrc, good, 15).gap, null);
const instrumental = reviewLrc('A\nB\nC\nD\nE\nF', '[00:01]A\n[01:05]B\n[01:10]C\n[01:12]D\n[01:14]E\n[01:16]F', good, 90);
assert.equal(instrumental.gap.severe, false);
assert.equal(instrumental.severity, 'warning');
