import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  Divider,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  CloseRounded as CloseIcon,
  EmailOutlined,
  Google as GoogleIcon,
  LockOutlined,
  MicExternalOnOutlined,
  MusicNote as MusicNoteIcon,
  PersonOutline,
  Visibility,
  VisibilityOff,
  ImageOutlined,
  AlternateEmailOutlined as BioIcon,
} from '@mui/icons-material';
import api, { setAccessToken } from '../../../services/api';
import useAppToast from '../../../components/common/js/useAppToast';
import { notifyClientSessionChanged } from '../../../hooks/useClientSession';
import { syncArtistSession } from '../../../utils/artistSession';
import ForgotPasswordDialog from '../../auth/ForgotPasswordDialog';
import FloatingTextField from '../../common/ui/FloatingTextField';
import { useLanguage } from '../../../context/LanguageContext';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

let googleScriptPromise = null;
let initializedGoogleClientId = '';

const loadGoogleScript = () => {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-google-gsi="true"]');
    if (existing) {
      existing.addEventListener('load', resolve, { once: true });
      existing.addEventListener('error', reject, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });

  return googleScriptPromise;
};

const initializeGoogle = (clientId) => {
  if (!window.google?.accounts?.id || !clientId) return;
  if (initializedGoogleClientId === clientId) return;

  window.google.accounts.id.initialize({
    client_id: clientId,
    callback: () => {},
  });

  initializedGoogleClientId = clientId;
};

const requestGoogleAccessToken = ({ clientId, onSuccess, onError, t }) => {
  if (!window.google?.accounts?.oauth2 || !clientId) {
    onError?.(new Error(t('authDialog.googleNotReady', 'Google OAuth chưa sẵn sàng.')));
    return;
  }

  const tokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId,
    scope: 'openid email profile',
    callback: (response) => {
      if (response?.access_token) {
        onSuccess(response.access_token);
        return;
      }
      onError?.(new Error(response?.error || t('authDialog.googleTokenError', 'Không lấy được Google token.')));
    },
    error_callback: (error) => {
      onError?.(new Error(error?.message || error?.type || t('authDialog.googleCancelled', 'Đăng nhập Google bị hủy.')));
    },
  });

  tokenClient.requestAccessToken({ prompt: 'select_account' });
};

