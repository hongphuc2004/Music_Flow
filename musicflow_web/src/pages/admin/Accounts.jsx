import { useState, useEffect, useCallback, useMemo } from 'react';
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
  Select,
  MenuItem,
  Stack,
  Tooltip,
  Grid,
  Card,
} from '@mui/material';
import {
  Search as SearchIcon,
  Delete as DeleteIcon,
  Refresh as RefreshIcon,
  Edit as EditIcon,
  Add as AddIcon,
  PeopleRounded as PeopleIcon,
  AdminPanelSettingsRounded as AdminIcon,
  MusicNoteRounded as ArtistIcon,
  PersonRounded as UserIcon,
  AutoAwesomeRounded as AiQuotaIcon,
  Close as CloseIcon,
  FlashOn as FlashIcon,
  WorkspacePremiumRounded as PremiumPlanIcon,
} from '@mui/icons-material';
import { Layout } from '../../components/Layout';

import { accountsApi, adminPremiumApi } from '../../services/admin.service';
import useAppToast from '../../components/common/js/useAppToast';
import EnhancedPagination from '../../components/common/ui/EnhancedPagination';
import { useLanguage } from '../../context/LanguageContext';

const emptyEditForm = {
  name: '',
  email: '',
  role: 'user',
  bio: '',
  password: '',
};

const emptyCreateForm = {
  name: '',
  email: '',
  role: 'user',
  bio: '',
  password: '',
};

