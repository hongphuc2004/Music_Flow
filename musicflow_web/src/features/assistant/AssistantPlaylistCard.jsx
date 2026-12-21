import { Fragment, useEffect, useRef } from 'react';
import { Avatar, Box, Button, ButtonBase, Chip, IconButton, Paper, Stack, Typography } from '@mui/material';
import {
  AllInclusiveRounded as RadioIcon,
  MusicNoteRounded as MusicIcon,
  PauseRounded as PauseIcon,
  SwapHorizRounded as ReplaceIcon,
  BookmarkBorderRounded as SaveIcon,
  RefreshRounded as RefreshIcon,
  AddRounded as AddIcon,
  PlayCircleRounded as PlayAllIcon,
  QueueMusicRounded as PlaylistIcon,
  ThumbDownOutlined,
  ThumbUpOutlined,
} from '@mui/icons-material';
import ClientSongMoreMenu from '../../components/Layout/client/ClientSongMoreMenu';
import { useClientPlayer } from '../../components/Layout/client/ClientPlayerProvider';
import { useLanguage } from '../../context/LanguageContext';
import { clientAssistantApi } from '../../services/api';
import { useAssistant } from './AssistantProvider';

function PlaylistActions({ playlist, edit, busyEditing, listener }) {
  const { t } = useLanguage();
  const { setPlaylists } = useAssistant();
  const id = playlist._id || playlist.id;
  const busy = playlist.ratingStatus === 'saving';

  const update = (changes) => setPlaylists(items => items.map(item =>
    (item._id || item.id) === id ? { ...item, ...changes } : item
  ));
  const count = Math.min(5, 20 - playlist.songs.length);
  const save = async () => {
    update({ libraryStatus: 'saving' });
    try {
      await clientAssistantApi.savePlaylist(id);
      update({ libraryStatus: 'saved' });
      window.dispatchEvent(new Event('musicflow-playlist-saved'));
    } catch {
      update({ libraryStatus: 'saveError' });
    }
  };

  const rate = async (value) => {
    if (busy || !id) return;
    update({ ratingStatus: 'saving' });
    try {
      const feedback = playlist.feedback === value ? null : value;
      const { data } = await clientAssistantApi.ratePlaylist(id, feedback);
      update({ feedback: data.data.feedback, ratingStatus: null });
    } catch {
      update({ ratingStatus: 'failed' });
    }
  };

  return (
    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{ p: 1.5 }}>
      {listener && (
        <Stack direction="row" flexWrap="wrap" gap={0.5} width="100%" sx={{ '& button': { textTransform: 'none' } }}>
          <Button size="small" startIcon={<SaveIcon />} onClick={save}
            disabled={['saving', 'saved'].includes(playlist.libraryStatus)}>
            {t('aiMood.' + (playlist.libraryStatus || 'save'))}
          </Button>
          {count > 0 && (
            <Button size="small" startIcon={<AddIcon />} disabled={busyEditing}
              onClick={() => edit('Thêm ' + count + ' bài nữa')}>
              {t('aiMood.add')} {count} {t('aiMood.tracks')}
            </Button>
          )}
          <Button size="small" startIcon={<RefreshIcon />} disabled={busyEditing}
            onClick={() => edit('Tạo lại playlist')}>
            {t('aiMood.renew')}
          </Button>
        </Stack>
      )}
      {['like', 'dislike'].map(value => {
        const selected = playlist.feedback === value;
        return (
          <Button key={value} size="small" disabled={busy} aria-pressed={selected}
            variant={selected ? 'contained' : 'outlined'} onClick={() => rate(value)}
            startIcon={value === 'like' ? <ThumbUpOutlined /> : <ThumbDownOutlined />}
            sx={{ borderRadius: 5, textTransform: 'none' }}>
            {t(`aiMood.${value}`)}
          </Button>
        );
      })}
      {playlist.ratingStatus === 'failed' && <Typography role="alert" variant="caption" color="error">{t('aiMood.ratingError')}</Typography>}
    </Stack>
  );
}

const songId = song => song?._id || song?.id;

