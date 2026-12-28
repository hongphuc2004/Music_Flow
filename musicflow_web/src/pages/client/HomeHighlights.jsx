import { useId } from 'react';
import { Box, Button, ButtonBase, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import {
  ArrowBackRounded, ArrowForwardRounded, ArrowOutwardRounded, AutoAwesomeRounded,
  DownloadRounded, FavoriteBorderRounded, FavoriteRounded, PlayArrowRounded, PauseRounded,
  ShareRounded, QueueMusicRounded, GraphicEqRounded, MusicNoteRounded,
} from '@mui/icons-material';
import { useLanguage } from '../../context/LanguageContext';
import { getOptimizedImageUrl } from '../../utils/imageUtil';
import PremiumBadge from '../../components/common/ui/PremiumBadge';

const artistNames = song => (Array.isArray(song.artists) ? song.artists : []).map(a => a?.name || (typeof a === 'string' ? a : '')).filter(Boolean).join(', ') || song.artistText;
const control = { color: 'white', bgcolor: '#ffffff14', '&:hover': { bgcolor: '#ffffff30' }, width: 36, height: 36 };

function Cover({ src, lazy = false }) {
  return (
    <>
      <MusicNoteRounded sx={{ color: '#b2a8ff', fontSize: lazy ? 24 : 60 }} />
      {src && <Box key={src} component="img" src={src} alt="" loading={lazy ? 'lazy' : 'eager'}
        onLoad={event => { event.currentTarget.style.opacity = '1'; }}
        onError={event => { event.currentTarget.style.opacity = '0'; }}
        sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0 }} />}
    </>
  );
}

