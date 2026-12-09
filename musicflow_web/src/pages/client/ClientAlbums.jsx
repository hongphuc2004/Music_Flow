import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Grid,
  IconButton,
  InputAdornment,
  Pagination,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AlbumRounded as AlbumIcon,
  AutoAwesomeRounded as FeaturedIcon,
  PlayArrowRounded as PlayIcon,
  SearchRounded as SearchIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientAlbumsApi } from '../../services/client.service';
import { useClientPlayerActions } from '../../components/Layout/client/ClientPlayerProvider';
import { useLanguage } from '../../context/LanguageContext';

const PAGE_LIMIT = 24;

function VinylDisc({ size = 140, spinning = false }) {
  return (
    <Box
      sx={{
        width: size,
        height: size,
        borderRadius: '50%',
        background:
          'radial-gradient(circle, #6c63ff 0%, #6c63ff 14%, #1e1e2e 15%, #11111b 32%, #232334 33%, #11111b 52%, #1e1e2e 53%, #0d0d14 100%)',
        boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
        border: '1px solid rgba(255,255,255,0.1)',
        position: 'relative',
        flexShrink: 0,
        animation: spinning ? 'vinylSpin 8s linear infinite' : 'none',
        '@keyframes vinylSpin': {
          from: { transform: 'rotate(0deg)' },
          to: { transform: 'rotate(360deg)' },
        },
        '&::after': {
          content: '""',
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: '10%',
          height: '10%',
          borderRadius: '50%',
          bgcolor: '#0b0b12',
          transform: 'translate(-50%, -50%)',
        },
      }}
    />
  );
}

function AlbumArtwork({ src, title }) {
  const [imgError, setImgError] = useState(false);

  if (!src || imgError) {
    return (
      <Box
        sx={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, rgba(108,99,255,0.24) 0%, rgba(0,188,212,0.18) 100%)',
        }}
      >
        <AlbumIcon sx={{ fontSize: 48, color: 'primary.main', opacity: 0.85 }} />
      </Box>
    );
  }

  return (
    <Box
      component="img"
      src={src}
      alt={title}
      loading="lazy"
      onError={() => setImgError(true)}
      className="album-cover-img"
      sx={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        display: 'block',
        transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
      }}
    />
  );
}

