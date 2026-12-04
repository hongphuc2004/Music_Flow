import { useEffect, useMemo, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Avatar,
  Box,
  CircularProgress,
  Grid,
  Paper,
  Stack,
  Typography,
  Button,
  Tabs,
  Tab,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  EmojiEventsRounded as TrophyIcon,
  TrendingUpRounded as RiseIcon,
  TrendingDownRounded as DropIcon,
  RemoveRounded as StableIcon,
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  ReplayRounded as ReplayIcon,
  AutoAwesomeRounded as SparklesIcon,
  MusicNoteRounded as MusicIcon,
  FiberNewRounded as NewIcon,
  EqualizerRounded as EqualizerIcon,
  WhatshotRounded as FireIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientSongsApi } from '../../services/client.service';
import { useClientPlayerActions } from '../../components/Layout/client/ClientPlayerProvider';
import ClientSongMoreMenu from '../../components/Layout/client/ClientSongMoreMenu';
import PremiumBadge from '../../components/common/ui/PremiumBadge';
import { getArtistPath } from '../../utils/shareUtil';

const PERIOD_VALUES = ['today', 'week', 'month'];

export default function ClientRankings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const periods = [t('rankings.today'), t('rankings.thisWeek'), t('rankings.thisMonth')];
  const { playSong } = useClientPlayerActions();
  const [rankedSongsWithTrends, setRankedSongsWithTrends] = useState([]);
  const [trendingArtists, setTrendingArtists] = useState([]);
  const [newReleases, setNewReleases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // State for active period
  const [activePeriod, setActivePeriod] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);
  const replayTimer = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setLoading(true);
        const res = await clientSongsApi.getRankings(PERIOD_VALUES[activePeriod]);
        if (cancelled) return;
        setRankedSongsWithTrends(res.data?.rankings || []);
        setTrendingArtists(res.data?.trendingArtists || []);
        setNewReleases(res.data?.newReleases || []);
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Không thể tải bảng xếp hạng.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [activePeriod]);

  // Splitting into Top 3 and Ranks 4-30
  const topThree = useMemo(() => {
    const list = rankedSongsWithTrends.slice(0, 3);
    // Return in order: Hạng 2 (left), Hạng 1 (center), Hạng 3 (right)
    const result = [null, null, null];
    if (list[0]) result[1] = list[0]; // #1
    if (list[1]) result[0] = list[1]; // #2
    if (list[2]) result[2] = list[2]; // #3
    return result;
  }, [rankedSongsWithTrends]);

  const remainingSongs = useMemo(() => {
    return rankedSongsWithTrends.slice(3);
  }, [rankedSongsWithTrends]);

  // WOW Feature: Rank Replay Autoplay
  const startReplay = () => {
    if (isReplaying) {
      clearInterval(replayTimer.current);
      setIsReplaying(false);
      return;
    }

    setIsReplaying(true);
    // Start from the furthest history
    let currentStep = periods.length - 1;
    setActivePeriod(currentStep);

    replayTimer.current = setInterval(() => {
      currentStep -= 1;
      if (currentStep < 0) {
        clearInterval(replayTimer.current);
        setIsReplaying(false);
        setActivePeriod(0); // Restores to Today
      } else {
        setActivePeriod(currentStep);
      }
    }, 2000);
  };

  useEffect(() => {
    return () => clearInterval(replayTimer.current);
  }, []);

  const maxPlayCount = useMemo(() => {
    if (rankedSongsWithTrends.length === 0) return 1;
    return Math.max(...rankedSongsWithTrends.map((s) => s.periodPlayCount || 0), 1);
  }, [rankedSongsWithTrends]);

  const handlePlayAll = (shuffle = false) => {
    if (rankedSongsWithTrends.length === 0) return;
    let queue = [...rankedSongsWithTrends];
    if (shuffle) {
      queue.sort(() => Math.random() - 0.5);
    }
    playSong(queue[0], { queue });
  };

  const renderTrendIcon = (song) => {
    if (song.trend === 'new') {
      return (
        <Tooltip title="Bài mới lọt top">
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, color: '#8b5cf6' }}>
            <NewIcon sx={{ fontSize: 20 }} />
          </Box>
        </Tooltip>
      );
    }
    if (song.trend === 'rise') {
      return (
        <Tooltip title={`Tăng ${song.difference} bậc`}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, color: '#10b981' }}>
            <RiseIcon sx={{ fontSize: 18 }} />
            <Typography variant="caption" fontWeight={900}>
              {song.difference}
            </Typography>
          </Box>
        </Tooltip>
      );
    }
    if (song.trend === 'drop') {
      return (
        <Tooltip title={`Giảm ${song.difference} bậc`}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.25, color: '#ef4444' }}>
            <DropIcon sx={{ fontSize: 18 }} />
            <Typography variant="caption" fontWeight={900}>
              {song.difference}
            </Typography>
          </Box>
        </Tooltip>
      );
    }
    return (
      <Tooltip title="Không đổi">
        <Box sx={{ color: 'text.secondary', display: 'flex', alignItems: 'center' }}>
          <StableIcon sx={{ fontSize: 18 }} />
        </Box>
      </Tooltip>
    );
  };

  return (
    <ClientLayout title={t('rankings.title')}>
      {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 3 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 18 }}>
          <CircularProgress size={38} color="secondary" />
        </Box>
      ) : (
        <Grid container spacing={3.5}>

          {/* ── CENTRAL COLUMN (LEFT: HERO PODIUM + REPLAY + TIMELINE + LIST) ── */}
          <Grid size={{ xs: 12, lg: 8.5 }}>
            <Stack spacing={4}>

              {/* ── 1. HERO TOP 3 PODIUM ── */}
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 900, mb: 3, letterSpacing: '-0.5px' }}>
                  {t('rankings.topCharts')}
                </Typography>

                <Grid container spacing={2.5} alignItems="flex-end" sx={{ px: { xs: 0, md: 3 } }}>
                  {/* Rank #2: LEFT */}
                  <Grid size={{ xs: 4 }}>
                    {topThree[0] ? (
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          borderRadius: 3,
                          border: '2px solid rgba(148, 163, 184, 0.25)',
                          background: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.4)' : '#fff',
                          textAlign: 'center',
                          boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
                          transition: 'all 0.3s ease',
                          cursor: 'pointer',
                          position: 'relative',
                          '&:hover': {
                            transform: 'translateY(-6px)',
                            borderColor: '#94a3b8',
                            boxShadow: '0 12px 28px rgba(148, 163, 184, 0.15)',
                          },
                          '&:hover .podium-play': { opacity: 1, transform: 'scale(1)' },
                        }}
                        onClick={() => playSong(topThree[0], { queue: rankedSongsWithTrends })}
                      >
                        <Box sx={{ position: 'relative', width: { xs: 60, md: 80 }, height: { xs: 60, md: 80 }, margin: '0 auto 12px', borderRadius: '50%', overflow: 'hidden' }}>
                          <Avatar
                            src={topThree[0].imageUrl || undefined}
                            imgProps={{ loading: 'lazy' }}
                            sx={{ width: '100%', height: '100%' }}
                          >
                            <MusicIcon sx={{ fontSize: 32 }} />
                          </Avatar>
                          <Box className="podium-play" sx={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', bgcolor: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', opacity: 0, transform: 'scale(0.8)', transition: 'all 0.25s' }}>
                            <PlayIcon sx={{ fontSize: 28 }} />
                          </Box>
                        </Box>

                        <Box sx={{ display: 'inline-flex', bgcolor: '#e2e8f0', color: '#475569', borderRadius: 2, px: 1.25, py: 0.25, mb: 1, fontWeight: 900, fontSize: 11 }}>
                          #2
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, mb: 0.25 }}>
                          <Typography variant="body2" fontWeight={800} noWrap>
                            {topThree[0].title}
                          </Typography>
                          {Boolean(topThree[0].isPremium) && <PremiumBadge />}
                        </Box>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                          {Array.isArray(topThree[0].artists) ? topThree[0].artists[0]?.name : 'Unknown'}
                        </Typography>
                      </Paper>
                    ) : (
                      <Box sx={{ height: 100 }} />
                    )}
                  </Grid>

                  {/* Rank #1: CENTER (GOLD GLOW & LARGER) */}
                  <Grid size={{ xs: 4 }}>
                    {topThree[1] ? (
                      <Paper
                        elevation={0}
                        sx={{
                          p: 3,
                          borderRadius: 3.5,
                          border: '2px solid rgba(251, 191, 36, 0.4)',
                          background: (theme) => theme.palette.mode === 'dark'
                            ? 'linear-gradient(135deg, rgba(251, 191, 36, 0.15) 0%, rgba(30, 41, 59, 0.6) 100%)'
                            : '#fff',
                          textAlign: 'center',
                          boxShadow: '0 12px 36px rgba(251, 191, 36, 0.2)',
                          transition: 'all 0.3s ease',
                          cursor: 'pointer',
                          position: 'relative',
                          zIndex: 2,
                          '&:hover': {
                            transform: 'translateY(-10px)',
                            borderColor: '#fbbf24',
                            boxShadow: '0 16px 42px rgba(251, 191, 36, 0.35)',
                          },
                          '&:hover .podium-play': { opacity: 1, transform: 'scale(1)' },
                        }}
                        onClick={() => playSong(topThree[1], { queue: rankedSongsWithTrends })}
                      >
                        {/* Crown/Trophy Indicator */}
                        <Box sx={{ position: 'absolute', top: -24, left: '50%', transform: 'translateX(-50%)', bgcolor: '#fbbf24', borderRadius: '50%', p: 0.75, display: 'flex', boxShadow: '0 4px 12px rgba(251,191,36,0.5)' }}>
                          <TrophyIcon sx={{ color: '#fff', fontSize: 20 }} />
                        </Box>

                        <Box sx={{ position: 'relative', width: { xs: 75, md: 105 }, height: { xs: 75, md: 105 }, margin: '8px auto 16px', borderRadius: '50%', overflow: 'hidden', border: '3px solid #fbbf24' }}>
                          <Avatar
                            src={topThree[1].imageUrl || undefined}
                            imgProps={{ loading: 'lazy' }}
                            sx={{ width: '100%', height: '100%' }}
                          >
                            <MusicIcon sx={{ fontSize: 44 }} />
                          </Avatar>
                          <Box className="podium-play" sx={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', bgcolor: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', opacity: 0, transform: 'scale(0.8)', transition: 'all 0.25s' }}>
                            <PlayIcon sx={{ fontSize: 36 }} />
                          </Box>
                        </Box>

                        <Box sx={{ display: 'inline-flex', bgcolor: '#fef3c7', color: '#d97706', borderRadius: 2, px: 1.75, py: 0.4, mb: 1, fontWeight: 900, fontSize: 12 }}>
                          Quán Quân #1
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, mb: 0.35 }}>
                          <Typography variant="body1" fontWeight={900} noWrap>
                            {topThree[1].title}
                          </Typography>
                          {Boolean(topThree[1].isPremium) && <PremiumBadge />}
                        </Box>
                        <Typography variant="body2" color="text.secondary" noWrap sx={{ display: 'block' }}>
                          {Array.isArray(topThree[1].artists) ? topThree[1].artists[0]?.name : 'Unknown'}
                        </Typography>
                      </Paper>
                    ) : (
                      <Box sx={{ height: 120 }} />
                    )}
                  </Grid>

                  {/* Rank #3: RIGHT */}
                  <Grid size={{ xs: 4 }}>
                    {topThree[2] ? (
                      <Paper
                        elevation={0}
                        sx={{
                          p: 2,
                          borderRadius: 3,
                          border: '2px solid rgba(234, 88, 12, 0.25)',
                          background: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.4)' : '#fff',
                          textAlign: 'center',
                          boxShadow: '0 8px 30px rgba(0,0,0,0.06)',
                          transition: 'all 0.3s ease',
                          cursor: 'pointer',
                          position: 'relative',
                          '&:hover': {
                            transform: 'translateY(-6px)',
                            borderColor: '#ea580c',
                            boxShadow: '0 12px 28px rgba(234, 88, 12, 0.15)',
                          },
                          '&:hover .podium-play': { opacity: 1, transform: 'scale(1)' },
                        }}
                        onClick={() => playSong(topThree[2], { queue: rankedSongsWithTrends })}
                      >
                        <Box sx={{ position: 'relative', width: { xs: 60, md: 80 }, height: { xs: 60, md: 80 }, margin: '0 auto 12px', borderRadius: '50%', overflow: 'hidden' }}>
                          <Avatar
                            src={topThree[2].imageUrl || undefined}
                            imgProps={{ loading: 'lazy' }}
                            sx={{ width: '100%', height: '100%' }}
                          >
                            <MusicIcon sx={{ fontSize: 32 }} />
                          </Avatar>
                          <Box className="podium-play" sx={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', bgcolor: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', opacity: 0, transform: 'scale(0.8)', transition: 'all 0.25s' }}>
                            <PlayIcon sx={{ fontSize: 28 }} />
                          </Box>
                        </Box>

                        <Box sx={{ display: 'inline-flex', bgcolor: '#ffedd5', color: '#c2410c', borderRadius: 2, px: 1.25, py: 0.25, mb: 1, fontWeight: 900, fontSize: 11 }}>
                          #3
                        </Box>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5, mb: 0.25 }}>
                          <Typography variant="body2" fontWeight={800} noWrap>
                            {topThree[2].title}
                          </Typography>
                          {Boolean(topThree[2].isPremium) && <PremiumBadge />}
                        </Box>
                        <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
                          {Array.isArray(topThree[2].artists) ? topThree[2].artists[0]?.name : 'Unknown'}
                        </Typography>
                      </Paper>
                    ) : (
                      <Box sx={{ height: 100 }} />
                    )}
                  </Grid>
                </Grid>
              </Box>

              {/* ── 2. CHARTS TIMELINE & TABS & PLAY BAR ── */}
              <Box>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} justifyContent="space-between" alignItems="center">
                  <Paper
                    elevation={0}
                    sx={{
                      p: 0.5,
                      borderRadius: 3,
                      border: '1px solid',
                      borderColor: 'divider',
                      bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.4)' : '#fff',
                      width: { xs: '100%', md: 'auto' },
                    }}
                  >
                    <Tabs
                      value={activePeriod}
                      onChange={(_, val) => {
                        if (isReplaying) clearInterval(replayTimer.current);
                        setIsReplaying(false);
                        setActivePeriod(val);
                      }}
                      variant="scrollable"
                      scrollButtons="auto"
                      sx={{
                        minHeight: 40,
                        '& .MuiTabs-indicator': { display: 'none' },
                        '& .MuiTab-root': {
                          minHeight: 36,
                          borderRadius: 2.5,
                          textTransform: 'none',
                          fontWeight: 700,
                          fontSize: 13,
                          px: 2,
                          color: 'text.secondary',
                          transition: 'all 0.25s',
                          '&.Mui-selected': {
                            color: '#fff',
                            bgcolor: '#7c3aed',
                            backgroundImage: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                            boxShadow: '0 4px 12px rgba(124,58,237,0.25)',
                          },
                        },
                      }}
                    >
                      {periods.map((p) => (
                        <Tab key={p} label={p} />
                      ))}
                    </Tabs>
                  </Paper>

                  {/* WOW Rank Replay Control & Action Controls */}
                  <Stack direction="row" spacing={1.5} sx={{ width: { xs: '100%', md: 'auto' }, justifyContent: 'flex-end' }}>
                    <Button
                      variant="outlined"
                      color={isReplaying ? 'error' : 'secondary'}
                      startIcon={isReplaying ? <PauseIcon /> : <ReplayIcon />}
                      onClick={startReplay}
                      sx={{
                        borderRadius: 3,
                        textTransform: 'none',
                        fontWeight: 800,
                        px: 2.5,
                        borderColor: isReplaying ? 'error.main' : 'divider',
                        ...(isReplaying ? {
                          animation: 'pulseGlow 1.5s infinite',
                          '@keyframes pulseGlow': {
                            '0%': { boxShadow: '0 0 0 0 rgba(239, 68, 68, 0.4)' },
                            '70%': { boxShadow: '0 0 0 10px rgba(239, 68, 68, 0)' },
                            '100%': { boxShadow: '0 0 0 0 rgba(239, 68, 68, 0)' },
                          }
                        } : {}),
                      }}
                    >
                      {isReplaying ? t('rankings.stopReplay') : t('rankings.rankReplay')}
                    </Button>

                    <Button
                      variant="contained"
                      startIcon={<PlayIcon />}
                      onClick={() => handlePlayAll(false)}
                      sx={{
                        borderRadius: 3,
                        textTransform: 'none',
                        fontWeight: 800,
                        px: 2.5,
                        bgcolor: '#7c3aed',
                        backgroundImage: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                        boxShadow: '0 4px 12px rgba(124, 58, 237, 0.2)',
                        '&:hover': {
                          bgcolor: '#6d28d9',
                        },
                      }}
                    >
                      {t('rankings.playAll')}
                    </Button>
                  </Stack>
                </Stack>

                {isReplaying && (
                  <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 2, justifyContent: 'center' }}>
                    <Typography variant="caption" sx={{ color: '#7c3aed', fontWeight: 900, letterSpacing: '1px', animation: 'blink 1s infinite' }}>
                      ● ĐANG PHÁT LẠI LỊCH SỬ BIẾN ĐỘNG BXH... ({periods[activePeriod]})
                    </Typography>
                    <style>{`
                      @keyframes blink {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.4; }
                      }
                    `}</style>
                  </Stack>
                )}
              </Box>

              {/* ── 3. LIST OF SONGS (RANKS 4–30) ── */}
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 900, mb: 2, letterSpacing: '-0.3px' }}>
                  Xếp hạng #4 – #30
                </Typography>

                <Stack spacing={1.5}>
                  {remainingSongs.map((song) => (
                    <Paper
                      key={song._id}
                      className="mf-song-row"
                      variant="outlined"
                      sx={{
                        p: 1.5,
                        borderRadius: 3.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 41, 59, 0.25)' : '#fff',
                        position: 'relative',
                        overflow: 'hidden',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        cursor: 'pointer',
                        '&:hover': {
                          transform: 'translateX(6px)',
                          borderColor: '#7c3aed',
                          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(124, 58, 237, 0.05)' : 'rgba(124, 58, 237, 0.01)',
                          boxShadow: '0 4px 18px rgba(124,58,237,0.06)',
                        },
                        '&:hover .list-play-btn': { opacity: 1 },
                      }}
                      onClick={() => playSong(song, { queue: rankedSongsWithTrends })}
                    >
                      {/* Pop popularity bar under bottom */}
                      <Box
                        sx={{
                          position: 'absolute',
                          left: 0,
                          bottom: 0,
                          height: 2,
                          width: `${((song.periodPlayCount || 0) / maxPlayCount) * 100}%`,
                          bgcolor: 'rgba(124, 58, 237, 0.2)',
                          borderRadius: 1,
                        }}
                      />

                      <Stack direction="row" spacing={2} alignItems="center">
                        {/* Position Number */}
                        <Typography variant="body2" sx={{ fontWeight: 900, width: 24, textAlign: 'center', color: 'text.secondary' }}>
                          #{song.rank}
                        </Typography>

                        {/* Trend Indicator */}
                        <Box sx={{ width: 42, display: 'flex', justifyContent: 'center' }}>
                          {renderTrendIcon(song)}
                        </Box>

                        {/* Song Cover Avatar */}
                        <Box sx={{ position: 'relative', width: 44, height: 44, flexShrink: 0 }}>
                          <Avatar
                            src={song.imageUrl || undefined}
                            variant="rounded"
                            imgProps={{ loading: 'lazy' }}
                            sx={{
                              width: '100%',
                              height: '100%',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.1)',
                              bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(124, 58, 237, 0.08)' : 'rgba(124, 58, 237, 0.04)',
                              color: '#7c3aed',
                            }}
                          >
                            <MusicIcon sx={{ fontSize: 22 }} />
                          </Avatar>
                          <Box
                            className="list-play-btn"
                            sx={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              height: '100%',
                              bgcolor: 'rgba(0,0,0,0.5)',
                              borderRadius: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#fff',
                              opacity: 0,
                              transition: 'opacity 0.2s',
                            }}
                          >
                            <PlayIcon sx={{ fontSize: 22 }} />
                          </Box>
                        </Box>

                        {/* Song Details */}
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Stack direction="row" alignItems="center" spacing={0.8} sx={{ minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={800} noWrap sx={{ minWidth: 0, flexShrink: 1 }}>
                              {song.title}
                            </Typography>
                            {Boolean(song.isPremium) && <PremiumBadge sx={{ flexShrink: 0 }} />}
                          </Stack>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', mt: 0.25 }}>
                            {Array.isArray(song.artists)
                              ? song.artists.map((artist) => artist?.name).filter(Boolean).join(', ')
                              : 'Nghệ sĩ ẩn danh'}
                          </Typography>
                        </Box>

                        {/* Stats & Actions */}
                        <Typography variant="caption" color="text.secondary" sx={{ minWidth: 80, textAlign: 'right', mr: 2 }}>
                          {song.periodPlayCount || 0} lượt nghe
                        </Typography>

                        <Box onClick={(e) => e.stopPropagation()}>
                          <ClientSongMoreMenu
                            song={song}
                            showDurationOnRest
                            buttonSx={{
                              color: 'text.secondary',
                              '&:hover': {
                                backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.04)',
                              },
                            }}
                          />
                        </Box>
                      </Stack>
                    </Paper>
                  ))}

                  {!remainingSongs.length && (
                    <Typography color="text.secondary" align="center" sx={{ py: 4 }}>
                      Chưa có đủ dữ liệu xếp hạng thêm.
                    </Typography>
                  )}
                </Stack>
              </Box>

            </Stack>
          </Grid>

          {/* ── SIDEBAR COLUMN (RIGHT: TRENDING ARTISTS & NEW RELEASES) ── */}
          <Grid size={{ xs: 12, lg: 3.5 }}>
            <Stack spacing={4.5}>

              {/* ── 4. NGHỆ SĨ THỊNH HÀNH (TRENDING ARTISTS) ── */}
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 900, mb: 2, letterSpacing: '-0.3px', display: 'flex', alignItems: 'center', gap: 1 }}>
                  <FireIcon sx={{ color: '#f57c00', fontSize: 20 }} />
                  {t('rankings.featuredArtists')}
                </Typography>

                <Stack spacing={2}>
                  {trendingArtists.map((artist) => (
                    <Paper
                      key={artist._id}
                      elevation={0}
                      onClick={() => navigate(getArtistPath(artist))}

                      sx={{
                        p: 1.5,
                        borderRadius: 3.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        background: (theme) => theme.palette.mode === 'dark'
                          ? 'rgba(30, 41, 59, 0.4)'
                          : '#fff',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        cursor: 'pointer',
                        '&:hover': {
                          transform: 'translateY(-2px)',
                          borderColor: '#f57c00',
                          boxShadow: '0 4px 18px rgba(245, 124, 0, 0.12)',
                          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(245, 124, 0, 0.05)' : 'rgba(245, 124, 0, 0.01)',
                        },
                      }}
                    >
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Avatar
                          src={artist.avatar || undefined}
                          imgProps={{ loading: 'lazy' }}
                          sx={{
                            width: 46,
                            height: 46,
                            border: '2px solid rgba(245, 124, 0, 0.2)',
                            boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                          }}
                        >
                          <MusicIcon sx={{ fontSize: 24 }} />
                        </Avatar>
                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Typography variant="body2" fontWeight={800} noWrap>
                            {artist.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', mt: 0.25 }}>
                            {(artist.periodPlayCount || 0).toLocaleString('vi-VN')} lượt nghe • {artist.songCount} bài hát
                          </Typography>
                        </Box>
                      </Stack>
                    </Paper>
                  ))}
                  {!trendingArtists.length && (
                    <Typography variant="caption" color="text.secondary">
                      Chưa có đủ dữ liệu nghệ sĩ thịnh hành.
                    </Typography>
                  )}
                </Stack>
              </Box>

              {/* ── 5. BÀI HÁT MỚI PHÁT HÀNH (NEW RELEASES) ── */}
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 900, mb: 2, letterSpacing: '-0.3px', display: 'flex', alignItems: 'center', gap: 1 }}>
                  <SparklesIcon sx={{ color: '#7c3aed', fontSize: 20 }} />
                  {t('rankings.newReleases')}
                </Typography>

                <Stack spacing={2}>
                  {newReleases.map((song) => (
                    <Paper
                      key={song._id}
                      elevation={0}
                      onClick={() => playSong(song, { queue: newReleases })}
                      sx={{
                        p: 1.5,
                        borderRadius: 3.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        background: (theme) => theme.palette.mode === 'dark'
                          ? 'rgba(30, 41, 59, 0.4)'
                          : '#fff',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        cursor: 'pointer',
                        '&:hover': {
                          transform: 'translateY(-2px)',
                          borderColor: '#7c3aed',
                          boxShadow: '0 4px 18px rgba(124, 58, 237, 0.12)',
                          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(124, 58, 237, 0.05)' : 'rgba(124, 58, 237, 0.01)',
                        },
                        '&:hover .new-release-play': { opacity: 1 },
                      }}
                    >
                      <Stack direction="row" spacing={1.5} alignItems="center">
                        <Box sx={{ position: 'relative', width: 44, height: 44, flexShrink: 0 }}>
                          <Avatar
                            src={song.imageUrl || undefined}
                            variant="rounded"
                            imgProps={{ loading: 'lazy' }}
                            sx={{
                              width: '100%',
                              height: '100%',
                              boxShadow: '0 2px 6px rgba(0,0,0,0.1)',
                              bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(124, 58, 237, 0.08)' : 'rgba(124, 58, 237, 0.04)',
                              color: '#7c3aed',
                            }}
                          >
                            <MusicIcon sx={{ fontSize: 22 }} />
                          </Avatar>
                          <Box
                            className="new-release-play"
                            sx={{
                              position: 'absolute',
                              top: 0,
                              left: 0,
                              width: '100%',
                              height: '100%',
                              bgcolor: 'rgba(0,0,0,0.4)',
                              borderRadius: 1,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: '#fff',
                              opacity: 0,
                              transition: 'opacity 0.2s',
                            }}
                          >
                            <PlayIcon sx={{ fontSize: 22 }} />
                          </Box>
                        </Box>

                        <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                          <Stack direction="row" alignItems="center" spacing={0.5}>
                            <Typography variant="body2" fontWeight={800} noWrap sx={{ maxWidth: '75%' }}>
                              {song.title}
                            </Typography>
                            <Box sx={{ bgcolor: 'rgba(124, 58, 237, 0.15)', color: '#7c3aed', borderRadius: 1, px: 0.5, py: 0.1, fontSize: 8, fontWeight: 900, display: 'inline-block' }}>
                              NEW
                            </Box>
                          </Stack>
                          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', mt: 0.25 }}>
                            {Array.isArray(song.artists)
                              ? song.artists.map((artist) => artist?.name).filter(Boolean).join(', ')
                              : 'Nghệ sĩ ẩn danh'}
                          </Typography>
                        </Box>
                      </Stack>
                    </Paper>
                  ))}
                  {!newReleases.length && (
                    <Typography variant="caption" color="text.secondary">
                      Chưa có đủ dữ liệu bài hát mới phát hành.
                    </Typography>
                  )}
                </Stack>
              </Box>

            </Stack>
          </Grid>

        </Grid>
      )}
    </ClientLayout>
  );
}
