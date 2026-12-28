import React from 'react';
import { Box, Avatar, Stack, Typography, IconButton } from '@mui/material';
import {
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  MusicNoteRounded as MusicIcon,
} from '@mui/icons-material';
import ClientSongMoreMenu from './ClientSongMoreMenu';
import PlayingEqualizer from './ClientPlayingEqualizer';
import { getOptimizedImageUrl } from '../../../utils/imageUtil';
import PremiumBadge from '../../common/ui/PremiumBadge';

function formatDuration(secs) {
  if (isNaN(secs) || secs === undefined || secs === null) return '--:--';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

const ClientSongItem = ({
  song,
  isCurrent,
  isPlaying,
  onPlay,
  showActions = true,
  actions = null,
  onEdit = undefined,
  moreMenuButtonSx = undefined,
  onFavoriteChange = undefined,
  onRemoveFromPlaylist,
  showFavoriteButton = true,
  albumTitle,
  chartMetric,
  index = null,
  showDuration = true,
  sx = {},
}) => {
  const hasImage = song.imageUrl && song.imageUrl.trim() !== '' && !song.imageUrl.includes('tgdfbp3zivuqoxqxpltj');

  return (
    <Box
      className="mf-song-row"
      onClick={onPlay}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onPlay();
        }
      }}
      role="button"
      tabIndex={0}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        p: 1.25,
        borderRadius: 1.5,
        cursor: 'pointer',
        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
        bgcolor: (theme) => isCurrent
          ? theme.palette.mode === 'dark' ? 'rgba(108, 99, 255, 0.14)' : 'rgba(108, 99, 255, 0.08)'
          : theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.01)' : 'rgba(0,0,0,0.01)',
        border: '1px solid',
        borderColor: (theme) => isCurrent
          ? '#6c63ff'
          : theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.04)',
        outline: 'none',
        '&:hover': {
          borderColor: '#6c63ff',
          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(108, 99, 255, 0.09)' : 'rgba(108, 99, 255, 0.05)',
          transform: 'translateY(-2px)',
          boxShadow: (theme) => theme.palette.mode === 'dark'
            ? '0 8px 20px -6px rgba(108, 99, 255, 0.35)'
            : '0 8px 16px -6px rgba(108, 99, 255, 0.15)',
        },
        '&:hover .song-img-overlay': {
          opacity: 1,
        },
        '&:hover .song-img-avatar': {
          transform: 'scale(1.04)',
        },
        '&:hover .song-row-play-btn': {
          opacity: 1,
          transform: 'scale(1)',
        },
        '&:hover .song-row-num': {
          display: 'none',
        },
        '&:hover .song-heart-btn, &:focus-within .song-heart-btn': {
          opacity: 1,
        },
        ...sx,
      }}
    >
      {/* Optional Index / Hover Play */}
      {index !== null && (
        <Box sx={{ width: 24, display: 'flex', justifyContent: 'center', alignItems: 'center', flexShrink: 0 }}>
          {isCurrent ? (
            <PlayingEqualizer isPlaying={isPlaying} />
          ) : (
            <Box className="index-container" sx={{ position: 'relative', width: 24, height: 24, display: 'grid', placeItems: 'center' }}>
              <Typography
                className="song-row-num"
                variant="caption"
                sx={{
                  color: 'text.secondary',
                  fontWeight: 800,
                  fontSize: 13,
                }}
              >
                {index.toString().padStart(2, '0')}
              </Typography>
              <PlayIcon
                className="song-row-play-btn"
                sx={{
                  position: 'absolute',
                  inset: 0,
                  opacity: 0,
                  transform: 'scale(0.8)',
                  transition: 'all 0.2s ease',
                  color: '#6c63ff',
                  fontSize: 22,
                  m: 'auto',
                }}
              />
            </Box>
          )}
        </Box>
      )}

      {/* Cover Artwork */}
      <Box sx={{ position: 'relative', overflow: 'hidden', borderRadius: 2, flexShrink: 0, width: 48, height: 48 }}>
        <Avatar
          variant="rounded"
          src={hasImage ? getOptimizedImageUrl(song.imageUrl, 'song_thumb') : undefined}
          className="song-img-avatar"
          sx={{
            width: '100%',
            height: '100%',
            bgcolor: 'rgba(108, 99, 255, 0.12)',
            color: '#8c85ff',
            transition: 'transform 0.25s ease',
            '& .MuiAvatar-fallback': { display: 'none' }
          }}
        >
          <MusicIcon sx={{ fontSize: 24 }} />
        </Avatar>

        {/* Hover Play Overlay */}
        <Box
          className="song-img-overlay"
          sx={{
            position: 'absolute',
            inset: 0,
            bgcolor: 'rgba(0,0,0,0.45)',
            display: 'grid',
            placeItems: 'center',
            opacity: isCurrent ? 1 : 0,
            transition: 'opacity 0.2s ease',
          }}
        >
          {isCurrent ? (
            isPlaying ? (
              <PauseIcon sx={{ color: '#fff', fontSize: 20 }} />
            ) : (
              <PlayIcon sx={{ color: '#fff', fontSize: 20 }} />
            )
          ) : (
            <PlayIcon sx={{ color: '#fff', fontSize: 20 }} />
          )}
        </Box>
      </Box>

      {/* Song details */}
      <Box sx={{ minWidth: 0, flexGrow: 1, overflow: 'hidden' }}>
        <Stack
          direction="row"
          alignItems="center"
          spacing={0.8}
          sx={{ mb: 0.25, minWidth: 0, width: '100%', overflow: 'hidden' }}
        >
          <Typography
            variant="body2"
            noWrap
            sx={{
              fontWeight: 800,
              color: isCurrent ? (theme) => theme.palette.mode === 'dark' ? '#8c85ff' : '#6c63ff' : 'text.primary',
              transition: 'color 0.2s ease',
              fontSize: 13.5,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              minWidth: 0,
              flexShrink: 1,
            }}
          >
            {song.title}
          </Typography>
          {Boolean(song.isPremium) && <PremiumBadge sx={{ ml: 0.5, flexShrink: 0 }} />}
          {isCurrent && index === null && (
            <Box sx={{ flexShrink: 0, ml: 'auto' }}>
              <PlayingEqualizer isPlaying={isPlaying} />
            </Box>
          )}
        </Stack>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{
            display: 'block',
            fontWeight: 500,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            width: '100%',
          }}
        >
          {Array.isArray(song.artists)
            ? song.artists.map((artist) => artist?.name || artist).filter(Boolean).join(', ')
            : song.artistText || 'Unknown artist'}
        </Typography>
        {chartMetric && (
          <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', md: 'none' } }}>
            {chartMetric}
          </Typography>
        )}
      </Box>

      {(albumTitle || chartMetric) && (
        <Typography variant="body2" color="text.secondary" noWrap title={chartMetric || albumTitle}
          sx={{ display: { xs: 'none', md: 'block' }, width: '24%', flexShrink: 0 }}>
          {chartMetric || albumTitle}
        </Typography>
      )}
      {/* Duration / Hover Action Area */}
      {showActions ? (
        <Box onClick={(e) => e.stopPropagation()} sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
          {actions}
          <ClientSongMoreMenu
            song={song}
            onEdit={onEdit}
            buttonSx={moreMenuButtonSx}
            onFavoriteChange={onFavoriteChange}
            onRemoveFromPlaylist={onRemoveFromPlaylist}
            showFavoriteButton={showFavoriteButton}
            heartHoverOnly={!showDuration}
            showDurationOnRest={showDuration}
          />
        </Box>
      ) : (
        showDuration && (
          <Box sx={{ width: 80, textAlign: 'right', pr: 2, flexShrink: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>
              {formatDuration(song.duration)}
            </Typography>
          </Box>
        )
      )}
    </Box>
  );
};

export default ClientSongItem;