function Accounts() {
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const [allAccounts, setAllAccounts] = useState([]);
  const [users, setUsers] = useState([]);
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
  const [deleteDialog, setDeleteDialog] = useState({ open: false, user: null });
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [roleLoading, setRoleLoading] = useState(null);
  const [editDialog, setEditDialog] = useState({ open: false, user: null });
  const [editForm, setEditForm] = useState(emptyEditForm);
  const [editLoading, setEditLoading] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [createForm, setCreateForm] = useState(emptyCreateForm);
  const [createLoading, setCreateLoading] = useState(false);
  const [planGrantDialog, setPlanGrantDialog] = useState({
    open: false,
    user: null,
    plans: [],
    planId: '',
    loading: false,
    saving: false,
    loadError: '',
  });

  // AI Quota management state
  const [aiQuotaDialog, setAiQuotaDialog] = useState({
    open: false,
    user: null,
    loading: false,
    saving: false,
    info: null,
    customAiLimit: '',
    bonusAiQuota: 0,
  });

  const handleOpenAiQuota = async (user) => {
    setAiQuotaDialog({
      open: true,
      user,
      loading: true,
      saving: false,
      info: null,
      customAiLimit: '',
      bonusAiQuota: 0,
    });

    try {
      const res = await accountsApi.getUserAiQuota(user._id, user.role);
      if (res.data?.success) {
        const info = res.data.data;
        setAiQuotaDialog({
          open: true,
          user,
          loading: false,
          saving: false,
          info,
          customAiLimit: info.customAiLimit !== null && info.customAiLimit !== undefined ? String(info.customAiLimit) : '',
          bonusAiQuota: info.bonusAiQuota || 0,
        });
      }
    } catch (err) {
      showToast({ message: err.response?.data?.message || t('adminPortal.accounts.fetchAiQuotaError', 'Không thể lấy thông tin hạn mức AI.'), severity: 'error' });
      setAiQuotaDialog((prev) => ({ ...prev, loading: false }));
    }
  };

  const handleCloseAiQuota = () => {
    setAiQuotaDialog({ open: false, user: null, loading: false, saving: false, info: null, customAiLimit: '', bonusAiQuota: 0 });
  };

  const handleSaveAiQuota = async () => {
    if (!aiQuotaDialog.user || aiQuotaDialog.info?.unlimited) return;
    setAiQuotaDialog((prev) => ({ ...prev, saving: true }));

    try {
      const payload = {
        customAiLimit: aiQuotaDialog.customAiLimit === '' ? null : Number(aiQuotaDialog.customAiLimit),
        bonusAiQuota: Number(aiQuotaDialog.bonusAiQuota || 0),
        accountRole: aiQuotaDialog.user.role,
      };

      const res = await accountsApi.updateUserAiQuota(aiQuotaDialog.user._id, payload);
      if (res.data?.success) {
        showToast({ message: t('adminPortal.accounts.updateAiQuotaSuccess', 'Cập nhật hạn mức AI thành công!'), severity: 'success' });
        handleCloseAiQuota();
        fetchAccounts();
      }
    } catch (err) {
      showToast({ message: err.response?.data?.message || t('adminPortal.accounts.updateAiQuotaError', 'Lỗi khi cập nhật hạn mức AI.'), severity: 'error' });
      setAiQuotaDialog((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleOpenPlanGrant = async (user) => {
    setPlanGrantDialog({
      open: true,
      user,
      plans: [],
      planId: '',
      loading: true,
      saving: false,
      loadError: '',
    });

    try {
      const response = await adminPremiumApi.getPlans();
      const plans = (response.data?.data || []).filter(
        (plan) =>
          plan.isActive &&
          plan.targetRole === 'user' &&
          ['Gói PLUS', 'Gói PREMIUM'].includes(plan.name)
      );
      setPlanGrantDialog((current) => ({
        ...current,
        plans,
        planId: plans[0]?._id || '',
        loading: false,
      }));
    } catch (err) {
      setPlanGrantDialog((current) => ({
        ...current,
        loading: false,
        loadError: err.response?.data?.message || t('adminPortal.accounts.loadPlansError', 'Không thể tải danh sách gói.'),
      }));
    }
  };

  const handleClosePlanGrant = () => {
    setPlanGrantDialog({
      open: false,
      user: null,
      plans: [],
      planId: '',
      loading: false,
      saving: false,
      loadError: '',
    });
  };

  const handleGrantPlan = async () => {
    if (!planGrantDialog.user || !planGrantDialog.planId) return;
    setPlanGrantDialog((current) => ({ ...current, saving: true }));

    try {
      const response = await adminPremiumApi.grantUserPlan(planGrantDialog.user._id, {
        planId: planGrantDialog.planId,
      });
      const expiry = response.data?.data?.user?.premiumExpiry;
      const expiryText = expiry ? ` ${t('adminPortal.accounts.expiresPrefix', 'Hết hạn')} ${new Date(expiry).toLocaleDateString('vi-VN')}.` : '';
      showToast({
        message: `${response.data?.message || t('adminPortal.accounts.grantPlanSuccess', 'Đã cấp gói thành công.')}${expiryText}`,
        severity: 'success',
      });
      handleClosePlanGrant();
      await fetchAccounts(false);
    } catch (err) {
      showToast({
        message: err.response?.data?.message || t('adminPortal.accounts.grantPlanError', 'Không thể cấp gói cho tài khoản.'),
        severity: 'error',
      });
      setPlanGrantDialog((current) => ({ ...current, saving: false }));
    }
  };


  const fetchAccounts = useCallback(async (showSkeleton = true) => {
    try {
      if (showSkeleton) setLoading(true);
      const response = await accountsApi.getAll();
      const accounts = [...(response.data.accounts || [])].sort(
        (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      );
      setAllAccounts(accounts);
      setError(null);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load accounts. Make sure the backend is running.');
    } finally {
      if (showSkeleton) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const query = searchQuery.trim().toLowerCase();
    let filtered = query
      ? allAccounts.filter((acc) =>
          (acc.name && acc.name.toLowerCase().includes(query)) ||
          (acc.email && acc.email.toLowerCase().includes(query))
        )
      : allAccounts;

    filtered = [...filtered].sort((a, b) => {
      let res = 0;
      switch (orderBy) {
        case 'name':
          res = (a.name || '').localeCompare(b.name || '', 'vi', { sensitivity: 'base' });
          break;
        case 'email':
          res = (a.email || '').localeCompare(b.email || '', 'vi', { sensitivity: 'base' });
          break;
        case 'role':
          res = (a.role || '').localeCompare(b.role || '');
          break;
        case 'provider': {
          const provA = a.googleId ? 'Google' : 'Mật khẩu';
          const provB = b.googleId ? 'Google' : 'Mật khẩu';
          res = provA.localeCompare(provB);
          break;
        }
        case 'createdAt':
        default:
          res = new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
          break;
      }
      return order === 'desc' ? -res : res;
    });

    setTotal(filtered.length);
    setUsers(filtered.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage));
  }, [allAccounts, searchQuery, page, rowsPerPage, orderBy, order]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  // Derived stats overview
  const stats = useMemo(() => {
    const totalCount = allAccounts.length;
    const adminCount = allAccounts.filter(a => a.role === 'admin').length;
    const artistCount = allAccounts.filter(a => a.role === 'artist').length;
    const userCount = totalCount - adminCount - artistCount;
    return { totalCount, adminCount, artistCount, userCount };
  }, [allAccounts]);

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

  const openCreateDialog = () => {
    setCreateDialogOpen(true);
    setCreateForm(emptyCreateForm);
    setError(null);
    setSuccess(null);
  };

  const closeCreateDialog = () => {
    setCreateDialogOpen(false);
    setCreateForm(emptyCreateForm);
    setCreateLoading(false);
  };

  const handleCreateFieldChange = (field) => (event) => {
    setCreateForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleCreateAccount = async () => {
    const payload = {
      name: createForm.name.trim(),
      email: createForm.email.trim(),
      password: createForm.password.trim(),
      role: createForm.role,
    };

    if (!payload.name || !payload.email || !payload.password) {
      const message = 'Name, email, and password are required.';
      setError(message);
      showToast({ severity: 'warning', title: 'Missing information', message });
      return;
    }

    if (payload.role === 'artist') {
      payload.bio = createForm.bio.trim();
    }

    try {
      setCreateLoading(true);
      await accountsApi.create(payload);
      setSuccess('Account created successfully.');
      showToast({ severity: 'success', title: 'Success!', message: 'Account created successfully.' });
      closeCreateDialog();
      fetchAccounts();
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to create account.';
      setError(message);
      showToast({ severity: 'error', title: 'Create failed', message });
    } finally {
      setCreateLoading(false);
    }
  };

  const handleOpenEdit = (user) => {
    setEditDialog({ open: true, user });
    setEditForm({
      name: user.name || '',
      email: user.email || '',
      role: user.role || 'user',
      bio: user.bio || '',
      password: '',
    });
    setError(null);
    setSuccess(null);
  };

  const handleCloseEdit = () => {
    setEditDialog({ open: false, user: null });
    setEditForm(emptyEditForm);
    setEditLoading(false);
  };

  const handleEditFieldChange = (field) => (event) => {
    setEditForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSaveEdit = async () => {
    if (!editDialog.user) return;

    const payload = {
      name: editForm.name.trim(),
      email: editForm.email.trim(),
    };

    if (!payload.name || !payload.email) {
      const message = 'Name and email are required.';
      setError(message);
      showToast({ severity: 'warning', title: 'Missing information', message });
      return;
    }

    if (editDialog.user.role === 'artist') {
      payload.bio = editForm.bio.trim();
    } else {
      payload.role = editForm.role;
    }

    if (editForm.password.trim()) {
      payload.password = editForm.password.trim();
    }

    try {
      setEditLoading(true);
      await accountsApi.update(editDialog.user._id, payload);
      setSuccess('Account updated successfully.');
      showToast({ severity: 'success', title: 'Success!', message: 'Account updated successfully.' });
      handleCloseEdit();
      fetchAccounts();
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update account.';
      setError(message);
      showToast({ severity: 'error', title: 'Update failed', message });
    } finally {
      setEditLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteDialog.user) return;
    try {
      const deletedId = deleteDialog.user._id;
      setDeleteLoading(true);
      await accountsApi.delete(deletedId);
      setDeleteDialog({ open: false, user: null });
      setSuccess('Account deleted successfully.');
      showToast({ severity: 'success', title: 'Success!', message: 'Account deleted successfully.' });
      setAllAccounts((prev) => prev.filter((acc) => acc._id !== deletedId));
      fetchAccounts(false);
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to delete account.';
      setError(message);
      showToast({ severity: 'error', title: 'Delete failed', message });
    } finally {
      setDeleteLoading(false);
    }
  };

  const getProviderColor = (provider) => {
    switch (provider) {
      case 'google':
        return '#db4437';
      case 'local':
        return '#6c63ff';
      case 'artist':
        return '#ff9800';
      default:
        return '#9e9e9e';
    }
  };

  const handleRoleChange = async (userId, newRole) => {
    const user = users.find((item) => item._id === userId);
    if (!user || user.role === 'artist') {
      const message = 'Cannot change role of artist account.';
      setError(message);
      showToast({ severity: 'warning', title: 'Role unchanged', message });
      return;
    }

    try {
      setRoleLoading(userId);
      await accountsApi.update(userId, { role: newRole });
      setSuccess('Role updated successfully.');
      showToast({ severity: 'success', title: 'Success!', message: 'Role updated successfully.' });
      fetchAccounts();
    } catch (err) {
      const message = err.response?.data?.message || 'Failed to update role.';
      setError(message);
      showToast({ severity: 'error', title: 'Update failed', message });
    } finally {
      setRoleLoading(null);
    }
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
    <Layout title="Accounts Studio">
      <Stack spacing={3.5}>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Stack spacing={0.5}>
            <Typography variant="h4" fontWeight={900} sx={{ letterSpacing: '-1px' }}>
              Accounts Workspace
            </Typography>
            <Typography variant="body2" color="text.secondary" fontWeight={500}>
              {t('adminPortal.accounts.subtitle', 'Quản trị tài khoản thành viên hệ thống MusicFlow (Người dùng, Nghệ sĩ, Quản trị viên).')}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1.5}>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={openCreateDialog}
              sx={{
                bgcolor: '#6c63ff',
                fontWeight: 800,
                textTransform: 'none',
                borderRadius: 2,
                px: 3,
                '&:hover': { bgcolor: '#534bae' },
              }}
            >
              {t('adminPortal.accounts.createAccountBtn', 'Tạo tài khoản')}
            </Button>
            <IconButton onClick={fetchAccounts} disabled={loading} sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1.5 }}>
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

        {/* Dashboard Stats Overview */}
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(108, 99, 255, 0.08)', color: '#6c63ff' }}>
                <PeopleIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>TOTAL ACCOUNTS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.totalCount}</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(211, 47, 47, 0.08)', color: '#d32f2f' }}>
                <AdminIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ADMINISTRATORS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.adminCount}</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(255, 152, 0, 0.08)', color: '#ff9800' }}>
                <ArtistIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>ARTISTS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.artistCount}</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper elevation={0} sx={{ p: 2.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 2 }}>
              <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'rgba(25, 118, 210, 0.08)', color: '#1976d2' }}>
                <UserIcon />
              </Box>
              <Box>
                <Typography variant="caption" color="text.secondary" fontWeight={700}>STANDARD USERS</Typography>
                <Typography variant="h5" fontWeight={900}>{stats.userCount}</Typography>
              </Box>
            </Paper>
          </Grid>
        </Grid>

        {/* Filters and Table */}
        <Card elevation={0} sx={{ borderRadius: 2, border: '1px solid', borderColor: 'divider', bgcolor: 'background.paper', overflow: 'hidden' }}>
          <Box sx={{ p: 2.5, borderBottom: '1px solid', borderColor: 'divider', bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.01)' : 'rgba(0,0,0,0.01)' }}>
            <TextField
              fullWidth
              size="small"
              placeholder={t('adminPortal.accounts.searchPlaceholder', 'Tìm kiếm tài khoản theo tên hiển thị hoặc email...')}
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
                <CircularProgress size={36} sx={{ color: '#6c63ff' }} />
                <Typography variant="body2" color="text.secondary" fontWeight={600}>{t('adminPortal.accounts.loadingAccounts', 'Đang tải danh sách thành viên...')}</Typography>
              </Box>
            ) : (
              <Table sx={{ minWidth: 850 }}>
                <TableHead>
                  <TableRow sx={{ bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#f8fafc' }}>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary', pl: 3 }}>
                      <TableSortLabel
                        active={orderBy === 'name'}
                        direction={orderBy === 'name' ? order : 'asc'}
                        onClick={() => handleRequestSort('name')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#6c63ff' },
                          '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                        }}
                      >
                        {t('adminPortal.accounts.colMember', 'Thành viên')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'email'}
                        direction={orderBy === 'email' ? order : 'asc'}
                        onClick={() => handleRequestSort('email')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#6c63ff' },
                          '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                        }}
                      >
                        Email
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'role'}
                        direction={orderBy === 'role' ? order : 'asc'}
                        onClick={() => handleRequestSort('role')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#6c63ff' },
                          '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                        }}
                      >
                        {t('adminPortal.accounts.colRole', 'Vai trò (Role)')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>{t('adminPortal.accounts.colMembership', 'Gói hội viên')}</TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'provider'}
                        direction={orderBy === 'provider' ? order : 'asc'}
                        onClick={() => handleRequestSort('provider')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#6c63ff' },
                          '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                        }}
                      >
                        {t('adminPortal.accounts.colProvider', 'Đăng nhập qua')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell sx={{ fontWeight: 800, color: 'text.secondary' }}>
                      <TableSortLabel
                        active={orderBy === 'createdAt'}
                        direction={orderBy === 'createdAt' ? order : 'asc'}
                        onClick={() => handleRequestSort('createdAt')}
                        sx={{
                          fontWeight: 800,
                          '&.Mui-active': { color: '#6c63ff' },
                          '& .MuiTableSortLabel-icon': { color: '#6c63ff !important' },
                        }}
                      >
                        {t('adminPortal.accounts.colJoinedDate', 'Ngày tham gia')}
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 800, color: 'text.secondary', pr: 3 }}>{t('adminPortal.accounts.colActions', 'Hành động')}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {users.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 8, color: 'text.secondary' }}>
                        {t('adminPortal.accounts.emptyAccounts', 'Không tìm thấy tài khoản phù hợp.')}
                      </TableCell>
                    </TableRow>
                  ) : (
                    users.map((user) => (
                      <TableRow key={user._id} hover sx={{ '&:last-child td, &:last-child th': { border: 0 } }}>
                        <TableCell sx={{ pl: 3 }}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                            <Avatar src={user.avatar} sx={{ bgcolor: '#6c63ff', width: 42, height: 42, boxShadow: '0 2px 6px rgba(0,0,0,0.08)' }}>
                              {user.name?.charAt(0)?.toUpperCase()}
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography fontWeight={700} noWrap sx={{ maxWidth: 180 }}>{user.name}</Typography>
                              {user.role === 'artist' && user.bio && (
                                <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', maxWidth: 200 }}>
                                  {user.bio}
                                </Typography>
                              )}
                            </Box>
                          </Box>
                        </TableCell>
                        <TableCell sx={{ fontWeight: 500 }}>{user.email}</TableCell>
                        <TableCell>
                          <Select
                            size="small"
                            value={user.role || 'user'}
                            onChange={(e) => handleRoleChange(user._id, e.target.value)}
                            disabled={roleLoading === user._id || user.role === 'artist'}
                            sx={{
                              minWidth: 110,
                              borderRadius: 2.5,
                              '& .MuiSelect-select': {
                                py: 0.75,
                                color: user.role === 'admin' ? '#d32f2f' : user.role === 'artist' ? '#ff9800' : '#1976d2',
                                fontWeight: 700,
                                fontSize: '0.85rem'
                              },
                            }}
                          >
                            <MenuItem value="user">User</MenuItem>
                            <MenuItem value="admin">Admin</MenuItem>
                            {user.role === 'artist' && (
                              <MenuItem value="artist" disabled>
                                Artist
                              </MenuItem>
                            )}
                          </Select>
                        </TableCell>
                        <TableCell>
                          {user.role === 'user' ? (() => {
                            const premiumActive =
                              user.isPremium &&
                              user.premiumExpiry &&
                              new Date(user.premiumExpiry) > new Date();
                            const planName =
                              typeof user.premiumPlan === 'object'
                                ? user.premiumPlan?.name
                                : '';
                            return (
                              <Stack spacing={0.5} alignItems="flex-start">
                                <Chip
                                  label={premiumActive ? (planName || 'Premium') : t('adminPortal.accounts.freeTier', 'Miễn phí')}
                                  size="small"
                                  color={premiumActive ? 'secondary' : 'default'}
                                  variant={premiumActive ? 'filled' : 'outlined'}
                                  sx={{ fontWeight: 700 }}
                                />
                                {premiumActive && (
                                  <Typography variant="caption" color="text.secondary">
                                    {t('adminPortal.accounts.expiresPrefix', 'Hết hạn')} {formatDate(user.premiumExpiry)}
                                  </Typography>
                                )}
                              </Stack>
                            );
                          })() : '—'}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={user.provider || user.role || 'local'}
                            size="small"
                            sx={{
                              bgcolor: `${getProviderColor(user.provider || user.role)}12`,
                              color: getProviderColor(user.provider || user.role),
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              textTransform: 'capitalize',
                              borderRadius: 2,
                            }}
                          />
                        </TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 500 }}>
                          {formatDate(user.createdAt)}
                        </TableCell>
                        <TableCell align="right" sx={{ pr: 3 }}>
                          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                            {user.role === 'user' && (
                              <Tooltip title={t('adminPortal.accounts.grantPlanTooltip', 'Cấp hoặc đổi gói PLUS/PREMIUM')} arrow>
                                <IconButton
                                  size="small"
                                  onClick={() => handleOpenPlanGrant(user)}
                                  sx={{
                                    color: '#d4a017',
                                    bgcolor: 'rgba(212,160,23,0.08)',
                                    borderRadius: 1.5,
                                    border: '1px solid rgba(212,160,23,0.2)',
                                    '&:hover': { bgcolor: 'rgba(212,160,23,0.18)' },
                                  }}
                                >
                                  <PremiumPlanIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            )}
                            <Tooltip title={t('adminPortal.accounts.aiQuotaTooltip', 'Quản lý Hạn Mức AI (Rate Limit)')} arrow>
                              <IconButton
                                size="small"
                                onClick={() => handleOpenAiQuota(user)}
                                sx={{
                                  color: '#8b5cf6',
                                  bgcolor: 'rgba(139,92,246,0.08)',
                                  borderRadius: 1.5,
                                  border: '1px solid rgba(139,92,246,0.2)',
                                  '&:hover': { bgcolor: 'rgba(139,92,246,0.18)' },
                                }}
                              >
                                <AiQuotaIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.accounts.editTooltip', 'Hiệu chỉnh thông tin')} arrow>
                              <IconButton
                                size="small"
                                color="primary"
                                onClick={() => handleOpenEdit(user)}
                                sx={{ bgcolor: 'rgba(108,99,255,0.06)', borderRadius: 1.5, border: '1px solid rgba(108,99,255,0.1)' }}
                              >
                                <EditIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title={t('adminPortal.accounts.deleteTooltip', 'Xóa tài khoản')} arrow>
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => setDeleteDialog({ open: true, user })}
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
          {!loading && allAccounts.length > 0 && (
            <EnhancedPagination
              count={total}
              page={page}
              rowsPerPage={rowsPerPage}
              onPageChange={handleChangePage}
              onRowsPerPageChange={handleChangeRowsPerPage}
              rowsPerPageOptions={[10, 25, 50, 100]}
              itemLabel="tài khoản"
            />
          )}
        </Card>
      </Stack>

      {/* Add Dialog */}
      <Dialog 
        open={createDialogOpen} 
        onClose={closeCreateDialog} 
        fullWidth 
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 2.5, overflow: 'hidden' } }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', p: 3.5, color: '#fff' }}>
          <Typography variant="h5" fontWeight={900}>{t('adminPortal.accounts.createDialogTitle', 'Tạo tài khoản mới')}</Typography>
          <Typography variant="body2" sx={{ opacity: 0.85, mt: 0.5 }}>{t('adminPortal.accounts.createDialogSubtitle', 'Cung cấp thông tin đầy đủ để thiết lập tài khoản thành viên thủ công.')}</Typography>
        </Box>
        <DialogContent sx={{ p: 4, pt: 3.5 }}>
          <Stack spacing={2.5}>
            <TextField
              label={t('adminPortal.accounts.nameLabel', 'Họ và tên hiển thị *')}
              fullWidth
              value={createForm.name}
              onChange={handleCreateFieldChange('name')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
            <TextField
              label={t('adminPortal.accounts.emailLabel', 'Địa chỉ Email *')}
              fullWidth
              type="email"
              value={createForm.email}
              onChange={handleCreateFieldChange('email')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
            <TextField
              select
              label={t('adminPortal.accounts.roleLabel', 'Phân quyền (Role) *')}
              fullWidth
              value={createForm.role}
              onChange={handleCreateFieldChange('role')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            >
              <MenuItem value="user">{t('adminPortal.accounts.roleUserDesc', 'User (Thành viên nghe nhạc)')}</MenuItem>
              <MenuItem value="admin">{t('adminPortal.accounts.roleAdminDesc', 'Admin (Quản trị hệ thống)')}</MenuItem>
              <MenuItem value="artist">{t('adminPortal.accounts.roleArtistDesc', 'Artist (Nghệ sĩ phát hành)')}</MenuItem>
            </TextField>
            {createForm.role === 'artist' && (
              <TextField
                label={t('adminPortal.accounts.bioLabel', 'Tiểu sử nghệ sĩ (Bio)')}
                fullWidth
                multiline
                minRows={3}
                value={createForm.bio}
                onChange={handleCreateFieldChange('bio')}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
            )}
            <TextField
              label={t('adminPortal.accounts.passwordLabel', 'Mật khẩu thiết lập *')}
              fullWidth
              type="password"
              value={createForm.password}
              onChange={handleCreateFieldChange('password')}
              helperText={t('adminPortal.accounts.passwordHelper', 'Mật khẩu tối thiểu cần có 6 ký tự.')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 4, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          <Button onClick={closeCreateDialog} disabled={createLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.accounts.cancelBtn', 'Hủy bỏ')}
          </Button>
          <Button 
            variant="contained" 
            onClick={handleCreateAccount} 
            disabled={createLoading}
            sx={{ borderRadius: 1.5, fontWeight: 800, px: 3, bgcolor: '#6c63ff', '&:hover': { bgcolor: '#534bae' } }}
          >
            {createLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.accounts.createAccountBtn', 'Tạo tài khoản')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog 
        open={editDialog.open} 
        onClose={handleCloseEdit} 
        fullWidth 
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 2.5, overflow: 'hidden' } }}
      >
        <Box sx={{ background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', p: 3.5, color: '#fff' }}>
          <Typography variant="h5" fontWeight={900}>{t('adminPortal.accounts.editDialogTitle', 'Hiệu chỉnh tài khoản')}</Typography>
          <Typography variant="body2" sx={{ opacity: 0.85, mt: 0.5 }}>{t('adminPortal.accounts.editDialogSubtitle', 'Cập nhật thông tin chi tiết hoặc đặt lại mật khẩu cho thành viên.')}</Typography>
        </Box>
        <DialogContent sx={{ p: 4, pt: 3.5 }}>
          <Stack spacing={2.5}>
            <TextField
              label={t('adminPortal.accounts.nameLabel', 'Họ và tên hiển thị *')}
              fullWidth
              value={editForm.name}
              onChange={handleEditFieldChange('name')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
            <TextField
              label={t('adminPortal.accounts.emailLabel', 'Địa chỉ Email *')}
              fullWidth
              type="email"
              value={editForm.email}
              onChange={handleEditFieldChange('email')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
            {editDialog.user?.role === 'artist' ? (
              <TextField
                label={t('adminPortal.accounts.bioLabel', 'Tiểu sử nghệ sĩ (Bio)')}
                fullWidth
                multiline
                minRows={3}
                value={editForm.bio}
                onChange={handleEditFieldChange('bio')}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              />
            ) : (
              <TextField
                select
                label={t('adminPortal.accounts.roleLabel', 'Phân quyền (Role) *')}
                fullWidth
                value={editForm.role}
                onChange={handleEditFieldChange('role')}
                InputProps={{ sx: { borderRadius: 1.5 } }}
              >
                <MenuItem value="user">User</MenuItem>
                <MenuItem value="admin">Admin</MenuItem>
              </TextField>
            )}
            <TextField
              label={t('adminPortal.accounts.newPasswordLabel', 'Đặt lại mật khẩu mới')}
              fullWidth
              type="password"
              value={editForm.password}
              onChange={handleEditFieldChange('password')}
              helperText={t('adminPortal.accounts.newPasswordHelper', 'Bỏ trống nếu bạn không có nhu cầu đổi mật khẩu cho tài khoản này.')}
              InputProps={{ sx: { borderRadius: 1.5 } }}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 4, pt: 1, borderTop: '1px solid', borderColor: 'divider' }}>
          <Button onClick={handleCloseEdit} disabled={editLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.accounts.cancelBtn', 'Hủy bỏ')}
          </Button>
          <Button 
            variant="contained" 
            onClick={handleSaveEdit} 
            disabled={editLoading}
            sx={{ borderRadius: 1.5, fontWeight: 800, px: 3, bgcolor: '#6c63ff', '&:hover': { bgcolor: '#534bae' } }}
          >
            {editLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.accounts.saveChangesBtn', 'Lưu thay đổi')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Dialog */}
      <Dialog 
        open={deleteDialog.open} 
        onClose={() => setDeleteDialog({ open: false, user: null })}
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle sx={{ fontWeight: 800, color: 'error.main' }}>{t('adminPortal.accounts.deleteDialogTitle', 'Xác nhận xóa tài khoản')}</DialogTitle>
        <DialogContent>
          {t('adminPortal.accounts.deleteConfirmPrefix', 'Bạn có chắc chắn muốn xóa tài khoản của thành viên')} <b>{deleteDialog.user?.name}</b>?{' '}
          {t('adminPortal.accounts.deleteConfirmNote', 'Mọi dữ liệu cá nhân liên quan của tài khoản sẽ bị loại bỏ vĩnh viễn khỏi cơ sở dữ liệu.')}
        </DialogContent>
        <DialogActions sx={{ p: 3, pt: 1 }}>
          <Button onClick={() => setDeleteDialog({ open: false, user: null })} disabled={deleteLoading} sx={{ borderRadius: 1.5, fontWeight: 700 }}>
            {t('adminPortal.accounts.cancelShortBtn', 'Hủy')}
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={handleDelete}
            disabled={deleteLoading}
            sx={{ borderRadius: 1.5, fontWeight: 800 }}
          >
            {deleteLoading ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.accounts.confirmDeleteBtn', 'Xác nhận xóa')}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={planGrantDialog.open}
        onClose={planGrantDialog.saving ? undefined : handleClosePlanGrant}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: { borderRadius: 2.5 } }}
      >
        <DialogTitle sx={{ fontWeight: 850 }}>{t('adminPortal.accounts.grantPlanTitle', 'Cấp gói PLUS/PREMIUM')}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              {t('adminPortal.accounts.accountLabel', 'Tài khoản')}: <strong>{planGrantDialog.user?.name}</strong> ({planGrantDialog.user?.email})
            </Typography>
            <Alert severity="info">
              {t('adminPortal.accounts.grantPlanInfo', 'Đây là quyền cấp trực tiếp, không qua thanh toán. Thời hạn theo Plan được cộng nối tiếp nếu tài khoản đang còn gói hoạt động.')}
            </Alert>
            {planGrantDialog.loading && (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                <CircularProgress size={28} />
              </Box>
            )}
            {planGrantDialog.loadError && (
              <Alert severity="error">{planGrantDialog.loadError}</Alert>
            )}
            {!planGrantDialog.loading && !planGrantDialog.loadError && planGrantDialog.plans.length === 0 && (
              <Alert severity="warning">
                {t('adminPortal.accounts.noActivePlansWarning', 'Không có Plan PLUS/PREMIUM đang hoạt động. Hãy kiểm tra cấu hình gói cước trước.')}
              </Alert>
            )}
            {!planGrantDialog.loading && planGrantDialog.plans.length > 0 && (
              <TextField
                select
                fullWidth
                label={t('adminPortal.accounts.selectPlanLabel', 'Chọn gói')}
                value={planGrantDialog.planId}
                onChange={(event) =>
                  setPlanGrantDialog((current) => ({ ...current, planId: event.target.value }))
                }
              >
                {planGrantDialog.plans.map((plan) => (
                  <MenuItem key={plan._id} value={plan._id}>
                    {plan.name} · {plan.durationInDays} {t('adminPortal.accounts.daysUnit', 'ngày')}
                  </MenuItem>
                ))}
              </TextField>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, pt: 1 }}>
          <Button onClick={handleClosePlanGrant} disabled={planGrantDialog.saving}>
            {t('adminPortal.accounts.cancelShortBtn', 'Hủy')}
          </Button>
          <Button
            variant="contained"
            onClick={handleGrantPlan}
            disabled={
              planGrantDialog.loading ||
              planGrantDialog.saving ||
              !planGrantDialog.planId
            }
            startIcon={planGrantDialog.saving ? <CircularProgress size={16} color="inherit" /> : <PremiumPlanIcon />}
            sx={{ fontWeight: 800, bgcolor: '#6c63ff', '&:hover': { bgcolor: '#534bae' } }}
          >
            {planGrantDialog.saving ? t('adminPortal.accounts.grantingBtn', 'Đang cấp...') : t('adminPortal.accounts.grantPlanBtn', 'Cấp gói')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* AI Quota Management Dialog (Redesigned Modern Glassmorphism UI) */}
      <Dialog
        open={aiQuotaDialog.open}
        onClose={handleCloseAiQuota}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2.5,
            overflow: 'hidden',
            bgcolor: (theme) => (theme.palette.mode === 'dark' ? '#121624' : '#ffffff'),
            backgroundImage: 'none',
            border: '1px solid',
            borderColor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'),
            boxShadow: '0 24px 48px -12px rgba(0, 0, 0, 0.5)',
          },
        }}
      >
        {/* Header Banner */}
        <Box
          sx={{
            px: 3.5,
            pt: 3.5,
            pb: 2.5,
            background: 'linear-gradient(135deg, rgba(124,58,237,0.18) 0%, rgba(6,182,212,0.12) 100%)',
            borderBottom: '1px solid',
            borderColor: 'divider',
            position: 'relative',
          }}
        >
          <IconButton
            onClick={handleCloseAiQuota}
            size="small"
            sx={{
              position: 'absolute',
              top: 16,
              right: 16,
              color: 'text.secondary',
              bgcolor: 'rgba(255,255,255,0.05)',
              '&:hover': { bgcolor: 'rgba(255,255,255,0.12)' },
            }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>

          <Stack direction="row" alignItems="center" spacing={2}>
            <Box
              sx={{
                width: 52,
                height: 52,
                borderRadius: 4,
                background: 'linear-gradient(135deg, #8b5cf6 0%, #3b82f6 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 8px 20px rgba(139,92,246,0.35)',
                flexShrink: 0,
              }}
            >
              <AiQuotaIcon sx={{ color: '#ffffff', fontSize: 28 }} />
            </Box>
            <Box sx={{ minWidth: 0, pr: 3 }}>
              <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 0.5 }}>
                <Typography variant="h6" fontWeight={850} letterSpacing="-0.02em">
                  {t('adminPortal.accounts.aiQuotaTitle', 'Quản Lý Hạn Mức AI')}
                </Typography>
                <Chip
                  label="Rate Limit"
                  size="small"
                  sx={{
                    fontWeight: 800,
                    fontSize: 10,
                    height: 20,
                    bgcolor: 'rgba(139,92,246,0.15)',
                    color: '#a78bfa',
                    border: '1px solid rgba(139,92,246,0.3)',
                    borderRadius: 1,
                  }}
                />
              </Stack>
              <Typography variant="body2" color="text.secondary" noWrap fontWeight={500}>
                {aiQuotaDialog.user?.name} · <span style={{ opacity: 0.7 }}>{aiQuotaDialog.user?.email}</span>
              </Typography>
            </Box>
          </Stack>
        </Box>

        <DialogContent sx={{ p: 3.5 }}>
          {aiQuotaDialog.loading ? (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', py: 6, gap: 2 }}>
              <CircularProgress size={36} sx={{ color: '#8b5cf6' }} />
              <Typography variant="body2" color="text.secondary" fontWeight={600}>
                {t('adminPortal.accounts.loadingAiQuota', 'Đang tải thông tin hạn mức AI...')}
              </Typography>
            </Box>
          ) : (
            <Stack spacing={3.5}>
              {/* Stat Widgets */}
              <Grid container spacing={1.5} alignItems="stretch">
                <Grid size={{ xs: 6, sm: 3 }} sx={{ display: 'flex' }}>
                  <Paper
                    elevation={0}
                    sx={{
                      width: '100%',
                      p: 1.75,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'rgba(139,92,246,0.2)',
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(139,92,246,0.06)' : 'rgba(139,92,246,0.04)'),
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={800}
                      textTransform="uppercase"
                      noWrap
                      sx={{ fontSize: '0.66rem', letterSpacing: 0.3, width: '100%', textAlign: 'center' }}
                    >
                      {t('adminPortal.accounts.defaultTierLabel', 'Gói Mặc Định')}
                    </Typography>
                    <Typography variant="h6" fontWeight={900} noWrap sx={{ color: '#a78bfa', mt: 0.5, lineHeight: 1.2 }}>
                      {aiQuotaDialog.info?.unlimited ? '∞' : (aiQuotaDialog.info?.tierLimit ?? 3)} <Typography component="span" variant="caption" fontWeight={700}>{aiQuotaDialog.info?.unlimited ? t('adminPortal.accounts.unlimited', 'không giới hạn') : t('adminPortal.accounts.turnsUnit', 'lượt')}</Typography>
                    </Typography>
                  </Paper>
                </Grid>

                <Grid size={{ xs: 6, sm: 3 }} sx={{ display: 'flex' }}>
                  <Paper
                    elevation={0}
                    sx={{
                      width: '100%',
                      p: 1.75,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'rgba(59,130,246,0.2)',
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(59,130,246,0.06)' : 'rgba(59,130,246,0.04)'),
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={800}
                      textTransform="uppercase"
                      noWrap
                      sx={{ fontSize: '0.66rem', letterSpacing: 0.3, width: '100%', textAlign: 'center' }}
                    >
                      {t('adminPortal.accounts.usedTodayLabel', 'Đã Dùng Hôm Nay')}
                    </Typography>
                    <Typography variant="h6" fontWeight={900} noWrap sx={{ color: '#60a5fa', mt: 0.5, lineHeight: 1.2 }}>
                      {aiQuotaDialog.info?.usedToday ?? aiQuotaDialog.info?.used24h ?? 0} <Typography component="span" variant="caption" fontWeight={700}>{t('adminPortal.accounts.turnsUnit', 'lượt')}</Typography>
                    </Typography>
                  </Paper>
                </Grid>

                <Grid size={{ xs: 6, sm: 3 }} sx={{ display: 'flex' }}>
                  <Paper
                    elevation={0}
                    sx={{
                      width: '100%',
                      p: 1.75,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'rgba(16,185,129,0.2)',
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(16,185,129,0.06)' : 'rgba(16,185,129,0.04)'),
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={800}
                      textTransform="uppercase"
                      noWrap
                      sx={{ fontSize: '0.66rem', letterSpacing: 0.3, width: '100%', textAlign: 'center' }}
                    >
                      {t('adminPortal.accounts.remainingTurnsLabel', 'Lượt Còn Lại')}
                    </Typography>
                    <Typography variant="h6" fontWeight={900} noWrap sx={{ color: '#34d399', mt: 0.5, lineHeight: 1.2 }}>
                      {aiQuotaDialog.info?.unlimited ? '∞' : (aiQuotaDialog.info?.remaining ?? 0)} <Typography component="span" variant="caption" fontWeight={700}>{aiQuotaDialog.info?.unlimited ? t('adminPortal.accounts.unlimited', 'không giới hạn') : t('adminPortal.accounts.turnsUnit', 'lượt')}</Typography>
                    </Typography>
                  </Paper>
                </Grid>

                <Grid size={{ xs: 6, sm: 3 }} sx={{ display: 'flex' }}>
                  <Paper
                    elevation={0}
                    sx={{
                      width: '100%',
                      p: 1.75,
                      borderRadius: 2,
                      border: '1px solid',
                      borderColor: 'rgba(245,158,11,0.3)',
                      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(245,158,11,0.08)' : 'rgba(245,158,11,0.06)'),
                      textAlign: 'center',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'center',
                      alignItems: 'center',
                      boxShadow: '0 4px 12px rgba(245,158,11,0.1)',
                    }}
                  >
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={800}
                      textTransform="uppercase"
                      noWrap
                      sx={{ fontSize: '0.66rem', letterSpacing: 0.3, width: '100%', textAlign: 'center' }}
                    >
                      {t('adminPortal.accounts.totalQuotaLabel', 'Hạn Mức Tổng')}
                    </Typography>
                    <Typography variant="h6" fontWeight={900} noWrap sx={{ color: '#fbbf24', mt: 0.5, lineHeight: 1.2 }}>
                      {aiQuotaDialog.info?.unlimited ? '∞' : (aiQuotaDialog.info?.effectiveLimit ?? 5)} <Typography component="span" variant="caption" fontWeight={700}>{aiQuotaDialog.info?.unlimited ? t('adminPortal.accounts.unlimited', 'không giới hạn') : t('adminPortal.accounts.perDayUnit', '/ngày')}</Typography>
                    </Typography>
                  </Paper>
                </Grid>
              </Grid>


              {/* Form Input Section */}
              <Paper
                elevation={0}
                sx={{
                  p: 3,
                  borderRadius: 2,
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : '#f8fafc'),
                }}
              >
                {aiQuotaDialog.info?.unlimited && (
                  <Alert severity="info" sx={{ mb: 2 }}>
                    {t('adminPortal.accounts.adminUnlimitedNote', 'Tài khoản Admin không bị giới hạn lượt AI, nên không cần cấu hình thêm.')}
                  </Alert>
                )}
                <Typography variant="subtitle2" fontWeight={800} sx={{ mb: 2, color: 'text.primary' }}>
                  {t('adminPortal.accounts.customQuotaConfigHeading', 'Cấu Hình Hạn Mức Tùy Chỉnh')}
                </Typography>

                <Stack spacing={2.5}>
                  {/* Custom AI Limit Override */}
                  <Box>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                      {t('adminPortal.accounts.customLimitForRole', { roleLabel: aiQuotaDialog.user?.role === 'artist' ? t('adminPortal.accounts.roleArtistShort', 'nghệ sĩ') : 'user', defaultValue: 'Hạn mức cố định riêng cho {{roleLabel}} (Custom Limit Override)' })}
                    </Typography>
                    <TextField
                      placeholder={t('adminPortal.accounts.customLimitPlaceholder', 'Bỏ trống để dùng mặc định của gói tài khoản')}
                      type="number"
                      fullWidth
                      value={aiQuotaDialog.customAiLimit}
                      disabled={aiQuotaDialog.info?.unlimited}
                      onChange={(e) => setAiQuotaDialog((prev) => ({ ...prev, customAiLimit: e.target.value }))}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">{t('adminPortal.accounts.turnsPerDayUnit', 'lượt / ngày')}</InputAdornment>,
                        sx: {
                          borderRadius: 1.5,
                          fontWeight: 700,
                          fontSize: 14,
                          '& input[type=number]::-webkit-inner-spin-button': { display: 'none' },
                        },
                      }}
                    />
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block', fontSize: 11 }}>
                      {t('adminPortal.accounts.customLimitExample', { tierLimit: aiQuotaDialog.info?.tierLimit ?? 3, defaultValue: '💡 Ví dụ nhập 50: tài khoản sẽ có 50 lượt/ngày thay vì hạn mức mặc định ({{tierLimit}} lượt).' })}
                    </Typography>
                  </Box>

                  {/* Bonus AI Quota */}
                  <Box>
                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                      {t('adminPortal.accounts.bonusQuotaLabel', 'Số lượt AI thưởng thêm (Bonus AI Quota)')}
                    </Typography>
                    <TextField
                      placeholder="0"
                      type="number"
                      fullWidth
                      value={aiQuotaDialog.bonusAiQuota}
                      disabled={aiQuotaDialog.info?.unlimited}
                      onChange={(e) => setAiQuotaDialog((prev) => ({ ...prev, bonusAiQuota: e.target.value }))}
                      InputProps={{
                        endAdornment: <InputAdornment position="end">{t('adminPortal.accounts.bonusTurnsUnit', 'lượt cộng thêm')}</InputAdornment>,
                        sx: {
                          borderRadius: 1.5,
                          fontWeight: 700,
                          fontSize: 14,
                          '& input[type=number]::-webkit-inner-spin-button': { display: 'none' },
                        },
                      }}
                    />

                    {/* Quick Boost Preset Buttons */}
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1.25, flexWrap: 'wrap', gap: 0.75 }}>
                      <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mr: 0.5 }}>
                        {t('adminPortal.accounts.quickBoostLabel', 'Tặng nhanh:')}
                      </Typography>
                      {[5, 10, 20, 50].map((preset) => (
                        <Chip
                          key={preset}
                          label={`+${preset}`}
                          size="small"
                          disabled={aiQuotaDialog.info?.unlimited}
                          onClick={() => setAiQuotaDialog((prev) => ({ ...prev, bonusAiQuota: (Number(prev.bonusAiQuota) || 0) + preset }))}
                          clickable
                          sx={{
                            fontWeight: 800,
                            fontSize: 11,
                            borderRadius: 1,
                            bgcolor: 'rgba(139,92,246,0.1)',
                            color: '#8b5cf6',
                            border: '1px solid rgba(139,92,246,0.25)',
                            '&:hover': { bgcolor: 'rgba(139,92,246,0.2)', borderColor: '#8b5cf6' },
                          }}
                        />
                      ))}
                      <Chip
                        label="Reset 0"
                        size="small"
                        disabled={aiQuotaDialog.info?.unlimited}
                        onClick={() => setAiQuotaDialog((prev) => ({ ...prev, bonusAiQuota: 0 }))}
                        clickable
                        sx={{
                          fontWeight: 700,
                          fontSize: 11,
                          borderRadius: 1,
                          bgcolor: 'rgba(255,255,255,0.05)',
                          color: 'text.secondary',
                        }}
                      />
                    </Stack>
                  </Box>
                </Stack>
              </Paper>

              {/* Formula Calculation Live Banner */}
              <Box
                sx={{
                  p: 2.25,
                  borderRadius: 2,
                  background: 'linear-gradient(135deg, rgba(139,92,246,0.12) 0%, rgba(99,102,241,0.08) 100%)',
                  border: '1px solid rgba(139,92,246,0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 2,
                }}
              >
                <Box
                  sx={{
                    width: 36,
                    height: 36,
                    borderRadius: '50%',
                    bgcolor: 'rgba(139,92,246,0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <FlashIcon sx={{ color: '#a78bfa', fontSize: 20 }} />
                </Box>

                <Box sx={{ flexGrow: 1 }}>
                  <Typography variant="caption" color="text.secondary" fontWeight={700} display="block">
                    {t('adminPortal.accounts.totalEffectiveLimitHeading', { roleLabel: aiQuotaDialog.user?.role === 'artist' ? t('adminPortal.accounts.roleArtistUpper', 'NGHỆ SĨ') : 'USER', defaultValue: 'TỔNG HẠN MỨC HIỆU LỰC MỚI CỦA {{roleLabel}}' })}
                  </Typography>
                  <Typography variant="subtitle1" fontWeight={900} sx={{ color: 'text.primary' }}>
                    {aiQuotaDialog.info?.unlimited ? t('adminPortal.accounts.unlimitedTitle', 'Không giới hạn') : (
                      <>
                        {(aiQuotaDialog.customAiLimit !== '' ? Number(aiQuotaDialog.customAiLimit) : (aiQuotaDialog.info?.tierLimit ?? 3)) +
                          Number(aiQuotaDialog.bonusAiQuota || 0)}{' '}
                        <span style={{ fontSize: 13, fontWeight: 600, color: '#a78bfa' }}>{t('adminPortal.accounts.requestsPer24h', 'yêu cầu / 24 giờ')}</span>
                      </>
                    )}
                  </Typography>
                </Box>
              </Box>
            </Stack>
          )}
        </DialogContent>

        <DialogActions sx={{ p: 3, pt: 1.5, borderTop: '1px solid', borderColor: 'divider', gap: 1 }}>
          <Button
            onClick={handleCloseAiQuota}
            disabled={aiQuotaDialog.saving}
            sx={{ borderRadius: 1.5, fontWeight: 700, px: 2.5, color: 'text.secondary' }}
          >
            {t('adminPortal.accounts.cancelBtn', 'Hủy bỏ')}
          </Button>
          <Button
            variant="contained"
            onClick={handleSaveAiQuota}
            disabled={aiQuotaDialog.saving || aiQuotaDialog.loading || aiQuotaDialog.info?.unlimited}
            sx={{
              borderRadius: 1.5,
              fontWeight: 800,
              px: 3.5,
              py: 1.1,
              background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
              boxShadow: '0 4px 14px rgba(139,92,246,0.4)',
              '&:hover': {
                background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)',
                boxShadow: '0 6px 20px rgba(139,92,246,0.6)',
              },
            }}
          >
            {aiQuotaDialog.saving ? <CircularProgress size={20} color="inherit" /> : t('adminPortal.accounts.updateQuotaBtn', 'Cập Nhật Hạn Mức')}
          </Button>
        </DialogActions>
      </Dialog>

    </Layout>

  );
}

export default Accounts;
