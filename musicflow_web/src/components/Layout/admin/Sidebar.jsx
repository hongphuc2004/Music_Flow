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
  Stack,
  Tooltip,
  useTheme,
  IconButton,
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  People as PeopleIcon,
  MusicNote as MusicNoteIcon,
  Category as CategoryIcon,
  PlaylistPlay as PlaylistIcon,
  Settings as SettingsIcon,
  Logout as LogoutIcon,
  Headphones as HeadphonesIcon,
  ViewSidebarRounded as SidebarIcon,
  WorkspacePremiumRounded as PremiumIcon,
  CampaignRounded as CampaignIcon,
} from '@mui/icons-material';
import useAppToast from '../../common/js/useAppToast';
import { preloadRoute } from '../../../utils/routePreload';
import { logout } from '../../../services/api';
import { useLanguage } from '../../../context/LanguageContext';

const drawerWidth = 260;
const collapsedDrawerWidth = 76;

function Sidebar({ desktopOpen = true, onToggleDesktop = () => {} }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';
  const collapsed = !desktopOpen;

  const menuItems = useMemo(() => [
    { text: t('admin.overview', 'Tổng Quan'), icon: <DashboardIcon sx={{ fontSize: 19 }} />, path: '/admin/dashboard', iconBg: '#6c63ff' },
    { text: t('admin.accounts', 'Tài Khoản'), icon: <PeopleIcon sx={{ fontSize: 19 }} />, path: '/admin/accounts', iconBg: '#0ea5e9' },
    { text: t('admin.songs', 'Bài Hát'), icon: <MusicNoteIcon sx={{ fontSize: 19 }} />, path: '/admin/songs', iconBg: '#00bcd4' },
    { text: t('admin.topics', 'Chủ Đề'), icon: <CategoryIcon sx={{ fontSize: 19 }} />, path: '/admin/topics', iconBg: '#f97316' },
    { text: t('admin.playlists', 'Playlists'), icon: <PlaylistIcon sx={{ fontSize: 19 }} />, path: '/admin/playlists', iconBg: '#10b981' },
    { text: t('admin.premium', 'Premium'), icon: <PremiumIcon sx={{ fontSize: 19 }} />, path: '/admin/premium', iconBg: '#f59e0b' },
    { text: t('admin.ads', 'Quảng Cáo'), icon: <CampaignIcon sx={{ fontSize: 19 }} />, path: '/admin/advertisements', iconBg: '#ec4899' },
    { text: t('admin.settings', 'Cài Đặt'), icon: <SettingsIcon sx={{ fontSize: 19 }} />, path: '/admin/settings', iconBg: '#64748b' },
  ], [t]);

  const handleLogout = async () => {
    await logout();
    showToast({
      severity: 'success',
      title: 'Success!',
      message: 'Admin signed out successfully.',
    });
    window.setTimeout(() => {
      navigate('/adminlogin');
    }, 650);
  };

  const renderSidebarContent = () => (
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
        <Tooltip title={collapsed ? t('adminPortal.sidebar.expandSidebar', 'Mở thanh bên') : ''} placement="right" arrow>
          <Box
            onClick={collapsed ? onToggleDesktop : () => navigate('/')}
            sx={{
              display: 'flex',
              alignItems: 'center',
              gap: collapsed ? 0 : 1.5,
              cursor: 'pointer',
              userSelect: 'none',
              '&:hover .brand-icon-container': {
                transform: 'scale(1.05)',
                boxShadow: isDark ? '0 0 16px rgba(108, 99, 255, 0.4)' : '0 0 12px rgba(108, 99, 255, 0.25)',
              },
              '&:hover .brand-text': {
                opacity: 0.85,
              },
              '&:hover .brand-logo-icon': {
                opacity: collapsed ? 0 : 1,
              },
              '&:hover .brand-open-icon': {
                opacity: collapsed ? 1 : 0,
              },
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
                bgcolor: isDark ? 'rgba(108, 99, 255, 0.15)' : 'rgba(108, 99, 255, 0.12)',
                border: isDark ? '1px solid rgba(108, 99, 255, 0.3)' : '1px solid rgba(108, 99, 255, 0.25)',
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
              {collapsed && (
                <SidebarIcon
                  className="brand-open-icon"
                  sx={{
                    position: 'absolute',
                    color: isDark ? '#a78bfa' : '#6c63ff',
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
                fontSize: 16,
                letterSpacing: -0.5,
                background: 'linear-gradient(90deg, #6c63ff, #00bcd4)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                transition: 'opacity 0.2s ease',
              }}
            >
              MusicFlow
            </Typography>
          </Box>
        </Tooltip>
        {!collapsed && (
          <Tooltip title={t('adminPortal.sidebar.collapseSidebar', 'Thu gọn thanh bên')} placement="right" arrow>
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

      {/* Menu List */}
      <Box sx={{ flexGrow: 1, overflowY: 'auto', overflowX: 'hidden', py: 1 }}>
        <Box sx={{ px: collapsed ? 1 : 2, mb: collapsed ? 1.5 : 3 }}>
          <Typography
            variant="caption"
            sx={{
              px: 1.5,
              pb: 0.75,
              pt: 1,
              display: collapsed ? 'none' : 'block',
              fontWeight: 900,
              color: isDark ? 'rgba(255, 255, 255, 0.45)' : 'rgba(0, 0, 0, 0.55)',
              letterSpacing: 1.6,
              fontSize: 10,
              textTransform: 'uppercase',
            }}
          >
            {t('adminPortal.sidebar.system', 'Hệ Thống')}
          </Typography>
          <List dense disablePadding sx={{ mt: 0.5 }}>
            {menuItems.map((item) => {
              const isActive = location.pathname === item.path;
              const buttonContent = (
                <ListItemButton
                  onClick={() => startTransition(() => navigate(item.path))}
                  onPointerEnter={() => preloadRoute(item.path)}
                  onFocus={() => preloadRoute(item.path)}
                  selected={isActive}
                  sx={{
                    borderRadius: 2.5,
                    minHeight: 48,
                    py: 1.05,
                    px: collapsed ? 0 : undefined,
                    pl: collapsed ? 0 : (isActive ? 2.25 : 1.75),
                    justifyContent: collapsed ? 'center' : 'flex-start',
                    transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                    borderLeft: isActive ? '4px solid #6c63ff' : '0px solid transparent',
                    bgcolor: isActive
                      ? (isDark ? 'rgba(108, 99, 255, 0.14) !important' : 'rgba(108, 99, 255, 0.08) !important')
                      : 'transparent',
                    boxShadow: isActive
                      ? (isDark ? 'inset 0 0 10px rgba(108, 99, 255, 0.2), 0 2px 8px rgba(0,0,0,0.1)' : 'inset 0 0 6px rgba(108, 99, 255, 0.12)')
                      : 'none',
                    '&:hover': {
                      bgcolor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
                      transform: collapsed ? 'none' : 'translateX(4px)',
                    },
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: collapsed ? 0 : 44,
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
                        boxShadow: isActive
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
                  {!collapsed && (
                    <ListItemText
                      primary={item.text}
                      primaryTypographyProps={{
                        fontWeight: isActive ? 800 : 600,
                        fontSize: 14,
                        color: isActive
                          ? (isDark ? '#fff' : '#6c63ff')
                          : (isDark ? 'rgba(255, 255, 255, 0.72)' : 'rgba(0, 0, 0, 0.68)'),
                        transition: 'all 0.2s ease',
                      }}
                    />
                  )}
                </ListItemButton>
              );

              return (
                <ListItem key={item.text} disablePadding sx={{ display: 'block', mb: 0.9 }}>
                  {collapsed ? (
                    <Tooltip title={item.text} placement="right" arrow>
                      {buttonContent}
                    </Tooltip>
                  ) : (
                    buttonContent
                  )}
                </ListItem>
              );
            })}
          </List>
        </Box>
      </Box>

      <Divider sx={{ borderColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)', my: 1, mx: collapsed ? 1 : 2 }} />

      {/* Footer Area with logout button */}
      <Box sx={{ p: collapsed ? 1 : 2, pb: 2.5 }}>
        {collapsed ? (
          <Tooltip title={t('adminPortal.sidebar.logout', 'Đăng xuất')} placement="right" arrow>
            <ListItemButton
              onClick={handleLogout}
              sx={{
                minHeight: 46,
                borderRadius: 2.5,
                justifyContent: 'center',
                color: '#ff4d4d',
                bgcolor: isDark ? 'rgba(255, 77, 77, 0.05)' : 'rgba(255, 77, 77, 0.04)',
                '&:hover': {
                  bgcolor: 'rgba(255, 77, 77, 0.12)',
                },
              }}
            >
              <LogoutIcon size="small" />
            </ListItemButton>
          </Tooltip>
        ) : (
          <ListItemButton
            onClick={handleLogout}
            sx={{
              minHeight: 46,
              borderRadius: 2.5,
              px: 2,
              color: '#ff4d4d',
              bgcolor: isDark ? 'rgba(255, 77, 77, 0.05)' : 'rgba(255, 77, 77, 0.04)',
              '&:hover': {
                bgcolor: 'rgba(255, 77, 77, 0.12)',
              },
            }}
          >
            <ListItemIcon sx={{ minWidth: 36, color: 'inherit' }}>
              <LogoutIcon size="small" />
            </ListItemIcon>
            <ListItemText
              primary={t('admin.logout', 'Đăng xuất')}
              primaryTypographyProps={{
                fontWeight: 700,
                fontSize: 13.5,
              }}
            />
          </ListItemButton>
        )}
      </Box>
    </Stack>
  );

  return (
    <Drawer
      variant="permanent"
      sx={{
        width: collapsed ? collapsedDrawerWidth : drawerWidth,
        flexShrink: 0,
        '& .MuiDrawer-paper': {
          width: collapsed ? collapsedDrawerWidth : drawerWidth,
          boxSizing: 'border-box',
          bgcolor: isDark ? '#0b0f19' : '#fff',
          color: 'text.primary',
          borderRight: isDark ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(0,0,0,0.06)',
          transition: (theme) => theme.transitions.create('width', {
            duration: theme.transitions.duration.shorter,
          }),
          overflowX: 'hidden',
        },
      }}
    >
      {renderSidebarContent()}
    </Drawer>
  );
}

export default Sidebar;
