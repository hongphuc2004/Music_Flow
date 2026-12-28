import { useEffect, useState } from 'react';
import { Avatar, Box, IconButton, Slider, Stack, Typography, Menu, MenuItem, ListItemText, Dialog, DialogTitle, DialogContent, DialogActions, Button, CircularProgress, Tooltip, Badge } from '@mui/material';

import PlayerMenuItem from './PlayerMenuItem';
import RepeatIcon from '@mui/icons-material/RepeatRounded';
import RepeatOneIcon from '@mui/icons-material/RepeatOneRounded';
import PrevIcon from '@mui/icons-material/SkipPreviousRounded';
import NextIcon from '@mui/icons-material/SkipNextRounded';
import ShuffleIcon from '@mui/icons-material/ShuffleRounded';
import MusicIcon from '@mui/icons-material/MusicNoteRounded';
import AutoplayIcon from '@mui/icons-material/AllInclusiveRounded';
import PremiumIcon from '@mui/icons-material/WorkspacePremiumRounded';
import QueueIcon from '@mui/icons-material/QueueMusicRounded';
import MoreHorizRounded from '@mui/icons-material/MoreHorizRounded';
import LyricsRounded from '@mui/icons-material/LyricsRounded';
import LyricsPlayer from './lyrics/LyricsPlayer';
import { useClientPlayer } from './ClientPlayerProvider';
import { clientFavoritesApi, clientSongsApi, clientCommentsApi } from '../../services/client.service';
import useAppToast from '../../components/common/js/useAppToast';
import { useNavigate } from 'react-router-dom';
import ShareSongModal from '../../components/common/ui/client/ShareSongModal';
import HeartFavoriteButton from '../../components/common/ui/client/HeartFavoriteButton';
import { getOptimizedImageUrl } from '../../utils/imageUtil';
import PremiumBadge from '../../components/common/ui/PremiumBadge';
import PremiumRequiredDialog from '../../components/Layout/client/PremiumRequiredDialog';
import PreviewDurationMarker from '../../components/common/ui/client/PreviewDurationMarker';
import MorphingPlayButton from '../../components/common/ui/client/MorphingPlayButton';
import { useLanguage } from '../../context/LanguageContext';


