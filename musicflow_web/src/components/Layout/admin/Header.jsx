import { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  Avatar,
  Box,
  Stack,
  Tooltip,
  InputBase,
  Paper,
  Popper,
  ClickAwayListener,
  List,
  ListItemButton,
  ListItemAvatar,
  ListItemText,
  Divider,
  CircularProgress,
  Popover,
} from '@mui/material';
import {
  Search as SearchIcon,
  DarkModeRounded as DarkModeIcon,
  LightModeRounded as LightModeIcon,
  MusicNoteRounded as MusicNoteIcon,
  PersonRounded as PersonIcon,
} from '@mui/icons-material';
import { styled, alpha } from '@mui/material/styles';
import useAppToast from '../../common/js/useAppToast';
import { logout } from '../../../services/api';
import { songsApi, accountsApi, adminNotificationsApi } from '../../../services/admin.service';
import { ColorModeContext } from '../../../context/ColorModeContext';
import LanguageSelectButton from '../../common/ui/LanguageSelectButton';
import NotificationBellButton from '../../common/ui/NotificationBellButton';
import NotificationPanel from '../../common/ui/NotificationPanel';
import { useLanguage } from '../../../context/LanguageContext';

const drawerWidth = 260;
const collapsedDrawerWidth = 76;
const ADMIN_READ_NOTI_KEY = 'adminReadNotificationIds';

