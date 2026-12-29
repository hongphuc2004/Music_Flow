import { useState, useEffect } from 'react';
import { Box, Button, IconButton, Stack, Typography } from '@mui/material';
import {
  OpenInNewRounded as OpenInNewIcon,
  PlayArrowRounded as PlayIcon,
  MusicNoteRounded as MusicIcon,
} from '@mui/icons-material';
import api from '../../services/api';

const songLookupCache = new Map();

function normalizeSongSearch(str) {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function isTrustedExternalMusicUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && [
      'music.youtube.com',
      'www.youtube.com',
      'youtube.com',
      'open.spotify.com',
      'music.apple.com',
      'itunes.apple.com',
    ].includes(url.hostname);
  } catch {
    return false;
  }
}

export function BotSongItem({ num, title, rawArtist, matchedSong, onPlaySong, allSongs, matchReason }) {
  const normKey = normalizeSongSearch(title);
  const [fetchedSong, setFetchedSong] = useState(() => {
    if (matchedSong) return null;
    return normKey ? songLookupCache.get(normKey) || null : null;
  });

  const song = matchedSong || fetchedSong;

  useEffect(() => {
    if (matchedSong || !normKey || songLookupCache.has(normKey)) {
      return;
    }

    let isSubscribed = true;
    api
      .get('/songs/search', { params: { query: title } })
      .then((res) => {
        if (!isSubscribed) return;
        const list = res.data?.songs || res.data?.data?.songs || [];
        if (list.length > 0) {
          const best = list.find((s) => normalizeSongSearch(s.title).includes(normKey)) || list[0];
          songLookupCache.set(normKey, best);
          setFetchedSong(best);
        }
      })
      .catch(() => {});

    return () => {
      isSubscribed = false;
    };
  }, [title, matchedSong, normKey]);

  const displayTitle = song?.title || title;
  const displayArtist = (song?.artists || []).map((a) => a.name || a).join(', ') || rawArtist;
  const imageUrl = song?.imageUrl;

  const handlePlay = (e) => {
    e.stopPropagation();
    if (song && onPlaySong) {
      onPlaySong(song, allSongs && allSongs.length > 0 ? allSongs : [song]);
    }
  };

  return (
    <Box
      onClick={handlePlay}
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1.5,
        p: '7px 12px',
        borderRadius: '14px',
        bgcolor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : 'rgba(139, 92, 246, 0.05)',
        border: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(139, 92, 246, 0.22)' : 'rgba(139, 92, 246, 0.15)',
        transition: 'all 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
        cursor: song ? 'pointer' : 'default',
        '&:hover': {
          bgcolor: (theme) =>
            theme.palette.mode === 'dark' ? 'rgba(139, 92, 246, 0.16)' : 'rgba(139, 92, 246, 0.1)',
          borderColor: '#8b5cf6',
          transform: 'translateX(4px)',
          boxShadow: '0 6px 18px rgba(124, 58, 237, 0.22)',
          '& .play-hover-overlay': { opacity: 1 },
          '& .song-cover-img': { transform: 'scale(1.08)' },
          '& .play-indicator-btn': { opacity: 1, transform: 'scale(1)' },
        },
      }}
    >
      {/* Number Rank Badge */}
      <Box
        sx={{
          width: 24,
          height: 24,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
          color: '#ffffff',
          fontSize: 11,
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          boxShadow: '0 2px 6px rgba(124, 58, 237, 0.35)',
        }}
      >
        {num}
      </Box>

      {/* Song Image (Cover Art) */}
      <Box
        sx={{
          position: 'relative',
          width: 44,
          height: 44,
          borderRadius: 2,
          overflow: 'hidden',
          flexShrink: 0,
          bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#1e1b4b' : '#ede9fe'),
          border: '1px solid rgba(139, 92, 246, 0.25)',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.25)',
        }}
      >
        {imageUrl ? (
          <Box
            component="img"
            className="song-cover-img"
            src={imageUrl}
            alt={displayTitle}
            sx={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transition: 'transform 0.3s ease',
            }}
          />
        ) : (
          <Box
            sx={{
              width: '100%',
              height: '100%',
              background: 'linear-gradient(135deg, rgba(124, 58, 237, 0.4), rgba(6, 182, 212, 0.3))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MusicIcon sx={{ fontSize: 22, color: '#c084fc' }} />
          </Box>
        )}

        {/* Hover play icon overlay */}
        {song && (
          <Box
            className="play-hover-overlay"
            sx={{
              position: 'absolute',
              inset: 0,
              bgcolor: 'rgba(0, 0, 0, 0.45)',
              backdropFilter: 'blur(2px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              opacity: 0,
              transition: 'opacity 0.2s ease',
            }}
          >
            <PlayIcon sx={{ fontSize: 22, color: '#ffffff' }} />
          </Box>
        )}
      </Box>

      {/* Title & Artist */}
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <Typography
          variant="subtitle2"
          noWrap
          sx={{
            fontWeight: 700,
            fontSize: '0.9rem',
            lineHeight: 1.3,
            color: 'text.primary',
          }}
        >
          {displayTitle}
        </Typography>
        {(displayArtist || matchReason) && (
          <Typography
            variant="caption"
            noWrap
            sx={{
              display: 'block',
              mt: 0.2,
              fontSize: '0.78rem',
              color: (theme) => (theme.palette.mode === 'dark' ? '#c084fc' : '#7c3aed'),
              fontWeight: 600,
            }}
          >
            {[displayArtist, matchReason].filter(Boolean).join(' · ')}
          </Typography>
        )}
      </Box>

      {/* Play Action Button */}
      {song && (
        <IconButton
          size="small"
          className="play-indicator-btn"
          onClick={handlePlay}
          sx={{
            color: '#ffffff',
            bgcolor: '#7c3aed',
            boxShadow: '0 2px 8px rgba(124, 58, 237, 0.4)',
            p: 0.6,
            flexShrink: 0,
            opacity: { xs: 1, sm: 0.85 },
            transition: 'all 0.2s ease',
            '&:hover': {
              bgcolor: '#6d28d9',
              transform: 'scale(1.08)',
            },
          }}
        >
          <PlayIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
    </Box>
  );
}

export default function FormattedBotContent({ content, metadata, playlists, linkedPlaylist, onPlaySong }) {
  const lines = (content || '').split('\n');
  const direct = metadata?.songs?.length ? metadata.songs : metadata?.song ? [metadata.song] : [];
  const cards = /^(?:search_song|search_music|search_artist|search_lyrics_results|song_disambiguation|play_song(?:_by_lyrics|_artist|_genre)?)$/.test(metadata?.type)
    && !metadata?.toolResults?.length ? direct.filter(song => song?._id && song.title) : [];

  // Collect all known songs from metadata, linkedPlaylist, and playlists
  const availableSongs = [];
  if (Array.isArray(metadata?.songs)) availableSongs.push(...metadata.songs);
  if (Array.isArray(linkedPlaylist?.songs)) availableSongs.push(...linkedPlaylist.songs);
  if (Array.isArray(playlists)) {
    for (const pl of playlists) {
      if (Array.isArray(pl.songs)) availableSongs.push(...pl.songs);
    }
  }
  const externalLinks = Array.isArray(metadata?.externalLinks)
    ? metadata.externalLinks.filter((link) => isTrustedExternalMusicUrl(link?.url))
    : [];

  return (
    <Stack spacing={0.85} sx={{ width: '100%' }}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <Box key={idx} sx={{ height: 4 }} />;
        }

        // Check if line is numbered song list: e.g. "1. Cô Đơn Trong Nhà Mình - Hoài Lâm" or "1. Cô Đơn Trong Nhà Mình — Hoài Lâm"
        const numberedMatch = trimmed.match(/^(\d+)[.)]\s*(.+)$/);
        if (numberedMatch) {
          if (cards.length) return null;
          const num = numberedMatch[1];
          const reason = numberedMatch[2].match(/\s+\((khớp [^()]+)\)$/u);
          const rawTitle = reason ? numberedMatch[2].slice(0, reason.index) : numberedMatch[2];
          const parts = rawTitle.split(/\s*[-—–]\s*/);
          const title = parts[0].replace(/^["'“”]|["'“”]$/g, '').trim();
          const artist = parts.slice(1).join(' - ').replace(/^["'“”]|["'“”]$/g, '').trim();

          const normTarget = normalizeSongSearch(title);
          const listedSong = metadata?.songs?.[Number(num) - 1];
          const matchedSong = (listedSong && rawTitle.startsWith(listedSong.title) && listedSong) || availableSongs.find((s) => {
            if (!s || !s.title) return false;
            const sNorm = normalizeSongSearch(s.title);
            return sNorm === normTarget || sNorm.includes(normTarget) || normTarget.includes(sNorm);
          }) || listedSong;

          return (
            <BotSongItem
              key={idx}
              num={num}
              title={title}
              rawArtist={artist}
              matchReason={reason?.[1]}
              matchedSong={matchedSong}
              onPlaySong={onPlaySong}
              allSongs={availableSongs}
            />
          );
        }

        // Bullet point lines: e.g. "• Một đoạn lời bài hát..."
        if (/^[•\-*]\s*(.+)$/.test(trimmed)) {
          const bulletText = trimmed.replace(/^[•\-*]\s*/, '');
          return (
            <Stack key={idx} direction="row" spacing={1.25} alignItems="flex-start" sx={{ pl: 0.5, py: 0.25 }}>
              <Box
                sx={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  bgcolor: '#8b5cf6',
                  mt: '8px',
                  flexShrink: 0,
                  boxShadow: '0 0 8px rgba(139, 92, 246, 0.8)',
                }}
              />
              <Typography
                variant="body2"
                sx={{
                  lineHeight: 1.6,
                  fontSize: '0.9rem',
                  color: 'text.primary',
                  wordBreak: 'break-word',
                }}
              >
                {bulletText}
              </Typography>
            </Stack>
          );
        }

        // Quote line or lyrics mention
        if (
          trimmed.startsWith('Đoạn lời') ||
          trimmed.startsWith('Lời bài hát') ||
          trimmed.startsWith('>')
        ) {
          return (
            <Box
              key={idx}
              sx={{
                p: '10px 14px',
                borderRadius: '10px',
                borderLeft: '4px solid #8b5cf6',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(139, 92, 246, 0.12)' : 'rgba(139, 92, 246, 0.08)',
                my: 0.5,
              }}
            >
              <Typography
                variant="body2"
                sx={{
                  lineHeight: 1.6,
                  fontSize: '0.92rem',
                  color: 'text.primary',
                  fontStyle: 'italic',
                }}
              >
                {trimmed.replace(/^>\s*/, '')}
              </Typography>
            </Box>
          );
        }

        // Standard text line
        return (
          <Typography
            key={idx}
            variant="body2"
            sx={{
              lineHeight: 1.65,
              fontSize: '0.92rem',
              color: 'text.primary',
              wordBreak: 'break-word',
            }}
          >
            {trimmed}
          </Typography>
        );
      })}
      {cards.length > 0 && (
        <Stack spacing={0.85} sx={{ maxHeight: 360, overflowY: 'auto', '& > *': { flexShrink: 0 } }}>
          {cards.map((song, index) => (
            <BotSongItem
              key={song._id}
              num={index + 1}
              title={song.title}
              matchedSong={song}
              matchReason={metadata.matchReasons?.[song._id] && 'khớp ' + metadata.matchReasons[song._id]}
              onPlaySong={onPlaySong}
              allSongs={cards}
            />
          ))}
        </Stack>
      )}
      {externalLinks.length > 0 && (
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ pt: 0.5 }}>
          {externalLinks.map((link) => (
            <Button
              key={link.provider}
              component="a"
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              size="small"
              variant="outlined"
              endIcon={<OpenInNewIcon />}
            >
              {link.label}
            </Button>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