export function FeaturedTrack({ song, onPlay, playing, favorite, onFavorite, onShare, onDownload, onQueue, index, count, onChange }) {
  const { t } = useLanguage();
  const cover = getOptimizedImageUrl(song.imageUrl, 'hero');
  const controls = [
    [favorite ? 'unlike' : 'like', onFavorite, favorite ? <FavoriteRounded color="error" /> : <FavoriteBorderRounded />],
    ['share', onShare, <ShareRounded />], ['download', onDownload, <DownloadRounded />], ['queue', onQueue, <QueueMusicRounded />],
  ];
  return (
    <Box component="section" aria-label={t('listener.featured')} sx={{
      isolation: 'isolate', position: 'relative', overflow: 'hidden', borderRadius: 5, color: 'white',
      display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
      p: { xs: 2.5, sm: 3.5, lg: 4 }, minHeight: { xs: 260, sm: 310 },
      background: 'linear-gradient(110deg,#201934,#685899)',
    }}>
      {cover && <Box component="img" alt="" src={cover} sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(34px) saturate(1.5)', opacity: 0.68, zIndex: -3 }} />}
      <Box sx={{ position: 'absolute', inset: 0, zIndex: -2, background: 'linear-gradient(100deg,rgba(17,13,40,.94),rgba(36,22,71,.6) 48%,rgba(99,76,202,.13))' }} />
      <Box aria-hidden sx={{
        position: 'absolute', top: { xs: '34%', sm: '43%' }, right: { xs: '9%', sm: '14%' }, transform: 'translateY(-50%) rotate(7deg)',
        width: { xs: 'min(29%, 118px)', sm: 'min(29%, 205px)' }, aspectRatio: '1', zIndex: -1,
      }}>
        <Box sx={{
          position: 'absolute', height: '98%', aspectRatio: '1', top: '1%', left: '39%', borderRadius: '50%',
          background: 'repeating-radial-gradient(circle,#ffffff0d 0px,transparent 1px,transparent 3px),conic-gradient(#0d0c14,#41414d 14%,#101018 23%,#090911 43%,#383844 64%,#0a0910 79%,#0d0c14)',
          boxShadow: '0 12px 28px #0d081454', border: '1px solid #ffffff38',
        }} />
        <Box sx={{ position: 'absolute', inset: 0, bgcolor: '#382f63', boxShadow: '0 16px 32px #08041466', borderRadius: 2.25, overflow: 'hidden', display: 'grid', placeItems: 'center' }}>
          <Cover src={cover} />
        </Box>
      </Box>
      <Stack direction="row" alignItems="center" gap={1} sx={{ color: '#e2dafa', fontSize: 11, fontWeight: 600, letterSpacing: '0.13em', textTransform: 'uppercase' }}>
        <GraphicEqRounded fontSize="small" /> {t('listener.featured')}
      </Stack>
      <Box aria-live="polite" sx={{ width: '53%', my: 2, minHeight: { xs: 88, sm: 0 } }}>
        <Typography title={song.title} sx={{
          fontWeight: 700, fontSize: { xs: 'clamp(25px,6vw,34px)', sm: 'clamp(32px,3.45vw,56px)' },
          lineHeight: 1.17, letterSpacing: '-0.05em', overflowWrap: 'anywhere', overflow: 'hidden',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
        }}>{song.title}</Typography>
        <Stack direction="row" alignItems="center" gap={1} mt={1}>
          <Typography noWrap sx={{ color: '#ebe7f6', fontSize: { xs: 13, sm: 16 } }}>{artistNames(song)}</Typography>
          {song.isPremium && <PremiumBadge />}
        </Stack>
      </Box>
      <Stack direction="row" alignItems="center" gap={{ xs: 0.5, sm: 0.75 }} sx={{ flexWrap: 'wrap', '@media(max-width: 370px)': { gap: 0.25, '& button': { height: 32 }, '& .MuiIconButton-root': { width: 32 }, '& .MuiButton-root': { px: 1, fontSize: 12, mr: 0 } } }}>
        <Button onClick={onPlay} startIcon={playing ? <PauseRounded /> : <PlayArrowRounded />}
          sx={{ borderRadius: 8, bgcolor: 'white', color: '#221b3b', fontWeight: 700, px: { xs: 1.75, sm: 2.5 }, height: 42, mr: 0.5, '&:hover': { bgcolor: '#ece9ff' } }}>
          {t(playing ? 'home.pause' : 'listener.play')}
        </Button>
        {controls.map(([name, action, icon]) => (
          <Tooltip key={name} title={t('listener.' + name)}>
            <IconButton aria-label={t('listener.' + name)} onClick={action} sx={{ ...control, '& svg': { fontSize: 18 } }}>{icon}</IconButton>
          </Tooltip>
        ))}
      </Stack>
      {count > 1 && <Stack direction="row" alignItems="center" justifyContent="space-between" mt={2}>
        <Stack direction="row" gap={0.75}>
          {Array.from({ length: count }, (_, i) => <Box key={i} sx={{ width: i === index ? 24 : 7, height: 5, borderRadius: 2, bgcolor: i === index ? 'white' : '#ffffff59', transition: 'width .2s' }} />)}
        </Stack>
        <Stack direction="row" gap={1}>
          <IconButton sx={control} aria-label={t('listener.prev')} onClick={() => onChange((index + count - 1) % count)}><ArrowBackRounded fontSize="small" /></IconButton>
          <IconButton sx={control} aria-label={t('listener.next')} onClick={() => onChange((index + 1) % count)}><ArrowForwardRounded fontSize="small" /></IconButton>
        </Stack>
      </Stack>}
    </Box>
  );
}

function SoundWave() {
  const id = useId();
  return (
    <svg width="100%" height="100%" viewBox="0 0 400 110" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id={id}>
        <stop stopColor="#b192ff" /><stop offset=".42" stopColor="#8974ff" /><stop offset=".75" stopColor="#60d7fc" /><stop offset="1" stopColor="#7effd3" />
      </linearGradient></defs>
      {Array.from({ length: 31 }, (_, i) => (
        <path key={i} d={`M-10 ${62-i} C72 ${-48+4*i}, 102 ${150-i*2}, 198 ${67-i} S300 ${-39+6*i}, 410 ${62-i}`}
          stroke={`url(#${id})`} strokeWidth="1.15" fill="none" opacity={0.34 + i / 60} />
      ))}
    </svg>
  );
}

export function MoodPicker({ moods, onSelect, onOpen }) {
  const { t } = useLanguage();
  return (
    <Stack component="section" sx={{ borderRadius: 5, overflow: 'hidden', py: 2.5, color: '#fff', background: 'linear-gradient(130deg,#262047,#161733 65%,#16303e)' }}>
      <ButtonBase onClick={onOpen} sx={{ mx: 2.75, gap: 1, alignSelf: 'stretch', justifyContent: 'flex-start', fontWeight: 600, fontSize: 16 }}>
        <AutoAwesomeRounded sx={{ color: '#baadff', fontSize: 20 }} />{t('nav.aiMood')}
        <ArrowOutwardRounded sx={{ ml: 'auto', fontSize: 19 }} />
      </ButtonBase>
      <Box sx={{ flex: 1, minHeight: { xs: 55, sm: 80 }, position: 'relative', my: 0.5, '& svg': { position: 'absolute' } }}><SoundWave /></Box>
      <Box sx={{ px: 2.75 }}>
        <Typography sx={{ fontSize: 15, fontWeight: 500, mb: 1.4 }}>{t('listener.question')}</Typography>
        <Stack gap={1} sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2, max-content)', sm: 'repeat(3, max-content)', lg: 'repeat(2, max-content)' } }}>
          {moods.map(mood => (
            <Button key={mood.id} onClick={() => onSelect(mood)} startIcon={mood.icon}
              sx={{ bgcolor: '#ffffff0f', border: '1px solid #ffffff24', color: 'white', borderRadius: 6, px: 1.5, py: 0.75,
                fontWeight: 500, fontSize: 12, '& svg': { color: mood.color, fontSize: '17px !important' }, '&:hover': { bgcolor: '#ffffff24' } }}>
              {t('listener.' + mood.id)}
            </Button>
          ))}
        </Stack>
      </Box>
    </Stack>
  );
}