function JourneyProgress({ journey, songs, index, currentSong }) {
  const { t } = useLanguage();
  const steps = journey.filter(step => songs.some(song => step.songIds?.includes(songId(song))));
  const extra = index >= songs.length;
  const position = extra ? steps.length : steps.findIndex(step => step.songIds.includes(songId(currentSong)));
  if (!steps.length && !extra) return null;

  return (
    <Box sx={{ px: 1.75, pt: 1.5, pb: 0.5 }}>
      {steps.length > 0 && (
        <Stack component="ol" direction="row" gap={0.6} sx={{ listStyle: 'none', p: 0, m: 0 }}>
          {steps.map((step, i) => (
            <Box component="li" key={step.label} aria-current={i === position ? 'step' : undefined}
              sx={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
              <Box sx={{
                height: 5, mb: 0.75, borderRadius: 4,
                bgcolor: i < position ? '#14b8a6' : i === position ? 'primary.main' : 'action.disabledBackground',
                boxShadow: i === position ? '0 0 8px rgba(108,99,255,.45)' : 'none',
              }} />
              <Typography component="span" sx={{
                display: 'block', fontWeight: i === position ? 800 : 500,
                fontSize: 11, lineHeight: 1.3, overflowWrap: 'anywhere',
                color: i === position ? 'text.primary' : 'text.secondary',
              }}>{step.label}</Typography>
            </Box>
          ))}
        </Stack>
      )}
      {position >= 0 && (
        <Typography component="div" variant="caption" aria-live="polite"
          sx={{ mt: 0.75, fontWeight: 700, overflowWrap: 'anywhere' }}>
          {extra ? t('aiMood.extra') + ' +' + (index - songs.length + 1) + ' · ' + currentSong.title
            : t('aiMood.stage') + ' ' + (position + 1) + '/' + steps.length + ' · ' +
              t('aiMood.track') + ' ' + (index + 1) + '/' + songs.length}
        </Typography>
      )}
    </Box>
  );
}

export default function AssistantPlaylistCard({ playlist }) {
  const { t } = useLanguage();
  const {
    currentSong, queue, queueIndex, isPlaying, togglePlay, playSong, radio, selectRadio, shuffle, repeatMode,
  } = useClientPlayer();
  const listener = localStorage.getItem('role') === 'user';
  const { sendMessage, isLoading } = useAssistant();
  const edit = (prompt, targetSongId) => sendMessage(prompt, undefined, {
    sourcePlaylistId: playlist._id || playlist.id, targetSongId,
  });
  const listRef = useRef(null);
  const activeId = songId(currentSong);
  const isFallback = playlist.matchStatus !== 'matched';
  const songs = playlist.songs || [];
  const duration = songs.reduce((sum, song) => sum + (Number(song.duration) || 0), 0);
  const playlistId = playlist._id || playlist.id;
  const selected = Boolean(playlistId && radio?.id === playlistId);
  const activeQueue = activeId && (selected || (!radio?.id && songs.length === queue?.length &&
    songs.every((song, index) => songId(song) === songId(queue[index]))));
  const playing = activeQueue && isPlaying;
  const continuous = selected && radio.enabled;
  const start = (song, enable = false) => playSong(song, {
    queue: songs, moodId: listener ? playlistId : undefined, continuous: enable,
  });
  const toggleRadio = () => {
    if (!activeQueue) start(songs[0], true);
    else selectRadio(playlistId, !continuous);
  };
  const radioNote = continuous && (shuffle || repeatMode !== 'off' ? 'suspended' : radio.status);

  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('[aria-current="true"]');
    if (!row) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    const top = Math.min(0, item.top - bounds.top) + Math.max(0, item.bottom - bounds.bottom);
    if (top) list.scrollBy({ top, behavior: 'smooth' });
  }, [activeId, activeQueue]);

  const stages = new Map();
  for (const stage of playlist.journey || []) {
    const first = songs.find(song => stage.songIds?.includes(songId(song)));
    if (first) stages.set(songId(first), stage.label);
  }

  return (
    <Paper
      elevation={0}
      sx={{
        mt: 2,
        borderRadius: 3.5,
        overflow: 'hidden',
        border: '1px solid',
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(56, 189, 248, 0.3)' : 'rgba(14, 165, 233, 0.25)',
        background: (theme) =>
          theme.palette.mode === 'dark'
            ? 'linear-gradient(135deg, rgba(24, 34, 62, 0.92) 0%, rgba(17, 24, 46, 0.96) 100%)'
            : 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
        backdropFilter: 'blur(16px)',
        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.25)',
      }}
    >
      {/* Header */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{
          flexWrap: 'wrap',
          gap: 1,
          px: 2.25,
          py: 1.5,
          background: (theme) =>
            theme.palette.mode === 'dark'
              ? 'linear-gradient(90deg, rgba(6, 182, 212, 0.22) 0%, rgba(108, 99, 255, 0.16) 100%)'
              : 'linear-gradient(90deg, rgba(6, 182, 212, 0.12) 0%, rgba(108, 99, 255, 0.08) 100%)',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          <Box
            sx={{
              flexShrink: 0,
              width: 32,
              height: 32,
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #06b6d4, #6c63ff)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 10px rgba(6, 182, 212, 0.38)',
            }}
          >
            <PlaylistIcon sx={{ fontSize: 18, color: '#fff' }} />
          </Box>
          <Box>
            <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.92rem', lineHeight: 1.2 }}>
              {playlist.title || 'Mood Playlist'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>
              {songs.length} {t('aiMood.recommendedCount', 'bài hát được gợi ý')}
              {duration > 0 && ' · ' + Math.ceil(duration / 60) + ' ' + t('aiMood.minutes')}
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
          {isFallback && songs.length > 0 && (
            <Chip
              label={t('aiMood.closestMatch', 'Gợi ý gần nhất')}
              size="small"
              sx={{ bgcolor: 'rgba(251,191,36,0.18)', color: '#f59e0b', fontWeight: 800, fontSize: 10.5 }}
            />
          )}
          {!isFallback && songs.length > 0 && (
            <Chip
              label={t('aiMood.moodMatch', 'Khớp tâm trạng')}
              size="small"
              sx={{
                bgcolor: 'rgba(34, 211, 238, 0.18)',
                color: (theme) => (theme.palette.mode === 'dark' ? '#38bdf8' : '#0284c7'),
                fontWeight: 800,
                fontSize: 10.5,
              }}
            />
          )}
          {songs.length > 0 && (
            <Button
              size="small"
              variant="contained"
              startIcon={playing ? <PauseIcon /> : <PlayAllIcon sx={{ fontSize: 16 }} />}
              onClick={() => activeQueue ? togglePlay() : start(songs[0])}
              sx={{
                borderRadius: '20px',
                background: 'linear-gradient(135deg, #06b6d4 0%, #6c63ff 100%)',
                color: '#fff',
                fontSize: 12,
                fontWeight: 700,
                textTransform: 'none',
                px: 1.75,
                py: 0.5,
                boxShadow: '0 4px 14px rgba(6, 182, 212, 0.35)',
                '&:hover': {
                  background: 'linear-gradient(135deg, #0891b2 0%, #5b52f0 100%)',
                  boxShadow: '0 6px 18px rgba(6, 182, 212, 0.5)',
                  transform: 'scale(1.02)',
                },
              }}
            >
              {playing ? t('assistant.pause') : activeQueue ? t('songDetail.resume') : t('rankings.playAll', 'Phát tất cả')}
            </Button>
          )}
        </Stack>
      </Stack>

      {listener && songs.length > 0 && (
        <>
          <JourneyProgress journey={playlist.journey || []} songs={songs}
            index={activeQueue ? queueIndex : -1} currentSong={activeQueue ? currentSong : null} />
          <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5} sx={{ px: 1.5, py: 0.75 }}>
            <Button size="small" startIcon={<RadioIcon />} aria-pressed={Boolean(continuous)}
              variant={continuous ? 'contained' : 'text'} onClick={toggleRadio}
              sx={{ borderRadius: 5, fontSize: 12, textTransform: 'none' }}>
              {t(continuous ? 'aiMood.stopRadio' : activeQueue ? 'aiMood.enableRadio' : 'aiMood.playRadio')}
            </Button>
            {continuous && queue.length > songs.length && (
              <Typography variant="caption" color="text.secondary">
                +{queue.length - songs.length} {t('aiMood.inQueue')}
              </Typography>
            )}
            {radioNote && radioNote !== 'idle' && (
              <Typography variant="caption" role="status" color="text.secondary">
                {t('aiMood.radio_' + radioNote)}
              </Typography>
            )}
          </Stack>
        </>
      )}

      {/* Song list */}
      <Stack ref={listRef} sx={{ maxHeight: 320, overflowY: 'auto' }}>
        {!songs.length && <Typography sx={{ p: 2 }}>{t('assistant.noSongs')}</Typography>}
        {songs.map((song, idx) => {
          const id = songId(song);
          const active = Boolean(activeQueue && id === activeId);
          return (
            <Fragment key={id || idx}>
              {stages.has(id) && (
                <Typography component="h4" variant="overline" color="text.secondary"
                  sx={{ px: 2, pt: 1, fontWeight: 800, letterSpacing: '0.08em' }}>
                  {stages.get(id)}
                </Typography>
              )}
              <Stack direction="row" alignItems="center"
                sx={{ pr: 0.75, flexShrink: 0, bgcolor: active ? 'action.selected' : undefined }}>
                <Stack
                  direction="row"
                  alignItems="center"
                  spacing={1}
                  component={ButtonBase}
                  aria-current={active || undefined}
                  onClick={() => selected ? playSong(song, { queue }) : start(song)}
                  sx={{
                    px: 0.75,
                    py: 1,
                    flex: 1,
                    minWidth: 0,
                    textAlign: 'left',
                    '&:focus-visible': { outline: '2px solid', outlineOffset: -2, outlineColor: 'primary.main' },
                    borderBottom: '1px solid',
                    borderColor: 'rgba(255, 255, 255, 0.04)',
                    transition: 'all 0.2s ease',
                    '&:hover': {
                      bgcolor: (theme) =>
                        theme.palette.mode === 'dark' ? 'rgba(139, 92, 246, 0.12)' : 'rgba(139, 92, 246, 0.08)',
                    },
                  }}
                >
                  <Box
                    sx={{
                      width: 22,
                      fontSize: 12,
                      fontWeight: 700,
                      color: active ? 'primary.main' : 'text.secondary',
                      textAlign: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </Box>

                  <Avatar
                    src={song.imageUrl || undefined}
                    variant="rounded"
                    sx={{
                      width: 36,
                      height: 36,
                      borderRadius: 2,
                      flexShrink: 0,
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(124, 58, 237, 0.15)' : 'rgba(124, 58, 237, 0.08)'),
                      color: '#7c3aed',
                      border: '1px solid rgba(139, 92, 246, 0.2)',
                    }}
                  >
                    <MusicIcon sx={{ fontSize: 22 }} />
                  </Avatar>

                  <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                    <Typography variant="body2" noWrap sx={{ fontWeight: 700, fontSize: '0.88rem' }}>
                      {song.title}
                    </Typography>
                    <Typography variant="caption" noWrap sx={{ color: 'text.secondary', display: 'block', fontSize: '0.78rem' }}>
                      {(song.artists || []).map((a) => a.name || a).join(', ') || 'Nhiều nghệ sĩ'}
                    </Typography>
                  </Box>

                </Stack>
                {listener && (
                  <>
                    <IconButton size="small" disabled={isLoading} aria-label={t('aiMood.replace') + ' ' + (idx + 1)}
                      title={t('aiMood.replace')} onClick={() => edit('Đổi bài số ' + (idx + 1), id)}>
                      <ReplaceIcon fontSize="small" />
                    </IconButton>
                    <ClientSongMoreMenu song={song} buttonSx={{ p: 0.25 }} />
                  </>
                )}
              </Stack>
            </Fragment>
          );
        })}
      </Stack>
      {songs.length > 0 && <PlaylistActions playlist={playlist} edit={edit} busyEditing={isLoading} listener={listener} />}
    </Paper>
  );
}
