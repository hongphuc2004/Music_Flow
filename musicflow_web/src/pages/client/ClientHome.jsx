import { FeaturedTrack, ListeningGrid, MoodPicker } from './HomeHighlights';
import { readRecentPlayedSongs } from '../../utils/recentPlayback';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Menu, MenuItem, Skeleton,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Grid,
  Stack,
  Typography,
} from '@mui/material';
import {
  TuneRounded,
  ChevronRightRounded as ArrowIcon,
  Check as CheckIcon,
  PersonAdd as FollowIcon,
  BoltRounded as BoltIcon,
  WavesRounded as WavesIcon,
  NightlightRounded as MoonIcon,
  LocalFireDepartmentRounded as FireIcon,
  WaterDropRounded as WaterIcon,
  FavoriteRounded,
  AppsRounded, LyricsRounded, MusicNoteRounded, AutoAwesomeRounded,
  EqualizerRounded, CategoryRounded, PeopleRounded, QueueMusicRounded, ExpandMoreRounded,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientArtistApi, clientPlaylistsApi, clientSongsApi, clientFavoritesApi } from '../../services/client.service';
import { getArtistPath } from '../../utils/shareUtil';
import ClientQueueDrawer from '../../features/player/ClientQueueDrawer';
import { useClientPlayer } from '../../features/player/ClientPlayerProvider';
import useAppToast from '../../components/common/js/useAppToast';
import useClientSession from '../../hooks/useClientSession';
import { scheduleIdleTask } from '../../utils/scheduleIdleTask';
import ClientSongItem from '../../components/Layout/client/ClientSongItem';
import ClientPlaylistCard from '../../components/Layout/client/ClientPlaylistCard';
import { getOptimizedImageUrl } from '../../utils/imageUtil';
import ShareSongModal from '../../components/common/ui/client/ShareSongModal';
import ClientAdBannerCard from '../../components/common/ui/client/ClientAdBannerCard';
import { useLanguage } from '../../context/LanguageContext';



