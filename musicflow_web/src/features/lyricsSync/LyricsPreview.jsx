import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, Slider, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { PlayArrowRounded, PauseRounded, Replay5Rounded, Forward5Rounded, GraphicEqRounded } from '@mui/icons-material';
import KaraokeLine from '../player/lyrics/KaraokeLine';
import { findActiveLyricIndex, getKaraokeWords } from '../../utils/lyrics';
import { useLanguage } from '../../context/LanguageContext';

import { formatTime } from './formatTime';

export default function LyricsPreview({ song, lines, plain, synced, children }) {
  const { t } = useLanguage();
  const audioRef = useRef(null);
  const list = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mode, setMode] = useState('karaoke');
  const [active, setActive] = useState(-1);
  const [failed, setFailed] = useState(false);
  const length = duration || Number(song?.duration) || 0;
  const busy = Boolean(children);
  const words = useMemo(() => mode === 'karaoke' && synced && active >= 0
    ? getKaraokeWords(lines[active], lines[active + 1]) : [], [mode, synced, lines, active]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!synced || busy || !audio) return;
    let frame;
    let last = -2;
    const tick = () => {
      const index = findActiveLyricIndex(lines, audio.currentTime);
      if (index !== last) {
        last = index;
        setActive(index);
      }
      if (playing) frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [lines, playing, synced, busy]);

  useEffect(() => {
    const box = list.current;
    const row = box?.children[active];
    if (!row || !synced || busy) return;
    box.scrollTo({
      top: row.offsetTop - (box.clientHeight - row.offsetHeight) / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [active, synced, busy, mode]);

  const track = () => {
    const time = audioRef.current.currentTime;
    setPosition(time);
    if (synced) setActive(findActiveLyricIndex(lines, time));
  };
  const seek = seconds => {
    if (!audioRef.current || !song?.audioUrl) return;
    audioRef.current.currentTime = Math.max(0, Math.min(seconds, length || Infinity));
    track();
  };
  const toggle = () => {
    const audio = audioRef.current;
    if (audio.paused) audio.play().catch(() => setFailed(true));
    else audio.pause();
  };

  return (
    <Stack sx={{ height: '100%', p: { xs: 1.75, md: 2.5 }, borderRadius: 3.5,
      background: 'linear-gradient(155deg,#18233d,#101724 62%)', color: '#f6f8ff',
      border: '1px solid #ffffff14', minWidth: 0 }}>
      <audio ref={audioRef} src={song?.audioUrl || undefined} preload="metadata"
        onLoadedMetadata={e => setDuration(e.currentTarget.duration)}
        onTimeUpdate={track} onSeeked={track} onPause={() => setPlaying(false)}
        onPlay={() => { setPlaying(true); setFailed(false); }} onError={() => setFailed(true)} />
      <Stack direction="row" alignItems="center" justifyContent="space-between" flexWrap="wrap" gap={1}>
        <Stack direction="row" alignItems="center" gap={1}>
          <GraphicEqRounded sx={{ color: '#52e6f5' }} />
          <Typography fontWeight={800}>{t('artistPortal.lyricsDialog.listen')}</Typography>
        </Stack>
        {synced && !busy && <ToggleButtonGroup exclusive size="small" value={mode}
          onChange={(_, value) => value && setMode(value)}
          sx={{ p: 0.4, bgcolor: '#080e1d99', borderRadius: 2,
            '& .MuiToggleButton-root': { border: 0, borderRadius: '7px !important', textTransform: 'none', color: '#bac6dc', fontWeight: 700, px: 1.5, py: 0.5 },
            '& .Mui-selected.MuiToggleButton-root': { background: '#304464', color: '#7bf3ff' } }}>
          <ToggleButton value="line">{t('artistPortal.lyricsDialog.modeLine')}</ToggleButton>
          <ToggleButton value="karaoke">{t('artistPortal.lyricsDialog.modeKaraoke')}</ToggleButton>
        </ToggleButtonGroup>}
      </Stack>
      <Stack direction="row" alignItems="center" gap={0.25} sx={{ py: 2, borderBottom: '1px solid #ffffff16' }}>
        <IconButton aria-label="-5s" disabled={!length} onClick={() => seek(position - 5)} sx={{ color: '#c4d2ea' }}><Replay5Rounded /></IconButton>
        <IconButton aria-label={playing ? t('artistPortal.lyricsDialog.pausePreview') : t('artistPortal.lyricsDialog.playPreview')}
          disabled={!song?.audioUrl} onClick={toggle} sx={{ bgcolor: '#67e8f9', color: '#081325', '&:hover': { bgcolor: '#a5f3fc' } }}>
          {playing ? <PauseRounded /> : <PlayArrowRounded />}
        </IconButton>
        <IconButton aria-label="+5s" disabled={!length} onClick={() => seek(position + 5)} sx={{ color: '#c4d2ea' }}><Forward5Rounded /></IconButton>
        <Box sx={{ flex: 1, mx: 1, minWidth: 64 }}>
          <Slider size="small" step={0.01} disabled={!length} max={length || 1} value={Math.min(position, length)}
            aria-label={t('artistPortal.lyricsDialog.listen')} onChange={(_, time) => seek(time)}
            sx={{ color: '#67e8f9', display: 'block', py: 1 }} />
          <Stack direction="row" justifyContent="space-between" sx={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', color: '#b2c1d9' }}>
            <span>{formatTime(position)}</span><span>{formatTime(length)}</span>
          </Stack>
        </Box>
      </Stack>
      {failed && <Typography role="alert" color="#ffc580" variant="caption">{t('artistPortal.lyricsDialog.audioError')}</Typography>}
      {children || (synced && lines.length ? (
        <Box ref={list} sx={{ mt: 1, position: 'relative', height: 320, flexGrow: 1, overflowY: 'auto', overscrollBehavior: 'contain',
          scrollbarWidth: 'thin', scrollbarColor: '#405371 transparent' }}>
          {lines.map((line, index) => {
            const current = active === index;
            return <Box key={index} sx={{ display: 'flex', gap: 1.25, alignItems: 'baseline', py: 1.45, px: 1.25,
              borderRadius: 2, background: current ? '#38d8ee12' : 'transparent',
              color: current ? '#62efff' : '#acbad1', transition: 'background 180ms, color 180ms',
              '&:hover': { background: '#ffffff0b' },
              '& > div > button': { color: 'inherit', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left', padding: 0, font: 'inherit' } }}>
              <Box sx={{ fontSize: 11, fontVariantNumeric: 'tabular-nums', opacity: current ? 1 : 0.75 }}>
                <button type="button" onClick={() => seek(line.time)}>{formatTime(line.time)}</button>
              </Box>
              <Box sx={{ fontSize: 16, fontWeight: 700, lineHeight: 1.65, overflowWrap: 'anywhere', flex: 1 }}>
                {current && words.length ? <KaraokeLine audioRef={audioRef} words={words} onWordClick={seek} />
                  : <button type="button" onClick={() => seek(line.time)}>{line.text}</button>}
              </Box>
            </Box>;
          })}
        </Box>
      ) : <Typography sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere', height: 320, overflowY: 'auto', pt: 2, lineHeight: 2, color: '#b6c4da' }}>
        {synced ? t('artistPortal.lyricsDialog.emptySyncedPreview') : plain || t('artistPortal.lyricsDialog.emptyPlainPreview')}
      </Typography>)}
    </Stack>
  );
}
