import { startTransition, useMemo, useState, useEffect } from 'react';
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
  Button, ButtonBase,
  IconButton,
  Stack,

  Tooltip,
  useTheme,
} from '@mui/material';
import {
  FavoriteBorderRounded, HistoryRounded, ExpandMoreRounded,
  HomeOutlined as HomeIcon,
  ExploreOutlined as ExploreIcon,
  AlbumRounded as AlbumIcon,
  LibraryMusicOutlined as LibraryMusicIcon,
  CategoryOutlined as CategoryIcon,
  EqualizerRounded as EqualizerIcon,
  PersonOutlineRounded as PersonIcon,

  LoginRounded as LoginIcon,

  MicExternalOnOutlined,
  AutoAwesomeRounded as SparklesIcon,
  KeyboardDoubleArrowLeftRounded as SidebarIcon,
} from '@mui/icons-material';
import useAppToast from '../../../components/common/js/useAppToast';
import useClientSession from '../../../hooks/useClientSession';
import { preloadRoute } from '../../../utils/routePreload';
import { clientPlaylistsApi, logout } from '../../../services/api';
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
  const { isLoggedIn, userName, userAvatar, userId } = useClientSession();

  const menuGroups = useMemo(() => [
    {
      title: t('nav.exploreGroup', 'KHÁM PHÁ'),
      items: [
        { text: t('nav.home', 'Trang Chủ'), icon: <HomeIcon sx={{ fontSize: 18 }} />, path: '/', iconBg: '#6c63ff' },
        { text: t('nav.discover', 'Khám Phá'), icon: <ExploreIcon sx={{ fontSize: 18 }} />, path: '/discover', iconBg: '#0ea5e9' },
        { text: t('nav.albums', 'Album'), icon: <AlbumIcon sx={{ fontSize: 18 }} />, path: '/albums', iconBg: '#ec4899' },
        { text: t('nav.genres', 'Thể Loại'), icon: <CategoryIcon sx={{ fontSize: 18 }} />, path: '/genres', iconBg: '#f97316' },
        { text: t('nav.rankings', 'Bảng Xếp Hạng'), icon: <EqualizerIcon sx={{ fontSize: 18 }} />, path: '/rankings', iconBg: '#10b981' },
        { text: t('nav.aiMood', 'AI Mood Music'), icon: <SparklesIcon sx={{ fontSize: 18 }} />, path: '/ai-mood', iconBg: 'linear-gradient(135deg, #8b5cf6 0%, #06b6d4 100%)' },
      ],
    },
    {
      title: t('nav.personalGroup', 'CÁ NHÂN'),
      items: [
        { text: t('nav.library', 'Thư Viện'), icon: <LibraryMusicIcon sx={{ fontSize: 18 }} />, path: '/library', iconBg: '#3b82f6' },
        { text: t('nav.favorites'), icon: <FavoriteBorderRounded sx={{ fontSize: 18 }} />, path: '/favorites', iconBg: '#e94578' },
        { text: t('listener.recent'), icon: <HistoryRounded sx={{ fontSize: 18 }} />, path: '/discover?view=recent', iconBg: '#0d9488' },
        { text: t('nav.profile', 'Tài Khoản'), icon: <PersonIcon sx={{ fontSize: 18 }} />, path: '/profile', iconBg: '#ef4444' },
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

  const [lists, setLists] = useState(null);
  const myLists = lists?.userId === userId ? lists?.items || [] : [];
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!isLoggedIn || !expanded) return;
    let active = true;
    const refresh = async () => {
      try {
        const { data } = await clientPlaylistsApi.getMine();
        if (active) setLists({ userId, items: data.playlists || [] });
      } catch {
        if (active) setLists(null);
      }
    };
    refresh();
    window.addEventListener('musicflow-playlist-saved', refresh);
    return () => {
      active = false;
      window.removeEventListener('musicflow-playlist-saved', refresh);
    };
  }, [isLoggedIn, expanded, userId]);

  const renderSidebarContent = (collapsed = false, showDesktopToggle = false) => (
    <Stack sx={{ height: '100%', overflow: 'hidden' }}>
      <Toolbar disableGutters sx={{
        pl: collapsed ? 0 : 2, pr: collapsed ? 0 : 1,
        minHeight: collapsed ? '72px !important' : '88px !important',
        justifyContent: collapsed ? 'center' : 'space-between',
      }}>
        <ButtonBase aria-label={collapsed ? t('nav.openSidebar') : 'MusicFlow'}
          onClick={collapsed ? onToggleDesktop : () => handleNavigate('/')}
          sx={{
            gap: 1, borderRadius: 2, whiteSpace: 'nowrap',
            '&.Mui-focusVisible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 3 },
            '&:hover .brand-flow': { backgroundPosition: '100% center' },
          }}>
          <Box component="img" src="/logo.png" alt="" sx={{ width: collapsed ? 42 : 52, height: collapsed ? 42 : 52, objectFit: 'contain' }} />
          {!collapsed && (
            <Stack component="span" spacing={0.55} sx={{ alignItems: 'flex-start', fontFamily: 'Inter, "Segoe UI", sans-serif' }}>
              <Typography component="span" sx={{
                fontFamily: 'inherit', fontSize: 29, lineHeight: 1.1, fontWeight: 900,
                letterSpacing: '-0.055em', color: isDark ? '#fff' : '#191b33',
              }}>
                Music<Box component="span" className="brand-flow" sx={{
                  backgroundImage: isDark
                    ? 'linear-gradient(105deg, #00e4fc, #499fff 24%, #a66aff 55%, #22ddfb)'
                    : 'linear-gradient(105deg, #0085b5, #3166e6 24%, #8037db 55%, #0085b5)',
                  backgroundSize: '175% 100%', backgroundClip: 'text', WebkitBackgroundClip: 'text',
                  WebkitTextFillColor: 'transparent', pr: '0.06em',
                  '@media (prefers-reduced-motion: no-preference)': { transition: 'background-position 450ms ease' },
                }}>Flow</Box>
              </Typography>
              <Typography component="span" sx={{
                fontFamily: 'inherit', fontSize: 10, fontWeight: 700, letterSpacing: '0.055em',
                lineHeight: 1.4, color: isDark ? '#e1e2ee' : '#54586e', textTransform: 'uppercase',
              }}>
                {t('nav.brandTagline')}
              </Typography>
            </Stack>
          )}
        </ButtonBase>
        {!collapsed && showDesktopToggle && (
          <IconButton size="small" onClick={onToggleDesktop} aria-label={t('nav.collapseSidebar', 'Thu gọn thanh bên')}>
            <SidebarIcon sx={{ fontSize: 19, color: 'text.secondary' }} />
          </IconButton>
        )}
      </Toolbar>
      <Divider sx={{ mx: collapsed ? 1 : 2 }} />

      <Box component="nav" sx={{ flexGrow: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', px: collapsed ? 1 : 2, py: 1 }}>
        {menuGroups.map((group, index) => (
          <Box key={group.title} sx={{ mb: collapsed ? 1.5 : 3 }}>
            {collapsed ? index > 0 && <Divider sx={{ mb: 1.5 }} /> : (
              <Typography variant="caption" sx={{ display: 'block', pt: 1, pb: 0.75, px: 1.5, color: isDark ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.5)', fontSize: 10.5, fontWeight: 850, letterSpacing: 1.5, textTransform: 'uppercase' }}>
                {group.title}
              </Typography>
            )}
            <List dense disablePadding>
              {group.items.map(item => {
                const active = item.path.includes('?') ? location.pathname + location.search === item.path
                  : location.pathname === item.path && !(item.path === '/discover' && location.search.includes('view=recent'));
                const isAi = item.path === '/ai-mood';
                const accent = isAi ? '139,92,246' : '108,99,255';
                const selectedColor = isAi ? (isDark ? '#c4b5fd' : '#7c3aed') : (isDark ? '#fff' : '#6c63ff');
                return (
                  <ListItem disablePadding key={item.path} sx={{ mb: 1.1 }}>
                    <Tooltip title={collapsed ? item.text : ''} placement="right" arrow>
                      <ListItemButton aria-label={item.text} aria-current={active ? 'page' : undefined}
                        selected={active} onClick={() => handleNavigate(item.path)}
                        onPointerEnter={() => preloadRoute(item.path.split('?')[0])}
                        onFocus={() => preloadRoute(item.path.split('?')[0])}
                        sx={{
                          minHeight: 48, py: 1.1, px: collapsed ? 0 : 2, borderRadius: 2.5,
                          justifyContent: collapsed ? 'center' : 'flex-start',
                          color: isDark ? 'rgba(255,255,255,.72)' : 'rgba(0,0,0,.68)',
                          bgcolor: isAi ? `rgba(${accent},${isDark ? .05 : .04})` : 'transparent',
                          borderLeft: '0 solid transparent',
                          transition: theme.transitions.create(['transform', 'background-color', 'box-shadow', 'color', 'padding-left', 'border-left-width'], { duration: 250 }),
                          '&:hover': {
                            bgcolor: isDark ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.04)',
                            transform: collapsed ? 'none' : 'translateX(4px)',
                          },
                          '&.Mui-selected, &.Mui-selected:hover': {
                            color: selectedColor,
                            pl: collapsed ? 0 : 2.5,
                            borderLeft: `4px solid rgb(${accent})`,
                            bgcolor: `rgba(${accent},${isDark ? .14 : isAi ? .09 : .08})`,
                            boxShadow: isDark
                              ? `inset 0 0 10px rgba(${accent},.2)${isAi ? '' : ', 0 2px 8px rgba(0,0,0,.1)'}`
                              : `inset 0 0 6px rgba(${accent},.12)`,
                          },
                          '&:hover .MuiListItemIcon-root': { transform: 'scale(1.06)' },
                          '@media (prefers-reduced-motion: reduce)': {
                            '&, & .MuiListItemIcon-root': { transition: 'none' },
                            '&:hover, &:hover .MuiListItemIcon-root': { transform: 'none' },
                          },
                        }}>
                        <ListItemIcon sx={{
                          color: '#fff', background: item.iconBg, minWidth: 32, height: 32, borderRadius: '9px',
                          alignItems: 'center', justifyContent: 'center', mx: collapsed ? 0 : '7px',
                          boxShadow: active ? '0 4px 12px rgba(108,99,255,.35)' : '0 2px 6px rgba(0,0,0,.2)',
                          transition: 'transform .2s ease, box-shadow .2s ease',
                        }}>
                          {item.icon}
                        </ListItemIcon>
                        {!collapsed && <ListItemText primary={item.text} slotProps={{ primary: { sx: { fontSize: 14.5, fontWeight: active ? 800 : 600 } } }} />}
                      </ListItemButton>
                    </Tooltip>
                  </ListItem>
                );
              })}
            </List>
          </Box>
        ))}
        {isLoggedIn && !collapsed && (
          <>
            <Divider />
            <ListItemButton sx={{ px: 1.5, mt: 1, borderRadius: 2 }} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
              <Typography fontWeight={600} fontSize={13} flexGrow={1}>{t('listener.myLists')}</Typography>
              <ExpandMoreRounded sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />
            </ListItemButton>
            {expanded && myLists.map(list => (
              <ListItemButton key={list._id} sx={{ gap: 1.25, px: 1.5, borderRadius: 2 }}
                onClick={() => handleNavigate('/playlists/' + list._id)}>
                <Avatar variant="rounded" src={list.coverImage || list.songs?.[0]?.imageUrl} sx={{ width: 28, height: 28 }}>
                  <LibraryMusicIcon fontSize="small" />
                </Avatar>
                <Typography noWrap fontSize={13}>{list.name}</Typography>
              </ListItemButton>
            ))}
            {expanded && <Button onClick={() => handleNavigate('/library')}>{t('listener.openLibrary')}</Button>}
          </>
        )}
      </Box>
      {/* Footer Area */}
      <Stack spacing={1.5} sx={{ p: collapsed ? 1 : 2, mt: 'auto' }}>
        {/* Zing MP3 Style Banner khi nghe bài hát Premium */}
        <ClientSidebarPremiumBanner collapsed={collapsed} />

        {/* Artist Studio Call-to-action */}
        {!isLoggedIn && !collapsed && (
          <Button onClick={handleArtistLogin} startIcon={<MicExternalOnOutlined />} sx={{ color: 'text.secondary', '& .MuiButton-startIcon': { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff', p: 0.5, borderRadius: 2 } }}>
            Artist Studio
          </Button>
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
              borderRadius: 3, minHeight: 44, bgcolor: 'primary.main', color: 'primary.contrastText',
              justifyContent: 'center', gap: 1, '&:hover': { bgcolor: 'primary.dark' },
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
    bgcolor: isDark ? '#12131c' : '#fff',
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
