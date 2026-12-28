import React, { useState, useEffect, useMemo, forwardRef } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  Tabs,
  Tab,
  Tooltip,
  Divider,
  Autocomplete,
  Slide,
  FormControlLabel,
  MenuItem,
} from '@mui/material';
import {
  Add as AddIcon,
  CloudUpload as CloudUploadIcon,
  MusicVideoRounded as MvIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  MusicNoteRounded as MusicNoteIcon,
  PlayArrow as PlayIcon,
  Refresh as RefreshIcon,
  Search as SearchIcon,
  AudioFileRounded as AudioIcon,
  ImageRounded as ImageIcon,
  CheckCircleRounded as CheckCircleIcon,
  FeaturedPlayListRounded as PlaylistIcon,
  PublicRounded as PublicIcon,
  VisibilityOffRounded as PrivateIcon,
  QueueMusicRounded as QueueMusicIcon,
  Close as CloseIcon,
  SubtitlesRounded as LyricsIcon,
} from '@mui/icons-material';
import ArtistLayout from '../../components/Layout/artist/ArtistLayout';
import ArtistLyricsDialog from '../../features/lyricsSync/ArtistLyricsDialog';
import api from '../../services/api';
import { artistApi } from '../../services/artist.service';
import useAppToast from '../../components/common/js/useAppToast';
import FileUploader from '../../components/common/ui/FileUploader';
import PremiumBadge from '../../components/common/ui/PremiumBadge';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import { useLanguage } from '../../context/LanguageContext';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const Transition = forwardRef(function Transition(props, ref) {
  return <Slide direction="up" ref={ref} {...props} />;
});

