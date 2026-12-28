import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Grid,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import {
  EmojiEventsRounded as TrophyIcon,
  HeadphonesRounded as HeadphonesIcon,
  MusicNoteRounded as MusicIcon,
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  TrendingUpRounded as TrendingIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import ClientSongItem from '../../components/Layout/client/ClientSongItem';
import MvPlayerDialog from '../../components/common/ui/client/MvPlayerDialog';
import PremiumBadge from '../../components/common/ui/PremiumBadge';
import { clientSongsApi } from '../../services/client.service';
import { useClientPlayer, useClientPlayerActions } from '../../features/player/ClientPlayerProvider';
import { useLanguage } from '../../context/LanguageContext';
import { getArtistPath } from '../../utils/shareUtil';

const PERIOD_VALUES = ['today', 'week', 'month'];

const RANK_MEDALS = {
  1: { label: '#01', color: '#fbbf24', bg: 'linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%)' },
  2: { label: '#02', color: '#cbd5e1', bg: 'linear-gradient(135deg, #64748b 0%, #94a3b8 100%)' },
  3: { label: '#03', color: '#fb923c', bg: 'linear-gradient(135deg, #ea580c 0%, #f97316 100%)' },
};

const formatCount = (value) => Number(value || 0).toLocaleString('vi-VN');

function SectionHeading({ title, description, action }) {
  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      justifyContent="space-between"
      alignItems={{ xs: 'flex-start', sm: 'flex-end' }}
      spacing={1}
      sx={{ mb: 2.25 }}
    >
      <Box>
        <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: '-0.4px' }}>
          {title}
        </Typography>
        {description && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.35, fontWeight: 500 }}>
            {description}
          </Typography>
        )}
      </Box>
      {action}
    </Stack>
  );
}

