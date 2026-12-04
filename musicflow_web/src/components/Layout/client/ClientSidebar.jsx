import { startTransition, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  Drawer,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
  Box,
  Divider,
  Avatar,
  Chip,
  IconButton,
  Stack,
  Paper,
  Tooltip,
  useTheme,
} from '@mui/material';
import {
  Home as HomeIcon,
  Explore as ExploreIcon,
  AlbumRounded as AlbumIcon,
  LibraryMusic as LibraryMusicIcon,
  CategoryOutlined as CategoryIcon,
  EqualizerRounded as EqualizerIcon,
  Person as PersonIcon,
  Logout as LogoutIcon,
  LoginRounded as LoginIcon,
  Headphones as HeadphonesIcon,
  MicExternalOnOutlined,
  AutoAwesomeRounded as SparklesIcon,
  ViewSidebarRounded as SidebarIcon,
} from '@mui/icons-material';
import useAppToast from '../../../components/common/js/useAppToast';
import useClientSession from '../../../hooks/useClientSession';
import { preloadRoute } from '../../../utils/routePreload';
import { logout } from '../../../services/api';
import { useLanguage } from '../../../context/LanguageContext';
import ClientSidebarPremiumBanner from './ClientSidebarPremiumBanner';
import { AccountSwitcherMenu } from './AccountSwitcherMenu';

const drawerWidth = 260;
const collapsedDrawerWidth = 76;

