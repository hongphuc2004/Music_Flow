import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AlbumOutlined,
  EmailOutlined,
  GraphicEqOutlined,
  Google as GoogleIcon,
  LockOutlined,
  MicExternalOnOutlined,
  MusicNote as MusicNoteIcon,
  Visibility,
  VisibilityOff,
} from '@mui/icons-material';
import api from '../../services/api';
import { syncArtistSession } from '../../utils/artistSession';
import { setAccessToken } from '../../services/api';
import ForgotPasswordDialog from '../../components/auth/ForgotPasswordDialog';
import FloatingTextField from '../../components/common/ui/FloatingTextField';
import { useLanguage } from '../../context/LanguageContext';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';

const requestGoogleAccessToken = ({ clientId, onSuccess, onError, t }) => {
  if (!window.google?.accounts?.oauth2 || !clientId) {
    onError?.(new Error(t('artistPortal.login.googleNotReady', 'Google OAuth chưa sẵn sàng.')));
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
      onError?.(new Error(response?.error || t('artistPortal.login.googleTokenError', 'Không lấy được Google token.')));
    },
    error_callback: (error) => {
      onError?.(new Error(error?.message || error?.type || t('artistPortal.login.googleCancelled', 'Đăng nhập Google bị hủy.')));
    },
  });

  tokenClient.requestAccessToken({ prompt: 'select_account' });
};