function formatFollowerCount(count) {
  if (count === undefined || count === null) return '0 quan tâm';
  if (count >= 1000000) {
    return `${(count / 1000000).toFixed(1).replace(/\.0$/, '')}M quan tâm`;
  }
  if (count >= 1000) {
    return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}K quan tâm`;
  }
  return `${count} quan tâm`;
}


const homeFilters = [
  ['all', AppsRounded], ['tracks', MusicNoteRounded], ['mood', AutoAwesomeRounded],
  ['podium', EqualizerRounded], ['genres', CategoryRounded], ['artists', PeopleRounded],
  ['playlists', QueueMusicRounded], ['lyrics', LyricsRounded],
];

function HomeFilter({ value, onChange, hasSong }) {
  const { t } = useLanguage();
  const [anchor, setAnchor] = useState(null);
  return (
    <>
      <Button onClick={event => setAnchor(event.currentTarget)} aria-haspopup="menu" aria-expanded={Boolean(anchor)}
        startIcon={<TuneRounded />} endIcon={<ExpandMoreRounded sx={{ transform: anchor ? 'rotate(180deg)' : 'none' }} />}
        sx={{ bgcolor: 'background.paper', border: '1px solid', borderColor: anchor ? 'primary.main' : 'divider',
          color: 'text.primary', px: 1.75, gap: 0.4, fontSize: 13, flexShrink: 0 }}>
        {t('home.tabs.' + value)}
      </Button>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ list: { 'aria-label': t('listener.filter'), sx: { p: 0.75 } },
          paper: { sx: { mt: 1, width: 218, borderRadius: 4, border: '1px solid', borderColor: 'divider',
            boxShadow: '0 14px 42px #06081e30' } } }}>
        {homeFilters.map(([tab, Icon]) => (
          <MenuItem key={tab} selected={value === tab} disabled={tab === 'lyrics' && !hasSong}
            onClick={() => { setAnchor(null); onChange(tab); }}
            sx={{ gap: 1.5, borderRadius: 2.5, minHeight: 40, fontSize: 14, px: 1.5, my: 0.25,
              color: value === tab ? 'primary.main' : 'text.primary', fontWeight: value === tab ? 600 : 500,
              '&.Mui-selected': { bgcolor: 'action.selected' } }}>
            <Box component={Icon} sx={{ fontSize: 19, color: value === tab ? 'inherit' : 'text.secondary' }} />
            {t('home.tabs.' + tab)}
            {value === tab && <CheckIcon sx={{ ml: 'auto', fontSize: 18 }} />}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}

function ClientHome() {
  const { isLoggedIn, userId, userName } = useClientSession();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const {
    playSong, currentSong, isPlaying, togglePlay, setLyricsOpen,
  } = useClientPlayer();
  const [songs, setSongs] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [rankingSongs, setRankingSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [queueOpen, setQueueOpen] = useState(false);
  const { showToast } = useAppToast();
  const [followedArtists, setFollowedArtists] = useState({});
  const [artistFollowersState, setArtistFollowersState] = useState({});
  const [isArtistsExpanded, setIsArtistsExpanded] = useState(false);
  const [isPlaylistsExpanded, setIsPlaylistsExpanded] = useState(false);
  const [displayedSongCount, setDisplayedSongCount] = useState(8);
  const [loadingMoreSongs, setLoadingMoreSongs] = useState(false);
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        setError('');

        const [songsRes, playlistsRes, rankingsRes] = await Promise.all([
          clientSongsApi.getRecommended({ limit: 24 }),
          clientPlaylistsApi.getSystem({ limit: 16 }),
          clientSongsApi.getRankings('week').catch(() => ({ data: { rankings: [] } })),
        ]);

        setSongs(Array.isArray(songsRes.data) ? songsRes.data : []);
        setPlaylists(playlistsRes.data?.playlists || []);
        setRankingSongs(Array.isArray(rankingsRes.data?.rankings) ? rankingsRes.data.rankings : []);
      } catch (err) {
        setError(err.response?.data?.message || 'Không thể tải dữ liệu trang chủ.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  const topSongs = useMemo(() => {
    if (rankingSongs.length >= 3) {
      return rankingSongs.slice(0, 10);
    }
    return [...songs].sort((a, b) => (b.playCount || 0) - (a.playCount || 0)).slice(0, 10);
  }, [rankingSongs, songs]);
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const spotlightSong = songs[featuredIndex] || songs[0];
  const recentSongs = useMemo(() => readRecentPlayedSongs(userId, currentSong).slice(0, 6), [userId, currentSong]);
  const quickListenSongs = recentSongs.length ? recentSongs : songs.slice(0, 6);
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
  const recommendedSongs = useMemo(() => songs.slice(0, displayedSongCount), [songs, displayedSongCount]);
  const activeHeroSong = currentSong || spotlightSong;
  const [favorite, setFavorite] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let ignore = false;
    const checkFavorite = async () => {
      if (!activeHeroSong?._id || !isLoggedIn) {
        setFavorite(false);
        return;
      }
      try {
        const response = await clientFavoritesApi.check(activeHeroSong._id);
        if (!ignore) {
          setFavorite(Boolean(response.data?.isFavorite));
        }
      } catch {
        if (!ignore) setFavorite(false);
      }
    };
    checkFavorite();

    const handleFavEvent = (e) => {
      const { songId, isFavorite } = e.detail || {};
      if (activeHeroSong?._id && songId === activeHeroSong._id) {
        setFavorite(Boolean(isFavorite));
      }
    };

    window.addEventListener('musicflow-favorite-changed', handleFavEvent);

    return () => {
      ignore = true;
      window.removeEventListener('musicflow-favorite-changed', handleFavEvent);
    };
  }, [activeHeroSong?._id, isLoggedIn]);

  const handleToggleFavoriteHero = async () => {
    if (!activeHeroSong?._id) return;
    if (!isLoggedIn) {
      showToast({ severity: 'info', title: 'Cần đăng nhập', message: 'Vui lòng đăng nhập để lưu bài hát yêu thích.' });
      navigate('/?auth=login');
      return;
    }
    try {
      const response = await clientFavoritesApi.toggle(activeHeroSong._id);
      const next = typeof response.data?.isFavorite === 'boolean'
        ? response.data.isFavorite
        : !favorite;
      setFavorite(next);
      showToast({
        severity: 'success',
        title: 'Thành công',
        message: next ? 'Đã thêm bài hát vào danh sách yêu thích.' : 'Đã bỏ bài hát khỏi danh sách yêu thích.',
      });

      window.dispatchEvent(
        new CustomEvent('musicflow-favorite-changed', {
          detail: { songId: activeHeroSong._id, isFavorite: next, song: activeHeroSong },
        })
      );
    } catch (error) {
      showToast({ severity: 'error', title: 'Lỗi', message: error.response?.data?.message || 'Không thể cập nhật yêu thích.' });
    }
  };

  const handleDownloadHero = async () => {
    if (!activeHeroSong?._id) return;
    if (!isLoggedIn) {
      showToast({ severity: 'info', title: 'Cần đăng nhập', message: 'Vui lòng đăng nhập để tải bài hát.' });
      navigate('/?auth=login');
      return;
    }
    try {
      showToast({ severity: 'info', title: 'Đang chuẩn bị', message: 'Đang lấy liên kết tải nhạc...' });
      const res = await clientSongsApi.requestDownload(activeHeroSong._id);
      const downloadUrl = res.data?.audioUrl || activeHeroSong.audioUrl;
      const songTitle = res.data?.title || activeHeroSong.title || 'MusicFlow_Song';

      if (!downloadUrl) {
        throw new Error('Không tìm thấy liên kết tệp âm thanh.');
      }

      // Perform real file download in browser
      try {
        const fileResponse = await fetch(downloadUrl);
        if (!fileResponse.ok) throw new Error('Không thể tải tệp từ máy chủ lưu trữ.');
        const blob = await fileResponse.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = `${songTitle.replace(/[/\\?%*:|"<>]/g, '_')}.mp3`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
      } catch {
        // Fallback for CORS restricted origins: trigger browser direct download/tab
        const link = document.createElement('a');
        link.href = downloadUrl;
        link.download = `${songTitle.replace(/[/\\?%*:|"<>]/g, '_')}.mp3`;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      showToast({ severity: 'success', title: 'Tải thành công', message: `Đã tải xuống bài hát "${songTitle}".` });
    } catch (error) {
      showToast({ severity: 'error', title: 'Không thể tải', message: error.response?.data?.message || error.message || 'Vui lòng thử lại sau.' });
    }
  };

  const handleAiDjClick = () => {
    if (!isLoggedIn) {
      showToast({ severity: 'info', title: 'AI DJ', message: 'Vui lòng đăng nhập để trải nghiệm AI DJ tạo danh sách theo tâm trạng.' });
      navigate('/?auth=login');
      return;
    }
    navigate('/ai-mood');
  };

  const handleLoadMoreSongs = async () => {
    if (displayedSongCount < songs.length) {
      setDisplayedSongCount((prev) => Math.min(prev + 8, songs.length));
      return;
    }
    try {
      setLoadingMoreSongs(true);
      const res = await clientSongsApi.getRecommended({ limit: displayedSongCount + 12 });
      if (Array.isArray(res.data) && res.data.length > 0) {
        setSongs(res.data);
        setDisplayedSongCount((prev) => prev + 8);
      }
    } catch (err) {
      console.warn('Failed to load more songs:', err);
    } finally {
      setLoadingMoreSongs(false);
    }
  };

  const topArtists = useMemo(() => {
    const map = new Map();

    songs.forEach((song) => {
      if (!Array.isArray(song.artists)) return;
      song.artists.forEach((artist) => {
        if (!artist?._id) return;
        if (!map.has(artist._id)) {
          map.set(artist._id, {
            _id: artist._id,
            name: artist.name || 'Unknown artist',
            avatar: artist.avatar || '',
            followers: artist.followersCount || artist.followers || 0,
            plays: 0,
          });
        }

        map.get(artist._id).plays += song.playCount || 0;
      });
    });

    return [...map.values()].sort((a, b) => b.plays - a.plays).slice(0, 20);
  }, [songs]);

  // Set followers count directly from pre-populated song artist data
  useEffect(() => {
    if (!topArtists.length) return;
    const followerMap = {};
    topArtists.forEach(artist => {
      followerMap[artist._id] = artist.followers || 0;
    });
    setArtistFollowersState(prev => ({ ...prev, ...followerMap }));
  }, [topArtists]);

  // Batch query follow statuses in one single network request
  useEffect(() => {
    let cancelled = false;

    const fetchFollowStatuses = async () => {
      if (!topArtists.length) return;
      const isLoggedIn = !!localStorage.getItem('userId');
      if (!isLoggedIn) {
        const followMap = {};
        topArtists.forEach(artist => {
          followMap[artist._id] = false;
        });
        setFollowedArtists(followMap);
        return;
      }

      try {
        const artistIds = topArtists.map(artist => artist._id);
        const response = await clientArtistApi.getBatchFollowStatus(artistIds);
        if (response.data.success && response.data.followStatusMap && !cancelled) {
          setFollowedArtists(response.data.followStatusMap);
        }
      } catch (err) {
        console.error("Error fetching batch follow status:", err);
      }
    };

    const cancelIdleTask = scheduleIdleTask(fetchFollowStatuses);
    return () => {
      cancelled = true;
      cancelIdleTask();
    };
  }, [topArtists, isLoggedIn]);

  const handleToggleFollow = async (artist) => {
    const isLoggedIn = !!localStorage.getItem('userId');
    if (!isLoggedIn) {
      showToast({
        message: 'Vui lòng đăng nhập để quan tâm nghệ sĩ.',
        severity: 'warning'
      });
      navigate('/?auth=login');
      return;
    }

    try {
      const response = await clientArtistApi.toggleFollow(artist._id);
      if (response.data.success) {
        const { isFollowing, followers, message } = response.data;

        setFollowedArtists(prev => ({
          ...prev,
          [artist._id]: isFollowing
        }));

        setArtistFollowersState(prev => ({
          ...prev,
          [artist._id]: followers
        }));

        showToast({
          title: 'Thành công',
          message: message || (isFollowing ? `Đã theo dõi ${artist.name}` : `Đã bỏ theo dõi ${artist.name}`),
          severity: 'success'
        });
      }
    } catch (err) {
      console.error("Error toggling follow", err);
      showToast({
        message: err.response?.data?.message || 'Không thể thực hiện hành động này.',
        severity: 'error'
      });
    }
  };

  const [activeTabFilter, setActiveTabFilter] = useState('all');

  const moods = [
    { id: 'cosmic', icon: <MoonIcon />, color: '#c6b4ff' },
    { id: 'hyper', icon: <BoltIcon />, color: '#ffca78' },
    { id: 'abyss', icon: <WavesIcon />, color: '#71e3e3' },
    { id: 'party', icon: <FireIcon />, color: '#ff999d' },
    { id: 'rain', icon: <WaterIcon />, color: '#91baff' },
    { id: 'romance', icon: <FavoriteRounded />, color: '#ff9cbf' },
  ];

  const genreCapsules = useMemo(() => [
    { id: 'vpop', name: t('home.genres.vpopName', 'V-Pop Điểm Hẹn'), color: '#ec4899', icon: '🇻🇳', desc: t('home.genres.vpopDesc', 'Ca khúc Việt mới nhất') },
    { id: 'usuk', name: t('home.genres.usukName', 'US-UK Billboard'), color: '#6366f1', icon: '🇺🇸', desc: t('home.genres.usukDesc', 'Thịnh hành quốc tế') },
    { id: 'kpop', name: t('home.genres.kpopName', 'K-Pop Hallyu'), color: '#06b6d4', icon: '🇰🇷', desc: t('home.genres.kpopDesc', 'Giai điệu xu hướng') },
    { id: 'indie', name: t('home.genres.indieName', 'Indie & Acoustic'), color: '#10b981', icon: '🎸', desc: t('home.genres.indieDesc', 'Mộc mạc & Thư thái') },
    { id: 'rap', name: t('home.genres.rapName', 'Rap & Hip-Hop'), color: '#f59e0b', icon: '🎤', desc: t('home.genres.rapDesc', 'Nhịp điệu bùng nổ') },
    { id: 'edm', name: t('home.genres.edmName', 'EDM Sôi Động'), color: '#a855f7', icon: '⚡', desc: t('home.genres.edmDesc', 'Bùng cháy giai điệu') },
  ], [t]);

  const handleMoodSelect = (mood) => {
    if (!isLoggedIn) return handleAiDjClick();
    navigate('/ai-mood', { state: { moodPrompt: t('listener.prompt_' + mood.id) } });
  };

  return (
    <ClientLayout title={t('nav.home', 'Trang chủ')}>
      {error && <Alert severity="error" sx={{ mb: 2.5, borderRadius: 3 }}>{error}</Alert>}

      <Stack spacing={4} sx={{ width: '100%', pb: 4 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
          <Typography variant="h4" component="h1" sx={{ fontSize: { xs: 21, sm: 27 }, minWidth: 0 }} noWrap>
            {t('discover.greeting' + greeting)}{isLoggedIn && userName ? ', ' + userName : ''}
          </Typography>
          <HomeFilter value={activeTabFilter} hasSong={Boolean(currentSong)}
            onChange={tab => tab === 'lyrics' ? setLyricsOpen(true) : setActiveTabFilter(tab)} />
        </Stack>

        {['all', 'tracks', 'mood'].includes(activeTabFilter) && (
          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: {
            xs: 'minmax(0,1fr)', lg: activeTabFilter === 'all' && activeHeroSong ? 'minmax(0, 1.95fr) minmax(302px, 1fr)' : 'minmax(0,1fr)',
          } }}>
            {activeTabFilter !== 'mood' && (activeHeroSong ? (
              <FeaturedTrack song={activeHeroSong} favorite={favorite} onFavorite={handleToggleFavoriteHero}
                onShare={() => setShareOpen(true)} onDownload={handleDownloadHero} onQueue={() => setQueueOpen(true)}
                playing={Boolean(currentSong && isPlaying)}
                onPlay={() => currentSong ? togglePlay() : playSong(activeHeroSong, { queue: songs })}
                index={featuredIndex} count={currentSong ? 1 : Math.min(5, songs.length)} onChange={setFeaturedIndex} />
            ) : loading ? <Skeleton variant="rounded" height={310} sx={{ borderRadius: 5 }} /> : null)}
            {['all', 'mood'].includes(activeTabFilter) && (
              <MoodPicker moods={moods} onSelect={handleMoodSelect} onOpen={handleAiDjClick} />
            )}
          </Box>
        )}

        {['all', 'tracks'].includes(activeTabFilter) && quickListenSongs.length > 0 && (
          <ListeningGrid songs={quickListenSongs} recent={recentSongs.length > 0}
            onMore={() => navigate(recentSongs.length ? '/discover?view=recent' : '/discover')}
            onPlay={song => currentSong?._id === song._id ? togglePlay() : playSong(song, { queue: quickListenSongs })}
            currentSong={currentSong} isPlaying={isPlaying} />
        )}

        {/* ── 8. 📻 TUYỂN TẬP PLAYLIST ĐẶC SẮC (Compact Sizing: 6 items / row) ── */}
        {playlists.length > 0 && (activeTabFilter === 'all' || activeTabFilter === 'playlists') && (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 700, letterSpacing: '-0.03em' }}>
                  {t('home.featuredPlaylistsTitle', 'Tuyển Tập Playlist Đặc Sắc')}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 550 }}>
                  {t('home.featuredPlaylistsSub', 'Bộ sưu tập được chọn lọc theo từng cung bậc cảm xúc')}
                </Typography>
              </Box>
              {playlists.length > 6 && (
                <Button
                  size="small"
                  onClick={() => setIsPlaylistsExpanded((prev) => !prev)}
                  sx={{ color: 'primary.main', fontWeight: 600, textTransform: 'none' }}
                >
                  {isPlaylistsExpanded ? t('home.collapse', 'Thu gọn') : t('home.seeAll', 'Xem tất cả')}
                </Button>
              )}
            </Stack>
            <Grid container spacing={2}>
              {(isPlaylistsExpanded ? playlists.slice(0, 18) : playlists.slice(0, 6)).map((playlist) => (
                <Grid size={{ xs: 6, sm: 4, md: 3, lg: 12 / Math.min(6, Math.max(4, playlists.length)) }} key={playlist._id}>
                  <ClientPlaylistCard
                    playlist={playlist}
                    onClick={() => navigate(`/collections/${playlist._id}`)}
                  />
                </Grid>
              ))}
            </Grid>
          </Box>
        )}

        {activeTabFilter === 'all' && <ClientAdBannerCard />}

        {(activeTabFilter === 'all' || activeTabFilter === 'podium') && topSongs.length > 0 && (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Typography variant="h5">{t('listener.chart')}</Typography>
              <Button size="small" onClick={() => navigate('/rankings')} endIcon={<ArrowIcon />}>
                {t('home.seeAll')}
              </Button>
            </Stack>
            <Grid container spacing={2}>
              {topSongs.map((song, index) => (
                <Grid size={{ xs: 12, sm: 6 }} key={`rank-${song._id}`}>
                  <ClientSongItem
                    song={song}
                    index={index + 1}
                    isCurrent={currentSong?._id === song._id}
                    isPlaying={isPlaying}
                    onPlay={() => {
                      if (currentSong?._id === song._id) {
                        togglePlay();
                      } else {
                        playSong(song, { queue: topSongs });
                      }
                    }}
                  />
                </Grid>
              ))}
            </Grid>
          </Box>
        )}

        {/* ── 6. 📻 SÓNG THỂ LOẠI ÂM NHẠC: "SONIC GENRE CAPSULES" ── */}
        {(activeTabFilter === 'all' || activeTabFilter === 'genres') && (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 700, letterSpacing: '-0.03em' }}>
                  {t('home.exploreGenresTitle', 'Khám Phá Thể Loại Âm Nhạc')}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 550 }}>
                  {t('home.exploreGenresSub', 'Khám phá các giai điệu yêu thích theo từng phong cách và thể loại')}
                </Typography>
              </Box>
              <Button
                size="small"
                onClick={() => navigate('/genres')}
                endIcon={<ArrowIcon />}
                sx={{ color: 'primary.main', fontWeight: 600, textTransform: 'none' }}
              >
                {t('home.allGenres', 'Tất Cả Thể Loại')}
              </Button>
            </Stack>

            <Grid container spacing={2}>
              {genreCapsules.map((genre) => (
                <Grid size={{ xs: 6, sm: 4, md: 2 }} key={genre.id}>
                  <Box
                    onClick={() => navigate(`/genres?topic=${genre.id}`)}
                    className="glass-card-interactive"
                    sx={{
                      p: 2,
                      borderRadius: '12px',
                      cursor: 'pointer',
                      bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(14, 18, 34, 0.65)' : 'rgba(255, 255, 255, 0.95)',
                      border: '1px solid',
                      borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.07)',
                      boxShadow: (theme) => theme.palette.mode === 'dark' ? 'none' : '0 4px 16px rgba(0, 0, 0, 0.05)',
                      textAlign: 'center',
                      '&:hover': {
                        borderColor: genre.color,
                        boxShadow: `0 10px 25px -4px ${genre.color}55`,
                      },
                    }}
                  >
                    <Typography sx={{ fontSize: 28, mb: 1 }}>{genre.icon}</Typography>
                    <Typography variant="subtitle2" fontWeight={850} noWrap sx={{ fontSize: 13.5 }}>
                      {genre.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ fontSize: 11, fontWeight: 550, display: 'block', mt: 0.25 }}>
                      {genre.desc}
                    </Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </Box>
        )}

        {/* ── 7. 🪐 HÀNH TINH NGHỆ SĨ: "ARTIST CONSTELLATION SPHERES" ── */}
        {(activeTabFilter === 'all' || activeTabFilter === 'artists') && (
          <Box>
            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2.5 }}>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 700, letterSpacing: '-0.03em' }}>
                  {t('home.featuredArtistsTitle', 'Nghệ Sĩ Nổi Bật')}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 550 }}>
                  {t('home.featuredArtistsSub', 'Những gương mặt định hình xu hướng âm nhạc')}
                </Typography>
              </Box>
              {topArtists.length > 6 && (
                <Button
                  size="small"
                  onClick={() => setIsArtistsExpanded((prev) => !prev)}
                  sx={{ color: 'primary.main', fontWeight: 600, textTransform: 'none' }}
                >
                  {isArtistsExpanded ? t('home.collapse', 'Thu gọn') : t('home.seeAll', 'Xem tất cả')}
                </Button>
              )}
            </Stack>

            <Grid container spacing={3}>
              {(isArtistsExpanded ? topArtists.slice(0, 18) : topArtists.slice(0, 6)).map((artist) => {
                const isFollowed = followedArtists[artist._id] || false;
                return (
                  <Grid size={{ xs: 6, sm: 4, md: 2 }} key={artist._id} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <Box sx={{ position: 'relative', width: { xs: 96, md: 115 }, height: { xs: 96, md: 115 }, mb: 1.75 }}>
                      <Avatar
                        src={getOptimizedImageUrl(artist.avatar, 'avatar')}
                        sx={{
                          width: '100%',
                          height: '100%',
                          cursor: 'pointer',
                          border: '1px solid', borderColor: 'divider',
                          transition: 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                          '&:hover': { transform: 'scale(1.08)' },
                        }}
                        onClick={() => navigate(getArtistPath(artist))}
                      >
                        {artist.name.charAt(0)}
                      </Avatar>
                    </Box>
                    <Typography
                      variant="subtitle2"
                      fontWeight={700}
                      noWrap
                      sx={{
                        maxWidth: '100%',
                        textAlign: 'center',
                        cursor: 'pointer',
                        fontSize: 14,
                        '&:hover': { color: '#00e5ff' },
                      }}
                      onClick={() => navigate(getArtistPath(artist))}
                    >
                      {artist.name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.25, fontWeight: 600, fontSize: 11.5 }}>
                      {formatFollowerCount(artistFollowersState[artist._id] || 0)}
                    </Typography>
                    <Button
                      variant="outlined"
                      onClick={() => handleToggleFollow(artist)}
                      sx={{
                        mt: 1.5,
                        borderRadius: '9999px',
                        px: 2.25,
                        py: 0.35,
                        fontSize: '11px',
                        fontWeight: 850,
                        textTransform: 'uppercase',
                        borderColor: isFollowed ? '#6c63ff' : 'rgba(255, 255, 255, 0.15)',
                        color: isFollowed ? '#8c85ff' : 'text.primary',
                        bgcolor: isFollowed ? 'rgba(108, 99, 255, 0.12)' : 'transparent',
                        '&:hover': {
                          borderColor: '#6c63ff',
                          bgcolor: 'rgba(108, 99, 255, 0.2)',
                        },
                      }}
                    >
                      {isFollowed ? t('home.following', 'Đang Theo') : t('home.follow', 'Theo Dõi')}
                    </Button>
                  </Grid>
                );
              })}
            </Grid>
          </Box>
        )}

        {/* Recommended tracks */}
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700, letterSpacing: '-0.03em', mb: 2.5 }}>
            {t('discover.forYouTitle', 'Gợi Ý Dành Riêng Cho Bạn')}
          </Typography>
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={32} sx={{ color: '#6c63ff' }} />
            </Box>
          ) : (
            <Grid container spacing={2}>
              {recommendedSongs.map((song) => (
                <Grid size={{ xs: 12, sm: 6, md: 4 }} key={song._id}>
                  <ClientSongItem
                    song={song}
                    isCurrent={currentSong?._id === song._id}
                    isPlaying={isPlaying}
                    onPlay={() => {
                      if (currentSong?._id === song._id) {
                        togglePlay();
                      } else {
                        playSong(song, { queue: recommendedSongs });
                      }
                    }}
                  />
                </Grid>
              ))}
            </Grid>
          )}
          {songs.length > displayedSongCount && (
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3.5 }}>
              <Button
                variant="outlined"
                onClick={handleLoadMoreSongs}
                disabled={loadingMoreSongs}
                startIcon={loadingMoreSongs ? <CircularProgress size={16} sx={{ color: '#6c63ff' }} /> : null}
                sx={{
                  color: '#fff',
                  borderColor: 'rgba(255, 255, 255, 0.2)',
                  fontWeight: 800,
                  borderRadius: '9999px',
                  px: 4,
                  py: 1,
                  textTransform: 'none',
                  '&:hover': {
                    borderColor: '#6c63ff',
                    bgcolor: 'rgba(108, 99, 255, 0.12)',
                  },
                }}
              >
                {loadingMoreSongs ? 'Đang tải...' : 'Tải Thêm Bài Hát'}
              </Button>
            </Box>
          )}
        </Box>
      </Stack>

      <ClientQueueDrawer open={queueOpen} onClose={() => setQueueOpen(false)} fallbackQueue={songs} />
      <ShareSongModal open={shareOpen} onClose={() => setShareOpen(false)} song={activeHeroSong} />
    </ClientLayout>
  );
}

export default ClientHome;
