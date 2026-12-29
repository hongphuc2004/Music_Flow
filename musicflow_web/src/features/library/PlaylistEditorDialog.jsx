import { useEffect, useRef, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
  Switch,
  FormControlLabel,
  Tooltip,
} from '@mui/material';
import {
  CloudUploadRounded as UploadIcon,
  MusicNoteRounded as MusicIcon,
  CloseRounded as CloseIcon,
  AutorenewRounded as RefreshIcon,
  AutoAwesomeRounded as SparklesIcon,
  VisibilityRounded as ViewIcon,
  OpenInNewRounded as OpenIcon,
} from '@mui/icons-material';
import { clientPlaylistsApi, clientAssistantApi } from '../../services/client.service';
import useAppToast from '../../components/common/js/useAppToast';

function coverErrorKey(error) {
  const status = error.response?.status;
  const code = error.response?.data?.code;
  if (code === 'AI_QUOTA_EXCEEDED') return 'aiCoverQuota';
  if (code === 'COVER_PROVIDER_LIMIT') return 'aiCoverProviderLimit';
  if (code === 'COVER_STORAGE') return 'aiCoverStorage';
  if (code === 'COVER_UNAVAILABLE') return 'aiCoverUnavailable';
  if (status === 401) return 'aiCoverLogin';
  if (status === 403) return 'aiCoverDenied';
  if (status === 409) return 'aiCoverPending';
  if (status === 429) return 'aiCoverBusy';
  if (status === 504 || ['ECONNABORTED', 'ETIMEDOUT'].includes(error.code)) return 'aiCoverTimeout';
  if (error.code === 'ERR_NETWORK') return 'aiCoverNetwork';
  if (code === 'COVER_EMPTY') return 'aiCoverError';
  return 'aiCoverFailed';
}

