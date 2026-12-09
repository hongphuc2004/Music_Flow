import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
  Chip,
  TextField,
  InputAdornment,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  CircularProgress,
  Grid,
  Stack,
  Divider,
  Card,
  CardContent,
  Tooltip,
  Switch,
  MenuItem,
  FormControlLabel,
  Checkbox,
  LinearProgress,
  useTheme,
  Avatar,
} from '@mui/material';
import {
  Search as SearchIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Add as AddIcon,
  Refresh as RefreshIcon,
  CampaignRounded as CampaignIcon,
  GraphicEqRounded as AudioIcon,
  ViewCarouselRounded as BannerIcon,
  VisibilityRounded as ImpressionsIcon,
  TouchAppRounded as ClicksIcon,
  TrendingUpRounded as CtrIcon,
  ContentCopyRounded as CloneIcon,
  PlayArrowRounded as PlayIcon,
  PauseRounded as PauseIcon,
  LinkRounded as LinkIcon,
} from '@mui/icons-material';
import { Layout } from '../../components/Layout';
import { adminAdsApi } from '../../services/admin.service';
import api from '../../services/api';
import useAppToast from '../../components/common/js/useAppToast';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import AdCampaignDialog from '../../components/admin/AdCampaignDialog';
import { useLanguage } from '../../context/LanguageContext';

const INITIAL_FORM_DATA = {
  title: '',
  description: '',
  type: 'banner',
  audioUrl: '',
  imageUrl: '',
  targetUrl: '/client/premium',
  duration: 15,
  canSkip: false,
  skipAfterSeconds: 5,
  applicableTiers: ['basic'],
  isActive: true,
  priority: 1,
};

