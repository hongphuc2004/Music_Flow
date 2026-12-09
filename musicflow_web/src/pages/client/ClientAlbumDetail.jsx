import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Grid,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import {
  AlbumRounded as AlbumIcon,
  ArrowBackRounded as ArrowBackIcon,
  HeadphonesRounded as PlayCountIcon,
  PlayArrowRounded as PlayIcon,
  ShuffleRounded as ShuffleIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import ClientSongItem from '../../components/Layout/client/ClientSongItem';
import { clientAlbumsApi } from '../../services/client.service';
import { useClientPlayer, useClientPlayerActions } from '../../components/Layout/client/ClientPlayerProvider';
import { getArtistPath } from '../../utils/shareUtil';
import { useLanguage } from '../../context/LanguageContext';

function formatNumber(num) {
  if (!num && num !== 0) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Number(num).toLocaleString('vi-VN');
}

function ClientAlbumDetail() {
  const navigate = useNavigate();
  const { albumId } = useParams();
  const { playSong } = useClientPlayerActions();
  const { currentSong, isPlaying } = useClientPlayer();
  const { t } = useLanguage();

  const [album, setAlbum] = useState(null);
  const [imgError, setImgError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    let active = true;

    const fetchAlbum = async () => {
      try {
        setLoading(true);
        setError('');
        setImgError(false);
        const res = await clientAlbumsApi.getById(albumId);
        if (!active) return;
        setAlbum(res.data?.data || null);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || t('albums.loadAlbumError', 'Không thể tải thông tin album.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    if (albumId) fetchAlbum();
    return () => {
      active = false;
    };
  }, [albumId, t]);

  const songs = useMemo(() => album?.songs || [], [album]);
  const artists = album?.artists || [];
  const totalPlays = useMemo(
    () => songs.reduce((sum, s) => sum + (Number(s.playCount) || 0), 0),
    [songs]
  );

  const isAlbumPlaying = useMemo(() => {
    const activeId = currentSong?._id || currentSong?.id;
    return Boolean(isPlaying && activeId && songs.some((s) => (s._id || s.id) === activeId));
  }, [currentSong, isPlaying, songs]);

  const handlePlayAll = () => {
    if (songs.length > 0) {
      playSong(songs[0], { queue: songs });
    }
  };

  const handleShufflePlay = () => {
    if (songs.length === 0) return;
    const shuffled = [...songs].sort(() => Math.random() - 0.5);
    playSong(shuffled[0], { queue: shuffled });
  };

  return (
    <ClientLayout title={album?.title || t('albums.title', 'Album')}>
      <Stack spacing={3} sx={{ width: '100%' }}>
        <Box>
          <Button
            startIcon={<ArrowBackIcon />}
            onClick={() => navigate('/albums')}
            sx={{
              color: 'text.primary',
              bgcolor: 'background.paper',
              border: '1px solid',
              borderColor: 'divider',
              borderRadius: '99px',
              px: 2.5,
              minHeight: 44,
              fontWeight: 700,
              '&:hover': { bgcolor: 'action.hover', transform: 'translateX(-3px)' },
              transition: 'all 0.2s ease',
            }}
          >
            {t('albums.backToAlbums', 'Quay lại Album')}
          </Button>
        </Box>

        {loading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
            <CircularProgress size={36} sx={{ color: 'primary.main' }} />
          </Box>
        )}

        {error && !loading && <Alert severity="error">{error}</Alert>}

        {!loading && !error && album && (
          <Grid container spacing={4} alignItems="flex-start">
            {/* Left Sticky Vinyl Editorial Panel */}
            <Grid size={{ xs: 12, md: 4, lg: 3.5 }}>
              <Box sx={{ position: { md: 'sticky' }, top: 88 }}>
                <Paper
                  elevation={0}
                  sx={{
                    position: 'relative',
                    overflow: 'hidden',
                    borderRadius: '22px',
                    border: '1px solid',
                    borderColor: 'divider',
                    p: 3,
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#120f1f' : '#f8f8fb'),
                  }}
                >
                  {album.coverImage && !imgError && (
                    <Box
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        backgroundImage: `url(${album.coverImage})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        filter: 'blur(38px) brightness(0.55)',
                        opacity: (theme) => (theme.palette.mode === 'dark' ? 0.28 : 0.14),
                        transform: 'scale(1.25)',
                      }}
                    />
                  )}

                  <Stack spacing={2.25} alignItems="center" sx={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
                    {/* Cover + Peeking Vinyl */}
                    <Box sx={{ position: 'relative', width: '78%', maxWidth: 230, aspectRatio: '1 / 1', mr: { sm: 2.5 } }}>
                      <Box
                        sx={{
                          display: { xs: 'none', sm: 'block' },
                          position: 'absolute',
                          top: '8%',
                          right: '-22%',
                          width: '84%',
                          height: '84%',
                          borderRadius: '50%',
                          background:
                            'radial-gradient(circle, #6c63ff 0%, #6c63ff 14%, #1e1e2e 15%, #11111b 34%, #232334 35%, #11111b 56%, #0d0d14 100%)',
                          boxShadow: '0 10px 26px rgba(0,0,0,0.45)',
                          border: '1px solid rgba(255,255,255,0.1)',
                          animation: isAlbumPlaying ? 'albumVinylSpin 7s linear infinite' : 'none',
                          '@keyframes albumVinylSpin': {
                            from: { transform: 'rotate(0deg)' },
                            to: { transform: 'rotate(360deg)' },
                          },
                        }}
                      />

                      <Box
                        sx={{
                          position: 'relative',
                          zIndex: 1,
                          width: '100%',
                          height: '100%',
                          borderRadius: '16px',
                          overflow: 'hidden',
                          boxShadow: '0 14px 30px rgba(0,0,0,0.35)',
                          border: '2px solid rgba(255,255,255,0.15)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          bgcolor: 'background.paper',
                        }}
                      >
                        {album.coverImage && !imgError ? (
                          <Box
                            component="img"
                            src={album.coverImage}
                            alt={album.title}
                            onError={() => setImgError(true)}
                            sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                          />
                        ) : (
                          <AlbumIcon sx={{ fontSize: 64, color: 'primary.main', opacity: 0.8 }} />
                        )}
                      </Box>
                    </Box>

                    <Chip
                      icon={<AlbumIcon style={{ fontSize: 13, color: '#fff' }} />}
                      label="ALBUM"
                      size="small"
                      sx={{
                        bgcolor: '#6c63ff',
                        color: '#fff',
                        fontWeight: 800,
                        fontSize: 10.5,
                        letterSpacing: 1.2,
                      }}
                    />

                    <Typography variant="h5" fontWeight={900} sx={{ letterSpacing: '-0.4px', wordBreak: 'break-word' }}>
                      {album.title}
                    </Typography>

                    <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                      {artists.length > 0 ? (
                        artists.map((artist, idx) => (
                          <Box
                            component="span"
                            key={artist._id}
                            onClick={() => navigate(getArtistPath(artist))}
                            sx={{
                              color: 'text.primary',
                              fontWeight: 700,
                              cursor: 'pointer',
                              '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                            }}
                          >
                            {artist.name}
                            {idx < artists.length - 1 ? ', ' : ''}
                          </Box>
                        ))
                      ) : (
                        <span>{t('albums.variousArtists', 'Nhiều nghệ sĩ')}</span>
                      )}
                    </Typography>

                    <Stack direction="row" spacing={1.5} alignItems="center" justifyContent="center" flexWrap="wrap">
                      <Typography variant="caption" color="text.secondary" fontWeight={700}>
                        {t('albums.songsCount', { count: songs.length })}
                      </Typography>
                      {totalPlays > 0 && (
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          fontWeight={700}
                          sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
                        >
                          • <PlayCountIcon sx={{ fontSize: 14, color: 'primary.main' }} /> {formatNumber(totalPlays)}
                        </Typography>
                      )}
                    </Stack>

                    <Stack direction="row" spacing={1.25} sx={{ width: '100%', pt: 0.5 }}>
                      <Button
                        fullWidth
                        variant="contained"
                        disabled={!songs.length}
                        onClick={handlePlayAll}
                        startIcon={<PlayIcon />}
                        sx={{
                          minHeight: 44,
                          borderRadius: '99px',
                          fontWeight: 800,
                          background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
                          boxShadow: '0 6px 20px rgba(108, 99, 255, 0.35)',
                        }}
                      >
                        {t('albums.playAll', 'Phát tất cả')}
                      </Button>
                      <Button
                        variant="outlined"
                        aria-label={t('albums.shufflePlay', 'Phát ngẫu nhiên')}
                        disabled={!songs.length}
                        onClick={handleShufflePlay}
                        sx={{ minHeight: 44, minWidth: 48, borderRadius: '99px', px: 1.5 }}
                      >
                        <ShuffleIcon fontSize="small" />
                      </Button>
                    </Stack>
                  </Stack>
                </Paper>
              </Box>
            </Grid>

            {/* Right Column: Tracklist */}
            <Grid size={{ xs: 12, md: 8, lg: 8.5 }}>
              <Paper
                elevation={0}
                sx={{
                  p: { xs: 2, md: 3 },
                  borderRadius: '22px',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Typography variant="h6" fontWeight={800} sx={{ letterSpacing: '-0.3px' }}>
                    {t('albums.tracklistTitle', 'Danh sách bài hát')}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" fontWeight={700}>
                    {t('albums.tracksCount', { count: songs.length })}
                  </Typography>
                </Stack>

                <Stack spacing={1}>
                  {songs.map((song, index) => (
                    <ClientSongItem
                      key={song._id || song.id}
                      song={song}
                      index={index + 1}
                      isCurrent={currentSong?._id === (song._id || song.id)}
                      isPlaying={isPlaying && currentSong?._id === (song._id || song.id)}
                      onPlay={() => playSong(song, { queue: songs })}
                      showDuration={true}
                      sx={{ borderRadius: 1.5 }}
                    />
                  ))}

                  {!songs.length && (
                    <Typography color="text.secondary" sx={{ py: 6, textAlign: 'center', fontWeight: 600 }}>
                      {t('albums.emptyAlbum', 'Album này chưa có bài hát nào.')}
                    </Typography>
                  )}
                </Stack>
              </Paper>
            </Grid>
          </Grid>
        )}
      </Stack>
    </ClientLayout>
  );
}

export default ClientAlbumDetail;
