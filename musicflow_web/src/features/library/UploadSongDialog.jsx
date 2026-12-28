import { useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { CloseRounded as CloseIcon } from '@mui/icons-material';
import { clientSongsApi } from '../../services/client.service';
import FileUploader from '../../components/common/ui/FileUploader';
import useAppToast from '../../components/common/js/useAppToast';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function UploadSongDialog({ song: editingUploadSong, onClose, onSaved }) {
  const { t } = useLanguage();
  const { showToast, updateToast } = useAppToast();
  const [open, setOpen] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadTitle, setUploadTitle] = useState(editingUploadSong?.title || '');
  const [uploadLyrics, setUploadLyrics] = useState(editingUploadSong?.lyrics || '');
  const [uploadAudioFile, setUploadAudioFile] = useState(null);
  const [uploadImageFile, setUploadImageFile] = useState(null);
  const [uploadImageUrl, setUploadImageUrl] = useState(editingUploadSong?.imageUrl || '');
  const [imagePreview, setPreviewUrl] = useState('');
  useEffect(() => {
    if (!uploadImageFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(uploadImageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [uploadImageFile]);

  const handleClose = () => {
    if (!uploading) setOpen(false);
  };

  const handleUploadSubmit = async () => {
    const isEditing = Boolean(editingUploadSong?._id);

    if (!isEditing && !uploadAudioFile) {
      showToast({
        severity: 'error',
        title: t('library.missingFileTitle', 'Thiếu file'),
        message: t('library.missingAudioMsg', 'Vui lòng chọn file audio để upload.'),
      });
      return;
    }

    const loadingTitle = isEditing ? t('library.updatingTitle', 'Đang cập nhật') : t('library.uploadingTitle', 'Đang tải lên');
    const loadingMessage = isEditing
      ? t('library.updatingSongMsg', 'Bài hát của bạn đang được cập nhật...')
      : t('library.uploadingSongMsg', 'Bài hát của bạn đang được tải lên...');
    let visualProgress = 0;
    let progressTimer = null;
    const showUploadToast = (progress) => {
      showToast({
        severity: 'info',
        title: loadingTitle,
        message: loadingMessage,
        loading: true,
        progress,
      });
    };
    const updateUploadProgress = (progress) => {
      updateToast({ progress });
    };

    try {
      setUploading(true);
      showUploadToast(0);
      progressTimer = window.setInterval(() => {
        const remaining = 94 - visualProgress;
        const nextStep = Math.max(0.45, remaining * 0.045);
        visualProgress = Math.min(94, visualProgress + nextStep);
        updateUploadProgress(Math.round(visualProgress));
      }, 450);

      const formData = new FormData();
      if (uploadAudioFile) formData.append('audio', uploadAudioFile);
      if (uploadImageFile) formData.append('image', uploadImageFile);
      if (
        uploadImageUrl.trim() &&
        (!isEditing || uploadImageUrl.trim() !== String(editingUploadSong?.imageUrl || '').trim())
      ) {
        formData.append('imageUrl', uploadImageUrl.trim());
      }
      if (uploadTitle.trim()) formData.append('title', uploadTitle.trim());
      if (isEditing || uploadLyrics.trim()) formData.append('lyrics', uploadLyrics);
      if (!isEditing) formData.append('isPublic', 'false');

      if (isEditing) {
        await clientSongsApi.updateSong(editingUploadSong._id, formData);
      } else {
        await clientSongsApi.uploadSong(formData);
      }
      if (progressTimer) window.clearInterval(progressTimer);
      progressTimer = null;
      updateUploadProgress(100);
      await wait(350);
      setOpen(false);
      onSaved();
      showToast({
        severity: 'success',
        title: t('library.successTitle', 'Thành công'),
        message: isEditing
          ? t('library.updateSongSuccess', 'Cập nhật bài hát thành công!')
          : t('library.uploadSongSuccess', 'Tải lên bài hát thành công!'),
      });
    } catch (err) {
      const message = err.response?.data?.message || (isEditing
        ? t('library.updateSongFailed', 'Cập nhật bài hát thất bại.')
        : t('library.uploadSongFailed', 'Upload bài hát thất bại.'));
      showToast({
        severity: 'error',
        title: isEditing ? t('library.updateFailedTitle', 'Cập nhật thất bại') : t('library.uploadFailedTitle', 'Tải lên thất bại'),
        message,
      });
    } finally {
      if (progressTimer) window.clearInterval(progressTimer);
      setUploading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      slotProps={{ transition: { onExited: onClose } }}
      fullWidth
      maxWidth="sm"
      PaperProps={{ sx: { borderRadius: '14px' } }}
    >
      <DialogTitle sx={{ fontWeight: 900, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        {editingUploadSong ? t('library.editSongDialogTitle', 'Chỉnh sửa bài hát') : t('library.uploadNewSongDialogTitle', 'Tải lên bài hát mới')}
        <IconButton
          size="small"
          onClick={handleClose}
          disabled={uploading}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ mt: 1 }}>
          <TextField
            label={t('library.songTitleOptionalLabel', 'Tên bài hát (tùy chọn)')}
            value={uploadTitle}
            onChange={(event) => setUploadTitle(event.target.value)}
            fullWidth
            InputProps={{ sx: { borderRadius: '14px' } }}
          />
          <TextField
            label={t('library.lyricsOptionalLabel', 'Lời bài hát (tùy chọn)')}
            value={uploadLyrics}
            onChange={(event) => setUploadLyrics(event.target.value)}
            multiline
            minRows={3}
            fullWidth
            InputProps={{ sx: { borderRadius: '14px' } }}
          />

          <Box>
            <Typography variant="caption" fontWeight={800} sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
              {t('library.audioFileLabel', 'File âm thanh bài hát')} {editingUploadSong ? t('library.optionalSuffix', '(tùy chọn)') : '*'}
            </Typography>
            <FileUploader
              file={uploadAudioFile}
              onFileSelect={(file) => setUploadAudioFile(file)}
              onFileRemove={() => setUploadAudioFile(null)}
              accept="audio/*"
              title={editingUploadSong ? t('library.dropNewAudioTitle', 'Kéo thả file nhạc mới hoặc') : t('library.dropAudioTitle', 'Kéo thả file bài hát hoặc')}
              browseText={t('library.browseAudioText', 'chọn file nhạc')}
              subtitle={t('library.audioFormatsSubtitle', 'MP3, WAV, FLAC, M4A · Tối đa 50 MB')}
            />
          </Box>

          <Box>
            <Typography variant="caption" fontWeight={800} sx={{ color: 'text.secondary', display: 'block', mb: 1 }}>
              {t('library.coverImageOptionalLabel', 'Hình ảnh bìa bài hát (tùy chọn)')}
            </Typography>
            <Grid container spacing={2} alignItems="center">
              <Grid size={{ xs: (uploadImageFile || uploadImageUrl || editingUploadSong?.imageUrl) ? 8 : 12 }}>
                <FileUploader
                  file={uploadImageFile}
                  onFileSelect={(file) => setUploadImageFile(file)}
                  onFileRemove={() => setUploadImageFile(null)}
                  accept="image/*"
                  title={t('library.dropCoverTitle', 'Kéo thả ảnh bìa hoặc')}
                  browseText={t('library.browseCoverText', 'chọn ảnh bìa')}
                  subtitle={t('library.coverFormatsSubtitle', 'PNG, JPG, WEBP · Tối đa 10 MB')}
                  compact
                />
              </Grid>

              {(uploadImageFile || uploadImageUrl || editingUploadSong?.imageUrl) && (
                <Grid size={{ xs: 4 }}>
                  <Box
                    sx={{
                      width: '100%',
                      height: 90,
                      borderRadius: 2.5,
                      border: '1px solid',
                      borderColor: 'divider',
                      overflow: 'hidden',
                      display: 'grid',
                      placeItems: 'center',
                      bgcolor: 'action.hover',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
                    }}
                  >
                    <img
                      src={imagePreview || uploadImageUrl || editingUploadSong?.imageUrl}
                      alt="Cover preview"
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </Box>
                </Grid>
              )}
            </Grid>

            {/* 🔗 DIRECT IMAGE URL INPUT */}
            <TextField
              fullWidth
              size="small"
              label={t('library.directImageUrlLabel', 'Hoặc dán link ảnh bìa trực tuyến (Image URL)')}
              placeholder="https://example.com/cover.jpg"
              value={uploadImageUrl}
              onChange={(e) => setUploadImageUrl(e.target.value)}
              InputProps={{
                sx: { borderRadius: '14px' },
              }}
              sx={{ mt: 1.5 }}
              helperText={t('library.directImageUrlHelper', 'Dán link ảnh trực tiếp nếu bạn không muốn chọn file từ máy.')}
            />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button
          onClick={handleClose}
          sx={{ borderRadius: '12px', color: 'text.secondary', fontWeight: 800 }}
        >
          {t('library.cancelBtn', 'Hủy')}
        </Button>
        <Button onClick={handleUploadSubmit} disabled={uploading} variant="contained" sx={{ borderRadius: '12px', px: 3.5, fontWeight: 800 }}>
          {uploading
            ? (editingUploadSong ? t('library.updatingBtn', 'Đang cập nhật...') : t('library.uploadingBtn', 'Đang tải lên...'))
            : (editingUploadSong ? t('library.updateBtn', 'Cập nhật') : t('library.uploadNowBtn', 'Tải lên ngay'))}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
