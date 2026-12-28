import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  IconButton,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Stack,
  Typography,
  Avatar,
  Box,
  CircularProgress,
  TextField,
  Divider,
  Chip,
  Paper,
} from '@mui/material';
import {
  MoreHorizRounded as MoreIcon,
  PlayArrowRounded as PlayIcon,
  EditRounded as EditIcon,
  FavoriteBorderRounded as FavoriteBorderIcon,
  DownloadRounded as DownloadIcon,
  HeadphonesRounded as HeadphonesIcon,
  LinkRounded as LinkIcon,
  PersonRounded as ArtistIcon,
  PlaylistAddRounded as PlaylistAddIcon,
  DeleteOutlineRounded as DeleteIcon,
  AddRounded as AddIcon,
  CheckCircleRounded as CheckIcon,
  MusicNoteRounded as MusicIcon,
  ShareRounded as ShareIcon,
  SubtitlesRounded as LyricsIcon,
} from '@mui/icons-material';
import { clientFavoritesApi, clientPlaylistsApi, clientSongsApi } from '../../../services/client.service';
import { useClientPlayerActions } from '../../../features/player/ClientPlayerProvider';
import useAppToast from '../../../components/common/js/useAppToast';
import ShareSongModal from '../../common/ui/client/ShareSongModal';
import HeartFavoriteButton from '../../common/ui/client/HeartFavoriteButton';
import { getArtistPath } from '../../../utils/shareUtil';
import { useLanguage } from '../../../context/LanguageContext';

function formatCompact(num) {
  const n = Number(num) || 0;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString('vi-VN');
}

