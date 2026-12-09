import { useState, useEffect, useCallback } from 'react';
import {
  Grid,
  Paper,
  Typography,
  Box,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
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
  Alert,
  Stack,
  Tooltip,
  Tabs,
  Tab,
  Switch,
  FormControlLabel,
} from '@mui/material';
import {
  WorkspacePremiumRounded as PremiumIcon,
  TrendingUpRounded as RevenueIcon,
  CheckCircleRounded as SuccessIcon,
  ErrorOutlineRounded as ErrorIcon,
  HourglassEmptyRounded as PendingIcon,
  CancelRounded as CancelledIcon,
  AddRounded as AddIcon,
  EditRounded as EditIcon,
  DeleteRounded as DeleteIcon,
  RefreshRounded as RefreshIcon,
  SearchRounded as SearchIcon,
  PaymentRounded as PaymentIcon,
  CalendarMonthRounded as CalendarIcon,
} from '@mui/icons-material';
import { Layout } from '../../components/Layout';
import { adminPremiumApi } from '../../services/admin.service';
import useAppToast from '../../components/common/js/useAppToast';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import { useLanguage } from '../../context/LanguageContext';

const emptyPlanForm = {
  name: '',
  price: '',
  durationInDays: '',
  description: '',
  isActive: true,
};

