import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Skeleton,
  Stack,
  Typography,
  IconButton,
  Grid,
} from '@mui/material';
import {
  RefreshRounded as RefreshIcon,
  MusicNoteRounded as MusicIcon,
  PlayArrowRounded as PlayIcon,
  AutoAwesomeRounded as SparklesIcon,
  WhatshotRounded as FireIcon,
  LibraryMusicRounded as LibraryMusicIcon,
  RadioRounded as RadioIcon,
  BoltRounded as BoltIcon,
  WavesRounded as WavesIcon,
  CasinoRounded as ShuffleIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientPlaylistsApi, clientSongsApi, clientTopicsApi } from '../../services/client.service';
import { useClientPlayerActions } from '../../components/Layout/client/ClientPlayerProvider';
import ClientSongMoreMenu from '../../components/Layout/client/ClientSongMoreMenu';
import ClientAdBannerCard from '../../components/common/ui/client/ClientAdBannerCard';
import { useLanguage } from '../../context/LanguageContext';
import { getArtistPath } from '../../utils/shareUtil';
import { getOptimizedImageUrl } from '../../utils/imageUtil';

const toSlug = (str) => {
  if (!str) return '';
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
};

const getRecentPlayedStorageKey = () => {
  const userId = localStorage.getItem('userId') || 'anonymous';
  return `musicflow_recent_played_${userId}`;
};

