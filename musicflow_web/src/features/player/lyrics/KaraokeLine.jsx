import { useLayoutEffect, useRef } from 'react';
import { Box } from '@mui/material';

const wipe = [
  { clipPath: 'inset(0 100% 0 0)' },
  { clipPath: 'inset(0 0% 0 0)' },
];

export default function KaraokeLine({ words, audioRef, onWordClick }) {
  const row = useRef(null);

  useLayoutEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    // All word animations share the media timeline. The browser interpolates
    // the highlight without forcing a React render or a style write per frame.
    const animations = words.map((word, index) => {
      const start = word.startTime;
      const next = words[index + 1]?.startTime;
      const end = word.endTime > start ? word.endTime : start + 0.3;
      // Bridge short alignment gaps but keep actual pauses in the vocals.
      const until = next > end && next - end < 0.1 ? next : end;
      return row.current.children[index].lastElementChild.animate(wipe, {
        delay: start * 1000, duration: (until - start) * 1000, fill: 'both',
      });
    });

    const sync = event => {
      const time = audio.currentTime * 1000;
      const running = !audio.paused && !audio.seeking && !audio.ended &&
        audio.readyState >= 3 && event?.type !== 'waiting';
      const last = animations[animations.length - 1];
      if (event?.type === 'timeupdate' && running && last.playState === 'running' &&
          Math.abs(last.currentTime - time) < 60) return;

      const now = document.timeline.currentTime;
      for (const animation of animations) {
        if (animation.playbackRate !== audio.playbackRate) animation.playbackRate = audio.playbackRate;
        if (running && now != null && audio.playbackRate > 0) {
          // Resume from the exact audio position, even for words already completed.
          animation.startTime = now - time / audio.playbackRate;
        } else {
          animation.pause();
          animation.currentTime = time;
        }
      }
    };
    const events = ['playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange', 'timeupdate', 'ended'];
    sync();
    events.forEach(name => audio.addEventListener(name, sync));
    return () => {
      events.forEach(name => audio.removeEventListener(name, sync));
      animations.forEach(animation => animation.cancel());
    };
  }, [audioRef, words]);

  return (
    <Box ref={row} sx={{
      '& button': {
        position: 'relative', display: 'inline-block', border: 0, p: 0, mr: '0.24em',
        font: 'inherit', letterSpacing: 'inherit', cursor: 'pointer', background: 'transparent',
        color: '#ffffffe6', '&:hover': { color: '#fff' },
      },
      '& button > span': { position: 'absolute', inset: 0, color: '#00e5ff', pointerEvents: 'none' },
    }}>
      {words.map((word, index) => (
        <button key={index} type="button" onClick={() => onWordClick(word.startTime)}>
          {word.text}<span aria-hidden="true">{word.text}</span>
        </button>
      ))}
    </Box>
  );
}