export default function PlaylistEditorDialog({ playlist, onClose, onSaved }) {
  const { t } = useLanguage();
  const { showToast } = useAppToast();
  const [open, setOpen] = useState(true);
  const isEditMode = Boolean(playlist?._id);
  const [playlistName, setPlaylistName] = useState(playlist?.name || '');
  const [playlistDescription, setPlaylistDescription] = useState(playlist?.description || '');
  const [playlistCoverImage, setPlaylistCoverImage] = useState(playlist?.coverImage || '');
  const [playlistIsPublic, setPlaylistIsPublic] = useState(playlist?.isPublic || false);
  const [playlistSaving, setPlaylistSaving] = useState(false);
  const [playlistCoverSource, setPlaylistCoverSource] = useState(playlist?.coverSource || '');
  const [playlistCoverMetadata, setPlaylistCoverMetadata] = useState(playlist?.coverMetadata || {
    photoId: '',
    photographer: '',
    photographerUrl: '',
    unsplashUrl: ''
  });
  const [currentPresets, setCurrentPresets] = useState([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [playlistCoverImageFile, setPlaylistCoverImageFile] = useState(null);
  const [aiCoverPrompt, setAiCoverPrompt] = useState('');
  const [aiCoverGenerating, setAiCoverGenerating] = useState(false);
  const coverRetry = useRef(null);
  const [imagePreviewDialogOpen, setImagePreviewDialogOpen] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState('');
  const [playlistCoverImageFilePreview, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!playlistCoverImageFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(playlistCoverImageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [playlistCoverImageFile]);

  const handleClose = () => {
    if (!playlistSaving) setOpen(false);
  };

  const handleShufflePresets = async () => {
    setPresetsLoading(true);
    try {
      const res = await clientPlaylistsApi.getRandomCovers();
      if (res.data?.success && Array.isArray(res.data.covers) && res.data.covers.length > 0) {
        const shuffled = [...res.data.covers].sort(() => Math.random() - 0.5);
        setCurrentPresets(shuffled.slice(0, 5));
      }
    } catch (err) {
      console.warn("Failed to fetch dynamic covers:", err);
      setCurrentPresets([]);
    } finally {
      setPresetsLoading(false);
    }
  };

  useEffect(() => {
    handleShufflePresets();
  }, []);

  const handleOpenImagePreview = (url) => {
    if (!url) return;
    setPreviewImageUrl(url);
    setImagePreviewDialogOpen(true);
  };

  const handleGenerateAiCover = async () => {
    if (!aiCoverPrompt.trim() || aiCoverGenerating || playlistSaving) return;
    const prompt = `Tạo ảnh bìa playlist ${aiCoverPrompt.trim()}`;
    if (coverRetry.current?.prompt !== prompt || coverRetry.current.until < Date.now()) {
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, '0')).join('');
      coverRetry.current = { prompt, id, until: Date.now() + 300000 };
    }
    setAiCoverGenerating(true);
    try {
      const res = await clientAssistantApi.sendMessage({
        prompt,
        requestId: coverRetry.current.id,
        scope: 'global',
      });
      const imageUrl =
        res.data?.data?.metadata?.imageUrl ||
        res.data?.data?.message?.metadata?.imageUrl ||
        res.data?.data?.clientActions?.find((a) => a.type === 'SHOW_IMAGE')?.payload?.imageUrl;

      if (imageUrl) {
        // The provider returns a URL before the image has actually rendered.
        const preview = new Image();
        preview.src = imageUrl;
        try {
          await preview.decode();
        } catch {
          showToast({ severity: 'error', title: t('library.errorTitle', 'Lỗi'), message: t('library.aiCoverLoadError') });
          return;
        }
        coverRetry.current = null;
        setPlaylistCoverSource('');
        setPlaylistCoverMetadata({});
        setPlaylistCoverImage(imageUrl);
        setPlaylistCoverImageFile(null);
        showToast({ severity: 'success', title: t('library.successTitle', 'Thành công'), message: t('library.aiCoverSuccess', 'Đã tạo ảnh bìa AI nghệ thuật cho playlist!') });
      } else {
        coverRetry.current = null;
        const decision = res.data?.data?.metadata?.domainDecision;
        showToast({ severity: 'error', title: t('library.errorTitle', 'Lỗi'),
          message: t(decision === 'outside' || decision === 'clarify' ? 'library.aiCoverDescription' : 'library.aiCoverError') });
      }
    } catch (err) {
      showToast({ severity: 'error', title: t('library.failedTitle', 'Thất bại'), message: t(`library.${coverErrorKey(err)}`) });
    } finally {
      setAiCoverGenerating(false);
    }
  };

  const handlePlaylistCoverFileChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        showToast({ severity: 'error', title: t('library.invalidFormatTitle', 'Định dạng lỗi'), message: t('library.invalidFormatMsg', 'Chỉ chấp nhận file JPEG, PNG hoặc WebP.') });
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showToast({ severity: 'warning', title: t('library.fileTooLargeTitle', 'File quá lớn'), message: t('library.fileTooLargeMsg', 'Dung lượng ảnh tối đa là 5MB.') });
        return;
      }
      setPlaylistCoverImageFile(file);
      setPlaylistCoverSource('upload');

      setPlaylistCoverImage('');
      setPlaylistCoverMetadata({
        photoId: '',
        photographer: '',
        photographerUrl: '',
        unsplashUrl: ''
      });
    }
  };

  const handleClearPlaylistCoverFile = () => {
    setPlaylistCoverImageFile(null);
    setPlaylistCoverSource('');
  };

  const handleSelectPreset = (preset) => {
    handleClearPlaylistCoverFile();

    setPlaylistCoverImage(preset.coverUrl);
    setPlaylistCoverSource('unsplash');
    setPlaylistCoverMetadata({
      photoId: preset.id || '',
      photographer: preset.photographer || '',
      photographerUrl: preset.photographerUrl || '',
      unsplashUrl: preset.unsplashUrl || ''
    });
  };

  const handleSavePlaylist = async () => {
    if (!playlistName.trim()) {
      showToast({ severity: 'warning', title: t('library.enterInfoTitle', 'Nhập thông tin'), message: t('library.enterPlaylistNameMsg', 'Vui lòng nhập tên playlist.') });
      return;
    }

    try {
      setPlaylistSaving(true);

      const formData = new FormData();
      formData.append('name', playlistName.trim());
      formData.append('description', playlistDescription.trim());
      formData.append('isPublic', String(playlistIsPublic));
      formData.append('coverSource', playlistCoverSource);

      if (playlistCoverSource === 'upload' && playlistCoverImageFile) {
        formData.append('coverImageFile', playlistCoverImageFile);
      } else if (playlistCoverSource === 'unsplash') {
        formData.append('coverImage', playlistCoverImage);
        formData.append('photoId', playlistCoverMetadata.photoId);
        formData.append('photographer', playlistCoverMetadata.photographer);
        formData.append('photographerUrl', playlistCoverMetadata.photographerUrl);
        formData.append('unsplashUrl', playlistCoverMetadata.unsplashUrl);
      } else {
        formData.append('coverImage', playlistCoverImage);
      }

      if (isEditMode) {
        await clientPlaylistsApi.update(playlist._id, formData);
        showToast({ severity: 'success', title: t('library.updatedTitle', 'Cập nhật'), message: t('library.updatePlaylistSuccess', 'Cập nhật playlist thành công!') });
      } else {
        await clientPlaylistsApi.create(formData);
        showToast({ severity: 'success', title: t('library.createdTitle', 'Tạo mới'), message: t('library.createPlaylistSuccess', 'Tạo playlist thành công!') });
      }

      setOpen(false);
      onSaved();
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('library.failedTitle', 'Thất bại'),
        message: err.response?.data?.message || t('library.savePlaylistFailed', 'Lưu playlist thất bại.'),
      });
    } finally {
      setPlaylistSaving(false);
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={handleClose}
        slotProps={{ transition: { onExited: onClose } }}
        fullWidth
        maxWidth="xs"
        PaperProps={{
          sx: {
            borderRadius: '14px',
            p: 1.5,
            border: '1px solid',
            borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
            backgroundImage: (theme) => theme.palette.mode === 'dark'
              ? 'radial-gradient(circle at top right, rgba(108, 99, 255, 0.12), transparent 60%)'
              : 'radial-gradient(circle at top right, rgba(6, 182, 212, 0.1), transparent 60%)',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 900, fontSize: '1.35rem', pb: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {isEditMode ? t('library.editPlaylistDialogTitle', 'Chỉnh sửa playlist') : t('library.createNewPlaylistCardTitle', 'Tạo playlist mới')}
          <IconButton
            size="small"
            onClick={handleClose}
            disabled={playlistSaving}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2.5, pt: '16px !important' }}>

          {/* Centered Premium Image Preview Area */}
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', mb: 0.5 }}>
            {(() => {
              const activeCoverUrl = (playlistCoverSource === 'upload' && playlistCoverImageFilePreview)
                ? playlistCoverImageFilePreview
                : playlistCoverImage;

              return (
                <Tooltip title={activeCoverUrl ? t('library.viewFullImageTooltip', 'Click để xem ảnh kích thước đầy đủ') : ''} arrow>
                  <Box
                    onClick={() => activeCoverUrl && handleOpenImagePreview(activeCoverUrl)}
                    sx={{
                      width: 140,
                      height: 140,
                      borderRadius: '20px',
                      overflow: 'hidden',
                      position: 'relative',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                      border: '1.5px solid',
                      borderColor: activeCoverUrl ? '#8b5cf6' : 'divider',
                      backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: activeCoverUrl ? 'pointer' : 'default',
                      '&:hover .cover-hover-overlay': { opacity: 1 },
                      '&:hover .cover-img': { transform: 'scale(1.05)' },
                    }}
                  >
                    {activeCoverUrl ? (
                      <>
                        <Box
                          className="cover-img"
                          component="img"
                          src={activeCoverUrl}
                          sx={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s ease' }}
                        />
                        <Box
                          className="cover-hover-overlay"
                          sx={{
                            position: 'absolute',
                            inset: 0,
                            bgcolor: 'rgba(15, 23, 42, 0.65)',
                            backdropFilter: 'blur(3px)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#fff',
                            gap: 0.5,
                            opacity: 0,
                            transition: 'opacity 0.25s ease',
                          }}
                        >
                          <ViewIcon sx={{ fontSize: 24, color: '#fff' }} />
                          <Typography variant="caption" sx={{ fontSize: 11, fontWeight: 700 }}>
                            {t('library.viewFullHd', 'Xem full HD')}
                          </Typography>
                        </Box>
                      </>
                    ) : (
                      <MusicIcon sx={{ fontSize: 48, color: 'text.secondary', opacity: 0.4 }} />
                    )}
                  </Box>
                </Tooltip>
              );
            })()}
          </Box>

          {/* Local Upload Form Row */}
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: -1, mb: 0.5 }}>
            <Button
              variant="outlined"
              component="label"
              disabled={playlistSaving || aiCoverGenerating}
              startIcon={<UploadIcon />}
              sx={{
                borderRadius: '12px',
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '0.8rem',
                borderColor: 'rgba(108, 99, 255, 0.3)',
                color: '#6c63ff',
                py: 0.6,
                px: 2,
                flexShrink: 0,
                '&:hover': {
                  borderColor: '#6c63ff',
                  bgcolor: 'rgba(108, 99, 255, 0.04)',
                }
              }}
            >
              {t('library.uploadImageBtn', 'Tải ảnh lên')}
              <input
                type="file"
                hidden
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePlaylistCoverFileChange}
              />
            </Button>

            {playlistCoverSource === 'upload' && playlistCoverImageFile ? (
              <Stack direction="row" alignItems="center" spacing={1} sx={{ flexGrow: 1, minWidth: 0 }}>
                <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                  <Typography variant="caption" fontWeight={700} noWrap sx={{ display: 'block' }}>
                    {playlistCoverImageFile.name}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {(playlistCoverImageFile.size / 1024 / 1024).toFixed(2)} MB
                  </Typography>
                </Box>
                <IconButton size="small" onClick={handleClearPlaylistCoverFile} disabled={playlistSaving} sx={{ p: 0.5 }}>
                  <CloseIcon sx={{ fontSize: 16 }} />
                </IconButton>
              </Stack>
            ) : (
              <Typography variant="caption" color="text.secondary">
                {t('library.imageFormatHint', 'JPEG, PNG, WebP (Tối đa 5MB)')}
              </Typography>
            )}
          </Stack>

          <TextField
            autoFocus
            label={t('library.playlistNameLabel', 'Tên playlist *')}
            value={playlistName}
            onChange={(e) => setPlaylistName(e.target.value)}
            fullWidth
            variant="outlined"
            disabled={playlistSaving}
            InputProps={{ sx: { borderRadius: '14px' } }}
            InputLabelProps={{
              sx: {
                '&.MuiInputLabel-shrink': {
                  backgroundColor: 'background.paper',
                  px: 0.8,
                  borderRadius: '4px',
                },
              }
            }}
          />

          <TextField
            label={t('library.descriptionLabel', 'Mô tả')}
            value={playlistDescription}
            onChange={(e) => setPlaylistDescription(e.target.value)}
            fullWidth
            multiline
            minRows={2}
            variant="outlined"
            disabled={playlistSaving}
            InputProps={{ sx: { borderRadius: '14px' } }}
            InputLabelProps={{
              sx: {
                '&.MuiInputLabel-shrink': {
                  backgroundColor: 'background.paper',
                  px: 0.8,
                  borderRadius: '4px',
                },
              }
            }}
          />

          {/* Dynamic Unsplash Presets Row */}
          <Box>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                {t('library.webPresetsLabel', 'Hoặc chọn mẫu gợi ý từ hệ thống:')}
              </Typography>
              <Tooltip title={t('library.refreshPresetsTooltip', 'Làm mới mẫu ảnh gợi ý')}>
                <span>
                  <IconButton
                    size="small"
                    onClick={handleShufflePresets}
                    disabled={presetsLoading || playlistSaving}
                    sx={{ color: 'text.secondary', p: 0.25 }}
                  >
                    {presetsLoading ? (
                      <CircularProgress size={14} color="inherit" />
                    ) : (
                      <RefreshIcon sx={{ fontSize: 16 }} />
                    )}
                  </IconButton>
                </span>
              </Tooltip>
            </Stack>

            <Stack
              direction="row"
              spacing={1.5}
              sx={{
                overflowX: 'auto',
                pb: 1,
                minHeight: 66,
                WebkitOverflowScrolling: 'touch',
                touchAction: 'pan-x',
              }}
            >
              {currentPresets.map((preset, i) => (
                <Box
                  key={preset.id || i}
                  onClick={() => !playlistSaving && !aiCoverGenerating && handleSelectPreset(preset)}
                  sx={{
                    flexShrink: 0,
                    width: 58,
                    height: 58,
                    borderRadius: '10px',
                    overflow: 'hidden',
                    cursor: playlistSaving ? 'default' : 'pointer',
                    position: 'relative',
                    border: '2.5px solid',
                    borderColor: (playlistCoverSource === 'unsplash' && playlistCoverImage === preset.coverUrl) ? '#6c63ff' : 'transparent',
                    boxShadow: (playlistCoverSource === 'unsplash' && playlistCoverImage === preset.coverUrl) ? '0 0 12px rgba(108,99,255,0.4)' : 'none',
                    transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                    '&:hover': {
                      transform: playlistSaving ? 'none' : 'scale(1.08)',
                    },
                  }}
                  title={preset.photographer}
                >
                  <Box
                    component="img"
                    src={preset.thumbnailUrl}
                    alt={preset.photographer}
                    sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                </Box>
              ))}
              {!presetsLoading && !currentPresets.length && (
                <Typography variant="caption" color="text.secondary">
                  {t('library.noPresetsFound', 'Không tìm thấy gợi ý nào.')}
                </Typography>
              )}
            </Stack>

            {/* AI Cover Generation Suggestion Banner & Input */}
            <Paper
              elevation={0}
              sx={{
                mt: 1.75,
                p: 1.75,
                borderRadius: '16px',
                background: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'linear-gradient(135deg, rgba(124, 58, 237, 0.15), rgba(99, 102, 241, 0.08))'
                    : 'linear-gradient(135deg, rgba(124, 58, 237, 0.08), rgba(99, 102, 241, 0.04))',
                border: '1px dashed rgba(139, 92, 246, 0.4)',
              }}
            >
              <Stack spacing={1.25}>
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Stack direction="row" spacing={1} alignItems="center">
                    <SparklesIcon sx={{ fontSize: 18, color: '#8b5cf6' }} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 800, fontSize: '0.85rem' }}>
                      {t('library.aiCoverHeading', 'Chưa chọn được ảnh ưng ý? Sáng tạo với AI ✨')}
                    </Typography>
                  </Stack>
                  <Chip
                    label="AI Image"
                    size="small"
                    sx={{
                      bgcolor: 'rgba(139, 92, 246, 0.15)',
                      color: '#8b5cf6',
                      fontWeight: 700,
                      fontSize: 10,
                    }}
                  />
                </Stack>

                <Stack direction="row" spacing={1} alignItems="center">
                  <TextField
                    placeholder={t('library.aiCoverPromptPlaceholder', 'Mô tả ảnh bìa (Ví dụ: Bầu trời đêm lung linh, lofi...)')}
                    size="small"
                    value={aiCoverPrompt}
                    onChange={(e) => setAiCoverPrompt(e.target.value)}
                    onKeyPress={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleGenerateAiCover();
                      }
                    }}
                    disabled={aiCoverGenerating || playlistSaving}
                    fullWidth
                    InputProps={{
                      sx: {
                        borderRadius: '12px',
                        fontSize: '0.8rem',
                        bgcolor: (theme) =>
                          theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.2)' : '#ffffff',
                      },
                    }}
                  />
                  <Button
                    variant="contained"
                    size="small"
                    disabled={!aiCoverPrompt.trim() || aiCoverGenerating || playlistSaving}
                    onClick={handleGenerateAiCover}
                    startIcon={aiCoverGenerating ? <CircularProgress size={14} color="inherit" /> : <SparklesIcon sx={{ fontSize: 15 }} />}
                    sx={{
                      borderRadius: '12px',
                      background: 'linear-gradient(135deg, #7c3aed, #4f46e5)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: '0.775rem',
                      textTransform: 'none',
                      whiteSpace: 'nowrap',
                      py: 0.8,
                      px: 2,
                      boxShadow: '0 2px 8px rgba(124, 58, 237, 0.35)',
                      '&:hover': {
                        background: 'linear-gradient(135deg, #6d28d9, #4338ca)',
                      },
                    }}
                  >
                    {aiCoverGenerating ? t('library.aiCoverGenerating', 'Đang tạo...') : t('library.aiCoverGenerateBtn', 'Tạo với AI')}
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          </Box>

          <FormControlLabel
            control={
              <Switch
                checked={playlistIsPublic}
                onChange={(e) => setPlaylistIsPublic(e.target.checked)}
                color="primary"
                disabled={playlistSaving}
              />
            }
            label={
              <Typography variant="body2" fontWeight={700}>
                {playlistIsPublic ? t('library.publicPlaylistLabel', 'Công khai cho mọi người xem') : t('library.privatePlaylistLabel', 'Chỉ mình bạn truy cập (Riêng tư)')}
              </Typography>
            }
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, gap: 1 }}>
          <Button
            onClick={handleClose}
            disabled={playlistSaving}
            sx={{ borderRadius: '12px', fontWeight: 800, color: 'text.secondary' }}
          >
            {t('library.cancelBtn', 'Hủy')}
          </Button>
          <Button
            onClick={handleSavePlaylist}
            disabled={playlistSaving || aiCoverGenerating}
            variant="contained"
            sx={{
              borderRadius: '12px',
              px: 3.5,
              fontWeight: 800,
              background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
              color: '#fff',
              boxShadow: '0 4px 15px rgba(108, 99, 255, 0.3)',
              transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
              '&:hover': {
                background: 'linear-gradient(135deg, #5b54e0 0%, #00a4b8 100%)',
                transform: 'scale(1.03)',
              },
            }}
          >
            {playlistSaving ? t('library.savingBtn', 'Đang lưu...') : t('library.saveBtn', 'Lưu lại')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* High-Resolution Image Preview Lightbox Dialog */}
      <Dialog
        open={imagePreviewDialogOpen}
        onClose={() => setImagePreviewDialogOpen(false)}
        maxWidth="sm"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '14px',
            overflow: 'hidden',
            bgcolor: '#0f172a',
            color: '#fff',
            border: '1px solid rgba(139, 92, 246, 0.4)',
            boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
          },
        }}
      >
        <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', pb: 1, pt: 2, px: 3 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <SparklesIcon sx={{ color: '#a855f7', fontSize: 20 }} />
            <Typography variant="h6" sx={{ fontWeight: 800, fontSize: '1.05rem', color: '#fff' }}>
              {t('library.playlistCoverPreviewTitle', 'Ảnh bìa Playlist')}
            </Typography>
          </Stack>
          <IconButton onClick={() => setImagePreviewDialogOpen(false)} sx={{ color: 'rgba(255,255,255,0.7)', '&:hover': { color: '#fff' } }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 2.5, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {previewImageUrl && (
            <Box
              component="img"
              src={previewImageUrl}
              alt="Full Cover Preview"
              sx={{
                width: '100%',
                maxWidth: 480,
                maxHeight: 480,
                aspectRatio: '1/1',
                borderRadius: 4,
                objectFit: 'cover',
                boxShadow: '0 12px 36px rgba(0,0,0,0.5)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            />
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5, justifyContent: 'space-between' }}>
          <Button
            variant="outlined"
            startIcon={<OpenIcon />}
            onClick={() => window.open(previewImageUrl, '_blank')}
            sx={{ borderRadius: '12px', borderColor: 'rgba(255,255,255,0.2)', color: '#fff', textTransform: 'none', fontWeight: 600, '&:hover': { borderColor: '#8b5cf6' } }}
          >
            {t('library.openInNewTabBtn', 'Mở trong tab mới')}
          </Button>
          <Button
            variant="contained"
            onClick={() => setImagePreviewDialogOpen(false)}
            sx={{ borderRadius: '12px', bgcolor: '#7c3aed', color: '#fff', textTransform: 'none', fontWeight: 700, px: 3, '&:hover': { bgcolor: '#6d28d9' } }}
          >
            {t('library.closeBtn', 'Đóng')}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
