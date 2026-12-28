import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Avatar, Box, Button, IconButton, InputAdornment, MenuItem, Select, Skeleton,
  Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import {
  ArrowBackRounded, FavoriteRounded, MusicNoteRounded, PlayArrowRounded, SearchRounded,
  ShuffleRounded, SortRounded, CloseRounded, HeadphonesRounded, LinkRounded,
} from '@mui/icons-material';
import { useLanguage } from '../../../context/LanguageContext';
import { getOptimizedImageUrl } from '../../../utils/imageUtil';
import { useClientPlayer } from '../../../features/player/ClientPlayerProvider';
import useAppToast from '../../common/js/useAppToast';
import ClientSongItem from './ClientSongItem';

import { artistNames, albumName, filterSongs, shuffledTracks } from '../../../utils/recordTracks';

function durationLabel(total) {
  const seconds = Math.round(total);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours || null, hours ? String(minutes).padStart(2, '0') : minutes, String(seconds % 60).padStart(2, '0')]
    .filter(part => part !== null).join(':');
}

export function RecordHero({ kind, title, cover, byline, description, count, seconds, plays, favorite, children }) {
  const { t } = useLanguage();
  const src = getOptimizedImageUrl(cover, 'hero');
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} alignItems="center" gap={{ xs: 2, sm: 4 }} sx={{
      position: 'relative', isolation: 'isolate', overflow: 'hidden', borderRadius: 5,
      px: { xs: 2.5, md: 4 }, py: { xs: 3, md: 4 }, color: 'white',
      background: favorite ? 'linear-gradient(120deg,#712f63,#392354)' : 'linear-gradient(120deg,#514093,#142d45)',
    }}>
      {src && <Box aria-hidden sx={{ position: 'absolute', zIndex: -2, inset: '-12%', backgroundSize: 'cover',
        backgroundImage: 'url(' + JSON.stringify(src) + ')', backgroundPosition: 'center', filter: 'blur(35px) saturate(1.5)' }} />}
      <Box sx={{ position: 'absolute', zIndex: -1, inset: 0, background: 'linear-gradient(110deg,#15112544,#120f27c9 55%,#0e112b99)' }} />
      <Avatar variant="rounded" src={src || undefined} alt="" sx={{
        width: { xs: 144, sm: 'clamp(168px, 17vw, 232px)' }, height: 'auto', aspectRatio: '1', borderRadius: 3,
        color: 'white', boxShadow: '0 14px 34px #06051961', background: favorite
          ? 'linear-gradient(140deg,#ff94b3,#ed477a 45%,#883da9)' : 'linear-gradient(135deg,#8771ef,#3b326a)',
      }}>{favorite ? <FavoriteRounded sx={{ fontSize: 74 }} /> : <MusicNoteRounded sx={{ fontSize: 64 }} />}</Avatar>
      <Stack minWidth={0} maxWidth="100%" alignItems={{ xs: 'center', sm: 'flex-start' }} sx={{ textAlign: { xs: 'center', sm: 'left' } }}>
        <Typography fontSize={11} fontWeight={700} letterSpacing="0.15em" textTransform="uppercase" color="#e8e5ff">{kind}</Typography>
        <Typography component={children ? 'h2' : 'h1'} title={title} sx={{ fontSize: { xs: 27, sm: 'clamp(30px,3.3vw,54px)' }, lineHeight: 1.16,
          letterSpacing: '-.045em', fontWeight: 700, mt: 1, overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</Typography>
        {byline && <Box mt={1.25} fontWeight={600} fontSize={15}>{byline}</Box>}
        {description && <Typography variant="body2" mt={1} sx={{ opacity: 0.85, overflowWrap: 'anywhere', display: '-webkit-box',
          WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{description}</Typography>}
        <Stack direction="row" alignItems="center" justifyContent="center" flexWrap="wrap" gap={1} mt={1.25} fontSize={13} color="#ffffffd9">
          <span>{t('library.songsCount', { count })}</span>
          {seconds > 0 && <span>· &nbsp;{durationLabel(seconds)}</span>}
          {plays > 0 && <><HeadphonesRounded sx={{ ml: 0.5, fontSize: 16 }} />{t('playlist.playsCount', { count: plays.toLocaleString() })}</>}
        </Stack>
        {children && <Stack direction="row" alignItems="center" gap={1} mt={2.5}>{children}</Stack>}
      </Stack>
    </Stack>
  );
}

export default function RecordTracks({ songs, loading, empty, onRemove, actions, back, album, ...hero }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { playSong, currentSong, isPlaying, togglePlay } = useClientPlayer();
  const { showToast } = useAppToast();
  const marker = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    if (loading || !marker.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      setCompact(!entry.isIntersecting && entry.boundingClientRect.top < 72);
    }, { rootMargin: '-72px 0px 0px 0px' });
    observer.observe(marker.current);
    return () => observer.disconnect();
  }, [loading]);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      showToast({ severity: 'success', message: t('shareModal.copiedShort') });
    } catch {
      showToast({ severity: 'warning', message: t('shareModal.copyError') });
    }
  };
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('original');
  const stats = useMemo(() => ({
    seconds: songs.reduce((sum, s) => sum + (Number(s.duration) || 0), 0),
    plays: songs.reduce((sum, s) => sum + (Number(s.playCount) || 0), 0),
    albums: !!album || songs.some(albumName),
  }), [songs, album]);
  const visible = useMemo(() => {
    const result = filterSongs(songs, query);
    if (sort === 'title') result.sort((a, b) => (a.title || '').localeCompare(b.title || '', 'vi'));
    if (sort === 'artist') result.sort((a, b) => artistNames(a).localeCompare(artistNames(b), 'vi'));
    if (sort === 'duration') result.sort((a, b) => (a.duration || 0) - (b.duration || 0));
    return result;
  }, [songs, query, sort]);
  const start = shuffle => {
    const queue = shuffle ? shuffledTracks(visible) : visible;
    if (queue.length) playSong(queue[0], { queue });
  };

  if (loading) return <Stack spacing={2}><Skeleton variant="rounded" height={264} />
    {[0, 1, 2, 3].map(n => <Skeleton key={n} variant="rounded" height={60} />)}</Stack>;

  return (
    <Box>
      <Button onClick={() => navigate(back || -1)} startIcon={<ArrowBackRounded />} sx={{ mb: 1.5, color: 'text.secondary' }}>
        {t('playlist.back')}
      </Button>
      <RecordHero {...hero} count={songs.length} seconds={stats.seconds} plays={hero.favorite ? 0 : stats.plays} />
      <Box ref={marker} sx={{ height: 1 }} />
      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap" sx={{
        position: 'sticky', top: { xs: 64, md: 72 }, zIndex: 4, bgcolor: 'background.default', py: 1.75,
        borderBottom: '1px solid', borderColor: 'divider',
      }}>
        <Button variant="contained" startIcon={<PlayArrowRounded />} disabled={!visible.length} onClick={() => start(false)}
          sx={{ borderRadius: 8, px: 2.25, height: 40, '@media(max-width:380px)': { px: 1.25, fontSize: 12 } }}>{t('library.playAllBtn')}</Button>
        <Tooltip title={t('library.shuffleBtn')}><span><IconButton disabled={!visible.length} aria-label={t('library.shuffleBtn')}
          onClick={() => start(true)} sx={{ bgcolor: 'action.hover' }}><ShuffleRounded /></IconButton></span></Tooltip>
        {!hero.favorite && <Tooltip title={t('shareModal.copyLink')}>
          <IconButton aria-label={t('shareModal.copyLink')} onClick={copyLink}><LinkRounded /></IconButton>
        </Tooltip>}
        <Typography noWrap sx={{ display: { xs: 'none', lg: 'block' }, flex: 1, ml: 1, fontWeight: 600 }}>
          {compact ? hero.title : query ? t('library.songsCount', { count: visible.length }) : ''}
        </Typography>
        <TextField size="small" placeholder={t('records.search')} value={query} onChange={e => setQuery(e.target.value)}
          sx={{ ml: 'auto', width: { xs: '100%', sm: 205, lg: 245 }, order: { xs: 2, sm: 0 } }}
          slotProps={{ htmlInput: { 'aria-label': t('records.search') }, input: {
            sx: { borderRadius: 3 }, startAdornment: <InputAdornment position="start"><SearchRounded fontSize="small" /></InputAdornment>,
            endAdornment: query && <IconButton size="small" aria-label={t('listener.closeSearch')} onClick={() => setQuery('')}><CloseRounded fontSize="small" /></IconButton>,
          } }} />
        <Select size="small" value={sort} onChange={event => setSort(event.target.value)}
          inputProps={{ 'aria-label': t('records.sort') }}
          renderValue={key => <Stack direction="row" alignItems="center" gap={1}><SortRounded sx={{ fontSize: 18 }} />
            <Box component="span" display={{ xs: 'none', sm: 'inline' }}>{t('records.' + key)}</Box></Stack>}
          sx={{ fontSize: 13, height: 40, borderRadius: 3, color: sort === 'original' ? 'text.primary' : 'primary.main', ml: { xs: 'auto', sm: 0 } }}>
          {['original','title','artist','duration'].map(key => <MenuItem key={key} value={key}>{t('records.' + key)}</MenuItem>)}
        </Select>
      </Stack>
      {visible.map((song, index) => {
        const current = currentSong?._id === (song._id || song.id);
        return <ClientSongItem key={song._id || song.id} song={song} index={index + 1}
          isCurrent={current} isPlaying={current && isPlaying}
          albumTitle={stats.albums ? albumName(song) || album || '—' : undefined}
          onPlay={() => current ? togglePlay() : playSong(song, { queue: visible })}
          actions={actions?.(song)} showFavoriteButton={!actions} onRemoveFromPlaylist={onRemove}
          sx={{ borderRadius: 2, gap: { xs: 1, sm: 2 }, px: { xs: 0.5, sm: 1.25 },
            borderColor: 'transparent', borderBottomColor: 'divider', bgcolor: current ? 'action.selected' : 'transparent',
            '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }} />;
      })}
      {!visible.length && <Typography textAlign="center" py={6} color="text.secondary">
        {songs.length ? t('records.noMatch') : empty}
      </Typography>}
    </Box>
  );
}