function ArtistLogin() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      setError(t('artistPortal.login.googleNotConfigured', 'Chưa cấu hình Google Login.'));
      return;
    }

    const existing = document.querySelector('script[data-google-gsi="true"]');
    if (existing && window.google?.accounts?.id) {
      setGoogleReady(true);
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.googleGsi = 'true';
    script.onload = () => setGoogleReady(true);
    script.onerror = () => setError(t('artistPortal.login.googleSdkError', 'Không thể tải Google SDK.'));
    document.head.appendChild(script);
  }, [t]);

  useEffect(() => {
    if (!googleReady || !window.google || !GOOGLE_CLIENT_ID) return;

    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: async (response) => {
        try {
          setGoogleLoading(true);
          setError('');
          const res = await api.post('/artist/google', {
            credential: response.credential,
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
          navigate('/artist/dashboard');
        } catch (err) {
          setError(err.response?.data?.error || err.response?.data?.message || t('artistPortal.login.googleLoginFailed', 'Đăng nhập Google thất bại'));
        } finally {
          setGoogleLoading(false);
        }
      },
    });
  }, [googleReady, navigate, t]);

  const handleChange = (field) => (event) => {
    setFormData({ ...formData, [field]: event.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    setLoading(true);
    setError('');
    try {
      const res = await api.post('/artist/login', formData);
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
      navigate('/artist/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || t('artistPortal.login.invalidCredentials', 'Email hoặc mật khẩu không đúng'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    if (!GOOGLE_CLIENT_ID) return;

    if (!googleReady || !window.google?.accounts?.id) {
      setError(t('artistPortal.login.googleSdkNotReady', 'Google SDK chưa sẵn sàng. Vui lòng thử lại sau.'));
      return;
    }

    setError('');
    setGoogleLoading(true);
    window.google.accounts.id.prompt((notification) => {
      if (!notification?.isNotDisplayed?.() && !notification?.isSkippedMoment?.()) {
        setGoogleLoading(false);
        return;
      }

      requestGoogleAccessToken({
        clientId: GOOGLE_CLIENT_ID,
        t,
        onSuccess: async (accessToken) => {
          try {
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
            navigate('/artist/dashboard');
          } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.message || t('artistPortal.login.googleLoginFailed', 'Đăng nhập Google thất bại'));
          } finally {
            setGoogleLoading(false);
          }
        },
        onError: (err) => {
          setError(err.message || t('artistPortal.login.googleLoginFailed', 'Đăng nhập Google thất bại'));
          setGoogleLoading(false);
        },
      });
    });
  };

  const fieldSx = {
    mb: 2,
    '& .MuiOutlinedInput-root': {
      borderRadius: '16px',
      bgcolor: '#f7f8fb',
      '& input': {
        color: '#0f172a',
      },
      '& input:-webkit-autofill, & input:-webkit-autofill:hover, & input:-webkit-autofill:focus, & input:-webkit-autofill:active': {
        WebkitBoxShadow: '0 0 0 1000px #f7f8fb inset !important',
        WebkitTextFillColor: '#0f172a !important',
        caretColor: '#0f172a !important',
        borderRadius: 'inherit',
      },
      '& .MuiOutlinedInput-notchedOutline': {
        borderColor: 'rgba(15, 23, 42, 0.15)',
      },
      '&:hover .MuiOutlinedInput-notchedOutline': {
        borderColor: '#00bcd4',
      },
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: '#00bcd4',
        borderWidth: '1.5px',
      },
    },
  };

  return (
    <Box sx={{ minHeight: '100vh', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 2.5, md: 5 }, py: { xs: 4, md: 6 }, background: 'radial-gradient(circle at 14% 20%, rgba(108, 99, 255, 0.22), transparent 28%), radial-gradient(circle at 86% 12%, rgba(0, 188, 212, 0.24), transparent 30%), linear-gradient(135deg, #101423 0%, #142033 48%, #102b35 100%)' }}>
      <Box sx={{ width: '100%', maxWidth: 1080, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.05fr 0.95fr' }, gap: { xs: 3, md: 5 }, alignItems: 'center' }}>
        <Box sx={{ color: '#fff', display: { xs: 'none', md: 'block' } }}>
          <Chip icon={<MicExternalOnOutlined />} label="Artist studio" sx={{ mb: 3, color: '#d7fbff', bgcolor: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.16)', '& .MuiChip-icon': { color: '#35d0df' } }} />
          <Typography component="h1" sx={{ maxWidth: 520, fontSize: { md: 52, lg: 60 }, lineHeight: 1, fontWeight: 850, mb: 2 }}>
            {t('artistPortal.login.heroTitle', 'Studio quản lý nhạc dành riêng cho nghệ sĩ.')}
          </Typography>
          <Typography sx={{ maxWidth: 470, color: 'rgba(255,255,255,0.72)', fontSize: 17, lineHeight: 1.7 }}>
            {t('artistPortal.login.heroSubtitle', 'Đăng nhập để theo dõi bài hát, cập nhật hồ sơ nghệ sĩ và xem hiệu quả phát hành của bạn trên MusicFlow.')}
          </Typography>
          <Stack direction="row" spacing={2} sx={{ mt: 5 }}>
            {[
              { icon: <AlbumOutlined />, label: 'Release' },
              { icon: <GraphicEqOutlined />, label: 'Analytics' },
              { icon: <MicExternalOnOutlined />, label: 'Profile' },
            ].map((item) => (
              <Box key={item.label} sx={{ minWidth: 118, p: 2, borderRadius: 2, color: '#eef7ff', bgcolor: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', backdropFilter: 'blur(14px)' }}>
                <Box sx={{ color: '#35d0df', mb: 1, display: 'flex' }}>{item.icon}</Box>
                <Typography fontWeight={800}>{item.label}</Typography>
              </Box>
            ))}
          </Stack>
        </Box>

        <Paper elevation={0} sx={{ p: { xs: 3, sm: 4.5 }, width: '100%', maxWidth: 470, mx: 'auto', borderRadius: 4, bgcolor: 'rgba(255,255,255,0.96)', border: '1px solid rgba(255,255,255,0.65)', boxShadow: '0 26px 80px rgba(0, 0, 0, 0.34)' }}>
          <Box sx={{ textAlign: 'center', mb: 3.5 }}>
            <Box
              sx={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 72,
                height: 72,
                borderRadius: '50%',
                p: 0.85,
                bgcolor: 'rgba(0, 188, 212, 0.08)',
                border: '1px solid rgba(0, 188, 212, 0.25)',
                boxShadow: '0 12px 30px rgba(0, 188, 212, 0.22)',
                mb: 2.5,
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
            <Typography variant="h4" fontWeight={850} gutterBottom sx={{ color: '#0f172a' }}>
              Artist Login
            </Typography>
            <Typography sx={{ fontSize: 15.5, color: '#475569' }}>
              {t('artistPortal.login.loginSubtitle', 'Đăng nhập tài khoản nghệ sĩ của bạn')}
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>{error}</Alert>}

          <form onSubmit={handleSubmit} noValidate>
            <FloatingTextField
              fullWidth
              label="Email"
              type="email"
              value={formData.email}
              onChange={handleChange('email')}
              sx={fieldSx}
              required
              InputProps={{ startAdornment: <InputAdornment position="start"><EmailOutlined sx={{ color: '#7c8597' }} /></InputAdornment> }}
            />
            <FloatingTextField
              fullWidth
              label={t('artistPortal.login.password', 'Mật khẩu')}
              type={showPassword ? 'text' : 'password'}
              value={formData.password}
              onChange={handleChange('password')}
              sx={{ ...fieldSx, mb: 3 }}
              required
              InputProps={{
                startAdornment: <InputAdornment position="start"><LockOutlined sx={{ color: '#7c8597' }} /></InputAdornment>,
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton type="button" onClick={() => setShowPassword(!showPassword)} edge="end" aria-label={showPassword ? t('artistPortal.login.hidePassword', 'Ẩn mật khẩu') : t('artistPortal.login.showPassword', 'Hiện mật khẩu')}>
                      {showPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: -1.5, mb: 2.5 }}>
              <Button
                type="button"
                variant="text"
                onClick={() => setForgotOpen(true)}
                sx={{
                  color: '#00bcd4',
                  textTransform: 'none',
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  p: 0,
                  minWidth: 'auto',
                  '&:hover': {
                    color: '#00acc1',
                    background: 'transparent',
                  },
                }}
              >
                {t('artistPortal.login.forgotPassword', 'Quên mật khẩu?')}
              </Button>
            </Box>
            <Button type="submit" fullWidth variant="contained" size="large" disabled={loading} sx={{ py: 1.55, borderRadius: 2, fontSize: 16, background: 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 76%)', boxShadow: '0 14px 28px rgba(0, 188, 212, 0.24)', '&:hover': { background: 'linear-gradient(135deg, #00a9bd 0%, #5f57f4 76%)' } }}>
              {loading ? t('artistPortal.login.loggingIn', 'Đang đăng nhập...') : t('artistPortal.login.login', 'Đăng nhập')}
            </Button>
          </form>

          <Divider sx={{ my: 2.5, color: '#475569', '&::before, &::after': { borderColor: 'rgba(15, 23, 42, 0.12)' } }}>{t('artistPortal.login.or', 'Hoặc')}</Divider>
          <Button type="button" fullWidth variant="outlined" startIcon={<GoogleIcon />} disabled={!GOOGLE_CLIENT_ID || googleLoading} onClick={handleGoogleLogin} sx={{ py: 1.2, borderRadius: 2, borderColor: '#d8dce6', color: '#db4437', fontWeight: 700, '&:hover': { borderColor: '#b0b5c1', bgcolor: 'rgba(219, 68, 55, 0.04)' } }}>
            {googleLoading ? t('artistPortal.login.processing', 'Đang xử lý...') : t('artistPortal.login.loginWithGoogle', 'Đăng nhập Artist bằng Google')}
          </Button>
          {!GOOGLE_CLIENT_ID && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              {t('artistPortal.login.missingGoogleClientId', 'Chưa cấu hình VITE_GOOGLE_CLIENT_ID nên tạm thời ẩn Google Login.')}
            </Typography>
          )}
          <Box sx={{ mt: 3.5, display: 'flex', gap: 1.5, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button type="button" variant="text" sx={{ color: '#00a9bd', fontWeight: 800 }} onClick={() => navigate('/artist/register')}>
              {t('artistPortal.login.registerArtist', 'Đăng ký Artist')}
            </Button>
            <Button type="button" variant="text" sx={{ color: '#6c63ff', fontWeight: 800 }} onClick={() => navigate('/?auth=login')}>
              {t('artistPortal.login.userLogin', 'Đăng nhập Người dùng')}
            </Button>
          </Box>
        </Paper>
      </Box>

      <ForgotPasswordDialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        role="artist"
        initialEmail={formData.email}
        onSuccess={() => setForgotOpen(false)}
      />
    </Box>
  );
}

export default ArtistLogin;


