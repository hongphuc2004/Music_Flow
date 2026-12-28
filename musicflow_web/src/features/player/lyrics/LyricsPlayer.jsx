import { memo, useMemo, useEffect, useRef, useState } from 'react';
import { Box, Button, ButtonBase, CircularProgress, Dialog, IconButton, Slide, Slider, Stack, Tooltip, Typography, useMediaQuery } from '@mui/material';
import {
  KeyboardArrowDownRounded, TextDecreaseRounded, TextIncreaseRounded, MicRounded,
  PlayArrowRounded, PauseRounded, SkipNextRounded, SkipPreviousRounded, QueueMusicRounded,
  GraphicEqRounded, MusicNoteRounded, RepeatRounded, RepeatOneRounded, ShuffleRounded,
} from '@mui/icons-material';
import { useClientPlayer } from '../ClientPlayerProvider';
import { useLanguage } from '../../../context/LanguageContext';
import { getOptimizedImageUrl } from '../../../utils/imageUtil';
import { findActiveLyricIndex, getKaraokeWords } from '../../../utils/lyrics';
import QueueTracks from '../QueueTracks';
import KaraokeLine from './KaraokeLine';

const modes = ['line', 'karaoke', 'cinema'];
const clock = value => Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');

function Action({ label, active, children, ...props }) {
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} aria-pressed={active} color="inherit"
        sx={{ color: active ? '#82ebff' : 'white', '&:hover': { bgcolor: '#ffffff20' } }} {...props}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

