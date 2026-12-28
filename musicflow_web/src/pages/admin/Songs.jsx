import { useState, useEffect, useCallback, useMemo, forwardRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Box,
  Paper,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  IconButton,
  Avatar,
  Chip,
  TextField,
  InputAdornment,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  CircularProgress,
  Alert,
  Switch,
  DialogContentText,
  Grid,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  FormControlLabel,
  Autocomplete,
  Stack,
  Tabs,
  Tab,
  Tooltip,
  Divider,
  Card,
  Slide,
} from '@mui/material';
import {
  Search as SearchIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Refresh as RefreshIcon,
  MusicNote as MusicNoteIcon,
  PlayArrow as PlayIcon,
  Add as AddIcon,
  CloudUpload as CloudUploadIcon,
  CheckCircleRounded as CheckCircleIcon,
  AudioFileRounded as AudioIcon,
  ImageRounded as ImageIcon,
  AdminPanelSettingsRounded as AdminIcon,
  MusicNoteRounded as ArtistIcon,
  CloudUploadRounded as UploadIcon,
  Close as CloseIcon,
  Category as CategoryIcon,
  SecurityRounded as SecurityIcon,
  SubtitlesRounded as LyricsIcon,
} from '@mui/icons-material';

import { Layout } from '../../components/Layout';
import { songsApi, topicsApi, accountsApi } from '../../services/admin.service';
import useAppToast from '../../components/common/js/useAppToast';
import ArtistLyricsDialog from '../../features/lyricsSync/ArtistLyricsDialog';
import BatchSongUploadDialog from '../../components/admin/BatchSongUploadDialog';
import FileUploader from '../../components/common/ui/FileUploader';
import PremiumBadge from '../../components/common/ui/PremiumBadge';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import { useLanguage } from '../../context/LanguageContext';