function ArtistSong() {
  const { showToast, updateToast } = useAppToast();
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const editSongIdParam = searchParams.get('editSongId') || location.state?.editSongId;

  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  
  // Dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [dialogTab, setDialogTab] = useState(0);
  const [editingSong, setEditingSong] = useState(null);
  const [formData, setFormData] = useState({ title: '', lyrics: '', imageUrl: '', collaborators: '', isPremium: false });
  const [audioFile, setAudioFile] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [createLoading, setCreateLoading] = useState(false);
  const [showFullLyrics, setShowFullLyrics] = useState(false);
  
  const [artistOptions, setArtistOptions] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const fetchArtistSuggestions = async (query) => {
    if (!query || query.trim().length < 2) {
      setArtistOptions([]);
      return;
    }
    try {
      setSearchLoading(true);
      const res = await api.get('/songs/search', {
        params: { query: query.trim(), includeArtists: true }
      });
      setArtistOptions(res.data.artists || []);
    } catch (err) {
      console.warn("Search artists failed", err);
    } finally {
      setSearchLoading(false);
    }
  };
  
  const [deleteDialog, setDeleteDialog] = useState({ open: false, song: null });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [lyricsDialog, setLyricsDialog] = useState({ open: false, song: null });

  const fetchSongs = async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setError(null);
    try {
      const artistId = localStorage.getItem('artistId');
      const artistName = localStorage.getItem('artistName');
      const res = await api.get(
        `/songs/by-artist?${artistId ? `artistId=${artistId}` : `name=${encodeURIComponent(artistName)}`}&limit=1000`
      );
      setSongs(res.data.songs || []);
    } catch (err) {
      setError(err.response?.data?.message || t('artistPortal.songs.loadError', 'Không thể tải danh sách bài hát.'));
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  const fetchAllArtists = async () => {
    try {
      const res = await api.get('/songs', { params: { limit: 1000 } });
      const systemSongs = res.data?.songs || res.data || [];
      const map = new Map();
      systemSongs.forEach((song) => {
        if (!Array.isArray(song.artists)) return;
        song.artists.forEach((artist) => {
          if (!artist?._id || !artist?.name) return;
          map.set(artist.name, {
            _id: artist._id,
            name: artist.name,
            avatar: artist.avatar || '',
          });
        });
      });
      setArtistOptions([...map.values()]);
    } catch (err) {
      console.warn("Failed to fetch artists list from songs", err);
    }
  };

  useEffect(() => {
    fetchSongs();
    fetchAllArtists();
    const artistId = localStorage.getItem('artistId');
    if (artistId) {
      artistApi.getMyMvs(artistId).then((res) => {
        if (res?.data?.success) setMvs(res.data.data || []);
      }).catch(() => {});
    }
  }, []);

  const [mvs, setMvs] = useState([]);
  const [mvDialogOpen, setMvDialogOpen] = useState(false);
  const [mvForm, setMvForm] = useState({ title: '', youtubeUrl: '', songId: '' });
  const [mvLoading, setMvLoading] = useState(false);

  const handleCreateMv = async (e) => {
    e.preventDefault();
    try {
      setMvLoading(true);
      const res = await artistApi.createMv(mvForm);
      if (res?.data?.success && res.data.data) {
        setMvs((prev) => [res.data.data, ...prev]);
        setMvDialogOpen(false);
        setMvForm({ title: '', youtubeUrl: '', songId: '' });
        showToast({ message: t('artistPortal.songs.mvCreateSuccess', 'Đã thêm MV thành công!'), severity: 'success' });
      }
    } catch (err) {
      showToast({ message: err.response?.data?.message || t('artistPortal.songs.mvCreateError', 'Không thể thêm MV.'), severity: 'error' });
    } finally {
      setMvLoading(false);
    }
  };

  const handleDeleteMv = async (mvId) => {
    try {
      await artistApi.deleteMv(mvId);
      setMvs((prev) => prev.filter((item) => item._id !== mvId));
      showToast({ message: t('artistPortal.songs.mvDeleteSuccess', 'Đã xóa MV.'), severity: 'info' });
    } catch (err) {
      showToast({ message: err.response?.data?.message || t('artistPortal.songs.mvDeleteError', 'Không thể xóa MV.'), severity: 'error' });
    }
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setPage(0);
  };

  const filteredSongs = useMemo(() => {
    return songs.filter((s) =>
      s.title.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [songs, searchQuery]);

  // Statistics
  const stats = useMemo(() => {
    const total = songs.length;
    const publicSongs = songs.filter(s => s.isPublic).length;
    const privateSongs = total - publicSongs;
    return { total, publicSongs, privateSongs };
  }, [songs]);

  const openCreateDialog = () => {
    setEditingSong(null);
    setFormData({ title: '', lyrics: '', imageUrl: '', collaborators: '', isPremium: false });
    setAudioFile(null);
    setImageFile(null);
    setShowFullLyrics(false);
    setDialogTab(0);
    setCreateDialogOpen(true);
    setError(null);
  };

  const openEditDialog = (song) => {
    setEditingSong(song);
    setFormData({
      title: song.title || '',
      lyrics: song.lyrics || '',
      imageUrl: '', // Để trống input khi mở dialog, chỉ nhập khi muốn đổi link ảnh mới
      isPremium: Boolean(song.isPremium),
      collaborators: song.artists
        ?.filter((a) => a?._id && a._id !== localStorage.getItem('artistId'))
        .map((a) => a?.name || a?.email || a?._id)
        .filter(Boolean)
        .join(', ') || '',
    });
    setAudioFile(null);
    setImageFile(null);
    setShowFullLyrics(false);
    setDialogTab(0);
    setCreateDialogOpen(true);
    setError(null);
  };

  useEffect(() => {
    if (!editSongIdParam || !songs.length) return;
    const target = songs.find((s) => s._id === editSongIdParam);
    if (target) {
      openEditDialog(target);
      const newParams = new URLSearchParams(window.location.search);
      newParams.delete('editSongId');
      setSearchParams(newParams, { replace: true });
    }
  }, [editSongIdParam, songs, setSearchParams]);

  const handleCreateSong = async () => {
    if (!formData.title.trim()) {
      const message = t('artistPortal.songs.titleRequired', 'Tiêu đề bài hát không được để trống.');
      setError(message);
      showToast({ severity: 'warning', title: t('artistPortal.songs.missingInfoTitle', 'Thiếu thông tin'), message });
      setDialogTab(0); // Switch to General Tab
      return;
    }
    if (!editingSong && !audioFile) {
      const message = t('artistPortal.songs.audioRequired', 'File audio (mp3) là bắt buộc khi thêm bài hát.');
      setError(message);
      showToast({ severity: 'warning', title: t('artistPortal.songs.missingAudioTitle', 'Thiếu file audio'), message });
      setDialogTab(1); // Switch to Files Tab
      return;
    }

    const isEditing = Boolean(editingSong?._id);
    const loadingTitle = isEditing ? t('artistPortal.songs.updatingTitle', 'Đang cập nhật') : t('artistPortal.songs.uploadingTitle', 'Đang tải lên');
    const loadingMessage = isEditing ? t('artistPortal.songs.updatingMessage', 'Bài hát của bạn đang được cập nhật...') : t('artistPortal.songs.uploadingMessage', 'Bài hát của bạn đang được tải lên...');
    let visualProgress = 0;
    let progressTimer = null;
    
    try {
      setCreateLoading(true);
      setError(null);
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

      const artistId = localStorage.getItem('artistId');
      if (!artistId) throw new Error(t('artistPortal.songs.artistNotFound', 'Không tìm thấy thông tin Artist hiện tại.'));

      const uploadData = new FormData();
      uploadData.append('title', formData.title.trim());
      const collaboratorTokens = String(formData.collaborators || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      uploadData.append('artists', JSON.stringify([artistId, ...collaboratorTokens]));
      uploadData.append('lyrics', formData.lyrics || '');
      const finalImageUrl = formData.imageUrl.trim() || (isEditing ? (editingSong?.imageUrl || '') : '');
      uploadData.append('imageUrl', finalImageUrl);
      uploadData.append('isPublic', 'true');
      uploadData.append('isPremium', String(Boolean(formData.isPremium)));
      
      if (audioFile) uploadData.append('audio', audioFile);
      if (imageFile) uploadData.append('image', imageFile);

      if (isEditing) {
        await api.put(`/songs/${editingSong._id}`, uploadData);
      } else {
        await api.post('/songs', uploadData);
      }
      if (progressTimer) window.clearInterval(progressTimer);
      progressTimer = null;
      updateToast({ progress: 100 });
      await wait(350);
      showToast({
        severity: 'success',
        title: t('artistPortal.songs.successTitle', 'Thành công!'),
        message: isEditing ? t('artistPortal.songs.updateSuccess', 'Đã cập nhật bài hát thành công.') : t('artistPortal.songs.createSuccess', 'Đã thêm bài hát mới thành công.'),
      });
      setCreateDialogOpen(false);
      fetchSongs();
    } catch (err) {
      console.error(err);
      const message = err.response?.data?.message || err.message || t('artistPortal.songs.saveError', 'Không thể lưu bài hát.');
      setError(message);
      showToast({ severity: 'error', title: t('artistPortal.songs.saveFailedTitle', 'Lưu thất bại'), message });
    } finally {
      if (progressTimer) window.clearInterval(progressTimer);
      setCreateLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteDialog.song) return;
    setDeleteLoading(true);
    setError(null);
    try {
      await api.delete(`/songs/${deleteDialog.song._id}`);
      setDeleteDialog({ open: false, song: null });
      showToast({ severity: 'success', title: t('artistPortal.songs.successTitle', 'Thành công!'), message: t('artistPortal.songs.deleteSuccess', 'Đã xóa bài hát thành công.') });
      fetchSongs();
    } catch (err) {
      const message = err.response?.data?.message || t('artistPortal.songs.deleteError', 'Không thể xóa bài hát.');
      setError(message);
      showToast({ severity: 'error', title: t('artistPortal.songs.deleteFailedTitle', 'Xóa thất bại'), message });
    } finally {
      setDeleteLoading(false);
    }
  };

  const formatDuration = (seconds) => {
    if (!seconds) return '--:--';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <ArtistLayout title="Songs Studio">
      <Stack spacing={3.5}>
        {error && (
          <Alert 
            severity="error" 
            variant="filled" 
            onClose={() => setError(null)}
            sx={{ borderRadius: 4, fontWeight: 500 }}
          >
            {error}
          </Alert>
        )}

        {/* Dashboard-style Header Card */}
        <Card
          elevation={0}
          sx={{
            overflow: 'hidden',
            borderRadius: 3.5,
            background: (theme) => theme.palette.mode === 'dark'
              ? 'linear-gradient(135deg, rgba(108, 99, 255, 0.95) 0%, rgba(0, 188, 212, 0.9) 100%)'
              : 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
            boxShadow: '0 8px 32px 0 rgba(108, 99, 255, 0.25)',
            color: '#fff',
            position: 'relative',
          }}
        >
          {/* Decorative mesh shapes */}
          <Box
            sx={{
              position: 'absolute',
              top: -60,
              right: -60,
              width: 240,
              height: 240,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(255,255,255,0.2) 0%, transparent 70%)',
              pointerEvents: 'none',
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              bottom: -50,
              left: 100,
              width: 180,
              height: 180,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 70%)',
              pointerEvents: 'none',
            }}
          />

          <Box sx={{ p: { xs: 3.5, md: 5.5 }, position: 'relative', zIndex: 1 }}>
            <Grid container spacing={3} alignItems="center">
              <Grid size={{ xs: 12, md: 7 }}>
                <Stack spacing={1}>
                  <Typography variant="h3" fontWeight={900} sx={{ letterSpacing: '-1.5px', textShadow: '0 2px 10px rgba(0,0,0,0.15)' }}>
                    My Studio Catalog
                  </Typography>
                  <Typography variant="body1" sx={{ opacity: 0.9, fontWeight: 500, maxWidth: 520, lineHeight: 1.6 }}>
                    {t('artistPortal.songs.heroDescription', 'Quản lý toàn bộ thư viện âm nhạc của bạn tại đây. Đăng tải sản phẩm mới, chỉnh sửa thông tin metadata, lời bài hát, và cập nhật trạng thái phân phối.')}
                  </Typography>
                </Stack>
                
                {/* Stats row */}
                <Stack direction="row" spacing={3} sx={{ mt: 4 }} flexWrap="wrap" gap={1.5}>
                  <Box sx={{ bgcolor: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(10px)', px: 2.5, py: 1.5, borderRadius: 4, border: '1px solid rgba(255,255,255,0.2)' }}>
                    <Typography variant="caption" sx={{ display: 'block', opacity: 0.8, fontWeight: 600 }}>{t('artistPortal.songs.statTotal', 'TỔNG BÀI HÁT')}</Typography>
                    <Typography variant="h4" fontWeight={900}>{stats.total}</Typography>
                  </Box>
                  <Box sx={{ bgcolor: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(10px)', px: 2.5, py: 1.5, borderRadius: 4, border: '1px solid rgba(255,255,255,0.2)' }}>
                    <Typography variant="caption" sx={{ display: 'block', opacity: 0.8, fontWeight: 600 }}>{t('artistPortal.songs.statPublic', 'CÔNG KHAI')}</Typography>
                    <Typography variant="h4" fontWeight={900}>{stats.publicSongs}</Typography>
                  </Box>
                  <Box sx={{ bgcolor: 'rgba(255,255,255,0.12)', backdropFilter: 'blur(10px)', px: 2.5, py: 1.5, borderRadius: 4, border: '1px solid rgba(255,255,255,0.2)' }}>
                    <Typography variant="caption" sx={{ display: 'block', opacity: 0.8, fontWeight: 600 }}>{t('artistPortal.songs.statPrivate', 'RIÊNG TƯ')}</Typography>
                    <Typography variant="h4" fontWeight={900}>{stats.privateSongs}</Typography>
                  </Box>
                </Stack>
              </Grid>
              
              <Grid size={{ xs: 12, md: 5 }} sx={{ display: 'flex', justifyContent: { xs: 'flex-start', md: 'flex-end' }, gap: 2 }}>
                <Button
                  variant="outlined"
                  onClick={fetchSongs}
                  disabled={loading}
                  startIcon={<RefreshIcon />}
                  sx={{
                    color: '#fff',
                    borderColor: 'rgba(255,255,255,0.35)',
                    borderWidth: 2,
                    textTransform: 'none',
                    borderRadius: 4,
                    px: 3,
                    py: 1.5,
                    fontWeight: 700,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
                    '&:hover': {
                      borderColor: '#fff',
                      borderWidth: 2,
                      bgcolor: 'rgba(255,255,255,0.1)',
                    },
                  }}
                >
                  {t('artistPortal.songs.refresh', 'Làm mới')}
                </Button>
                <Button
                  variant="outlined"
                  onClick={() => setMvDialogOpen(true)}
                  startIcon={<MvIcon />}
                  sx={{
                    color: '#fff',
                    borderColor: 'rgba(255,255,255,0.45)',
                    borderWidth: 2,
                    textTransform: 'none',
                    borderRadius: 4,
                    px: 2.5,
                    py: 1.5,
                    fontWeight: 700,
                    '&:hover': {
                      borderColor: '#fff',
                      borderWidth: 2,
                      bgcolor: 'rgba(255,255,255,0.12)',
                    },
                  }}
                >
                  {t('artistPortal.songs.addMv', 'Thêm MV')}
                </Button>
                <Button
                  variant="contained"
                  onClick={openCreateDialog}
                  startIcon={<AddIcon />}
                  sx={{
                    bgcolor: '#fff',
                    color: '#6c63ff',
                    textTransform: 'none',
                    fontWeight: 800,
                    borderRadius: 4,
                    px: 4,
                    py: 1.5,
                    boxShadow: '0 10px 20px rgba(0,0,0,0.12)',
                    '&:hover': {
                      bgcolor: 'rgba(255,255,255,0.9)',
                      transform: 'translateY(-2px)',
                      boxShadow: '0 12px 24px rgba(0,0,0,0.18)',
                    },
                    transition: 'all 0.2s ease',
                  }}
                >
                  Upload Track
                </Button>
              </Grid>
            </Grid>
          </Box>
        </Card>

        {/* Content Table Card */}
        <Card 
          elevation={0} 
          sx={{ 
            borderRadius: 4, 
            border: '1px solid', 
            borderColor: 'divider', 
            bgcolor: 'background.paper',
            boxShadow: '0 4px 20px rgba(0,0,0,0.02)',
            overflow: 'hidden',
          }}
        >
          {/* Table Header Filter Action Row */}
          <Stack 
            direction={{ xs: 'column', sm: 'row' }} 
            spacing={2} 
            alignItems={{ xs: 'stretch', sm: 'center' }} 
            justifyContent="space-between" 
            sx={{ p: 3, borderBottom: '1px solid', borderColor: 'divider', bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.01)' : 'rgba(0,0,0,0.01)' }}
          >
            <Typography variant="h6" fontWeight={800} color="text.primary">
              Track List ({filteredSongs.length})
            </Typography>

            <TextField
              size="small"
              placeholder={t('artistPortal.songs.searchPlaceholder', 'Tìm kiếm theo tiêu đề bài hát...')}
              value={searchQuery}
              onChange={handleSearchChange}
              sx={{ minWidth: { xs: '100%', sm: 360 } }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon color="primary" />
                  </InputAdornment>
                ),
                sx: {
                  borderRadius: 4,
                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc',
                  border: '1px solid',
                  borderColor: 'divider',
                  '& fieldset': { border: 'none' },
                  '&:hover': {
                    bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : '#f1f5f9',
                  },
                },
              }}
            />
          </Stack>

          <TableContainer>
            {loading ? (
              <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', p: 10, gap: 2 }}>
                <CircularProgress size={40} thickness={4.5} sx={{ color: '#6c63ff' }} />
                <Typography color="text.secondary" fontWeight={600}>{t('artistPortal.songs.loadingCatalog', 'Đang tải kho nhạc...')}</Typography>
              </Box>
            ) : (
              <Table sx={{ minWidth: 650 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#f8fafc' }}>
                    <TableCell sx={{ fontWeight: 800, py: 2.5, pl: 3, color: 'text.secondary' }}>Track</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>{t('artistPortal.songs.colDuration', 'Thời lượng')}</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>{t('artistPortal.songs.colUploadDate', 'Ngày tải')}</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>{t('artistPortal.songs.colDistribution', 'Phân phối')}</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>Premium (VIP)</TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, pr: 3, color: 'text.secondary' }}>{t('artistPortal.songs.colActions', 'Hành động')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredSongs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} align="center" sx={{ py: 10 }}>
                        <Stack spacing={1.5} alignItems="center" justifyContent="center">
                          <Box sx={{ p: 2, borderRadius: '50%', bgcolor: 'action.hover' }}>
                            <QueueMusicIcon sx={{ fontSize: 44, color: 'text.disabled' }} />
                          </Box>
                          <Typography variant="subtitle1" fontWeight={700} color="text.secondary">
                            {searchQuery ? t('artistPortal.songs.emptySearchTitle', 'Không tìm thấy kết quả phù hợp') : t('artistPortal.songs.emptyCatalogTitle', 'Chưa có bài hát nào')}
                          </Typography>
                          <Typography variant="body2" color="text.disabled" sx={{ maxWidth: 300 }}>
                            {searchQuery ? t('artistPortal.songs.emptySearchSubtitle', 'Hãy thử tìm kiếm với từ khóa hoặc tên bài hát khác.') : t('artistPortal.songs.emptyCatalogSubtitle', 'Đăng tải bản thu âm MP3 đầu tiên của bạn để giới thiệu tài năng.')}
                          </Typography>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredSongs
                      .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                      .map((song) => (
                        <TableRow 
                          key={song._id} 
                          hover 
                          sx={{ 
                            '&:last-child td, &:last-child th': { border: 0 },
                            transition: 'background-color 0.2s ease',
                            cursor: 'pointer',
                          }}
                        >
                          {/* Title & Artist */}
                          <TableCell sx={{ pl: 3, py: 2 }}>
                            <Stack direction="row" alignItems="center" spacing={2.5}>
                              <Avatar
                                src={song.imageUrl}
                                variant="rounded"
                                sx={{ 
                                  width: 54, 
                                  height: 54, 
                                  borderRadius: 3.5, 
                                  bgcolor: 'primary.light',
                                  boxShadow: '0 4px 10px rgba(0,0,0,0.08)',
                                  border: '1px solid',
                                  borderColor: 'divider',
                                }}
                              >
                                <MusicNoteIcon sx={{ fontSize: 28 }} />
                              </Avatar>
                              <Box sx={{ minWidth: 0 }}>
                                <Stack direction="row" alignItems="center" spacing={0.8}>
                                  <Typography variant="subtitle2" fontWeight={800} noWrap sx={{ maxWidth: { xs: 150, sm: 260 } }}>
                                    {song.title}
                                  </Typography>
                                  {Boolean(song.isPremium) && <PremiumBadge />}
                                </Stack>
                                <Typography variant="caption" color="text.secondary" fontWeight={600} noWrap sx={{ display: 'block', mt: 0.25 }}>
                                  {song.artists?.map(a => a.name).join(', ')}
                                </Typography>
                              </Box>
                            </Stack>
                          </TableCell>

                          {/* Duration */}
                          <TableCell>
                            <Typography variant="body2" fontWeight={600} color="text.primary">
                              {formatDuration(song.duration)}
                            </Typography>
                          </TableCell>

                          {/* Created date */}
                          <TableCell>
                            <Typography variant="body2" color="text.secondary" fontWeight={500}>
                              {song.createdAt ? new Date(song.createdAt).toLocaleDateString('vi-VN', { year: 'numeric', month: '2-digit', day: '2-digit' }) : '--'}
                            </Typography>
                          </TableCell>

                          {/* Public Switch */}
                          <TableCell>
                            <Stack direction="row" alignItems="center" spacing={1}>
                              <Switch
                                checked={song.isPublic}
                                size="medium"
                                color="success"
                                onChange={async (e) => {
                                  const newStatus = e.target.checked;
                                  try {
                                    setSongs(songs.map(s => s._id === song._id ? { ...s, isPublic: newStatus } : s));
                                    await api.put(`/songs/${song._id}`, { isPublic: newStatus });
                                    showToast({
                                      severity: 'success',
                                      title: t('artistPortal.songs.statusUpdatedTitle', 'Đã cập nhật'),
                                      message: newStatus ? t('artistPortal.songs.madePublicMessage', 'Bản nhạc đã được công khai trên nền tảng.') : t('artistPortal.songs.madePrivateMessage', 'Bản nhạc đã chuyển sang trạng thái lưu trữ riêng tư.'),
                                    });
                                  } catch (err) {
                                    console.error("Failed to update status", err);
                                    setSongs(songs.map(s => s._id === song._id ? { ...s, isPublic: !newStatus } : s));
                                    showToast({
                                      severity: 'error',
                                      title: t('artistPortal.songs.updateFailedTitle', 'Cập nhật thất bại'),
                                      message: err.response?.data?.message || t('artistPortal.songs.togglePublicError', 'Không thể đổi trạng thái bài hát.'),
                                    });
                                  }
                                }}
                                sx={{
                                  '& .MuiSwitch-switchBase.Mui-checked': {
                                    color: '#00bcd4',
                                  },
                                  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                    bgcolor: '#00bcd4',
                                  }
                                }}
                              />
                              <Chip
                                icon={song.isPublic ? <PublicIcon style={{ fontSize: 14 }} /> : <PrivateIcon style={{ fontSize: 14 }} />}
                                label={song.isPublic ? 'Public' : 'Private'}
                                size="small"
                                variant="outlined"
                                color={song.isPublic ? 'success' : 'default'}
                                sx={{ 
                                  fontWeight: 700, 
                                  borderRadius: 2, 
                                  fontSize: '0.7rem',
                                  border: 'none',
                                  bgcolor: song.isPublic ? 'rgba(46, 125, 50, 0.08)' : 'rgba(0,0,0,0.04)',
                                }}
                              />
                            </Stack>
                          </TableCell>

                          {/* Premium Switch */}
                          <TableCell>
                            <Stack direction="row" alignItems="center" spacing={1}>
                              <Switch
                                checked={Boolean(song.isPremium)}
                                size="medium"
                                onChange={async (e) => {
                                  const newPremium = e.target.checked;
                                  try {
                                    setSongs(songs.map(s => s._id === song._id ? { ...s, isPremium: newPremium } : s));
                                    await api.put(`/songs/${song._id}`, { isPremium: newPremium });
                                    showToast({
                                      severity: 'success',
                                      title: t('artistPortal.songs.statusUpdatedTitle', 'Đã cập nhật'),
                                      message: newPremium ? t('artistPortal.songs.madePremiumMessage', 'Bản nhạc đã được chuyển vào Kho nhạc Premium (VIP).') : t('artistPortal.songs.madeFreeMessage', 'Bản nhạc đã chuyển sang chế độ Miễn phí.'),
                                    });
                                  } catch (err) {
                                    console.error("Failed to update premium status", err);
                                    setSongs(songs.map(s => s._id === song._id ? { ...s, isPremium: !newPremium } : s));
                                    showToast({
                                      severity: 'error',
                                      title: t('artistPortal.songs.updateFailedTitle', 'Cập nhật thất bại'),
                                      message: err.response?.data?.message || t('artistPortal.songs.togglePremiumError', 'Không thể đổi trạng thái Premium.'),
                                    });
                                  }
                                }}
                                sx={{
                                  '& .MuiSwitch-switchBase.Mui-checked': {
                                    color: '#e5ac18',
                                  },
                                  '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                                    bgcolor: '#e5ac18 !important',
                                  }
                                }}
                              />
                              {Boolean(song.isPremium) && <PremiumBadge />}
                            </Stack>
                          </TableCell>

                          {/* Actions */}
                          <TableCell align="right" sx={{ pr: 3 }}>
                            <Stack direction="row" justifyContent="flex-end" spacing={1}>
                              <Tooltip title={t('artistPortal.songs.tooltipPreview', 'Nghe thử')} arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => window.open(song.audioUrl, '_blank')}
                                  sx={{ 
                                    color: 'info.main', 
                                    bgcolor: 'info.lighter',
                                    borderRadius: 3.5,
                                    border: '1px solid',
                                    borderColor: 'info.light',
                                    p: 1,
                                    '&:hover': { bgcolor: 'info.main', color: '#fff' }
                                  }}
                                >
                                  <PlayIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={t('artistPortal.songs.tooltipEdit', 'Chỉnh sửa thông tin')} arrow>
                                <IconButton
                                  size="small"
                                  color="primary"
                                  onClick={() => openEditDialog(song)}
                                  sx={{ 
                                    bgcolor: 'rgba(108, 99, 255, 0.08)',
                                    borderRadius: 3.5,
                                    border: '1px solid rgba(108, 99, 255, 0.15)',
                                    p: 1,
                                    '&:hover': { bgcolor: '#6c63ff', color: '#fff' }
                                  }}
                                >
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={t('artistPortal.songs.tooltipLyrics', 'Quản lý Lời bài hát (Lyrics & LRC)')} arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => setLyricsDialog({ open: true, song })}
                                  sx={{ 
                                    bgcolor: 'rgba(0, 188, 212, 0.08)',
                                    color: '#00bcd4',
                                    borderRadius: 3.5,
                                    border: '1px solid rgba(0, 188, 212, 0.2)',
                                    p: 1,
                                    '&:hover': { bgcolor: '#00bcd4', color: '#fff' }
                                  }}
                                >
                                  <LyricsIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={t('artistPortal.songs.tooltipDelete', 'Xóa bài hát')} arrow>
                                <IconButton
                                  size="small"
                                  color="error"
                                  onClick={() => setDeleteDialog({ open: true, song })}
                                  sx={{ 
                                    bgcolor: 'rgba(211, 47, 47, 0.08)',
                                    borderRadius: 3.5,
                                    border: '1px solid rgba(211, 47, 47, 0.15)',
                                    p: 1,
                                    '&:hover': { bgcolor: 'error.main', color: '#fff' }
                                  }}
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
          
          {!loading && filteredSongs.length > 0 && (
            <EnhancedPagination
              count={filteredSongs.length}
              page={page}
              rowsPerPage={rowsPerPage}
              onPageChange={(e, newPage) => setPage(newPage)}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(parseInt(e.target.value, 10));
                setPage(0);
              }}
              rowsPerPageOptions={[10, 25, 50]}
              itemLabel={t('artistPortal.songs.paginationItemLabel', 'bài hát')}
            />
          )}
        </Card>

        {/* 🎬 MV Management Section */}
        <Card
          elevation={0}
          sx={{
            borderRadius: 4,
            border: '1px solid',
            borderColor: 'divider',
            p: 3,
          }}
        >
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <MvIcon color="primary" />
              <Typography variant="h6" fontWeight={800}>
                {t('artistPortal.songs.yourMvsTitle', { defaultValue: 'MV của bạn ({{count}})', count: mvs.length })}
              </Typography>
            </Stack>
            <Button
              size="small"
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setMvDialogOpen(true)}
              sx={{ borderRadius: 3, fontWeight: 700, textTransform: 'none' }}
            >
              {t('artistPortal.songs.addMv', 'Thêm MV')}
            </Button>
          </Stack>

          {mvs.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              {t('artistPortal.songs.emptyMvs', 'Chưa có MV nào. Bấm "Thêm MV" và dán link YouTube để hiển thị trên trang nghệ sĩ.')}
            </Typography>
          ) : (
            <Grid container spacing={2}>
              {mvs.map((mv) => (
                <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3 }} key={mv._id}>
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
                      component="img"
                      src={mv.thumbnail || `https://i.ytimg.com/vi/${mv.youtubeId}/hqdefault.jpg`}
                      alt={mv.title}
                      sx={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', display: 'block' }}
                    />
                    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ p: 1.5, gap: 1 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="subtitle2" fontWeight={800} noWrap>
                          {mv.title}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {(mv.viewCount || 0).toLocaleString('vi-VN')} {t('artistPortal.songs.viewsLabel', 'lượt xem')}
                        </Typography>
                      </Box>
                      <Tooltip title={t('artistPortal.songs.tooltipDeleteMv', 'Xóa MV')}>
                        <IconButton size="small" color="error" onClick={() => handleDeleteMv(mv._id)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </Card>
      </Stack>

      {/* Create/Edit Dialog */}
      <Dialog
        open={createDialogOpen}
        onClose={() => !createLoading && setCreateDialogOpen(false)}
        TransitionComponent={Transition}
        maxWidth="sm"
        fullWidth
        PaperProps={{ 
          sx: { 
            borderRadius: 3,
            overflow: 'hidden',
            boxShadow: '0 24px 64px rgba(0,0,0,0.3)',
          } 
        }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', p: 2.5, color: '#fff', display: 'flex', alignItems: 'center', gap: 2, position: 'relative' }}>
          <Box sx={{
            p: 1.25,
            borderRadius: 2,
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
              {editingSong ? t('artistPortal.songs.dialogEditTitle', 'Hiệu chỉnh tác phẩm') : t('artistPortal.songs.dialogCreateTitle', 'Đăng tải bài hát mới')}
            </Typography>
            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
              {editingSong
                ? t('artistPortal.songs.dialogEditSubtitle', 'Cập nhật lại thông tin mô tả, nghệ sĩ đồng hành hoặc thay mới files media.')
                : t('artistPortal.songs.dialogCreateSubtitle', 'Chia sẻ giai điệu chất lượng cao định dạng MP3 cùng hình ảnh artwork nổi bật.')}
            </Typography>
          </Box>
          <IconButton 
            onClick={() => setCreateDialogOpen(false)} 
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
              label={t('artistPortal.songs.tabGeneral', 'Thông tin chung')}
              sx={{
                minHeight: 36,
                textTransform: 'none',
                fontWeight: 700,
                borderRadius: 2,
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
                borderRadius: 2,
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

        <DialogContent sx={{ p: 3, maxHeight: '72vh' }}>
          {dialogTab === 0 && (
            <Stack spacing={2.5} sx={{ mt: 1.5 }}>
              <TextField
                fullWidth
                label={t('artistPortal.songs.fieldTitleLabel', 'Tiêu đề bài hát')}
                required
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={t('artistPortal.songs.fieldTitlePlaceholder', 'Nhập tên bài hát...')}
                InputProps={{
                  sx: { borderRadius: 2.5 }
                }}
              />

              <Autocomplete
                multiple
                freeSolo
                options={artistOptions}
                getOptionLabel={(option) => typeof option === 'string' ? option : option.name}
                isOptionEqualToValue={(option, value) => {
                  const optName = typeof option === 'string' ? option : option.name;
                  const valName = typeof value === 'string' ? value : value.name;
                  return optName === valName;
                }}
                value={formData.collaborators ? formData.collaborators.split(',').map((c) => c.trim()).filter(Boolean) : []}
                onInputChange={(event, newInputValue, reason) => {
                  if (reason === 'input') {
                    fetchArtistSuggestions(newInputValue);
                  }
                }}
                loading={searchLoading}
                onChange={(e, newValue) => {
                  const names = newValue.map((val) => typeof val === 'string' ? val : val.name);
                  setFormData((prev) => ({ ...prev, collaborators: names.join(', ') }));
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
                        sx={{ borderRadius: 2 }}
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
                        sx={{ width: 32, height: 32, fontSize: 14, bgcolor: '#00bcd4' }}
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
                    label={t('artistPortal.songs.fieldCollaboratorsLabel', 'Nghệ sĩ cộng tác')}
                    placeholder={t('artistPortal.songs.fieldCollaboratorsPlaceholder', 'Chọn hoặc nhập nghệ sĩ...')}
                    helperText={t('artistPortal.songs.fieldCollaboratorsHelper', 'Chọn từ danh sách gợi ý hoặc nhập tên nghệ sĩ mới rồi nhấn Enter.')}
                    InputProps={{
                      ...params.InputProps,
                      startAdornment: (
                        <>
                          <InputAdornment position="start">
                            <MusicNoteIcon color="action" fontSize="small" />
                          </InputAdornment>
                          {params.InputProps.startAdornment}
                        </>
                      ),
                      sx: { borderRadius: 2.5 }
                    }}
                  />
                )}
              />
              
              <Box sx={{ position: 'relative' }}>
                <TextField
                  fullWidth
                  label={t('artistPortal.songs.fieldLyricsLabel', 'Lời bài hát')}
                  multiline
                  minRows={6}
                  maxRows={showFullLyrics ? 20 : 8}
                  value={formData.lyrics}
                  onChange={(e) => setFormData((prev) => ({ ...prev, lyrics: e.target.value }))}
                  placeholder={t('artistPortal.songs.fieldLyricsPlaceholder', 'Nhập lời bài hát hoặc cấu trúc LRC...')}
                  InputProps={{
                    sx: { 
                      borderRadius: 2.5,
                      fontFamily: 'monospace',
                      fontSize: '0.875rem',
                      lineHeight: 1.6,
                      letterSpacing: '0.05em'
                    }
                  }}
                />
                {formData.lyrics?.split('\n').length > 5 && (
                  <Button
                    size="small"
                    sx={{ 
                      position: 'absolute', 
                      right: 12, 
                      bottom: 12, 
                      textTransform: 'none', 
                      fontWeight: 700,
                      bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                      color: 'text.primary',
                      borderRadius: 2,
                      px: 1.5,
                      '&:hover': {
                        bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                      }
                    }}
                    onClick={() => setShowFullLyrics(v => !v)}
                  >
                    {showFullLyrics ? t('artistPortal.songs.collapseLyrics', 'Thu gọn') : t('artistPortal.songs.expandLyrics', 'Xem đầy đủ')}
                  </Button>
                )}
              </Box>

              <Box sx={{ pt: 1 }}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={Boolean(formData.isPremium)}
                      onChange={(e) => setFormData((prev) => ({ ...prev, isPremium: e.target.checked }))}
                      sx={{
                        '& .Mui-checked': { color: '#e5ac18' },
                        '& .Mui-checked + .MuiSwitch-track': { bgcolor: '#e5ac18 !important' },
                      }}
                    />
                  }
                  label={
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <Typography variant="body2" fontWeight={700}>{t('artistPortal.songs.fieldPremiumLabel', 'Phát hành dưới dạng nhạc Premium (VIP)')}</Typography>
                      <PremiumBadge />
                    </Stack>
                  }
                />
              </Box>
            </Stack>
          )}

          {dialogTab === 1 && (
            <Stack spacing={2.5} sx={{ mt: 1.5 }}>
              {/* Audio Upload Area */}
              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.secondary" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                  {t('artistPortal.songs.fieldAudioLabel', 'File âm thanh (Audio File)')} <span style={{ color: '#ef5350' }}>*</span>
                </Typography>
                <FileUploader
                  file={audioFile}
                  onFileSelect={(file) => setAudioFile(file)}
                  onFileRemove={() => setAudioFile(null)}
                  accept="audio/*"
                  title={editingSong ? t('artistPortal.songs.audioUploadEditTitle', 'Thay đổi file âm thanh hoặc') : t('artistPortal.songs.audioUploadCreateTitle', 'Kéo thả file âm thanh vào đây hoặc')}
                  browseText={t('artistPortal.songs.audioBrowseText', 'chọn file MP3/WAV')}
                  subtitle={t('artistPortal.songs.audioSubtitle', 'MP3, WAV, FLAC · Tối đa 50 MB')}
                />
              </Box>

              {/* Cover Artwork Area */}
              <Box>
                <Typography variant="subtitle2" fontWeight={800} color="text.secondary" sx={{ mb: 1 }}>
                  {t('artistPortal.songs.fieldArtworkLabel', 'Hình đại diện (Artwork Image)')}
                </Typography>
                <Grid container spacing={2} alignItems="center">
                  <Grid size={{ xs: (imageFile || formData.imageUrl || editingSong?.imageUrl) ? 8 : 12 }}>
                    <FileUploader
                      file={imageFile}
                      onFileSelect={(file) => setImageFile(file)}
                      onFileRemove={() => setImageFile(null)}
                      accept="image/*"
                      title={t('artistPortal.songs.artworkUploadTitle', 'Kéo thả hình đại diện hoặc')}
                      browseText={t('artistPortal.songs.artworkBrowseText', 'chọn ảnh từ máy')}
                      subtitle={t('artistPortal.songs.artworkSubtitle', 'JPG, PNG, WEBP · Tối đa 10 MB')}
                      compact
                    />
                  </Grid>

                  {/* Thumbnail Preview */}
                  {(imageFile || formData.imageUrl || editingSong?.imageUrl) && (
                    <Grid size={{ xs: 4 }}>
                      <Box sx={{ 
                        width: '100%', 
                        height: 90, 
                        borderRadius: 2, 
                        border: '1px solid',
                        borderColor: 'divider',
                        overflow: 'hidden',
                        display: 'grid',
                        placeItems: 'center',
                        bgcolor: 'action.hover',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.08)'
                      }}>
                        <img 
                          src={
                            imageFile 
                              ? URL.createObjectURL(imageFile) 
                              : (formData.imageUrl || editingSong?.imageUrl)
                          } 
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
                  label={t('artistPortal.songs.fieldImageUrlLabel', 'Hoặc dán đường dẫn URL ảnh (Image URL)')}
                  placeholder="https://example.com/artwork.jpg"
                  value={formData.imageUrl || ''}
                  onChange={(e) => setFormData((prev) => ({ ...prev, imageUrl: e.target.value }))}
                  InputProps={{
                    sx: { borderRadius: 2.5 }
                  }}
                  sx={{ mt: 2 }}
                  helperText={t('artistPortal.songs.fieldImageUrlHelper', 'Dán trực tiếp link ảnh trực tuyến (nếu không upload file từ máy).')}
                />
              </Box>
            </Stack>
          )}
        </DialogContent>
        
        <DialogActions sx={{ 
          p: 2.5, 
          borderTop: '1px solid', 
          borderColor: 'divider', 
          position: 'sticky', 
          bottom: 0, 
          bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(22, 22, 42, 0.85)' : 'rgba(255, 255, 255, 0.85)',
          backdropFilter: 'blur(8px)',
          zIndex: 10,
          gap: 1.5
        }}>
          <Button 
            onClick={() => setCreateDialogOpen(false)} 
            disabled={createLoading}
            variant="outlined"
            sx={{ 
              borderRadius: 3, 
              px: 3, 
              py: 1, 
              textTransform: 'none', 
              fontWeight: 700 
            }}
          >
            {t('artistPortal.songs.cancel', 'Hủy')}
          </Button>
          <Button 
            onClick={handleCreateSong} 
            disabled={createLoading}
            variant="contained"
            sx={{ 
              borderRadius: 3, 
              px: 4, 
              py: 1, 
              textTransform: 'none', 
              fontWeight: 800,
              bgcolor: '#6c63ff',
              '&:hover': { bgcolor: '#534bae' }
            }}
          >
            {createLoading ? <CircularProgress size={24} color="inherit" /> : editingSong ? t('artistPortal.songs.saveChanges', 'Lưu thay đổi') : t('artistPortal.songs.upload', 'Tải lên')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog
        open={deleteDialog.open}
        onClose={() => !deleteLoading && setDeleteDialog({ open: false, song: null })}
        PaperProps={{ sx: { borderRadius: 3, minWidth: { xs: '90%', sm: 400 } } }}
      >
        <DialogTitle sx={{ fontWeight: 800, pb: 1, color: 'error.main' }}>{t('artistPortal.songs.deleteDialogTitle', 'Xác nhận xóa bản nhạc')}</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontWeight: 500 }}>
            {t('artistPortal.songs.deleteDialogBodyPrefix', 'Bạn có chắc chắn muốn xóa vĩnh viễn bài hát')} <b>{deleteDialog.song?.title}</b>{t('artistPortal.songs.deleteDialogBodySuffix', '? Tác phẩm này sẽ không còn hiển thị trên các bảng xếp hạng và playlist cá nhân của người dùng. Hành động này không thể phục hồi.')}
          </DialogContentText>
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button
            onClick={() => setDeleteDialog({ open: false, song: null })}
            disabled={deleteLoading}
            sx={{ borderRadius: 3, fontWeight: 700, px: 2 }}
          >
            {t('artistPortal.songs.cancelDelete', 'Hủy bỏ')}
          </Button>
          <Button
            onClick={handleDelete}
            color="error"
            variant="contained"
            disabled={deleteLoading}
            sx={{ 
              borderRadius: 3, 
              fontWeight: 800, 
              px: 3,
              boxShadow: '0 4px 14px rgba(211, 47, 47, 0.25)'
            }}
          >
            {deleteLoading ? <CircularProgress size={20} color="inherit" /> : t('artistPortal.songs.confirmDelete', 'Xóa vĩnh viễn')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* 📝 Artist Lyrics & LRC Management Dialog */}
      <ArtistLyricsDialog
        open={lyricsDialog.open}
        song={lyricsDialog.song}
        onClose={() => setLyricsDialog({ open: false, song: null })}
        onUpdated={() => fetchSongs(true)}
      />

      {/* 🎬 Add MV Dialog */}
      <Dialog
        open={mvDialogOpen}
        onClose={() => !mvLoading && setMvDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 3 } }}
      >
        <form onSubmit={handleCreateMv}>
          <DialogTitle sx={{ fontWeight: 800 }}>{t('artistPortal.songs.mvDialogTitle', 'Thêm MV (YouTube)')}</DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              <TextField
                label={t('artistPortal.songs.mvTitleLabel', 'Tên MV')}
                required
                fullWidth
                value={mvForm.title}
                onChange={(e) => setMvForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder={t('artistPortal.songs.mvTitlePlaceholder', 'VD: Chìm Sâu (Official MV)')}
              />
              <TextField
                label={t('artistPortal.songs.mvYoutubeLabel', 'Link hoặc ID YouTube')}
                required
                fullWidth
                value={mvForm.youtubeUrl}
                onChange={(e) => setMvForm((prev) => ({ ...prev, youtubeUrl: e.target.value }))}
                placeholder={t('artistPortal.songs.mvYoutubePlaceholder', 'https://www.youtube.com/watch?v=... hoặc https://youtu.be/...')}
              />
              <TextField
                select
                label={t('artistPortal.songs.mvSongLabel', 'Gắn với bài hát (tùy chọn)')}
                fullWidth
                value={mvForm.songId}
                onChange={(e) => setMvForm((prev) => ({ ...prev, songId: e.target.value }))}
              >
                <MenuItem value="">{t('artistPortal.songs.mvNoSong', 'Không gắn bài hát')}</MenuItem>
                {songs.map((s) => (
                  <MenuItem key={s._id} value={s._id}>
                    {s.title}
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions sx={{ p: 2.5 }}>
            <Button onClick={() => setMvDialogOpen(false)} disabled={mvLoading}>
              {t('artistPortal.songs.cancel', 'Hủy')}
            </Button>
            <Button type="submit" variant="contained" disabled={mvLoading}>
              {mvLoading ? <CircularProgress size={20} color="inherit" /> : t('artistPortal.songs.saveMv', 'Lưu MV')}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </ArtistLayout>
  );
}

export default ArtistSong;