export default function Advertisements() {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const { showToast } = useAppToast();
  const { t } = useLanguage();

  const tiersConfig = useMemo(() => [
    { value: 'basic', label: t('adminPortal.ads.tierFree', 'Gói FREE (Basic)'), color: '#9e9e9e' },
    { value: 'plus', label: t('adminPortal.ads.tierPlus', 'Gói PLUS (20k)'), color: '#00bcd4' },
    { value: 'premium', label: t('adminPortal.ads.tierPremium', 'Gói PREMIUM (50k)'), color: '#6c63ff' },
  ], [t]);

  const [ads, setAds] = useState([]);
  const [stats, setStats] = useState({
    totalAds: 0,
    activeAds: 0,
    audioCount: 0,
    bannerCount: 0,
    totalImpressions: 0,
    totalClicks: 0,
    ctr: 0,
  });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [total, setTotal] = useState(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [orderBy, setOrderBy] = useState('createdAt');
  const [order, setOrder] = useState('desc');

  const handleRequestSort = (property) => {
    const isAsc = orderBy === property && order === 'asc';
    setOrder(isAsc ? 'desc' : 'asc');
    setOrderBy(property);
  };

  // Dialog State
  const [editDialog, setEditDialog] = useState({ open: false, isEdit: false, adId: null });
  const [formData, setFormData] = useState(INITIAL_FORM_DATA);
  const [formLoading, setFormLoading] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const [playingAdId, setPlayingAdId] = useState(null);
  const adAudioRef = useRef(null);


  const sortedAds = useMemo(() => {
    if (!ads || ads.length === 0) return [];
    const comparator = (a, b) => {
      let res = 0;
      switch (orderBy) {
        case 'title':
          res = (a.title || '').localeCompare(b.title || '', 'vi', { sensitivity: 'base' });
          break;
        case 'type':
          res = (a.type || '').localeCompare(b.type || '');
          break;
        case 'targetAudience':
          res = (a.targetAudience || '').localeCompare(b.targetAudience || '');
          break;
        case 'priority':
          res = (Number(a.priority) || 0) - (Number(b.priority) || 0);
          break;
        case 'impressions':
          res = (Number(a.impressionCount) || 0) - (Number(b.impressionCount) || 0);
          break;
        case 'ctr': {
          const ctrA = a.impressionCount > 0 ? a.clickCount / a.impressionCount : 0;
          const ctrB = b.impressionCount > 0 ? b.clickCount / b.impressionCount : 0;
          res = ctrA - ctrB;
          break;
        }
        case 'status':
          res = (Boolean(a.isActive) === Boolean(b.isActive) ? 0 : a.isActive ? 1 : -1);
          break;
        case 'createdAt':
        default:
          res = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
          break;
      }
      return order === 'desc' ? -res : res;
    };
    return [...ads].sort(comparator);
  }, [ads, order, orderBy]);

  // Delete Dialog State
  const [deleteDialog, setDeleteDialog] = useState({ open: false, ad: null });
  const [deleteLoading, setDeleteLoading] = useState(false);

  // File input refs
  const imageInputRef = useRef(null);
  const audioInputRef = useRef(null);

  // Fetch metrics overview
  const fetchStats = useCallback(async () => {
    try {
      const res = await adminAdsApi.getStats();
      if (res.data?.success && res.data?.data) {
        setStats(res.data.data);
      }
    } catch (err) {
      console.warn('Lỗi tải thống kê quảng cáo:', err);
    }
  }, []);

  // Fetch ads list
  const fetchAds = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoading(true);
      const params = {
        page: page + 1,
        limit: rowsPerPage,
        search: searchQuery.trim() || undefined,
        type: typeFilter !== 'all' ? typeFilter : undefined,
        status: statusFilter !== 'all' ? statusFilter : undefined,
      };
      const res = await adminAdsApi.getAll(params);
      if (res.data?.success) {
        setAds(res.data.data || []);
        setTotal(res.data.total || 0);
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.errorTitle', 'Lỗi'),
        message: err.response?.data?.message || t('adminPortal.ads.loadError', 'Không thể tải danh sách quảng cáo.'),
      });
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, [page, rowsPerPage, searchQuery, typeFilter, statusFilter, showToast, t]);

  useEffect(() => {
    fetchStats();
    fetchAds();
  }, [fetchStats, fetchAds]);

  // Handle Quick Toggle Status
  const handleToggleActive = async (ad) => {
    try {
      const res = await adminAdsApi.toggleActive(ad._id);
      if (res.data?.success) {
        showToast({
          severity: 'success',
          title: t('adminPortal.ads.successTitle', 'Thành công'),
          message: res.data.message || t('adminPortal.ads.statusUpdated', 'Đã cập nhật trạng thái quảng cáo.'),
        });
        setAds((prev) =>
          prev.map((item) => (item._id === ad._id ? { ...item, isActive: !item.isActive } : item))
        );
        fetchStats();
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.errorTitle', 'Lỗi'),
        message: err.response?.data?.message || t('adminPortal.ads.statusUpdateFailed', 'Không thể cập nhật trạng thái.'),
      });
    }
  };

  // Open Create Dialog
  const handleOpenCreate = () => {
    setFormData(INITIAL_FORM_DATA);
    setEditDialog({ open: true, isEdit: false, adId: null });
  };

  // Open Edit Dialog
  const handleOpenEdit = (ad) => {
    setFormData({
      title: ad.title || '',
      description: ad.description || '',
      type: ad.type || 'banner',
      audioUrl: ad.audioUrl || '',
      imageUrl: ad.imageUrl || '',
      targetUrl: ad.targetUrl || '/client/premium',
      duration: ad.duration || 15,
      canSkip: Boolean(ad.canSkip),
      skipAfterSeconds: ad.skipAfterSeconds || 5,
      applicableTiers: Array.isArray(ad.applicableTiers) ? ad.applicableTiers : ['basic'],
      isActive: ad.isActive !== undefined ? Boolean(ad.isActive) : true,
      priority: ad.priority || 1,
    });
    setEditDialog({ open: true, isEdit: true, adId: ad._id });
  };

  // Clone Campaign (1-click duplicate)
  const handleCloneAd = (ad) => {
    setFormData({
      title: `${ad.title || 'Chiến dịch'} (Bản sao)`,
      description: ad.description || '',
      type: ad.type || 'banner',
      audioUrl: ad.audioUrl || '',
      imageUrl: ad.imageUrl || '',
      targetUrl: ad.targetUrl || '/client/premium',
      duration: ad.duration || 15,
      canSkip: Boolean(ad.canSkip),
      skipAfterSeconds: ad.skipAfterSeconds || 5,
      applicableTiers: Array.isArray(ad.applicableTiers) ? ad.applicableTiers : ['basic'],
      isActive: false,
      priority: ad.priority || 1,
    });
    setEditDialog({ open: true, isEdit: false, adId: null });
  };

  // Quick audio preview in table
  const handleToggleAudioPreview = (ad) => {
    if (!ad.audioUrl) return;
    if (playingAdId === ad._id) {
      adAudioRef.current?.pause();
      setPlayingAdId(null);
      return;
    }
    if (adAudioRef.current) adAudioRef.current.pause();
    const audio = new Audio(ad.audioUrl);
    adAudioRef.current = audio;
    audio.onended = () => setPlayingAdId(null);
    audio.play().catch(() => setPlayingAdId(null));
    setPlayingAdId(ad._id);
  };

  // Handle Upload Image
  const handleImageFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploadingImage(true);
      const uploadData = new FormData();
      uploadData.append('image', file);
      const res = await api.post('/upload/image', uploadData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setFormData((prev) => ({ ...prev, imageUrl: res.data.url }));
        showToast({ severity: 'success', title: t('adminPortal.ads.uploadImageSuccess', 'Tải ảnh lên thành công!') });
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.uploadImageFailed', 'Tải ảnh thất bại'),
        message: err.response?.data?.message || t('adminPortal.ads.tryAgain', 'Vui lòng thử lại.'),
      });
    } finally {
      setUploadingImage(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  // Handle Upload Audio
  const handleAudioFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setUploadingAudio(true);
      const uploadData = new FormData();
      uploadData.append('audio', file);
      const res = await api.post('/upload/audio', uploadData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data?.url) {
        setFormData((prev) => ({ ...prev, audioUrl: res.data.url }));
        showToast({ severity: 'success', title: t('adminPortal.ads.uploadAudioSuccess', 'Tải file âm thanh thành công!') });
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.uploadAudioFailed', 'Tải audio thất bại'),
        message: err.response?.data?.message || t('adminPortal.ads.checkAudioFormat', 'Vui lòng kiểm tra định dạng mp3/wav.'),
      });
    } finally {
      setUploadingAudio(false);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  // Submit Create or Edit Form
  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      showToast({ severity: 'warning', title: t('adminPortal.ads.missingTitle', 'Vui lòng nhập tiêu đề chiến dịch.') });
      return;
    }
    if (formData.type === 'audio' && !formData.audioUrl.trim()) {
      showToast({ severity: 'warning', title: t('adminPortal.ads.missingAudioUrl', 'Quảng cáo Audio yêu cầu phải có Audio URL.') });
      return;
    }

    try {
      setFormLoading(true);
      if (editDialog.isEdit) {
        await adminAdsApi.update(editDialog.adId, formData);
        showToast({ severity: 'success', title: t('adminPortal.ads.updateSuccess', 'Cập nhật chiến dịch thành công!') });
      } else {
        await adminAdsApi.create(formData);
        showToast({ severity: 'success', title: t('adminPortal.ads.createSuccess', 'Tạo chiến dịch quảng cáo mới thành công!') });
      }
      setEditDialog({ open: false, isEdit: false, adId: null });
      fetchAds();
      fetchStats();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.errorTitle', 'Lỗi'),
        message: err.response?.data?.message || t('adminPortal.ads.saveFailed', 'Không thể lưu quảng cáo.'),
      });
    } finally {
      setFormLoading(false);
    }
  };

  // Handle Delete
  const handleConfirmDelete = async () => {
    if (!deleteDialog.ad) return;
    try {
      const deletedId = deleteDialog.ad._id;
      setDeleteLoading(true);
      await adminAdsApi.delete(deletedId);
      showToast({ severity: 'success', title: t('adminPortal.ads.deleteSuccess', 'Đã xóa chiến dịch quảng cáo.') });
      setDeleteDialog({ open: false, ad: null });
      setAds((prev) => prev.filter((a) => a._id !== deletedId));
      setTotal((prev) => Math.max(0, prev - 1));
      fetchAds(false);
      fetchStats();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.ads.deleteErrorTitle', 'Lỗi xóa'),
        message: err.response?.data?.message || t('adminPortal.ads.deleteFailed', 'Không thể xóa quảng cáo.'),
      });
    } finally {
      setDeleteLoading(false);
    }
  };

  // Toggle applicable tiers helper
  const handleTierToggle = (tierValue) => {
    setFormData((prev) => {
      const exists = prev.applicableTiers.includes(tierValue);
      const nextTiers = exists
        ? prev.applicableTiers.filter((t) => t !== tierValue)
        : [...prev.applicableTiers, tierValue];
      return { ...prev, applicableTiers: nextTiers };
    });
  };

  return (
    <Layout title={t('adminPortal.ads.pageTitle', 'Quản Lý Quảng Cáo')}>
      <Box sx={{ width: '100%', pb: 3 }}>
        {/* Header */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          justifyContent="space-between"
          spacing={2}
          sx={{ mb: 3 }}
        >
          <Box>
            <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 0.5 }}>
              <Box
                sx={{
                  width: 38,
                  height: 38,
                  borderRadius: 1.5,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: 'rgba(108, 99, 255, 0.15)',
                  color: '#6c63ff',
                }}
              >
                <CampaignIcon sx={{ fontSize: 22 }} />
              </Box>
              <Typography variant="h5" sx={{ fontWeight: 800, letterSpacing: -0.5 }}>
                {t('adminPortal.ads.pageTitle', 'Quản Lý Quảng Cáo')}
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('adminPortal.ads.subtitle', 'Kiểm soát chiến dịch Banner & Audio Ads xen kẽ, theo dõi Impressions, Clicks và CTR thực tế.')}
            </Typography>
          </Box>

          <Stack direction="row" spacing={1.5} alignItems="center">
            <Tooltip title={t('adminPortal.ads.refreshTooltip', 'Làm mới dữ liệu')}>
              <IconButton
                onClick={() => {
                  fetchStats();
                  fetchAds();
                }}
                disabled={loading}
                sx={{
                  borderRadius: 1.5,
                  bgcolor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
                }}
              >
                <RefreshIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={handleOpenCreate}
              sx={{
                background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
                color: '#fff',
                fontWeight: 700,
                borderRadius: 1.5,
                px: 2.5,
                py: 0.9,
                textTransform: 'none',
                boxShadow: '0 4px 14px rgba(108, 99, 255, 0.3)',
              }}
            >
              {t('adminPortal.ads.createCampaignBtn', 'Tạo Chiến Dịch')}
            </Button>
          </Stack>
        </Stack>

        {/* ── 4 Thống kê thực tế Cards ── */}
        <Grid container spacing={2.5} sx={{ mb: 3 }}>
          {/* Card 1: Tổng chiến dịch */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card
              sx={{
                borderRadius: 2,
                background: isDark
                  ? 'linear-gradient(135deg, rgba(108, 99, 255, 0.1) 0%, rgba(18, 22, 34, 0.9) 100%)'
                  : 'linear-gradient(135deg, rgba(108, 99, 255, 0.05) 0%, #fff 100%)',
                border: '1px solid',
                borderColor: isDark ? 'rgba(108, 99, 255, 0.22)' : 'rgba(108, 99, 255, 0.16)',
                boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
              }}
            >
              <CardContent sx={{ p: 2.2, '&:last-child': { pb: 2.2 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      {t('adminPortal.ads.statCampaigns', 'Chiến Dịch')}
                    </Typography>
                    <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5, color: '#6c63ff' }}>
                      {stats.totalAds}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('adminPortal.ads.statCampaignsSub', { active: stats.activeAds, audio: stats.audioCount, banner: stats.bannerCount, defaultValue: '{{active}} đang chạy • {{audio}} audio, {{banner}} banner' })}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(108, 99, 255, 0.15)',
                      color: '#6c63ff',
                    }}
                  >
                    <CampaignIcon sx={{ fontSize: 24 }} />
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          {/* Card 2: Lượt xem Impression */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card
              sx={{
                borderRadius: 2,
                background: isDark
                  ? 'linear-gradient(135deg, rgba(0, 188, 212, 0.1) 0%, rgba(18, 22, 34, 0.9) 100%)'
                  : 'linear-gradient(135deg, rgba(0, 188, 212, 0.05) 0%, #fff 100%)',
                border: '1px solid',
                borderColor: isDark ? 'rgba(0, 188, 212, 0.22)' : 'rgba(0, 188, 212, 0.16)',
                boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
              }}
            >
              <CardContent sx={{ p: 2.2, '&:last-child': { pb: 2.2 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      {t('adminPortal.ads.statImpressions', 'Lượt Hiển Thị (Impressions)')}
                    </Typography>
                    <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5, color: '#00bcd4' }}>
                      {stats.totalImpressions.toLocaleString('vi-VN')}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('adminPortal.ads.statImpressionsSub', 'Tracking thực tế từ Client & App')}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(0, 188, 212, 0.15)',
                      color: '#00bcd4',
                    }}
                  >
                    <ImpressionsIcon sx={{ fontSize: 24 }} />
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          {/* Card 3: Lượt Click */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card
              sx={{
                borderRadius: 2,
                background: isDark
                  ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(18, 22, 34, 0.9) 100%)'
                  : 'linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, #fff 100%)',
                border: '1px solid',
                borderColor: isDark ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.16)',
                boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
              }}
            >
              <CardContent sx={{ p: 2.2, '&:last-child': { pb: 2.2 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      {t('adminPortal.ads.statClicks', 'Lượt Tương Tác (Clicks)')}
                    </Typography>
                    <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5, color: '#10b981' }}>
                      {stats.totalClicks.toLocaleString('vi-VN')}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('adminPortal.ads.statClicksSub', 'Lượt bấm vào link chiến dịch')}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(16, 185, 129, 0.15)',
                      color: '#10b981',
                    }}
                  >
                    <ClicksIcon sx={{ fontSize: 24 }} />
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          {/* Card 4: Tỷ lệ CTR */}
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <Card
              sx={{
                borderRadius: 2,
                background: isDark
                  ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(18, 22, 34, 0.9) 100%)'
                  : 'linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, #fff 100%)',
                border: '1px solid',
                borderColor: isDark ? 'rgba(245, 158, 11, 0.22)' : 'rgba(245, 158, 11, 0.16)',
                boxShadow: '0 2px 12px rgba(0,0,0,0.04)',
              }}
            >
              <CardContent sx={{ p: 2.2, '&:last-child': { pb: 2.2 } }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.8 }}>
                      {t('adminPortal.ads.statCtr', 'Tỷ Lệ Nhấp (CTR)')}
                    </Typography>
                    <Typography variant="h4" sx={{ fontWeight: 800, mt: 0.5, color: '#f59e0b' }}>
                      {stats.ctr}%
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {t('adminPortal.ads.statCtrSub', 'Hiệu quả chuyển đổi trung bình')}
                    </Typography>
                  </Box>
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      borderRadius: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(245, 158, 11, 0.15)',
                      color: '#f59e0b',
                    }}
                  >
                    <CtrIcon sx={{ fontSize: 24 }} />
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        {/* ── Filter Bar ── */}
        <Paper
          sx={{
            p: 2,
            mb: 2.5,
            borderRadius: 2,
            bgcolor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#fff',
            border: '1px solid',
            borderColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.07)',
          }}
        >
          <Grid container spacing={2} alignItems="center">
            <Grid size={{ xs: 12, md: 5 }}>
              <TextField
                fullWidth
                size="small"
                placeholder={t('adminPortal.ads.searchPlaceholder', 'Tìm kiếm theo tiêu đề hoặc nội dung...')}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(0);
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ color: 'text.secondary' }} />
                    </InputAdornment>
                  ),
                }}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 1.5,
                  },
                }}
              />
            </Grid>

            <Grid size={{ xs: 6, md: 3.5 }}>
              <TextField
                select
                fullWidth
                size="small"
                label={t('adminPortal.ads.adTypeLabel', 'Loại quảng cáo')}
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(0);
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
              >
                <MenuItem value="all">{t('adminPortal.ads.allFormats', 'Tất cả định dạng')}</MenuItem>
                <MenuItem value="audio">{t('adminPortal.ads.audioAdOption', 'Audio Ad (Âm thanh xen kẽ)')}</MenuItem>
                <MenuItem value="banner">{t('adminPortal.ads.bannerAdOption', 'Banner Ad (Hiển thị thẻ banner)')}</MenuItem>
              </TextField>
            </Grid>

            <Grid size={{ xs: 6, md: 3.5 }}>
              <TextField
                select
                fullWidth
                size="small"
                label={t('adminPortal.ads.statusLabel', 'Trạng thái')}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(0);
                }}
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
              >
                <MenuItem value="all">{t('adminPortal.ads.allStatuses', 'Tất cả trạng thái')}</MenuItem>
                <MenuItem value="active">{t('adminPortal.ads.statusActiveFilter', 'Đang kích hoạt')}</MenuItem>
                <MenuItem value="inactive">{t('adminPortal.ads.statusInactiveFilter', 'Đã tạm dừng')}</MenuItem>
              </TextField>
            </Grid>
          </Grid>
        </Paper>

        {/* ── Table Danh Sách Quảng Cáo ── */}
        <Paper
          sx={{
            borderRadius: 2,
            overflow: 'hidden',
            border: '1px solid',
            borderColor: isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.07)',
            boxShadow: '0 2px 14px rgba(0,0,0,0.03)',
          }}
        >
          <TableContainer>
            <Table sx={{ minWidth: 800 }}>
              <TableHead sx={{ bgcolor: isDark ? 'rgba(255, 255, 255, 0.02)' : 'rgba(0, 0, 0, 0.02)' }}>
                <TableRow>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'title'}
                      direction={orderBy === 'title' ? order : 'asc'}
                      onClick={() => handleRequestSort('title')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colCampaign', 'Chiến Dịch')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'type'}
                      direction={orderBy === 'type' ? order : 'asc'}
                      onClick={() => handleRequestSort('type')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colFormat', 'Định Dạng')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'targetAudience'}
                      direction={orderBy === 'targetAudience' ? order : 'asc'}
                      onClick={() => handleRequestSort('targetAudience')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colTiers', 'Gói Áp Dụng')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'priority'}
                      direction={orderBy === 'priority' ? order : 'asc'}
                      onClick={() => handleRequestSort('priority')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colPriority', 'Ưu Tiên')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'impressions'}
                      direction={orderBy === 'impressions' ? order : 'asc'}
                      onClick={() => handleRequestSort('impressions')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colImpressionsClicks', 'Hiển Thị / Click')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'ctr'}
                      direction={orderBy === 'ctr' ? order : 'asc'}
                      onClick={() => handleRequestSort('ctr')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      CTR
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ fontWeight: 800, py: 1.6 }}>
                    <TableSortLabel
                      active={orderBy === 'status'}
                      direction={orderBy === 'status' ? order : 'asc'}
                      onClick={() => handleRequestSort('status')}
                      sx={{
                        fontWeight: 800,
                        '&.Mui-active': { color: '#6c63ff' },
                        '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                      }}
                    >
                      {t('adminPortal.ads.colStatus', 'Trạng Thái')}
                    </TableSortLabel>
                  </TableCell>
                  <TableCell align="right" sx={{ fontWeight: 800, py: 1.6 }}>{t('adminPortal.ads.colActions', 'Hành Động')}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                      <CircularProgress size={32} sx={{ color: '#6c63ff' }} />
                    </TableCell>
                  </TableRow>
                ) : sortedAds.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                      <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                        {t('adminPortal.ads.emptyAds', 'Không tìm thấy chiến dịch quảng cáo nào phù hợp.')}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedAds.map((ad) => {
                    const adCtr =
                      ad.impressionCount > 0
                        ? ((ad.clickCount / ad.impressionCount) * 100).toFixed(1)
                        : '0.0';

                    return (
                      <TableRow
                        key={ad._id}
                        hover
                        sx={{
                          '&:last-child td, &:last-child th': { border: 0 },
                          transition: 'background 0.2s ease',
                        }}
                      >
                        {/* Cột Chiến dịch */}
                        <TableCell sx={{ py: 1.8 }}>
                          <Stack direction="row" spacing={1.8} alignItems="center">
                            <Avatar
                              src={ad.imageUrl || undefined}
                              variant="rounded"
                              sx={{
                                width: 44,
                                height: 44,
                                borderRadius: 1.5,
                                bgcolor: ad.type === 'audio' ? 'rgba(108, 99, 255, 0.15)' : 'rgba(0, 188, 212, 0.15)',
                                color: ad.type === 'audio' ? '#6c63ff' : '#00bcd4',
                              }}
                            >
                              {ad.type === 'audio' ? <AudioIcon /> : <BannerIcon />}
                            </Avatar>
                            <Box sx={{ minWidth: 0, maxWidth: 380 }}>
                              <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.primary' }} noWrap>
                                {ad.title}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap display="block">
                                {ad.description || t('adminPortal.ads.noDescription', 'Không có mô tả')}
                              </Typography>
                              {ad.targetUrl && (
                                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.3 }}>
                                  <LinkIcon sx={{ fontSize: 13, color: 'text.disabled' }} />
                                  <Typography variant="caption" sx={{ color: '#6c63ff', fontSize: 11.5 }} noWrap>
                                    {ad.targetUrl}
                                  </Typography>
                                </Stack>
                              )}
                            </Box>
                          </Stack>
                        </TableCell>

                        {/* Cột Định dạng */}
                        <TableCell sx={{ py: 1.8 }}>
                          <Stack spacing={0.5} alignItems="flex-start">
                            <Chip
                              size="small"
                              icon={ad.type === 'audio' ? <AudioIcon sx={{ fontSize: 14 }} /> : <BannerIcon sx={{ fontSize: 14 }} />}
                              label={ad.type === 'audio' ? 'Audio Ad' : 'Banner Ad'}
                              sx={{
                                fontWeight: 700,
                                fontSize: 11,
                                borderRadius: 1,
                                bgcolor: ad.type === 'audio' ? 'rgba(108, 99, 255, 0.12)' : 'rgba(0, 188, 212, 0.12)',
                                color: ad.type === 'audio' ? '#6c63ff' : '#00bcd4',
                              }}
                            />
                            {ad.type === 'audio' && (
                              <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: 11 }}>
                                {ad.duration || 15}s {ad.canSkip ? t('adminPortal.ads.skipAfterLabel', { seconds: ad.skipAfterSeconds, defaultValue: '• Bỏ qua sau {{seconds}}s' }) : t('adminPortal.ads.noSkipLabel', '• Không skip')}
                              </Typography>
                            )}
                          </Stack>
                        </TableCell>

                        {/* Cột Gói áp dụng */}
                        <TableCell sx={{ py: 1.8 }}>
                          <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ maxWidth: 180 }}>
                            {(ad.applicableTiers || ['basic']).map((tier) => {
                              const config = tiersConfig.find((item) => item.value === tier);
                              return (
                                <Chip
                                  key={tier}
                                  size="small"
                                  label={tier.toUpperCase()}
                                  sx={{
                                    height: 20,
                                    fontSize: 9.5,
                                    fontWeight: 800,
                                    borderRadius: 1,
                                    bgcolor: config ? `${config.color}20` : 'rgba(255,255,255,0.08)',
                                    color: config?.color || 'text.secondary',
                                  }}
                                />
                              );
                            })}
                          </Stack>
                        </TableCell>

                        {/* Cột Độ ưu tiên */}
                        <TableCell sx={{ py: 1.8 }}>
                          <Typography variant="body2" sx={{ fontWeight: 700, color: 'text.secondary' }}>
                            #{ad.priority || 1}
                          </Typography>
                        </TableCell>

                        {/* Cột Hiển thị / Click */}
                        <TableCell sx={{ py: 1.8 }}>
                          <Typography variant="body2" sx={{ fontWeight: 700 }}>
                            {(ad.impressionCount || 0).toLocaleString()} <Typography component="span" variant="caption" color="text.secondary">views</Typography>
                          </Typography>
                          <Typography variant="caption" sx={{ color: '#10b981', fontWeight: 600 }}>
                            {(ad.clickCount || 0).toLocaleString()} clicks
                          </Typography>
                        </TableCell>

                        {/* Cột CTR */}
                        <TableCell sx={{ py: 1.8, minWidth: 110 }}>
                          <Stack spacing={0.5}>
                            <Chip
                              size="small"
                              label={`${adCtr}%`}
                              sx={{
                                width: 'fit-content',
                                fontWeight: 800,
                                fontSize: 11,
                                borderRadius: 1,
                                bgcolor: Number(adCtr) > 5 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                color: Number(adCtr) > 5 ? '#10b981' : '#f59e0b',
                              }}
                            />
                            <LinearProgress
                              variant="determinate"
                              value={Math.min(100, Number(adCtr) * 10)}
                              sx={{
                                height: 4,
                                borderRadius: 99,
                                bgcolor: 'rgba(255,255,255,0.08)',
                                '& .MuiLinearProgress-bar': {
                                  bgcolor: Number(adCtr) > 5 ? '#10b981' : '#f59e0b',
                                },
                              }}
                            />
                          </Stack>
                        </TableCell>

                        {/* Cột Trạng thái */}
                        <TableCell sx={{ py: 1.8 }}>
                          <FormControlLabel
                            control={
                              <Switch
                                size="small"
                                checked={Boolean(ad.isActive)}
                                onChange={() => handleToggleActive(ad)}
                                color="primary"
                              />
                            }
                            label={
                              <Typography variant="caption" sx={{ fontWeight: 700, color: ad.isActive ? '#10b981' : 'text.disabled' }}>
                                {ad.isActive ? t('adminPortal.ads.statusRunning', 'Đang chạy') : t('adminPortal.ads.statusPaused', 'Tạm dừng')}
                              </Typography>
                            }
                          />
                        </TableCell>

                        {/* Cột Hành động */}
                        <TableCell align="right" sx={{ py: 1.8 }}>
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            {ad.type === 'audio' && ad.audioUrl && (
                              <Tooltip title={playingAdId === ad._id ? 'Dừng nghe thử' : 'Nghe thử Audio Ad'}>
                                <IconButton
                                  size="small"
                                  onClick={() => handleToggleAudioPreview(ad)}
                                  sx={{ color: '#00bcd4', borderRadius: 1 }}
                                >
                                  {playingAdId === ad._id ? <PauseIcon fontSize="small" /> : <PlayIcon fontSize="small" />}
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title="Nhân bản chiến dịch">
                              <IconButton
                                size="small"
                                onClick={() => handleCloneAd(ad)}
                                sx={{ color: 'text.secondary', borderRadius: 1 }}
                              >
                                <CloneIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.ads.editTooltip', 'Chỉnh sửa')}>
                              <IconButton
                                size="small"
                                onClick={() => handleOpenEdit(ad)}
                                sx={{ color: '#6c63ff', borderRadius: 1 }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.ads.deleteTooltip', 'Xóa')}>
                              <IconButton
                                size="small"
                                onClick={() => setDeleteDialog({ open: true, ad })}
                                sx={{ color: 'error.main', borderRadius: 1 }}
                              >
                                <DeleteIcon fontSize="small" />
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

          <EnhancedPagination
            count={total}
            page={page}
            rowsPerPage={rowsPerPage}
            onPageChange={(e, newPage) => setPage(newPage)}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50]}
            itemLabel="quảng cáo"
          />
        </Paper>

        {/* ── Dialog Thêm / Sửa Chiến Dịch ── */}
        <AdCampaignDialog
          open={editDialog.open}
          isEdit={editDialog.isEdit}
          formData={formData}
          setFormData={setFormData}
          formLoading={formLoading}
          uploadingImage={uploadingImage}
          uploadingAudio={uploadingAudio}
          imageInputRef={imageInputRef}
          audioInputRef={audioInputRef}
          tiersConfig={tiersConfig}
          onImageFileChange={handleImageFileChange}
          onAudioFileChange={handleAudioFileChange}
          onTierToggle={handleTierToggle}
          onClose={() => setEditDialog({ open: false, isEdit: false, adId: null })}
          onSubmit={handleSubmitForm}
        />

        {/* ── Dialog Xác Nhận Xóa ── */}
        <Dialog
          open={deleteDialog.open}
          onClose={() => !deleteLoading && setDeleteDialog({ open: false, ad: null })}
          PaperProps={{ sx: { borderRadius: 2, p: 1 } }}
        >
          <DialogTitle sx={{ fontWeight: 800 }}>{t('adminPortal.ads.deleteDialogTitle', 'Xác nhận xóa chiến dịch quảng cáo?')}</DialogTitle>
          <DialogContent>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {t('adminPortal.ads.deleteConfirmPrefix', 'Bạn có chắc chắn muốn xóa chiến dịch')} <strong>"{deleteDialog.ad?.title}"</strong>?{' '}
              {t('adminPortal.ads.deleteConfirmNote', 'Lịch sử thống kê impressions và clicks của chiến dịch này sẽ bị xóa khỏi hệ thống.')}
            </Typography>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button
              onClick={() => setDeleteDialog({ open: false, ad: null })}
              disabled={deleteLoading}
              sx={{ textTransform: 'none', borderRadius: 1.5 }}
            >
              {t('adminPortal.ads.cancelBtn', 'Hủy')}
            </Button>
            <Button
              onClick={handleConfirmDelete}
              variant="contained"
              color="error"
              disabled={deleteLoading}
              sx={{ textTransform: 'none', borderRadius: 1.5 }}
            >
              {deleteLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.ads.confirmDeleteBtn', 'Xác nhận xóa')}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </Layout>
  );
}