const Transcript = memo(function Transcript({
  mode, size, lyricsLines, plainLyricsText, lyricsLoading, hasSyncedLyrics,
  activeLyricIndex, audioRef, seekTo, isPlaying,
}) {
  const { t } = useLanguage();
  const viewport = useRef(null);
  const [manual, setManual] = useState(false);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const cinema = mode === 'cinema';
  const [frameLine, setFrameLine] = useState(activeLyricIndex);
  const active = isPlaying && hasSyncedLyrics ? frameLine : activeLyricIndex;

  useEffect(() => {
    if (!isPlaying || !hasSyncedLyrics || lyricsLoading) return;
    let frame;
    let previous;
    const tick = () => {
      const time = audioRef.current?.currentTime;
      if (Number.isFinite(time)) {
        const index = findActiveLyricIndex(lyricsLines, time);
        if (index !== previous) setFrameLine(index);
        previous = index;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [audioRef, hasSyncedLyrics, isPlaying, lyricsLines, lyricsLoading]);

  const activeWords = useMemo(() => mode === 'karaoke' && active >= 0
    ? getKaraokeWords(lyricsLines[active], lyricsLines[active + 1]) : [], [mode, active, lyricsLines]);

  const resumeTimer = useRef(null);
  useEffect(() => () => clearTimeout(resumeTimer.current), []);

  useEffect(() => {
    const node = viewport.current;
    if (!node || manual || lyricsLoading || !hasSyncedLyrics) return;
    const align = () => {
      const line = node.querySelector('[aria-current="true"]');
      const target = line ? line.offsetTop + line.offsetHeight / 2 - node.clientHeight * 0.43 : 0;
      node.scrollTo({ top: Math.max(0, target), behavior: reduced ? 'instant' : 'smooth' });
    };
    const observer = new ResizeObserver(align);
    observer.observe(node);
    return () => observer.disconnect();
  }, [active, manual, mode, size, reduced, lyricsLoading, hasSyncedLyrics, lyricsLines]);

  const resume = () => {
    clearTimeout(resumeTimer.current);
    setManual(false);
  };
  const jump = time => {
    resume();
    seekTo(time);
  };
  const browse = () => {
    if (!hasSyncedLyrics || lyricsLoading) return;
    setManual(true);
    clearTimeout(resumeTimer.current);
    resumeTimer.current = setTimeout(() => setManual(false), 4000);
  };
  const style = {
    fontSize: { xs: (cinema ? 26 : 22) + size * 3, md: (cinema ? 44 : 32) + size * 5 },
    lineHeight: 1.42, fontWeight: 700, letterSpacing: '-0.035em', textAlign: cinema ? 'center' : 'left',
    overflowWrap: 'anywhere',
  };
  const plain = plainLyricsText || lyricsLines.map(line => line.text).join('\n');
  return (
    <Box sx={{ minHeight: 0, position: 'relative', height: '100%' }}>
      <Box ref={viewport} tabIndex={0} aria-label={t('stage.line')} onWheel={browse} onTouchMove={browse} onTouchEnd={() => { if (manual) browse(); }}
        onPointerDown={event => { if (event.nativeEvent.offsetX >= event.currentTarget.clientWidth) browse(); }}
        onKeyDown={event => { if (['PageUp','PageDown','ArrowUp','ArrowDown','Home','End'].includes(event.key)) browse(); }}
        sx={{ height: '100%', position: 'relative', overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'none', overflowAnchor: 'none', '&::-webkit-scrollbar': { display: 'none' },
          pr: 1, maskImage: 'linear-gradient(transparent, black 7%, black 90%, transparent)' }}>
        {lyricsLoading ? <Stack height="100%" alignItems="center" justifyContent="center"><CircularProgress color="inherit" /></Stack>
          : !hasSyncedLyrics ? (
            <Box sx={{ ...style, whiteSpace: 'pre-line', py: '10vh', lineHeight: 1.8 }}>
              {plain || t('stage.empty')}
            </Box>
          ) : (
            <>
              <Box sx={{ height: '7%' }} />
              {lyricsLines.map((line, index) => {
                const current = active === index;
                const words = current ? activeWords : [];
                const lineStyle = { ...style, display: 'block', width: '100%', py: { xs: 1.2, md: 1.7 },
                  color: current ? '#00e5ff' : '#ffffff94',
                  textShadow: current && !words.length ? '0 1px 4px #071124b3' : 'none',
                  transition: reduced || !current ? 'none' : 'color .15s',
                  '&:not([aria-current="true"]):hover, &:not([aria-current="true"]):focus-visible': { color: '#fff' },
                };
                return words.length ? (
                  <Box key={index} aria-current="true" sx={lineStyle}>
                    <KaraokeLine words={words} audioRef={audioRef} onWordClick={jump} />
                  </Box>
                ) : (
                  <ButtonBase key={index} aria-current={current} onClick={() => jump(line.startTime ?? line.time)}
                    sx={lineStyle}>{line.text || '♪'}</ButtonBase>
                );
              })}
              <Box sx={{ height: '10%' }} />
            </>
          )}
      </Box>
      {manual && hasSyncedLyrics && (
        <Button startIcon={<GraphicEqRounded />} onClick={resume}
          sx={{ position: 'absolute', bottom: 8, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap',
            bgcolor: 'white', color: '#201a39', px: 2.5, borderRadius: 8, '&:hover': { bgcolor: '#eeeaff' } }}>
          {t('stage.resume')}
        </Button>
      )}
    </Box>
  );
});

function Cover({ src, reduced }) {
  return (
    <Box sx={{ position: 'relative', width: 'min(32vw, 47vh, 460px)', aspectRatio: '1', mb: 3,
      display: 'grid', placeItems: 'center', bgcolor: '#332657', overflow: 'hidden', borderRadius: 5, boxShadow: '0 28px 66px #0005' }}>
      <MusicNoteRounded sx={{ fontSize: 72 }} />
      {src && <Box component="img" alt="" src={src} onError={event => { event.currentTarget.hidden = true; }}
        sx={{ position: 'absolute', inset: 0, height: '100%', width: '100%', objectFit: 'cover',
          animation: reduced ? 'none' : 'drift 18s ease-in-out infinite alternate',
          '@keyframes drift': { to: { transform: 'scale(1.055)' } } }} />}
    </Box>
  );
}

export default function LyricsPlayer({ onClose }) {
  const { t } = useLanguage();
  const player = useClientPlayer();
  const { currentSong, isPlaying, togglePlay, playNext, playPrevious, queue, playSong, seekTo, duration,
    currentTime, shuffle, toggleShuffle, repeatMode, cycleRepeatMode, toggleKaraokeMode, isKaraokeMode } = player;
  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem('musicflow_lyrics_mode');
      if (modes.includes(saved)) return saved;
    } catch { /* Optional preference */ }
    return 'line';
  });
  const [closing, setClosing] = useState(false);
  const minimize = () => setClosing(true);
  const [list, setList] = useState(false);
  const [size, setSize] = useState(0);
  const [idle, setIdle] = useState(false);
  const [scrub, setScrub] = useState(null);
  const timer = useRef(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  const cover = getOptimizedImageUrl(currentSong.imageUrl, 'hero');
  const length = Number.isFinite(duration) && duration > 0 ? duration : Number(currentSong.duration) || 0;
  const time = scrub?.id === currentSong._id ? scrub.value : currentTime;
  const cinema = mode === 'cinema' && !list;
  const hidden = idle && isPlaying && !list && !scrub && !reduced;
  const wake = () => {
    clearTimeout(timer.current);
    setIdle(false);
    timer.current = setTimeout(() => setIdle(true), 4500);
  };
  useEffect(() => {
    const frame = requestAnimationFrame(wake);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer.current); };
  }, [currentSong._id, isPlaying, list, mode]);
  const controls = { opacity: hidden ? 0 : 1, pointerEvents: hidden ? 'none' : 'auto', transition: reduced ? 'none' : 'opacity .3s' };
  const choose = next => {
    setList(false);
    setMode(next);
    try { localStorage.setItem('musicflow_lyrics_mode', next); } catch { /* Optional preference */ }
  };
  return (
    <Dialog fullScreen open={!closing} onClose={minimize} aria-label={t('stage.open')}
      slots={{ transition: Slide }} transitionDuration={reduced ? 0 : { enter: 290, exit: 320 }}
      slotProps={{
        container: { sx: { willChange: reduced ? 'auto' : 'transform' } },
        transition: {
          direction: 'up', onExited: onClose,
          easing: { enter: 'cubic-bezier(.2,.8,.2,1)', exit: 'cubic-bezier(.32,0,.25,1)' },
        },
        paper: { onWheel: wake, onPointerMove: wake, onPointerDown: wake, onKeyDown: wake, onFocus: wake,
        sx: { bgcolor: '#18132f', color: 'white', isolation: 'isolate', overflow: 'hidden',
          px: { xs: 2, sm: 4, md: '5vw' }, py: { xs: 1, md: 2.5 }, pb: 'max(10px, env(safe-area-inset-bottom))' } } }}>
      <Box key={currentSong._id} sx={{ position: 'absolute', inset: '34.5%', transform: 'scale(4)', zIndex: -2, backgroundSize: 'cover',
        backgroundPosition: 'center', backgroundImage: (cover ? 'url(' + JSON.stringify(cover) + '), ' : '') + 'linear-gradient(120deg,#784caa,#1c6272)',
        filter: 'blur(18px) saturate(1.55)', animation: reduced ? 'none' : 'reveal .7s ease',
        '@keyframes reveal': { from: { opacity: 0 }, to: { opacity: 1 } } }} />
      <Box sx={{ position: 'absolute', inset: 0, zIndex: -1, background: 'linear-gradient(140deg,#100d2490,#100e25b0 60%,#0b0919ed)' }} />
      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={controls}>
        <Stack direction="row" alignItems="center" gap={1}>
          <Action label={t('stage.close')} onClick={minimize}><KeyboardArrowDownRounded /></Action>
          <Typography display={{ xs: 'none', md: 'block' }} fontWeight={700}>MusicFlow</Typography>
        </Stack>
        <Stack direction="row" gap={{ xs: 0, sm: 1 }}>
          {modes.map(item => (
            <Button key={item} aria-pressed={!list && mode === item} onClick={() => choose(item)}
              sx={{ minWidth: 0, px: { xs: 1, sm: 2 }, fontSize: { xs: 12, sm: 15 }, whiteSpace: 'nowrap', borderRadius: 8,
                color: 'white', bgcolor: !list && mode === item ? '#ffffff28' : 'transparent' }}>{t('stage.' + item)}</Button>
          ))}
        </Stack>
        <Action label={t('listener.queue')} active={list} onClick={() => setList(!list)}><QueueMusicRounded /></Action>
      </Stack>
      <Box sx={{ display: 'grid', flex: 1, minHeight: 0, width: '100%', maxWidth: 1450, alignSelf: 'center',
        gridTemplateColumns: { xs: 'minmax(0,1fr)', md: cinema ? 'minmax(0,1fr)' : '40% minmax(0,1fr)' },
        gridTemplateRows: { xs: 'auto minmax(0,1fr)', md: cinema ? 'auto minmax(0,1fr)' : 'minmax(0,1fr)' }, columnGap: '6%' }}>
        <Stack alignItems="center" justifyContent="center" sx={{ minWidth: 0, py: 1, '@media(max-height:500px)': { py: 0 } }}>
          {!cinema && <Box display={{ xs: 'none', md: 'block' }} sx={{ '@media(max-height: 450px)': { display: 'none' } }}><Cover key={currentSong._id} src={cover} reduced={reduced} /></Box>}
          <Typography noWrap maxWidth="100%" fontWeight={700} fontSize={{ xs: 16, md: cinema ? 17 : 26 }}>{currentSong.title}</Typography>
          <Typography noWrap maxWidth="100%" sx={{ color: '#ffffffa8', fontSize: 14 }}>{currentSong.artistText}</Typography>
        </Stack>
        {list ? (
          <Stack sx={{ minWidth: 0, minHeight: 0, py: 1.5, gap: 1.5 }}>
            <Typography component="h2" fontSize={17} fontWeight={700} px={1}>
              {t('queue.title', { count: queue.length })}
            </Typography>
            <Stack sx={{ overflowY: 'auto', overscrollBehavior: 'contain', scrollbarWidth: 'thin',
              scrollbarColor: '#ffffff38 transparent', pr: 0.75, gap: 0.75 }}>
              <QueueTracks songs={queue} currentSong={currentSong} isPlaying={isPlaying} onSelect={song => {
                if (song._id !== currentSong._id) playSong(song, { queue });
                setList(false);
              }} />
            </Stack>
          </Stack>
        ) : (
          <Transcript key={currentSong._id} mode={mode} size={size}
            lyricsLines={player.lyricsLines} plainLyricsText={player.plainLyricsText}
            lyricsLoading={player.lyricsLoading} hasSyncedLyrics={player.hasSyncedLyrics}
            activeLyricIndex={player.activeLyricIndex} audioRef={player.audioRef}
            seekTo={seekTo} isPlaying={isPlaying} />
        )}
      </Box>
      <Stack alignItems="center" sx={{ ...controls, width: '100%', maxWidth: 760, mx: 'auto' }}>
        <Stack direction="row" alignItems="center" width="100%" gap={2} sx={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
          {clock(time)}
          <Slider aria-label={t('stage.seek')} size="small" sx={{ color: 'white' }} max={length || 1} disabled={!length}
            step={0.1} value={Math.min(time, length || 1)}
            onChange={(_, value) => setScrub({ id: currentSong._id, value })}
            onChangeCommitted={(_, value) => { setScrub(null); seekTo(value); }} />
          {clock(length)}
        </Stack>
        <Stack direction="row" width="100%" alignItems="center" justifyContent="space-between"
          sx={{ '& button': { p: { xs: 0.5, sm: 1 } } }}>
          <Stack direction="row">
            <Action label={t('stage.smaller')} onClick={() => setSize(Math.max(-2, size - 1))}><TextDecreaseRounded fontSize="small" /></Action>
            <Action label={t('stage.larger')} onClick={() => setSize(Math.min(3, size + 1))}><TextIncreaseRounded fontSize="small" /></Action>
          </Stack>
          <Stack direction="row" alignItems="center" gap={{ xs: 0, sm: 1 }}>
            <Box display={{ xs: 'none', sm: 'block' }}><Action label={t('stage.shuffle')} active={shuffle} onClick={toggleShuffle}><ShuffleRounded /></Action></Box>
            <Action label={t('stage.prev')} onClick={async () => { if (!await playPrevious()) seekTo(0); }}><SkipPreviousRounded fontSize="large" /></Action>
            <IconButton aria-label={t(isPlaying ? 'home.pause' : 'listener.play')} onClick={togglePlay}
              sx={{ bgcolor: 'white', color: '#18132f', '&:hover': { bgcolor: '#dedaff' } }}>
              {isPlaying ? <PauseRounded fontSize="large" /> : <PlayArrowRounded fontSize="large" />}
            </IconButton>
            <Action label={t('stage.next')} onClick={() => playNext()}><SkipNextRounded fontSize="large" /></Action>
            <Box display={{ xs: 'none', sm: 'block' }}><Action label={t('stage.repeat')} active={repeatMode !== 'off'} onClick={cycleRepeatMode}>
              {repeatMode === 'one' ? <RepeatOneRounded /> : <RepeatRounded />}
            </Action></Box>
          </Stack>
          <Stack width={{ xs: 56, sm: 72 }} alignItems="flex-end">
            <Action label={t('stage.vocals')} active={isKaraokeMode} onClick={toggleKaraokeMode}><MicRounded /></Action>
          </Stack>
        </Stack>
      </Stack>
    </Dialog>
  );
}
