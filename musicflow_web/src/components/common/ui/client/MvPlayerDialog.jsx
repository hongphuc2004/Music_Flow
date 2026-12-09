import { useEffect, useRef } from 'react';
import {
  Box,
  Chip,
  Dialog,
  DialogContent,
  Grid,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import {
  CloseRounded as CloseIcon,
  MusicVideoRounded as MvIcon,
  PlayArrowRounded as PlayIcon,
} from '@mui/icons-material';
import { clientMvsApi } from '../../../../services/client.service';
import { useLanguage } from '../../../../context/LanguageContext';

let youtubeApiPromise;

function loadYouTubeIframeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (youtubeApiPromise) return youtubeApiPromise;

  youtubeApiPromise = new Promise((resolve, reject) => {
    const previousCallback = window.onYouTubeIframeAPIReady;
    const script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const timeout = window.setTimeout(() => reject(new Error('YouTube player API timed out')), 15000);

    window.onYouTubeIframeAPIReady = () => {
      previousCallback?.();
      window.clearTimeout(timeout);
      resolve(window.YT);
    };

    if (!script) {
      const apiScript = document.createElement('script');
      apiScript.src = 'https://www.youtube.com/iframe_api';
      apiScript.async = true;
      apiScript.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Could not load YouTube player API'));
      };
      document.head.appendChild(apiScript);
    }
  }).catch((error) => {
    youtubeApiPromise = null;
    throw error;
  });

  return youtubeApiPromise;
}

function MvPlayerDialog({ open, mv, mvs = [], onClose, onSelectMv, onPlayCountUpdated }) {
  const { t } = useLanguage();
  const playerFrameRef = useRef(null);
  const trackedPlayRef = useRef(false);
  const onPlayCountUpdatedRef = useRef(onPlayCountUpdated);

  useEffect(() => {
    onPlayCountUpdatedRef.current = onPlayCountUpdated;
  }, [onPlayCountUpdated]);

  useEffect(() => {
    if (!open || !mv?._id || !playerFrameRef.current) return undefined;

    let disposed = false;
    let player;
    trackedPlayRef.current = false;

    loadYouTubeIframeApi()
      .then((youtube) => {
        if (disposed || !playerFrameRef.current) return;
        player = new youtube.Player(playerFrameRef.current, {
          events: {
            onStateChange: (event) => {
              if (event.data !== youtube.PlayerState.PLAYING || trackedPlayRef.current) return;
              trackedPlayRef.current = true;
              clientMvsApi.trackPlay(mv._id)
                .then((response) => {
                  if (response.data?.data?.counted) {
                    onPlayCountUpdatedRef.current?.(mv._id, response.data.data.playCount);
                  }
                })
                .catch((error) => {
                  trackedPlayRef.current = false;
                  console.error('Could not record MV playback:', error);
                });
            },
          },
        });
      })
      .catch((error) => {
        if (!disposed) console.error('Could not initialize YouTube player tracking:', error);
      });

    return () => {
      disposed = true;
      player?.destroy();
    };
  }, [open, mv?._id]);

  if (!mv) return null;

  const thumbnailOf = (item) =>
    item.thumbnail || `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg`;

  const artistNames = (mv.artists || []).map((a) => a.name).filter(Boolean).join(', ');
  const otherMvs = mvs.filter((item) => item._id !== mv._id);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: '20px',
          bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#0f0e17' : 'background.paper'),
          border: '1px solid',
          borderColor: 'divider',
          overflow: 'hidden',
        },
      }}
    >
      <Box
        sx={{
          px: 2.5,
          py: 1.5,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid',
          borderColor: 'divider',
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 0 }}>
          <MvIcon color="primary" />
          <Typography variant="subtitle1" fontWeight={800} noWrap>
            {mv.title}
          </Typography>
        </Stack>
        <IconButton aria-label={t('mv.close', 'Đóng MV')} onClick={onClose} size="small">
          <CloseIcon />
        </IconButton>
      </Box>

      <DialogContent sx={{ p: { xs: 2, md: 3 } }}>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: otherMvs.length > 0 ? 8 : 12 }}>
            <Box
              sx={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                borderRadius: '14px',
                overflow: 'hidden',
                bgcolor: '#000',
                boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
              }}
            >
              <Box
                component="iframe"
                ref={playerFrameRef}
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(mv.youtubeId)}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(window.location.origin)}`}
                title={mv.title}
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                sx={{
                  position: 'absolute',
                  inset: 0,
                  width: '100%',
                  height: '100%',
                  border: 0,
                }}
              />
            </Box>

            <Stack spacing={1} sx={{ mt: 2 }}>
              <Typography variant="h6" fontWeight={800}>
                {mv.title}
              </Typography>
              <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
                {artistNames && (
                  <Chip label={artistNames} size="small" color="primary" variant="outlined" />
                )}
                <Typography
                  component="a"
                  href={`https://www.youtube.com/watch?v=${mv.youtubeId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="caption"
                  sx={{ color: 'primary.main', fontWeight: 700, textDecoration: 'none', '&:hover': { textDecoration: 'underline' } }}
                >
                  {t('mv.openYoutube', 'Mở trên YouTube ↗')}
                </Typography>
              </Stack>
            </Stack>
          </Grid>

          {otherMvs.length > 0 && (
            <Grid size={{ xs: 12, md: 4 }}>
              <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 1.5 }}>
                {t('mv.otherMvs', 'MV khác')} ({otherMvs.length})
              </Typography>
              <Stack spacing={1.25} sx={{ maxHeight: 420, overflowY: 'auto', pr: 0.5 }}>
                {otherMvs.map((item) => (
                  <Box
                    key={item._id}
                    onClick={() => onSelectMv(item)}
                    sx={{
                      display: 'flex',
                      gap: 1.25,
                      p: 1,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: 'divider',
                      transition: 'all 0.2s ease',
                      '&:hover': {
                        borderColor: 'primary.main',
                        bgcolor: 'action.hover',
                      },
                    }}
                  >
                    <Box
                      sx={{
                        position: 'relative',
                        width: 112,
                        aspectRatio: '16 / 9',
                        borderRadius: '8px',
                        overflow: 'hidden',
                        flexShrink: 0,
                        bgcolor: '#000',
                      }}
                    >
                      <Box
                        component="img"
                        src={thumbnailOf(item)}
                        alt={item.title}
                        onError={(event) => {
                          const image = event.currentTarget;
                          const fallback =
                            item.songId?.imageUrl ||
                            `https://i.ytimg.com/vi/${encodeURIComponent(item.youtubeId)}/default.jpg`;
                          if (image.dataset.fallback !== 'true') {
                            image.dataset.fallback = 'true';
                            image.src = fallback;
                          } else {
                            image.onerror = null;
                          }
                        }}
                        sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                      <Box
                        sx={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: 'rgba(0,0,0,0.28)',
                        }}
                      >
                        <PlayIcon sx={{ color: '#fff', fontSize: 24 }} />
                      </Box>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" fontWeight={700} noWrap title={item.title}>
                        {item.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                        {(item.artists || []).map((a) => a.name).filter(Boolean).join(', ')}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Stack>
            </Grid>
          )}
        </Grid>
      </DialogContent>
    </Dialog>
  );
}

export default MvPlayerDialog;