export function ListeningGrid({ songs, recent, onPlay, onMore, currentSong, isPlaying }) {
  const { t } = useLanguage();
  return (
    <Box component="section">
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.75}>
        <Typography variant="h5">{t(recent ? 'listener.resume' : 'listener.quick')}</Typography>
        <Button size="small" onClick={onMore} endIcon={<ArrowForwardRounded />}>{t('listener.more')}</Button>
      </Stack>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))', lg: 'repeat(3,minmax(0,1fr))' } }}>
        {songs.map(song => {
          const active = song._id === currentSong?._id;
          return (
            <ButtonBase key={song._id} onClick={() => onPlay(song)} sx={{
              minWidth: 0, gap: 1.75, textAlign: 'left', justifyContent: 'flex-start', p: 1, pr: 2, borderRadius: 3,
              bgcolor: 'background.paper', border: '1px solid', borderColor: active ? 'primary.main' : 'divider',
              '&:hover': { borderColor: 'primary.main', '& .play': { color: 'primary.main' } },
            }}>
              <Box sx={{ position: 'relative', width: 54, height: 54, display: 'grid', placeItems: 'center', borderRadius: 2, overflow: 'hidden', bgcolor: '#382f63' }}>
                <Cover src={getOptimizedImageUrl(song.imageUrl, 'song_thumb')} lazy />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography noWrap sx={{ fontSize: 14, fontWeight: 600, color: active ? 'primary.main' : 'text.primary' }}>{song.title}</Typography>
                <Typography noWrap mt={0.35} sx={{ fontSize: 12.5, color: 'text.secondary' }}>{artistNames(song)}</Typography>
              </Box>
              {song.isPremium && <PremiumBadge />}
              {active && isPlaying ? <PauseRounded color="primary" /> : <PlayArrowRounded className="play" sx={{ color: 'text.secondary' }} />}
            </ButtonBase>
          );
        })}
      </Box>
    </Box>
  );
}
