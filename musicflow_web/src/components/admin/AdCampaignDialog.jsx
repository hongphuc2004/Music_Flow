import {
  alpha,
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
  Grid,
  IconButton,
  Paper,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import {
  Close as CloseIcon,
  CloudUploadRounded as UploadIcon,
  GraphicEqRounded as AudioIcon,
  OpenInNewRounded as OpenInNewIcon,
  PlayArrowRounded as PlayIcon,
  SkipNextRounded as SkipIcon,
  ViewCarouselRounded as BannerIcon,
} from '@mui/icons-material';

const QUICK_TARGETS = [
  { label: 'Gói Premium', value: '/client/premium' },
  { label: 'AI DJ Mood', value: '/client/ai-dj' },
  { label: 'Khám phá', value: '/client/discover' },
];

const PRIORITY_PRESETS = [1, 3, 5, 8, 10];

function AdCampaignDialog({
  open,
  isEdit,
  formData,
  setFormData,
  formLoading,
  uploadingImage,
  uploadingAudio,
  imageInputRef,
  audioInputRef,
  tiersConfig,
  onImageFileChange,
  onAudioFileChange,
  onTierToggle,
  onClose,
  onSubmit,
}) {
  const isAudio = formData.type === 'audio';
  const accentColor = isAudio ? '#6c63ff' : '#00bcd4';

  return (
    <Dialog
      open={open}
      onClose={() => !formLoading && onClose()}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: {
          borderRadius: 3,
          backgroundImage: 'none',
          border: '1px solid',
          borderColor: 'divider',
        },
      }}
    >
      <form onSubmit={onSubmit}>
        <DialogTitle
          sx={{
            px: 3,
            py: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                bgcolor: alpha(accentColor, 0.14),
                color: accentColor,
              }}
            >
              {isAudio ? <AudioIcon /> : <BannerIcon />}
            </Box>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>
                {isEdit ? 'Chỉnh sửa chiến dịch quảng cáo' : 'Tạo chiến dịch quảng cáo mới'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Cấu hình nội dung, đối tượng gói cước và xem trước trực tiếp
              </Typography>
            </Box>
          </Stack>
          <IconButton size="small" onClick={() => !formLoading && onClose()}>
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>

        <Divider />

        <DialogContent sx={{ p: 3 }}>
          <Grid container spacing={3}>
            {/* LEFT: FORM CONTROLS (7 cols) */}
            <Grid size={{ xs: 12, lg: 7 }}>
              <Stack spacing={2.5}>
                {/* 1. Loại chiến dịch (Visual Selector) */}
                <Box>
                  <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mb: 1, display: 'block', textTransform: 'uppercase' }}>
                    Định dạng quảng cáo
                  </Typography>
                  <Grid container spacing={1.5}>
                    {[
                      {
                        value: 'banner',
                        title: 'Banner Ad',
                        desc: 'Thẻ quảng cáo hiển thị trong feed / trang chủ',
                        icon: <BannerIcon />,
                        color: '#00bcd4',
                      },
                      {
                        value: 'audio',
                        title: 'Audio Ad',
                        desc: 'Âm thanh xen kẽ giữa các bài hát',
                        icon: <AudioIcon />,
                        color: '#6c63ff',
                      },
                    ].map((opt) => {
                      const selected = formData.type === opt.value;
                      return (
                        <Grid size={{ xs: 12, sm: 6 }} key={opt.value}>
                          <Paper
                            elevation={0}
                            onClick={() => setFormData({ ...formData, type: opt.value })}
                            sx={{
                              p: 1.75,
                              borderRadius: 2,
                              cursor: 'pointer',
                              border: '1.5px solid',
                              borderColor: selected ? opt.color : 'divider',
                              bgcolor: selected ? alpha(opt.color, 0.08) : 'transparent',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            <Stack direction="row" spacing={1.5} alignItems="center">
                              <Box sx={{ color: selected ? opt.color : 'text.secondary', display: 'flex' }}>
                                {opt.icon}
                              </Box>
                              <Box>
                                <Typography variant="body2" fontWeight={800}>
                                  {opt.title}
                                </Typography>
                                <Typography variant="caption" color="text.secondary">
                                  {opt.desc}
                                </Typography>
                              </Box>
                            </Stack>
                          </Paper>
                        </Grid>
                      );
                    })}
                  </Grid>
                </Box>

                {/* 2. Thông tin nội dung */}
                <Stack spacing={2}>
                  <TextField
                    fullWidth
                    required
                    size="small"
                    label="Tiêu đề chiến dịch"
                    placeholder="VD: Nâng cấp Gói PLUS nghe nhạc không gián đoạn"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                  <TextField
                    fullWidth
                    multiline
                    rows={2}
                    size="small"
                    label="Mô tả / Thông điệp hiển thị"
                    placeholder="VD: Chỉ 19.000đ/tháng mở khóa chuyển bài không giới hạn..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  />
                </Stack>

                {/* 3. Target URL + Quick Pick + Priority */}
                <Grid container spacing={2} alignItems="flex-start">
                  <Grid size={{ xs: 12, sm: 8 }}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Target URL (Đích đến khi click)"
                      placeholder="/client/premium hoặc https://..."
                      value={formData.targetUrl}
                      onChange={(e) => setFormData({ ...formData, targetUrl: e.target.value })}
                    />
                    <Stack direction="row" spacing={0.75} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap>
                      {QUICK_TARGETS.map((qt) => (
                        <Chip
                          key={qt.value}
                          size="small"
                          label={qt.label}
                          variant={formData.targetUrl === qt.value ? 'filled' : 'outlined'}
                          color={formData.targetUrl === qt.value ? 'primary' : 'default'}
                          onClick={() => setFormData({ ...formData, targetUrl: qt.value })}
                          sx={{ height: 22, fontSize: 11, fontWeight: 700 }}
                        />
                      ))}
                    </Stack>
                  </Grid>

                  <Grid size={{ xs: 12, sm: 4 }}>
                    <TextField
                      fullWidth
                      size="small"
                      type="number"
                      label="Độ ưu tiên"
                      value={formData.priority}
                      onChange={(e) =>
                        setFormData({ ...formData, priority: Math.max(1, parseInt(e.target.value, 10) || 1) })
                      }
                    />
                    <Stack direction="row" spacing={0.5} sx={{ mt: 1 }}>
                      {PRIORITY_PRESETS.map((p) => (
                        <Chip
                          key={p}
                          size="small"
                          label={p}
                          onClick={() => setFormData({ ...formData, priority: p })}
                          color={Number(formData.priority) === p ? 'primary' : 'default'}
                          variant={Number(formData.priority) === p ? 'filled' : 'outlined'}
                          sx={{ height: 22, fontSize: 11, fontWeight: 700, minWidth: 28 }}
                        />
                      ))}
                    </Stack>
                  </Grid>
                </Grid>

                {/* 4. Media Uploaders */}
                <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                  <Stack spacing={2}>
                    <Box>
                      <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mb: 1, display: 'block' }}>
                        ẢNH BANNER / THUMBNAIL
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                        <TextField
                          fullWidth
                          size="small"
                          placeholder="https://res.cloudinary.com/..."
                          value={formData.imageUrl}
                          onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                        />
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={onImageFileChange}
                        />
                        <Button
                          variant="outlined"
                          size="small"
                          startIcon={uploadingImage ? <CircularProgress size={16} /> : <UploadIcon />}
                          onClick={() => imageInputRef.current?.click()}
                          disabled={uploadingImage}
                          sx={{ minWidth: 135, textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
                        >
                          {uploadingImage ? 'Đang tải...' : 'Tải ảnh lên'}
                        </Button>
                      </Stack>
                    </Box>

                    {isAudio && (
                      <>
                        <Divider />
                        <Box>
                          <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mb: 1, display: 'block' }}>
                            FILE ÂM THANH QUẢNG CÁO (AUDIO AD)
                          </Typography>
                          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                            <TextField
                              fullWidth
                              required
                              size="small"
                              placeholder="https://res.cloudinary.com/.../ad.mp3"
                              value={formData.audioUrl}
                              onChange={(e) => setFormData({ ...formData, audioUrl: e.target.value })}
                            />
                            <input
                              ref={audioInputRef}
                              type="file"
                              accept="audio/*"
                              style={{ display: 'none' }}
                              onChange={onAudioFileChange}
                            />
                            <Button
                              variant="outlined"
                              size="small"
                              startIcon={uploadingAudio ? <CircularProgress size={16} /> : <UploadIcon />}
                              onClick={() => audioInputRef.current?.click()}
                              disabled={uploadingAudio}
                              sx={{ minWidth: 135, textTransform: 'none', fontWeight: 700, borderRadius: 1.5 }}
                            >
                              {uploadingAudio ? 'Đang tải...' : 'Tải audio lên'}
                            </Button>
                          </Stack>
                        </Box>

                        <Grid container spacing={2} alignItems="center">
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="Thời lượng (giây)"
                              value={formData.duration}
                              onChange={(e) =>
                                setFormData({ ...formData, duration: Math.max(1, parseInt(e.target.value, 10) || 15) })
                              }
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <FormControlLabel
                              control={
                                <Switch
                                  size="small"
                                  checked={formData.canSkip}
                                  onChange={(e) => setFormData({ ...formData, canSkip: e.target.checked })}
                                />
                              }
                              label={<Typography variant="body2" fontWeight={600}>Cho phép Skip</Typography>}
                            />
                          </Grid>
                          <Grid size={{ xs: 12, sm: 4 }}>
                            <TextField
                              fullWidth
                              size="small"
                              type="number"
                              label="Skip sau (giây)"
                              disabled={!formData.canSkip}
                              value={formData.skipAfterSeconds}
                              onChange={(e) =>
                                setFormData({ ...formData, skipAfterSeconds: Math.max(0, parseInt(e.target.value, 10) || 5) })
                              }
                            />
                          </Grid>
                        </Grid>
                      </>
                    )}
                  </Stack>
                </Paper>

                {/* 5. Đối tượng gói áp dụng + Kích hoạt */}
                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', sm: 'center' }} spacing={2}>
                  <Box>
                    <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ mb: 0.75, display: 'block' }}>
                      ÁP DỤNG CHO GÓI TÀI KHOẢN
                    </Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      {tiersConfig.map((tier) => {
                        const checked = formData.applicableTiers.includes(tier.value);
                        return (
                          <Chip
                            key={tier.value}
                            label={tier.label}
                            onClick={() => onTierToggle(tier.value)}
                            sx={{
                              fontWeight: 700,
                              border: '1px solid',
                              borderColor: checked ? tier.color : 'divider',
                              bgcolor: checked ? alpha(tier.color, 0.16) : 'transparent',
                              color: checked ? tier.color : 'text.secondary',
                            }}
                          />
                        );
                      })}
                    </Stack>
                  </Box>

                  <FormControlLabel
                    control={
                      <Switch
                        checked={formData.isActive}
                        onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                        color="success"
                      />
                    }
                    label={<Typography variant="body2" fontWeight={700}>Kích hoạt ngay</Typography>}
                  />
                </Stack>
              </Stack>
            </Grid>

            {/* RIGHT: LIVE PREVIEW (5 cols) */}
            <Grid size={{ xs: 12, lg: 5 }}>
              <Paper
                variant="outlined"
                sx={{
                  p: 2.5,
                  borderRadius: 2.5,
                  height: '100%',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)',
                }}
              >
                <Stack spacing={2}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ letterSpacing: 0.8 }}>
                      XEM TRƯỚC HIỂN THỊ (LIVE PREVIEW)
                    </Typography>
                    <Chip
                      size="small"
                      label={formData.isActive ? 'Đang chạy' : 'Tạm dừng'}
                      color={formData.isActive ? 'success' : 'default'}
                      sx={{ height: 22, fontSize: 11, fontWeight: 700 }}
                    />
                  </Stack>

                  {isAudio ? (
                    <Paper
                      elevation={0}
                      sx={{
                        p: 2,
                        borderRadius: 2.5,
                        border: '1px solid',
                        borderColor: alpha('#6c63ff', 0.35),
                        background: 'linear-gradient(135deg, rgba(108,99,255,0.14) 0%, rgba(0,188,212,0.08) 100%)',
                      }}
                    >
                      <Stack spacing={1.5}>
                        <Stack direction="row" spacing={1.5} alignItems="center">
                          <Avatar
                            variant="rounded"
                            src={formData.imageUrl || undefined}
                            sx={{ width: 56, height: 56, bgcolor: alpha('#6c63ff', 0.25) }}
                          >
                            <AudioIcon />
                          </Avatar>
                          <Box sx={{ minWidth: 0, flex: 1 }}>
                            <Chip
                              size="small"
                              label="QUẢNG CÁO ÂM THANH"
                              sx={{ height: 18, fontSize: 10, fontWeight: 800, mb: 0.5, bgcolor: alpha('#6c63ff', 0.2), color: '#a78bfa' }}
                            />
                            <Typography variant="body2" fontWeight={800} noWrap>
                              {formData.title || 'Tiêu đề Audio Ad'}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" noWrap display="block">
                              {formData.description || 'Thông điệp quảng cáo xen kẽ'}
                            </Typography>
                          </Box>
                        </Stack>

                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography variant="caption" color="text.secondary">
                            Thời lượng: <b>{formData.duration || 15}s</b>
                          </Typography>
                          <Chip
                            size="small"
                            icon={<SkipIcon sx={{ fontSize: '14px !important' }} />}
                            label={formData.canSkip ? `Skip sau ${formData.skipAfterSeconds}s` : 'Không thể bỏ qua'}
                            variant="outlined"
                            sx={{ height: 22, fontSize: 11 }}
                          />
                        </Stack>

                        {formData.audioUrl ? (
                          <Box component="audio" controls src={formData.audioUrl} sx={{ width: '100%', height: 36 }} />
                        ) : (
                          <Box sx={{ py: 1.5, textAlign: 'center', border: '1px dashed', borderColor: 'divider', borderRadius: 1.5 }}>
                            <Typography variant="caption" color="text.secondary">
                              Chưa có Audio URL để phát thử
                            </Typography>
                          </Box>
                        )}
                      </Stack>
                    </Paper>
                  ) : (
                    <Paper
                      elevation={0}
                      sx={{
                        borderRadius: 2.5,
                        overflow: 'hidden',
                        border: '1px solid',
                        borderColor: alpha('#00bcd4', 0.35),
                      }}
                    >
                      <Box
                        sx={{
                          height: 150,
                          bgcolor: alpha('#00bcd4', 0.1),
                          backgroundImage: formData.imageUrl ? `url(${formData.imageUrl})` : 'none',
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {!formData.imageUrl && (
                          <Stack alignItems="center" spacing={0.5} sx={{ color: 'text.secondary' }}>
                            <BannerIcon />
                            <Typography variant="caption">Chưa có ảnh Banner</Typography>
                          </Stack>
                        )}
                        <Chip
                          size="small"
                          label="SPONSORED"
                          sx={{
                            position: 'absolute',
                            top: 10,
                            left: 10,
                            height: 20,
                            fontSize: 10,
                            fontWeight: 800,
                            bgcolor: 'rgba(0,0,0,0.65)',
                            color: '#fff',
                          }}
                        />
                      </Box>

                      <Box sx={{ p: 2 }}>
                        <Typography variant="subtitle2" fontWeight={800} gutterBottom>
                          {formData.title || 'Tiêu đề chiến dịch Banner'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1.5 }}>
                          {formData.description || 'Mô tả ngắn hiển thị dưới tiêu đề banner quảng cáo.'}
                        </Typography>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Typography variant="caption" sx={{ color: '#00bcd4', fontWeight: 700 }} noWrap>
                            {formData.targetUrl || '/client/premium'}
                          </Typography>
                          <Button
                            size="small"
                            variant="contained"
                            endIcon={<OpenInNewIcon sx={{ fontSize: 13 }} />}
                            sx={{
                              textTransform: 'none',
                              fontWeight: 800,
                              fontSize: 11,
                              borderRadius: 1.5,
                              bgcolor: '#00bcd4',
                              pointerEvents: 'none',
                            }}
                          >
                            Khám phá ngay
                          </Button>
                        </Stack>
                      </Box>
                    </Paper>
                  )}

                  <Divider />

                  <Stack spacing={1}>
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" color="text.secondary">Độ ưu tiên hiển thị</Typography>
                      <Typography variant="caption" fontWeight={800}>Level {formData.priority || 1}</Typography>
                    </Stack>
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="caption" color="text.secondary">Nhóm người dùng thấy</Typography>
                      <Typography variant="caption" fontWeight={800}>
                        {formData.applicableTiers.length > 0
                          ? formData.applicableTiers.map((v) => v.toUpperCase()).join(', ')
                          : 'Chưa chọn gói'}
                      </Typography>
                    </Stack>
                  </Stack>
                </Stack>
              </Paper>
            </Grid>
          </Grid>
        </DialogContent>

        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button
            onClick={() => onClose()}
            disabled={formLoading}
            sx={{ textTransform: 'none', color: 'text.secondary', fontWeight: 700 }}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={formLoading || uploadingImage || uploadingAudio}
            startIcon={formLoading ? <CircularProgress size={16} color="inherit" /> : <PlayIcon />}
            sx={{
              textTransform: 'none',
              fontWeight: 800,
              borderRadius: 2,
              px: 3,
              bgcolor: accentColor,
              '&:hover': { bgcolor: isAudio ? '#5a52d5' : '#0097a7' },
            }}
          >
            {formLoading ? 'Đang lưu...' : isEdit ? 'Lưu thay đổi' : 'Tạo chiến dịch'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

export default AdCampaignDialog;