function formatDuration(secs) {
  if (isNaN(secs) || secs === undefined || secs === null) return '--:--';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function ClientSongMoreMenu({
  song,
  buttonSx,
  onEdit,
  onRemoveFromPlaylist,
  onFavoriteChange,
  showFavoriteButton = true,
  heartHoverOnly = false,
  showDurationOnRest = false,
}) {
  const navigate = useNavigate();
  const { playSong } = useClientPlayerActions();
  const { showToast } = useAppToast();
  const { t } = useLanguage();

  const [anchorEl, setAnchorEl] = useState(null);
  const [favorite, setFavorite] = useState(Boolean(song?.isFavorite));
  const [shareOpen, setShareOpen] = useState(false);
  const checkedRef = useRef(false);


  // Add to Playlist Dialog States
  const [playlistDialogOpen, setPlaylistDialogOpen] = useState(false);
  const [playlists, setPlaylists] = useState([]);
  const [loadingPlaylists, setLoadingPlaylists] = useState(false);
  const [addingSongToId, setAddingSongToId] = useState(null);

  // Quick Create Playlist States inside Dialog
  const [showCreateInput, setShowCreateInput] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState('');
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);

  const open = Boolean(anchorEl);
  const isLoggedIn = Boolean(
    localStorage.getItem('role') ||
    localStorage.getItem('userId') ||
    localStorage.getItem('accessToken')
  );

  const songId = useMemo(() => song?._id || song?.id || '', [song?._id, song?.id]);
  const primaryArtist = useMemo(() => {
    return Array.isArray(song?.artists) ? song.artists[0] : null;
  }, [song?.artists]);
  const primaryArtistId = useMemo(() => {
    return primaryArtist?._id || primaryArtist?.id || '';
  }, [primaryArtist]);

  useEffect(() => {
    setFavorite(Boolean(song?.isFavorite));
    checkedRef.current = false;
  }, [songId, song?.isFavorite]);

  useEffect(() => {
    const onFavSync = (e) => {
      if (e.detail?.songId === songId && typeof e.detail?.isFavorite === 'boolean') {
        setFavorite(e.detail.isFavorite);
        checkedRef.current = true;
      }
    };
    window.addEventListener('musicflow-favorite-changed', onFavSync);
    return () => window.removeEventListener('musicflow-favorite-changed', onFavSync);
  }, [songId]);

  const checkFavoriteOnce = async () => {
    if (checkedRef.current || !songId || !isLoggedIn) return;
    checkedRef.current = true;
    try {
      const response = await clientFavoritesApi.check(songId);
      setFavorite(Boolean(response.data?.isFavorite));
    } catch {
      // ignore
    }
  };

  const handleOpen = async (event) => {
    event.stopPropagation();
    setAnchorEl(event.currentTarget);
    await checkFavoriteOnce();
  };

  const handleClose = (event) => {
    event?.stopPropagation?.();
    setAnchorEl(null);
  };

  const handleToggleFavorite = async (event) => {
    event.stopPropagation();
    if (!songId) return;

    if (!isLoggedIn) {
      handleClose(event);
      showToast({
        severity: 'info',
        title: 'Cần đăng nhập',
        message: 'Vui lòng đăng nhập để thêm bài hát yêu thích.',
      });
      return;
    }

    try {
      const response = await clientFavoritesApi.toggle(songId);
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

      if (typeof onFavoriteChange === 'function') {
        onFavoriteChange(songId, next, song);
      }

      window.dispatchEvent(
        new CustomEvent('musicflow-favorite-changed', {
          detail: { songId, isFavorite: next, song },
        })
      );
    } catch (error) {
      showToast({
        severity: 'error',
        title: 'Có lỗi xảy ra',
        message: error.response?.data?.message || 'Không thể cập nhật yêu thích.',
      });
    } finally {
      handleClose(event);
    }
  };

  const handleViewArtist = (event) => {
    event.stopPropagation();
    if (primaryArtist) {
      navigate(getArtistPath(primaryArtist));
    } else if (primaryArtistId) {
      navigate(`/artists/${primaryArtistId}`);
    }
    handleClose(event);
  };

  const handlePlay = (event) => {
    event.stopPropagation();
    if (song) {
      playSong(song);
    }
    handleClose(event);
  };

  const handleDownload = async (event) => {
    event.stopPropagation();
    if (!songId) return;

    if (!isLoggedIn) {
      handleClose(event);
      showToast({
        severity: 'info',
        title: 'Cần đăng nhập',
        message: 'Vui lòng đăng nhập để tải bài hát.',
      });
      return;
    }

    try {
      await clientSongsApi.requestDownload(songId);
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
    } finally {
      handleClose(event);
    }
  };

  const handleEdit = (event) => {
    event.stopPropagation();
    handleClose(event);
    onEdit?.(song);
  };

  const handleRemoveFromPlaylistClick = (event) => {
    event.stopPropagation();
    handleClose(event);
    onRemoveFromPlaylist?.(song);
  };

  const fetchUserPlaylists = async () => {
    try {
      setLoadingPlaylists(true);
      const res = await clientPlaylistsApi.getMine();
      const list = res.data?.playlists || res.data?.data || (Array.isArray(res.data) ? res.data : []);
      setPlaylists(Array.isArray(list) ? list : []);
    } catch (err) {
      console.error("Failed to fetch user playlists:", err);
      showToast({
        severity: 'error',
        title: 'Lỗi',
        message: 'Không thể tải danh sách playlist của bạn.',
      });
    } finally {
      setLoadingPlaylists(false);
    }
  };

  // Open Add to Playlist Modal
  const handleOpenPlaylistModal = (event) => {
    event?.stopPropagation?.();
    setAnchorEl(null);

    if (!isLoggedIn) {
      showToast({
        severity: 'info',
        title: 'Cần đăng nhập',
        message: 'Vui lòng đăng nhập để lưu bài hát vào playlist.',
      });
      return;
    }

    setPlaylistDialogOpen(true);
    setShowCreateInput(false);
    setNewPlaylistTitle('');

    fetchUserPlaylists();
  };

  // Add song to playlist
  const handleAddSongToSelectedPlaylist = async (playlist) => {
    const plId = playlist?._id || playlist?.id;
    if (!songId || !plId) return;
    try {
      setAddingSongToId(plId);
      await clientPlaylistsApi.addSong(plId, songId);
      showToast({
        severity: 'success',
        title: 'Đã thêm vào Playlist',
        message: `Đã thêm "${song?.title || 'bài hát'}" vào playlist "${playlist.name || 'Playlist'}".`,
      });
      setPlaylistDialogOpen(false);
    } catch (err) {
      showToast({
        severity: 'error',
        title: 'Không thể thêm',
        message: err.response?.data?.message || 'Bài hát có thể đã có trong playlist này.',
      });
    } finally {
      setAddingSongToId(null);
    }
  };

  // Quick Create New Playlist and add song
  const handleCreateAndAddSong = async () => {
    const title = newPlaylistTitle.trim();
    if (!title || !songId) return;

    try {
      setCreatingPlaylist(true);
      const formData = new FormData();
      formData.append('name', title);
      formData.append('description', 'Playlist cá nhân tạo từ bài hát');

      const createRes = await clientPlaylistsApi.create(formData);
      const newPlaylist = createRes.data?.playlist || createRes.data?.data;
      const newPlId = newPlaylist?._id || newPlaylist?.id;

      if (newPlId) {
        await clientPlaylistsApi.addSong(newPlId, songId);
        showToast({
          severity: 'success',
          title: 'Tạo & Thêm thành công',
          message: `Đã tạo playlist "${title}" và thêm bài hát vào!`,
        });
      }
      setPlaylistDialogOpen(false);
    } catch (err) {
      showToast({
        severity: 'error',
        title: 'Tạo playlist thất bại',
        message: err.response?.data?.message || 'Có lỗi xảy ra khi tạo playlist.',
      });
    } finally {
      setCreatingPlaylist(false);
    }
  };

  const handleViewLyrics = (event) => {
    event.stopPropagation();
    handleClose(event);
    if (songId) {
      navigate(`/songs/${songId}`);
    }
  };

  const handleCopyLink = async (event) => {
    event.stopPropagation();
    handleClose(event);
    const link = `${window.location.origin}/songs/${songId}`;
    try {
      await navigator.clipboard.writeText(link);
      showToast({
        severity: 'success',
        title: 'Đã sao chép',
        message: 'Đã sao chép liên kết bài hát vào clipboard.',
      });
    } catch {
      showToast({
        severity: 'error',
        title: 'Không thể sao chép',
        message: 'Trình duyệt không hỗ trợ sao chép tự động.',
      });
    }
  };

  const actionControls = (
    <Stack
      direction="row"
      alignItems="center"
      spacing={1.25}
      data-menu-open={open ? 'true' : 'false'}
      onMouseEnter={checkFavoriteOnce}
    >
      {showFavoriteButton && (
        <Box
          className="song-heart-btn"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: favorite ? 1 : heartHoverOnly && !showDurationOnRest ? { xs: 1, md: 0 } : 0.85,
            transition: 'opacity 0.2s ease',
            '&:hover': { opacity: 1 },
          }}
        >
          <HeartFavoriteButton
            checked={favorite}
            onChange={handleToggleFavorite}
            size={26}
            color="#ff4e7c"
            outlineColor="rgba(148, 163, 184, 0.85)"
          />
        </Box>
      )}

      <IconButton
        size="small"
        onClick={handleOpen}
        onKeyDown={(event) => event.stopPropagation()}
        sx={{
          color: 'text.secondary',
          p: 0.75,
          '&:hover': {
            color: 'primary.main',
            backgroundColor: 'rgba(108, 99, 255, 0.14)',
          },
          ...buttonSx,
        }}
        aria-label="More options"
      >
        <MoreIcon sx={{ fontSize: 26 }} />
      </IconButton>
    </Stack>
  );

  return (
    <>
      {showDurationOnRest ? (
        <Box
          onClick={(e) => e.stopPropagation()}
          sx={{
            position: 'relative',
            minWidth: 96,
            height: 38,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            flexShrink: 0,
          }}
        >
          <Typography
            variant="body2"
            className="mf-song-duration"
            sx={{
              fontWeight: 700,
              color: 'text.secondary',
              pr: 1,
              display: { xs: 'none', md: 'block' },
            }}
          >
            {formatDuration(song?.duration)}
          </Typography>
          <Box
            className="mf-song-actions"
            sx={{
              position: { xs: 'static', md: 'absolute' },
              right: 0,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            {actionControls}
          </Box>
        </Box>
      ) : (
        actionControls
      )}

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        onClick={(event) => event.stopPropagation()}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        PaperProps={{
          sx: {
            borderRadius: 3,
            minWidth: 270,
            maxWidth: 300,
            bgcolor: (theme) =>
              theme.palette.mode === 'dark' ? 'rgba(24, 21, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
            backdropFilter: 'blur(20px)',
            border: '1px solid',
            borderColor: 'divider',
            boxShadow: '0 14px 36px rgba(0,0,0,0.28)',
            p: 1,
          },
        }}
      >
        {/* ZingMP3-style Header: Cover + Title + Stats */}
        <Box sx={{ px: 1, pt: 0.5, pb: 1.25 }}>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Avatar
              variant="rounded"
              src={song?.imageUrl || undefined}
              sx={{ width: 42, height: 42, borderRadius: 1.5, bgcolor: 'rgba(108, 99, 255, 0.14)', flexShrink: 0 }}
            >
              <MusicIcon fontSize="small" color="primary" />
            </Avatar>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="subtitle2" fontWeight={800} noWrap title={song?.title}>
                {song?.title || 'Bài hát'}
              </Typography>
              <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mt: 0.25 }}>
                <Stack direction="row" spacing={0.4} alignItems="center" sx={{ color: 'text.secondary' }}>
                  <FavoriteBorderIcon sx={{ fontSize: 13 }} />
                  <Typography variant="caption" fontWeight={600}>
                    {formatCompact(song?.likeCount)}
                  </Typography>
                </Stack>
                <Stack direction="row" spacing={0.4} alignItems="center" sx={{ color: 'text.secondary' }}>
                  <HeadphonesIcon sx={{ fontSize: 13 }} />
                  <Typography variant="caption" fontWeight={600}>
                    {formatCompact(song?.playCount)}
                  </Typography>
                </Stack>
              </Stack>
            </Box>
          </Stack>

          {/* 2-button Quick Action Bar */}
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 0.75,
              mt: 1.5,
              p: 0.5,
              borderRadius: 2,
              bgcolor: (theme) =>
                theme.palette.mode === 'dark' ? 'rgba(255, 255, 255, 0.06)' : 'rgba(108, 99, 255, 0.06)',
            }}
          >
            <Box
              role="button"
              tabIndex={0}
              onClick={handleViewLyrics}
              sx={{
                py: 1,
                px: 1,
                borderRadius: 1.5,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.4,
                transition: 'background-color 0.2s ease',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <LyricsIcon sx={{ fontSize: 18, color: 'primary.main' }} />
              <Typography variant="caption" fontWeight={700} noWrap>
                {t('songMenu.lyrics', 'Lời bài hát')}
              </Typography>
            </Box>
            <Box
              role="button"
              tabIndex={0}
              onClick={handleDownload}
              sx={{
                py: 1,
                px: 1,
                borderRadius: 1.5,
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.4,
                transition: 'background-color 0.2s ease',
                '&:hover': { bgcolor: 'action.hover' },
              }}
            >
              <DownloadIcon sx={{ fontSize: 18, color: '#10b981' }} />
              <Typography variant="caption" fontWeight={700} noWrap>
                {t('songMenu.download', 'Tải xuống')}
              </Typography>
            </Box>
          </Box>
        </Box>

        <MenuItem onClick={handlePlay} sx={{ borderRadius: 2, py: 1 }}>
          <ListItemIcon><PlayIcon fontSize="small" sx={{ color: 'primary.main' }} /></ListItemIcon>
          <ListItemText primary={t('songMenu.playNow', 'Phát ngay')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
        </MenuItem>

        <MenuItem onClick={handleOpenPlaylistModal} sx={{ borderRadius: 2, py: 1 }}>
          <ListItemIcon><PlaylistAddIcon fontSize="small" sx={{ color: 'secondary.main' }} /></ListItemIcon>
          <ListItemText primary={t('songMenu.addToPlaylist', 'Thêm vào playlist')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
        </MenuItem>

        <MenuItem onClick={handleCopyLink} sx={{ borderRadius: 2, py: 1 }}>
          <ListItemIcon><LinkIcon fontSize="small" sx={{ color: 'text.secondary' }} /></ListItemIcon>
          <ListItemText primary={t('songMenu.copyLink', 'Sao chép link')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
        </MenuItem>

        <MenuItem
          onClick={(e) => {
            e.stopPropagation();
            setAnchorEl(null);
            setShareOpen(true);
          }}
          sx={{ borderRadius: 2, py: 1 }}
        >
          <ListItemIcon><ShareIcon fontSize="small" sx={{ color: 'primary.main' }} /></ListItemIcon>
          <ListItemText primary={t('songMenu.share', 'Chia sẻ')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
        </MenuItem>

        {primaryArtistId && (
          <MenuItem onClick={handleViewArtist} sx={{ borderRadius: 2, py: 1 }}>
            <ListItemIcon><ArtistIcon fontSize="small" sx={{ color: '#8b5cf6' }} /></ListItemIcon>
            <ListItemText primary={t('songMenu.viewArtist', 'Xem nghệ sĩ')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
          </MenuItem>
        )}

        {onEdit && (
          <MenuItem onClick={handleEdit} sx={{ borderRadius: 2, py: 1 }}>
            <ListItemIcon><EditIcon fontSize="small" sx={{ color: '#f59e0b' }} /></ListItemIcon>
            <ListItemText primary={t('songMenu.editSong', 'Chỉnh sửa bài hát')} primaryTypographyProps={{ fontWeight: 600, fontSize: 13.5 }} />
          </MenuItem>
        )}

        {onRemoveFromPlaylist && (
          <>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem onClick={handleRemoveFromPlaylistClick} sx={{ borderRadius: 2, py: 1, color: '#ef4444' }}>
              <ListItemIcon><DeleteIcon fontSize="small" sx={{ color: '#ef4444' }} /></ListItemIcon>
              <ListItemText primary={t('songMenu.removeFromPlaylist', 'Xóa khỏi playlist')} primaryTypographyProps={{ fontWeight: 700, fontSize: 13.5, color: '#ef4444' }} />
            </MenuItem>
          </>
        )}
      </Menu>

      {/* ADD TO PLAYLIST DIALOG MODAL */}
      <Dialog
        open={playlistDialogOpen}
        onClose={(event) => {
          event?.stopPropagation?.();
          setPlaylistDialogOpen(false);
        }}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
        maxWidth="xs"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            p: 1,
            backdropFilter: 'blur(16px)',
          },
        }}
      >
        <DialogTitle sx={{ fontWeight: 850, fontSize: 18, pb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <PlaylistAddIcon sx={{ color: '#6c63ff' }} />
          Thêm bài hát vào Playlist
        </DialogTitle>

        <DialogContent dividers sx={{ border: 'none', py: 1.5 }}>
          {/* Target Song Info preview */}
          {song && (
            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ mb: 2, p: 1.25, bgcolor: 'action.hover', borderRadius: 2 }}>
              <Avatar
                src={song.imageUrl || undefined}
                variant="rounded"
                sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: '#6c63ff' }}
              >
                <MusicIcon />
              </Avatar>
              <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                <Typography variant="subtitle2" fontWeight={800} noWrap>
                  {song.title || 'Bài hát'}
                </Typography>
                <Typography variant="caption" color="text.secondary" noWrap>
                  {(song.artists || []).map((a) => typeof a === 'string' ? a : a?.name).filter(Boolean).join(', ') || 'Nghệ sĩ'}
                </Typography>
              </Box>
            </Stack>
          )}

          {/* Playlist list or loader */}
          {loadingPlaylists ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress size={32} color="secondary" />
            </Box>
          ) : (
            <Stack spacing={1} sx={{ maxHeight: 260, overflowY: 'auto', pr: 0.5 }}>
              {Array.isArray(playlists) && playlists.map((pl) => {
                if (!pl || typeof pl !== 'object') return null;
                const plId = pl._id || pl.id;
                const songAlreadyInPlaylist = Array.isArray(pl.songs) && pl.songs.some(
                  (s) => (s._id || s.id || s) === songId
                );

                return (
                  <Paper
                    key={plId}
                    elevation={0}
                    onClick={() => handleAddSongToSelectedPlaylist(pl)}
                    sx={{
                      p: 1.25,
                      borderRadius: 3,
                      border: '1px solid',
                      borderColor: 'divider',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1.5,
                      transition: 'all 0.2s ease',
                      '&:hover': {
                        borderColor: '#6c63ff',
                        bgcolor: 'rgba(108, 99, 255, 0.06)',
                        transform: 'translateX(4px)',
                      },
                    }}
                  >
                    <Avatar
                      src={pl.coverImage || ''}
                      variant="rounded"
                      sx={{ width: 44, height: 44, borderRadius: 2.5, bgcolor: '#6c63ff', fontWeight: 800 }}
                    >
                      {(pl.name || 'P').charAt(0)}
                    </Avatar>
                    <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={800} noWrap>
                        {pl.name || 'Playlist'}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {Array.isArray(pl.songs) ? pl.songs.length : 0} {t('discover.tracksCount', 'bài hát')}
                      </Typography>
                    </Box>

                    {addingSongToId === plId ? (
                      <CircularProgress size={20} />
                    ) : songAlreadyInPlaylist ? (
                      <Chip
                        icon={<CheckIcon style={{ fontSize: 14 }} />}
                        label={t('songMenu.alreadyAdded', 'Đã có')}
                        size="small"
                        color="success"
                        variant="outlined"
                        sx={{ height: 24, fontSize: 11, fontWeight: 700 }}
                      />
                    ) : (
                      <AddIcon sx={{ color: 'text.secondary', fontSize: 20 }} />
                    )}
                  </Paper>
                );
              })}

              {(!Array.isArray(playlists) || !playlists.length) && (
                <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 3 }}>
                  {t('songMenu.noPlaylists', 'Bạn chưa có playlist nào. Hãy tạo mới bên dưới!')}
                </Typography>
              )}
            </Stack>
          )}

          {/* Inline Quick Create Playlist */}
          <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px dashed', borderColor: 'divider' }}>
            {!showCreateInput ? (
              <Button
                fullWidth
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={() => setShowCreateInput(true)}
                sx={{ borderRadius: 3, fontWeight: 750, textTransform: 'none', borderStyle: 'dashed' }}
              >
                {t('songMenu.createNewPlaylist', 'Tạo playlist mới...')}
              </Button>
            ) : (
              <Stack direction="row" spacing={1} alignItems="center">
                <TextField
                  autoFocus
                  size="small"
                  fullWidth
                  placeholder={t('songMenu.enterPlaylistName', 'Nhập tên playlist mới...')}
                  value={newPlaylistTitle}
                  onChange={(e) => setNewPlaylistTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCreateAndAddSong();
                  }}
                  InputProps={{ sx: { borderRadius: 2.5, fontSize: 13.5 } }}
                />
                <Button
                  variant="contained"
                  disabled={!newPlaylistTitle.trim() || creatingPlaylist}
                  onClick={handleCreateAndAddSong}
                  sx={{ borderRadius: 2.5, fontWeight: 800, whiteSpace: 'nowrap', bgcolor: '#6c63ff' }}
                >
                  {creatingPlaylist ? <CircularProgress size={20} color="inherit" /> : t('songMenu.createAndAdd', 'Tạo & Thêm')}
                </Button>
              </Stack>
            )}
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 2.5, pb: 2 }}>
          <Button
            onClick={() => setPlaylistDialogOpen(false)}
            sx={{ borderRadius: 3, fontWeight: 750, color: 'text.secondary' }}
          >
            {t('common.close', 'Đóng')}
          </Button>
        </DialogActions>
      </Dialog>

      <ShareSongModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        song={song}
      />
    </>

  );
}

export default ClientSongMoreMenu;