function Premium() {
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState(0);
  const [loadingStats, setLoadingStats] = useState(true);
  const [stats, setStats] = useState({
    totalRevenue: 0,
    successCount: 0,
    failedCount: 0,
    pendingCount: 0,
    cancelledCount: 0,
    activePremiumUsers: 0,
  });

  // Plans State
  const [plans, setPlans] = useState([]);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [planForm, setPlanForm] = useState(emptyPlanForm);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [editingPlanId, setEditingPlanId] = useState(null);
  const [submittingPlan, setSubmittingPlan] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const [deletingPlan, setDeletingPlan] = useState(false);

  // Transactions State
  const [transactions, setTransactions] = useState([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txPage, setTxPage] = useState(0);
  const [txRowsPerPage, setTxRowsPerPage] = useState(10);
  const [txSearch, setTxSearch] = useState('');
  const [txStatus, setTxStatus] = useState('');
  const [loadingTxs, setLoadingTxs] = useState(false);

  // Subscriptions State
  const [subscriptions, setSubscriptions] = useState([]);
  const [subTotal, setSubTotal] = useState(0);
  const [subPage, setSubPage] = useState(0);
  const [subRowsPerPage, setSubRowsPerPage] = useState(10);
  const [subSearch, setSubSearch] = useState('');
  const [subStatus, setSubStatus] = useState('');
  const [loadingSubs, setLoadingSubs] = useState(false);

  // Fetch Statistics
  const fetchStats = useCallback(async () => {
    try {
      setLoadingStats(true);
      const res = await adminPremiumApi.getStats();
      setStats(res.data?.data || {
        totalRevenue: 0,
        successCount: 0,
        failedCount: 0,
        pendingCount: 0,
        cancelledCount: 0,
        activePremiumUsers: 0,
      });
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.statsErrorTitle', 'Lỗi tải thống kê'),
        message: err.response?.data?.message || t('adminPortal.premium.statsErrorMsg', 'Không thể tải thống kê Premium.'),
      });
    } finally {
      setLoadingStats(false);
    }
  }, [showToast, t]);

  // Fetch Plans
  const fetchPlans = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoadingPlans(true);
      const res = await adminPremiumApi.getPlans();
      setPlans(res.data?.data || []);
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.plansErrorTitle', 'Lỗi tải gói cước'),
        message: err.response?.data?.message || t('adminPortal.premium.plansErrorMsg', 'Không thể tải danh sách gói cước.'),
      });
    } finally {
      if (showSkeleton) setLoadingPlans(false);
    }
  }, [showToast, t]);

  // Fetch Transactions
  const fetchTransactions = useCallback(async () => {
    try {
      setLoadingTxs(true);
      const params = {
        page: txPage + 1,
        limit: txRowsPerPage,
        search: txSearch,
        status: txStatus,
      };
      const res = await adminPremiumApi.getTransactions(params);
      setTransactions(res.data?.data || []);
      setTxTotal(res.data?.total || 0);
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.txErrorTitle', 'Lỗi tải giao dịch'),
        message: err.response?.data?.message || t('adminPortal.premium.txErrorMsg', 'Không thể tải danh sách giao dịch.'),
      });
    } finally {
      setLoadingTxs(false);
    }
  }, [txPage, txRowsPerPage, txSearch, txStatus, showToast, t]);

  // Fetch Subscriptions
  const fetchSubscriptions = useCallback(async () => {
    try {
      setLoadingSubs(true);
      const params = {
        page: subPage + 1,
        limit: subRowsPerPage,
        search: subSearch,
        status: subStatus,
      };
      const res = await adminPremiumApi.getSubscriptions(params);
      setSubscriptions(res.data?.data || []);
      setSubTotal(res.data?.total || 0);
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.subsErrorTitle', 'Lỗi tải Subscriptions'),
        message: err.response?.data?.message || t('adminPortal.premium.subsErrorMsg', 'Không thể tải danh sách đăng ký.'),
      });
    } finally {
      setLoadingSubs(false);
    }
  }, [subPage, subRowsPerPage, subSearch, subStatus, showToast, t]);

  // Initial Load
  useEffect(() => {
    fetchStats();
    fetchPlans();
  }, [fetchStats, fetchPlans]);

  // Sync Tabs data
  useEffect(() => {
    if (activeTab === 1) {
      fetchTransactions();
    } else if (activeTab === 2) {
      fetchSubscriptions();
    }
  }, [activeTab, fetchTransactions, fetchSubscriptions]);

  // Tab change
  const handleTabChange = (event, newValue) => {
    setActiveTab(newValue);
  };

  // Open plan creation dialog
  const handleOpenCreatePlan = () => {
    setPlanForm(emptyPlanForm);
    setEditingPlanId(null);
    setPlanDialogOpen(true);
  };

  // Open plan edit dialog
  const handleOpenEditPlan = (plan) => {
    setPlanForm({
      name: plan.name,
      price: plan.price,
      durationInDays: plan.durationInDays,
      description: plan.description.join(', '),
      isActive: plan.isActive,
    });
    setEditingPlanId(plan._id);
    setPlanDialogOpen(true);
  };

  // Submit plan (Create or Update)
  const handleSubmitPlan = async (e) => {
    e.preventDefault();
    if (!planForm.name || !planForm.price || !planForm.durationInDays) {
      showToast({ severity: 'warning', message: t('adminPortal.premium.missingPlanFields', 'Vui lòng điền đầy đủ các thông tin bắt buộc.') });
      return;
    }

    try {
      setSubmittingPlan(true);
      const payload = {
        ...planForm,
        price: Number(planForm.price),
        durationInDays: Number(planForm.durationInDays),
      };

      if (editingPlanId) {
        await adminPremiumApi.updatePlan(editingPlanId, payload);
        showToast({ severity: 'success', message: t('adminPortal.premium.planUpdated', 'Cập nhật gói cước thành công.') });
      } else {
        await adminPremiumApi.createPlan(payload);
        showToast({ severity: 'success', message: t('adminPortal.premium.planCreated', 'Tạo gói cước mới thành công.') });
      }

      setPlanDialogOpen(false);
      setPlanForm(emptyPlanForm);
      fetchPlans();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.actionFailedTitle', 'Thao tác thất bại'),
        message: err.response?.data?.message || t('adminPortal.premium.planSaveError', 'Có lỗi xảy ra khi lưu gói cước.'),
      });
    } finally {
      setSubmittingPlan(false);
    }
  };

  // Open delete plan confirmation dialog
  const handleOpenDeletePlan = (plan) => {
    setSelectedPlan(plan);
    setDeleteDialogOpen(true);
  };

  // Delete plan API trigger
  const handleDeletePlan = async () => {
    if (!selectedPlan) return;
    try {
      const deletedId = selectedPlan._id;
      setDeletingPlan(true);
      const res = await adminPremiumApi.deletePlan(deletedId);
      showToast({
        severity: 'success',
        title: t('adminPortal.premium.successTitle', 'Thành công'),
        message: res.data?.message || t('adminPortal.premium.planDeleted', 'Đã xóa gói cước.'),
      });
      setDeleteDialogOpen(false);
      setSelectedPlan(null);
      setPlans((prev) => prev.filter((p) => p._id !== deletedId));
      fetchPlans(false);
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('adminPortal.premium.deleteFailedTitle', 'Xóa thất bại'),
        message: err.response?.data?.message || t('adminPortal.premium.planDeleteError', 'Có lỗi xảy ra khi xóa gói cước.'),
      });
    } finally {
      setDeletingPlan(false);
    }
  };

  // Pagination & Filtering Search triggers
  const handleTxSearchChange = (e) => {
    setTxSearch(e.target.value);
    setTxPage(0);
  };

  const handleTxStatusChange = (status) => {
    setTxStatus(status);
    setTxPage(0);
  };

  const handleSubSearchChange = (e) => {
    setSubSearch(e.target.value);
    setSubPage(0);
  };

  const handleSubStatusChange = (status) => {
    setSubStatus(status);
    setSubPage(0);
  };

  const refreshActiveTab = () => {
    fetchStats();
    if (activeTab === 0) {
      fetchPlans();
    } else if (activeTab === 1) {
      fetchTransactions();
    } else if (activeTab === 2) {
      fetchSubscriptions();
    }
  };

  // Chip helpers for Transaction Statuses
  const getTxStatusChip = (status) => {
    switch (status) {
      case 'success':
        return <Chip icon={<SuccessIcon />} label={t('adminPortal.premium.statusSuccess', 'Thành công')} color="success" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
      case 'pending':
        return <Chip icon={<PendingIcon />} label={t('adminPortal.premium.statusPendingReview', 'Chờ duyệt')} color="warning" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
      case 'failed':
        return <Chip icon={<ErrorIcon />} label={t('adminPortal.premium.statusFailed', 'Lỗi')} color="error" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
      case 'cancelled':
        return <Chip icon={<CancelledIcon />} label={t('adminPortal.premium.statusCancelled', 'Đã hủy')} color="default" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
      default:
        return <Chip label={status} size="small" />;
    }
  };

  // Chip helpers for Subscription Statuses
  const getSubStatusChip = (status, endDate) => {
    const isExpired = endDate && new Date(endDate) < new Date();
    if (status === 'active' && !isExpired) {
      return <Chip icon={<SuccessIcon />} label={t('adminPortal.premium.statusActive', 'Đang hoạt động')} color="success" size="small" sx={{ fontWeight: 700 }} />;
    }
    if (status === 'expired' || isExpired) {
      return <Chip icon={<ErrorIcon />} label={t('adminPortal.premium.statusExpired', 'Hết hạn')} color="error" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
    }
    if (status === 'cancelled') {
      return <Chip icon={<CancelledIcon />} label={t('adminPortal.premium.statusCancelled', 'Đã huỷ')} color="default" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
    }
    return <Chip icon={<PendingIcon />} label={t('adminPortal.premium.statusPendingActivate', 'Chờ kích hoạt')} color="warning" size="small" variant="outlined" sx={{ fontWeight: 700 }} />;
  };

  return (
    <Layout title={t('adminPortal.premium.layoutTitle', 'Quản lý Premium & Plans')}>
      <Stack spacing={4}>
        {/* Header toolbar */}
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="h5" fontWeight={900} sx={{ letterSpacing: '-0.5px' }}>
            {t('adminPortal.premium.dashboardTitle', 'Bảng điều khiển Premium')}
          </Typography>
          <Tooltip title={t('adminPortal.premium.reloadTooltip', 'Tải lại dữ liệu')}>
            <IconButton onClick={refreshActiveTab} sx={{ bgcolor: 'action.hover' }}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
        </Stack>

        {/* 1. STATS OVERVIEW CARDS */}
        {loadingStats ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress size={30} color="secondary" />
          </Box>
        ) : (
          <Grid container spacing={3}>
            {/* Doanh thu */}
            <Grid item xs={12} sm={6} md={3}>
              <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, background: 'linear-gradient(135deg, rgba(108, 99, 255, 0.05) 0%, transparent 100%)' }}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(108, 99, 255, 0.1)', color: '#6c63ff' }}>
                    <RevenueIcon sx={{ fontSize: 28 }} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      {t('adminPortal.premium.statTotalRevenue', 'TỔNG DOANH THU (SUCCESS)')}
                    </Typography>
                    <Typography variant="h5" fontWeight={900} color="#6c63ff" sx={{ mt: 0.5 }}>
                      {stats.totalRevenue.toLocaleString('vi-VN')} đ
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>

            {/* Premium Users */}
            <Grid item xs={12} sm={6} md={3}>
              <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, background: 'linear-gradient(135deg, rgba(34, 197, 94, 0.05) 0%, transparent 100%)' }}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(34, 197, 94, 0.1)', color: '#22c55e' }}>
                    <PremiumIcon sx={{ fontSize: 28 }} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      {t('adminPortal.premium.statActiveUsers', 'PREMIUM USERS HOẠT ĐỘNG')}
                    </Typography>
                    <Typography variant="h5" fontWeight={900} color="#22c55e" sx={{ mt: 0.5 }}>
                      {stats.activePremiumUsers} users
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>

            {/* Giao dịch thành công */}
            <Grid item xs={12} sm={6} md={3}>
              <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(239, 68, 68, 0.05)', color: '#ef4444' }}>
                    <SuccessIcon sx={{ fontSize: 28 }} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      {t('adminPortal.premium.statSuccessTx', 'GIAO DỊCH THÀNH CÔNG')}
                    </Typography>
                    <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>
                      {stats.successCount} / {stats.successCount + stats.failedCount + stats.pendingCount + stats.cancelledCount} {t('adminPortal.premium.txUnit', 'gd')}
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>

            {/* Đang chờ thanh toán */}
            <Grid item xs={12} sm={6} md={3}>
              <Card elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(245, 158, 11, 0.05)', color: '#f59e0b' }}>
                    <PendingIcon sx={{ fontSize: 28 }} />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={700}>
                      {t('adminPortal.premium.statPendingTx', 'GIAO DỊCH ĐANG CHỜ (PENDING)')}
                    </Typography>
                    <Typography variant="h5" fontWeight={900} color="#f59e0b" sx={{ mt: 0.5 }}>
                      {stats.pendingCount} {t('adminPortal.premium.txUnit', 'gd')}
                    </Typography>
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        )}

        {/* 2. TABS MANAGEMENT PANEL */}
        <Paper elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden' }}>
          <Tabs
            value={activeTab}
            onChange={handleTabChange}
            indicatorColor="primary"
            textColor="primary"
            variant="fullWidth"
            sx={{
              borderBottom: '1px solid',
              borderColor: 'divider',
              '& .MuiTab-root': { fontWeight: 800, py: 2 },
            }}
          >
            <Tab label={t('adminPortal.premium.tabPlans', 'Quản lý Gói cước (Plans)')} />
            <Tab label={t('adminPortal.premium.tabTransactions', 'Lịch sử Giao dịch (Transactions)')} />
            <Tab label={t('adminPortal.premium.tabSubscriptions', 'Lịch sử Subscription (Subscriptions)')} />
          </Tabs>

          <Box sx={{ p: 3 }}>
            {/* Tab 0: Plans CRUD */}
            {activeTab === 0 && (
              <Stack spacing={3}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="h6" fontWeight={800}>
                    {t('adminPortal.premium.plansListTitle', 'Danh sách gói cước (Plans)')}
                  </Typography>
                  <Button
                    variant="contained"
                    startIcon={<AddIcon />}
                    onClick={handleOpenCreatePlan}
                    sx={{
                      bgcolor: '#6c63ff',
                      backgroundImage: 'linear-gradient(135deg, #6c63ff, #00bcd4)',
                      borderRadius: 1.5,
                      px: 3,
                    }}
                  >
                    {t('adminPortal.premium.addPlanBtn', 'Thêm gói cước mới')}
                  </Button>
                </Stack>

                {loadingPlans ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress size={34} color="secondary" />
                  </Box>
                ) : plans.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 1.5 }}>
                    {t('adminPortal.premium.noPlansAlert', 'Chưa cấu hình gói cước Premium nào trong hệ thống.')}
                  </Alert>
                ) : (
                  <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                    <Table>
                      <TableHead sx={{ bgcolor: 'action.hover' }}>
                        <TableRow>
                          <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colPlanName', 'Tên Gói')}</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colPrice', 'Giá Tiền')}</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colDuration', 'Thời hạn (Ngày)')}</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colDesc', 'Mô tả')}</TableCell>
                          <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colStatus', 'Trạng thái')}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colActions', 'Thao tác')}</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {plans.map((plan) => (
                          <TableRow key={plan._id} hover>
                            <TableCell sx={{ fontWeight: 700 }}>{plan.name}</TableCell>
                            <TableCell sx={{ fontWeight: 800, color: '#6c63ff' }}>{plan.price.toLocaleString('vi-VN')} đ</TableCell>
                            <TableCell>{plan.durationInDays} {t('adminPortal.premium.daysUnit', 'ngày')}</TableCell>
                            <TableCell sx={{ maxWidth: 300 }}>
                              <Typography variant="body2" noWrap>{plan.description}</Typography>
                            </TableCell>
                            <TableCell>
                              <Chip
                                label={plan.isActive ? t('adminPortal.premium.statusActive', 'Đang hoạt động') : t('adminPortal.premium.statusPaused', 'Tạm dừng')}
                                color={plan.isActive ? 'success' : 'default'}
                                size="small"
                                sx={{ fontWeight: 700, borderRadius: 1 }}
                              />
                            </TableCell>
                            <TableCell align="right">
                              <Tooltip title={t('adminPortal.premium.editTooltip', 'Chỉnh sửa')}>
                                <IconButton onClick={() => handleOpenEditPlan(plan)} color="primary" size="small" sx={{ mr: 0.5 }}>
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title={t('adminPortal.premium.deleteDeactivateTooltip', 'Xóa/Tắt kích hoạt')}>
                                <IconButton onClick={() => handleOpenDeletePlan(plan)} color="error" size="small">
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                )}
              </Stack>
            )}

            {/* Tab 1: Transactions Ledger */}
            {activeTab === 1 && (
              <Stack spacing={3}>
                {/* Search & Filter bar */}
                <Grid container spacing={2} alignItems="center">
                  <Grid item xs={12} sm={6} md={7}>
                    <TextField
                      fullWidth
                      placeholder={t('adminPortal.premium.txSearchPlaceholder', 'Tìm kiếm giao dịch theo Tên/Email khách hàng hoặc Mã Ref...')}
                      value={txSearch}
                      onChange={handleTxSearchChange}
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon sx={{ color: 'text.secondary' }} />
                          </InputAdornment>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                    />
                  </Grid>
                  <Grid item xs={12} sm={3} md={2.5}>
                    <TextField
                      select
                      fullWidth
                      label={t('adminPortal.premium.statusLabel', 'Trạng thái')}
                      value={txStatus}
                      onChange={(e) => handleTxStatusChange(e.target.value)}
                      SelectProps={{ native: true }}
                      InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                    >
                      <option value="">{t('adminPortal.premium.allStatuses', 'Tất cả trạng thái')}</option>
                      <option value="success">{t('adminPortal.premium.statusSuccess', 'Thành công')}</option>
                      <option value="pending">{t('adminPortal.premium.statusPending', 'Đang chờ')}</option>
                      <option value="failed">{t('adminPortal.premium.statusFailed', 'Lỗi')}</option>
                      <option value="cancelled">{t('adminPortal.premium.statusCancelled', 'Đã hủy')}</option>
                    </TextField>
                  </Grid>
                  <Grid item xs={12} sm={3} md={2.5} align="right">
                    <Button
                      variant="outlined"
                      startIcon={<RefreshIcon />}
                      onClick={fetchTransactions}
                      fullWidth
                      sx={{ borderRadius: 1.5, py: 1.5 }}
                    >
                      {t('adminPortal.premium.reloadTxBtn', 'Tải lại gd')}
                    </Button>
                  </Grid>
                </Grid>

                {loadingTxs ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress size={34} color="secondary" />
                  </Box>
                ) : transactions.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 1.5 }}>
                    {t('adminPortal.premium.noTxAlert', 'Không tìm thấy giao dịch nào khớp với điều kiện tìm kiếm.')}
                  </Alert>
                ) : (
                  <Stack spacing={2}>
                    <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                      <Table>
                        <TableHead sx={{ bgcolor: 'action.hover' }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colTxRef', 'Mã Giao Dịch (Ref)')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colCustomer', 'Khách Hàng')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colPlan', 'Gói Cước')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colAmount', 'Số Tiền')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colGateway', 'Cổng')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colStatus', 'Trạng Thái')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colCreatedAt', 'Ngày Tạo')}</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {transactions.map((tx) => (
                            <TableRow key={tx._id} hover>
                              <TableCell sx={{ fontWeight: 700, fontFamily: 'monospace', fontSize: '13px' }}>
                                {tx.transactionRef}
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" fontWeight={750}>{tx.user?.name || t('adminPortal.premium.anonymousUser', 'User ẩn danh')}</Typography>
                                <Typography variant="caption" color="text.secondary">{tx.user?.email || 'N/A'}</Typography>
                              </TableCell>
                              <TableCell sx={{ fontWeight: 600 }}>{tx.plan?.name || 'N/A'}</TableCell>
                              <TableCell sx={{ fontWeight: 750, color: '#6c63ff' }}>{tx.amount.toLocaleString('vi-VN')} đ</TableCell>
                              <TableCell>
                                <Chip
                                  icon={<PaymentIcon />}
                                  label={
                                    tx.paymentMethod === 'admin'
                                      ? t('adminPortal.premium.grantedByAdmin', 'Cấp bởi Admin')
                                      : tx.paymentMethod === 'vnpay'
                                        ? 'VNPay'
                                        : 'Mock Pay'
                                  }
                                  size="small"
                                  variant="outlined"
                                  sx={{ textTransform: 'uppercase', fontSize: '11px', fontWeight: 600, borderRadius: 1 }}
                                />
                              </TableCell>
                              <TableCell>{getTxStatusChip(tx.status)}</TableCell>
                              <TableCell sx={{ fontSize: '13px', color: 'text.secondary' }}>
                                {new Date(tx.createdAt).toLocaleString('vi-VN')}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>

                    <EnhancedPagination
                      count={txTotal}
                      page={txPage}
                      rowsPerPage={txRowsPerPage}
                      onPageChange={(e, newPage) => setTxPage(newPage)}
                      onRowsPerPageChange={(e) => {
                        setTxRowsPerPage(parseInt(e.target.value, 10));
                        setTxPage(0);
                      }}
                      itemLabel="giao dịch"
                    />
                  </Stack>
                )}
              </Stack>
            )}

            {/* Tab 2: Subscriptions Ledger */}
            {activeTab === 2 && (
              <Stack spacing={3}>
                {/* Search & Filter bar */}
                <Grid container spacing={2} alignItems="center">
                  <Grid item xs={12} sm={6} md={7}>
                    <TextField
                      fullWidth
                      placeholder={t('adminPortal.premium.subSearchPlaceholder', 'Tìm kiếm Subscription theo Tên hoặc Email người dùng...')}
                      value={subSearch}
                      onChange={handleSubSearchChange}
                      InputProps={{
                        startAdornment: (
                          <InputAdornment position="start">
                            <SearchIcon sx={{ color: 'text.secondary' }} />
                          </InputAdornment>
                        ),
                      }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                    />
                  </Grid>
                  <Grid item xs={12} sm={3} md={2.5}>
                    <TextField
                      select
                      fullWidth
                      label={t('adminPortal.premium.statusLabel', 'Trạng thái')}
                      value={subStatus}
                      onChange={(e) => handleSubStatusChange(e.target.value)}
                      SelectProps={{ native: true }}
                      InputLabelProps={{ shrink: true }}
                      sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                    >
                      <option value="">{t('adminPortal.premium.allStatuses', 'Tất cả trạng thái')}</option>
                      <option value="active">{t('adminPortal.premium.statusActive', 'Đang hoạt động')}</option>
                      <option value="expired">{t('adminPortal.premium.statusExpired', 'Hết hạn')}</option>
                      <option value="pending">{t('adminPortal.premium.statusPendingActivate', 'Chờ kích hoạt')}</option>
                      <option value="cancelled">{t('adminPortal.premium.statusCancelled', 'Đã huỷ')}</option>
                    </TextField>
                  </Grid>
                  <Grid item xs={12} sm={3} md={2.5} align="right">
                    <Button
                      variant="outlined"
                      startIcon={<RefreshIcon />}
                      onClick={fetchSubscriptions}
                      fullWidth
                      sx={{ borderRadius: 1.5, py: 1.5 }}
                    >
                      {t('adminPortal.premium.reloadSubsBtn', 'Tải lại subs')}
                    </Button>
                  </Grid>
                </Grid>

                {loadingSubs ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', py: 8 }}>
                    <CircularProgress size={34} color="secondary" />
                  </Box>
                ) : subscriptions.length === 0 ? (
                  <Alert severity="info" sx={{ borderRadius: 1.5 }}>
                    {t('adminPortal.premium.noSubsAlert', 'Không tìm thấy Subscription nào khớp với điều kiện tìm kiếm.')}
                  </Alert>
                ) : (
                  <Stack spacing={2}>
                    <TableContainer component={Paper} elevation={0} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
                      <Table>
                        <TableHead sx={{ bgcolor: 'action.hover' }}>
                          <TableRow>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colCustomer', 'Khách Hàng')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colPremiumPlan', 'Gói Premium')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colStartDate', 'Ngày Bắt Đầu')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colEndDate', 'Ngày Hết Hạn')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colStatus', 'Trạng Thái')}</TableCell>
                            <TableCell sx={{ fontWeight: 800 }}>{t('adminPortal.premium.colOriginTx', 'Giao Dịch Gốc (Ref)')}</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {subscriptions.map((sub) => (
                            <TableRow key={sub._id} hover>
                              <TableCell>
                                <Typography variant="body2" fontWeight={750}>{sub.user?.name || t('adminPortal.premium.anonymousUser', 'User ẩn danh')}</Typography>
                                <Typography variant="caption" color="text.secondary">{sub.user?.email || 'N/A'}</Typography>
                              </TableCell>
                              <TableCell>
                                <Typography variant="body2" fontWeight={700}>{sub.plan?.name || 'N/A'}</Typography>
                                <Typography variant="caption" color="text.secondary">{sub.plan?.durationInDays} {t('adminPortal.premium.daysUsageUnit', 'ngày sử dụng')}</Typography>
                                {sub.grantSource === 'admin' && (
                                  <Tooltip title={`${t('adminPortal.premium.grantedByLabel', 'Người cấp')}: ${sub.grantedBy?.name || sub.grantedBy?.email || 'Admin'}`}>
                                    <Chip
                                      label={t('adminPortal.premium.directGrantBadge', 'Cấp trực tiếp')}
                                      size="small"
                                      color="warning"
                                      variant="outlined"
                                      sx={{ mt: 0.5, width: 'fit-content', fontSize: '10px', height: 22 }}
                                    />
                                  </Tooltip>
                                )}
                              </TableCell>
                              <TableCell sx={{ fontSize: '13px' }}>
                                {sub.startDate ? new Date(sub.startDate).toLocaleDateString('vi-VN') : t('adminPortal.premium.notStarted', 'Chưa bắt đầu')}
                              </TableCell>
                              <TableCell sx={{ fontSize: '13px', fontWeight: 600 }}>
                                {sub.endDate ? new Date(sub.endDate).toLocaleDateString('vi-VN') : t('adminPortal.premium.undetermined', 'Chưa xác định')}
                              </TableCell>
                              <TableCell>{getSubStatusChip(sub.status, sub.endDate)}</TableCell>
                              <TableCell sx={{ fontSize: '13px', fontFamily: 'monospace' }}>
                                {sub.transaction?.transactionRef ? (
                                  <Tooltip title={`${t('adminPortal.premium.amountLabel', 'Số tiền')}: ${(sub.transaction?.amount || 0).toLocaleString('vi-VN')} đ`}>
                                    <Chip label={sub.transaction?.transactionRef} size="small" variant="outlined" sx={{ borderRadius: 1 }} />
                                  </Tooltip>
                                ) : (
                                  'N/A'
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>

                    <EnhancedPagination
                      count={subTotal}
                      page={subPage}
                      rowsPerPage={subRowsPerPage}
                      onPageChange={(e, newPage) => setSubPage(newPage)}
                      onRowsPerPageChange={(e) => {
                        setSubRowsPerPage(parseInt(e.target.value, 10));
                        setSubPage(0);
                      }}
                      itemLabel="thuê bao"
                    />
                  </Stack>
                )}
              </Stack>
            )}
          </Box>
        </Paper>
      </Stack>

      {/* dialog 1: CRUD PLAN */}
      <Dialog
        open={planDialogOpen}
        onClose={() => !submittingPlan && setPlanDialogOpen(false)}
        maxWidth="xs"
        fullWidth
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <form onSubmit={handleSubmitPlan}>
          <DialogTitle sx={{ fontWeight: 850 }}>
            {editingPlanId ? t('adminPortal.premium.editPlanTitle', 'Chỉnh sửa gói cước') : t('adminPortal.premium.createPlanTitle', 'Thêm gói cước Premium mới')}
          </DialogTitle>
          <DialogContent>
            <Stack spacing={2.5} sx={{ mt: 1 }}>
              <TextField
                required
                fullWidth
                label={t('adminPortal.premium.planNameLabel', 'Tên gói cước')}
                value={planForm.name}
                onChange={(e) => setPlanForm(prev => ({ ...prev, name: e.target.value }))}
                placeholder={t('adminPortal.premium.planNamePlaceholder', 'Ví dụ: Premium 1 Tháng, VIP 6 Tháng...')}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
              <TextField
                required
                fullWidth
                type="number"
                label={t('adminPortal.premium.planPriceLabel', 'Giá cước (VNĐ)')}
                value={planForm.price}
                onChange={(e) => setPlanForm(prev => ({ ...prev, price: e.target.value }))}
                InputProps={{
                  endAdornment: <InputAdornment position="end">đ</InputAdornment>,
                  inputProps: { min: 0 },
                  sx: { borderRadius: 1.5 }
                }}
              />
              <TextField
                required
                fullWidth
                type="number"
                label={t('adminPortal.premium.planDurationLabel', 'Thời hạn sử dụng (Ngày)')}
                value={planForm.durationInDays}
                onChange={(e) => setPlanForm(prev => ({ ...prev, durationInDays: e.target.value }))}
                InputProps={{
                  endAdornment: <InputAdornment position="end">{t('adminPortal.premium.daysUnit', 'ngày')}</InputAdornment>,
                  inputProps: { min: 1 },
                  sx: { borderRadius: 1.5 }
                }}
              />
              <TextField
                fullWidth
                multiline
                rows={3}
                label={t('adminPortal.premium.planDescLabel', 'Đặc quyền / Mô tả gói (Cách nhau bởi dấu phẩy)')}
                value={planForm.description}
                onChange={(e) => setPlanForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder={t('adminPortal.premium.planDescPlaceholder', 'Ví dụ: Tải nhạc không giới hạn, Trò chuyện AI không giới hạn, Âm thanh chất lượng cao...')}
                helperText={t('adminPortal.premium.planDescHelper', 'Mỗi câu phân cách bằng dấu phẩy sẽ hiển thị như 1 gạch đầu dòng quyền lợi.')}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
              <FormControlLabel
                control={
                  <Switch
                    checked={planForm.isActive}
                    onChange={(e) => setPlanForm(prev => ({ ...prev, isActive: e.target.checked }))}
                    color="success"
                  />
                }
                label={t('adminPortal.premium.planActiveLabel', 'Gói cước đang hoạt động (Hiển thị cho Client mua cước)')}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 3 }}>
            <Button disabled={submittingPlan} onClick={() => setPlanDialogOpen(false)} color="inherit">
              {t('adminPortal.premium.cancelBtn', 'Hủy')}
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={submittingPlan}
              sx={{
                bgcolor: '#6c63ff',
                backgroundImage: 'linear-gradient(135deg, #6c63ff, #00bcd4)',
                borderRadius: 1.5,
                px: 3,
              }}
            >
              {submittingPlan ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.premium.savePlanBtn', 'Lưu gói cước')}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      {/* dialog 2: DELETE CONFIRMATION */}
      <Dialog
        open={deleteDialogOpen}
        onClose={() => !deletingPlan && setDeleteDialogOpen(false)}
        PaperProps={{ sx: { borderRadius: 2.5, p: 1 } }}
      >
        <DialogTitle sx={{ fontWeight: 850, display: 'flex', alignItems: 'center', gap: 1 }}>
          <ErrorIcon sx={{ color: 'error.main' }} />
          {t('adminPortal.premium.deletePlanTitle', 'Xác nhận gỡ gói cước?')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            {t('adminPortal.premium.deletePlanConfirmPrefix', 'Bạn có chắc chắn muốn xóa gói cước')} <strong>{selectedPlan?.name}</strong>?
          </Typography>
          <Box sx={{ mt: 2, p: 1.5, bgcolor: 'action.hover', borderRadius: 1.5 }}>
            <Typography variant="caption" color="text.disabled" sx={{ display: 'block', fontStyle: 'italic' }}>
              {t('adminPortal.premium.deletePlanNote', '💡 Lưu ý bảo vệ an toàn: Nếu gói cước đã có người đăng ký mua cước hoặc tạo giao dịch trong hệ thống, hệ thống sẽ tự động ngưng hoạt động (deactivate) gói cước này thay vì xóa cứng khỏi cơ sở dữ liệu để bảo vệ tính toàn vẹn của lịch sử hoá đơn.')}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button disabled={deletingPlan} onClick={() => setDeleteDialogOpen(false)} color="inherit">
            {t('adminPortal.premium.cancelBtn', 'Hủy')}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={deletingPlan}
            onClick={handleDeletePlan}
            sx={{ borderRadius: 1.5, px: 3 }}
          >
            {deletingPlan ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.premium.confirmDeleteBtn', 'Đồng ý xóa')}
          </Button>
        </DialogActions>
      </Dialog>
    </Layout>
  );
}

export default Premium;
