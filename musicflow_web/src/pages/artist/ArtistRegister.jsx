import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../../services/api';
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AlbumOutlined,
  AlternateEmailOutlined,
  EmailOutlined,
  GraphicEqOutlined,
  ImageOutlined,
  LockOutlined,
  MicExternalOnOutlined,
  MusicNote as MusicNoteIcon,
  PersonOutline,
  Visibility,
  VisibilityOff,
} from '@mui/icons-material';
import FloatingTextField from '../../components/common/ui/FloatingTextField';
import { useLanguage } from '../../context/LanguageContext';

const ArtistRegister = () => {
  const [form, setForm] = useState({ name: '', email: '', password: '', avatar: '', bio: '' });
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const { t } = useLanguage();

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    setError('');
    try {
      const res = await api.post('/artist/register', form);
      setMessage(res.data.message || t('artistPortal.register.registerSuccess', 'Đăng ký thành công!'));
      localStorage.removeItem('role');
      setTimeout(() => {
        window.location.replace('/artist/dashboard?auth=login');
      }, 1200);
    } catch (err) {
      setError(err.response?.data?.message || t('artistPortal.register.registerFailed', 'Đăng ký thất bại'));
    }
    setLoading(false);
  };

  const fieldSx = {
    mb: 2,
    '& .MuiOutlinedInput-root': {
      borderRadius: '16px',
      bgcolor: '#f7f8fb',
      '& input': {
        color: '#0f172a',
      },
      '& textarea': {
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
    '& .MuiInputLabel-root.Mui-focused': {
      color: '#00bcd4 !important',
    },
    '&:hover .MuiInputLabel-shrink': {
      color: '#00bcd4 !important',
    },
  };

  return (
    <Box sx={{ minHeight: '100vh', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', px: { xs: 2.5, md: 5 }, py: { xs: 4, md: 6 }, background: 'radial-gradient(circle at 16% 20%, rgba(0, 188, 212, 0.24), transparent 28%), radial-gradient(circle at 86% 12%, rgba(108, 99, 255, 0.22), transparent 30%), linear-gradient(135deg, #f1fbff 0%, #f7f5ff 48%, #eef7ff 100%)' }}>
      <Box sx={{ width: '100%', maxWidth: 1120, display: 'grid', gridTemplateColumns: { xs: '1fr', md: '0.95fr 1.05fr' }, gap: { xs: 3, md: 5 }, alignItems: 'center' }}>
        <Paper elevation={0} sx={{ p: { xs: 3, sm: 4.5 }, width: '100%', maxWidth: 520, mx: 'auto', borderRadius: 4, bgcolor: 'rgba(255,255,255,0.96)', border: '1px solid rgba(255,255,255,0.74)', boxShadow: '0 26px 80px rgba(37, 47, 74, 0.18)' }}>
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
              {t('artistPortal.register.title', 'Đăng ký Artist')}
            </Typography>
            <Typography sx={{ fontSize: 15.5, color: '#475569' }}>
              {t('artistPortal.register.subtitle', 'Tạo hồ sơ nghệ sĩ để phát hành và quản lý nhạc')}
            </Typography>
          </Box>

          {message && <Alert severity="success" sx={{ mb: 2.5, borderRadius: 2 }}>{message}</Alert>}
          {error && <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>{error}</Alert>}

          <form onSubmit={handleSubmit}>
            <FloatingTextField
              name="name"
              label={t('artistPortal.register.artistName', 'Tên nghệ sĩ')}
              fullWidth
              sx={fieldSx}
              value={form.name}
              onChange={handleChange}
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
              name="email"
              label="Email"
              type="email"
              fullWidth
              sx={fieldSx}
              value={form.email}
              onChange={handleChange}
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
              name="password"
              label={t('artistPortal.register.password', 'Mật khẩu')}
              type={showPassword ? 'text' : 'password'}
              fullWidth
              sx={fieldSx}
              value={form.password}
              onChange={handleChange}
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
                    <IconButton onClick={() => setShowPassword(!showPassword)} edge="end" aria-label={showPassword ? t('artistPortal.register.hidePassword', 'Ẩn mật khẩu') : t('artistPortal.register.showPassword', 'Hiện mật khẩu')}>
                      {showPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <FloatingTextField
              name="avatar"
              label="Avatar (URL)"
              fullWidth
              sx={fieldSx}
              value={form.avatar}
              onChange={handleChange}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <ImageOutlined sx={{ color: '#7c8597' }} />
                  </InputAdornment>
                ),
              }}
            />
            <FloatingTextField
              name="bio"
              label={t('artistPortal.register.bio', 'Giới thiệu')}
              fullWidth
              multiline
              minRows={3}
              sx={{ ...fieldSx, mb: 3 }}
              value={form.bio}
              onChange={handleChange}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start" sx={{ alignSelf: 'flex-start', mt: 1.5 }}>
                    <AlternateEmailOutlined sx={{ color: '#7c8597' }} />
                  </InputAdornment>
                ),
              }}
            />
            <Button type="submit" fullWidth variant="contained" size="large" disabled={loading} sx={{ py: 1.55, borderRadius: 2, fontSize: 16, background: 'linear-gradient(135deg, #00bcd4 0%, #6c63ff 76%)', boxShadow: '0 14px 28px rgba(0, 188, 212, 0.24)', '&:hover': { background: 'linear-gradient(135deg, #00a9bd 0%, #5f57f4 76%)' } }}>
              {loading ? t('artistPortal.register.registering', 'Đang đăng ký...') : t('artistPortal.register.submit', 'Đăng ký')}
            </Button>
          </form>

          <Box sx={{ mt: 3.5, textAlign: 'center' }}>
            <Button variant="text" sx={{ color: '#00a9bd', fontWeight: 800 }} onClick={() => navigate('/artist/dashboard?auth=login')}>
              {t('artistPortal.register.alreadyHaveAccount', 'Đã có tài khoản Artist? Đăng nhập')}
            </Button>
          </Box>
        </Paper>

        <Box sx={{ color: '#111827', display: { xs: 'none', md: 'block' } }}>
          <Chip icon={<MicExternalOnOutlined />} label="Creator profile" sx={{ mb: 3, color: '#175a66', bgcolor: 'rgba(255,255,255,0.72)', border: '1px solid rgba(23,90,102,0.14)', '& .MuiChip-icon': { color: '#00bcd4' } }} />
          <Typography component="h1" sx={{ maxWidth: 540, fontSize: { md: 52, lg: 60 }, lineHeight: 1, fontWeight: 850, mb: 2 }}>
            {t('artistPortal.register.heroTitle', 'Đưa âm nhạc của bạn lên MusicFlow.')}
          </Typography>
          <Typography sx={{ maxWidth: 480, color: '#536070', fontSize: 17, lineHeight: 1.7 }}>
            {t('artistPortal.register.heroSubtitle', 'Tạo hồ sơ nghệ sĩ, quản lý bài phát hành và xây dựng sự hiện diện của bạn với người nghe.')}
          </Typography>
          <Stack direction="row" spacing={2} sx={{ mt: 5 }}>
            {[
              { icon: <AlbumOutlined />, label: t('artistPortal.register.featureRelease', 'Phát hành') },
              { icon: <GraphicEqOutlined />, label: t('artistPortal.register.featureTrack', 'Theo dõi') },
              { icon: <MicExternalOnOutlined />, label: t('artistPortal.register.featureProfile', 'Hồ sơ') },
            ].map((item) => (
              <Box key={item.label} sx={{ minWidth: 118, p: 2, borderRadius: 2, bgcolor: 'rgba(255,255,255,0.68)', border: '1px solid rgba(17,24,39,0.08)', boxShadow: '0 18px 42px rgba(37, 47, 74, 0.08)' }}>
                <Box sx={{ color: '#00bcd4', mb: 1, display: 'flex' }}>{item.icon}</Box>
                <Typography fontWeight={800}>{item.label}</Typography>
              </Box>
            ))}
          </Stack>
        </Box>
      </Box>
    </Box>
  );
};

export default ArtistRegister;