export default function ClientRankings() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { playSong, pauseSong, togglePlay } = useClientPlayerActions();
  const { currentSong, isPlaying } = useClientPlayer();

  const periods = [
    t('rankings.today', 'Hôm nay'),
    t('rankings.thisWeek', 'Tuần này'),
    t('rankings.thisMonth', 'Tháng này'),
  ];

  const [rankedSongs, setRankedSongs] = useState([]);
  const [trendingArtists, setTrendingArtists] = useState([]);
  const [artistRankings, setArtistRankings] = useState([]);
  const [mvRankings, setMvRankings] = useState([]);
  const [discoveryFallback, setDiscoveryFallback] = useState({ songs: [], artists: [], mvs: [] });
  const [activePeriod, setActivePeriod] = useState(0);
  const [showAllSongs, setShowAllSongs] = useState(false);
  const [activeMv, setActiveMv] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setShowAllSongs(false);

    const load = async () => {
      try {
        setLoading(true);
        setError('');
        const response = await clientSongsApi.getRankings(PERIOD_VALUES[activePeriod], {
          includeDiscoveryFallback: true,
        });
        if (cancelled) return;

        setRankedSongs(response.data?.rankings || []);
        setTrendingArtists(response.data?.trendingArtists || []);
        setArtistRankings(response.data?.artistRankings || []);
        setMvRankings(response.data?.mvRankings || []);
        setDiscoveryFallback(response.data?.discoveryFallback || { songs: [], artists: [], mvs: [] });
      } catch (requestError) {
        if (!cancelled) {
          setError(requestError.response?.data?.message || 'Không thể tải nội dung xu hướng.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    return () => {
      cancelled = true;
    };
  }, [activePeriod, retry]);

  const hasPeriodSongData = rankedSongs.some((song) => song.periodPlayCount > 0);
  const hasPeriodArtistData = artistRankings.length > 0;
  const hasPeriodMvData = mvRankings.length > 0;
  const songsInView = hasPeriodSongData ? rankedSongs : discoveryFallback.songs;
  const artistsInView = hasPeriodArtistData
    ? (trendingArtists.length ? trendingArtists : artistRankings)
    : discoveryFallback.artists;
  const mvsInView = hasPeriodMvData ? mvRankings : discoveryFallback.mvs;
  const featuredSong = songsInView[0];
  const podiumSongs = songsInView.slice(1, 3);
  const restSongs = songsInView.slice(3);
  const visibleRestSongs = showAllSongs ? restSongs : restSongs.slice(0, 7);
  const artistShelf = artistsInView.slice(0, 6);
  const mvsInShelf = mvsInView.slice(0, 8);
  const isUsingDiscoveryFallback = !hasPeriodSongData || !hasPeriodArtistData || !hasPeriodMvData;
  const isCurrentSong = (song) => Boolean(song?._id && currentSong?._id === song._id);

  const songMetric = (song) => {
    if (song.periodPlayCount > 0) {
      return `${formatCount(song.periodPlayCount)} ${t('rankings.playsInPeriod', 'lượt nghe trong kỳ')}`;
    }
    const cumulativePlayCount = song.cumulativePlayCount || song.playCount || 0;
    if (cumulativePlayCount > 0) {
      return `${formatCount(cumulativePlayCount)} ${t('rankings.cumulativePlays', 'lượt nghe tích lũy')}`;
    }
    if (song.likeCount > 0) return `${formatCount(song.likeCount)} ${t('rankings.likes', 'lượt thích')}`;
    return t('rankings.inCatalog', 'Có trong MusicFlow');
  };

  const artistMetric = (artist) => {
    if (hasPeriodArtistData) {
      return `${formatCount(artist.periodPlayCount)} ${t('rankings.plays', 'lượt nghe')}`;
    }
    if (artist.cumulativePlayCount > 0) {
      return `${formatCount(artist.cumulativePlayCount)} ${t('rankings.cumulativePlays', 'lượt nghe tích lũy')}`;
    }
    return `${formatCount(artist.songCount)} ${t('rankings.catalogTracks', 'ca khúc trong MusicFlow')}`;
  };

  const mvMetric = (mv) => {
    if (hasPeriodMvData) {
      return `${formatCount(mv.periodPlayCount)} ${t('rankings.mvPlays', 'lượt phát MusicFlow')}`;
    }
    if (mv.rankingSource === 'youtube') {
      const youtubeLabel = `${formatCount(mv.youtubeStats?.viewCount)} ${t('rankings.youtubeViews', 'lượt xem YouTube')}`;
      return mv.playCount > 0
        ? `${youtubeLabel} • ${formatCount(mv.playCount)} ${t('rankings.plays', 'lượt phát')}`
        : youtubeLabel;
    }
    if (mv.playCount > 0) return `${formatCount(mv.playCount)} ${t('rankings.cumulativeMvPlays', 'lượt phát tích lũy')}`;
    return t('rankings.newOnMusicFlow', 'Mới trên MusicFlow');
  };

  const handlePlaySong = (song) => {
    if (!song) return;
    if (isCurrentSong(song)) return togglePlay();
    playSong(song, { queue: songsInView });
  };

  const handleOpenMv = (mv) => {
    pauseSong();
    setActiveMv(mv);
  };

  const handleMvPlayCountUpdated = (mvId, playCount) => {
    setMvRankings((current) => current.map((mv) => (
      mv._id === mvId
        ? { ...mv, playCount, periodPlayCount: (mv.periodPlayCount || 0) + 1 }
        : mv
    )));
    setDiscoveryFallback((current) => ({
      ...current,
      mvs: current.mvs.map((mv) => (
        mv._id === mvId ? { ...mv, playCount } : mv
      )),
    }));
    setActiveMv((current) => (
      current?._id === mvId
        ? { ...current, playCount, periodPlayCount: (current.periodPlayCount || 0) + 1 }
        : current
    ));
  };

  const renderTrendChip = (item) => {
    if (item?.trend === 'rise') {
      return (
        <Chip
          icon={<TrendingIcon sx={{ fontSize: 14 }} />}
          label={t('rankings.trendRise', 'Đang lên')}
          size="small"
          color="success"
          variant="outlined"
          sx={{ fontWeight: 700, height: 22 }}
        />
      );
    }
    if (item?.trend === 'new') {
      return (
        <Chip
          label={t('rankings.trendNew', 'Mới nổi')}
          size="small"
          color="secondary"
          variant="outlined"
          sx={{ fontWeight: 700, height: 22 }}
        />
      );
    }
    return null;
  };

  return (
    <ClientLayout title={t('rankings.title', 'Bảng Xếp Hạng')}>
      <Stack spacing={3} sx={{ width: '100%' }}>
        {/* Header + Period Tabs + Play All */}
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          alignItems={{ xs: 'stretch', md: 'center' }}
          justifyContent="space-between"
          spacing={2}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: '-0.03em' }}>
              {t('rankings.title', 'Bảng Xếp Hạng')}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.4, fontWeight: 550 }}>
              {t('rankings.subtitle', 'Những giai điệu và nghệ sĩ đang được nghe nhiều nhất.')}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap" useFlexGap>
            <Paper
              elevation={0}
              sx={{
                borderRadius: '99px',
                border: '1px solid',
                borderColor: 'divider',
                p: 0.4,
                bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'background.paper'),
              }}
            >
              <Tabs
                aria-label={t('rankings.title')}
                value={activePeriod}
                onChange={(_, value) => { setLoading(true); setError(''); setActivePeriod(value); }}
                sx={{
                  minHeight: 36,
                  '& .MuiTabs-indicator': { display: 'none' },
                  '& .MuiTab-root': {
                    minHeight: 36,
                    minWidth: 0,
                    borderRadius: '99px',
                    px: { xs: 1.25, sm: 2 },
                    py: 0.5,
                    fontWeight: 700,
                    fontSize: 13,
                    textTransform: 'none',
                    '&.Mui-selected': {
                      background: 'linear-gradient(110deg,#6555df,#087eae)',
                      color: '#fff',
                    },
                  },
                }}
              >
                {periods.map((period, index) => (
                  <Tab key={period} label={period} value={index} />
                ))}
              </Tabs>
            </Paper>

            <Button
              variant="contained"
              disabled={!songsInView.length || loading || !!error}
              startIcon={<PlayIcon />}
              onClick={() => playSong(songsInView[0], { queue: songsInView })}
              sx={{
                minHeight: 44,
                px: 3,
                borderRadius: '99px',
                fontWeight: 800,
                color: '#fff', background: 'linear-gradient(110deg,#6555df,#087eae)',
                boxShadow: '0 6px 20px rgba(108, 99, 255, 0.35)',
              }}
            >
              {t('rankings.playAll', 'Phát Tất Cả')}
            </Button>
          </Stack>
        </Stack>

        {error && (
          <Alert severity="error" action={
            <Button color="inherit" size="small" onClick={() => setRetry(value => value + 1)}>
              {t('fileUploader.retry')}
            </Button>
          }>{error}</Alert>
        )}
        {!loading && !error && isUsingDiscoveryFallback && (
          <Alert severity="info" sx={{ borderRadius: 3, py: 0 }}>
            {t(
              'rankings.fallbackNotice',
              'Một số danh mục chưa có đủ lượt phát trong kỳ. Nội dung được bổ sung bằng số liệu tích lũy của MusicFlow, thống kê công khai từ YouTube hoặc nội dung mới trong thư viện.'
            )}
          </Alert>
        )}

        {loading ? (
          <Stack spacing={3}>
            <Skeleton variant="rounded" height={240} sx={{ borderRadius: 4 }} />
            <Skeleton variant="rounded" height={320} sx={{ borderRadius: '20px' }} />
          </Stack>
        ) : !error && (
          <>
            <Box sx={{
              display: 'grid', gap: 2,
              gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: podiumSongs.length ? 'minmax(0, 1.45fr) minmax(350px, 1fr)' : '1fr' },
            }}>
              {featuredSong && (
                <Box
                  sx={{
                    position: 'relative',
                    borderRadius: '24px',
                    display: 'grid', gridTemplateColumns: 'minmax(0,1fr)',
                    overflow: 'hidden',
                    border: '1px solid',
                    borderColor: isCurrentSong(featuredSong) ? 'primary.main' : 'rgba(245, 158, 11, 0.35)',
                    bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#120f1f' : '#f8f8fb'),
                    boxShadow: '0 14px 36px rgba(245, 158, 11, 0.12)',
                  }}
                >
                  {featuredSong.imageUrl && (
                    <Box
                      sx={{
                        position: 'absolute',
                        inset: 0,
                        backgroundImage: `url(${featuredSong.imageUrl})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        filter: 'blur(38px) brightness(0.55)',
                        opacity: (theme) => (theme.palette.mode === 'dark' ? 0.35 : 0.18),
                        transform: 'scale(1.2)',
                      }}
                    />
                  )}

                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={{ xs: 2, md: 3 }}
                    alignItems="center"
                    sx={{
                      position: 'relative',
                      zIndex: 1,
                      p: { xs: 2.5, md: 3 },
                      background: (theme) =>
                        theme.palette.mode === 'dark'
                          ? 'linear-gradient(90deg, rgba(16,14,28,0.88) 0%, rgba(16,14,28,0.65) 100%)'
                          : 'linear-gradient(90deg, rgba(255,255,255,0.92) 0%, rgba(255,255,255,0.75) 100%)',
                    }}
                  >
                    <Box sx={{ position: 'relative', flexShrink: 0 }}>
                      <Avatar
                        src={featuredSong.imageUrl || undefined}
                        variant="rounded"
                        sx={{
                          width: { xs: 132, md: 164 },
                          height: { xs: 132, md: 164 },
                          borderRadius: '18px',
                          boxShadow: '0 14px 30px rgba(0,0,0,0.35)',
                          border: '2px solid rgba(251, 191, 36, 0.6)',
                        }}
                      >
                        <MusicIcon sx={{ fontSize: 52 }} />
                      </Avatar>
                      <Chip
                        label="#01"
                        size="small"
                        sx={{
                          position: 'absolute',
                          top: -10,
                          left: -10,
                          fontWeight: 900,
                          color: '#111',
                          background: RANK_MEDALS[1].bg,
                          boxShadow: '0 4px 12px rgba(245, 158, 11, 0.45)',
                        }}
                      />
                    </Box>

                    <Stack spacing={1.25} sx={{ minWidth: 0, maxWidth: '100%', flex: 1, textAlign: { xs: 'center', sm: 'left' } }}>
                      <Chip
                        icon={<TrophyIcon style={{ fontSize: 15, color: '#111' }} />}
                        label={hasPeriodSongData
                          ? t('rankings.spotlightBadge', 'QUÁN QUÂN #1 XU HƯỚNG')
                          : t('rankings.featuredBadge', 'NỔI BẬT TRONG MUSICFLOW')}
                        size="small"
                        sx={{
                          alignSelf: { xs: 'center', sm: 'flex-start' },
                          background: RANK_MEDALS[1].bg,
                          color: '#111',
                          fontWeight: 900,
                          fontSize: 10.5,
                          letterSpacing: 0.8,
                        }}
                      />

                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        justifyContent={{ xs: 'center', sm: 'flex-start' }}
                        sx={{ minWidth: 0 }}
                      >
                        <Typography variant="h4" fontWeight={900} sx={{ fontSize: 'clamp(23px,2vw,34px)', overflowWrap: 'anywhere', lineHeight: 1.2, letterSpacing: '-0.03em' }}>
                          {featuredSong.title}
                        </Typography>
                        {Boolean(featuredSong.isPremium) && <PremiumBadge sx={{ flexShrink: 0 }} />}
                      </Stack>

                      <Stack
                        direction="row"
                        spacing={1.25}
                        alignItems="center"
                        justifyContent={{ xs: 'center', sm: 'flex-start' }}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Typography variant="body1" color="text.secondary" fontWeight={700}>
                          {(featuredSong.artists || []).map((artist, idx) => (
                            <Box
                              component="span"
                              key={artist._id || idx}
                              onClick={() => navigate(getArtistPath(artist))}
                              sx={{
                                cursor: 'pointer',
                                '&:hover': { color: 'primary.main', textDecoration: 'underline' },
                              }}
                            >
                              {artist.name}
                              {idx < featuredSong.artists.length - 1 ? ', ' : ''}
                            </Box>
                          ))}
                        </Typography>
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: 'text.secondary' }}>
                          <HeadphonesIcon sx={{ fontSize: 16, color: 'primary.main' }} />
                          <Typography variant="body2" fontWeight={700}>
                            {songMetric(featuredSong)}
                          </Typography>
                        </Stack>
                        {renderTrendChip(featuredSong)}
                      </Stack>

                      <Box sx={{ pt: 0.75 }}>
                        <Button
                          variant="contained"
                          startIcon={isCurrentSong(featuredSong) && isPlaying ? <PauseIcon /> : <PlayIcon />}
                          onClick={() => handlePlaySong(featuredSong)}
                          sx={{
                            minHeight: 44,
                            px: 3.25,
                            borderRadius: '99px',
                            fontWeight: 800,
                            color: '#fff', background: 'linear-gradient(110deg,#6555df,#087eae)',
                          }}
                        >
                          {isCurrentSong(featuredSong) && isPlaying
                            ? t('player.pause')
                            : isCurrentSong(featuredSong) ? t('home.resume') : t('rankings.listenNow', 'Nghe ngay')}
                        </Button>
                      </Box>
                    </Stack>
                  </Stack>
                </Box>
              )}

              {podiumSongs.length > 0 && (
                <Stack spacing={1.5}>
                  {podiumSongs.map((song, idx) => {
                    const medal = RANK_MEDALS[idx + 2];
                    const playing = isCurrentSong(song) && isPlaying;
                    return (
                      <Paper key={song._id} component="button" type="button" elevation={0}
                        onClick={() => handlePlaySong(song)}
                        sx={{
                          flex: 1, display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 },
                          p: { xs: 1.25, sm: 2 }, borderRadius: 4, cursor: 'pointer', textAlign: 'left',
                          border: '1px solid', borderColor: isCurrentSong(song) ? 'primary.main' : 'divider',
                          transition: 'border-color .2s, background-color .2s',
                          '&:hover, &:focus-visible': { borderColor: medal.color, bgcolor: 'action.hover' },
                        }}>
                        <Typography component="span" fontWeight={800} sx={{ color: theme =>
                          theme.palette.mode === 'dark' ? medal.color : 'text.secondary' }}>{medal.label}</Typography>
                        <Avatar src={song.imageUrl} variant="rounded" sx={{ width: 58, height: 58, borderRadius: 2 }}>
                          <MusicIcon />
                        </Avatar>
                        <Stack component="span" minWidth={0} flex={1} gap={0.35}>
                          <Stack component="span" direction="row" alignItems="center" gap={0.75}>
                            <Typography component="span" fontWeight={700} noWrap>{song.title}</Typography>
                            {Boolean(song.isPremium) && <PremiumBadge />}
                          </Stack>
                          <Typography component="span" variant="body2" color="text.secondary" noWrap>
                            {(song.artists || []).map(a => a.name).filter(Boolean).join(', ')}
                          </Typography>
                          <Stack component="span" direction="row" gap={1} alignItems="center" flexWrap="wrap">
                            <Typography component="span" variant="caption" color="text.secondary">{songMetric(song)}</Typography>
                            {renderTrendChip(song)}
                          </Stack>
                        </Stack>
                        {playing ? <PauseIcon color="primary" /> : <PlayIcon />}
                      </Paper>
                    );
                  })}
                </Stack>
              )}
            </Box>

            {(!songsInView.length || restSongs.length > 0 || !hasPeriodSongData) && <Box component="section">
              <SectionHeading
                title={hasPeriodSongData
                  ? t('rankings.topSongsTitle', 'Bảng Xếp Hạng Ca Khúc')
                  : t('rankings.librarySongsTitle', 'Bài hát trong thư viện')}
                description={hasPeriodSongData
                  ? t('rankings.topSongsDesc', 'Những giai điệu được nghe nhiều nhất trong kỳ.')
                  : t('rankings.librarySongsDesc', 'Ưu tiên lượt nghe tích lũy, lượt thích và độ mới. Số liệu không phải lượt nghe theo kỳ.')}
              />

              {!songsInView.length ? (
                <Alert severity="info" sx={{ borderRadius: 3 }}>
                  {t('rankings.emptySongs', 'Chưa có bài hát trong kỳ này.')}
                </Alert>
              ) : (
                <Stack spacing={2.5}>
                  {restSongs.length > 0 && (
                    <Paper
                      elevation={0}
                      sx={{
                        p: { xs: 0.5, md: 1.5 },
                        borderRadius: '20px',
                        border: '1px solid',
                        borderColor: 'divider',
                        bgcolor: 'background.paper',
                      }}
                    >
                      <Stack spacing={1}>
                        {visibleRestSongs.map((song, idx) => (
                          <ClientSongItem
                            key={song._id}
                            song={song}
                            index={idx + 4}
                            isCurrent={currentSong?._id === song._id}
                            isPlaying={isPlaying && currentSong?._id === song._id}
                            onPlay={() => handlePlaySong(song)}
                            actions={<Box sx={{ display: { xs: 'none', lg: 'flex' }, mr: 1 }}>{renderTrendChip(song)}</Box>}
                            chartMetric={songMetric(song)}
                            showDuration={true}
                            sx={{ borderRadius: 1.5, gap: { xs: 0.75, sm: 2 }, px: { xs: 0.5, sm: 1.5 } }}
                          />
                        ))}
                      </Stack>
                      {restSongs.length > 7 && (
                        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                          <Button
                            variant="outlined"
                            onClick={() => setShowAllSongs((prev) => !prev)}
                            sx={{ borderRadius: '99px', px: 3, fontWeight: 700, textTransform: 'none' }}
                          >
                            {showAllSongs
                              ? t('rankings.collapseTop10', 'Thu gọn Top 10')
                              : `${t('rankings.viewFullTop', 'Xem toàn bộ Top')} ${songsInView.length}`}
                          </Button>
                        </Box>
                      )}
                    </Paper>
                  )}
                </Stack>
              )}
            </Box>}

            {/* Trending Artists */}
            <Box component="section">
              <SectionHeading
                title={t('rankings.featuredArtists', 'Nghệ Sĩ Nổi Bật')}
                description={t('rankings.topArtistsDesc', 'Nghệ sĩ có nhiều lượt nghe nhất trong kỳ.')}
              />
              {!artistShelf.length ? (
                <Alert severity="info" sx={{ borderRadius: 3 }}>
                  {t('rankings.emptyArtists', 'Chưa có dữ liệu nghệ sĩ trong kỳ này.')}
                </Alert>
              ) : (
                <Grid container spacing={2.5}>
                  {artistShelf.map((artist, idx) => (
                    <Grid size={{ xs: 6, sm: 4, md: 3, lg: 2 }} key={artist._id}>
                      <Paper
                        elevation={0}
                        onClick={() => navigate(getArtistPath(artist))}
                        sx={{
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'center',
                          p: 2,
                          borderRadius: '20px',
                          border: '1px solid',
                          borderColor: 'divider',
                          cursor: 'pointer',
                          textAlign: 'center',
                          transition: 'all 0.25s ease',
                          '&:hover': {
                            borderColor: 'primary.main',
                            transform: 'translateY(-4px)',
                            boxShadow: '0 12px 28px rgba(108, 99, 255, 0.16)',
                          },
                        }}
                      >
                        <Box sx={{ position: 'relative', width: 96, height: 96, mx: 'auto', mb: 1.5 }}>
                          <Avatar
                            src={artist.avatar || undefined}
                            alt={artist.name}
                            sx={{
                              width: '100%',
                              height: '100%',
                              border: '2px solid',
                              borderColor: idx < 3 ? RANK_MEDALS[idx + 1].color : 'divider',
                              boxShadow: '0 8px 20px rgba(0,0,0,0.2)',
                            }}
                          >
                            <MusicIcon sx={{ fontSize: 36 }} />
                          </Avatar>
                          <Chip
                            label={`#${idx + 1}`}
                            size="small"
                            sx={{
                              position: 'absolute',
                              top: -4,
                              left: -4,
                              height: 22,
                              fontWeight: 900,
                              fontSize: 11,
                              bgcolor: idx < 3 ? RANK_MEDALS[idx + 1].color : 'background.paper',
                              color: idx < 3 ? '#111' : 'text.primary',
                              border: '1px solid',
                              borderColor: 'divider',
                            }}
                          />
                        </Box>
                        <Typography variant="subtitle2" fontWeight={800} noWrap>
                          {artist.name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" fontWeight={600} noWrap sx={{ display: 'block' }}>
                          {artistMetric(artist)}
                        </Typography>
                      </Paper>
                    </Grid>
                  ))}
                </Grid>
              )}
            </Box>

            {/* Trending MVs */}
            <Box component="section">
              <SectionHeading
                title={t('rankings.topMvsTitle', 'MV Được Xem Nhiều')}
                description={t('rankings.topMvsDesc', 'Video âm nhạc đang thu hút người nghe.')}
              />
              {!mvsInShelf.length ? (
                <Alert severity="info" sx={{ borderRadius: 3 }}>
                  {t('rankings.emptyMvs', 'Chưa có dữ liệu MV trong kỳ này.')}
                </Alert>
              ) : (
                <Grid container spacing={2.5}>
                  {mvsInShelf.map((mv, idx) => (
                    <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3 }} key={mv._id}>
                      <Box
                        onClick={() => handleOpenMv(mv)}
                        sx={{
                          cursor: 'pointer',
                          minWidth: 0,
                          '&:hover .mv-rank-thumb': { transform: 'scale(1.05)' },
                          '&:hover .mv-rank-play': { bgcolor: 'primary.main', transform: 'translate(-50%, -50%) scale(1.1)' },
                        }}
                      >
                        <Box
                          sx={{
                            position: 'relative',
                            width: '100%',
                            aspectRatio: '16 / 9',
                            borderRadius: '14px',
                            overflow: 'hidden',
                            mb: 1,
                            bgcolor: '#000',
                            border: '1px solid',
                            borderColor: 'divider',
                          }}
                        >
                          <Box
                            component="img"
                            src={mv.thumbnail || `https://i.ytimg.com/vi/${encodeURIComponent(mv.youtubeId)}/hqdefault.jpg`}
                            alt={mv.title}
                            loading="lazy"
                            className="mv-rank-thumb"
                            onError={(event) => {
                              const image = event.currentTarget;
                              const fallback =
                                mv.songId?.imageUrl ||
                                `https://i.ytimg.com/vi/${encodeURIComponent(mv.youtubeId)}/default.jpg`;
                              if (image.dataset.fallback !== 'true') {
                                image.dataset.fallback = 'true';
                                image.src = fallback;
                              } else {
                                image.onerror = null;
                              }
                            }}
                            sx={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.35s ease' }}
                          />
                          <Chip
                            label={`#${idx + 1}`}
                            size="small"
                            sx={{
                              position: 'absolute',
                              top: 8,
                              left: 8,
                              height: 22,
                              fontWeight: 900,
                              fontSize: 11,
                              bgcolor: 'rgba(15, 23, 42, 0.78)',
                              color: '#fff',
                              backdropFilter: 'blur(6px)',
                            }}
                          />
                          <Box
                            className="mv-rank-play"
                            sx={{
                              position: 'absolute',
                              top: '50%',
                              left: '50%',
                              transform: 'translate(-50%, -50%)',
                              width: 46,
                              height: 46,
                              borderRadius: '50%',
                              bgcolor: 'rgba(15, 23, 42, 0.72)',
                              backdropFilter: 'blur(4px)',
                              display: 'grid',
                              placeItems: 'center',
                              color: '#fff',
                              transition: 'all 0.25s ease',
                            }}
                          >
                            <PlayIcon sx={{ fontSize: 28 }} />
                          </Box>
                        </Box>
                        <Typography variant="body2" fontWeight={800} noWrap title={mv.title}>
                          {mv.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', fontWeight: 550 }}>
                          {(mv.artists || []).map((artist) => artist.name).filter(Boolean).join(', ') || 'Nghệ sĩ ẩn danh'}
                          {' • '}
                          {mvMetric(mv)}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              )}
            </Box>
          </>
        )}

        <MvPlayerDialog
          open={Boolean(activeMv)}
          mv={activeMv}
          mvs={mvsInView}
          onClose={() => setActiveMv(null)}
          onSelectMv={handleOpenMv}
          onPlayCountUpdated={handleMvPlayCountUpdated}
        />
      </Stack>
    </ClientLayout>
  );
}