const readRecentPlayedSongs = () => {
  try {
    const raw = localStorage.getItem(getRecentPlayedStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const getPersonalizedGreeting = (t) => {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) {
    return {
      text: t('discover.greetingMorning', 'Chào buổi sáng'),
      subtitle: t('discover.greetingMorningSub', 'Khởi động ngày mới cùng những giai điệu tràn đầy năng lượng!'),
      icon: '☀️',
    };
  } else if (hour >= 12 && hour < 18) {
    return {
      text: t('discover.greetingAfternoon', 'Chào buổi chiều'),
      subtitle: t('discover.greetingAfternoonSub', 'Khám phá giai điệu mới nạp đầy cảm hứng!'),
      icon: '🌤️',
    };
  } else {
    return {
      text: t('discover.greetingEvening', 'Chào buổi tối'),
      subtitle: t('discover.greetingEveningSub', 'Thả mình vào không gian giai điệu thư giãn!'),
      icon: '🌙',
    };
  }
};

function ClientDiscover() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { playSong } = useClientPlayerActions();
  const [songs, setSongs] = useState([]);
  const [suggestedSongs, setSuggestedSongs] = useState([]);
  const [trendingSongs, setTrendingSongs] = useState([]);
  const [topics, setTopics] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshingSuggestions, setRefreshingSuggestions] = useState(false);
  const [playingPlaylistId, setPlayingPlaylistId] = useState(null);
  const [error, setError] = useState('');

  // Active Category Filter
  const viewParam = searchParams.get('view');
  const [activeCategory, setActiveCategory] = useState('all');

  useEffect(() => {
    if (viewParam === 'artists' || viewParam === 'mixes') {
      setActiveCategory('mixes');
    } else if (viewParam === 'playlists') {
      setActiveCategory('playlists');
    } else if (viewParam === 'top100') {
      setActiveCategory('top100');
    } else if (viewParam === 'songs') {
      setActiveCategory('songs');
    } else if (viewParam === 'recent') {
      setActiveCategory('recent');
    } else {
      setActiveCategory('all');
    }
  }, [viewParam]);

  const handleSelectCategory = (catId) => {
    setActiveCategory(catId);
    if (catId === 'all') {
      setSearchParams({});
    } else if (catId === 'mixes') {
      setSearchParams({ view: 'artists' });
    } else {
      setSearchParams({ view: catId });
    }
  };

  const greeting = useMemo(() => getPersonalizedGreeting(t), [t]);

  const categories = useMemo(() => [
    { id: 'all', label: t('discover.tabAll', '✨ Dành Cho Bạn') },
    { id: 'songs', label: t('discover.tabSongs', '🎧 Gợi Ý Hôm Nay') },
    { id: 'recent', label: t('discover.tabRecent', '🕒 Nghe Gần Đây') },
    { id: 'mixes', label: t('discover.tabMixes', '🎤 Nghệ Sĩ Yêu Thích') },
    { id: 'top100', label: t('discover.tabTop', '🏆 Bảng Xếp Hạng Hot') },
    { id: 'playlists', label: t('discover.tabPlaylists', '📻 Tuyển Tập Đặc Sắc') },
  ], [t]);

  const fetchRecommendedSongs = useCallback(async ({ forceFresh = false } = {}) => {
    const params = {
      limit: 24,
      ...(forceFresh ? { refresh: true } : {}),
    };
    const songsRes = await clientSongsApi.getRecommended(params);
    return Array.isArray(songsRes.data) ? songsRes.data : [];
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [songsRes, topicsRes, playlistsRes, rankingsRes] = await Promise.all([
        fetchRecommendedSongs(),
        clientTopicsApi.getAll(),
        clientPlaylistsApi.getSystem({ limit: 20 }),
        clientSongsApi.getRankings('week', { includeDiscoveryFallback: true }).catch(() => ({ data: {} })),
      ]);

      const nextSongs = songsRes;
      const weeklyRankings = rankingsRes.data?.rankings?.some((item) => item.periodPlayCount > 0)
        ? rankingsRes.data.rankings
        : (rankingsRes.data?.discoveryFallback?.songs || []);
      setSongs(nextSongs);
      setSuggestedSongs(nextSongs.slice(0, 6));
      setTrendingSongs(weeklyRankings.slice(0, 6));
      setTopics(Array.isArray(topicsRes.data) ? topicsRes.data : []);
      setPlaylists(playlistsRes.data?.playlists || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể tải dữ liệu khám phá.');
    } finally {
      setLoading(false);
    }
  }, [fetchRecommendedSongs]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const refreshSuggestedSongsOnly = async () => {
    try {
      setRefreshingSuggestions(true);
      setError('');
      const nextSongs = await fetchRecommendedSongs({ forceFresh: true });
      setSuggestedSongs(nextSongs.slice(0, 6));
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể làm mới gợi ý bài hát.');
    } finally {
      setRefreshingSuggestions(false);
    }
  };

  const handleSurpriseMe = () => {
    if (songs.length > 0) {
      const randomIndex = Math.floor(Math.random() * songs.length);
      playSong(songs[randomIndex], { queue: songs });
    }
  };

  const recentSongs = useMemo(() => readRecentPlayedSongs().slice(0, 6), []);
  const recentQueue = recentSongs.length > 0 ? recentSongs : songs.slice(0, 6);

  const top100Cards = useMemo(() => {
    if (trendingSongs.length > 0) return trendingSongs;
    return [...songs]
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0))
      .slice(0, 6);
  }, [trendingSongs, songs]);

  const featuredPlaylist = useMemo(() => playlists[0] || null, [playlists]);
  const subPlaylists = useMemo(() => playlists.slice(1, 5), [playlists]);

  const artistMixCards = useMemo(() => {
    const artistMap = new Map();
    songs.forEach((song) => {
      if (!Array.isArray(song.artists)) return;
      song.artists.forEach((artist) => {
        if (!artist?._id || artistMap.has(artist._id)) return;
        artistMap.set(artist._id, {
          id: artist._id,
          name: artist.name || 'Unknown artist',
          avatar: artist.avatar || song.imageUrl || '',
          subtitle: (song.artists || []).map((a) => a?.name).filter(Boolean).join(', '),
        });
      });
    });
    return [...artistMap.values()].slice(0, 6);
  }, [songs]);

  const handlePlayPlaylist = async (e, playlist) => {
    e.stopPropagation();
    if (!playlist?._id) return;

    try {
      setPlayingPlaylistId(playlist._id);
      const res = await clientPlaylistsApi.getSystemById(playlist._id);
      const fullPlaylist = res.data?.playlist;
      const playlistSongs = Array.isArray(fullPlaylist?.songs) ? fullPlaylist.songs : [];
      if (playlistSongs.length > 0) {
        playSong(playlistSongs[0], { queue: playlistSongs });
      }
    } catch (err) {
      console.error('Không thể phát playlist:', err);
    } finally {
      setPlayingPlaylistId(null);
    }
  };

  const handlePlayArtistMix = (e, artistId) => {
    e.stopPropagation();
    const artistSongs = songs.filter((song) =>
      Array.isArray(song.artists) && song.artists.some((a) => a?._id === artistId)
    );
    if (artistSongs.length > 0) {
      playSong(artistSongs[0], { queue: artistSongs });
    }
  };

  const spotlightSong = top100Cards[0] || songs[0] || null;

  return (
    <ClientLayout title={t('discover.title', 'Khám phá')}>
      {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 3 }}>{error}</Alert>}

      {loading ? (
        <Stack spacing={3} sx={{ width: '100%', pb: 5 }}>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
            <Box>
              <Skeleton variant="text" width={240} height={42} />
              <Skeleton variant="text" width={320} height={24} />
            </Box>
            <Stack direction="row" spacing={1}>
              {[1, 2, 3, 4].map((item) => (
                <Skeleton key={item} variant="rounded" width={110} height={36} sx={{ borderRadius: '99px' }} />
              ))}
            </Stack>
          </Stack>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 7.5 }}>
              <Skeleton variant="rounded" height={330} sx={{ borderRadius: '14px' }} />
            </Grid>
            <Grid size={{ xs: 12, lg: 4.5 }}>
              <Skeleton variant="rounded" height={330} sx={{ borderRadius: '28px' }} />
            </Grid>
          </Grid>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Skeleton variant="rounded" height={320} sx={{ borderRadius: '24px' }} />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Skeleton variant="rounded" height={320} sx={{ borderRadius: '24px' }} />
            </Grid>
          </Grid>
        </Stack>
      ) : (
        <Stack spacing={4} sx={{ width: '100%', pb: 5 }}>

          {/* ── 0. GREETING & RADAR NAVIGATION BAR ── */}
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2}>
            <Box>
              <Typography
                variant="h4"
                sx={{
                  fontWeight: 950,
                  letterSpacing: '-0.04em',
                  lineHeight: 1.15,
                  fontSize: { xs: '1.6rem', sm: '2rem' },
                  background: (theme) => theme.palette.mode === 'dark'
                    ? 'linear-gradient(135deg, #ffffff 20%, #a5b4fc 60%, #00e5ff 100%)'
                    : 'linear-gradient(135deg, #1e1b4b 10%, #4f46e5 60%, #0284c7 100%)',
                  WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent',
                }}
              >
                {greeting.text} {greeting.icon}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 550, mt: 0.25 }}>
                {greeting.subtitle}
              </Typography>
            </Box>

            {/* Quick Categories Filter Pills */}
            <Stack
              direction="row"
              spacing={1}
              sx={{
                overflowX: 'auto',
                WebkitOverflowScrolling: 'touch',
                touchAction: 'pan-x',
                scrollbarWidth: 'none',
                '&::-webkit-scrollbar': { display: 'none' },
                maxWidth: '100%',
              }}
            >
              {categories.map((cat) => {
                const isTabActive = activeCategory === cat.id;
                return (
                  <Box
                    key={cat.id}
                    onClick={() => handleSelectCategory(cat.id)}
                    sx={{
                      flexShrink: 0,
                      px: 2,
                      py: 0.75,
                      borderRadius: '9999px',
                      cursor: 'pointer',
                      fontSize: 12.5,
                      fontWeight: isTabActive ? 850 : 600,
                      whiteSpace: 'nowrap',
                      bgcolor: isTabActive ? '#6c63ff' : (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)',
                      color: isTabActive ? '#fff' : (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.7)' : '#334155',
                      border: '1px solid',
                      borderColor: isTabActive ? '#8c85ff' : (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
                      boxShadow: isTabActive ? '0 4px 16px rgba(108, 99, 255, 0.45)' : 'none',
                      transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                      '&:hover': {
                        bgcolor: isTabActive ? '#5246e2' : (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.07)',
                        transform: 'translateY(-1.5px)',
                      },
                    }}
                  >
                    {cat.label}
                  </Box>
                );
              })}
            </Stack>
          </Stack>

          {/* ── 1. EDITORIAL HERO & QUICK MOOD STRIP (APPLE MUSIC / SPOTIFY BROWSE STYLE) ── */}
          {activeCategory === 'all' && (
            <Stack spacing={2.5}>
              <Grid container spacing={2.5} alignItems="stretch">
                {/* Editorial Feature Banner (7/12) */}
                <Grid size={{ xs: 12, lg: 7 }}>
                  <Box
                    sx={{
                      height: '100%',
                      minHeight: 250,
                      p: { xs: 2.75, sm: 3.5 },
                      borderRadius: '24px',
                      position: 'relative',
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      border: '1px solid',
                      borderColor: 'divider',
                      background: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'linear-gradient(135deg, #1b233d 0%, #11182c 100%)'
                          : 'linear-gradient(135deg, #eef6ff 0%, #f8faff 100%)',
                    }}
                  >
                    {spotlightSong?.imageUrl && (
                      <Box
                        sx={{
                          position: 'absolute',
                          inset: 0,
                          backgroundImage: `url(${spotlightSong.imageUrl})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          filter: 'blur(48px) saturate(1.5)',
                          opacity: (theme) => (theme.palette.mode === 'dark' ? 0.25 : 0.14),
                          transform: 'scale(1.15)',
                          pointerEvents: 'none',
                        }}
                      />
                    )}

                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={3}
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      sx={{ position: 'relative', zIndex: 1, flex: 1 }}
                    >
                      <Avatar
                        src={spotlightSong?.imageUrl || featuredPlaylist?.imageUrl || undefined}
                        variant="rounded"
                        sx={{
                          width: { xs: 112, sm: 148 },
                          height: { xs: 112, sm: 148 },
                          borderRadius: '20px',
                          flexShrink: 0,
                          boxShadow: '0 14px 32px rgba(0, 0, 0, 0.28)',
                        }}
                      >
                        <MusicIcon sx={{ fontSize: 48 }} />
                      </Avatar>

                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography
                          variant="overline"
                          sx={{
                            fontWeight: 900,
                            letterSpacing: 1.4,
                            color: (theme) => (theme.palette.mode === 'dark' ? '#38bdf8' : '#0284c7'),
                            display: 'block',
                            mb: 0.5,
                          }}
                        >
                          {t('discover.editorialPick', 'TUYỂN CHỌN NỔI BẬT')}
                        </Typography>
                        <Typography
                          variant="h4"
                          sx={{ fontWeight: 900, letterSpacing: '-0.03em', mb: 0.5, fontSize: { xs: '1.45rem', sm: '1.85rem' } }}
                          noWrap
                        >
                          {spotlightSong?.title || featuredPlaylist?.title || t('discover.title', 'Khám phá')}
                        </Typography>
                        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, mb: 2.25 }} noWrap>
                          {Array.isArray(spotlightSong?.artists) && spotlightSong.artists.length > 0
                            ? spotlightSong.artists.map((a) => a?.name).filter(Boolean).join(', ')
                            : (spotlightSong?.artistText || t('discover.editorialSub', 'Giai điệu nổi bật được tuyển chọn dành riêng cho bạn.'))}
                        </Typography>

                        <Stack direction="row" spacing={1.25} flexWrap="wrap" useFlexGap>
                          <Button
                            variant="contained"
                            startIcon={<PlayIcon />}
                            onClick={() => spotlightSong && playSong(spotlightSong, { queue: songs })}
                            sx={{
                              borderRadius: '9999px',
                              px: 2.75,
                              py: 0.9,
                              fontWeight: 800,
                              textTransform: 'none',
                              background: 'linear-gradient(135deg, #06b6d4 0%, #6c63ff 100%)',
                              boxShadow: '0 6px 20px rgba(6, 182, 212, 0.32)',
                            }}
                          >
                            {t('discover.playNow', 'Nghe ngay')}
                          </Button>
                          <Button
                            variant="outlined"
                            startIcon={<ShuffleIcon />}
                            onClick={handleSurpriseMe}
                            sx={{
                              borderRadius: '9999px',
                              px: 2.25,
                              py: 0.9,
                              fontWeight: 700,
                              textTransform: 'none',
                              borderColor: 'divider',
                              color: 'text.primary',
                            }}
                          >
                            {t('discover.surpriseMe', 'Nghe ngẫu nhiên')}
                          </Button>
                        </Stack>
                      </Box>
                    </Stack>
                  </Box>
                </Grid>

                {/* AI Mood Quick Launcher Card (5/12) */}
                <Grid size={{ xs: 12, lg: 5 }}>
                  <Box
                    sx={{
                      height: '100%',
                      minHeight: 250,
                      p: { xs: 2.75, sm: 3.25 },
                      borderRadius: '24px',
                      border: '1px solid',
                      borderColor: 'divider',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      background: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'linear-gradient(135deg, rgba(24, 34, 62, 0.92) 0%, rgba(16, 22, 42, 0.96) 100%)'
                          : 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
                    }}
                  >
                    <Box>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <SparklesIcon sx={{ color: '#06b6d4', fontSize: 20 }} />
                          <Typography variant="subtitle1" sx={{ fontWeight: 900 }}>
                            {t('discover.aiMoodTitle', 'AI Mood DJ')}
                          </Typography>
                        </Stack>
                        <Button
                          size="small"
                          onClick={() => navigate('/rankings')}
                          startIcon={<FireIcon sx={{ fontSize: 16 }} />}
                          sx={{ fontWeight: 800, textTransform: 'none', color: '#f59e0b' }}
                        >
                          {t('discover.viewRankings', 'Bảng Xếp Hạng')}
                        </Button>
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, fontWeight: 550 }}>
                        {t('discover.aiMoodSub', 'Chọn nhanh tâm trạng để AI tạo danh sách phát hợp gu tức thì.')}
                      </Typography>

                      <Grid container spacing={1}>
                        {[
                          { mood: 'chill', label: t('discover.moodChill', 'Thư giãn'), icon: <WavesIcon fontSize="small" />, color: '#38bdf8' },
                          { mood: 'hyper', label: t('discover.moodEnergy', 'Năng lượng'), icon: <BoltIcon fontSize="small" />, color: '#fbbf24' },
                          { mood: 'party', label: t('discover.moodParty', 'Tiệc tùng'), icon: <FireIcon fontSize="small" />, color: '#fb7185' },
                          { mood: 'focus', label: t('discover.moodFocus', 'Tập trung'), icon: <SparklesIcon fontSize="small" />, color: '#34d399' },
                        ].map((m) => (
                          <Grid size={{ xs: 6 }} key={m.mood}>
                            <Button
                              fullWidth
                              variant="outlined"
                              startIcon={m.icon}
                              onClick={() => navigate(`/ai-mood?mood=${m.mood}`)}
                              sx={{
                                justifyContent: 'flex-start',
                                borderRadius: '14px',
                                py: 1,
                                px: 1.5,
                                fontSize: 12.5,
                                fontWeight: 750,
                                textTransform: 'none',
                                color: 'text.primary',
                                borderColor: 'divider',
                                bgcolor: `${m.color}14`,
                                '& .MuiButton-startIcon': { color: m.color },
                                '&:hover': {
                                  borderColor: m.color,
                                  bgcolor: `${m.color}24`,
                                },
                              }}
                            >
                              {m.label}
                            </Button>
                          </Grid>
                        ))}
                      </Grid>
                    </Box>

                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ pt: 2, mt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                        {songs.length} {t('discover.curatedCount', 'ca khúc đang sẵn sàng')}
                      </Typography>
                      <Button size="small" onClick={loadData} startIcon={<RefreshIcon sx={{ fontSize: 15 }} />} sx={{ fontWeight: 700, textTransform: 'none' }}>
                        {t('discover.refreshAll', 'Làm mới')}
                      </Button>
                    </Stack>
                  </Box>
                </Grid>
              </Grid>

              {/* Horizontal Mood & Genre Strip */}
              {topics.length > 0 && (
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  sx={{
                    overflowX: 'auto',
                    pb: 0.5,
                    scrollbarWidth: 'none',
                    '&::-webkit-scrollbar': { display: 'none' },
                  }}
                >
                  <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: 1, flexShrink: 0, mr: 0.5 }}>
                    {t('discover.topicsLabel', 'Chủ đề:')}
                  </Typography>
                  {topics.slice(0, 14).map((topic) => (
                    <Box
                      key={`strip-${topic._id}`}
                      onClick={() => navigate(`/genres?topic=${toSlug(topic.name) || topic._id}`)}
                      sx={{
                        flexShrink: 0,
                        cursor: 'pointer',
                        px: 1.75,
                        py: 0.6,
                        borderRadius: '9999px',
                        fontSize: 12.5,
                        fontWeight: 700,
                        bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.05)' : 'rgba(15, 23, 42, 0.04)'),
                        border: '1px solid',
                        borderColor: 'divider',
                        color: 'text.primary',
                        transition: 'all 0.2s ease',
                        '&:hover': {
                          borderColor: '#06b6d4',
                          color: '#06b6d4',
                          bgcolor: 'rgba(6, 182, 212, 0.1)',
                        },
                      }}
                    >
                      # {topic.name}
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          )}

          {/* ── 2. ⚡ MA TRẬN 2 LUỒNG ÂM NHẠC: GỢI Ý & TOP RADAR ── */}
          {(activeCategory === 'all' || activeCategory === 'songs' || activeCategory === 'top100') && (
          <Grid container spacing={3}>
            {/* Luồng 1 (6/12): Gợi Ý Cá Nhân Hóa (Personalized Pulse Stream) */}
            {(activeCategory === 'all' || activeCategory === 'songs') && (
            <Grid size={{ xs: 12, md: activeCategory === 'songs' ? 12 : 6 }}>
              <Box
                sx={{
                  p: { xs: 2.5, sm: 3 },
                  borderRadius: '24px',
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(16, 22, 40, 0.6)' : '#ffffff',
                  border: '1px solid',
                  borderColor: 'divider',
                  backdropFilter: 'blur(16px)',
                  height: '100%',
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    <SparklesIcon sx={{ color: '#00e5ff', fontSize: 22 }} />
                    <Typography sx={{ fontWeight: 900, fontSize: 18, letterSpacing: '-0.02em' }}>
                      {t('discover.forYouTitle', 'Gợi Ý Dành Riêng Cho Bạn')}
                    </Typography>
                  </Stack>
                  <Button
                    size="small"
                    onClick={refreshSuggestedSongsOnly}
                    disabled={refreshingSuggestions}
                    startIcon={<RefreshIcon sx={{ fontSize: 16 }} />}
                    sx={{ color: '#00e5ff', fontWeight: 800, textTransform: 'none' }}
                  >
                    {t('discover.refreshSongs', 'Đổi bài')}
                  </Button>
                </Stack>

                <Stack spacing={1.25}>
                  {suggestedSongs.map((song) => (
                    <Stack
                      key={`stream-suggest-${song._id}`}
                      className="mf-song-row"
                      direction="row"
                      spacing={1.5}
                      alignItems="center"
                      onClick={() => playSong(song, { queue: suggestedSongs })}
                      sx={{
                        p: 1.15,
                        borderRadius: '16px',
                        bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(15, 23, 42, 0.025)',
                        border: '1px solid',
                        borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'divider',
                        cursor: 'pointer',
                        transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                        '&:hover': {
                          bgcolor: 'rgba(0, 229, 255, 0.08)',
                          borderColor: 'rgba(0, 229, 255, 0.4)',
                          transform: 'translateX(4px)',
                        },
                      }}
                    >
                      <Avatar
                        src={song.imageUrl}
                        variant="rounded"
                        sx={{ width: 44, height: 44, borderRadius: '10px' }}
                      />
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 800 }} noWrap>
                          {song.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }} noWrap display="block">
                          {Array.isArray(song.artists) ? song.artists.map(a => a?.name).filter(Boolean).join(', ') : (song.artistText || t('discover.variousArtists', 'Nhiều nghệ sĩ'))}
                        </Typography>
                      </Box>
                      <ClientSongMoreMenu song={song} showDurationOnRest />
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Grid>
            )}

            {/* Luồng 2 (6/12): Top 6 Radar Hits Thịnh Hành */}
            {(activeCategory === 'all' || activeCategory === 'top100') && (
            <Grid size={{ xs: 12, md: activeCategory === 'top100' ? 12 : 6 }}>
              <Box
                sx={{
                  p: { xs: 2.5, sm: 3 },
                  borderRadius: '24px',
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(16, 22, 40, 0.6)' : '#ffffff',
                  border: '1px solid',
                  borderColor: 'divider',
                  backdropFilter: 'blur(16px)',
                  height: '100%',
                }}
              >
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    <FireIcon sx={{ color: '#f59e0b', fontSize: 22 }} />
                    <Typography sx={{ fontWeight: 900, fontSize: 18, letterSpacing: '-0.02em' }}>
                      {t('discover.weeklyTrending', 'Top Bài Hát Thịnh Hành Tuần Này')}
                    </Typography>
                  </Stack>
                  <Button
                    size="small"
                    onClick={() => navigate('/rankings')}
                    sx={{ color: '#f59e0b', fontWeight: 800, textTransform: 'none' }}
                  >
                    {t('discover.viewRankings', 'Xem BXH')}
                  </Button>
                </Stack>

                <Stack spacing={1.25}>
                  {top100Cards.map((song, index) => (
                    <Stack
                      key={`stream-top-${song._id}`}
                      className="mf-song-row"
                      direction="row"
                      spacing={1.5}
                      alignItems="center"
                      onClick={() => playSong(song, { queue: top100Cards })}
                      sx={{
                        p: 1.15,
                        borderRadius: '16px',
                        bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(15, 23, 42, 0.025)',
                        border: '1px solid',
                        borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'divider',
                        cursor: 'pointer',
                        transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                        '&:hover': {
                          bgcolor: 'rgba(245, 158, 11, 0.08)',
                          borderColor: 'rgba(245, 158, 11, 0.4)',
                          transform: 'translateX(4px)',
                        },
                      }}
                    >
                      <Typography sx={{ fontWeight: 950, fontSize: 14, width: 22, color: index === 0 ? '#f59e0b' : index === 1 ? '#94a3b8' : index === 2 ? '#f97316' : 'text.secondary' }}>
                        0{index + 1}
                      </Typography>
                      <Avatar
                        src={song.imageUrl}
                        variant="rounded"
                        sx={{ width: 44, height: 44, borderRadius: '10px' }}
                      />
                      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 800 }} noWrap>
                          {song.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }} noWrap display="block">
                          {song.playCount || 0} {t('rankings.plays', 'lượt nghe')}
                        </Typography>
                      </Box>
                      <ClientSongMoreMenu song={song} showDurationOnRest />
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Grid>
            )}
          </Grid>
          )}

          {/* ── 3. 🪐 HÀNH TINH NGHỆ SĨ & ARTIST MIXES ── */}
          {(activeCategory === 'all' || activeCategory === 'mixes') && (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Stack direction="row" spacing={1.25} alignItems="center">
                <RadioIcon sx={{ color: '#6366f1', fontSize: 24 }} />
                <Typography sx={{ fontWeight: 900, fontSize: 22, letterSpacing: '-0.02em' }}>
                  {t('discover.featuredArtists', 'Nghệ Sĩ Nổi Bật Dành Cho Bạn')}
                </Typography>
              </Stack>
            </Stack>

            <Grid container spacing={2}>
              {artistMixCards.map((artist) => (
                <Grid size={{ xs: 6, sm: 4, md: 2 }} key={`planet-${artist.id}`}>
                  <Box
                    onClick={() => navigate(getArtistPath(artist))}
                    sx={{
                      p: 2,
                      borderRadius: '20px',
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : 'rgba(15, 23, 42, 0.02)'),
                      border: '1px solid',
                      borderColor: 'divider',
                      textAlign: 'center',
                      cursor: 'pointer',
                      position: 'relative',
                      transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                      '&:hover': {
                        transform: 'translateY(-4px)',
                        borderColor: '#06b6d4',
                        boxShadow: '0 12px 28px rgba(6, 182, 212, 0.2)',
                      },
                      '&:hover .artist-avatar': {
                        transform: 'scale(1.08)',
                      },
                      '&:hover .artist-play-btn': {
                        opacity: 1,
                        transform: 'scale(1)',
                      }
                    }}
                  >
                    <Box sx={{ position: 'relative', width: 80, height: 80, mx: 'auto', mb: 1.5 }}>
                      <Avatar
                        src={artist.avatar}
                        className="artist-avatar"
                        sx={{
                          width: 80,
                          height: 80,
                          borderRadius: '50%',
                          border: '2px solid rgba(99, 102, 241, 0.5)',
                          boxShadow: '0 8px 20px rgba(0,0,0,0.4)',
                          transition: 'transform 0.3s ease',
                        }}
                      />
                      <IconButton
                        className="artist-play-btn"
                        onClick={(e) => handlePlayArtistMix(e, artist.id)}
                        sx={{
                          position: 'absolute',
                          right: -4,
                          bottom: -4,
                          width: 32,
                          height: 32,
                          bgcolor: '#6366f1',
                          color: '#fff',
                          opacity: 0,
                          transform: 'scale(0.8)',
                          transition: 'all 0.2s ease',
                          boxShadow: '0 4px 10px rgba(99, 102, 241, 0.5)',
                          '&:hover': { bgcolor: '#4f46e5' },
                        }}
                      >
                        <PlayIcon sx={{ fontSize: 18, ml: 0.2 }} />
                      </IconButton>
                    </Box>
                    <Typography variant="body2" sx={{ fontWeight: 850, mb: 0.25 }} noWrap>
                      {artist.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }} noWrap display="block">
                      {t('discover.artistMixSub', 'Tuyển Tập Dành Cho Bạn')}
                    </Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </Box>
          )}

          {/* ── Banner Quảng Cáo Gói PLUS (Phong cách Zing MP3 VIP Banner) ── */}
          <ClientAdBannerCard />

          {/* ── 3.5. 🕒 DẤU CHÂN ÂM NHẠC GẦN ĐÂY (NẾU CÓ DỮ LIỆU) ── */}
          {(activeCategory === 'all' || activeCategory === 'recent') && recentQueue.length > 0 && (
            <Box>
              <Stack direction="row" spacing={1.25} alignItems="center" sx={{ mb: 2 }}>
                <MusicIcon sx={{ color: '#ec4899', fontSize: 24 }} />
                <Typography sx={{ fontWeight: 900, fontSize: 22, letterSpacing: '-0.02em' }}>
                  {t('discover.recentlyPlayed', 'Gần Đây Bạn Đã Nghe')}
                </Typography>
              </Stack>
              <Grid container spacing={2}>
                {recentQueue.map((song) => {
                  const artistLabel = Array.isArray(song.artists)
                    ? song.artists.map((a) => a?.name).filter(Boolean).join(', ')
                    : (song.artistText || 'Nhiều nghệ sĩ');

                  return (
                    <Grid size={{ xs: 6, sm: 4, md: 2 }} key={`recent-feed-${song._id}`} sx={{ display: 'flex' }}>
                      <Box
                        onClick={() => playSong(song, { queue: recentQueue })}
                        sx={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          p: 1.25,
                          borderRadius: '16px',
                          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(16, 22, 40, 0.55)' : '#ffffff',
                          border: '1px solid rgba(255, 255, 255, 0.08)',
                          cursor: 'pointer',
                          transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                          '&:hover': {
                            borderColor: '#ec4899',
                            transform: 'translateY(-4px)',
                            boxShadow: '0 12px 28px -5px rgba(236, 72, 153, 0.35)',
                            '& .recent-song-img': {
                              transform: 'scale(1.06)',
                            },
                            '& .recent-song-play-overlay': {
                              opacity: 1,
                              transform: 'scale(1)',
                            },
                          },
                        }}
                      >
                        {/* Container ảnh tỷ lệ vuông 1:1 cố định tuyệt đối */}
                        <Box
                          sx={{
                            width: '100%',
                            aspectRatio: '1 / 1',
                            borderRadius: '12px',
                            overflow: 'hidden',
                            position: 'relative',
                            mb: 1.25,
                            bgcolor: 'rgba(255, 255, 255, 0.05)',
                            flexShrink: 0,
                          }}
                        >
                          <Box
                            component="img"
                            src={getOptimizedImageUrl(song.imageUrl, 'song_card')}
                            alt={song.title}
                            loading="lazy"
                            className="recent-song-img"
                            sx={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              display: 'block',
                              transition: 'transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                            }}
                          />

                          {/* Overlay nút Play khi hover */}
                          <Box
                            className="recent-song-play-overlay"
                            sx={{
                              position: 'absolute',
                              inset: 0,
                              bgcolor: 'rgba(0, 0, 0, 0.35)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              opacity: 0,
                              transform: 'scale(0.85)',
                              transition: 'all 0.2s ease',
                            }}
                          >
                            <Box
                              sx={{
                                width: 36,
                                height: 36,
                                borderRadius: '50%',
                                bgcolor: '#ec4899',
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                boxShadow: '0 4px 12px rgba(236, 72, 153, 0.5)',
                              }}
                            >
                              <PlayIcon sx={{ fontSize: 22, ml: 0.2 }} />
                            </Box>
                          </Box>
                        </Box>

                        {/* Thông tin bài hát: Căn đều chiều cao và cắt ngắn nếu quá dài */}
                        <Box sx={{ display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, justifyContent: 'space-between' }}>
                          <Typography
                            variant="body2"
                            sx={{
                              fontWeight: 800,
                              fontSize: '0.875rem',
                              lineHeight: 1.3,
                              mb: 0.5,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={song.title}
                          >
                            {song.title}
                          </Typography>
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              fontWeight: 600,
                              fontSize: '0.75rem',
                              lineHeight: 1.2,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={artistLabel}
                          >
                            {artistLabel}
                          </Typography>
                        </Box>
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>
            </Box>
          )}

          {/* ── 4. EDITORIAL PLAYLIST COVER GRID (APPLE MUSIC / SPOTIFY STYLE) ── */}
          {(activeCategory === 'all' || activeCategory === 'playlists') && featuredPlaylist && (
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <LibraryMusicIcon sx={{ color: '#06b6d4', fontSize: 24 }} />
                  <Typography sx={{ fontWeight: 900, fontSize: 22, letterSpacing: '-0.02em' }}>
                    {t('discover.featuredPlaylists', 'Danh Sách Phát Đặc Tuyển')}
                  </Typography>
                </Stack>
              </Stack>

              <Grid container spacing={2.5}>
                {[featuredPlaylist, ...subPlaylists.slice(0, 3)].map((pl) => (
                  <Grid size={{ xs: 6, sm: 6, md: 3 }} key={`editorial-pl-${pl._id}`}>
                    <Box
                      onClick={() => navigate(`/collections/${pl._id}`)}
                      sx={{
                        cursor: 'pointer',
                        minWidth: 0,
                        '&:hover .pl-cover-img': { transform: 'scale(1.05)' },
                        '&:hover .pl-play-fab': { opacity: 1, transform: 'translateY(0)' },
                      }}
                    >
                      <Box
                        sx={{
                          position: 'relative',
                          width: '100%',
                          aspectRatio: '1 / 1',
                          borderRadius: '18px',
                          overflow: 'hidden',
                          mb: 1.25,
                          bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#1b233d' : '#f1f5f9'),
                          border: '1px solid',
                          borderColor: 'divider',
                        }}
                      >
                        {pl.coverImage ? (
                          <Box
                            component="img"
                            src={pl.coverImage}
                            alt={pl.name}
                            className="pl-cover-img"
                            sx={{
                              width: '100%',
                              height: '100%',
                              objectFit: 'cover',
                              transition: 'transform 0.35s ease',
                            }}
                          />
                        ) : (
                          <Box
                            sx={{
                              width: '100%',
                              height: '100%',
                              display: 'grid',
                              placeItems: 'center',
                              background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.2), rgba(108, 99, 255, 0.25))',
                            }}
                          >
                            <LibraryMusicIcon sx={{ fontSize: 48, color: '#06b6d4' }} />
                          </Box>
                        )}

                        <IconButton
                          aria-label={pl.name}
                          disabled={playingPlaylistId === pl._id}
                          onClick={(e) => handlePlayPlaylist(e, pl)}
                          className="pl-play-fab"
                          sx={{
                            position: 'absolute',
                            right: 12,
                            bottom: 12,
                            width: 44,
                            height: 44,
                            color: '#fff',
                            background: 'linear-gradient(135deg, #06b6d4 0%, #6c63ff 100%)',
                            boxShadow: '0 8px 20px rgba(6, 182, 212, 0.45)',
                            opacity: { xs: 1, md: 0 },
                            transform: { xs: 'translateY(0)', md: 'translateY(6px)' },
                            transition: 'all 0.25s ease',
                            '&:hover': {
                              background: 'linear-gradient(135deg, #0891b2 0%, #5b52f0 100%)',
                            },
                          }}
                        >
                          <PlayIcon sx={{ fontSize: 24 }} />
                        </IconButton>
                      </Box>

                      <Typography variant="subtitle2" sx={{ fontWeight: 800 }} noWrap title={pl.name}>
                        {pl.name}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }} noWrap display="block">
                        {pl.songCount || 0} {t('discover.tracksCount', 'bài hát')}
                      </Typography>
                    </Box>
                  </Grid>
                ))}
              </Grid>
            </Box>
          )}
        </Stack>
      )}
    </ClientLayout>
  );
}

export default ClientDiscover;