const readSavedNotiIds = () => {
  try {
    const raw = localStorage.getItem(ADMIN_READ_NOTI_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
};

const saveReadNotiIds = (idSet) => {
  try {
    localStorage.setItem(ADMIN_READ_NOTI_KEY, JSON.stringify([...idSet].slice(-100)));
  } catch {
    // Ignore storage quota errors
  }
};

const Search = styled('div')(({ theme }) => ({
  position: 'relative',
  borderRadius: 8,
  backgroundColor: theme.palette.mode === 'dark'
    ? alpha(theme.palette.common.white, 0.05)
    : alpha(theme.palette.common.black, 0.05),
  '&:hover': {
    backgroundColor: theme.palette.mode === 'dark'
      ? alpha(theme.palette.common.white, 0.08)
      : alpha(theme.palette.common.black, 0.08),
  },
  marginRight: 0,
  marginLeft: 0,
  width: '100%',
}));

const SearchIconWrapper = styled('div')(({ theme }) => ({
  padding: theme.spacing(0, 2),
  height: '100%',
  position: 'absolute',
  pointerEvents: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: theme.palette.text.secondary,
}));

const StyledInputBase = styled(InputBase)(({ theme }) => ({
  color: 'inherit',
  width: '100%',
  '& .MuiInputBase-input': {
    padding: theme.spacing(1, 1.5, 1, 0),
    paddingLeft: `calc(1em + ${theme.spacing(4)})`,
    width: '100%',
    fontSize: '14px',
  },
}));

function Header({ title, desktopSidebarOpen = true }) {
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = useState(null);
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const colorMode = useContext(ColorModeContext);

  // Quick search state
  const searchBoxRef = useRef(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState({ songs: [], accounts: [] });

  // Notifications state
  const [notifications, setNotifications] = useState([]);
  const [notiAnchorEl, setNotiAnchorEl] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const loadNotifications = async () => {
      try {
        const res = await adminNotificationsApi.getAll();
        if (!cancelled && res.data?.success) {
          const readIds = readSavedNotiIds();
          const list = (res.data.data || []).map((n) => ({
            ...n,
            isRead: readIds.has(n._id),
          }));
          setNotifications(list);
        }
      } catch (err) {
        console.warn('Failed to fetch admin notifications:', err);
      }
    };

    loadNotifications();
    const interval = setInterval(loadNotifications, 60000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const q = searchTerm.trim();
    if (!q) {
      setSearchResults({ songs: [], accounts: [] });
      setSearchLoading(false);
      return undefined;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchLoading(true);
      try {
        const [songsRes, accountsRes] = await Promise.all([
          songsApi.getAll({ page: 1, limit: 5, search: q }),
          accountsApi.getAll(),
        ]);
        if (cancelled) return;

        const songs = songsRes.data?.songs || [];
        const normQ = q.toLowerCase();
        const accounts = (accountsRes.data?.accounts || [])
          .filter(
            (acc) =>
              String(acc.name || '').toLowerCase().includes(normQ) ||
              String(acc.email || '').toLowerCase().includes(normQ)
          )
          .slice(0, 4);

        setSearchResults({ songs, accounts });
      } catch {
        if (!cancelled) setSearchResults({ songs: [], accounts: [] });
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchTerm]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleMarkAsRead = (id) => {
    const readIds = readSavedNotiIds();
    readIds.add(id);
    saveReadNotiIds(readIds);
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, isRead: true } : n))
    );
  };

  const handleMarkAllAsRead = () => {
    const readIds = readSavedNotiIds();
    notifications.forEach((n) => readIds.add(n._id));
    saveReadNotiIds(readIds);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) return;
    setSearchOpen(false);
    navigate(`/admin/songs?search=${encodeURIComponent(q)}`);
  };

  const handleMenu = (event) => setAnchorEl(event.currentTarget);
  const handleClose = () => setAnchorEl(null);

  const handleLogout = async () => {
    await logout();
    showToast({
      severity: 'success',
      title: 'Success!',
      message: 'Admin signed out successfully.',
    });
    window.setTimeout(() => {
      window.location.replace('/adminlogin');
    }, 650);
  };

  return (
    <AppBar
      position="fixed"
      elevation={0}
      sx={{
        width: {
          xs: '100%',
          md: `calc(100% - ${desktopSidebarOpen ? drawerWidth : collapsedDrawerWidth}px)`,
        },
        ml: {
          xs: 0,
          md: `${desktopSidebarOpen ? drawerWidth : collapsedDrawerWidth}px`,
        },
        color: 'text.primary',
        background: (theme) => theme.palette.mode === 'dark'
          ? 'rgba(11, 15, 25, 0.85)'
          : 'rgba(255, 255, 255, 0.85)',
        backdropFilter: 'blur(18px)',
        borderBottom: (theme) => theme.palette.mode === 'dark'
          ? '1px solid rgba(255, 255, 255, 0.08)'
          : '1px solid rgba(20, 33, 61, 0.08)',
        transition: (theme) => theme.transitions.create(['width', 'margin-left'], {
          duration: theme.transitions.duration.shorter,
        }),
      }}
    >
      <Toolbar>
        <Typography variant="h6" noWrap component="div" sx={{ fontWeight: 800, fontSize: 16 }}>
          {title}
        </Typography>

        <Box sx={{ flexGrow: 1 }} />

        <ClickAwayListener onClickAway={() => setSearchOpen(false)}>
          <Box
            ref={searchBoxRef}
            component="form"
            onSubmit={handleSearchSubmit}
            sx={{ mr: 2, width: { xs: 180, sm: 260, md: 310 }, flexShrink: 0 }}
          >
            <Search>
              <SearchIconWrapper>
                <SearchIcon fontSize="small" />
              </SearchIconWrapper>
              <StyledInputBase
                value={searchTerm}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder={t('common.searchPlaceholder', 'Tìm kiếm bài hát, nghệ sĩ...')}
                inputProps={{ 'aria-label': 'search' }}
              />
            </Search>

            <Popper
              open={searchOpen && Boolean(searchTerm.trim())}
              anchorEl={searchBoxRef.current}
              placement="bottom-start"
              sx={{ zIndex: 1300, width: 340, maxWidth: '90vw' }}
            >
              <Paper
                elevation={8}
                sx={{
                  mt: 1,
                  borderRadius: 2,
                  overflow: 'hidden',
                  border: '1px solid',
                  borderColor: 'divider',
                  maxHeight: 380,
                  overflowY: 'auto',
                }}
              >
                {searchLoading ? (
                  <Box sx={{ p: 2, display: 'flex', justifyContent: 'center' }}>
                    <CircularProgress size={20} />
                  </Box>
                ) : searchResults.songs.length === 0 && searchResults.accounts.length === 0 ? (
                  <Typography variant="body2" color="text.secondary" sx={{ p: 2, textAlign: 'center' }}>
                    Không tìm thấy kết quả phù hợp.
                  </Typography>
                ) : (
                  <List dense disablePadding>
                    {searchResults.songs.length > 0 && (
                      <>
                        <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ px: 2, pt: 1.5, pb: 0.5, display: 'block' }}>
                          BÀI HÁT
                        </Typography>
                        {searchResults.songs.map((song) => (
                          <ListItemButton
                            key={song._id}
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/admin/songs?search=${encodeURIComponent(song.title || '')}`);
                            }}
                          >
                            <ListItemAvatar>
                              <Avatar src={song.imageUrl} variant="rounded" sx={{ width: 34, height: 34 }}>
                                <MusicNoteIcon fontSize="small" />
                              </Avatar>
                            </ListItemAvatar>
                            <ListItemText
                              primary={song.title}
                              secondary={song.artist || song.artists?.map((a) => a.name).join(', ')}
                              primaryTypographyProps={{ noWrap: true, fontWeight: 700, fontSize: 13 }}
                              secondaryTypographyProps={{ noWrap: true, fontSize: 12 }}
                            />
                          </ListItemButton>
                        ))}
                      </>
                    )}

                    {searchResults.songs.length > 0 && searchResults.accounts.length > 0 && <Divider />}

                    {searchResults.accounts.length > 0 && (
                      <>
                        <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ px: 2, pt: 1.5, pb: 0.5, display: 'block' }}>
                          TÀI KHOẢN / NGHỆ SĨ
                        </Typography>
                        {searchResults.accounts.map((acc) => (
                          <ListItemButton
                            key={`${acc.role}-${acc._id}`}
                            onClick={() => {
                              setSearchOpen(false);
                              navigate(`/admin/accounts?search=${encodeURIComponent(acc.email || acc.name || '')}`);
                            }}
                          >
                            <ListItemAvatar>
                              <Avatar src={acc.avatar} sx={{ width: 34, height: 34 }}>
                                <PersonIcon fontSize="small" />
                              </Avatar>
                            </ListItemAvatar>
                            <ListItemText
                              primary={acc.name || acc.email}
                              secondary={`${acc.role?.toUpperCase() || 'USER'} · ${acc.email}`}
                              primaryTypographyProps={{ noWrap: true, fontWeight: 700, fontSize: 13 }}
                              secondaryTypographyProps={{ noWrap: true, fontSize: 12 }}
                            />
                          </ListItemButton>
                        ))}
                      </>
                    )}
                  </List>
                )}
              </Paper>
            </Popper>
          </Box>
        </ClickAwayListener>

        <Stack direction="row" spacing={1.5} alignItems="center">
          <LanguageSelectButton />
          <Tooltip title={colorMode?.mode === 'dark' ? t('header.lightMode', 'Bật chế độ sáng') : t('header.darkMode', 'Bật chế độ tối')}>
            <IconButton onClick={colorMode?.toggleColorMode} color="inherit" sx={{ p: 1 }}>
              {colorMode?.mode === 'dark' ? <LightModeIcon sx={{ color: '#fbbf24' }} /> : <DarkModeIcon />}
            </IconButton>
          </Tooltip>

          <NotificationBellButton
            onClick={(e) => setNotiAnchorEl(e.currentTarget)}
            hasUnread={unreadCount > 0}
            unreadCount={unreadCount}
            title="Thông báo hệ thống"
          />

          <Popover
            open={Boolean(notiAnchorEl)}
            anchorEl={notiAnchorEl}
            onClose={() => setNotiAnchorEl(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            PaperProps={{ sx: { mt: 1, borderRadius: 2.5, overflow: 'hidden', bgcolor: 'transparent', boxShadow: 'none' } }}
          >
            <NotificationPanel
              notifications={notifications}
              onMarkAsRead={handleMarkAsRead}
              onMarkAllAsRead={handleMarkAllAsRead}
              onItemClick={(noti) => {
                setNotiAnchorEl(null);
                const q = noti?.metadata?.songTitle || '';
                navigate(q ? `/admin/songs?search=${encodeURIComponent(q)}` : '/admin/songs');
              }}
            />
          </Popover>

          <IconButton onClick={handleMenu} color="inherit" sx={{ p: 0.5 }}>
            <Avatar sx={{ width: 35, height: 35, bgcolor: '#6c63ff', color: '#fff', fontWeight: 700, fontSize: 14 }}>
              A
            </Avatar>
          </IconButton>
        </Stack>

        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={handleClose}
          transformOrigin={{ horizontal: 'right', vertical: 'top' }}
          anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
          PaperProps={{
            sx: {
              mt: 1,
              minWidth: 160,
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
              boxShadow: '0 10px 25px rgba(0,0,0,0.1)',
            },
          }}
        >
          <MenuItem disabled sx={{ fontSize: 13, fontWeight: 700, opacity: 1 }}>
            {t('header.adminAccount', 'Tài khoản Admin')}
          </MenuItem>
          <MenuItem onClick={handleLogout} sx={{ color: 'error.main', fontWeight: 600, fontSize: 14 }}>
            {t('common.signOut', 'Đăng xuất')}
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
}

export default Header;
