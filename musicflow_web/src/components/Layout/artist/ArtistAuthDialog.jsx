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
  Visibility,
  VisibilityOff,
  PersonOutline,
  ImageOutlined,
  AlternateEmailOutlined,
} from '@mui/icons-material';
import api, { setAccessToken } from '../../../services/api';
import { syncArtistSession } from '../../../utils/artistSession';
import useAppToast from '../../../components/common/js/useAppToast';
import FloatingTextField from '../../common/ui/FloatingTextField';
import ForgotPasswordDialog from '../../auth/ForgotPasswordDialog';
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
    onError?.(new Error(t('artistPortal.authDialog.googleNotReady', 'Google OAuth chưa sẵn sàng.')));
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
      onError?.(new Error(response?.error || t('artistPortal.authDialog.googleTokenError', 'Không lấy được Google token.')));
    },
    error_callback: (error) => {
      onError?.(new Error(error?.message || error?.type || t('artistPortal.authDialog.googleCancelled', 'Đăng nhập Google bị hủy.')));
    },
  });

  tokenClient.requestAccessToken({ prompt: 'select_account' });
};

function ArtistAuthDialog() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const params = useMemo(() => new URLSearchParams(location.search), [location.search]);
  
  const authParam = params.get('auth');
  const open = authParam === 'login' || authParam === 'register';
  const isRegister = authParam === 'register';

  const [formData, setFormData] = useState({ email: '', password: '' });
  const [registerForm, setRegisterForm] = useState({ name: '', email: '', password: '', avatar: '', bio: '' });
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
      .catch(() => setError(t('artistPortal.authDialog.googleSdkError', 'Không thể tải Google SDK.')));
  }, [t]);

  const closeDialog = useCallback(() => {
    if (!localStorage.getItem('role') || localStorage.getItem('role') !== 'artist') {
      navigate('/', { replace: true });
      setError('');
      return;
    }

    const nextParams = new URLSearchParams(location.search);
    nextParams.delete('auth');
    const search = nextParams.toString();
    navigate(`${location.pathname}${search ? `?${search}` : ''}`, { replace: true });
    setError('');
  }, [location.pathname, location.search, navigate]);

  const completeArtistAuth = useCallback(({ token, artist }, provider = 'local') => {
    setAccessToken(token);
    localStorage.setItem('authProvider', provider);
    localStorage.setItem('role', artist?.role || 'artist');
    syncArtistSession(artist);
    localStorage.removeItem('userId');
    localStorage.removeItem('userName');
    localStorage.removeItem('email');
    localStorage.removeItem('userAvatar');
    window.dispatchEvent(new Event('musicflow-client-session-changed'));
    window.dispatchEvent(new Event('artist-profile-updated'));
    navigate('/artist/dashboard', { replace: true });
  }, [navigate]);

  const handleLoginChange = (field) => (event) => {
    setFormData((prev) => ({ ...prev, [field]: event.target.value }));
    setError('');
  };

  const handleRegisterChange = (field) => (event) => {
    setRegisterForm((prev) => ({ ...prev, [field]: event.target.value }));
    setError('');
  };

  const switchMode = (mode) => {
    const nextParams = new URLSearchParams(location.search);
    nextParams.set('auth', mode);
    navigate(`${location.pathname}?${nextParams.toString()}`, { replace: true });
    setError('');
    setShowPassword(false);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await api.post('/artist/login', formData);
      completeArtistAuth(res.data);
    } catch (err) {
      setError(err.response?.data?.message || t('artistPortal.authDialog.invalidCredentials', 'Email hoặc mật khẩu không đúng.'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      await api.post('/artist/register', registerForm);
      showToast({
        severity: 'success',
        title: t('artistPortal.authDialog.registerSuccessTitle', 'Đăng ký thành công!'),
        message: t('artistPortal.authDialog.registerSuccessMessage', 'Tài khoản nghệ sĩ đã được tạo. Vui lòng đăng nhập.'),
      });
      setRegisterForm({ name: '', email: '', password: '', avatar: '', bio: '' });
      switchMode('login');
    } catch (err) {
      setError(err.response?.data?.message || t('artistPortal.authDialog.registerFailed', 'Đăng ký nghệ sĩ thất bại.'));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!GOOGLE_CLIENT_ID) {
      setError(t('artistPortal.authDialog.googleNotConfigured', 'Chưa cấu hình Google Login.'));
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
            const res = await api.post('/artist/google', {
              credential: accessToken,
              tokenType: 'access_token',
            });
            completeArtistAuth(res.data, 'google');
          } catch (err) {
            setError(err.response?.data?.error || err.response?.data?.message || t('artistPortal.authDialog.googleLoginFailed', 'Đăng nhập Google thất bại.'));
          } finally {
            setGoogleLoading(false);
          }
        },
        onError: (err) => {
          setError(err.message || t('artistPortal.authDialog.googleLoginFailed', 'Đăng nhập Google thất bại.'));
          setGoogleLoading(false);
        },
      });
    } catch {
      setError(t('artistPortal.authDialog.googleSdkError', 'Không thể tải Google SDK.'));
      setGoogleLoading(false);
    }
  };

  const fieldSx = {
    '& .MuiOutlinedInput-root': {
      borderRadius: '16px',
      bgcolor: (theme) => (theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.04)' : '#f8fafc'),
      '& input': {
        color: (theme) => (theme.palette.mode === 'dark' ? '#fff' : '#0f172a'),
      },
      '& textarea': {
        color: (theme) => (theme.palette.mode === 'dark' ? '#fff' : '#0f172a'),
      },
      '& .MuiOutlinedInput-notchedOutline': {
        borderColor: (theme) =>
          theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.1)' : 'rgba(15, 23, 42, 0.14)',
      },
      '&:hover .MuiOutlinedInput-notchedOutline': {
        borderColor: '#00bcd4',
      },
      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
        borderColor: '#00bcd4',
        borderWidth: '1.5px',
      },
    },
    '& .MuiInputLabel-root.Mui-focused': {
      color: '#00bcd4 !important',
    },
    '&:hover .MuiInputLabel-shrink': {
      color: '#00bcd4 !important',
    },
  };

  return (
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
          aria-label="Close"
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
                bgcolor: 'rgba(0, 188, 212, 0.1)',
                border: '1px solid rgba(0, 188, 212, 0.3)',
                boxShadow: '0 10px 28px rgba(0, 188, 212, 0.22)',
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
              {isRegister ? t('artistPortal.authDialog.registerArtist', 'Đăng ký Artist') : 'Artist Studio'}
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: 14.5, mt: 0.5 }}>
              {isRegister
                ? t('artistPortal.authDialog.registerSubtitle', 'Tạo hồ sơ nghệ sĩ để phát hành và quản lý nhạc')
                : t('artistPortal.authDialog.loginSubtitle', 'Đăng nhập tài khoản nghệ sĩ của bạn')}
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ borderRadius: 2 }}>{error}</Alert>}

          {isRegister ? (
            <Box component="form" onSubmit={handleRegisterSubmit}>
              <Stack spacing={1.6}>
                <FloatingTextField
                  fullWidth
                  label={t('artistPortal.authDialog.artistName', 'Tên nghệ sĩ')}
                  value={registerForm.name}
                  onChange={handleRegisterChange('name')}
                  sx={fieldSx}
                  required
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <PersonOutline sx={{ color: '#7c8597' }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <FloatingTextField
                  fullWidth
                  label="Email"
                  type="email"
                  value={registerForm.email}
                  onChange={handleRegisterChange('email')}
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
                  label={t('artistPortal.authDialog.password', 'Mật khẩu')}
                  type={showPassword ? 'text' : 'password'}
                  value={registerForm.password}
                  onChange={handleRegisterChange('password')}
                  sx={fieldSx}
                  required
                  inputProps={{ minLength: 6 }}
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
                <FloatingTextField
                  fullWidth
                  label="Avatar (URL)"
                  value={registerForm.avatar}
                  onChange={handleRegisterChange('avatar')}
                  sx={fieldSx}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start">
                        <ImageOutlined sx={{ color: '#7c8597' }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <FloatingTextField
                  fullWidth
                  label={t('artistPortal.authDialog.bio', 'Giới thiệu')}
                  multiline
                  minRows={3}
                  value={registerForm.bio}
                  onChange={handleRegisterChange('bio')}
                  sx={fieldSx}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ alignSelf: 'flex-start', mt: 1.5 }}>
                        <AlternateEmailOutlined sx={{ color: '#7c8597' }} />
                      </InputAdornment>
                    ),
                  }}
                />
                <Button
                  type="submit"
                  fullWidth
                  variant="contained"
                  disabled={loading}
                  startIcon={<MicExternalOnOutlined />}
                  sx={{
                    py: 1.35,
                    borderRadius: 2,
                    background: 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 70%)',
                    fontWeight: 700,
                  }}
                >
                  {loading ? t('artistPortal.authDialog.registering', 'Đang đăng ký nghệ sĩ...') : t('artistPortal.authDialog.registerArtist', 'Đăng ký Artist')}
                </Button>
              </Stack>
            </Box>
          ) : (
            <>
              <Box component="form" onSubmit={handleSubmit}>
                <Stack spacing={1.6}>
                  <FloatingTextField
                    fullWidth
                    label="Email"
                    type="email"
                    value={formData.email}
                    onChange={handleLoginChange('email')}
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
                    label={t('artistPortal.authDialog.password', 'Mật khẩu')}
                    type={showPassword ? 'text' : 'password'}
                    value={formData.password}
                    onChange={handleLoginChange('password')}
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
                  <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: -0.5 }}>
                    <Button
                      variant="text"
                      size="small"
                      onClick={() => setForgotOpen(true)}
                      sx={{
                        color: '#00bcd4',
                        fontSize: '0.8125rem',
                        fontWeight: 600,
                        textTransform: 'none',
                        p: 0,
                        minWidth: 0,
                        '&:hover': {
                          bgcolor: 'transparent',
                          textDecoration: 'underline',
                        },
                      }}
                    >
                      {t('artistPortal.authDialog.forgotPassword', 'Quên mật khẩu?')}
                    </Button>
                  </Box>
                  <Button
                    type="submit"
                    fullWidth
                    variant="contained"
                    disabled={loading}
                    startIcon={<MicExternalOnOutlined />}
                    sx={{
                      py: 1.35,
                      borderRadius: 2,
                      background: 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 70%)',
                      fontWeight: 700,
                    }}
                  >
                    {loading ? t('artistPortal.authDialog.loggingIn', 'Đang đăng nhập...') : t('artistPortal.authDialog.loginArtist', 'Đăng nhập Artist')}
                  </Button>
                </Stack>
              </Box>

              <Divider>{t('artistPortal.authDialog.or', 'Hoặc')}</Divider>
              {GOOGLE_CLIENT_ID ? (
                <Button type="button" fullWidth variant="outlined" startIcon={<GoogleIcon />} disabled={googleLoading || !googleReady} onClick={handleGoogleLogin} sx={{ py: 1.1, borderRadius: 2, borderColor: '#d8dce6', color: '#db4437', fontWeight: 700 }}>
                  {googleLoading ? t('artistPortal.authDialog.processing', 'Đang xử lý...') : t('artistPortal.authDialog.loginWithGoogle', 'Đăng nhập Artist bằng Google')}
                </Button>
              ) : (
                <Button type="button" fullWidth variant="outlined" startIcon={<GoogleIcon />} disabled sx={{ py: 1.1, borderRadius: 2, borderColor: '#d8dce6', color: '#db4437', fontWeight: 700 }}>
                  {t('artistPortal.authDialog.googleNotConfigured', 'Chưa cấu hình Google Login.')}
                </Button>
              )}
            </>
          )}

          <Box sx={{ textAlign: 'center' }}>
            <Button
              type="button"
              variant="text"
              sx={{ fontWeight: 800, color: '#6c63ff' }}
              onClick={() => switchMode(isRegister ? 'login' : 'register')}
            >
              {isRegister ? t('artistPortal.authDialog.alreadyHaveAccount', 'Đã có tài khoản? Đăng nhập Artist') : t('artistPortal.authDialog.registerArtist', 'Đăng ký Artist')}
            </Button>
          </Box>
        </Stack>
      </DialogContent>
      <ForgotPasswordDialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        role="artist"
        initialEmail={formData.email}
        onSuccess={() => setForgotOpen(false)}
      />
    </Dialog>
  );
}

export default ArtistAuthDialog;