const Transition = forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const emptyFormData = {
  title: '',
  artists: [],
  topicId: '',
  lyrics: '',
  isPublic: true,
  isPremium: false,
  imageUrl: '',
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function Songs() {
  const { showToast, updateToast } = useAppToast();
  const { t } = useLanguage();
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [total, setTotal] = useState(0);
  const [searchParams] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('search') || '');

  useEffect(() => {
    const paramSearch = searchParams.get('search') || '';
    if (paramSearch) {
      setSearchQuery(paramSearch);
      setPage(0);
    }
  }, [searchParams]);
  const [orderBy, setOrderBy] = useState('createdAt');
  const [order, setOrder] = useState('desc');

  const handleRequestSort = (property) => {
    const isAsc = orderBy === property && order === 'asc';
    setOrder(isAsc ? 'desc' : 'asc');
    setOrderBy(property);
  };
  const [deleteDialog, setDeleteDialog] = useState({ open: false, song: null });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [lyricsDialog, setLyricsDialog] = useState({ open: false, song: null });
  const [batchDialogOpen, setBatchDialogOpen] = useState(false);
  const [topics, setTopics] = useState([]);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [dialogTab, setDialogTab] = useState(0);
  const [createLoading, setCreateLoading] = useState(false);
  const [editingSong, setEditingSong] = useState(null);
  const [formData, setFormData] = useState(emptyFormData);
  const [audioFile, setAudioFile] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [showFullLyrics, setShowFullLyrics] = useState(false);
  const [artistOptions, setArtistOptions] = useState([]);

  const fetchSongs = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoading(true);
      const response = await songsApi.getAll({
        page: page + 1,
        limit: rowsPerPage,
        search: searchQuery.trim(),
        sortBy: orderBy,
        order: order,
      });
      setSongs(response.data.songs || []);
      setTotal(response.data.pagination?.total || 0);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load songs. Make sure the backend is running.');
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, [page, rowsPerPage, searchQuery, orderBy, order]);

  useEffect(() => {
    fetchSongs();
  }, [fetchSongs]);

  const fetchTopics = useCallback(async () => {
    try {
      const response = await topicsApi.getAll({ page: 1, limit: 1000 });
      setTopics(response.data.topics || []);
    } catch {
      setTopics([]);
    }
  }, []);

  useEffect(() => {
    fetchTopics();
  }, [fetchTopics]);

  useEffect(() => {
    const fetchArtists = async () => {
      try {
        const res = await accountsApi.getAll();
        const artists = (res.data?.accounts || []).filter((acc) => acc.role === 'artist');
        setArtistOptions(artists);
      } catch {
        setArtistOptions([]);
      }
    };
    fetchArtists();
  }, []);

  const sortedSongs = useMemo(() => {
    if (!songs || songs.length === 0) return [];
    const comparator = (a, b) => {
      let res = 0;
      switch (orderBy) {
        case 'title':
          res = (a.title || '').localeCompare(b.title || '', 'vi', { sensitivity: 'base' });
          break;
        case 'artist': {
          const nameA = a.artist || a.artists?.[0]?.name || '';
          const nameB = b.artist || b.artists?.[0]?.name || '';
          res = nameA.localeCompare(nameB, 'vi', { sensitivity: 'base' });
          break;
        }
        case 'duration':
          res = (Number(a.duration) || 0) - (Number(b.duration) || 0);
          break;
        case 'source':
          res = (a.source || '').localeCompare(b.source || '');
          break;
        case 'moderation': {
          const sA = a.moderation?.status || a.aiModerationStatus || '';
          const sB = b.moderation?.status || b.aiModerationStatus || '';
          res = sA.localeCompare(sB);
          break;
        }
        case 'isPublic':
          res = (a.isPublic === b.isPublic ? 0 : a.isPublic ? 1 : -1);
          break;
        case 'isPremium':
          res = (Boolean(a.isPremium) === Boolean(b.isPremium) ? 0 : a.isPremium ? 1 : -1);
          break;
        case 'createdAt':
        default:
          res = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
          break;
      }
      return order === 'desc' ? -res : res;
    };
    return [...songs].sort(comparator);
  }, [songs, order, orderBy]);

  // Compute database source tallies
  const stats = useMemo(() => {
    const fromAdmin = songs.filter(s => s.source === 'admin').length;
    const fromArtist = songs.filter(s => s.source === 'artist').length;
    const fromUser = songs.filter(s => s.source !== 'admin' && s.source !== 'artist').length;
    return { fromAdmin, fromArtist, fromUser };
  }, [songs]);

  const handleChangePage = (event, newPage) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setPage(0);
  };

  const resetSongDialog = () => {
    setCreateDialogOpen(false);
    setEditingSong(null);
    setFormData(emptyFormData);
    setAudioFile(null);
    setImageFile(null);
    setShowFullLyrics(false);
    setDialogTab(0);
    setCreateLoading(false);
  };

  const handleDelete = async () => {
    if (!deleteDialog.song) return;

    try {
      const deletedId = deleteDialog.song._id;
      setDeleteLoading(true);
      await songsApi.delete(deletedId);
      setDeleteDialog({ open: false, song: null });
      setSuccess('Song deleted successfully.');
      showToast({ severity: 'success', title: 'Success!', message: 'Song deleted successfully.' });
      setSongs((prev) => prev.filter((s) => s._id !== deletedId));
      setTotal((prev) => Math.max(0, prev - 1));
      fetchSongs(false);
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to delete song.';
      setError(message);
      showToast({ severity: 'error', title: 'Delete failed', message });
    } finally {
      setDeleteLoading(false);
    }
  };

  const handleVisibilityChange = async (song) => {
    // Cập nhật trạng thái cục bộ ngay lập tức (Optimistic Update)
    setSongs((prevSongs) =>
      prevSongs.map((s) =>
        s._id === song._id ? { ...s, isPublic: !s.isPublic } : s
      )
    );

    try {
      await songsApi.updateVisibility(song._id, !song.isPublic);
      showToast({
        severity: 'success',
        title: t('adminPortal.songs.successTitle', 'Thành công!'),
        message: t('adminPortal.songs.visibilityUpdated', 'Cập nhật trạng thái hiển thị thành công.'),
      });
    } catch (err) {
      // Revert lại trạng thái cũ nếu gặp lỗi
      setSongs((prevSongs) =>
        prevSongs.map((s) =>
          s._id === song._id ? { ...s, isPublic: song.isPublic } : s
        )
      );
      const message = err.response?.data?.message || t('adminPortal.songs.visibilityUpdateFailed', 'Cập nhật trạng thái hiển thị thất bại.');
      setError(message);
      showToast({ severity: 'error', title: t('adminPortal.songs.updateErrorTitle', 'Lỗi cập nhật'), message });
    }
  };

  const handlePremiumChange = async (song) => {
    const newStatus = !song.isPremium;
    // Cập nhật trạng thái cục bộ ngay lập tức (Optimistic Update)
    setSongs((prevSongs) =>
      prevSongs.map((s) =>
        s._id === song._id ? { ...s, isPremium: newStatus } : s
      )
    );

    try {
      await songsApi.updatePremium(song._id, newStatus);
      showToast({
        severity: 'success',
        title: t('adminPortal.songs.successTitle', 'Thành công!'),
        message: newStatus
          ? t('adminPortal.songs.setPremiumSuccess', 'Đã chuyển bài hát sang Kho nhạc Premium (VIP).')
          : t('adminPortal.songs.setFreeSuccess', 'Đã chuyển bài hát về chế độ Miễn phí.'),
      });
    } catch (err) {
      // Revert lại trạng thái cũ nếu gặp lỗi
      setSongs((prevSongs) =>
        prevSongs.map((s) =>
          s._id === song._id ? { ...s, isPremium: song.isPremium } : s
        )
      );
      const message = err.response?.data?.message || t('adminPortal.songs.premiumUpdateFailed', 'Cập nhật trạng thái Premium thất bại.');
      setError(message);
      showToast({ severity: 'error', title: t('adminPortal.songs.updateErrorTitle', 'Lỗi cập nhật'), message });
    }
  };

  const openCreateDialog = () => {
    setEditingSong(null);
    setFormData(emptyFormData);
    setAudioFile(null);
    setImageFile(null);
    setShowFullLyrics(false);
    setDialogTab(0);
    setCreateDialogOpen(true);
    setError(null);
    setSuccess(null);
  };

  const openEditDialog = (song) => {
    setEditingSong(song);
    setFormData({
      title: song.title || '',
      artists: Array.isArray(song.artists) ? song.artists.map((a) => a.name).filter(Boolean) : [],
      topicId: song.topicId?._id || song.topicId || '',
      lyrics: song.lyrics || '',
      isPublic: !!song.isPublic,
      isPremium: !!song.isPremium,
      imageUrl: song.imageUrl || '',
    });
    setAudioFile(null);
    setImageFile(null);
    setShowFullLyrics(false);
    setDialogTab(0);
    setCreateDialogOpen(true);
    setError(null);
    setSuccess(null);
  };

  const handleCreateSong = async () => {
    if (!formData.title.trim() || formData.artists.length === 0) {
      const message = 'Title and at least one artist are required.';
      setError(message);
      showToast({ severity: 'warning', title: 'Missing information', message });
      setDialogTab(0);
      return;
    }

    if (!editingSong && !audioFile) {
      const message = 'Audio file is required when creating a song.';
      setError(message);
      showToast({ severity: 'warning', title: 'Missing audio', message });
      setDialogTab(1);
      return;
    }

    const isEditing = Boolean(editingSong?._id);
    const loadingTitle = isEditing ? 'Updating song' : 'Uploading song';
    const loadingMessage = isEditing ? 'Your song changes are being saved...' : 'Your song is being uploaded...';
    let visualProgress = 0;
    let progressTimer = null;

    try {
      setCreateLoading(true);
      showToast({
        severity: 'info',
        title: loadingTitle,
        message: loadingMessage,
        loading: true,
        progress: 0,
      });
      progressTimer = window.setInterval(() => {
        const remaining = 94 - visualProgress;
        const nextStep = Math.max(0.45, remaining * 0.045);
        visualProgress = Math.min(94, visualProgress + nextStep);
        updateToast({ progress: Math.round(visualProgress) });
      }, 450);

      const payload = new FormData();
      payload.append('title', formData.title.trim());
      payload.append('artist', formData.artists.join(', '));
      payload.append('lyrics', formData.lyrics || '');
      payload.append('isPublic', String(formData.isPublic));
      payload.append('isPremium', String(Boolean(formData.isPremium)));
      payload.append('topicId', formData.topicId || '');
      if (audioFile) payload.append('audio', audioFile);
      if (imageFile) payload.append('image', imageFile);
      if (formData.imageUrl && formData.imageUrl.trim()) {
        payload.append('imageUrl', formData.imageUrl.trim());
      }

      if (isEditing) {
        await songsApi.update(editingSong._id, payload);
        setSuccess('Song updated successfully.');
      } else {
        await songsApi.create(payload);
        setSuccess('Song created successfully.');
      }
      if (progressTimer) window.clearInterval(progressTimer);
      progressTimer = null;
      updateToast({ progress: 100 });
      await wait(350);
      showToast({
        severity: 'success',
        title: 'Success!',
        message: isEditing ? 'Song updated successfully.' : 'Song created successfully.',
      });

      resetSongDialog();
      fetchSongs();
    } catch (err) {
      const message = err.response?.data?.message || (isEditing ? 'Failed to update song.' : 'Failed to create song.');
      setError(message);
      showToast({ severity: 'error', title: isEditing ? 'Update failed' : 'Create failed', message });
    } finally {
      if (progressTimer) window.clearInterval(progressTimer);
      setCreateLoading(false);
    }
  };

  const [moderatingId, setModeratingId] = useState(null);

  const handleModerateSong = async (song) => {
    try {
      setModeratingId(song._id);
      showToast({ severity: 'info', title: 'AI Moderation', message: t('adminPortal.songs.moderationRunning', 'Đang chạy kiểm duyệt AI...') });
      const res = await songsApi.moderate(song._id);
      const mod = res.data?.moderation;
      const statusText = mod?.status === 'BLOCK' ? t('adminPortal.songs.modStatusBlock', 'VI PHẠM (BLOCK)') : mod?.status === 'REVIEW' ? t('adminPortal.songs.modStatusReview', 'CẦN DUYỆT (REVIEW)') : t('adminPortal.songs.modStatusSafe', 'AN TOÀN (SAFE)');
      showToast({
        severity: mod?.status === 'BLOCK' ? 'error' : mod?.status === 'REVIEW' ? 'warning' : 'success',
        title: t('adminPortal.songs.moderationDoneTitle', 'Kiểm duyệt hoàn tất'),
        message: `${statusText}: ${mod?.reason || ''}`,
      });
      fetchSongs();
    } catch (err) {
      showToast({ severity: 'error', title: t('adminPortal.songs.moderationFailedTitle', 'Kiểm duyệt thất bại'), message: err?.response?.data?.message || t('adminPortal.songs.genericError', 'Có lỗi xảy ra') });
    } finally {
      setModeratingId(null);
    }
  };

  const formatDuration = (seconds) => {
    const num = Number(seconds);
    if (isNaN(num) || num < 0) return '--:--';
    const mins = Math.floor(num / 60);
    const secs = Math.floor(num % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };


  return (
    <Layout title="Songs Studio">
      <Stack spacing={3.5}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stack spacing={0.5}>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-1px' }}>
              Tracks Catalog
            </Typography>
            <Typography variant="body2" color="text.secondary" fontWeight={500}>
              {t('adminPortal.songs.subtitle', 'Kho bài hát toàn hệ thống. Thêm bài hát do Admin phát hành hoặc quản lý bản thu của Artist/User.')}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="outlined"
              startIcon={<UploadIcon />}
              onClick={() => setBatchDialogOpen(true)}
              sx={{
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: 2,
                px: 2.5,
              }}
            >
              Upload nhanh (3 bài)
            </Button>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openCreateDialog}
              sx={{
                bgcolor: '#00bcd4',
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: 2,
                px: 3,
                '&:hover': { bgcolor: '#0097a7' },
              }}
            >
              {t('adminPortal.songs.addSongBtn', 'Thêm bài hát')}
            </Button>
            <IconButton onClick={fetchSongs} disabled={loading} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
              <RefreshIcon />
            </IconButton>
          </Stack>
        </Box>

        {error && (
          <Alert severity="error" variant="filled" onClose={() => setError(null)} sx={{ borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        {success && (
          <Alert severity="success" variant="filled" onClose={() => setSuccess(null)} sx={{ borderRadius: 2 }}>
            {success}
          </Alert>
        )}

        {/* Stats Overview */}
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0, 188, 212, 0.08)', color: '#00bcd4' }}>
                <MusicNoteIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>TOTAL SONGS</Typography>
                <Typography variant="h5" fontWeight={900}>{total}</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(108, 99, 255, 0.08)', color: '#6c63ff' }}>
                <AdminIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ADMIN UPLOADS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.fromAdmin} ({t('adminPortal.songs.pageUnit', 'trang')})</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(255, 152, 0, 0.08)', color: '#ff9800' }}>
                <ArtistIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ARTIST STUDIO UPLOADS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.fromArtist} ({t('adminPortal.songs.pageUnit', 'trang')})</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(16, 185, 129, 0.08)', color: '#10b981' }}>
                <UploadIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>USER UPLOADS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.fromUser} ({t('adminPortal.songs.pageUnit', 'trang')})</Typography>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Main Content Card Table */}
        <Card elevation={0} sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', overflow: 'hidden' }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider', bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.01)' : 'rgba(0,0,0,0.01)' }}>
            <TextField
              fullWidth
              size="small"
              placeholder={t('adminPortal.songs.searchPlaceholder', 'Tìm kiếm bài hát theo tiêu đề hoặc nghệ sĩ...')}
              value={searchQuery}
              onChange={handleSearchChange}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon color="primary" />
                  </InputAdornment>
                ),
                sx: {
                  borderRadius: 1.5,
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.03)' : '#f8fafc',
                }
              }}
            />
          </Box>

          <TableContainer>
            {loading ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', p: 8, gap: 2 }}>
                <CircularProgress size={36} sx={{ color: '#00bcd4' }} />
                <Typography variant="body2" color="text.secondary" fontWeight={600}>{t('adminPortal.songs.loadingSongs', 'Đang tải danh mục bài hát...')}</Typography>
              </Box>
            ) : (
              <Table sx={{ minWidth: 800 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#f8fafc' }}>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary', pl: 3 }}>
                      <TableSortLabel
                        active={orderBy === 'title'}
                        direction={orderBy === 'title' ? order : 'asc'}
                        onClick={() => handleRequestSort('title')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colSong', 'Bài hát')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'artist'}
                        direction={orderBy === 'artist' ? order : 'asc'}
                        onClick={() => handleRequestSort('artist')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colArtist', 'Nghệ sĩ')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'duration'}
                        direction={orderBy === 'duration' ? order : 'asc'}
                        onClick={() => handleRequestSort('duration')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colDuration', 'Thời lượng')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'source'}
                        direction={orderBy === 'source' ? order : 'asc'}
                        onClick={() => handleRequestSort('source')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colSource', 'Nguồn Upload')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'moderation'}
                        direction={orderBy === 'moderation' ? order : 'asc'}
                        onClick={() => handleRequestSort('moderation')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colModeration', 'Kiểm duyệt AI')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'isPublic'}
                        direction={orderBy === 'isPublic' ? order : 'asc'}
                        onClick={() => handleRequestSort('isPublic')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colPublic', 'Công khai')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'isPremium'}
                        direction={orderBy === 'isPremium' ? order : 'asc'}
                        onClick={() => handleRequestSort('isPremium')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        Premium (VIP)
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'createdAt'}
                        direction={orderBy === 'createdAt' ? order : 'asc'}
                        onClick={() => handleRequestSort('createdAt')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#00bcd4' },
                          '& .MuiTableSortLabel-icon': { color: '#00bcd4 !important' }
                        }}
                      >
                        {t('adminPortal.songs.colCreatedAt', 'Ngày đăng')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, color: 'text.secondary', pr: 3 }}>{t('adminPortal.songs.colActions', 'Hành động')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sortedSongs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} align="center" sx={{ py: 8, color: 'text.secondary' }}>
                        {t('adminPortal.songs.emptySongs', 'Không có dữ liệu bài hát nào phù hợp.')}
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedSongs.map((song) => (
                      <TableRow key={song._id} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                        <TableCell sx={{ pl: 3 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Avatar
                              src={song.imageUrl}
                              variant="rounded"
                              sx={{ bgcolor: '#00bcd4', width: 44, height: 44, borderRadius: 2.5, boxShadow: '0 2px 6px rgba(0,0,0,0.08)' }}
                            >
                              <MusicNoteIcon />
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Stack direction="row" alignItems="center" spacing={0.8}>
                                <Typography fontWeight={700} noWrap sx={{ maxWidth: 180 }}>{song.title}</Typography>
                                {Boolean(song.isPremium) && <PremiumBadge />}
                              </Stack>
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ fontWeight: 600 }}>{song.artist}</TableCell>
                        <TableCell sx={{ fontWeight: 500, color: 'text.secondary' }}>{formatDuration(song.duration)}</TableCell>
                        <TableCell>
                          {song.source === 'admin' ? (
                            <Chip 
                              icon={<AdminIcon style={{ fontSize: 13, color: '#6c63ff' }} />}
                              label="Admin" 
                              size="small" 
                              sx={{ bgcolor: 'rgba(108, 99, 255, 0.08)', color: '#6c63ff', fontWeight: 700, borderRadius: 2 }} 
                            />
                          ) : song.source === 'artist' ? (
                            <Chip 
                              icon={<ArtistIcon style={{ fontSize: 13, color: '#ff9800' }} />}
                              label={song.uploadedBy?.name || 'Artist'} 
                              size="small" 
                              variant="outlined"
                              sx={{ borderColor: 'rgba(255, 152, 0, 0.3)', bgcolor: 'rgba(255, 152, 0, 0.04)', color: '#ff9800', fontWeight: 700, borderRadius: 2 }} 
                            />
                          ) : (
                            <Chip
                              icon={<UploadIcon style={{ fontSize: 13, color: '#10b981' }} />}
                              label={song.uploadedBy?.name || 'User'}
                              size="small"
                              variant="outlined"
                              sx={{ borderColor: 'rgba(16, 185, 129, 0.3)', bgcolor: 'rgba(16, 185, 129, 0.04)', color: '#10b981', fontWeight: 700, borderRadius: 2 }} 
                            />
                          )}
                        </TableCell>
                        <TableCell>
                          {song.moderation?.status === 'BLOCK' ? (
                            <Tooltip title={`[${t('adminPortal.songs.modBlockTag', 'VI PHẠM')}]: ${song.moderation?.reason || t('adminPortal.songs.modBlockDefaultReason', 'Bị chặn bởi AI Moderation')}`} arrow>
                              <Chip
                                label="BLOCK"
                                size="small"
                                color="error"
                                sx={{ fontWeight: 800, borderRadius: 2, fontSize: 11 }}
                              />
                            </Tooltip>
                          ) : song.moderation?.status === 'REVIEW' ? (
                            <Tooltip title={`[${t('adminPortal.songs.modReviewTag', 'CẦN DUYỆT')}]: ${song.moderation?.reason || t('adminPortal.songs.modReviewDefaultReason', 'Cần Admin xem xét nội dung')}`} arrow>
                              <Chip
                                label="REVIEW"
                                size="small"
                                color="warning"
                                sx={{ fontWeight: 800, borderRadius: 2, fontSize: 11 }}
                              />
                            </Tooltip>
                          ) : song.moderation?.status === 'SAFE' ? (
                            <Tooltip title={`[${t('adminPortal.songs.modSafeTag', 'AN TOÀN')}]: ${song.moderation?.reason || t('adminPortal.songs.modSafeDefaultReason', 'Đạt tiêu chuẩn cộng đồng')}`} arrow>
                              <Chip
                                label="SAFE"
                                size="small"
                                color="success"
                                sx={{ fontWeight: 800, borderRadius: 2, fontSize: 11 }}
                              />
                            </Tooltip>
                          ) : (
                            <Chip
                              label={t('adminPortal.songs.modPendingBadge', 'CHƯA DUYỆT')}
                              size="small"
                              variant="outlined"
                              sx={{ fontWeight: 700, borderRadius: 2, fontSize: 11, opacity: 0.6 }}
                            />
                          )}
                        </TableCell>
                        <TableCell>
                          <Switch
                            checked={song.isPublic}
                            onChange={() => handleVisibilityChange(song)}
                            size="small"
                            color="success"
                          />
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={0.8}>
                            <Switch
                              checked={Boolean(song.isPremium)}
                              onChange={() => handlePremiumChange(song)}
                              size="small"
                              sx={{
                                '& .MuiSwitch-switchBase.Mui-checked': {
                                  color: '#e5ac18',
                                },
                                '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                  bgcolor: '#e5ac18 !important',
                                },
                              }}
                            />
                            {Boolean(song.isPremium) && <PremiumBadge />}
                          </Stack>
                        </TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 500 }}>{formatDate(song.createdAt)}</TableCell>
                        <TableCell align="right" sx={{ pr: 3 }}>
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            <Tooltip title={t('adminPortal.songs.remoderateTooltip', 'Kiểm duyệt lại bằng AI')} arrow>
                              <span>
                                <IconButton
                                  size="small"
                                  color="warning"
                                  disabled={moderatingId === song._id}
                                  onClick={() => handleModerateSong(song)}
                                  sx={{ bgcolor: 'rgba(255,152,0,0.06)', borderRadius: 1.5, border: '1px solid rgba(255,152,0,0.1)' }}
                                >
                                  {moderatingId === song._id ? <CircularProgress size={16} color="inherit" /> : <SecurityIcon fontSize="small" />}
                                </IconButton>
                              </span>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.songs.lyricsTooltip', 'Quản lý Lời bài hát (Lyrics & LRC)')} arrow>
                              <IconButton
                                size="small"
                                onClick={() => setLyricsDialog({ open: true, song })}
                                sx={{
                                  color: '#00bcd4',
                                  bgcolor: 'rgba(0,188,212,0.08)',
                                  borderRadius: 1.5,
                                  border: '1px solid rgba(0,188,212,0.2)',
                                  '&:hover': { bgcolor: '#00bcd4', color: '#fff' },
                                }}
                              >
                                <LyricsIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.songs.editTooltip', 'Sửa bài hát')} arrow>
                              <IconButton
                                size="small"
                                color="primary"
                                onClick={() => openEditDialog(song)}
                                sx={{ bgcolor: 'rgba(0,188,212,0.06)', borderRadius: 1.5, border: '1px solid rgba(0,188,212,0.1)' }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.songs.deleteTooltip', 'Xóa bài hát')} arrow>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => setDeleteDialog({ open: true, song })}
                                sx={{ bgcolor: 'rgba(211,47,47,0.06)', borderRadius: 1.5, border: '1px solid rgba(211,47,47,0.1)' }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            )}
          </TableContainer>
          {!loading && songs.length > 0 && (
            <EnhancedPagination
              count={total}
              page={page}
              rowsPerPage={rowsPerPage}
              onPageChange={handleChangePage}
              onRowsPerPageChange={handleChangeRowsPerPage}
              rowsPerPageOptions={[10, 25, 50, 100]}
              itemLabel="bài hát"
            />
          )}
        </Card>
      </Stack>

      {/* Add/Edit Modal */}
      <Dialog
        open={createDialogOpen}
        onClose={resetSongDialog}
        TransitionComponent={Transition}
        maxWidth="sm"
        fullWidth
        PaperProps={{ 
          sx: { 
            borderRadius: 2.5, 
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0,0,0,0.15)',
          } 
        }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', p: 3, color: '#fff', display: 'flex', alignItems: 'center', gap: 2, position: 'relative' }}>
          <Box sx={{
            p: 1.25,
            borderRadius: 1.5,
            background: 'rgba(255, 255, 255, 0.2)',
            backdropFilter: 'blur(8px)',
            border: '1px solid rgba(255, 255, 255, 0.3)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <MusicNoteIcon sx={{ fontSize: 24, color: '#fff' }} />
          </Box>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h6" fontWeight={900} sx={{ color: '#fff', letterSpacing: '-0.5px', lineHeight: 1.2 }}>
              {editingSong ? 'Track Studio — Edit Song' : 'Track Studio — Upload Song'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
              Configure release metadata, lyrics sheets, audio files, and promotional artworks.
            </Typography>
          </Box>
          <IconButton 
            onClick={resetSongDialog} 
            disabled={createLoading}
            sx={{ 
              color: 'rgba(255,255,255,0.8)', 
              '&:hover': { color: '#fff', bgcolor: 'rgba(255,255,255,0.12)' } 
            }}
          >
            <CloseIcon />
          </IconButton>
        </Box>

        {/* Navigation tabs */}
        <Box sx={{ px: 3, pt: 2, pb: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.1)' : 'rgba(0,0,0,0.01)' }}>
          <Tabs 
            value={dialogTab} 
            onChange={(e, val) => setDialogTab(val)}
            sx={{
              minHeight: 40,
              '& .MuiTabs-indicator': { display: 'none' },
              '& .MuiTabs-flexContainer': { gap: 1 }
            }}
          >
            <Tab 
              label={t('adminPortal.songs.tabGeneral', 'Thông tin chung')} 
              sx={{
                minHeight: 36,
                textTransform: 'none',
                fontWeight: 700,
                borderRadius: 2.5,
                px: 3,
                fontSize: '0.875rem',
                transition: 'all 0.2s',
                color: 'text.secondary',
                '&.Mui-selected': {
                  color: '#fff',
                  bgcolor: '#6c63ff',
                  boxShadow: '0 4px 12px rgba(108, 99, 255, 0.3)'
                },
                '&.Mui-selected:hover': {
                  bgcolor: '#534bae',
                  color: '#fff'
                },
                '&:hover': {
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)'
                }
              }}
            />
            <Tab 
              label="File & Artwork" 
              sx={{
                minHeight: 36,
                textTransform: 'none',
                fontWeight: 700,
                borderRadius: 2.5,
                px: 3,
                fontSize: '0.875rem',
                transition: 'all 0.2s',
                color: 'text.secondary',
                '&.Mui-selected': {
                  color: '#fff',
                  bgcolor: '#6c63ff',
                  boxShadow: '0 4px 12px rgba(108, 99, 255, 0.3)'
                },
                '&.Mui-selected:hover': {
                  bgcolor: '#534bae',
                  color: '#fff'
                },
                '&:hover': {
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.04)'
                }
              }}
            />
          </Tabs>
        </Box>

        <DialogContent sx={{ p: 3, pt: 2, pb: 4 }}>
          {dialogTab === 0 && (
            <Stack spacing={2.5} sx={{ mt: 1.5 }}>
              <TextField
                fullWidth
                label={t('adminPortal.songs.titleLabel', 'Tiêu đề bài hát *')}
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <MusicNoteIcon color="action" fontSize="small" />
                    </InputAdornment>
                  ),
                  sx: { borderRadius: 1.5 }
                }}
              />

              <Autocomplete
                multiple
                freeSolo
                options={artistOptions}
                getOptionLabel={(option) => typeof option === 'string' ? option : (option.name || '')}
                value={formData.artists}
                isOptionEqualToValue={(option, value) => {
                  const optionName = typeof option === 'string' ? option : option.name;
                  const valueName = typeof value === 'string' ? value : value.name;
                  return optionName === valueName;
                }}
                onChange={(_, newValue) => {
                  const artistNames = newValue.map((val) => typeof val === 'string' ? val : val.name);
                  setFormData((prev) => ({ ...prev, artists: artistNames }));
                }}
                renderTags={(tagValue, getTagProps) =>
                  tagValue.map((option, index) => {
                    const name = typeof option === 'string' ? option : option.name;
                    const artistObj = artistOptions.find((a) => a.name === name);
                    return (
                      <Chip
                        avatar={
                          <Avatar 
                            src={artistObj?.avatar || ''} 
                            sx={{ width: 18, height: 18, fontSize: 9 }}
                          >
                            {name.charAt(0)}
                          </Avatar>
                        }
                        label={name}
                        size="small"
                        {...getTagProps({ index })}
                        sx={{ borderRadius: 1.5 }}
                      />
                    );
                  })
                }
                renderOption={(props, option) => {
                  const name = typeof option === 'string' ? option : option.name;
                  const avatar = typeof option === 'string' ? '' : option.avatar;
                  return (
                    <Box component="li" {...props} key={option._id || name} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, px: 2 }}>
                      <Avatar 
                        src={avatar} 
                        variant="rounded" 
                        sx={{ width: 32, height: 32, fontSize: 14, bgcolor: '#00bcd4', borderRadius: 1 }}
                      >
                        {name.charAt(0)}
                      </Avatar>
                      <Typography variant="body1" fontWeight={600}>{name}</Typography>
                    </Box>
                  );
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={t('adminPortal.songs.artistLabel', 'Nghệ sĩ phát hành *')}
                    placeholder={t('adminPortal.songs.artistPlaceholder', 'Chọn hoặc nhập nghệ sĩ...')}
                    helperText={t('adminPortal.songs.artistHelper', 'Chọn từ danh sách gợi ý hoặc nhập tên nghệ sĩ mới rồi nhấn Enter.')}
                    InputProps={{
                      ...params.InputProps,
                      startAdornment: (
                        <>
                          <InputAdornment position="start">
                            <ArtistIcon color="action" fontSize="small" />
                          </InputAdornment>
                          {params.InputProps.startAdornment}
                        </>
                      ),
                      sx: { borderRadius: 1.5 }
                    }}
                  />
                )}
              />

              <Autocomplete
                options={topics}
                getOptionLabel={(option) => typeof option === 'string' ? option : (option.name || '')}
                value={topics.find((t) => t._id === formData.topicId) || null}
                onChange={(_, newValue) => {
                  setFormData((prev) => ({ ...prev, topicId: newValue ? newValue._id : '' }));
                }}
                isOptionEqualToValue={(option, value) => option._id === value._id}
                renderOption={(props, option) => (
                  <Box component="li" {...props} key={option._id} sx={{ display: 'flex', alignItems: 'center', gap: 2, py: 1.25, px: 2 }}>
                    <Avatar 
                      src={option.avatar} 
                      variant="rounded" 
                      sx={{ width: 32, height: 32, fontSize: 14, bgcolor: '#6c63ff', borderRadius: 1 }}
                    >
                      <CategoryIcon sx={{ fontSize: 18 }} />
                    </Avatar>
                    <Typography variant="body1" fontWeight={600}>{option.name}</Typography>
                  </Box>
                )}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label={t('adminPortal.songs.topicLabel', 'Chủ đề (Topic)')}
                    placeholder={t('adminPortal.songs.topicPlaceholder', 'Chọn chủ đề...')}
                    InputProps={{
                      ...params.InputProps,
                      startAdornment: (
                        <>
                          <InputAdornment position="start">
                            {formData.topicId ? (
                              (() => {
                                const selectedTopic = topics.find((t) => t._id === formData.topicId);
                                return (
                                  <Avatar 
                                    src={selectedTopic?.avatar} 
                                    variant="rounded" 
                                    sx={{ width: 20, height: 20, mr: 0.5, fontSize: 11, borderRadius: 1 }}
                                  >
                                    {selectedTopic?.name?.charAt(0)}
                                  </Avatar>
                                );
                              })()
                            ) : (
                              <CategoryIcon color="action" fontSize="small" />
                            )}
                          </InputAdornment>
                          {params.InputProps.startAdornment}
                        </>
                      ),
                      sx: { borderRadius: 1.5 }
                    }}
                  />
                )}
              />

              <Box sx={{ position: 'relative' }}>
                <TextField
                  fullWidth
                  label={t('adminPortal.songs.lyricsLabel', 'Lời bài hát')}
                  multiline
                  minRows={6}
                  maxRows={showFullLyrics ? 20 : 8}
                  value={formData.lyrics}
                  onChange={(e) => setFormData((prev) => ({ ...prev, lyrics: e.target.value }))}
                  placeholder={t('adminPortal.songs.lyricsPlaceholder', 'Nhập lời bài hát hoặc cấu trúc LRC...')}
                  InputProps={{
                    sx: { 
                      borderRadius: 1.5,
                      fontFamily: 'monospace',
                      fontSize: '0.875rem',
                      lineHeight: 1.6,
                      letterSpacing: '0.02em',
                    }
                  }}
                />
                {formData.lyrics && formData.lyrics.split('\n').length > 5 && (
                  <Button
                    size="small"
                    sx={{ position: 'absolute', right: 8, bottom: -28, textTransform: 'none', fontWeight: 700 }}
                    onClick={() => setShowFullLyrics((v) => !v)}
                  >
                    {showFullLyrics ? t('adminPortal.songs.collapseLyrics', 'Thu gọn') : t('adminPortal.songs.expandLyrics', 'Xem đầy đủ')}
                  </Button>
                )}
              </Box>

              <Box sx={{ pt: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={formData.isPublic}
                      onChange={(e) => setFormData((prev) => ({ ...prev, isPublic: e.target.checked }))}
                    />
                  }
                  label={t('adminPortal.songs.setPublicSwitch', 'Đặt bài hát ở chế độ Công khai (Public)')}
                />
                <FormControlLabel
                  control={
                    <Switch
                      checked={formData.isPremium}
                      onChange={(e) => setFormData((prev) => ({ ...prev, isPremium: e.target.checked }))}
                      sx={{
                        '& .Mui-checked': { color: '#e5ac18' },
                        '& .Mui-checked + .MuiSwitch-track': { bgcolor: '#e5ac18 !important' },
                      }}
                    />
                  }
                  label={
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <span>{t('adminPortal.songs.premiumLibraryLabel', 'Kho nhạc Premium (VIP)')}</span>
                      <PremiumBadge />
                    </Stack>
                  }
                />
              </Box>
            </Stack>
          )}

          {dialogTab === 1 && (
            <Stack spacing={3} sx={{ mt: 1.5 }}>
              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.secondary" sx={{ mb: 1.25 }}>
                  {t('adminPortal.songs.audioFileLabel', 'File âm thanh (Audio file) *')}
                </Typography>
                <FileUploader
                  file={audioFile}
                  onFileSelect={(file) => setAudioFile(file)}
                  onFileRemove={() => setAudioFile(null)}
                  accept="audio/*"
                  title={editingSong ? t('adminPortal.songs.replaceAudioTitle', 'Thay đổi file MP3 hoặc') : t('adminPortal.songs.dropAudioTitle', 'Kéo thả file nhạc vào đây hoặc')}
                  browseText={t('adminPortal.songs.browseAudioText', 'chọn file MP3/WAV')}
                  subtitle={t('adminPortal.songs.audioSubtitle', 'MP3, WAV, FLAC · Tối đa 50 MB')}
                />
              </Box>

              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.secondary" sx={{ mb: 1.25 }}>
                  {t('adminPortal.songs.artworkLabel', 'Ảnh đại diện (Artwork image)')}
                </Typography>
                <Grid container spacing={2} alignItems="center">
                  <Grid size={{ xs: imageFile || formData.imageUrl ? 8 : 12 }}>
                    <FileUploader
                      file={imageFile}
                      onFileSelect={(file) => setImageFile(file)}
                      onFileRemove={() => setImageFile(null)}
                      accept="image/*"
                      title={t('adminPortal.songs.dropImageTitle', 'Kéo thả ảnh bìa vào đây hoặc')}
                      browseText={t('adminPortal.songs.browseImageText', 'chọn ảnh từ thiết bị')}
                      subtitle={t('adminPortal.songs.imageSubtitle', 'JPG, PNG, WEBP · Tối đa 10 MB')}
                      compact
                    />
                  </Grid>

                  {(imageFile || formData.imageUrl) && (
                    <Grid size={{ xs: 4 }}>
                      <Box sx={{ 
                        width: '100%', 
                        height: 84, 
                        borderRadius: 2, 
                        border: '1px solid', 
                        borderColor: 'divider', 
                        overflow: 'hidden', 
                        display: 'grid',
                        placeItems: 'center',
                        bgcolor: 'action.hover',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                        mx: 'auto'
                      }}>
                        <img 
                          src={imageFile ? URL.createObjectURL(imageFile) : formData.imageUrl} 
                          alt="Cover preview" 
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                        />
                      </Box>
                    </Grid>
                  )}
                </Grid>

                {/* 🔗 DIRECT IMAGE URL INPUT */}
                <TextField
                  fullWidth
                  size="small"
                  label={t('adminPortal.songs.imageUrlLabel', 'Hoặc dán đường dẫn URL ảnh bìa (Image URL)')}
                  placeholder="https://example.com/artwork.jpg"
                  value={formData.imageUrl || ''}
                  onChange={(e) => setFormData((prev) => ({ ...prev, imageUrl: e.target.value }))}
                  InputProps={{
                    sx: { borderRadius: 2.5 }
                  }}
                  sx={{ mt: 1.5 }}
                  helperText={t('adminPortal.songs.imageUrlHelper', 'Dán trực tiếp link ảnh trực tuyến nếu không upload file từ máy.')}
                />
              </Box>
            </Stack>
          )}
        </DialogContent>

        <DialogActions sx={{ 
          p: 3, 
          borderTop: '1px solid', 
          borderColor: 'divider', 
          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(30, 30, 40, 0.9)' : 'rgba(255, 255, 255, 0.9)',
          backdropFilter: 'blur(8px)',
          position: 'sticky',
          bottom: 0,
          zIndex: 10
        }}>
          <Button 
            onClick={resetSongDialog} 
            disabled={createLoading} 
            sx={{ 
              borderRadius: 1.5, 
              fontWeight: 700,
              textTransform: 'none',
              px: 3,
              color: 'text.secondary',
              '&:hover': { bgcolor: 'action.hover' }
            }}
          >
            {t('adminPortal.songs.cancelBtn', 'Hủy bỏ')}
          </Button>
          <Button 
            variant="contained" 
            onClick={handleCreateSong} 
            disabled={createLoading}
            sx={{ 
              borderRadius: 1.5, 
              fontWeight: 800, 
              px: 4.5, 
              textTransform: 'none',
              bgcolor: '#00bcd4', 
              boxShadow: '0 4px 14px rgba(0, 188, 212, 0.35)',
              '&:hover': { 
                bgcolor: '#0097a7',
                boxShadow: '0 6px 20px rgba(0, 188, 212, 0.45)',
              } 
            }}
          >
            {createLoading ? <CircularProgress size={20} color="inherit" /> : editingSong ? t('adminPortal.songs.saveChangesBtn', 'Lưu thay đổi') : t('adminPortal.songs.uploadBtn', 'Tải lên')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteDialog.open} onClose={() => setDeleteDialog({ open: false, song: null })}>
        <DialogTitle sx={{ fontWeight: 800, color: 'error.main' }}>{t('adminPortal.songs.deleteDialogTitle', 'Xác nhận xóa bài hát')}</DialogTitle>
        <DialogContent>
          {t('adminPortal.songs.deleteConfirmPrefix', 'Bạn có chắc chắn muốn xóa bài hát')} <b>{deleteDialog.song?.title}</b> {t('adminPortal.songs.byArtist', 'của')} {deleteDialog.song?.artist}?{' '}
          {t('adminPortal.songs.deleteConfirmNote', 'Hành động này sẽ loại bỏ vĩnh viễn tệp âm thanh khỏi máy chủ Cloudinary.')}
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => setDeleteDialog({ open: false, song: null })} disabled={deleteLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.songs.cancelShortBtn', 'Hủy')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={handleDelete}
            disabled={deleteLoading}
            sx={{ borderRadius: 1.5, fontWeight: 800 }}
          >
            {deleteLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.songs.confirmDeleteBtn', 'Xác nhận xóa')}
          </Button>
        </DialogActions>
      </Dialog>

      <ArtistLyricsDialog
        open={lyricsDialog.open}
        song={lyricsDialog.song}
        onClose={() => setLyricsDialog({ open: false, song: null })}
        onSuccess={() => fetchSongs()}
      />

      <BatchSongUploadDialog
        open={batchDialogOpen}
        onClose={() => setBatchDialogOpen(false)}
        artistOptions={artistOptions}
        topicOptions={topics}
        onSuccess={() => {
          fetchSongs();
          fetchTopics();
        }}
      />
    </Layout>
  );
}

export default Songs;
