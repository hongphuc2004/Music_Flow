import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Grid,
  Paper,
  Typography,
  Box,
  Avatar,
  Chip,
  Alert,
  alpha,
  Button,
  IconButton,
  Tooltip,
  Divider,
  LinearProgress,
  Skeleton,
  Stack,
  Tabs,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import {
  PeopleOutline as PeopleIcon,
  MusicNoteOutlined as MusicNoteIcon,
  QueueMusicOutlined as PlaylistIcon,
  PersonAddOutlined as PersonAddIcon,
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  RefreshRounded as RefreshIcon,
  CleaningServicesOutlined as CacheIcon,
  StorageOutlined as BackupIcon,
  AutoAwesomeOutlined as SparklesIcon,
  ArrowForwardRounded as ArrowForwardIcon,
  PublicRounded as PublicIcon,
  LockOutlined as PrivateIcon,
  CloudUploadRounded as UploadIcon,
  HighQualityRounded as HqIcon,
} from '@mui/icons-material';
import { Layout } from '../../components/Layout';
import { statsApi, songsApi, topicsApi, accountsApi } from '../../services/admin.service';
import { clearApiCache } from '../../services/api';
import useAppToast from '../../components/common/js/useAppToast';
import BatchSongUploadDialog from '../../components/admin/BatchSongUploadDialog';

const TOPIC_COLORS = ['#6c63ff', '#00bcd4', '#10b981', '#f59e0b', '#ec4899'];

const timeAgo = (date) => {
  if (!date) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (seconds < 60) return 'Vừa xong';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return new Date(date).toLocaleDateString('vi-VN');
};

