import { useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  AutoAwesomeRounded as AutoIcon,
  CheckCircleRounded as CheckCircleIcon,
  Close as CloseIcon,
  CloudUploadRounded as UploadIcon,
  DeleteOutline as DeleteIcon,
  ErrorOutline as ErrorIcon,
  MusicNoteRounded as MusicNoteIcon,
} from '@mui/icons-material';
import { songsApi } from '../../services/admin.service';
import useAppToast from '../common/js/useAppToast';

const MAX_BATCH_FILES = 3;

const dataUrlToFile = async (dataUrl, filename = 'cover.jpg') => {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: blob.type || 'image/jpeg' });
};

function BatchSongUploadDialog({ open, onClose, artistOptions = [], topicOptions = [], onSuccess }) {
  const { showToast } = useAppToast();
  const [items, setItems] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [autoCreateArtists, setAutoCreateArtists] = useState(true);
  const matchControllersRef = useRef(new Map());

  const artistNames = artistOptions.map((a) => a.name).filter(Boolean);
  const topicNames = topicOptions.map((t) => t.name).filter(Boolean);

  const updateItem = (id, patch) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const matchSingleFile = async (itemId, file) => {
    const controller = new AbortController();
    matchControllersRef.current.set(itemId, controller);
    try {
      const fd = new FormData();
      fd.append('fileName', file.name);
      fd.append('audio', file);
      const res = await songsApi.matchMetadata(fd, { signal: controller.signal });
      const data = res.data || {};

      let embeddedFile = null;
      if (data.embeddedImageDataUrl) {
        embeddedFile = await dataUrlToFile(
          data.embeddedImageDataUrl,
          `${file.name.replace(/\.[^.]+$/, '')}-cover.jpg`
        );
      }

      const matchedNames = Array.isArray(data.matchedArtists)
        ? data.matchedArtists.map((a) => a.name)
        : [];
      const unmatched = Array.isArray(data.unmatchedArtistNames)
        ? data.unmatchedArtistNames
        : [];

      updateItem(itemId, {
        matching: false,
        matchFound: Boolean(data.matchFound),
        title: data.title || file.name.replace(/\.[^.]+$/, ''),
        artists: [...new Set([...matchedNames, ...unmatched])],
        unmatchedArtistNames: unmatched,
        topicName: data.matchedTopic?.name || data.genreNames?.[0] || '',
        album: data.album || null,
        duplicateWarning: data.duplicateWarning || null,
        allowDuplicate: false,
        imageUrl: data.imageUrl || '',
        imageFile: embeddedFile,
        imagePreview: data.embeddedImageDataUrl || data.imageUrl || '',
        lyrics: data.lyrics || '',
      });
    } catch (err) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      updateItem(itemId, {
        matching: false,
        title: file.name.replace(/\.[^.]+$/, ''),
      });
    } finally {
      matchControllersRef.current.delete(itemId);
    }
  };

  const handleSelectFiles = (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    const remainingSlots = MAX_BATCH_FILES - items.length;
    if (remainingSlots <= 0) {
      showToast({
        severity: 'warning',
        title: 'Giới hạn 3 bài',
        message: 'Chỉ upload tối đa 3 bài mỗi lần để tránh nghẽn server.',
      });
      return;
    }

    const accepted = selected.slice(0, remainingSlots);
    if (selected.length > remainingSlots) {
      showToast({
        severity: 'warning',
        title: 'Đã cắt bớt danh sách',
        message: `Chỉ nhận tối đa ${MAX_BATCH_FILES} bài/lần.`,
      });
    }

    const newItems = accepted.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      audioFile: file,
      title: file.name.replace(/\.[^.]+$/, ''),
      artists: [],
      unmatchedArtistNames: [],
      topicName: '',
      album: null,
      duplicateWarning: null,
      allowDuplicate: false,
      imageUrl: '',
      imageFile: null,
      imagePreview: '',
      lyrics: '',
      isPublic: true,
      matching: true,
      matchFound: true,
      status: 'ready', // ready | uploading | done | error
      errorMessage: '',
    }));

    setItems((prev) => [...prev, ...newItems]);
    newItems.forEach((it) => matchSingleFile(it.id, it.audioFile));
  };

  const handleUploadAll = async () => {
    const pending = items.filter((it) => it.status !== 'done');
    if (pending.length === 0) return;

    const invalid = pending.find((it) => !it.title.trim() || it.artists.length === 0);
    if (invalid) {
      showToast({
        severity: 'warning',
        title: 'Thiếu thông tin',
        message: `Bài "${invalid.title || invalid.audioFile.name}" cần có Tên bài hát và ít nhất 1 Nghệ sĩ.`,
      });
      return;
    }

    setUploading(true);
    let successCount = 0;

    for (const item of pending) {
      updateItem(item.id, { status: 'uploading', errorMessage: '' });
      try {
        const payload = new FormData();
        payload.append('title', item.title.trim());
        payload.append('artist', item.artists.join(', '));
        payload.append('lyrics', item.lyrics || '');
        payload.append('isPublic', String(item.isPublic));
        payload.append('isPremium', 'false');
        payload.append('autoCreateArtists', String(autoCreateArtists));
        payload.append('allowDuplicate', String(Boolean(item.allowDuplicate)));
        if (item.topicName?.trim()) {
          payload.append('topicName', item.topicName.trim());
          payload.append('autoCreateTopic', 'true');
        }
        if (item.album?.title?.trim() && item.album?.slug?.trim()) {
          payload.append('albumTitle', item.album.title.trim());
          payload.append('albumSlug', item.album.slug.trim());
          if (item.album.coverImage) payload.append('albumCover', item.album.coverImage);
          if (item.album.sourceUrl) payload.append('albumSourceUrl', item.album.sourceUrl);
        }
        payload.append('audio', item.audioFile);
        if (item.imageFile) {
          payload.append('image', item.imageFile);
        } else if (item.imageUrl?.trim()) {
          payload.append('imageUrl', item.imageUrl.trim());
        }

        await songsApi.create(payload);
        updateItem(item.id, { status: 'done' });
        successCount += 1;
      } catch (err) {
        const dup = err.response?.status === 409 ? err.response?.data?.duplicate : null;
        updateItem(item.id, {
          status: 'error',
          duplicateWarning: dup || item.duplicateWarning,
          errorMessage: err.response?.data?.message || 'Upload thất bại',
        });
      }
    }

    setUploading(false);
    if (successCount > 0) {
      onSuccess?.();
      showToast({
        severity: successCount === pending.length ? 'success' : 'info',
        title: 'Hoàn tất batch upload',
        message: `Đã tải lên thành công ${successCount}/${pending.length} bài.`,
      });
    }
  };

  const handleClose = () => {
    if (uploading) return;
    matchControllersRef.current.forEach((ctrl) => ctrl.abort());
    matchControllersRef.current.clear();
    setItems([]);
    onClose?.();
  };

  const pendingCount = items.filter((it) => it.status !== 'done').length;
  const isMatchingAny = items.some((it) => it.matching);

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800 }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <AutoIcon sx={{ color: '#00bcd4' }} />
          <span>Upload nhanh (Tối đa 3 bài · Tự match Artist, Tên, Ảnh)</span>
        </Stack>
        <IconButton onClick={handleClose} disabled={uploading} size="small">
          <CloseIcon />
        </IconButton>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap' }}>
            <Button
              variant="outlined"
              component="label"
              startIcon={<UploadIcon />}
              disabled={uploading || items.length >= MAX_BATCH_FILES}
              sx={{ borderRadius: 2, fontWeight: 700, textTransform: 'none' }}
            >
              Chọn file Audio ({items.length}/{MAX_BATCH_FILES})
              <input type="file" hidden multiple accept="audio/*" onChange={handleSelectFiles} />
            </Button>
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={autoCreateArtists}
                  disabled={uploading}
                  onChange={(e) => setAutoCreateArtists(e.target.checked)}
                />
              }
              label={
                <Typography variant="caption" fontWeight={600}>
                  Tự tạo tài khoản nghệ sĩ (@artist.com / 123456) nếu chưa có
                </Typography>
              }
            />
          </Box>

          {items.length === 0 && (
            <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderStyle: 'dashed', borderRadius: 2 }}>
              <MusicNoteIcon sx={{ fontSize: 40, color: 'text.disabled', mb: 1 }} />
              <Typography variant="body2" color="text.secondary">
                Chọn tối đa 3 file nhạc (MP3, WAV, FLAC, M4A) để tự động nhận diện nghệ sĩ, tên bài và ảnh bìa.
              </Typography>
            </Paper>
          )}

          {items.map((item, idx) => (
            <Paper key={item.id} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack spacing={1.5}>
                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip size="small" label={`#${idx + 1}`} sx={{ fontWeight: 800 }} />
                    <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 320 }}>
                      {item.audioFile.name} ({(item.audioFile.size / (1024 * 1024)).toFixed(1)} MB)
                    </Typography>
                  </Stack>

                  <Stack direction="row" spacing={1} alignItems="center">
                    {item.matching && <Chip size="small" icon={<CircularProgress size={12} />} label="Đang match..." />}
                    {item.status === 'uploading' && <Chip size="small" color="info" icon={<CircularProgress size={12} />} label="Đang tải lên..." />}
                    {item.status === 'done' && <Chip size="small" color="success" icon={<CheckCircleIcon />} label="Đã xong" />}
                    {item.status === 'error' && <Chip size="small" color="error" icon={<ErrorIcon />} label="Lỗi" />}
                    <IconButton
                      size="small"
                      disabled={uploading}
                      onClick={() => {
                        matchControllersRef.current.get(item.id)?.abort();
                        matchControllersRef.current.delete(item.id);
                        setItems((prev) => prev.filter((x) => x.id !== item.id));
                      }}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Stack>
                </Box>

                {item.errorMessage && <Alert severity="error">{item.errorMessage}</Alert>}
                {!item.matching && item.matchFound === false && (
                  <Alert severity="info" sx={{ py: 0.25 }}>
                    Không tìm thấy thông tin khớp trên loiviet.com / iTunes — đang giữ thông tin gốc từ file, bạn kiểm tra lại trước khi Upload.
                  </Alert>
                )}
                {item.duplicateWarning?.existingSong && (
                  <Alert
                    severity="warning"
                    sx={{ py: 0.5 }}
                    action={
                      <FormControlLabel
                        sx={{ mr: 0 }}
                        control={
                          <Switch
                            size="small"
                            checked={Boolean(item.allowDuplicate)}
                            disabled={uploading || item.status === 'done'}
                            onChange={(e) => updateItem(item.id, { allowDuplicate: e.target.checked })}
                          />
                        }
                        label={<Typography variant="caption" fontWeight={700}>Vẫn up</Typography>}
                      />
                    }
                  >
                    {item.duplicateWarning.message} — Bài cũ:{' '}
                    <b>{item.duplicateWarning.existingSong.title}</b> (
                    {item.duplicateWarning.existingSong.audioMetadata?.hasHighQualitySource ? 'HQ 320kbps' : 'Standard 128kbps'})
                  </Alert>
                )}
                {item.unmatchedArtistNames.length > 0 && (
                  <Alert severity={autoCreateArtists ? 'info' : 'warning'} sx={{ py: 0.25 }}>
                    {autoCreateArtists
                      ? `Nghệ sĩ "${item.unmatchedArtistNames.join(', ')}" chưa có trong DB — sẽ tự tạo tài khoản (@artist.com / 123456) khi upload.`
                      : `Nghệ sĩ "${item.unmatchedArtistNames.join(', ')}" chưa có trong DB — hãy chọn nghệ sĩ có sẵn hoặc bật tự tạo.`}
                  </Alert>
                )}

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="flex-start">
                  <Avatar
                    variant="rounded"
                    src={item.imagePreview || item.imageUrl || undefined}
                    sx={{ width: 84, height: 84, bgcolor: 'action.hover', flexShrink: 0 }}
                  >
                    <MusicNoteIcon />
                  </Avatar>

                  <Stack spacing={1.5} sx={{ flex: 1, width: '100%' }}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                      <TextField
                        label="Tên bài hát"
                        size="small"
                        fullWidth
                        disabled={uploading || item.status === 'done'}
                        value={item.title}
                        onChange={(e) => updateItem(item.id, { title: e.target.value })}
                      />
                      <Autocomplete
                        multiple
                        freeSolo
                        size="small"
                        fullWidth
                        options={artistNames}
                        disabled={uploading || item.status === 'done'}
                        value={item.artists}
                        onChange={(_, val) =>
                          updateItem(item.id, {
                            artists: val.map((v) => String(v || '').trim()).filter(Boolean),
                          })
                        }
                        renderInput={(params) => (
                          <TextField {...params} label="Nghệ sĩ (chọn hoặc nhập mới)" placeholder="Chọn hoặc gõ tên..." />
                        )}
                      />
                    </Stack>

                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
                      <Autocomplete
                        freeSolo
                        size="small"
                        sx={{ minWidth: 180 }}
                        options={topicNames}
                        disabled={uploading || item.status === 'done'}
                        value={item.topicName || ''}
                        onChange={(_, val) => updateItem(item.id, { topicName: val || '' })}
                        onInputChange={(_, val) => updateItem(item.id, { topicName: val })}
                        renderInput={(params) => (
                          <TextField {...params} label="Thể loại / Topic" placeholder="Tự match hoặc tạo mới..." />
                        )}
                      />
                      <TextField
                        label="Album (tự match)"
                        size="small"
                        sx={{ minWidth: 190 }}
                        disabled={uploading || item.status === 'done'}
                        value={item.album?.title || ''}
                        placeholder="Single / Không có"
                        onChange={(e) => {
                          const val = e.target.value;
                          updateItem(
                            item.id,
                            val.trim()
                              ? {
                                  album: {
                                    ...(item.album || {}),
                                    title: val,
                                    slug:
                                      item.album?.slug ||
                                      val
                                        .toLowerCase()
                                        .normalize('NFD')
                                        .replace(/[\u0300-\u036f]/g, '')
                                        .replace(/[đĐ]/g, 'd')
                                        .replace(/[^a-z0-9]+/g, '-')
                                        .replace(/^-|-$/g, ''),
                                  },
                                }
                              : { album: null }
                          );
                        }}
                      />
                      <TextField
                        label="Link ảnh bìa (tự match hoặc dán URL)"
                        size="small"
                        fullWidth
                        disabled={uploading || item.status === 'done'}
                        value={item.imageUrl}
                        onChange={(e) =>
                          updateItem(item.id, {
                            imageUrl: e.target.value,
                            imageFile: null,
                            imagePreview: e.target.value,
                          })
                        }
                      />
                      <FormControlLabel
                        sx={{ flexShrink: 0 }}
                        control={
                          <Switch
                            size="small"
                            checked={item.isPublic}
                            disabled={uploading || item.status === 'done'}
                            onChange={(e) => updateItem(item.id, { isPublic: e.target.checked })}
                          />
                        }
                        label="Public"
                      />
                    </Stack>

                    <TextField
                      label="Lyrics (tuỳ chọn - có thể bổ sung sau)"
                      size="small"
                      fullWidth
                      multiline
                      minRows={1}
                      maxRows={3}
                      disabled={uploading || item.status === 'done'}
                      value={item.lyrics}
                      onChange={(e) => updateItem(item.id, { lyrics: e.target.value })}
                    />
                  </Stack>
                </Stack>
              </Stack>
            </Paper>
          ))}
        </Stack>
      </DialogContent>

      <Divider />
      <DialogActions sx={{ p: 2.5 }}>
        <Button onClick={handleClose} disabled={uploading} sx={{ fontWeight: 700, textTransform: 'none' }}>
          Đóng
        </Button>
        <Button
          variant="contained"
          onClick={handleUploadAll}
          disabled={uploading || isMatchingAny || pendingCount === 0}
          startIcon={uploading ? <CircularProgress size={18} color="inherit" /> : <UploadIcon />}
          sx={{ bgcolor: '#00bcd4', fontWeight: 800, textTransform: 'none', borderRadius: 2, '&:hover': { bgcolor: '#0097a7' } }}
        >
          {uploading ? 'Đang tải tuần tự...' : `Upload (${pendingCount} bài)`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default BatchSongUploadDialog;