function ClientSidebar({
  mobileOpen = false,
  desktopOpen = true,
  onToggleDesktop = () => {},
  onClose = () => {},
  onLogoutSuccess = () => {},
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const { isLoggedIn, userName, userAvatar } = useClientSession();

  const menuGroups = useMemo(() => [
    {
      title: t('nav.exploreGroup', 'KHÁM PHÁ'),
      items: [
        { text: t('nav.home', 'Trang Chủ'), icon: <HomeIcon sx={{ fontSize: 19 }} />, path: '/', iconBg: '#6c63ff' },
        { text: t('nav.discover', 'Khám Phá'), icon: <ExploreIcon sx={{ fontSize: 19 }} />, path: '/discover', iconBg: '#0ea5e9' },
        { text: t('nav.albums', 'Album'), icon: <AlbumIcon sx={{ fontSize: 19 }} />, path: '/albums', iconBg: '#ec4899' },
        { text: t('nav.genres', 'Thể Loại'), icon: <CategoryIcon sx={{ fontSize: 19 }} />, path: '/genres', iconBg: '#f97316' },
        { text: t('nav.rankings', 'Bảng Xếp Hạng'), icon: <EqualizerIcon sx={{ fontSize: 19 }} />, path: '/rankings', iconBg: '#10b981' },
        { text: t('nav.aiMood', 'AI Mood Music'), icon: <SparklesIcon sx={{ fontSize: 19 }} />, path: '/ai-mood', isAi: true, iconBg: 'linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%)' },
      ],
    },
    {
      title: t('nav.personalGroup', 'CÁ NHÂN'),
      items: [
        { text: t('nav.library', 'Thư Viện'), icon: <LibraryMusicIcon sx={{ fontSize: 19 }} />, path: '/library', iconBg: '#3b82f6' },
        { text: t('nav.profile', 'Tài Khoản'), icon: <PersonIcon sx={{ fontSize: 19 }} />, path: '/profile', iconBg: '#ef4444' },
      ],
    },
  ], [t]);

  const handleNavigate = (path) => {
    const privatePaths = ['/library', '/profile', '/ai-mood', '/favorites'];
    if (!isLoggedIn && privatePaths.includes(path)) {
      showToast({
        severity: 'info',
        title: t('auth.loginRequiredTitle', 'Cần đăng nhập'),
        message: t('auth.loginRequired', 'Vui lòng đăng nhập để sử dụng chức năng này.'),
      });
      onClose();
      return;
    }

    startTransition(() => navigate(path));
    onClose();
  };

  const handleLogout = async () => {
    await logout();
    onClose();
    onLogoutSuccess();
    showToast({
      severity: 'success',
      title: t('auth.logoutSuccessTitle', 'Thành công!'),
      message: t('auth.logoutSuccess', 'Bạn đã đăng xuất khỏi tài khoản.'),
    });
    navigate('/');
  };

  const handleLogin = () => {
    onClose();
    navigate('/?auth=login');
  };

  const handleArtistLogin = () => {
    onClose();
    if (localStorage.getItem('role') === 'artist') {
      navigate('/artist/dashboard');
    } else {
      navigate('/artist/dashboard?auth=login');
    }
  };

  const renderSidebarContent = (collapsed = false, showDesktopToggle = false) => (
    <Stack sx={{ height: '100%', width: collapsed ? collapsedDrawerWidth : drawerWidth, overflowX: 'hidden' }}>
      {/* Brand Logo Header */}
      <Toolbar
        sx={{
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          pt: 2.5,
          px: collapsed ? 1 : 2.5,
          overflow: 'hidden',
        }}
      >
        <Tooltip title={collapsed && showDesktopToggle ? t('nav.openSidebar', 'Mở thanh bên') : ''} placement="right" arrow>
        <Box
          onClick={collapsed && showDesktopToggle ? onToggleDesktop : () => handleNavigate('/')}

          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: collapsed ? 0 : 1.5,
            cursor: 'pointer',
            userSelect: 'none',
            '&:hover .brand-icon-container': {
              transform: 'scale(1.05)',
              boxShadow: isDark ? '0 0 16px rgba(34, 211, 238, 0.4)' : '0 0 12px rgba(20, 184, 166, 0.25)',
            },
            '&:hover .brand-text': {
              opacity: 0.85,
            },
            '&:hover .brand-logo-icon': {
              opacity: collapsed && showDesktopToggle ? 0 : 1,
            },
            '&:hover .brand-open-icon': {
              opacity: collapsed && showDesktopToggle ? 1 : 0,
            },
            transition: 'all 0.2s ease',
          }}
        >
            <Box
              className="brand-icon-container"
              sx={{
                display: 'flex',
                position: 'relative',
                alignItems: 'center',
                justifyContent: 'center',
                width: 38,
                height: 38,
                borderRadius: '50%',
                bgcolor: isDark ? 'rgba(108, 99, 255, 0.18)' : 'rgba(108, 99, 255, 0.12)',
                border: isDark ? '1px solid rgba(108, 99, 255, 0.35)' : '1px solid rgba(108, 99, 255, 0.25)',
                overflow: 'hidden',
                flexShrink: 0,
                transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
              }}
            >
              <Box
                component="img"
                src="/logo.png"
                alt="MusicFlow Logo"
                className="brand-logo-icon"
                sx={{
                  width: 28,
                  height: 28,
                  objectFit: 'contain',
                  filter: 'drop-shadow(0 2px 6px rgba(0, 188, 212, 0.45))',
                  opacity: 1,
                  transition: 'opacity 0.16s ease',
                }}
              />
              {collapsed && showDesktopToggle && (
                <SidebarIcon
                  className="brand-open-icon"
                  sx={{
                    position: 'absolute',
                    color: isDark ? '#8c85ff' : '#6c63ff',
                    fontSize: 22,
                    opacity: 0,
                    transition: 'opacity 0.16s ease',
                  }}
                />
              )}
            </Box>
            <Typography
              variant="h6"
              noWrap
              component="div"
              className="brand-text"
              sx={{
                display: collapsed ? 'none' : 'block',
                fontWeight: 900,
                fontSize: 20,
                letterSpacing: -0.6,
                background: 'linear-gradient(135deg, #8c85ff 0%, #6c63ff 50%, #00bcd4 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                transition: 'opacity 0.2s ease',
              }}
            >
              MusicFlow
            </Typography>
          </Box>
        </Tooltip>
        {!collapsed && showDesktopToggle && (
          <Tooltip title={t('nav.collapseSidebar', 'Thu gọn thanh bên')} placement="right" arrow>
            <IconButton
              size="small"
              onClick={onToggleDesktop}
              sx={{
                width: 32,
                height: 32,
                flexShrink: 0,
                color: 'text.secondary',
                '&:hover': {
                  color: '#6c63ff',
                  bgcolor: isDark ? 'rgba(108,99,255,0.12)' : 'rgba(108,99,255,0.08)',
                },
              }}
            >
              <SidebarIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
      </Toolbar>

      <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)', my: 2, mx: collapsed ? 1 : 2 }} />

      {/* Menu Groups */}
      <Box sx={{ flexGrow: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}>
        {menuGroups.map((group) => (
          <Box key={group.title} sx={{ px: collapsed ? 1 : 2, mb: collapsed ? 1.5 : 3 }}>
            <Typography
              variant="caption"
              sx={{
                px: 1.5,
                pb: 0.75,
                pt: 1,
                display: collapsed ? 'none' : 'block',
                fontWeight: 850,
                color: isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.5)',
                letterSpacing: 1.5,
                fontSize: 10.5,
              }}
            >
              {group.title}
            </Typography>
            <List dense disablePadding>
              {group.items.map((item) => {
                const active = location.pathname === item.path;
                const isAi = item.isAi;
                return (
                  <ListItem key={item.text} disablePadding sx={{ mb: 1.1 }}>
                    <Tooltip title={collapsed ? item.text : ''} placement="right" arrow>
                    <ListItemButton
                      onClick={() => handleNavigate(item.path)}
                      onPointerEnter={() => preloadRoute(item.path)}
                      onFocus={() => preloadRoute(item.path)}
                      selected={active}
                      sx={{
                        borderRadius: 2.5,
                        minHeight: 48,
                        py: 1.1,
                        position: 'relative',
                        px: collapsed ? 0 : undefined,
                        pl: collapsed ? 0 : (active ? 2.5 : 2),
                        justifyContent: collapsed ? 'center' : 'flex-start',
                        transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                        willChange: 'transform',
                        borderLeft: active
                          ? `4px solid ${isAi ? '#8b5cf6' : '#6c63ff'}`
                          : '0px solid transparent',
                        bgcolor: active
                          ? isAi
                            ? (isDark ? 'rgba(139, 92, 246, 0.14) !important' : 'rgba(139, 92, 246, 0.09) !important')
                            : (isDark ? 'rgba(108, 99, 255, 0.14) !important' : 'rgba(108, 99, 255, 0.08) !important')
                          : isAi
                            ? (isDark ? 'rgba(139, 92, 246, 0.05)' : 'rgba(139, 92, 246, 0.04)')
                            : 'transparent',
                        boxShadow: active
                          ? isAi
                            ? (isDark ? 'inset 0 0 10px rgba(139, 92, 246, 0.2)' : 'inset 0 0 6px rgba(139, 92, 246, 0.12)')
                            : (isDark ? 'inset 0 0 10px rgba(108, 99, 255, 0.2), 0 2px 8px rgba(0,0,0,0.1)' : 'inset 0 0 6px rgba(108, 99, 255, 0.12)')
                          : 'none',
                        '&:hover': {
                          bgcolor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
                          transform: collapsed ? 'none' : 'translateX(4px)',
                        },
                      }}
                    >
                      <ListItemIcon
                        sx={{
                          minWidth: collapsed ? 0 : 46,
                          justifyContent: 'center',
                        }}
                      >
                        <Box
                          sx={{
                            width: 32,
                            height: 32,
                            borderRadius: '9px',
                            background: item.iconBg || '#6c63ff',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: active
                              ? '0 4px 12px rgba(108, 99, 255, 0.35)'
                              : '0 2px 6px rgba(0, 0, 0, 0.2)',
                            transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                            '.MuiListItemButton-root:hover &': {
                              transform: 'scale(1.06)',
                            },
                          }}
                        >
                          {item.icon}
                        </Box>
                      </ListItemIcon>
                      <ListItemText
                        sx={{ display: collapsed ? 'none' : 'block' }}
                        primary={item.text}
                        primaryTypographyProps={{
                          fontWeight: active ? 800 : 600,
                          fontSize: 14.5,
                          color: active
                            ? isAi
                              ? (isDark ? '#c4b5fd' : '#7c3aed')
                              : (isDark ? '#fff' : '#6c63ff')
                            : (isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(0, 0, 0, 0.68)'),
                          transition: 'all 0.2s ease',
                        }}
                      />
                      {/* AI Badge */}
                      {isAi && (
                        <Chip
                          label="AI"
                          size="small"
                          sx={{
                            position: collapsed ? 'absolute' : 'static',
                            top: collapsed ? 3 : 'auto',
                            right: collapsed ? 3 : 'auto',
                            height: collapsed ? 14 : 18,
                            fontSize: collapsed ? 7 : 9,
                            fontWeight: 800,
                            letterSpacing: '0.05em',
                            borderRadius: 1,
                            background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                            color: '#fff',
                            border: 'none',
                            '& .MuiChip-label': { px: collapsed ? 0.45 : 0.75 },
                          }}
                        />
                      )}
                    </ListItemButton>
                    </Tooltip>
                  </ListItem>
                );
              })}
            </List>
          </Box>
        ))}
      </Box>

      {/* Footer Area */}
      <Stack spacing={1.5} sx={{ p: collapsed ? 1 : 2, mt: 'auto' }}>
        {/* Zing MP3 Style Banner khi nghe bài hát Premium */}
        <ClientSidebarPremiumBanner collapsed={collapsed} />

        {/* Artist Studio Call-to-action */}
        {!isLoggedIn && !collapsed && (
          <Paper
            onClick={handleArtistLogin}
            sx={{
              p: 1.5,
              borderRadius: 3,
              background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
              color: '#fff',
              cursor: 'pointer',
              border: '1px solid rgba(255,255,255,0.12)',
              transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
              boxShadow: '0 4px 14px rgba(99, 102, 241, 0.25)',
              '&:hover': {
                transform: 'translateY(-2px)',
                boxShadow: '0 8px 22px rgba(99, 102, 241, 0.4)',
                borderColor: 'rgba(255,255,255,0.25)',
              }
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center">
              <Avatar sx={{ bgcolor: 'rgba(255,255,255,0.2)', width: 34, height: 34 }}>
                <MicExternalOnOutlined sx={{ color: '#fff', fontSize: 18 }} />
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 800, fontSize: 13 }}>Artist Studio</Typography>
                <Typography variant="caption" sx={{ opacity: 0.85, display: 'block', fontSize: 9.5 }} noWrap>
                  {t('nav.forArtists', 'Dành cho nghệ sĩ sáng tạo')}
                </Typography>
              </Box>
            </Stack>
          </Paper>
        )}

        {/* User Account Section - Lucian UX/UI Prompt #037 Account Switcher Menu */}
        {isLoggedIn ? (
          <AccountSwitcherMenu
            userName={userName}
            userEmail={localStorage.getItem('userEmail') || localStorage.getItem('email') || ''}
            userAvatar={userAvatar}
            userRole={localStorage.getItem('role') || 'user'}
            collapsed={collapsed}
            onLogout={handleLogout}
            onNavigate={handleNavigate}
          />
        ) : (
          <Tooltip title={collapsed ? t('header.login', 'Đăng nhập') : ''} placement="right" arrow>
          <ListItemButton
            onClick={handleLogin}
            sx={{
              borderRadius: 3,
              minHeight: 44,
              bgcolor: isDark ? 'rgba(108, 99, 255, 0.15)' : 'rgba(108, 99, 255, 0.09)',
              border: isDark ? '1px solid rgba(108, 99, 255, 0.3)' : '1px solid rgba(108, 99, 255, 0.25)',
              color: isDark ? '#8c85ff' : '#6c63ff',
              display: 'flex',
              justifyContent: 'center',
              gap: 1,
              transition: 'all 0.3s ease',
              '&:hover': {
                bgcolor: isDark ? 'rgba(108, 99, 255, 0.25)' : 'rgba(108, 99, 255, 0.16)',
                boxShadow: isDark ? '0 4px 14px rgba(108, 99, 255, 0.25)' : '0 4px 12px rgba(108, 99, 255, 0.12)',
                transform: 'translateY(-1.5px)',
              },
            }}
          >
            <LoginIcon sx={{ fontSize: 18 }} />
            {!collapsed && <Typography fontWeight={700} variant="body2" sx={{ fontSize: 13.5 }}>{t('header.login', 'Đăng Nhập')}</Typography>}
          </ListItemButton>
          </Tooltip>
        )}
      </Stack>
    </Stack>
  );

  const drawerPaperStyles = {
    width: drawerWidth,
    boxSizing: 'border-box',
    color: isDark ? '#fff' : 'text.primary',
    background: isDark
      ? 'linear-gradient(180deg, rgba(8, 12, 22, 0.78) 0%, rgba(5, 7, 14, 0.85) 100%)'
      : 'linear-gradient(180deg, rgba(255, 255, 255, 0.82) 0%, rgba(248, 250, 252, 0.88) 100%)',
    backdropFilter: 'blur(36px) saturate(200%)',
    overflowX: 'hidden',
    borderRight: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid rgba(0,0,0,0.06)',
    transition: 'width 0.22s ease, background 0.3s ease, border-color 0.3s ease',
  };

  return (
    <>
      <Drawer
        variant="permanent"
        open={desktopOpen}
        sx={{
          display: { xs: 'none', md: 'block' },
          width: desktopOpen ? drawerWidth : collapsedDrawerWidth,
          flexShrink: 0,
          transition: 'width 0.22s ease',
          overflowX: 'hidden',
          '& .MuiDrawer-paper': {
            ...drawerPaperStyles,
            width: desktopOpen ? drawerWidth : collapsedDrawerWidth,
            overflowX: 'hidden',
          },
        }}
      >
        {renderSidebarContent(!desktopOpen, true)}
      </Drawer>
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', md: 'none' },
          '& .MuiDrawer-paper': {
            ...drawerPaperStyles,
            overflowX: 'hidden',
          },
        }}
      >
        {renderSidebarContent(false, false)}
      </Drawer>
    </>
  );
}

export default ClientSidebar;