function Dashboard() {
  const navigate = useNavigate();
  const { showToast } = useAppToast();
  const audioRef = useRef(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalArtists: 0,
    totalRegularUsers: 0,
    totalSongs: 0,
    totalPlaylists: 0,
    newUsers: 0,
    hqSongs: 0,
    standardSongs: 0,
  });
  const [uploadTrend7d, setUploadTrend7d] = useState([]);
  const [topicBreakdown, setTopicBreakdown] = useState([]);
  const [accountsList, setAccountsList] = useState([]);
  const [recentSongs, setRecentSongs] = useState([]);
  const [topSongs, setTopSongs] = useState([]);
  const [songTab, setSongTab] = useState(0);
  const [playingSongId, setPlayingSongId] = useState(null);
  const [togglingSongId, setTogglingSongId] = useState(null);

  // Batch upload shortcut right on dashboard
  const [batchOpen, setBatchOpen] = useState(false);
  const [artistOptions, setArtistOptions] = useState([]);
  const [topicOptions, setTopicOptions] = useState([]);

  const [apiSpeed, setApiSpeed] = useState(null);
  const [loadingCloudinary, setLoadingCloudinary] = useState(true);
  const [cloudinaryUsage, setCloudinaryUsage] = useState({
    usageBytes: 0,
    limitBytes: 25 * 1024 * 1024 * 1024,
    usedPercent: 0,
  });

  const [actionLoading, setActionLoading] = useState({
    cleanCache: false,
    backupDb: false,
    regenAi: false,
  });

  const fetchCloudinaryStats = useCallback(async () => {
    try {
      setLoadingCloudinary(true);
      const response = await statsApi.getCloudinaryUsage();
      setCloudinaryUsage(response.data);
    } catch {
      // Non-blocking storage widget
    } finally {
      setLoadingCloudinary(false);
    }
  }, []);

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true);
      fetchCloudinaryStats();

      const startTime = performance.now();
      const response = await statsApi.getDashboard();
      setApiSpeed(Math.round(performance.now() - startTime));

      const fetched = response.data || {};
      setStats((prev) => ({ ...prev, ...(fetched.stats || {}) }));
      setUploadTrend7d(fetched.uploadTrend7d || []);
      setTopicBreakdown(fetched.topicBreakdown || []);
      setAccountsList(fetched.recentAccounts || fetched.recentUsers || []);
      setRecentSongs(fetched.recentSongs || []);
      setTopSongs(fetched.topSongs || []);
      setError(null);
    } catch {
      setError('Không thể tải dữ liệu tổng quan. Vui lòng kiểm tra kết nối backend.');
    } finally {
      setLoading(false);
    }
  }, [fetchCloudinaryStats]);

  const loadBatchOptions = useCallback(async () => {
    try {
      const [accRes, topRes] = await Promise.all([
        accountsApi.getAll(),
        topicsApi.getAll({ page: 1, limit: 500 }),
      ]);
      setArtistOptions((accRes.data?.accounts || []).filter((a) => a.role === 'artist'));
      setTopicOptions(topRes.data?.topics || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    loadBatchOptions();
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [fetchDashboardData, loadBatchOptions]);

  const runSystemAction = async (key, apiCall, successTitle, fallbackMsg) => {
    setActionLoading((prev) => ({ ...prev, [key]: true }));
    try {
      const res = await apiCall();
      if (key === 'cleanCache') clearApiCache();
      showToast({
        severity: 'success',
        title: successTitle,
        message: res.data?.message || fallbackMsg,
      });
    } catch (err) {
      showToast({
        severity: 'error',
        title: 'Thao tác thất bại',
        message: err.response?.data?.message || 'Không thể thực hiện yêu cầu.',
      });
    } finally {
      setActionLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleToggleSongVisibility = async (song) => {
    const nextPublic = !song.isPublic;
    setTogglingSongId(song._id);
    try {
      const fd = new FormData();
      fd.append('isPublic', String(nextPublic));
      await songsApi.update(song._id, fd);
      const patch = (list) => list.map((s) => (s._id === song._id ? { ...s, isPublic: nextPublic } : s));
      setRecentSongs(patch);
      setTopSongs(patch);
      showToast({
        severity: 'success',
        title: nextPublic ? 'Đã bật Public' : 'Đã chuyển Private',
        message: `"${song.title}" hiện đang ở chế độ ${nextPublic ? 'công khai' : 'ẩn'}.`,
      });
    } catch (err) {
      showToast({
        severity: 'error',
        title: 'Cập nhật thất bại',
        message: err.response?.data?.message || 'Không thể đổi trạng thái bài hát.',
      });
    } finally {
      setTogglingSongId(null);
    }
  };

  const handleTogglePreview = (song) => {
    if (!song.audioUrl) {
      showToast({
        severity: 'warning',
        title: 'Không có audio',
        message: 'Bài hát này chưa có đường dẫn âm thanh.',
      });
      return;
    }

    if (playingSongId === song._id) {
      audioRef.current?.pause();
      setPlayingSongId(null);
      return;
    }

    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(song.audioUrl);
    audioRef.current = audio;
    audio.onended = () => setPlayingSongId(null);
    audio.play().catch(() => {
      setPlayingSongId(null);
      showToast({
        severity: 'error',
        title: 'Không thể phát thử',
        message: 'Trình duyệt hoặc nguồn âm thanh từ chối phát trực tiếp.',
      });
    });
    setPlayingSongId(song._id);
  };

  const maxTrend = Math.max(1, ...uploadTrend7d.map((d) => d.count));
  const total7dUploads = uploadTrend7d.reduce((acc, d) => acc + d.count, 0);
  const maxTopicCount = Math.max(1, ...topicBreakdown.map((t) => t.count));
  const hqPercent = stats.totalSongs > 0 ? Math.round((stats.hqSongs / stats.totalSongs) * 100) : 0;

  const usedGb = ((cloudinaryUsage.usageBytes || 0) / 1024 ** 3).toFixed(2);
  const limitGb = ((cloudinaryUsage.limitBytes || 25 * 1024 ** 3) / 1024 ** 3).toFixed(0);
  const usedPercent = Math.min(100, Number(cloudinaryUsage.usedPercent) || 0);

  const activeSongList = songTab === 0 ? recentSongs : topSongs;

  const miniStats = [
    { label: 'Tài khoản', value: stats.totalUsers, color: '#6c63ff', icon: <PeopleIcon fontSize="small" />, path: '/admin/accounts' },
    { label: 'Bài hát', value: stats.totalSongs, color: '#00bcd4', icon: <MusicNoteIcon fontSize="small" />, path: '/admin/songs' },
    { label: 'Playlist', value: stats.totalPlaylists, color: '#10b981', icon: <PlaylistIcon fontSize="small" />, path: '/admin/playlists' },
    { label: 'Mới 30d', value: stats.newUsers, color: '#f59e0b', icon: <PersonAddIcon fontSize="small" />, path: '/admin/accounts' },
  ];

  if (loading) {
    return (
      <Layout title="Music Studio">
        <Stack spacing={3}>
          <Skeleton variant="rounded" height={110} sx={{ borderRadius: 3 }} />
          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 5 }}><Skeleton variant="rounded" height={240} sx={{ borderRadius: 3 }} /></Grid>
            <Grid size={{ xs: 12, lg: 4 }}><Skeleton variant="rounded" height={240} sx={{ borderRadius: 3 }} /></Grid>
            <Grid size={{ xs: 12, lg: 3 }}><Skeleton variant="rounded" height={240} sx={{ borderRadius: 3 }} /></Grid>
          </Grid>
          <Skeleton variant="rounded" height={340} sx={{ borderRadius: 3 }} />
        </Stack>
      </Layout>
    );
  }

  return (
    <Layout title="Music Studio">
      <Stack spacing={3}>
        {error && (
          <Alert severity="error" variant="outlined" sx={{ borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        {/* 1. STUDIO COMMAND BANNER */}
        <Paper
          elevation={0}
          sx={{
            p: { xs: 2.5, md: 3 },
            borderRadius: 3,
            border: '1px solid',
            borderColor: (theme) => alpha('#6c63ff', theme.palette.mode === 'dark' ? 0.35 : 0.2),
            background: (theme) =>
              theme.palette.mode === 'dark'
                ? 'linear-gradient(120deg, rgba(108, 99, 255, 0.16) 0%, rgba(0, 188, 212, 0.1) 100%)'
                : 'linear-gradient(120deg, rgba(108, 99, 255, 0.08) 0%, rgba(0, 188, 212, 0.06) 100%)',
          }}
        >
          <Stack
            direction={{ xs: 'column', md: 'row' }}
            justifyContent="space-between"
            alignItems={{ xs: 'flex-start', md: 'center' }}
            spacing={2}
          >
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.75 }}>
                <Chip
                  size="small"
                  label={apiSpeed !== null ? `LIVE · ${apiSpeed} ms` : 'LIVE'}
                  sx={{
                    height: 22,
                    fontSize: 11,
                    fontWeight: 800,
                    bgcolor: alpha('#10b981', 0.15),
                    color: '#10b981',
                  }}
                />
                <Chip
                  size="small"
                  icon={<HqIcon sx={{ fontSize: '15px !important' }} />}
                  label={`${hqPercent}% HQ 320kbps`}
                  sx={{
                    height: 22,
                    fontSize: 11,
                    fontWeight: 800,
                    bgcolor: alpha('#00bcd4', 0.15),
                    color: '#00bcd4',
                  }}
                />
              </Stack>
              <Typography variant="h5" fontWeight={900} sx={{ letterSpacing: '-0.02em' }}>
                Trung tâm điều hành MusicFlow
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {stats.totalArtists} nghệ sĩ · {stats.totalRegularUsers} người nghe · {stats.totalSongs} bài hát đang hoạt động
              </Typography>
            </Box>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button
                variant="contained"
                size="small"
                startIcon={<UploadIcon />}
                onClick={() => setBatchOpen(true)}
                sx={{
                  textTransform: 'none',
                  fontWeight: 800,
                  borderRadius: 2,
                  px: 2,
                  bgcolor: '#00bcd4',
                  '&:hover': { bgcolor: '#0097a7' },
                }}
              >
                Upload nhanh (3 bài)
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<CacheIcon fontSize="small" />}
                disabled={actionLoading.cleanCache}
                onClick={() =>
                  runSystemAction('cleanCache', statsApi.cleanCache, 'Đã dọn Cache', 'Đã xóa cache GET trên server.')
                }
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                {actionLoading.cleanCache ? 'Đang dọn...' : 'Dọn Cache'}
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<BackupIcon fontSize="small" />}
                disabled={actionLoading.backupDb}
                onClick={() =>
                  runSystemAction('backupDb', statsApi.backupDb, 'Backup DB', 'Đã tạo bản sao lưu MongoDB.')
                }
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                {actionLoading.backupDb ? 'Đang lưu...' : 'Backup'}
              </Button>
              <Button
                variant="outlined"
                size="small"
                startIcon={<SparklesIcon fontSize="small" />}
                disabled={actionLoading.regenAi}
                onClick={() =>
                  runSystemAction('regenAi', statsApi.regenAi, 'AI DJ Mood', 'Đã cập nhật lại danh sách gợi ý.')
                }
                sx={{ textTransform: 'none', fontWeight: 700, borderRadius: 2 }}
              >
                {actionLoading.regenAi ? 'Đang chạy...' : 'Rebuild AI'}
              </Button>
              <Tooltip title="Làm mới dữ liệu">
                <IconButton size="small" onClick={fetchDashboardData} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                  <RefreshIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </Stack>
          </Stack>
        </Paper>

        {/* 2. ANALYTICS ROW: 7-Day Chart + Topic/Quality Breakdown + Mini KPIs & Cloudinary */}
        <Grid container spacing={2.5}>
          {/* 7-Day Upload Activity Chart */}
          <Grid size={{ xs: 12, lg: 5 }}>
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                height: '100%',
                borderRadius: 3,
                border: '1px solid',
                borderColor: 'divider',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Box>
                  <Typography variant="subtitle1" fontWeight={800}>
                    Thống kê upload 7 ngày qua
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Tổng cộng {total7dUploads} bài hát mới trong tuần
                  </Typography>
                </Box>
                <Chip
                  size="small"
                  label={`${total7dUploads} tracks`}
                  sx={{ fontWeight: 800, bgcolor: alpha('#6c63ff', 0.14), color: '#6c63ff' }}
                />
              </Stack>

              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  gap: 1.5,
                  height: 150,
                  pt: 2,
                }}
              >
                {uploadTrend7d.map((day) => {
                  const pct = Math.max(8, Math.round((day.count / maxTrend) * 100));
                  return (
                    <Tooltip key={day.date} title={`${day.label}: ${day.count} bài hát`}>
                      <Stack alignItems="center" spacing={0.75} sx={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                        <Typography variant="caption" fontWeight={800} sx={{ fontSize: 11, color: day.count > 0 ? '#00bcd4' : 'text.disabled' }}>
                          {day.count}
                        </Typography>
                        <Box
                          sx={{
                            width: '100%',
                            maxWidth: 34,
                            height: `${pct}%`,
                            borderRadius: 1.5,
                            background:
                              day.count > 0
                                ? 'linear-gradient(180deg, #00bcd4 0%, #6c63ff 100%)'
                                : (theme) => alpha(theme.palette.text.primary, 0.08),
                            transition: 'height 0.25s ease',
                          }}
                        />
                        <Typography variant="caption" color="text.secondary" sx={{ fontSize: 11 }}>
                          {day.label}
                        </Typography>
                      </Stack>
                    </Tooltip>
                  );
                })}
              </Box>
            </Paper>
          </Grid>

          {/* Top Genres & Audio Quality Split */}
          <Grid size={{ xs: 12, md: 6, lg: 4 }}>
            <Paper
              elevation={0}
              sx={{
                p: 2.5,
                height: '100%',
                borderRadius: 3,
                border: '1px solid',
                borderColor: 'divider',
              }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <Typography variant="subtitle1" fontWeight={800}>
                  Thể loại nổi bật
                </Typography>
                <Button size="small" onClick={() => navigate('/admin/topics')} sx={{ textTransform: 'none', fontWeight: 700, minWidth: 0 }}>
                  Chủ đề →
                </Button>
              </Stack>

              <Stack spacing={1.5}>
                {topicBreakdown.length === 0 ? (
                  <Typography variant="body2" color="text.secondary">
                    Chưa có bài hát được gắn chủ đề.
                  </Typography>
                ) : (
                  topicBreakdown.map((t, idx) => {
                    const color = TOPIC_COLORS[idx % TOPIC_COLORS.length];
                    const widthPct = Math.round((t.count / maxTopicCount) * 100);
                    return (
                      <Box key={t.topicId || t.name}>
                        <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.4 }}>
                          <Typography variant="caption" fontWeight={700} noWrap>
                            {t.name}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                            {t.count} bài
                          </Typography>
                        </Stack>
                        <LinearProgress
                          variant="determinate"
                          value={widthPct}
                          sx={{
                            height: 6,
                            borderRadius: 99,
                            bgcolor: alpha(color, 0.14),
                            '& .MuiLinearProgress-bar': { bgcolor: color, borderRadius: 99 },
                          }}
                        />
                      </Box>
                    );
                  })
                )}
              </Stack>

              <Divider sx={{ my: 2 }} />
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="caption" color="text.secondary" fontWeight={700}>
                  Chất lượng nguồn
                </Typography>
                <Typography variant="caption" fontWeight={800} sx={{ color: '#00bcd4' }}>
                  {stats.hqSongs} HQ · {stats.standardSongs} Standard
                </Typography>
              </Stack>
            </Paper>
          </Grid>

          {/* 4 Mini Colored Tiles + Cloudinary Gauge */}
          <Grid size={{ xs: 12, md: 6, lg: 3 }}>
            <Stack spacing={2} sx={{ height: '100%' }}>
              <Grid container spacing={1.5}>
                {miniStats.map((m) => (
                  <Grid size={{ xs: 6 }} key={m.label}>
                    <Paper
                      elevation={0}
                      onClick={() => navigate(m.path)}
                      sx={{
                        p: 1.75,
                        borderRadius: 2.5,
                        border: '1px solid',
                        borderColor: 'divider',
                        borderLeft: `3px solid ${m.color}`,
                        cursor: 'pointer',
                        transition: 'transform 0.15s ease',
                        '&:hover': { transform: 'translateY(-2px)' },
                      }}
                    >
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography variant="caption" color="text.secondary" fontWeight={700}>
                          {m.label}
                        </Typography>
                        <Box sx={{ color: m.color, display: 'flex' }}>{m.icon}</Box>
                      </Stack>
                      <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5, fontVariantNumeric: 'tabular-nums' }}>
                        {Number(m.value || 0).toLocaleString('vi-VN')}
                      </Typography>
                    </Paper>
                  </Grid>
                ))}
              </Grid>

              <Paper
                elevation={0}
                sx={{
                  p: 2,
                  borderRadius: 2.5,
                  border: '1px solid',
                  borderColor: 'divider',
                  flex: 1,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'center',
                }}
              >
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.75 }}>
                  <Typography variant="caption" fontWeight={800}>
                    Cloudinary Storage
                  </Typography>
                  <Typography variant="caption" fontWeight={800} sx={{ color: usedPercent > 80 ? '#f59e0b' : '#00bcd4' }}>
                    {loadingCloudinary ? '...' : `${usedGb} / ${limitGb} GB`}
                  </Typography>
                </Stack>
                <LinearProgress
                  variant={loadingCloudinary ? 'indeterminate' : 'determinate'}
                  value={usedPercent}
                  sx={{
                    height: 7,
                    borderRadius: 99,
                    bgcolor: alpha('#00bcd4', 0.15),
                    '& .MuiLinearProgress-bar': {
                      bgcolor: usedPercent > 80 ? '#f59e0b' : '#00bcd4',
                      borderRadius: 99,
                    },
                  }}
                />
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.75 }}>
                  Đã dùng {usedPercent.toFixed(1)}% hạn mức lưu trữ
                </Typography>
              </Paper>
            </Stack>
          </Grid>
        </Grid>

        {/* 3. BOTTOM OPERATIONS ROW: Tabbed Songs Table (7 cols) + Recent Accounts (5 cols) */}
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, lg: 7 }}>
            <Paper
              elevation={0}
              sx={{
                borderRadius: 3,
                border: '1px solid',
                borderColor: 'divider',
                overflow: 'hidden',
              }}
            >
              <Box
                sx={{
                  px: 2.5,
                  pt: 1,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 1,
                }}
              >
                <Tabs
                  value={songTab}
                  onChange={(_, val) => setSongTab(val)}
                  sx={{ minHeight: 44, '& .MuiTab-root': { textTransform: 'none', fontWeight: 800, minHeight: 44 } }}
                >
                  <Tab label="Mới tải lên" />
                  <Tab label="Nghe nhiều nhất" />
                </Tabs>
                <Button
                  size="small"
                  endIcon={<ArrowForwardIcon fontSize="small" />}
                  onClick={() => navigate('/admin/songs')}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  Tất cả bài hát
                </Button>
              </Box>
              <Divider />

              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ '& th': { fontWeight: 700, color: 'text.secondary', fontSize: 12, py: 1.2 } }}>
                      <TableCell>Bài hát</TableCell>
                      <TableCell>Nghệ sĩ</TableCell>
                      <TableCell>{songTab === 1 ? 'Lượt nghe' : 'Chất lượng'}</TableCell>
                      <TableCell>Trạng thái</TableCell>
                      <TableCell align="right">Thao tác</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {activeSongList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 5, color: 'text.secondary' }}>
                          Chưa có dữ liệu bài hát.
                        </TableCell>
                      </TableRow>
                    ) : (
                      activeSongList.map((song) => {
                        const isPlaying = playingSongId === song._id;
                        const isHq = Boolean(song.audioMetadata?.hasHighQualitySource);
                        const artistLabel =
                          song.artist ||
                          song.artists?.map((a) => a.name).filter(Boolean).join(', ') ||
                          'Chưa rõ';

                        return (
                          <TableRow key={song._id} hover sx={{ '& td': { py: 1.2 } }}>
                            <TableCell sx={{ maxWidth: 210 }}>
                              <Stack direction="row" spacing={1.5} alignItems="center">
                                <Avatar variant="rounded" src={song.imageUrl} sx={{ width: 36, height: 36 }} />
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography variant="body2" fontWeight={700} noWrap>
                                    {song.title}
                                  </Typography>
                                  <Typography variant="caption" color="text.secondary">
                                    {timeAgo(song.createdAt)}
                                  </Typography>
                                </Box>
                              </Stack>
                            </TableCell>
                            <TableCell sx={{ maxWidth: 140 }}>
                              <Typography variant="body2" color="text.secondary" noWrap>
                                {artistLabel}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              {songTab === 1 ? (
                                <Typography variant="body2" fontWeight={800} sx={{ fontVariantNumeric: 'tabular-nums', color: '#6c63ff' }}>
                                  {Number(song.playCount || 0).toLocaleString('vi-VN')}
                                </Typography>
                              ) : (
                                <Chip
                                  size="small"
                                  label={isHq ? 'HQ 320' : '128kbps'}
                                  sx={{
                                    height: 22,
                                    fontSize: 11,
                                    fontWeight: 800,
                                    bgcolor: isHq ? alpha('#00bcd4', 0.15) : 'action.hover',
                                    color: isHq ? '#00bcd4' : 'text.secondary',
                                  }}
                                />
                              )}
                            </TableCell>
                            <TableCell>
                              <Chip
                                size="small"
                                icon={song.isPublic ? <PublicIcon /> : <PrivateIcon />}
                                label={song.isPublic ? 'Public' : 'Private'}
                                color={song.isPublic ? 'success' : 'default'}
                                variant="outlined"
                                disabled={togglingSongId === song._id}
                                onClick={() => handleToggleSongVisibility(song)}
                                sx={{ height: 24, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
                              />
                            </TableCell>
                            <TableCell align="right">
                              <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                                <Tooltip title={isPlaying ? 'Dừng' : 'Nghe thử'}>
                                  <IconButton size="small" onClick={() => handleTogglePreview(song)}>
                                    {isPlaying ? <PauseIcon fontSize="small" /> : <PlayIcon fontSize="small" />}
                                  </IconButton>
                                </Tooltip>
                                <Tooltip title="Mở trong Kho bài hát">
                                  <IconButton
                                    size="small"
                                    onClick={() =>
                                      navigate(`/admin/songs?search=${encodeURIComponent(song.title || '')}`)
                                    }
                                  >
                                    <ArrowForwardIcon fontSize="small" />
                                  </IconButton>
                                </Tooltip>
                              </Stack>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
            </Paper>
          </Grid>

          {/* Recent Accounts */}
          <Grid size={{ xs: 12, lg: 5 }}>
            <Paper
              elevation={0}
              sx={{
                borderRadius: 3,
                border: '1px solid',
                borderColor: 'divider',
                overflow: 'hidden',
                height: '100%',
              }}
            >
              <Box
                sx={{
                  px: 2.5,
                  py: 1.75,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <Typography variant="subtitle1" fontWeight={800}>
                  Tài khoản mới
                </Typography>
                <Button
                  size="small"
                  endIcon={<ArrowForwardIcon fontSize="small" />}
                  onClick={() => navigate('/admin/accounts')}
                  sx={{ textTransform: 'none', fontWeight: 700 }}
                >
                  Quản lý
                </Button>
              </Box>
              <Divider />

              {accountsList.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>
                  Chưa có tài khoản mới.
                </Typography>
              ) : (
                <Stack divider={<Divider />}>
                  {accountsList.map((acc) => {
                    const isArtist = acc.role === 'artist';
                    return (
                      <Box
                        key={`${acc.role}-${acc._id}`}
                        onClick={() =>
                          navigate(`/admin/accounts?search=${encodeURIComponent(acc.email || acc.name || '')}`)
                        }
                        sx={{
                          px: 2.5,
                          py: 1.4,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 1.5,
                          cursor: 'pointer',
                          '&:hover': { bgcolor: 'action.hover' },
                        }}
                      >
                        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0, flex: 1 }}>
                          <Avatar
                            src={acc.avatar}
                            sx={{
                              width: 38,
                              height: 38,
                              fontSize: 14,
                              fontWeight: 800,
                              bgcolor: isArtist ? alpha('#00bcd4', 0.2) : alpha('#6c63ff', 0.2),
                              color: isArtist ? '#00bcd4' : '#6c63ff',
                            }}
                          >
                            {(acc.name || acc.email || 'U').charAt(0).toUpperCase()}
                          </Avatar>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Typography variant="body2" fontWeight={700} noWrap>
                                {acc.name || 'Chưa đặt tên'}
                              </Typography>
                              <Chip
                                size="small"
                                label={String(acc.role || 'user').toUpperCase()}
                                sx={{
                                  height: 19,
                                  fontSize: 10,
                                  fontWeight: 800,
                                  bgcolor: isArtist ? alpha('#00bcd4', 0.14) : alpha('#6c63ff', 0.14),
                                  color: isArtist ? '#00bcd4' : '#6c63ff',
                                }}
                              />
                            </Stack>
                            <Typography variant="caption" color="text.secondary" noWrap display="block">
                              {acc.email} · {timeAgo(acc.createdAt)}
                            </Typography>
                          </Box>
                        </Stack>
                        <ArrowForwardIcon fontSize="small" sx={{ color: 'text.disabled', fontSize: 16 }} />
                      </Box>
                    );
                  })}
                </Stack>
              )}
            </Paper>
          </Grid>
        </Grid>
      </Stack>

      <BatchSongUploadDialog
        open={batchOpen}
        onClose={() => setBatchOpen(false)}
        artistOptions={artistOptions}
        topicOptions={topicOptions}
        onSuccess={() => {
          fetchDashboardData();
          loadBatchOptions();
        }}
      />
    </Layout>
  );
}

export default Dashboard;