function ClientAuthDialog() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useAppToast();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const authMode = params.get('auth');
  
  const open = authMode === 'login' || authMode === 'register' || authMode === 'artist-login' || authMode === 'artist-register';
  const isRegister = authMode === 'register';
  const isArtistLogin = authMode === 'artist-login';
  const isArtistRegister = authMode === 'artist-register';

  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [registerForm, setRegisterForm] = useState({ name: '', email: '', password: '' });
  const [artistRegisterForm, setArtistRegisterForm] = useState({ name: '', email: '', password: '', avatar: '', bio: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    loadGoogleScript()
      .then(() => {
        initializeGoogle(GOOGLE_CLIENT_ID);
        setGoogleReady(true);
      })
      .catch(() => setError(t('authDialog.googleSdkLoadError', 'Không thể tải Google SDK.')));
  }, [t]);

  const closeDialog = useCallback(() => {
    const nextParams = new URLSearchParams(location.search);
    nextParams.delete('auth');
    const search = nextParams.toString();
    navigate(`${location.pathname}${search ? `?${search}` : ''}`, { replace: true });
    setError('');
  }, [location.pathname, location.search, navigate]);

  const switchMode = (mode) => {
    const nextParams = new URLSearchParams(location.search);
    nextParams.set('auth', mode);
    navigate(`${location.pathname}?${nextParams.toString()}`, { replace: true });
    setError('');
    setShowPassword(false);
  };

  const goToArtistLogin = () => {
    switchMode('artist-login');
  };

  const completeAuth = useCallback((data, message, provider = 'local') => {
    const token = data.token;
    const user = data.user;
    const isArtist = data.isArtist || user?.role === 'artist';
    const artist = data.artist || (isArtist ? user : null);

    setAccessToken(token);
    localStorage.setItem('authProvider', provider);

    if (isArtist) {
      localStorage.setItem('role', 'artist');
      syncArtistSession(artist || user);
      showToast({
        severity: 'success',
        title: t('authDialog.toastSuccessTitle', 'Thành công!'),
        message: message || t('authDialog.artistLoginSuccess', 'Đăng nhập nghệ sĩ thành công.'),
      });
      navigate('/artist/dashboard', { replace: true });
      return;
    }

    localStorage.setItem('role', user?.role || 'user');
    localStorage.setItem('userName', user?.name || 'Listener');
    localStorage.setItem('email', user?.email || '');
    localStorage.setItem('userId', user?._id || '');
    localStorage.setItem('userAvatar', user?.avatar || '');
    notifyClientSessionChanged();
    
    // Kiểm tra trang chuyển hướng sau khi đăng nhập thành công
    const redirectUrl = sessionStorage.getItem('mf_redirect_after_login');
    if (redirectUrl) {
      sessionStorage.removeItem('mf_redirect_after_login');
      closeDialog();
      navigate(redirectUrl, { replace: true });
    } else {
      closeDialog();
    }

    showToast({
      severity: 'success',
      title: t('authDialog.toastSuccessTitle', 'Thành công!'),
      message,
    });
  }, [closeDialog, showToast, navigate, t]);

  const handleGoogleLogin = async () => {
    if (!GOOGLE_CLIENT_ID) {
      setError(t('authDialog.googleNotConfigured', 'Chưa cấu hình Google Login.'));
      return;
    }

    try {
      setGoogleLoading(true);
      setError('');

      await loadGoogleScript();
      initializeGoogle(GOOGLE_CLIENT_ID);
      setGoogleReady(true);

      requestGoogleAccessToken({
        clientId: GOOGLE_CLIENT_ID,
        t,
        onSuccess: async (accessToken) => {
          try {
            if (isArtistLogin) {
              const res = await api.post('/artist/google', {
                credential: accessToken,
                tokenType: 'access_token',
              });
              const { token, artist } = res.data;
              setAccessToken(token);
              localStorage.setItem('authProvider', 'google');
              localStorage.setItem('role', artist.role || 'artist');
              syncArtistSession(artist);
              localStorage.removeItem('userId');
              localStorage.removeItem('userName');
              localStorage.removeItem('email');
              localStorage.removeItem('userAvatar');
              window.dispatchEvent(new Event('musicflow-client-session-changed'));
              window.dispatchEvent(new Event('artist-profile-updated'));
              
              showToast({
                severity: 'success',
                title: t('authDialog.toastSuccessTitle', 'Thành công!'),
                message: t('authDialog.artistGoogleSuccess', 'Đăng nhập Google Nghệ sĩ thành công.'),
              });
              navigate('/artist/dashboard', { replace: true });
            } else {
              const res = await api.post('/auth/google', {
                credential: accessToken,
                tokenType: 'access_token',
              });
              completeAuth(res.data, t('authDialog.googleLoginSuccess', 'Đăng nhập Google thành công.'), 'google');
            }
          } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.message || t('authDialog.googleLoginFailed', 'Đăng nhập Google thất bại.'));
          } finally {
            setGoogleLoading(false);
          }
        },
        onError: (err) => {
          setError(err.message || t('authDialog.googleLoginFailed', 'Đăng nhập Google thất bại.'));
          setGoogleLoading(false);
        },
      });
    } catch {
      setError(t('authDialog.googleSdkLoadError', 'Không thể tải Google SDK.'));
      setGoogleLoading(false);
    }
  };

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isArtistLogin) {
        const res = await api.post('/artist/login', loginForm);
        const { token, artist } = res.data;
        setAccessToken(token);
        localStorage.setItem('authProvider', 'local');
        localStorage.setItem('role', artist.role || 'artist');
        syncArtistSession(artist);
        localStorage.removeItem('userId');
        localStorage.removeItem('userName');
        localStorage.removeItem('email');
        localStorage.removeItem('userAvatar');
        window.dispatchEvent(new Event('musicflow-client-session-changed'));
        window.dispatchEvent(new Event('artist-profile-updated'));

        showToast({
          severity: 'success',
          title: t('authDialog.toastSuccessTitle', 'Thành công!'),
          message: t('authDialog.artistLoginSuccess', 'Đăng nhập nghệ sĩ thành công.'),
        });
        navigate('/artist/dashboard', { replace: true });
      } else {
        const res = await api.post('/auth/login', loginForm);
        completeAuth(res.data, t('authDialog.loginSuccess', 'Đăng nhập thành công.'));
      }
    } catch (err) {
      setError(err.response?.data?.message || t('authDialog.invalidCredentials', 'Email hoặc mật khẩu không đúng.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (isArtistRegister) {
        await api.post('/artist/register', artistRegisterForm);
        showToast({
          severity: 'success',
          title: t('authDialog.registerSuccessTitle', 'Đăng ký thành công!'),
          message: t('authDialog.artistRegisterSuccess', 'Tài khoản nghệ sĩ đã được tạo. Vui lòng đăng nhập.'),
        });
        switchMode('artist-login');
      } else {
        const res = await api.post('/auth/register', registerForm);
        completeAuth(res.data, t('authDialog.registerSuccess', 'Đăng ký tài khoản thành công.'));
      }
    } catch (err) {
      setError(err.response?.data?.message || t('authDialog.registerFailed', 'Đăng ký thất bại.'));
    } finally {
      setLoading(false);
    }
  };

  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '16px',
      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc'),
      '& input': {
        color: (theme) => (theme.palette.mode === 'dark' ? '#fff' : '#0f172a'),
        '&:-webkit-autofill': {
          WebkitBoxShadow: (theme) =>
            theme.palette.mode === 'dark'
              ? '0 0 0 1000px #1e293b inset !important'
              : '0 0 0 1000px #f8fafc inset !important',
          WebkitTextFillColor: (theme) =>
            theme.palette.mode === 'dark' ? '#fff !important' : '#0f172a !important',
          transition: 'background-color 5000s ease-in-out 0s',
        },
      },
      '& textarea': {
        color: (theme) => (theme.palette.mode === 'dark' ? '#fff' : '#0f172a'),
      },
      '& .MuiOutlinedInput-notchedOutline': {
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.14)',
      },
      '&:hover .MuiOutlinedInput-notchedOutline': {
        borderColor: '#6c63ff',
      },
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: '#6c63ff',
        borderWidth: '1.5px',
      },
    },
  };

  const titleText = isArtistRegister
    ? t('authDialog.titleArtistRegister', 'Đăng ký Artist')
    : isArtistLogin
      ? t('authDialog.titleArtistLogin', 'Đăng nhập Artist')
      : isRegister
        ? t('authDialog.titleRegister', 'Tạo tài khoản')
        : t('authDialog.titleLogin', 'Đăng nhập');

  const subtitleText = isArtistRegister
    ? t('authDialog.subtitleArtistRegister', 'Tạo hồ sơ nghệ sĩ để phát hành và quản lý nhạc')
    : isArtistLogin
      ? t('authDialog.subtitleArtistLogin', 'Đăng nhập tài khoản nghệ sĩ của bạn')
      : isRegister
        ? t('authDialog.subtitleRegister', 'Bắt đầu lưu gu nhạc của bạn trên MusicFlow')
        : t('authDialog.subtitleLogin', 'Tiếp tục trải nghiệm MusicFlow của bạn');

  const isGoogleVisible = !isRegister && !isArtistRegister;

  return (
    <>
      <Dialog
      open={open}
      onClose={closeDialog}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 4,
          overflow: 'hidden',
          bgcolor: (theme) => theme.palette.mode === 'dark' 
            ? 'rgba(15, 23, 42, 0.95)' 
            : 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(18px)',
          boxShadow: '0 28px 90px rgba(15, 23, 42, 0.35)',
          border: '1px solid',
          borderColor: (theme) => theme.palette.mode === 'dark' 
            ? 'rgba(255, 255, 255, 0.08)' 
            : 'transparent',
        },
      }}
      slotProps={{
        backdrop: {
          sx: {
            bgcolor: 'rgba(15, 23, 42, 0.38)',
            backdropFilter: 'blur(7px)',
          },
        },
      }}
    >
      <DialogContent sx={{ p: { xs: 2.75, sm: 3.25 } }}>
        <IconButton
          aria-label={t('authDialog.closeAria', 'Đóng')}
          onClick={closeDialog}
          sx={{ position: 'absolute', right: 12, top: 12, color: '#64748b' }}
        >
          <CloseIcon />
        </IconButton>

        <Stack spacing={2.25}>
          <Box sx={{ textAlign: 'center', pt: 1 }}>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 60,
                height: 60,
                borderRadius: '50%',
                p: 0.75,
                bgcolor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(108, 99, 255, 0.16)'
                    : 'rgba(108, 99, 255, 0.08)',
                border: '1px solid',
                borderColor: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'rgba(108, 99, 255, 0.35)'
                    : 'rgba(108, 99, 255, 0.22)',
                boxShadow: '0 10px 28px rgba(108, 99, 255, 0.22)',
                mb: 1.5,
              }}
            >
              <Box
                component="img"
                src="/logo.png"
                alt="MusicFlow Logo"
                sx={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                }}
              />
            </Box>
            <Typography variant="h5" fontWeight={850}>
              {titleText}
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: 14.5, mt: 0.5 }}>
              {subtitleText}
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ borderRadius: 2 }}>{error}</Alert>}

          {isArtistRegister ? (
            <Box component="form" onSubmit={handleRegisterSubmit}>
              <Stack spacing={1.6}>
                <FloatingTextField
                  name="name"
                  label={t('authDialog.artistNameLabel', 'Tên nghệ sĩ')}
                  fullWidth
                  sx={fieldSx}
                  value={artistRegisterForm.name}
                  onChange={(e) => setArtistRegisterForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                  InputProps={{ startAdornment: <InputAdornment position="start"><PersonOutline sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <FloatingTextField
                  name="email"
                  label="Email"
                  type="email"
                  fullWidth
                  sx={fieldSx}
                  value={artistRegisterForm.email}
                  onChange={(e) => setArtistRegisterForm((prev) => ({ ...prev, email: e.target.value }))}
                  required
                  InputProps={{ startAdornment: <InputAdornment position="start"><EmailOutlined sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <FloatingTextField
                  name="password"
                  label={t('authDialog.passwordLabel', 'Mật khẩu')}
                  type={showPassword ? 'text' : 'password'}
                  fullWidth
                  sx={fieldSx}
                  value={artistRegisterForm.password}
                  onChange={(e) => setArtistRegisterForm((prev) => ({ ...prev, password: e.target.value }))}
                  required
                  inputProps={{ minLength: 6 }}
                  InputProps={{
                    startAdornment: <InputAdornment position="start"><LockOutlined sx={{ color: '#7c8597' }} /></InputAdornment>,
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPassword((prev) => !prev)} edge="end">
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <FloatingTextField
                  name="avatar"
                  label={t('authDialog.avatarUrlLabel', 'Avatar URL (Tùy chọn)')}
                  fullWidth
                  sx={fieldSx}
                  value={artistRegisterForm.avatar}
                  onChange={(e) => setArtistRegisterForm((prev) => ({ ...prev, avatar: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start"><ImageOutlined sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <FloatingTextField
                  name="bio"
                  label={t('authDialog.bioLabel', 'Giới thiệu (Tùy chọn)')}
                  fullWidth
                  multiline
                  minRows={2}
                  sx={fieldSx}
                  value={artistRegisterForm.bio}
                  onChange={(e) => setArtistRegisterForm((prev) => ({ ...prev, bio: e.target.value }))}
                  InputProps={{ startAdornment: <InputAdornment position="start" sx={{ alignSelf: 'flex-start', mt: 1 }}><BioIcon sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <Button type="submit" fullWidth variant="contained" disabled={loading} sx={{ py: 1.35, borderRadius: 2, background: 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 76%)' }}>
                  {loading ? t('authDialog.registeringButton', 'Đang đăng ký...') : t('authDialog.registerButton', 'Đăng ký')}
                </Button>
              </Stack>
            </Box>
          ) : isRegister ? (
            <Box component="form" onSubmit={handleRegisterSubmit}>
              <Stack spacing={1.6}>
                <FloatingTextField
                  name="name"
                  label={t('authDialog.userNameLabel', 'Tên người dùng')}
                  fullWidth
                  sx={fieldSx}
                  value={registerForm.name}
                  onChange={(event) => setRegisterForm((prev) => ({ ...prev, name: event.target.value }))}
                  required
                  InputProps={{ startAdornment: <InputAdornment position="start"><PersonOutline sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <FloatingTextField
                  name="email"
                  label="Email"
                  type="email"
                  fullWidth
                  sx={fieldSx}
                  value={registerForm.email}
                  onChange={(event) => setRegisterForm((prev) => ({ ...prev, email: event.target.value }))}
                  required
                  InputProps={{ startAdornment: <InputAdornment position="start"><EmailOutlined sx={{ color: '#7c8597' }} /></InputAdornment> }}
                />
                <FloatingTextField
                  name="password"
                  label={t('authDialog.passwordLabel', 'Mật khẩu')}
                  type={showPassword ? 'text' : 'password'}
                  fullWidth
                  sx={fieldSx}
                  value={registerForm.password}
                  onChange={(event) => setRegisterForm((prev) => ({ ...prev, password: event.target.value }))}
                  required
                  inputProps={{ minLength: 6 }}
                  InputProps={{
                    startAdornment: <InputAdornment position="start"><LockOutlined sx={{ color: '#7c8597' }} /></InputAdornment>,
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPassword((prev) => !prev)} edge="end">
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Button type="submit" fullWidth variant="contained" disabled={loading} sx={{ py: 1.35, borderRadius: 2, background: 'linear-gradient(135deg, #ff6b81 0%, #6c63ff 72%)' }}>
                  {loading ? t('authDialog.registeringButton', 'Đang đăng ký...') : t('authDialog.registerButton', 'Đăng ký')}
                </Button>
              </Stack>
            </Box>
          ) : (
            <Box component="form" onSubmit={handleLoginSubmit}>
              <Stack spacing={1.6}>
                <FloatingTextField
                  fullWidth
                  label="Email"
                  type="email"
                  value={loginForm.email}
                  onChange={(event) => setLoginForm((prev) => ({ ...prev, email: event.target.value }))}
                  sx={fieldSx}
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <EmailOutlined sx={{ color: '#7c8597' }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <FloatingTextField
                  fullWidth
                  label={t('authDialog.passwordLabel', 'Mật khẩu')}
                  type={showPassword ? 'text' : 'password'}
                  value={loginForm.password}
                  onChange={(event) => setLoginForm((prev) => ({ ...prev, password: event.target.value }))}
                  sx={fieldSx}
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <LockOutlined sx={{ color: '#7c8597' }} />
                      </InputAdornment>
                    ),
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton onClick={() => setShowPassword((prev) => !prev)} edge="end">
                          {showPassword ? <VisibilityOff /> : <Visibility />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: -0.5, mb: 0.5 }}>
                  <Button
                    type="button"
                    variant="text"
                    onClick={() => setForgotOpen(true)}
                    sx={{
                      color: '#6c63ff',
                      textTransform: 'none',
                      fontWeight: 600,
                      fontSize: '0.825rem',
                      p: 0,
                      minWidth: 'auto',
                      '&:hover': {
                        color: '#5b52e5',
                        background: 'transparent',
                      },
                    }}
                  >
                    {t('authDialog.forgotPasswordLink', 'Quên mật khẩu?')}
                  </Button>
                </Box>
                <Button type="submit" fullWidth variant="contained" disabled={loading} sx={{ py: 1.35, borderRadius: 2, background: isArtistLogin ? 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 76%)' : 'linear-gradient(135deg, #35d0df 0%, #6c63ff 70%)' }}>
                  {loading ? t('authDialog.loggingInButton', 'Đang đăng nhập...') : t('authDialog.loginButton', 'Đăng nhập')}
                </Button>
              </Stack>
            </Box>
          )}

          {isGoogleVisible && (
            <>
              <Divider>{t('authDialog.orDivider', 'Hoặc')}</Divider>
              {GOOGLE_CLIENT_ID ? (
                <Button type="button" fullWidth variant="outlined" startIcon={<GoogleIcon />} disabled={googleLoading || !googleReady} onClick={handleGoogleLogin} sx={{ py: 1.1, borderRadius: 2, borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#d8dce6', color: '#db4437', fontWeight: 700 }}>
                  {googleLoading ? t('authDialog.googleProcessing', 'Đang xử lý...') : t('authDialog.googleLoginButton', 'Đăng nhập bằng Google')}
                </Button>
              ) : (
                <Button type="button" fullWidth variant="outlined" startIcon={<GoogleIcon />} disabled sx={{ py: 1.1, borderRadius: 2, borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.12)' : '#d8dce6', color: '#db4437', fontWeight: 700 }}>
                  {t('authDialog.googleNotConfigured', 'Chưa cấu hình Google Login')}
                </Button>
              )}
            </>
          )}

          <Box sx={{ textAlign: 'center' }}>
            <Stack spacing={0.25} alignItems="center">
              {isArtistLogin ? (
                <>
                  <Button
                    type="button"
                    variant="text"
                    sx={{ fontWeight: 800, color: '#00bcd4' }}
                    onClick={() => switchMode('artist-register')}
                  >
                    {t('authDialog.switchArtistRegister', 'Đăng ký Artist')}
                  </Button>
                  <Button
                    type="button"
                    variant="text"
                    sx={{ fontWeight: 800, color: '#6c63ff' }}
                    onClick={() => switchMode('login')}
                  >
                    {t('authDialog.switchListenerLogin', 'Đăng nhập Người nghe')}
                  </Button>
                </>
              ) : isArtistRegister ? (
                <Button
                  type="button"
                  variant="text"
                  sx={{ fontWeight: 800, color: '#00bcd4' }}
                  onClick={() => switchMode('artist-login')}
                >
                  {t('authDialog.alreadyHaveArtistAccount', 'Đã có tài khoản Artist? Đăng nhập')}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="text"
                    sx={{ fontWeight: 800, color: '#6c63ff' }}
                    onClick={() => switchMode(isRegister ? 'login' : 'register')}
                  >
                    {isRegister ? t('authDialog.alreadyHaveAccount', 'Đã có tài khoản? Đăng nhập') : t('authDialog.noAccountYet', 'Chưa có tài khoản? Đăng ký')}
                  </Button>
                  <Button
                    type="button"
                    variant="text"
                    startIcon={<MicExternalOnOutlined />}
                    sx={{ fontWeight: 800, color: (theme) => theme.palette.mode === 'dark' ? '#14b8a6' : '#0f766e' }}
                    onClick={goToArtistLogin}
                  >
                    Artist Studio
                  </Button>
                </>
              )}
            </Stack>
          </Box>
        </Stack>
      </DialogContent>
      </Dialog>

      <ForgotPasswordDialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        role={isArtistLogin ? 'artist' : 'user'}
        initialEmail={loginForm.email}
        onSuccess={() => setForgotOpen(false)}
      />
    </>
  );
}

export default ClientAuthDialog;
