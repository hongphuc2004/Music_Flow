import { useEffect, useRef } from 'react';
import { Avatar, Box, ButtonBase, Stack, Typography } from '@mui/material';
import { GraphicEqRounded, MusicNoteRounded, PauseRounded, PlayArrowRounded } from '@mui/icons-material';
import { useLanguage } from '../../context/LanguageContext';
import { getOptimizedImageUrl } from '../../utils/imageUtil';
import PremiumBadge from '../../components/common/ui/PremiumBadge';

function artistNames(song) {
  const names = Array.isArray(song.artists)
    ? song.artists.map(artist => typeof artist === 'string' ? artist : artist?.name).filter(Boolean).join(', ')
    : '';
  return names || song.artistText || (typeof song.artist === 'string' ? song.artist : song.artist?.name);
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--';
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

export default function QueueTracks({ songs, currentSong, isPlaying, onSelect }) {
  const { t } = useLanguage();
  const activeRow = useRef(null);
  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' });
  }, [currentSong?._id]);

  if (!songs.length) {
    return <Typography align="center" variant="body2" sx={{ py: 8, color: '#ffffffa8' }}>{t('queue.empty')}</Typography>;
  }

  return songs.map((song, index) => {
    const current = currentSong?._id === song._id;
    const artist = artistNames(song) || t('queue.unknownArtist');
    return (
      <ButtonBase key={song._id + '-' + index} ref={current ? activeRow : null}
        aria-current={current} onClick={() => onSelect(song)}
        sx={{ width: '100%', flexShrink: 0, gap: { xs: 1, sm: 1.5 }, p: 1.25, borderRadius: 2.5,
          textAlign: 'left', color: current ? '#80ecff' : '#fff', fontVariantNumeric: 'tabular-nums',
          bgcolor: current ? '#45d6ec1c' : 'transparent', border: '1px solid',
          borderColor: current ? '#80ecff55' : 'transparent',
          '&:hover, &:focus-visible': { bgcolor: '#ffffff14', borderColor: '#ffffff30' },
          '&:hover .track-number': { display: 'none' },
          '&:hover .track-play': { display: 'block' } }}>
        <Box component="span" sx={{ width: 23, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <Typography className="track-number" variant="caption" sx={{ fontWeight: 600, opacity: current ? 1 : 0.65 }}>
            {String(index + 1).padStart(2, '0')}
          </Typography>
          <PlayArrowRounded className="track-play" sx={{ display: 'none', fontSize: 20 }} />
        </Box>
        <Avatar component="span" variant="rounded" alt="" src={getOptimizedImageUrl(song.imageUrl, 'song_thumb') || undefined}
          sx={{ width: 44, height: 44, borderRadius: 1.5, bgcolor: '#ffffff14', color: '#ffffffb8' }}>
          <MusicNoteRounded />
        </Avatar>
        <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
          <Stack component="span" direction="row" alignItems="center" gap={0.75}>
            <Typography component="span" title={song.title} noWrap fontSize={14} fontWeight={600}>{song.title}</Typography>
            {song.isPremium && <PremiumBadge />}
          </Stack>
          <Typography display="block" variant="caption" noWrap title={artist} sx={{ mt: 0.25, color: '#ffffffad' }}>
            {artist}
          </Typography>
        </Box>
        {current && (isPlaying ? <GraphicEqRounded fontSize="small" /> : <PauseRounded fontSize="small" />)}
        <Typography variant="caption" sx={{ opacity: current ? 1 : 0.65 }}>{formatDuration(Number(song.duration))}</Typography>
      </ButtonBase>
    );
  });
}