function formatDuration(seconds) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function ClientNowPlayingBar({
  desktopSidebarOpen = true,
  commentsOpen,
  onToggleComments,
  queueOpen,
  onToggleQueue,
  commentCount,
  setCommentCount,
}) {
  const { showToast } = useAppToast();
  const { t } = useLanguage();
  const [favorite, setFavorite] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [scrubTime, setScrubTime] = useState(null);

  const {
    currentSong,
    queue,
    isPlaying,
    currentTime,
    duration,
    hasSong,
    shuffle,
    repeatMode,
    togglePlay,
    seekTo,
    playPrevious,
    playNext,
    toggleShuffle,
    cycleRepeatMode,
    autoplay,
    toggleAutoplay,
    audioQuality,
    actualAudioQuality,
    canPlayHQ,
    setAudioQuality,
    isQualityLoading,
    isPremiumPreview,
    openPremiumRequiredModal,
    setOpenPremiumRequiredModal,
    lyricsOpen, setLyricsOpen, isAdPlaying,
    isKaraokeMode,
    toggleKaraokeMode,
  } = useClientPlayer();
  const isLoggedIn = Boolean(localStorage.getItem('role'));
  const navigate = useNavigate();
  const [moreAnchor, setMoreAnchor] = useState(null);
  const [qualityAnchorEl, setQualityAnchorEl] = useState(null);
  const [premiumDialogOpen, setPremiumDialogOpen] = useState(false);

  const handleQualityMenuOpen = (event) => {
    setQualityAnchorEl(event.currentTarget);
  };

  const handleQualityMenuClose = () => {
    setQualityAnchorEl(null);
  };

  const handleSelectQuality = (quality) => {
    handleQualityMenuClose();
    if (quality === 'hq') {
      if (!canPlayHQ) {
        setPremiumDialogOpen(true);
        return;
      }
    }
    setAudioQuality(quality);
  };

  const isHQAvailable = currentSong?.audioMetadata?.hasHighQualitySource === true;
  const displayDuration = (Number.isFinite(duration) && duration > 0) ? duration : (currentSong?.duration || 0);

  useEffect(() => {
    let ignore = false;

    const checkFavorite = async () => {
      if (!currentSong?._id || !isLoggedIn) {
        setFavorite(false);
        return;
      }

      try {
        const response = await clientFavoritesApi.check(currentSong._id);
        if (!ignore) {
          setFavorite(Boolean(response.data?.isFavorite));
        }
      } catch {
        if (!ignore) {
          setFavorite(false);
        }
      }
    };

    checkFavorite();

    const handleFavEvent = (e) => {
      const { songId, isFavorite } = e.detail || {};
      if (currentSong?._id && songId === currentSong._id) {
        setFavorite(Boolean(isFavorite));
      }
    };

    window.addEventListener('musicflow-favorite-changed', handleFavEvent);

    return () => {
      ignore = true;
      window.removeEventListener('musicflow-favorite-changed', handleFavEvent);
    };
  }, [currentSong?._id, isLoggedIn]);

  useEffect(() => {
    if (!currentSong?._id) return;
    clientCommentsApi.getSongComments(currentSong._id, { limit: 1 })
      .then((res) => {
        if (res.data?.success && setCommentCount) {
          setCommentCount(res.data.totalComments || 0);
        }
      })
      .catch(() => {});
  }, [currentSong?._id, setCommentCount]);

  const requireLogin = () => {
    showToast({
      severity: 'info',
      title: 'Cần đăng nhập',
      message: 'Vui lòng đăng nhập để sử dụng chức năng này.',
    });
  };

  const handleToggleFavorite = async () => {
    if (!currentSong?._id) return;
    if (!isLoggedIn) {
      requireLogin();
      return;
    }

    try {
      const response = await clientFavoritesApi.toggle(currentSong._id);
      const next = typeof response.data?.isFavorite === 'boolean'
        ? response.data.isFavorite
        : !favorite;
      setFavorite(next);
      showToast({
        severity: 'success',
        title: 'Thành công!',
        message: next
          ? 'Đã thêm bài hát vào danh sách yêu thích.'
          : 'Đã bỏ bài hát khỏi danh sách yêu thích.',
      });

      window.dispatchEvent(
        new CustomEvent('musicflow-favorite-changed', {
          detail: { songId: currentSong._id, isFavorite: next, song: currentSong },
        })
      );
    } catch (error) {
      showToast({
        severity: 'error',
        title: 'Có lỗi xảy ra',
        message: error.response?.data?.message || 'Không thể cập nhật yêu thích.',
      });
    }
  };

  const handleDownload = async () => {
    if (!currentSong?._id) return;
    if (!isLoggedIn) {
      requireLogin();
      return;
    }

    try {
      await clientSongsApi.requestDownload(currentSong._id);
      showToast({
        severity: 'success',
        title: 'Đã tải xuống',
        message: 'Bài hát đã được thêm vào danh sách bài hát đã tải.',
      });
    } catch (error) {
      showToast({
        severity: 'error',
        title: 'Không thể tải bài hát',
        message: error.response?.data?.message || 'Vui lòng thử lại sau.',
      });
    }
  };

  const handlePrevious = async () => {
    const didPlay = await playPrevious();
    showToast({
      severity: didPlay ? 'success' : 'info',
      title: didPlay ? 'Đang chuyển bài' : 'Không có bài trước',
      message: didPlay
        ? 'Đã chuyển về bài trước trong danh sách phát.'
        : 'Hãy bật lặp toàn bộ hoặc phát từ một danh sách có nhiều bài.',
    });
  };

  const handleNext = async () => {
    const didPlay = await playNext();
    showToast({
      severity: didPlay ? 'success' : 'info',
      title: didPlay ? 'Đang chuyển bài' : 'Không có bài tiếp theo',
      message: didPlay
        ? 'Đã chuyển sang bài tiếp theo trong danh sách phát.'
        : 'Hãy bật lặp toàn bộ hoặc phát từ một danh sách có nhiều bài.',
    });
  };

  const handleToggleShuffle = () => {
    toggleShuffle();
    showToast({
      severity: 'info',
      title: !shuffle ? 'Đã bật phát ngẫu nhiên' : 'Đã tắt phát ngẫu nhiên',
      message: !shuffle
        ? 'Các bài tiếp theo sẽ được chọn ngẫu nhiên trong danh sách.'
        : 'Danh sách sẽ phát theo thứ tự.',
    });
  };

  const handleCycleRepeat = () => {
    const nextMode = cycleRepeatMode();
    const repeatCopy = {
      off: ['Đã tắt lặp', 'Danh sách sẽ dừng khi phát hết.'],
      all: ['Lặp toàn bộ danh sách', 'Khi hết danh sách, player sẽ quay lại bài đầu.'],
      one: ['Lặp một bài', 'Bài hiện tại sẽ được phát lại liên tục.'],
    };

    showToast({
      severity: 'info',
      title: repeatCopy[nextMode][0],
      message: repeatCopy[nextMode][1],
    });
  };

  const handleToggleAutoplay = () => {
    toggleAutoplay();
    showToast({
      severity: 'info',
      title: !autoplay ? 'Đã bật Tự động phát' : 'Đã tắt Tự động phát',
      message: !autoplay
        ? 'Hệ thống sẽ tự động tìm và phát các bài hát tương tự khi hết danh sách chờ.'
        : 'Trình phát sẽ dừng lại khi phát hết danh sách chờ.',
    });
  };

  if (!hasSong) return null;

  return (
    <Box
      sx={{
        position: 'fixed',
        left: { xs: 8, sm: 12, md: desktopSidebarOpen ? 276 : 92 },
        right: { xs: 8, sm: 12, md: 16 },
        bottom: { xs: 8, sm: 12 },
        zIndex: 1150,
        containerType: 'inline-size',
        overflow: 'visible',
        borderRadius: { xs: '20px', md: '26px' },
        border: '1px solid rgba(255,255,255,0.14)',
        background: 'linear-gradient(110deg, #211f36f7, #121727fa 60%, #101829fa)',
        backdropFilter: 'blur(40px) saturate(220%)',
        boxShadow: '0 10px 32px #05061b33',
        color: '#fff',
        p: { xs: 1, sm: 1.2, md: 1.4 },
        minHeight: { xs: 68, sm: 78, md: 84 },
        transition: (theme) => theme.transitions.create('left', {
          duration: theme.transitions.duration.shorter,
        }),
      }}
    >
      {lyricsOpen && !isAdPlaying && !openPremiumRequiredModal && <LyricsPlayer onClose={() => setLyricsOpen(false)} />}
      {/* Zing MP3 Style Gold Preview Banner */}
      {isPremiumPreview && (
        <Box
          onClick={() => navigate('/premium')}
          sx={{
            cursor: 'pointer',
            bgcolor: '#e5ac18',
            color: '#fff',
            py: 0.6,
            px: 2,
            borderRadius: '24px 24px 0 0',
            mx: { xs: -1.2, md: -1.4 },
            mt: { xs: -1.2, md: -1.4 },
            mb: 1.2,
            textAlign: 'center',
            fontSize: '12.5px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 0.6,
            boxShadow: '0 2px 10px rgba(229, 172, 24, 0.3)',
            transition: 'filter 0.2s ease',
            '&:hover': {
              filter: 'brightness(1.08)',
            },
          }}
        >
          <span>{t('player.upgradeToListenFull', 'Nâng cấp tài khoản Premium để nghe trọn bài hát.')}</span>
          <Typography
            component="span"
            sx={{
              fontSize: '12.5px',
              fontWeight: 700,
              textDecoration: 'underline',
              color: '#fff',
            }}
          >
            {t('header.learnMore', 'Tìm hiểu ngay')}
          </Typography>
        </Box>
      )}

      <Box sx={{
        display: 'grid', gridTemplateColumns: '1fr minmax(290px, min(40%, 540px)) 1fr', alignItems: 'center',
        gap: 'clamp(12px, 2cqi, 32px)', px: 1,
        '@container (max-width: 800px)': { gridTemplateColumns: 'minmax(0, 1fr) 268px auto', gap: 1, px: 0 },
        '@container (max-width: 570px)': { gridTemplateColumns: 'minmax(0, 1fr) auto auto', gap: 0.5, pb: 1.5 },
      }}>
        <Stack
          direction="row"
          spacing={1.5}
          alignItems="center"
          sx={{
            minWidth: 0,
            '@container (max-width: 400px)': { gap: 0.5, '& > :not(style)': { ml: 0 } },
            overflow: 'visible',
          }}
        >
          <Box sx={{ '@container (max-width: 335px)': { display: 'none' }, position: 'relative', width: { xs: 44, md: 54 }, height: { xs: 44, md: 54 }, flexShrink: 0 }}>
            {/* Vinyl Record 3D that slides out when playing */}
            <Box
              className={isPlaying ? 'animate-vinyl-spin' : 'animate-vinyl-spin-paused'}
              sx={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: { xs: 44, md: 54 },
                height: { xs: 44, md: 54 },
                borderRadius: '50%',
                background: 'radial-gradient(circle, #05070e 22%, #1a2035 23%, #0c101d 42%, #1e2640 43%, #070912 68%, #252e4d 69%, #05070e 100%)',
                border: '1px solid rgba(255,255,255,0.18)',
                boxShadow: isPlaying ? '0 0 16px rgba(108, 99, 255, 0.45)' : 'none',
                transform: isPlaying ? 'translateX(14px)' : 'translateX(0)',
                transition: 'transform 0.45s cubic-bezier(0.16, 1, 0.3, 1)',
                zIndex: 0,
                display: { xs: 'none', sm: 'block' },
              }}
            >
              {/* Vinyl center hole */}
              <Box
                sx={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  bgcolor: '#6c63ff',
                  border: '2px solid #05070e',
                }}
              />
            </Box>

            <Avatar
              src={getOptimizedImageUrl(currentSong?.imageUrl, 'now_playing')}
              variant="rounded"
              sx={{
                position: 'relative',
                zIndex: 1,
                width: '100%',
                height: '100%',
                borderRadius: 2.5,
                bgcolor: 'rgba(108, 99, 255, 0.18)',
                color: '#8c85ff',
                boxShadow: isPlaying ? '0 8px 24px rgba(0,0,0,0.5), 0 0 14px rgba(108, 99, 255, 0.4)' : '0 4px 12px rgba(0,0,0,0.3)',
                transition: 'all 0.3s ease',
              }}
            >
              <MusicIcon sx={{ fontSize: 26 }} />
            </Avatar>
          </Box>
          <Box sx={{ minWidth: 0, flexGrow: 1, width: '100%', overflow: 'hidden' }}>
            <Stack direction="row" alignItems="center" spacing={0.8} sx={{ minWidth: 0, width: '100%' }}>
              <Typography
                variant="body2"
                fontWeight={850}
                noWrap
                sx={{
                  fontSize: { xs: 13, md: 14 },
                  letterSpacing: '-0.01em',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {currentSong?.title}
              </Typography>
              {Boolean(currentSong?.isPremium) && <PremiumBadge />}
            </Stack>
            <Typography
              variant="caption"
              noWrap
              sx={{
                color: 'rgba(255,255,255,0.7)',
                display: 'block',
                mt: 0.1,
                width: '100%',
                fontWeight: 500,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {currentSong?.artistText || 'Unknown artist'}
            </Typography>
          </Box>
          <Box sx={{ display: 'flex', '@container (max-width: 700px)': { display: 'none' } }}>
            <Tooltip title={favorite ? t('player.removeFavorite', 'Bỏ yêu thích') : t('player.addFavorite', 'Thêm vào yêu thích')} arrow>
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center' }}>
                <HeartFavoriteButton
                  checked={favorite}
                  onChange={handleToggleFavorite}
                  size={34}
                  color="#ff4e7c"
                  outlineColor="rgba(255, 255, 255, 0.75)"
                />
              </Box>
            </Tooltip>
          </Box>
        </Stack>
        <Stack sx={{ flex: 1, minWidth: 0 }}>
          <Stack
            direction="row"
            justifyContent="center"
            alignItems="center"
            spacing={{ xs: 0.5, sm: 1, md: 1.2 }}
            sx={{ mb: 0.25, '@container (max-width: 570px)': {
              mb: 0, '& > :not(style)': { ml: 0 }, '& > button': { p: 0.4 },
              '& > button:first-of-type, & > button:nth-last-of-type(-n+2)': { display: 'none' },
            } }}
          >
            <Tooltip title={shuffle ? t('player.shuffleOn', 'Tắt phát ngẫu nhiên') : t('player.shuffleOff', 'Bật phát ngẫu nhiên')} arrow>
              <IconButton
                size="small"
                onClick={handleToggleShuffle}
                sx={{
                  color: shuffle ? '#00e5ff' : 'rgba(255,255,255,0.65)',
                  display: { xs: 'none', sm: 'inline-flex' },
                  transition: 'all 0.2s ease',
                  '&:hover': { color: '#00e5ff', transform: 'scale(1.1)' },
                }}
              >
                <ShuffleIcon sx={{ fontSize: 22 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title={t('player.previous', 'Bài trước')} arrow>
              <IconButton
                size="small"
                sx={{
                  color: 'rgba(255,255,255,0.85)',
                  transition: 'all 0.2s ease',
                  '&:hover': { color: '#fff', transform: 'scale(1.1)' },
                }}
                onClick={handlePrevious}
              >
                <PrevIcon sx={{ fontSize: 25 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title={isPlaying ? t('player.pause', 'Tạm dừng') : t('player.play', 'Phát nhạc')} arrow>
              <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                <MorphingPlayButton
                  isPlaying={isPlaying}
                  onClick={togglePlay}
                  progress={displayDuration > 0 ? (currentTime / displayDuration) : 0}
                  size={48}
                  buttonSize={40}
                  showProgressRing={true}
                />
              </Box>
            </Tooltip>

            <Tooltip title={t('player.next', 'Bài tiếp theo')} arrow>
              <IconButton
                size="small"
                sx={{
                  color: 'rgba(255,255,255,0.85)',
                  transition: 'all 0.2s ease',
                  '&:hover': { color: '#fff', transform: 'scale(1.1)' },
                }}
                onClick={handleNext}
              >
                <NextIcon sx={{ fontSize: 25 }} />
              </IconButton>
            </Tooltip>

            <Tooltip title={repeatMode === 'one' ? t('player.repeatOne', 'Lặp lại một bài') : repeatMode === 'all' ? t('player.repeatAll', 'Lặp lại toàn bộ') : t('player.repeatOff', 'Lặp lại: Tắt')} arrow>
              <IconButton
                size="small"
                onClick={handleCycleRepeat}
                sx={{
                  color: repeatMode !== 'off' ? '#00e5ff' : 'rgba(255,255,255,0.65)',
                  display: { xs: 'none', sm: 'inline-flex' },
                  transition: 'all 0.2s ease',
                  '&:hover': { color: '#00e5ff', transform: 'scale(1.1)' },
                }}
              >
                {repeatMode === 'one' ? <RepeatOneIcon sx={{ fontSize: 22 }} /> : <RepeatIcon sx={{ fontSize: 22 }} />}
              </IconButton>
            </Tooltip>

            <Tooltip title={autoplay ? t('player.disableAutoplay', 'Tắt tự động phát liên tục') : t('player.enableAutoplay', 'Bật tự động phát liên tục')} arrow>
              <IconButton
                size="small"
                onClick={handleToggleAutoplay}
                sx={{
                  color: autoplay ? '#00e5ff' : 'rgba(255,255,255,0.65)',
                  display: { xs: 'none', sm: 'inline-flex' },
                  transition: 'all 0.2s ease',
                  '&:hover': { color: '#00e5ff', transform: 'scale(1.1)' },
                }}
              >
                <AutoplayIcon sx={{ fontSize: 22 }} />
              </IconButton>
            </Tooltip>
          </Stack>

          <Stack direction="row" gap={1.5} alignItems="center" sx={{
            fontSize: 11, color: '#c7c9da', fontVariantNumeric: 'tabular-nums',
            '@container (max-width: 570px)': { position: 'absolute', bottom: 3, left: 14, right: 14, fontSize: 10 },
          }}>
            {formatDuration(scrubTime ?? currentTime)}
            <Box sx={{ position: 'relative', flex: 1, display: 'flex', alignItems: 'center' }}>
              <Slider aria-label={t('stage.seek')}
                size="small"
                min={0}
                max={displayDuration || 1}
                value={Math.min(scrubTime ?? currentTime, displayDuration || 1)}
                onChange={(_, value) => setScrubTime(Number(value))}
                onChangeCommitted={(_, value) => {
                  seekTo(value);
                  setScrubTime(null);
                }}
                sx={{
                  color: '#6c63ff',
                  py: 0.65,
                  height: 4,
                  '& .MuiSlider-thumb': {
                    width: 10,
                    height: 10,
                    transition: '0.2s ease',
                    zIndex: 2,
                    '&:before': { boxShadow: '0 2px 6px rgba(0,0,0,0.4)' },
                    '&:hover, &.Mui-focusVisible, &.Mui-active': {
                      boxShadow: '0 0 0 8px rgba(108, 99, 255, 0.2)',
                      width: 12,
                      height: 12,
                    },
                  },
                  '& .MuiSlider-rail': {
                    opacity: 0.2,
                    bgcolor: '#fff',
                  },
                  '& .MuiSlider-track': {
                    backgroundImage: 'linear-gradient(90deg, #6c63ff, #00bcd4)',
                    zIndex: 1,
                  },
                }}
              />

              {/* Vạch ngăn giới hạn nghe thử 45s (Zing MP3 style) */}
              <PreviewDurationMarker
                isPremiumPreview={isPremiumPreview}
                duration={displayDuration}
                cutoffSeconds={45}
                onOpenModal={() => setOpenPremiumRequiredModal?.(true)}
              />
            </Box>
            {formatDuration(displayDuration)}
          </Stack>
        </Stack>

        <Stack direction="row" alignItems="center" justifyContent="flex-end" gap={0.75}
          sx={{ '@container (max-width: 800px)': { gap: 0 } }}>
          <Box sx={{ '@container (max-width: 1100px)': { display: 'none' }, mr: 1 }}>
            <Tooltip title={t('player.soundQuality', 'Tùy chọn chất lượng âm thanh')} arrow>
              <Button
                size="small"
                onClick={handleQualityMenuOpen}
                disabled={isQualityLoading}
                sx={{
                  color: '#fff',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  bgcolor: 'rgba(255,255,255,0.06)',
                  borderRadius: '9999px',
                  px: 1.5,
                  py: 0.4,
                  textTransform: 'none',
                  letterSpacing: '0.4px',
                  border: '1px solid rgba(255,255,255,0.15)',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    bgcolor: 'rgba(255,255,255,0.12)',
                    borderColor: '#00e5ff',
                    boxShadow: '0 0 10px rgba(0, 229, 255, 0.3)',
                  },
                  display: 'flex', minWidth: 48,
                  alignItems: 'center',
                  gap: 0.5,
                  opacity: isQualityLoading ? 0.6 : 1,
                }}
              >
                {isQualityLoading ? (
                  <>
                    <CircularProgress size={12} sx={{ color: '#6c63ff' }} />
                    <span>Đang chuyển...</span>
                  </>
                ) : actualAudioQuality === 'hq' ? (
                  <>
                    <span style={{ color: '#ffd700' }}>HQ 320k</span>
                    <PremiumIcon sx={{ fontSize: 13, color: '#ffd700' }} />
                  </>
                ) : (
                  <>
                    <span style={{ color: '#00e5ff' }}>128k</span>
                  </>
                )}
              </Button>
            </Tooltip>
          </Box>
          <Tooltip title={t('stage.open')}>
            <Button disabled={isAdPlaying} aria-label={t('stage.open')} onClick={() => setLyricsOpen(true)}
              sx={{ minWidth: 36, gap: 1, height: 36, px: 1.5, color: '#cfc9ff', borderRadius: 3,
                bgcolor: '#a79aff20', fontSize: 13, whiteSpace: 'nowrap', '&:hover': { bgcolor: '#a79aff35' },
                '@container (max-width: 900px)': { px: 0, '& span.label': { display: 'none' } } }}>
              <LyricsRounded fontSize="small" /><span className="label">{t('stage.line')}</span>
            </Button>
          </Tooltip>
          <Tooltip title={t('player.queue')}>
            <IconButton onClick={onToggleQueue} aria-label={t('player.queue')} sx={{ color: queueOpen ? '#80ecff' : '#e2e3ef',
              '@container (max-width: 570px)': { display: 'none' } }}>
              <Badge badgeContent={queue?.length || 0} max={99} sx={{ '& .MuiBadge-badge': {
                bgcolor: '#afa4ff', color: '#161331', fontWeight: 700, minWidth: 16, height: 16, fontSize: 10, px: 0.5,
              } }}><QueueIcon /></Badge>
            </IconButton>
          </Tooltip>
          <IconButton aria-label={t('listener.more')} aria-haspopup="menu" aria-expanded={Boolean(moreAnchor)}
            onClick={event => setMoreAnchor(event.currentTarget)} sx={{ color: '#e2e3ef', p: 0.75 }}><MoreHorizRounded /></IconButton>
        </Stack>
      </Box>

      <Menu anchorEl={moreAnchor} open={Boolean(moreAnchor)} onClose={() => setMoreAnchor(null)}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: -1, borderRadius: '18px', width: 310, border: '1px solid', borderColor: 'divider' } },
          list: { sx: { p: 0.875 } } }}>
        {[
          ['favorite', handleToggleFavorite, favorite],
          ['queue', onToggleQueue, queueOpen],
          ['comments', onToggleComments, commentsOpen, commentCount],
          ['share', () => setShareOpen(true)],
          ['download', handleDownload],
          ['vocals', toggleKaraokeMode, isKaraokeMode],
          ['soundQuality', () => setQualityAnchorEl(moreAnchor), false, actualAudioQuality === 'hq' ? '320k' : '128k'],
        ].map(([key, action, selected, detail]) => (
          <PlayerMenuItem key={key} icon={key} selected={selected} detail={detail}
            disabled={key === 'soundQuality' && isQualityLoading}
            onClick={() => { setMoreAnchor(null); action(); }}>
            {t(key === 'favorite' ? (favorite ? 'player.removeFavorite' : 'player.addFavorite')
              : key === 'soundQuality' ? 'player.qualityLabel'
              : key === 'vocals' ? 'stage.vocals' : 'player.' + key)}
          </PlayerMenuItem>
        ))}
      </Menu>

      <Menu
        anchorEl={qualityAnchorEl}
        open={Boolean(qualityAnchorEl)}
        onClose={handleQualityMenuClose}
        PaperProps={{
          sx: {
            bgcolor: '#0f172a',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.5)',
            color: '#fff',
            borderRadius: 2,
            minWidth: 200,
            mt: -1,
          }
        }}
      >
        <MenuItem
          onClick={() => handleSelectQuality('std')}
          selected={audioQuality === 'std'}
          sx={{
            fontSize: '13px',
            py: 1,
            '&.Mui-selected': {
              bgcolor: 'rgba(108, 99, 255, 0.18)',
              color: '#8c85ff',
              '&:hover': {
                bgcolor: 'rgba(108, 99, 255, 0.28)',
              }
            },
            '&:hover': {
              bgcolor: 'rgba(255, 255, 255, 0.05)',
            }
          }}
        >
          <ListItemText 
            primary="Standard 128kbps" 
            primaryTypographyProps={{ fontSize: '13px', fontWeight: audioQuality === 'std' ? 700 : 500 }} 
          />
        </MenuItem>
        
        <Tooltip 
          title={!isHQAvailable ? t('player.stdOnlyTip', 'Bài hát này chỉ hỗ trợ chất lượng Standard.') : ""} 
          arrow 
          placement="left"
        >
          <span>
            <MenuItem
              onClick={() => handleSelectQuality('hq')}
              selected={audioQuality === 'hq'}
              disabled={!isHQAvailable}
              sx={{
                fontSize: '13px',
                py: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                '&.Mui-selected': {
                  bgcolor: 'rgba(108, 99, 255, 0.18)',
                  color: '#8c85ff',
                  '&:hover': {
                    bgcolor: 'rgba(108, 99, 255, 0.28)',
                  }
                },
                '&:hover': {
                  bgcolor: 'rgba(255, 255, 255, 0.05)',
                }
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1} sx={{ width: '100%' }}>
                <ListItemText 
                  primary="HQ 320kbps" 
                  secondary={!isHQAvailable ? t('player.stdOrigin', 'Nguồn gốc Standard') : null}
                  primaryTypographyProps={{ fontSize: '13px', fontWeight: audioQuality === 'hq' ? 700 : 500 }} 
                  secondaryTypographyProps={{ fontSize: '10px', color: 'rgba(255,255,255,0.45)' }}
                />
                {isHQAvailable && (
                  <PremiumIcon sx={{ fontSize: 16, color: '#ffd700', ml: 'auto' }} />
                )}
              </Stack>
            </MenuItem>
          </span>
        </Tooltip>
      </Menu>

      <Dialog
        open={premiumDialogOpen}
        onClose={() => setPremiumDialogOpen(false)}
        PaperProps={{
          sx: {
            bgcolor: '#0f172a',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            backgroundImage: 'linear-gradient(135deg, rgba(108, 99, 255, 0.15) 0%, rgba(15, 23, 42, 0.95) 100%)',
            boxShadow: '0 20px 45px rgba(0, 0, 0, 0.65)',
            color: '#fff',
            borderRadius: 3.5,
            maxWidth: 400,
            p: 1.5,
          }
        }}
      >
        <DialogTitle sx={{ textAlign: 'center', fontWeight: 800, fontSize: '20px', color: '#ffd700', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
          <PremiumIcon sx={{ fontSize: 45, color: '#ffd700' }} />
          {t('player.hqDialogTitle', 'Trải nghiệm Âm thanh HQ 320kbps')}
        </DialogTitle>
        <DialogContent sx={{ textAlign: 'center', py: 1 }}>
          <Typography variant="body2" sx={{ color: 'rgba(255, 255, 255, 0.85)', lineHeight: 1.6 }}>
            {t('player.hqDialogDesc', 'Chất lượng âm thanh trung thực cao HQ 320kbps chỉ dành riêng cho thành viên Gói PLUS và Gói PREMIUM. Hãy nâng cấp ngay để thưởng thức âm nhạc đỉnh cao!')}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ justifyContent: 'center', gap: 1.5, pb: 2, px: 2 }}>
          <Button 
            onClick={() => setPremiumDialogOpen(false)}
            sx={{ 
              color: 'rgba(255,255,255,0.7)', 
              textTransform: 'none',
              fontWeight: 600,
              fontSize: '13px'
            }}
          >
            {t('sidebarBanner.later', 'Để sau')}
          </Button>
          <Button
            variant="contained"
            onClick={() => {
              setPremiumDialogOpen(false);
              navigate('/premium');
            }}
            sx={{
              bgcolor: '#6c63ff',
              backgroundImage: 'linear-gradient(135deg, #8c85ff 0%, #6c63ff 100%)',
              color: '#fff',
              fontWeight: 700,
              fontSize: '13px',
              px: 3,
              borderRadius: '20px',
              textTransform: 'none',
              boxShadow: '0 4px 14px rgba(108, 99, 255, 0.4)',
              '&:hover': {
                bgcolor: '#5246e2',
                boxShadow: '0 6px 20px rgba(108, 99, 255, 0.6)',
              }
            }}
          >
            {t('player.upgradeNow', 'Nâng cấp gói ngay')}
          </Button>
        </DialogActions>
      </Dialog>

      <ShareSongModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        song={currentSong}
      />

      <PremiumRequiredDialog
        open={openPremiumRequiredModal}
        onClose={() => setOpenPremiumRequiredModal(false)}
      />
    </Box>

  );
}

export default ClientNowPlayingBar;
