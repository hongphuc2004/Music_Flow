import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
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
  PlayArrowRounded as PlayIcon,
  SearchRounded as SearchIcon,
} from '@mui/icons-material';
import { RecordHero } from '../../components/Layout/client/RecordTracks';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientAlbumsApi } from '../../services/client.service';
import { useClientPlayerActions } from '../../features/player/ClientPlayerProvider';
import { useLanguage } from '../../context/LanguageContext';

const PAGE_LIMIT = 24;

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
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} gap={2}>
          <Typography variant="h4" component="h1">{t('albums.title')}</Typography>
          <TextField value={searchInput} onChange={e => setSearchInput(e.target.value)} size="small"
            placeholder={t('albums.searchPlaceholder')} sx={{ width: { xs: '100%', sm: 310 } }}
            slotProps={{ htmlInput: { 'aria-label': t('albums.searchPlaceholder') }, input: {
              startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment>,
            } }} />
        </Stack>
        {error && <Alert severity="error">{error}</Alert>}
        {!loading && !error && featuredAlbum && (
          <RecordHero kind={t('albums.featuredBadge')} title={featuredAlbum.title} cover={featuredAlbum.coverImage}
            byline={(featuredAlbum.artists || []).map(a => a.name).filter(Boolean).join(', ') || t('albums.variousArtists')}
            count={featuredAlbum.songs?.length || 0}>
            <Button startIcon={<PlayIcon />} onClick={() => handlePlayAlbum(featuredAlbum)}
              sx={{ px: 2.5, bgcolor: '#fff', color: '#201a38', borderRadius: 8, '&:hover': { bgcolor: '#eae6ff' } }}>{t('albums.playNow')}</Button>
            <Button color="inherit" onClick={() => navigate('/albums/' + (featuredAlbum.slug || featuredAlbum._id))}>{t('albums.viewAlbum')}</Button>
          </RecordHero>
        )}
        {!loading && !error && gridAlbums.length > 0 && (
          <Typography variant="h5">{t('records.allAlbums')} · {total}</Typography>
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
        ) : error ? null : albums.length === 0 ? (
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
                    role="link" tabIndex={0}
                    onKeyDown={event => { if (event.target === event.currentTarget && event.key === 'Enter') navigate('/albums/' + (album.slug || album._id)); }}
                    onClick={() => navigate(`/albums/${album.slug || album._id}`)}
                    sx={{
                      cursor: 'pointer',
                      '&:focus-within .album-play-fab': { opacity: 1, transform: 'none' },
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
