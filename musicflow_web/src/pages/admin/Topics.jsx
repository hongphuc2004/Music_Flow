import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  Box,
  Paper,
  Typography,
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
  Grid,
  Stack,
  Card,
  CardContent,
  CardMedia,
  Tooltip,
  Divider,
} from '@mui/material';
import {
  Search as SearchIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Add as AddIcon,
  Refresh as RefreshIcon,
  Category as CategoryIcon,
  CloudUpload as CloudUploadIcon,
  LibraryMusicRounded as TracksIcon,
  FeaturedPlayListRounded as TopicIcon,
} from '@mui/icons-material';
import { Layout } from '../../components/Layout';
import { topicsApi } from '../../services/admin.service';
import useAppToast from '../../components/common/js/useAppToast';
import SongPickerDialog from '../../components/common/ui/admin/SongPickerDialog';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import { useLanguage } from '../../context/LanguageContext';

function Topics() {
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const [topics, setTopics] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(12); // Grid layout usually looks better with multiples of 3/4
  const [total, setTotal] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchTimeout, setSearchTimeout] = useState(null);
  const [deleteDialog, setDeleteDialog] = useState({ open: false, topic: null });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [editDialog, setEditDialog] = useState({ open: false, topic: null });
  const [formData, setFormData] = useState({ name: '', description: '', avatarUrl: '', songs: [] });
  const [avatarFile, setAvatarFile] = useState(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [formLoading, setFormLoading] = useState(false);
  const fileInputRef = useRef(null);
  
  // Song picker state
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [topicSongs, setTopicSongs] = useState([]);

  const fetchTopics = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoading(true);
      const response = await topicsApi.getAll({
        page: page + 1,
        limit: rowsPerPage,
        search: searchQuery,
      });
      setTopics(response.data.topics);
      setTotal(response.data.pagination.total);
      setError(null);
    } catch {
      setError('Failed to load topics. Make sure the backend is running.');
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, [page, rowsPerPage, searchQuery]);

  useEffect(() => {
    fetchTopics();
  }, [fetchTopics]);

  // Derived calculations
  const stats = useMemo(() => {
    const totalTopics = total;
    const totalSongsInTopics = topics.reduce((sum, t) => sum + (t.songCount || 0), 0);
    return { totalTopics, totalSongsInTopics };
  }, [topics, total]);

  const handleChangePage = (event, newPage) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleSearchChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
    
    if (searchTimeout) clearTimeout(searchTimeout);
    setSearchTimeout(setTimeout(() => {
      setPage(0);
    }, 500));
  };

  const handleDelete = async () => {
    if (!deleteDialog.topic) return;
    
    try {
      const deletedId = deleteDialog.topic._id;
      setDeleteLoading(true);
      await topicsApi.delete(deletedId);
      setDeleteDialog({ open: false, topic: null });
      showToast({ severity: 'success', title: 'Success!', message: 'Topic deleted successfully.' });
      setTopics((prev) => prev.filter((t) => t._id !== deletedId));
      setTotal((prev) => Math.max(0, prev - 1));
      fetchTopics(false);
    } catch {
      const message = 'Failed to delete topic';
      setError(message);
      showToast({ severity: 'error', title: 'Delete failed', message });
    } finally {
      setDeleteLoading(false);
    }
  };

  const openEditDialog = async (topic = null) => {
    if (topic) {
      setFormLoading(true);
      try {
        const res = await topicsApi.getSongsByTopic(topic._id);
        const fetchedSongs = Array.isArray(res.data.songs) ? res.data.songs : [];
        const songIds = fetchedSongs.map((s) => s._id);
        setTopicSongs(fetchedSongs);
        setFormData({
          name: topic.name,
          description: topic.description || '',
          avatarUrl: topic.avatar || '',
          songs: songIds,
        });
        setAvatarPreview(topic.avatar || '');
      } catch {
        setTopicSongs([]);
        setFormData({
          name: topic.name,
          description: topic.description || '',
          avatarUrl: topic.avatar || '',
          songs: [],
        });
        setAvatarPreview(topic.avatar || '');
      } finally {
        setFormLoading(false);
      }
    } else {
      setTopicSongs([]);
      setFormData({ name: '', description: '', avatarUrl: '', songs: [] });
      setAvatarPreview('');
    }
    setAvatarFile(null);
    setEditDialog({ open: true, topic });
  };

  const handleCloseDialog = () => {
    setEditDialog({ open: false, topic: null });
    setAvatarFile(null);
    setAvatarPreview('');
  };

  const handleAvatarChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      setAvatarFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setAvatarPreview(reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = async () => {
    try {
      setFormLoading(true);
      let submitData;
      if (avatarFile) {
        submitData = new FormData();
        submitData.append('name', formData.name);
        submitData.append('description', formData.description);
        submitData.append('avatar', avatarFile);
        submitData.append('songs', JSON.stringify(formData.songs));
      } else if (formData.avatarUrl && formData.avatarUrl.trim()) {
        submitData = new FormData();
        submitData.append('name', formData.name);
        submitData.append('description', formData.description);
        submitData.append('avatarUrl', formData.avatarUrl.trim());
        submitData.append('songs', JSON.stringify(formData.songs));
      } else {
        submitData = new FormData();
        submitData.append('name', formData.name);
        submitData.append('description', formData.description);
        submitData.append('songs', JSON.stringify(formData.songs));
      }
      if (editDialog.topic) {
        await topicsApi.update(editDialog.topic._id, submitData);
        showToast({ severity: 'success', title: 'Success!', message: 'Topic updated successfully.' });
      } else {
        await topicsApi.create(submitData);
        showToast({ severity: 'success', title: 'Success!', message: 'Topic created successfully.' });
      }
      handleCloseDialog();
      fetchTopics();
    } catch {
      const message = 'Failed to save topic';
      setError(message);
      showToast({ severity: 'error', title: 'Save failed', message });
    } finally {
      setFormLoading(false);
    }
  };
  
  const handleOpenSongPicker = () => {
    setSongPickerOpen(true);
  };

  return (
    <Layout title="Topics Hub">
      <Stack spacing={3.5}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stack spacing={0.5}>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-1px' }}>
              Topics Studio
            </Typography>
            <Typography variant="body2" color="text.secondary" fontWeight={500}>
              {t('adminPortal.topics.subtitle', 'Phân loại album, thể loại hoặc cảm xúc chủ đạo (Moods, Genres, Topics).')}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => openEditDialog()}
              sx={{
                bgcolor: '#6c63ff',
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: 2,
                px: 3,
                '&:hover': { bgcolor: '#534bae' },
              }}
            >
              {t('adminPortal.topics.addTopicBtn', 'Thêm chủ đề')}
            </Button>
            <IconButton onClick={fetchTopics} disabled={loading} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
              <RefreshIcon />
            </IconButton>
          </Stack>
        </Box>

        {error && (
          <Alert severity="error" variant="filled" onClose={() => setError(null)} sx={{ borderRadius: 2 }}>
            {error}
          </Alert>
        )}

        {/* Derived Stats widgets */}
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(108, 99, 255, 0.08)', color: '#6c63ff' }}>
                <TopicIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>TOTAL TOPICS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.totalTopics}</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(0, 188, 212, 0.08)', color: '#00bcd4' }}>
                <TracksIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>CATEGORIZED SONGS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.totalSongsInTopics} {t('adminPortal.topics.songsUnit', 'bài hát')}</Typography>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Filter Toolbar */}
        <Paper elevation={0} sx={{ p: 2, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
          <TextField
            fullWidth
            size="small"
            placeholder={t('adminPortal.topics.searchPlaceholder', 'Tìm kiếm chủ đề theo tên gọi...')}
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
                bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : '#f8fafc',
              }
            }}
          />
        </Paper>

        {/* Visual Card Grid (Spotify style) */}
        {loading ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', p: 8, gap: 2 }}>
            <CircularProgress size={36} sx={{ color: '#6c63ff' }} />
            <Typography variant="body2" color="text.secondary" fontWeight={600}>{t('adminPortal.topics.loadingTopics', 'Đang tải kho chủ đề...')}</Typography>
          </Box>
        ) : topics.length === 0 ? (
          <Paper sx={{ p: 8, textAlign: 'center', border: '1px dashed', borderColor: 'divider', borderRadius: 2 }}>
            <CategoryIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1.5 }} />
            <Typography variant="subtitle1" fontWeight={700} color="text.secondary">{t('adminPortal.topics.emptyTitle', 'Không tìm thấy chủ đề nào')}</Typography>
            <Typography variant="body2" color="text.disabled">{t('adminPortal.topics.emptySubtitle', 'Tạo một chủ đề mới để bắt đầu phân loại bộ sưu tập âm nhạc của bạn.')}</Typography>
          </Paper>
        ) : (
          <Box>
            <Grid container spacing={3}>
              {topics.map((topic) => (
                <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3 }} key={topic._id}>
                  <Card 
                    elevation={0}
                    onClick={() => openEditDialog(topic)}
                    sx={{ 
                      borderRadius: 2, 
                      border: '1px solid', 
                      borderColor: 'divider', 
                      height: 350,
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      position: 'relative',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.01)',
                      cursor: 'pointer',
                      transform: 'translateY(0)',
                      '&:hover': {
                        transform: 'translateY(-6px)',
                        boxShadow: '0 12px 28px rgba(108,99,255,0.08)',
                        borderColor: 'primary.main',
                        '& .topic-cover': { transform: 'scale(1.05)' },
                        '& .topic-actions-hover': { opacity: 1, transform: 'scale(1)' },
                      },
                      transition: 'all 0.25s ease'
                    }}
                  >
                    {/* Header Image Cover */}
                    <Box sx={{ position: 'relative', flexGrow: 1, overflow: 'hidden', bgcolor: 'action.hover' }}>
                      {topic.avatar ? (
                        <CardMedia
                          component="img"
                          className="topic-cover"
                          image={topic.avatar}
                          alt={topic.name}
                          sx={{
                            height: '100%',
                            width: '100%',
                            objectFit: 'cover',
                            transition: 'transform 0.25s ease',
                          }}
                        />
                      ) : (
                        <Box 
                          className="topic-cover"
                          sx={{ 
                            height: '100%', 
                            width: '100%',
                            background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', 
                            display: 'grid', 
                            placeItems: 'center', 
                            color: '#fff',
                            transition: 'transform 0.25s ease',
                          }}
                        >
                          <CategoryIcon sx={{ fontSize: 50 }} />
                        </Box>
                      )}
                    </Box>

                    {/* Card Content - White Bottom */}
                    <CardContent sx={{ p: 2, bgcolor: 'background.paper', borderTop: '1px solid', borderColor: 'divider' }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ overflow: 'hidden', flexGrow: 1 }}>
                          <Chip
                            icon={<TracksIcon style={{ fontSize: 13 }} />}
                            label={`${topic.songCount || 0} tracks`}
                            size="small"
                            color="primary"
                            variant="outlined"
                            sx={{ fontWeight: 700, borderRadius: 2, flexShrink: 0 }}
                          />
                          <Typography 
                            variant="subtitle1" 
                            fontWeight={800} 
                            sx={{ 
                              lineHeight: 1.3,
                              color: 'text.primary',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}
                          >
                            {topic.name}
                          </Typography>
                        </Stack>
                        
                        {/* Hover/Touch Actions */}
                        <Box 
                          className="topic-actions-hover"
                          sx={{ 
                            opacity: { xs: 1, md: 0 }, 
                            transform: { xs: 'none', md: 'scale(0.85)' },
                            transition: 'opacity 0.2s cubic-bezier(0.4, 0, 0.2, 1), transform 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                            display: 'flex',
                            gap: 1,
                            flexShrink: 0
                          }}
                        >
                          <Tooltip title={t('adminPortal.topics.editTopicTooltip', 'Hiệu chỉnh chủ đề')} arrow>
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                openEditDialog(topic);
                              }}
                              sx={{ 
                                color: 'primary.main', 
                                bgcolor: 'rgba(108, 99, 255, 0.08)',
                                border: '1px solid',
                                borderColor: 'rgba(108, 99, 255, 0.15)',
                                p: 0.75,
                                '&:hover': { 
                                  bgcolor: 'primary.main', 
                                  color: '#fff',
                                  borderColor: 'primary.main',
                                } 
                              }}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title={t('adminPortal.topics.deleteTopicTooltip', 'Xóa chủ đề')} arrow>
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteDialog({ open: true, topic });
                              }}
                              sx={{ 
                                color: 'error.main', 
                                bgcolor: 'rgba(239, 68, 68, 0.08)',
                                border: '1px solid',
                                borderColor: 'rgba(239, 68, 68, 0.15)',
                                p: 0.75,
                                '&:hover': { 
                                  bgcolor: 'error.main', 
                                  color: '#fff',
                                  borderColor: 'error.main',
                                } 
                              }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      </Stack>
                    </CardContent>
                  </Card>
                </Grid>
              ))}
            </Grid>

            {/* Pagination Controls */}
            {topics.length > 0 && (
              <Box sx={{ mt: 4 }}>
                <EnhancedPagination
                  count={total}
                  page={page}
                  rowsPerPage={rowsPerPage}
                  onPageChange={handleChangePage}
                  onRowsPerPageChange={handleChangeRowsPerPage}
                  rowsPerPageOptions={[6, 12, 24, 48]}
                  itemLabel="chủ đề"
                />
              </Box>
            )}
          </Box>
        )}
      </Stack>

      {/* Edit/Create Dialog */}
      <Dialog 
        open={editDialog.open} 
        onClose={handleCloseDialog}
        maxWidth="sm"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5, overflow: 'hidden' } }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', p: 3.5, color: '#fff' }}>
          <Typography variant="h5" fontWeight={900}>
            {editDialog.topic ? t('adminPortal.topics.editDialogTitle', 'Hiệu chỉnh Chủ đề') : t('adminPortal.topics.createDialogTitle', 'Tạo Chủ đề mới')}
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.85, mt: 0.5 }}>
            {t('adminPortal.topics.dialogSubtitle', 'Thiết lập danh mục nhạc phân phối theo chủ đề hoặc định dạng thể loại.')}
          </Typography>
        </Box>
        
        <DialogContent sx={{ p: 4, pt: 3.5 }}>
          <Grid container spacing={2.5} sx={{ mt: 0.5 }}>
            {/* Cover image preview & file select */}
            <Grid size={{ xs: 12 }}>
              <Stack direction="row" spacing={3} alignItems="center">
                <Avatar
                  src={avatarPreview || formData.avatarUrl}
                  sx={{ width: 90, height: 90, bgcolor: '#6c63ff', borderRadius: 2, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }}
                >
                  <CategoryIcon sx={{ fontSize: 44 }} />
                </Avatar>
                <Stack spacing={1} sx={{ flexGrow: 1 }}>
                  <input
                    type="file"
                    accept="image/*"
                    ref={fileInputRef}
                    onChange={handleAvatarChange}
                    style={{ display: 'none' }}
                  />
                  <Button
                    variant="outlined"
                    startIcon={<CloudUploadIcon />}
                    onClick={() => fileInputRef.current.click()}
                    sx={{ borderColor: '#6c63ff', color: '#6c63ff', borderRadius: 1.5, textTransform: 'none', fontWeight: 700 }}
                  >
                    {t('adminPortal.topics.chooseCoverBtn', 'Chọn file ảnh bìa')}
                  </Button>
                  {avatarFile && (
                    <Typography variant="caption" color="success.main" fontWeight={700}>
                      ✓ {avatarFile.name}
                    </Typography>
                  )}
                </Stack>
              </Stack>
            </Grid>

            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label={t('adminPortal.topics.nameLabel', 'Tên chủ đề *')}
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
              <TextField
                fullWidth
                label={t('adminPortal.topics.descriptionLabel', 'Mô tả chi tiết')}
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                multiline
                rows={3}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
            </Grid>

            <Grid size={{ xs: 12 }}>
              <Divider sx={{ my: 1, borderStyle: 'dashed' }} />
              <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="subtitle2" fontWeight={800}>{t('adminPortal.topics.songsInTopic', 'Bài hát thuộc chủ đề')}</Typography>
                  <Typography variant="caption" color="text.secondary">{t('adminPortal.topics.songsInTopicDesc', 'Quản lý danh sách nhạc trực thuộc chủ đề này.')}</Typography>
                </Box>
                <Chip label={t('adminPortal.topics.selectedSongsCount', { count: formData.songs.length, defaultValue: 'Đã chọn {{count}} bài hát' })} size="small" color="primary" sx={{ fontWeight: 700, borderRadius: 1 }} />
              </Stack>
              <Button 
                variant="outlined" 
                onClick={handleOpenSongPicker} 
                sx={{ mt: 1.5, borderRadius: 1.5, textTransform: 'none', fontWeight: 700 }}
              >
                {t('adminPortal.topics.chooseSongsBtn', 'Lựa chọn bài hát')}
              </Button>
            </Grid>
          </Grid>
        </DialogContent>

        <DialogActions sx={{ p: 4, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          <Button onClick={handleCloseDialog} disabled={formLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.topics.cancelBtn', 'Hủy bỏ')}
          </Button>
          <Button 
            variant="contained" 
            onClick={handleSave}
            disabled={formLoading || !formData.name}
            sx={{ borderRadius: 1.5, fontWeight: 800, px: 4, bgcolor: '#6c63ff', '&:hover': { bgcolor: '#534bae' } }}
          >
            {formLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.topics.saveBtn', 'Lưu')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Song Picker Dialog */}
      <SongPickerDialog
        open={songPickerOpen}
        onClose={() => setSongPickerOpen(false)}
        selectedSongIds={formData.songs}
        initialSelectedSongs={topicSongs}
        onChangeSelectedIds={(nextIds) =>
          setFormData((prev) => ({ ...prev, songs: nextIds }))
        }
      />

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteDialog.open} onClose={() => setDeleteDialog({ open: false, topic: null })}>
        <DialogTitle sx={{ fontWeight: 800, color: 'error.main' }}>{t('adminPortal.topics.deleteDialogTitle', 'Xác nhận xóa chủ đề')}</DialogTitle>
        <DialogContent>
          {t('adminPortal.topics.deleteConfirmPrefix', 'Bạn có chắc chắn muốn xóa chủ đề')} <b>{deleteDialog.topic?.name}</b>?{' '}
          {t('adminPortal.topics.deleteConfirmNote', 'Các ca khúc thuộc chủ đề này sẽ tạm thời bị gỡ phân loại chủ đề (không bị xóa khỏi hệ thống).')}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialog({ open: false, topic: null })} disabled={deleteLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.topics.cancelShortBtn', 'Hủy')}
          </Button>
          <Button 
            color="error" 
            variant="contained" 
            onClick={handleDelete}
            disabled={deleteLoading}
            sx={{ borderRadius: 1.5, fontWeight: 800 }}
          >
            {deleteLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.topics.confirmDeleteBtn', 'Xác nhận xóa')}
          </Button>
        </DialogActions>
      </Dialog>
    </Layout>
  );
}

export default Topics;