function ClientAlbums() {
  const navigate = useNavigate();
  const { playSong } = useClientPlayerActions();
  const { t } = useLanguage();
  const [albums, setAlbums] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setQuery(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    const fetchAlbums = async () => {
      try {
        setLoading(true);
        setError('');
        const res = await clientAlbumsApi.getAll({
          page,
          limit: PAGE_LIMIT,
          ...(query ? { q: query } : {}),
        });
        if (!active) return;
        setAlbums(res.data?.data || []);
        setTotal(res.data?.total || 0);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || t('albums.loadError', 'Không thể tải danh sách album.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchAlbums();
    return () => {
      active = false;
    };
  }, [page, query, t]);

  const featuredAlbum = useMemo(() => {
    if (page !== 1 || query || albums.length === 0) return null;
    return albums.reduce((best, cur) =>
      (cur.songs?.length || 0) > (best.songs?.length || 0) ? cur : best
    , albums[0]);
  }, [albums, page, query]);

  const gridAlbums = useMemo(() => {
    if (!featuredAlbum) return albums;
    return albums.filter((a) => a._id !== featuredAlbum._id);
  }, [albums, featuredAlbum]);

  const handlePlayAlbum = async (album) => {
    try {
      const res = await clientAlbumsApi.getById(album.slug || album._id);
      const songs = res.data?.data?.songs || [];
      if (songs.length > 0) {
        playSong(songs[0], { queue: songs });
      } else {
        navigate(`/albums/${album.slug || album._id}`);
      }
    } catch {
      navigate(`/albums/${album.slug || album._id}`);
    }
  };

  const totalPages = Math.ceil(total / PAGE_LIMIT);

  return (
    <ClientLayout title={t('albums.title', 'Album')}>
      <Stack spacing={3.5} sx={{ width: '100%' }}>
        {/* Header + Pill Search */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'stretch', sm: 'center' }}
          justifyContent="space-between"
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: '-0.03em' }}>
              {t('albums.title', 'Album')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 550 }}>
              {total > 0 ? t('albums.subtitleCount', { count: total }) : t('albums.subtitleEmpty', 'Khám phá bộ sưu tập album')}
            </Typography>
          </Box>

          <TextField
            size="small"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('albums.searchPlaceholder', 'Tìm tên album...')}
            sx={{
              width: { xs: '100%', sm: 290 },
              '& .MuiOutlinedInput-root': {
                borderRadius: '99px',
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.03)',
                '& fieldset': {
                  borderColor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
                },
                '&:hover fieldset': { borderColor: 'primary.main' },
              },
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" color="action" />
                </InputAdornment>
              ),
            }}
          />
        </Stack>

        {error && <Alert severity="error">{error}</Alert>}

        {/* Featured Vinyl Editorial Hero */}
        {!loading && featuredAlbum && (
          <Box
            sx={{
              position: 'relative',
              borderRadius: '22px',
              overflow: 'hidden',
              border: '1px solid',
              borderColor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)',
              bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#120f1f' : '#f8f8fb'),
            }}
          >
            {featuredAlbum.coverImage && (
              <Box
                sx={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage: `url(${featuredAlbum.coverImage})`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  filter: 'blur(40px) brightness(0.55)',
                  opacity: (theme) => (theme.palette.mode === 'dark' ? 0.35 : 0.18),
                  transform: 'scale(1.2)',
                }}
              />
            )}

            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={{ xs: 3, md: 5 }}
              alignItems="center"
              sx={{
                position: 'relative',
                zIndex: 1,
                p: { xs: 3, md: 4 },
                background: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'linear-gradient(90deg, rgba(16,14,28,0.88) 0%, rgba(16,14,28,0.68) 100%)'
                    : 'linear-gradient(90deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.75) 100%)',
              }}
            >
              {/* Cover + Peeking Vinyl */}
              <Box
                onClick={() => navigate(`/albums/${featuredAlbum.slug || featuredAlbum._id}`)}
                sx={{
                  position: 'relative',
                  width: { xs: 150, md: 176 },
                  height: { xs: 150, md: 176 },
                  mr: { sm: 4 },
                  flexShrink: 0,
                  cursor: 'pointer',
                  '&:hover .hero-vinyl': { transform: 'translateX(14px)' },
                }}
              >
                <Box
                  className="hero-vinyl"
                  sx={{
                    display: { xs: 'none', sm: 'block' },
                    position: 'absolute',
                    top: '50%',
                    right: -46,
                    mt: '-72px',
                    transition: 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                    zIndex: 0,
                  }}
                >
                  <VinylDisc size={144} />
                </Box>
                <Box
                  sx={{
                    position: 'relative',
                    zIndex: 1,
                    width: '100%',
                    height: '100%',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    boxShadow: '0 14px 32px rgba(0,0,0,0.4)',
                    border: '2px solid rgba(255,255,255,0.14)',
                  }}
                >
                  <AlbumArtwork src={featuredAlbum.coverImage} title={featuredAlbum.title} />
                </Box>
              </Box>

              {/* Editorial Info */}
              <Stack spacing={1.25} sx={{ minWidth: 0, textAlign: { xs: 'center', sm: 'left' } }}>
                <Chip
                  icon={<FeaturedIcon style={{ fontSize: 14, color: '#fff' }} />}
                  label={t('albums.featuredBadge', 'ALBUM NỔI BẬT')}
                  size="small"
                  sx={{
                    alignSelf: { xs: 'center', sm: 'flex-start' },
                    bgcolor: 'primary.main',
                    color: '#fff',
                    fontWeight: 800,
                    fontSize: 10.5,
                    letterSpacing: 1,
                  }}
                />
                <Typography
                  variant="h4"
                  sx={{ fontWeight: 900, letterSpacing: '-0.03em', wordBreak: 'break-word' }}
                >
                  {featuredAlbum.title}
                </Typography>
                <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {(featuredAlbum.artists || []).map((a) => a.name).filter(Boolean).join(', ') || t('albums.variousArtists', 'Nhiều nghệ sĩ')}
                  {' • '}
                  {t('albums.songsCount', { count: featuredAlbum.songs?.length || 0 })}
                </Typography>

                <Stack
                  direction="row"
                  spacing={1.5}
                  justifyContent={{ xs: 'center', sm: 'flex-start' }}
                  sx={{ pt: 1 }}
                >
                  <Button
                    variant="contained"
                    startIcon={<PlayIcon />}
                    onClick={() => handlePlayAlbum(featuredAlbum)}
                    sx={{
                      minHeight: 44,
                      px: 3,
                      borderRadius: '99px',
                      fontWeight: 800,
                      background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
                    }}
                  >
                    {t('albums.playNow', 'Phát ngay')}
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => navigate(`/albums/${featuredAlbum.slug || featuredAlbum._id}`)}
                    sx={{ minHeight: 44, px: 3, borderRadius: '99px', fontWeight: 700 }}
                  >
                    {t('albums.viewAlbum', 'Xem album')}
                  </Button>
                </Stack>
              </Stack>
            </Stack>
          </Box>
        )}

        {/* Minimal Editorial Grid */}
        {loading ? (
          <Grid container spacing={2.5}>
            {Array.from({ length: 12 }).map((_, idx) => (
              <Grid size={{ xs: 6, sm: 4, md: 3, lg: 2 }} key={idx}>
                <Skeleton variant="rounded" sx={{ width: '100%', aspectRatio: '1 / 1', height: 'auto', borderRadius: '14px' }} />
                <Skeleton width="80%" sx={{ mt: 1 }} />
                <Skeleton width="55%" />
              </Grid>
            ))}
          </Grid>
        ) : albums.length === 0 ? (
          <Alert severity="info">
            {query ? t('albums.emptySearch', { query }) : t('albums.emptyList', 'Chưa có album nào trong hệ thống.')}
          </Alert>
        ) : (
          <Grid container spacing={2.5}>
            {gridAlbums.map((album) => {
              const artistNames = (album.artists || []).map((a) => a.name).filter(Boolean).join(', ');
              const trackCount = album.songs?.length || 0;
              return (
                <Grid size={{ xs: 6, sm: 4, md: 3, lg: 2 }} key={album._id}>
                  <Box
                    onClick={() => navigate(`/albums/${album.slug || album._id}`)}
                    sx={{
                      cursor: 'pointer',
                      minWidth: 0,
                      '&:hover .album-cover-img': { transform: 'scale(1.05)' },
                      '&:hover .album-play-fab': { opacity: 1, transform: 'translateY(0)' },
                    }}
                  >
                    <Box
                      sx={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '1 / 1',
                        borderRadius: '14px',
                        overflow: 'hidden',
                        mb: 1.1,
                        border: '1px solid',
                        borderColor: (theme) =>
                          theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.06)',
                        boxShadow: '0 8px 20px rgba(0,0,0,0.16)',
                      }}
                    >
                      <AlbumArtwork src={album.coverImage} title={album.title} />

                      {/* Compact track count pill */}
                      <Box
                        sx={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          px: 1,
                          py: 0.25,
                          borderRadius: '99px',
                          bgcolor: 'rgba(15, 23, 42, 0.72)',
                          backdropFilter: 'blur(6px)',
                          color: '#fff',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                        }}
                      >
                        {t('albums.tracksBadge', { count: trackCount })}
                      </Box>

                      {/* Bottom-right Play FAB */}
                      <IconButton
                        className="album-play-fab"
                        aria-label={t('albums.playAlbumAria', { title: album.title, defaultValue: `Phát album ${album.title}` })}
                        onClick={(e) => {
                          e.stopPropagation();
                          handlePlayAlbum(album);
                        }}
                        sx={{
                          position: 'absolute',
                          bottom: 10,
                          right: 10,
                          width: 44,
                          height: 44,
                          bgcolor: 'primary.main',
                          color: '#fff',
                          opacity: { xs: 1, md: 0 },
                          transform: { xs: 'none', md: 'translateY(8px)' },
                          boxShadow: '0 8px 20px rgba(108,99,255,0.45)',
                          transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                          '&:hover': { bgcolor: 'primary.dark', transform: 'scale(1.08)' },
                        }}
                      >
                        <PlayIcon />
                      </IconButton>
                    </Box>

                    <Typography variant="body2" fontWeight={800} noWrap title={album.title}>
                      {album.title}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontWeight: 550 }}>
                      {artistNames || t('albums.variousArtists', 'Nhiều nghệ sĩ')}
                    </Typography>
                  </Box>
                </Grid>
              );
            })}
          </Grid>
        )}

        {totalPages > 1 && (
          <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1 }}>
            <Pagination
              count={totalPages}
              page={page}
              onChange={(_, value) => {
                setPage(value);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              color="primary"
            />
          </Box>
        )}
      </Stack>
    </ClientLayout>
  );
}

export default ClientAlbums;
