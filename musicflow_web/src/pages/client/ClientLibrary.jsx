import { useCallback, useRef, useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  QueueMusicRounded as PlaylistIcon,
  FavoriteRounded as FavoriteIcon,
  CloudUploadRounded as UploadIcon,
  FileDownloadRounded as DownloadIcon,
  PlayArrowRounded as PlayIcon,
  ShuffleRounded as ShuffleIcon,
  EditRounded as EditIcon,
  DeleteOutlineRounded as DeleteIcon,
  MusicNoteRounded as MusicIcon,
  SearchRounded as SearchIcon,
  AddRounded as AddIcon,
  CheckRounded as CheckIcon,
  VerifiedRounded as VerifiedIcon,
  HowToRegRounded as FollowingIcon,
} from '@mui/icons-material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientFavoritesApi, clientPlaylistsApi, clientSongsApi, clientArtistApi } from '../../services/client.service';
import { useClientPlayer } from '../../features/player/ClientPlayerProvider';
import { normalize, filterSongs, shuffledTracks } from '../../utils/recordTracks';
import useAppToast from '../../components/common/js/useAppToast';
import useClientSession from '../../hooks/useClientSession';
import ClientSongItem from '../../components/Layout/client/ClientSongItem';
import ClientPlaylistCard from '../../components/Layout/client/ClientPlaylistCard';
import HeartFavoriteButton from '../../components/common/ui/client/HeartFavoriteButton';
import { getArtistPath } from '../../utils/shareUtil';
import PlaylistEditorDialog from '../../features/library/PlaylistEditorDialog';
import UploadSongDialog from '../../features/library/UploadSongDialog';

// Keys match the tab values, which differ from the display order of the cards.
const sections = ['playlists', 'favorites', 'uploads', 'downloads', 'following'];

function ClientLibrary() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { playSong, currentSong, isPlaying } = useClientPlayer();
  const { showToast } = useAppToast();
  const { userName } = useClientSession();

  const [playlists, setPlaylists] = useState([]);
  const [uploads, setUploads] = useState([]);
  const [favoriteSongs, setFavoriteSongs] = useState([]);
  const [downloadedSongs, setDownloadedSongs] = useState([]);
  const [followingArtists, setFollowingArtists] = useState([]);

  // Tab & Search States
  const [activeTab, setActiveTab] = useState(0); // 0: Playlists, 1: Favorites, 2: Uploads, 3: Downloads, 4: Following
  const [searchQuery, setSearchQuery] = useState('');

  const [playlistEditor, setPlaylistEditor] = useState(null);
  const [uploadEditor, setUploadEditor] = useState(null);
  const handleOpenPlaylistDialog = (playlist = null) => setPlaylistEditor({ playlist });
  const openCreateUploadDialog = () => setUploadEditor({ song: null });
  const openEditUploadDialog = song => setUploadEditor({ song });

  // Playlist Delete Confirmation
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [playlistToDelete, setPlaylistToDelete] = useState(null);

  // Song Delete Confirmation
  const [songDeleteConfirmOpen, setSongDeleteConfirmOpen] = useState(false);
  const [songToDelete, setSongToDelete] = useState(null);
  const [songDeleteType, setSongDeleteType] = useState(''); // 'favorite' | 'upload' | 'download'

  const [failedCoverUrl, setFailedCoverUrl] = useState(null);

  const [status, setStatus] = useState({});
  const requests = useRef({});
  const activeSection = sections[activeTab];
  const loading = !status[activeSection] || status[activeSection] === 'loading';

  const refreshSection = useCallback(async (section) => {
    const request = Symbol(section);
    requests.current[section] = request;
    const loaders = {
      playlists: async () => (await clientPlaylistsApi.getMine()).data?.playlists,
      favorites: async () => (await clientFavoritesApi.getAll()).data?.favorites,
      uploads: async () => (await clientSongsApi.getMyUploads()).data?.songs,
      downloads: async () => (await clientSongsApi.getMyDownloadHistory({ limit: 50 })).data?.songs,
      following: async () => (await clientArtistApi.getFollowing({ limit: 100 })).data?.data?.map(
        artist => ({ ...artist, isFollowing: true })
      ),
    };
    const setters = {
      playlists: setPlaylists, favorites: setFavoriteSongs, uploads: setUploads,
      downloads: setDownloadedSongs, following: setFollowingArtists,
    };
    setStatus(prev => ({ ...prev, [section]: 'loading' }));
    try {
      const items = await loaders[section]();
      if (requests.current[section] !== request) return;
      setters[section](Array.isArray(items) ? items : []);
      setStatus(prev => ({ ...prev, [section]: 'ready' }));
    } catch {
      if (requests.current[section] !== request) return;
      setStatus(prev => ({ ...prev, [section]: 'error' }));
    }
  }, []);

  const handleToggleFollowArtist = async (event, artist) => {
    event.stopPropagation();
    try {
      const res = await clientArtistApi.toggleFollow(artist._id);
      const isNowFollowing = res.data?.isFollowing;

      setFollowingArtists((prev) =>
        prev.map((a) => {
          if (a._id === artist._id) {
            const currentFollowers = Number(a.followersCount || 0);
            return {
              ...a,
              isFollowing: isNowFollowing,
              followersCount: isNowFollowing ? currentFollowers + 1 : Math.max(0, currentFollowers - 1),
            };
          }
          return a;
        })
      );

      if (!isNowFollowing) {
        showToast({
          severity: 'info',
          title: t('library.unfollowedTitle', 'Đã hủy theo dõi'),
          message: t('library.unfollowedMsg', { name: artist.name, defaultValue: `Đã hủy theo dõi ${artist.name}.` }),
        });
      } else {
        showToast({
          severity: 'success',
          title: t('library.followingTitle', 'Đang theo dõi'),
          message: t('library.followingMsg', { name: artist.name, defaultValue: `Đã theo dõi ${artist.name}.` }),
        });
      }
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('library.failedTitle', 'Thất bại'),
        message: err.response?.data?.message || t('library.followUpdateError', 'Không thể cập nhật theo dõi.'),
      });
    }
  };

  useEffect(() => {
    sections.forEach(refreshSection);
    const refreshPlaylists = () => refreshSection('playlists');
    const handleFavoriteChanged = (event) => {
      const { songId, isFavorite } = event.detail || {};
      if (!songId) return;
      if (isFavorite) refreshSection('favorites');
      else setFavoriteSongs(prev => prev.filter(song => song._id !== songId));
    };
    window.addEventListener('musicflow-playlist-saved', refreshPlaylists);
    window.addEventListener('musicflow-favorite-changed', handleFavoriteChanged);
    return () => {
      window.removeEventListener('musicflow-playlist-saved', refreshPlaylists);
      window.removeEventListener('musicflow-favorite-changed', handleFavoriteChanged);
    };
  }, [refreshSection]);

  const handleRemoveFavoriteClick = (event, song) => {
    event.stopPropagation();
    setSongToDelete(song);
    setSongDeleteType('favorite');
    setSongDeleteConfirmOpen(true);
  };

  const handleRemoveDownloadedClick = (event, song) => {
    event.stopPropagation();
    setSongToDelete(song);
    setSongDeleteType('download');
    setSongDeleteConfirmOpen(true);
  };

  const handleDeleteUploadedSongClick = (event, song) => {
    event.stopPropagation();
    setSongToDelete(song);
    setSongDeleteType('upload');
    setSongDeleteConfirmOpen(true);
  };

  const handleConfirmDeleteSong = async () => {
    if (!songToDelete || !songDeleteType) return;
    try {
      if (songDeleteType === 'favorite') {
        await clientFavoritesApi.remove(songToDelete._id);
        setFavoriteSongs((prev) => prev.filter((s) => s._id !== songToDelete._id));
        showToast({ severity: 'success', title: t('library.deletedTitle', 'Đã xóa'), message: t('library.removedFavoriteMsg', 'Đã xóa khỏi danh sách yêu thích.') });
      } else if (songDeleteType === 'upload') {
        showToast({ severity: 'info', title: t('library.deletingTitle', 'Đang xóa'), message: t('library.deletingSongMsg', 'Đang xóa bài hát khỏi hệ thống...'), loading: true });
        await clientSongsApi.deleteSong(songToDelete._id);
        showToast({ severity: 'success', title: t('library.deletedTitle', 'Đã xóa'), message: t('library.deletedUploadMsg', 'Đã xóa bài hát tải lên thành công.') });
        await refreshSection('uploads');
      } else if (songDeleteType === 'download') {
        await clientSongsApi.removeFromDownloadHistory(songToDelete._id);
        setDownloadedSongs((prev) => prev.filter((s) => s._id !== songToDelete._id));
        showToast({ severity: 'success', title: t('library.deletedTitle', 'Đã xóa'), message: t('library.removedDownloadMsg', 'Đã xóa khỏi lịch sử tải xuống.') });
      }
      setSongDeleteConfirmOpen(false);
      setSongToDelete(null);
      setSongDeleteType('');
    } catch (err) {
      const message = err.response?.data?.message || t('library.deleteActionError', 'Không thể thực hiện thao tác xóa.');
      showToast({ severity: 'error', title: t('library.errorTitle', 'Lỗi'), message });
    }
  };

  const handleDeletePlaylistClick = (event, playlist) => {
    event.stopPropagation();
    setPlaylistToDelete(playlist);
    setDeleteConfirmOpen(true);
  };

  const handleConfirmDeletePlaylist = async () => {
    if (!playlistToDelete) return;
    try {
      await clientPlaylistsApi.delete(playlistToDelete._id);
      showToast({ severity: 'success', title: t('library.deletedTitle', 'Đã xóa'), message: t('library.deletePlaylistSuccess', 'Xóa playlist thành công!') });
      setDeleteConfirmOpen(false);
      setPlaylistToDelete(null);
      await refreshSection('playlists');
    } catch (err) {
      showToast({
        severity: 'error',
        title: t('library.failedTitle', 'Thất bại'),
        message: err.response?.data?.message || t('library.deletePlaylistFailed', 'Xóa playlist thất bại.'),
      });
    }
  };

  const term = normalize(searchQuery);
  const filteredPlaylists = useMemo(() => !term ? playlists : playlists.filter(playlist =>
    normalize([playlist.name, playlist.description].join(' ')).includes(term)), [playlists, term]);
  const filteredFollowing = useMemo(() => !term ? followingArtists : followingArtists.filter(artist =>
    normalize([artist.name, artist.slug, artist.bio].join(' ')).includes(term)), [followingArtists, term]);
  const activeSongsList = useMemo(() => {
    const songs = [[], favoriteSongs, uploads, downloadedSongs][activeTab] || [];
    return filterSongs(songs, term);
  }, [activeTab, favoriteSongs, uploads, downloadedSongs, term]);

  const songWithCover = useMemo(() => {
    return activeSongsList.find(
      (s) =>
        s.imageUrl &&
        s.imageUrl.trim() !== '' &&
        !s.imageUrl.includes('tgdfbp3zivuqoxqxpltj')
    );
  }, [activeSongsList]);

  const handlePlayAll = (shuffleMode = false) => {
    let targetSongs = [];
    if (activeTab === 0) {
      const unique = [];
      const seen = new Set();
      filteredPlaylists.forEach((p) => {
        if (Array.isArray(p.songs)) {
          p.songs.forEach((s) => {
            if (s?._id && !seen.has(s._id)) {
              seen.add(s._id);
              unique.push(s);
            }
          });
        }
      });
      targetSongs = unique;
    } else {
      targetSongs = activeSongsList;
    }

    if (!targetSongs.length) {
      showToast({ severity: 'info', title: t('library.noticeTitle', 'Thông báo'), message: t('library.noSongsToPlay', 'Không tìm thấy bài hát nào để phát.') });
      return;
    }

    if (shuffleMode) {
      const shuffled = shuffledTracks(targetSongs);
      playSong(shuffled[0], { queue: shuffled });
      showToast({
        severity: 'success',
        title: t('library.shuffleTitle', 'Trộn bài'),
        message: t('library.playingShuffledMsg', { count: shuffled.length, defaultValue: `Đang phát ngẫu nhiên ${shuffled.length} bài hát.` }),
      });
    } else {
      playSong(targetSongs[0], { queue: targetSongs });
      showToast({
        severity: 'success',
        title: t('library.playAllTitle', 'Phát tất cả'),
        message: t('library.playingAllMsg', { count: targetSongs.length, defaultValue: `Đang phát tất cả ${targetSongs.length} bài hát.` }),
      });
    }
  };

  const handlePlaySinglePlaylist = (event, playlist) => {
    event.stopPropagation();
    const playlistSongs = playlist.songs || [];
    if (!playlistSongs.length) {
      showToast({ severity: 'info', title: t('library.noticeTitle', 'Thông báo'), message: t('library.emptyPlaylistToast', 'Playlist này chưa có bài hát nào.') });
      return;
    }
    playSong(playlistSongs[0], { queue: playlistSongs });
  };

  const tabColorConfig = useMemo(() => {
    if (activeTab === 1) return { color: '#ff4e7c', bg: 'linear-gradient(135deg, #ff4e7c 0%, #ff839b 100%)', label: t('library.tabFavoritesLabel', 'Yêu thích') };
    if (activeTab === 2) return { color: '#a855f7', bg: 'linear-gradient(135deg, #a855f7 0%, #c084fc 100%)', label: t('library.tabUploadsLabel', 'Đã tải lên') };
    if (activeTab === 3) return { color: '#06b6d4', bg: 'linear-gradient(135deg, #06b6d4 0%, #22d3ee 100%)', label: t('library.tabDownloadsLabel', 'Đã tải xuống') };
    if (activeTab === 4) return { color: '#10b981', bg: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)', label: t('library.tabFollowingLabel', 'Đang theo dõi') };
    return { color: '#6c63ff', bg: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', label: t('library.tabPlaylistsLabel', 'Danh sách phát') };
  }, [activeTab, t]);

  const featuredPlaylist = useMemo(() => {
    if (!playlists.length) return null;
    return playlists[0];
  }, [playlists]);

  const otherPlaylists = useMemo(() => {
    if (!playlists.length) return [];
    return playlists.slice(1);
  }, [playlists]);

  return (
    <ClientLayout title={t('library.title')}>

      <style>{`
        @keyframes bounce-bar {
          0%, 100% { height: 8px; }
          50% { height: 32px; }
        }
        .eq-bar {
          width: 4px;
          border-radius: 2px;
          margin: 0 3px;
          display: inline-block;
        }
        .eq-bar-1 { animation: bounce-bar 0.8s ease-in-out infinite; }
        .eq-bar-2 { animation: bounce-bar 1.1s ease-in-out infinite 0.25s; }
        .eq-bar-3 { animation: bounce-bar 0.9s ease-in-out infinite 0.4s; }
        .eq-bar-4 { animation: bounce-bar 1.3s ease-in-out infinite 0.1s; }
      `}</style>

      {/* ================= 1. PERSONALIZED WELCOME BANNER (FULL-WIDTH) ================= */}
      <Box sx={{ width: '100%', mb: 4 }}>
        <Paper
          sx={{
            p: { xs: 3, md: 4 },
            borderRadius: '16px',
            border: '1px solid',
            borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(108, 99, 255, 0.1)',
            background: (theme) => theme.palette.mode === 'dark'
              ? 'linear-gradient(135deg, rgba(108, 99, 255, 0.2) 0%, rgba(6, 182, 212, 0.08) 100%)'
              : 'linear-gradient(135deg, rgba(108, 99, 255, 0.85) 0%, rgba(6, 182, 212, 0.6) 100%)',
            color: '#fff',
            position: 'relative',
            overflow: 'hidden',
            boxShadow: '0 12px 35px rgba(108, 99, 255, 0.15)',
            display: 'flex',
            flexDirection: { xs: 'column', sm: 'row' },
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 3,
          }}
        >
          {/* Decorative glowing background bubbles */}
          <Box
            sx={{
              position: 'absolute',
              top: -60,
              right: -60,
              width: 240,
              height: 240,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(6, 182, 212, 0.35) 0%, transparent 70%)',
              filter: 'blur(30px)',
              zIndex: 0,
            }}
          />
          <Box
            sx={{
              position: 'absolute',
              bottom: -50,
              left: '25%',
              width: 180,
              height: 180,
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(255, 78, 124, 0.25) 0%, transparent 70%)',
              filter: 'blur(25px)',
              zIndex: 0,
            }}
          />

          <Box sx={{ zIndex: 1, textAlign: { xs: 'center', sm: 'left' } }}>
            <Typography variant="h3" sx={{ fontWeight: 900, mb: 1, letterSpacing: -1.5, textShadow: '0 2px 4px rgba(0,0,0,0.15)', fontSize: { xs: '1.75rem', sm: '2.25rem', md: '2.75rem' } }}>
              {t('library.greeting', { name: userName, defaultValue: `Chào ${userName}!` })}
            </Typography>
            <Typography variant="body1" sx={{ opacity: 0.9, maxWidth: 650, fontWeight: 555, fontSize: { xs: '0.9rem', sm: '1.05rem' }, lineHeight: 1.4 }}>
              {t('library.welcomeSubtitle', 'Chào mừng quay trở lại! Tận hưởng không gian âm nhạc cá nhân hóa đỉnh cao cùng MusicFlow.')}
            </Typography>
            <Button
              variant="contained"
              onClick={() => {
                setSearchQuery('');
                setActiveTab(1);
                if (favoriteSongs.length) {
                  playSong(favoriteSongs[0], { queue: favoriteSongs });
                }
              }}
              sx={{
                mt: 3,
                borderRadius: '9999px',
                px: 4,
                py: 1.25,
                bgcolor: '#fff',
                color: '#594bdd',
                fontWeight: 900,
                fontSize: '0.95rem',
                boxShadow: '0 8px 25px rgba(0,0,0,0.1)',
                '&:hover': {
                  bgcolor: 'rgba(255,255,255,0.9)',
                  transform: 'scale(1.03)',
                },
              }}
            >
              {t('library.listenFavoritesBtn', 'Nghe nhạc yêu thích ngay')}
            </Button>
          </Box>

          {/* Big Avatar */}
          <Box
            sx={{
              zIndex: 1,
              width: { xs: 100, sm: 120 },
              height: { xs: 100, sm: 120 },
              borderRadius: '20px',
              background: 'linear-gradient(135deg, #00bcd4 0%, #ff4e7c 100%)',
              p: 0.5,
              boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <Avatar
              sx={{
                width: '100%',
                height: '100%',
                borderRadius: '16px',
                bgcolor: '#111827',
                color: '#fff',
                fontSize: '2.75rem',
                fontWeight: 900,
              }}
            >
              {userName.charAt(0).toUpperCase()}
            </Avatar>
          </Box>
        </Paper>
      </Box>

      {/* ================= 2. 5-COLUMN STATS ROW (FULL-WIDTH) ================= */}
      <Grid container spacing={2.5} sx={{ mb: 5 }}>
        {[
          {
            title: t('nav.playlists'),
            section: 'playlists',
            count: playlists.length,
            icon: <PlaylistIcon sx={{ fontSize: 28, color: '#6c63ff' }} />,
            glow: 'rgba(108, 99, 255, 0.4)',
            cardGlow: '0 8px 24px rgba(108, 99, 255, 0.06)',
            accentColor: '#6c63ff',
            onClick: () => { setSearchQuery(''); setActiveTab(0); },
          },
          {
            title: t('nav.favorites'),
            section: 'favorites',
            count: favoriteSongs.length,
            icon: <FavoriteIcon sx={{ fontSize: 28, color: '#ff4e7c' }} />,
            glow: 'rgba(255, 78, 124, 0.4)',
            cardGlow: '0 8px 24px rgba(255, 78, 124, 0.06)',
            accentColor: '#ff4e7c',
            onClick: () => { setSearchQuery(''); setActiveTab(1); },
          },
          {
            title: t('library.followingArtists'),
            section: 'following',
            count: followingArtists.filter((a) => a.isFollowing !== false).length,
            icon: <FollowingIcon sx={{ fontSize: 28, color: '#10b981' }} />,
            glow: 'rgba(16, 185, 129, 0.4)',
            cardGlow: '0 8px 24px rgba(16, 185, 129, 0.06)',
            accentColor: '#10b981',
            onClick: () => { setSearchQuery(''); setActiveTab(4); },
          },
          {
            title: t('library.myUploads'),
            section: 'uploads',
            count: uploads.length,
            icon: <UploadIcon sx={{ fontSize: 28, color: '#a855f7' }} />,
            glow: 'rgba(168, 85, 247, 0.4)',
            cardGlow: '0 8px 24px rgba(168, 85, 247, 0.06)',
            accentColor: '#a855f7',
            onClick: () => { setSearchQuery(''); setActiveTab(2); },
          },
          {
            title: t('common.download'),
            section: 'downloads',
            count: downloadedSongs.length,
            icon: <DownloadIcon sx={{ fontSize: 28, color: '#06b6d4' }} />,
            glow: 'rgba(6, 182, 212, 0.4)',
            cardGlow: '0 8px 24px rgba(6, 182, 212, 0.06)',
            accentColor: '#06b6d4',
            onClick: () => { setSearchQuery(''); setActiveTab(3); },
          },
        ].map((stat, i) => (
          <Grid size={{ xs: 12, sm: 6, md: 2.4 }} key={i} sx={{ display: 'flex', flexDirection: 'column' }}>
            <Paper
              onClick={stat.onClick}
              sx={{
                p: 2.5,
                borderRadius: '14px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 2,
                flexGrow: 1,
                width: '100%',
                border: '1px solid',
                borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
                background: (theme) => theme.palette.mode === 'dark'
                  ? 'rgba(255, 255, 255, 0.02)'
                  : '#ffffff',
                boxShadow: stat.cardGlow,
                transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                '&:hover': {
                  transform: 'translateY(-5px)',
                  borderColor: stat.accentColor,
                  boxShadow: `0 12px 30px -5px ${stat.glow}`,
                  '& .stat-icon-wrapper': {
                    transform: 'scale(1.08)',
                    boxShadow: `0 8px 20px ${stat.glow}`,
                  },
                },
              }}
            >
              <Box
                className="stat-icon-wrapper"
                sx={{
                  display: 'grid',
                  placeItems: 'center',
                  width: 50,
                  height: 50,
                  borderRadius: '14px',
                  backgroundColor: (theme) => theme.palette.mode === 'dark'
                    ? 'rgba(255,255,255,0.04)'
                    : 'rgba(0,0,0,0.02)',
                  transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                {stat.icon}
              </Box>
              <Box sx={{ minWidth: 0 }}>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ textTransform: 'uppercase', letterSpacing: 1.2, fontWeight: 800, fontSize: '0.62rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', display: 'block' }}
                >
                  {stat.title}
                </Typography>
                <Typography variant="h5" sx={{ fontWeight: 900, mt: 0.25, color: 'text.primary', letterSpacing: -0.5 }}>
                  {status[stat.section] === 'error' ? '—' : status[stat.section] === 'ready' ? stat.count : <CircularProgress size={18} />}
                </Typography>
              </Box>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {/* ================= 3. CAPSULE TABS & CONTROLS TOOLBAR (ENLARGED) ================= */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: { xs: 'column', md: 'row' },
          justifyContent: 'space-between',
          alignItems: { xs: 'stretch', md: 'center' },
          gap: 2.5,
          pb: 2.5,
          borderBottom: '1px solid',
          borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)',
          mb: 4.5,
        }}
      >
        <Box
          sx={{
            display: 'flex',
            borderRadius: '12px',
            p: 0.75,
            height: 48,
            backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.04)',
            backdropFilter: 'blur(10px)',
            gap: 0.5,
            alignSelf: 'flex-start',
            maxWidth: '100%',
            overflowX: 'auto',
            WebkitOverflowScrolling: 'touch',
            touchAction: 'pan-x',
            scrollbarWidth: 'none',
            alignItems: 'center',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {[
            { label: t('nav.playlists'), value: 0 },
            { label: t('nav.favorites'), value: 1 },
            { label: t('library.followingArtists'), value: 4 },
            { label: t('library.myUploads'), value: 2 },
            { label: t('common.download'), value: 3 },
          ].map((tab) => {
            const isSelected = activeTab === tab.value;
            return (
              <Box
                key={tab.value}
                onClick={() => {
                  setActiveTab(tab.value);
                  setSearchQuery('');
                }}
                sx={{
                  flexShrink: 0,
                  px: { xs: 2, sm: 3 },
                  py: 1,
                  height: '100%',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.9rem',
                  whiteSpace: 'nowrap',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: isSelected ? '#fff' : 'text.secondary',
                  background: isSelected ? tabColorConfig.bg : 'transparent',
                  boxShadow: isSelected ? `0 4px 15px ${tabColorConfig.color}50` : 'none',
                  transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                  '&:hover': {
                    color: isSelected ? '#fff' : 'text.primary',
                    backgroundColor: isSelected ? 'none' : (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)',
                  },
                }}
              >
                {tab.label}
              </Box>
            );
          })}
        </Box>

        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          {/* Glass Search bar (48px height) */}
          <TextField
            size="small"
            placeholder={t('common.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            InputProps={{
              startAdornment: <SearchIcon sx={{ color: 'text.secondary', mr: 1, fontSize: 18 }} />,
              sx: {
                borderRadius: '12px',
                height: 48,
                width: { xs: '100%', sm: 260 },
                backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(0,0,0,0.15)' : 'rgba(255,255,255,0.8)',
                border: '1px solid',
                borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)',
                '&.Mui-focused': {
                  borderColor: tabColorConfig.color,
                  boxShadow: `0 0 0 3px ${tabColorConfig.color}25`,
                },
              },
            }}
          />

          {/* Action buttons (48px height) */}
          <Button
            variant="contained"
            startIcon={<PlayIcon />}
            onClick={() => handlePlayAll(false)}
            sx={{
              borderRadius: '12px',
              height: 48,
              px: 3,
              fontSize: '0.9rem',
              fontWeight: 800,
              background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
              color: '#fff',
              boxShadow: '0 4px 15px -3px rgba(108, 99, 255, 0.4)',
              transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
              '&:hover': {
                background: 'linear-gradient(135deg, #5b54e0 0%, #00a4b8 100%)',
                transform: 'scale(1.03)',
                boxShadow: '0 6px 20px -3px rgba(108, 99, 255, 0.5)',
              },
            }}
          >
            {t('library.playAllBtn', 'Phát tất cả')}
          </Button>

          <Button
            variant="outlined"
            startIcon={<ShuffleIcon />}
            onClick={() => handlePlayAll(true)}
            sx={{
              borderRadius: '12px',
              height: 48,
              px: 3,
              fontSize: '0.9rem',
              fontWeight: 800,
              borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.15)',
              color: 'text.primary',
              backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.01)' : 'rgba(255,255,255,0.8)',
              transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
              '&:hover': {
                borderColor: 'primary.main',
                backgroundColor: 'rgba(108,99,255,0.06)',
                transform: 'scale(1.03)',
              },
            }}
          >
            {t('library.shuffleBtn', 'Trộn bài')}
          </Button>

          {activeTab === 2 && (
            <Button
              variant="outlined"
              color="primary"
              startIcon={<UploadIcon />}
              onClick={openCreateUploadDialog}
              sx={{
                borderRadius: '12px',
                height: 48,
                px: 3,
                fontWeight: 800,
                fontSize: '0.9rem',
                borderWidth: '2px',
                borderColor: tabColorConfig.color,
                color: tabColorConfig.color,
                '&:hover': { borderWidth: '2px', borderColor: tabColorConfig.color, backgroundColor: `${tabColorConfig.color}08` },
              }}
            >
              {t('library.uploadSongBtn', 'Upload bài hát')}
            </Button>
          )}
        </Box>
      </Box>

      {/* ================= 4. TAB VIEWS CONTENT ================= */}
      {status[activeSection] === 'error' ? (
        <Alert severity="error" action={
          <Button color="inherit" onClick={() => refreshSection(activeSection)}>{t('fileUploader.retry')}</Button>
        }>
          {t('library.loadError')}
        </Alert>
      ) : loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 10 }}>
          <CircularProgress size={40} sx={{ color: tabColorConfig.color }} />
        </Box>
      ) : (
        <>
          {/* ================= PLAYLISTS TAB VIEW ================= */}
          {activeTab === 0 && (
            <Stack spacing={4.5}>
              {/* Redesigned Featured Playlist Horizontal Showcase */}
              {featuredPlaylist && !term && (
                <Box>
                  <Typography variant="h6" sx={{ fontWeight: 900, mb: 2, letterSpacing: -0.5, opacity: 0.9 }}>
                    {t('library.featuredPlaylistTitle', 'Playlist nổi bật gần đây')}
                  </Typography>
                  <Paper
                    onClick={() => navigate(`/playlists/${featuredPlaylist._id}`)}
                    sx={{
                      p: 3,
                      borderRadius: '14px',
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
                      background: (theme) => theme.palette.mode === 'dark'
                        ? 'linear-gradient(135deg, rgba(108, 99, 255, 0.08) 0%, rgba(255, 255, 255, 0.01) 100%)'
                        : 'linear-gradient(135deg, rgba(108, 99, 255, 0.08) 0%, rgba(255, 255, 255, 0.95) 100%)',
                      transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                      '&:hover': {
                        transform: 'translateY(-4px)',
                        boxShadow: '0 16px 40px rgba(108,99,255,0.08)',
                        borderColor: '#6c63ff',
                      },
                    }}
                  >
                    <Grid container spacing={3} alignItems="center">
                      <Grid size={{ xs: 12, sm: 3, md: 2 }}>
                        <Box sx={{ width: '100%', aspectRatio: '1/1', borderRadius: '18px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,0.12)' }}>
                          {featuredPlaylist.coverImage && featuredPlaylist.coverImage.trim() !== '' ? (
                            <Box component="img" src={featuredPlaylist.coverImage} alt={featuredPlaylist.name} sx={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <Box sx={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)', color: '#fff' }}>
                              <Typography variant="h4" sx={{ fontWeight: 900 }}>{(featuredPlaylist.name || 'P').charAt(0).toUpperCase()}</Typography>
                            </Box>
                          )}
                        </Box>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 6, md: 8 }} sx={{ minWidth: 0 }}>
                        <Stack spacing={1} alignItems="flex-start">
                          <Box sx={{ bgcolor: 'rgba(108,99,255,0.12)', color: '#6c63ff', px: 1.5, py: 0.5, borderRadius: '20px', fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {t('library.featuredPlaylistBadge', 'Đại diện thư viện')}
                          </Box>
                          <Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: -1, fontSize: { xs: '1.5rem', sm: '1.75rem', md: '2rem' } }}>
                            {featuredPlaylist.name}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 550, fontSize: '0.95rem', lineClamp: 2, WebkitLineClamp: 2, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                            {featuredPlaylist.description || t('library.noPlaylistDesc', 'Không có mô tả cho playlist này.')}
                          </Typography>
                          <Typography variant="caption" sx={{ fontWeight: 800, color: 'primary.main', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                            {t('library.songsCount', { count: featuredPlaylist.songs?.length || 0, defaultValue: `${featuredPlaylist.songs?.length || 0} bài hát` })}
                          </Typography>
                        </Stack>
                      </Grid>
                      <Grid size={{ xs: 12, sm: 3, md: 2 }} sx={{ display: 'flex', flexDirection: 'column', alignItems: { xs: 'stretch', sm: 'flex-end' }, gap: 1.5 }}>
                        <Button
                          variant="contained"
                          startIcon={<PlayIcon />}
                          onClick={(e) => handlePlaySinglePlaylist(e, featuredPlaylist)}
                          sx={{
                            borderRadius: '16px',
                            py: 1.25,
                            px: 3,
                            width: '100%',
                            fontSize: '0.9rem',
                            fontWeight: 800,
                            background: 'linear-gradient(135deg, #6c63ff 0%, #00bcd4 100%)',
                            boxShadow: '0 6px 20px rgba(108,99,255,0.3)',
                          }}
                        >
                          {t('library.playPlaylistBtn', 'Phát playlist')}
                        </Button>
                        <Stack direction="row" spacing={1} sx={{ width: '100%' }}>
                          <Button
                            variant="outlined"
                            fullWidth
                            startIcon={<EditIcon sx={{ fontSize: 16 }} />}
                            onClick={(e) => { e.stopPropagation(); handleOpenPlaylistDialog(featuredPlaylist); }}
                            sx={{ borderRadius: '12px', py: 1, borderColor: 'divider', color: 'text.secondary' }}
                          >
                            {t('library.editBtn', 'Sửa')}
                          </Button>
                          <Button
                            variant="outlined"
                            fullWidth
                            color="error"
                            startIcon={<DeleteIcon sx={{ fontSize: 16 }} />}
                            onClick={(e) => handleDeletePlaylistClick(e, featuredPlaylist)}
                            sx={{ borderRadius: '12px', py: 1, borderColor: 'divider' }}
                          >
                            {t('library.deleteBtn', 'Xóa')}
                          </Button>
                        </Stack>
                      </Grid>
                    </Grid>
                  </Paper>
                </Box>
              )}

              {/* Proportional Grid Playlists (All cards must have identical sizes/heights) */}
              <Box>
                <Typography variant="h6" sx={{ fontWeight: 900, mb: 2.5, letterSpacing: -0.5, opacity: 0.9 }}>
                  {t('library.allPlaylistsTitle', 'Tất cả danh sách phát')}
                </Typography>
                <Grid container spacing={3.5}>
                  {/* Card đặc biệt tạo playlist (Strictly matches playlist card sizes) */}
                  <Grid size={{ xs: 6, sm: 4, md: 3, lg: 2 }} sx={{ display: 'flex', flexDirection: 'column' }}>
                    <Paper
                      onClick={() => handleOpenPlaylistDialog()}
                      sx={{
                        p: 2.25,
                        borderRadius: '14px',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        flexGrow: 1,
                        position: 'relative',
                        overflow: 'hidden',
                        border: '1px solid',
                        borderColor: 'divider',
                        backgroundColor: 'transparent',
                        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
                        '&:hover': {
                          borderColor: 'primary.main',
                          backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(108,99,255,0.03)' : 'rgba(108,99,255,0.01)',
                          transform: 'translateY(-6px)',
                          '& .add-icon-container': {
                            transform: 'rotate(90deg) scale(1.1)',
                            backgroundColor: 'rgba(108,99,255,0.15)',
                          },
                        },
                      }}
                    >
                      {/* Placeholder cover art */}
                      <Box sx={{ width: '100%', aspectRatio: '1/1', borderRadius: '12px', overflow: 'hidden', position: 'relative', mb: 2, flexShrink: 0 }}>
                        <Box
                          sx={{
                            width: '100%',
                            height: '100%',
                            border: '2px dashed',
                            borderColor: 'divider',
                            backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.02)',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          <Box
                            className="add-icon-container"
                            sx={{
                              width: 58,
                              height: 58,
                              borderRadius: '50%',
                              backgroundColor: 'rgba(108,99,255,0.06)',
                              display: 'grid',
                              placeItems: 'center',
                              color: '#6c63ff',
                              transition: 'all 0.4s cubic-bezier(0.16, 1, 0.3, 1)',
                            }}
                          >
                            <AddIcon sx={{ fontSize: 30 }} />
                          </Box>
                        </Box>
                      </Box>
                      {/* Name & description (same structure as playlists) */}
                      <Box sx={{ px: 0.5, display: 'flex', flexDirection: 'column', flexGrow: 1 }}>
                        <Typography variant="body1" sx={{ fontWeight: 800, color: 'primary.main' }} noWrap>
                          {t('library.createNewPlaylistCardTitle', 'Tạo playlist mới')}
                        </Typography>
                        <Typography variant="caption" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '18px', fontWeight: 550, mt: 0.25 }}>
                          {t('library.createNewPlaylistCardDesc', 'Tạo danh sách phát cá nhân')}
                        </Typography>
                        <Typography variant="caption" sx={{ display: 'block', mt: 'auto', pt: 1, fontWeight: 800, color: 'text.secondary' }}>
                          {t('library.songsCount', { count: 0, defaultValue: '0 bài hát' })}
                        </Typography>
                      </Box>
                    </Paper>
                  </Grid>

                  {/* Grid Playlists */}
                  {(term ? filteredPlaylists : otherPlaylists).map((playlist) => (
                    <Grid size={{ xs: 6, sm: 4, md: 3, lg: 2 }} key={playlist._id} sx={{ display: 'flex', flexDirection: 'column' }}>
                      <ClientPlaylistCard
                        playlist={playlist}
                        onClick={() => navigate(`/playlists/${playlist._id}`)}
                        onPlay={(e) => handlePlaySinglePlaylist(e, playlist)}
                        onEdit={() => handleOpenPlaylistDialog(playlist)}
                        onDelete={event => handleDeletePlaylistClick(event, playlist)}
                        showPrivacyBadge={true}
                      />
                    </Grid>
                  ))}
                </Grid>
                {term && !filteredPlaylists.length && (
                  <Typography color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
                    {t('records.noLists')}
                  </Typography>
                )}
              </Box>
            </Stack>
          )}

          {/* ================= ASYMMETRIC SONGS VIEW LAYOUT (TAB 1, 2, 3) ================= */}
          {[1, 2, 3].includes(activeTab) && (
            <Grid container spacing={4}>
              {/* Left Sticky Panel */}
              <Grid size={{ xs: 12, md: 4, lg: 3.5 }}>
                <Box sx={{ position: { md: 'sticky' }, top: 88, zIndex: 5 }}>
                  <Paper
                    sx={{
                      p: 4,
                      borderRadius: '16px',
                      border: '1px solid',
                      borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)',
                      background: (theme) => theme.palette.mode === 'dark'
                        ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.02) 0%, rgba(255, 255, 255, 0.005) 100%)'
                        : 'linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(245,247,250,0.8) 100%)',
                      backdropFilter: 'blur(20px)',
                      boxShadow: `0 15px 35px -10px ${tabColorConfig.color}20`,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    <Box
                      sx={{
                        width: '100%',
                        maxWidth: 240,
                        aspectRatio: '1/1',
                        borderRadius: '14px',
                        overflow: 'hidden',
                        mb: 3,
                        boxShadow: `0 12px 30px ${tabColorConfig.color}35`,
                        background: tabColorConfig.bg,
                        display: 'grid',
                        placeItems: 'center',
                        color: '#fff',
                        position: 'relative',
                      }}
                    >
                      {songWithCover && songWithCover.imageUrl !== failedCoverUrl ? (
                        <Box
                          component="img"
                          src={songWithCover.imageUrl}
                          alt="Cover"
                          onError={() => setFailedCoverUrl(songWithCover.imageUrl)}
                          sx={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <MusicIcon sx={{ fontSize: 80 }} />
                      )}
                    </Box>

                    <Typography variant="h4" sx={{ fontWeight: 900, letterSpacing: -0.5, mb: 0.5 }}>
                      {tabColorConfig.label}
                    </Typography>
                    <Typography variant="body1" color="text.secondary" sx={{ fontWeight: 800, mb: 3 }}>
                      {t('library.songsCount', { count: activeSongsList.length, defaultValue: `${activeSongsList.length} bài hát` })}
                    </Typography>

                    {/* Equalizer animation */}
                    {activeSongsList.length > 0 && (
                      <Box sx={{ display: 'flex', alignItems: 'flex-end', height: 40, justifyContent: 'center', mb: 4 }}>
                        <div className="eq-bar eq-bar-1" style={{ backgroundColor: tabColorConfig.color }} />
                        <div className="eq-bar eq-bar-2" style={{ backgroundColor: tabColorConfig.color }} />
                        <div className="eq-bar eq-bar-3" style={{ backgroundColor: tabColorConfig.color }} />
                        <div className="eq-bar eq-bar-4" style={{ backgroundColor: tabColorConfig.color }} />
                      </Box>
                    )}

                    {/* Large buttons */}
                    <Stack spacing={1.5} sx={{ width: '100%' }}>
                      <Button
                        variant="contained"
                        startIcon={<PlayIcon sx={{ fontSize: 24 }} />}
                        onClick={() => handlePlayAll(false)}
                        disabled={!activeSongsList.length}
                        sx={{
                          borderRadius: '20px',
                          py: 1.5,
                          fontSize: '0.95rem',
                          fontWeight: 800,
                          background: tabColorConfig.bg,
                          color: '#fff',
                          boxShadow: `0 8px 25px ${tabColorConfig.color}40`,
                          '&:hover': {
                            transform: 'translateY(-2px)',
                            boxShadow: `0 12px 30px ${tabColorConfig.color}60`,
                          },
                        }}
                      >
                        {t('library.playAllBtn', 'Phát tất cả')}
                      </Button>
                      <Button
                        variant="outlined"
                        startIcon={<ShuffleIcon />}
                        onClick={() => handlePlayAll(true)}
                        disabled={!activeSongsList.length}
                        sx={{
                          borderRadius: '20px',
                          py: 1.5,
                          fontSize: '0.95rem',
                          fontWeight: 800,
                          borderColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)',
                          color: 'text.primary',
                          '&:hover': {
                            borderColor: tabColorConfig.color,
                            backgroundColor: `${tabColorConfig.color}08`,
                          },
                        }}
                      >
                        {t('library.shuffleRandomBtn', 'Trộn bài ngẫu nhiên')}
                      </Button>
                    </Stack>
                  </Paper>
                </Box>
              </Grid>

              {/* Right Column Song Rows */}
              <Grid size={{ xs: 12, md: 8, lg: 8.5 }}>
                <Box sx={{ maxHeight: 600, overflowY: 'auto', pr: 1.5, pt: '6px', pb: '6px' }}>
                  {activeSongsList.map((song, idx) => (
                    <Box key={song._id} sx={{ mb: 1.5 }}>
                      <ClientSongItem
                        song={song}
                        index={idx + 1}
                        showDuration={true}
                        showFavoriteButton={activeTab !== 1}
                        sx={{ gap: { xs: 0.75, sm: 2 }, px: { xs: 0.5, sm: 1.25 }, '& .mf-song-actions': { gap: 0 } }}
                        isCurrent={currentSong?._id === song._id}
                        isPlaying={isPlaying}
                        onPlay={() => playSong(song, { queue: activeSongsList })}
                        onEdit={activeTab === 2 ? openEditUploadDialog : undefined}
                        onFavoriteChange={(targetSongId, isFav) => {
                          if (!isFav) {
                            setFavoriteSongs((prev) => prev.filter((s) => s._id !== targetSongId));
                          }
                        }}
                        moreMenuButtonSx={{
                          color: 'text.secondary',
                          backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                        }}
                        actions={
                          <>
                            {activeTab === 1 && (
                              <HeartFavoriteButton
                                checked={true}
                                onChange={(e) => handleRemoveFavoriteClick(e, song)}
                                size={30}
                                color="#ff4e7c"
                                title={t('library.removeFavoriteTooltip', 'Bỏ yêu thích')}
                              />
                            )}

                            {activeTab === 2 && (
                              <IconButton
                                size="small"
                                onClick={(e) => handleDeleteUploadedSongClick(e, song)}
                                sx={{
                                  color: '#ff4e7c',
                                  backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                                  '&:hover': { backgroundColor: 'rgba(255,78,124,0.1)' },
                                }}
                                title={t('library.deleteUploadedTooltip', 'Xóa bài hát đã tải lên')}
                              >
                                <DeleteIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            )}

                            {activeTab === 3 && (
                              <IconButton
                                size="small"
                                onClick={(e) => handleRemoveDownloadedClick(e, song)}
                                sx={{
                                  color: '#ff4e7c',
                                  backgroundColor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.02)',
                                  '&:hover': { backgroundColor: 'rgba(255,78,124,0.1)' },
                                }}
                                title={t('library.deleteDownloadHistoryTooltip', 'Xóa lịch sử tải')}
                              >
                                <DeleteIcon sx={{ fontSize: 16 }} />
                              </IconButton>
                            )}
                          </>
                        }
                      />
                    </Box>
                  ))}
                  {!activeSongsList.length && (
                    <Box sx={{ textAlign: 'center', py: 8, border: '1px dashed', borderColor: 'divider', borderRadius: '14px' }}>
                      <Typography color="text.secondary" fontWeight={500}>{t('library.noSongsFound', 'Không tìm thấy bài hát nào.')}</Typography>
                    </Box>
                  )}
                </Box>
              </Grid>
            </Grid>
          )}

          {/* ================= FOLLOWING ARTISTS TAB VIEW (TAB 4) ================= */}
          {activeTab === 4 && (
            <Box>
              <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                <Box>
                  <Typography variant="h5" sx={{ fontWeight: 900, letterSpacing: -0.5 }}>
                    {t('library.followingArtistsHeading', 'Nghệ sĩ bạn đang theo dõi')}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 550, mt: 0.5 }}>
                    {t('library.followingArtistsCount', {
                      count: followingArtists.filter((a) => a.isFollowing !== false).length,
                      defaultValue: `${followingArtists.filter((a) => a.isFollowing !== false).length} nghệ sĩ trong danh sách quan tâm của bạn`,
                    })}
                  </Typography>
                </Box>
              </Box>

              {filteredFollowing.length === 0 ? (
                <Paper
                  sx={{
                    py: 8,
                    px: 3,
                    textAlign: 'center',
                    borderRadius: '16px',
                    border: '1px dashed',
                    borderColor: 'divider',
                    bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.01)',
                  }}
                >
                  <Box
                    sx={{
                      width: 72,
                      height: 72,
                      borderRadius: '50%',
                      bgcolor: 'rgba(16, 185, 129, 0.1)',
                      color: '#10b981',
                      display: 'grid',
                      placeItems: 'center',
                      mx: 'auto',
                      mb: 2,
                    }}
                  >
                    <FollowingIcon sx={{ fontSize: 36 }} />
                  </Box>
                  <Typography variant="h6" fontWeight={800} gutterBottom>
                    {searchQuery ? t('library.noMatchingArtists', 'Không tìm thấy nghệ sĩ phù hợp') : t('library.noFollowingArtists', 'Bạn chưa theo dõi nghệ sĩ nào')}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 420, mx: 'auto', mb: 3 }}>
                    {searchQuery
                      ? t('library.tryDifferentSearch', 'Thử tìm kiếm với từ khóa khác hoặc xóa bộ lọc tìm kiếm.')
                      : t('library.discoverArtistsHint', 'Hãy khám phá các nghệ sĩ yêu thích và nhấn Theo dõi để cập nhật bài hát và hoạt động mới nhất!')}
                  </Typography>
                  {!searchQuery && (
                    <Button
                      variant="contained"
                      onClick={() => navigate('/client/discover')}
                      sx={{
                        borderRadius: '24px',
                        px: 3.5,
                        py: 1,
                        fontWeight: 800,
                        background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
                        color: '#fff',
                        boxShadow: '0 8px 20px rgba(16, 185, 129, 0.3)',
                      }}
                    >
                      {t('library.discoverArtistsBtn', 'Khám phá nghệ sĩ')}
                    </Button>
                  )}
                </Paper>
              ) : (
                <Grid container spacing={3}>
                  {filteredFollowing.map((artist) => {
                    const isFollowing = artist.isFollowing !== false;
                    return (
                      <Grid size={{ xs: 12, sm: 6, md: 4, lg: 3 }} key={artist._id}>
                        <Paper
                          onClick={() => navigate(getArtistPath(artist))}
                          sx={{
                            p: 3,
                            borderRadius: '18px',
                            cursor: 'pointer',
                            position: 'relative',
                            overflow: 'hidden',
                            border: '1px solid',
                            borderColor: (theme) => isFollowing
                              ? (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)')
                              : (theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)'),
                            background: (theme) => theme.palette.mode === 'dark'
                              ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.03) 0%, rgba(255, 255, 255, 0.01) 100%)'
                              : '#ffffff',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
                            transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            textAlign: 'center',
                            opacity: isFollowing ? 1 : 0.8,
                            '&:hover': {
                              transform: 'translateY(-6px)',
                              borderColor: isFollowing ? '#10b981' : 'divider',
                              boxShadow: isFollowing ? '0 16px 36px rgba(16, 185, 129, 0.15)' : '0 12px 28px rgba(0,0,0,0.08)',
                              opacity: 1,
                              '& .artist-avatar': {
                                transform: 'scale(1.06)',
                                boxShadow: isFollowing ? '0 10px 25px rgba(16, 185, 129, 0.35)' : '0 8px 16px rgba(0,0,0,0.15)',
                              },
                            },
                          }}
                        >
                          {/* Avatar */}
                          <Box
                            sx={{ position: 'relative', mb: 2, cursor: 'pointer' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(getArtistPath(artist));
                            }}
                          >
                            <Avatar
                              className="artist-avatar"
                              src={artist.avatar}
                              alt={artist.name}
                              sx={{
                                width: 104,
                                height: 104,
                                border: '3px solid',
                                borderColor: isFollowing ? '#10b981' : 'divider',
                                boxShadow: '0 8px 20px rgba(0,0,0,0.15)',
                                transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                                bgcolor: 'primary.main',
                                fontSize: '2rem',
                                fontWeight: 800,
                              }}
                            >
                              {artist.name?.charAt(0)?.toUpperCase()}
                            </Avatar>
                            {artist.isVerified && (
                              <Box
                                sx={{
                                  position: 'absolute',
                                  bottom: 2,
                                  right: 2,
                                  bgcolor: '#fff',
                                  borderRadius: '50%',
                                  display: 'flex',
                                  p: '2px',
                                  boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
                                }}
                              >
                                <VerifiedIcon sx={{ fontSize: 20, color: '#00bcd4' }} />
                              </Box>
                            )}
                          </Box>

                          {/* Name and Handle */}
                          <Typography
                            variant="h6"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(getArtistPath(artist));
                            }}
                            sx={{
                              fontWeight: 800,
                              letterSpacing: -0.3,
                              display: '-webkit-box',
                              WebkitLineClamp: 1,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              width: '100%',
                              cursor: 'pointer',
                              transition: 'color 0.2s ease',
                              '&:hover': {
                                color: '#10b981',
                                textDecoration: 'underline',
                              },
                            }}
                          >
                            {artist.name}
                          </Typography>

                          <Typography
                            variant="caption"
                            color="text.secondary"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(getArtistPath(artist));
                            }}
                            sx={{
                              fontWeight: 600,
                              mb: 1.5,
                              display: 'block',
                              letterSpacing: 0.2,
                              cursor: 'pointer',
                            }}
                          >
                            @{artist.slug || artist.name?.toLowerCase().replace(/\s+/g, '')}
                          </Typography>

                          {/* Stats Badges */}
                          <Stack direction="row" spacing={1} sx={{ mb: 2, flexWrap: 'wrap', justifyContent: 'center' }}>
                            <Chip
                              size="small"
                              label={t('library.artistFollowersChip', { count: Number(artist.followersCount || 0).toLocaleString('vi-VN'), defaultValue: `${Number(artist.followersCount || 0).toLocaleString('vi-VN')} theo dõi` })}
                              sx={{
                                fontWeight: 700,
                                fontSize: '0.72rem',
                                height: 24,
                                bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.08)',
                                color: '#10b981',
                              }}
                            />
                            {artist.songsCount !== undefined && (
                              <Chip
                                size="small"
                                label={t('library.songsCount', { count: artist.songsCount, defaultValue: `${artist.songsCount} bài hát` })}
                                sx={{
                                  fontWeight: 700,
                                  fontSize: '0.72rem',
                                  height: 24,
                                  bgcolor: (theme) => theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)',
                                }}
                              />
                            )}
                          </Stack>

                          {/* Bio preview if any */}
                          {artist.bio && (
                            <Typography
                              variant="caption"
                              color="text.secondary"
                              sx={{
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                mb: 2.5,
                                minHeight: 32,
                                lineHeight: 1.4,
                              }}
                            >
                              {artist.bio}
                            </Typography>
                          )}

                          {/* Action buttons */}
                          <Box sx={{ width: '100%', mt: 'auto', pt: 1 }}>
                            {isFollowing ? (
                              <Button
                                fullWidth
                                variant="outlined"
                                onClick={(e) => handleToggleFollowArtist(e, artist)}
                                startIcon={<CheckIcon sx={{ fontSize: 18 }} />}
                                sx={{
                                  borderRadius: '12px',
                                  py: 0.9,
                                  fontWeight: 800,
                                  fontSize: '0.82rem',
                                  borderColor: 'rgba(16, 185, 129, 0.4)',
                                  color: '#10b981',
                                  bgcolor: 'rgba(16, 185, 129, 0.06)',
                                  transition: 'all 0.2s ease',
                                  '&:hover': {
                                    borderColor: 'error.main',
                                    color: 'error.main',
                                    bgcolor: 'rgba(239, 68, 68, 0.08)',
                                    '& .MuiButton-startIcon': {
                                      display: 'none',
                                    },
                                    '&::after': {
                                      content: `"${t('library.unfollowBtn', 'Bỏ theo dõi')}"`,
                                    },
                                    '& span': {
                                      display: 'none',
                                    },
                                  },
                                }}
                              >
                                <span>{t('library.followingTitle', 'Đang theo dõi')}</span>
                              </Button>
                            ) : (
                              <Button
                                fullWidth
                                variant="contained"
                                onClick={(e) => handleToggleFollowArtist(e, artist)}
                                startIcon={<AddIcon sx={{ fontSize: 18 }} />}
                                sx={{
                                  borderRadius: '12px',
                                  py: 0.9,
                                  fontWeight: 800,
                                  fontSize: '0.82rem',
                                  background: 'linear-gradient(135deg, #10b981 0%, #06b6d4 100%)',
                                  color: '#fff',
                                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.3)',
                                  transition: 'all 0.2s ease',
                                  '&:hover': {
                                    background: 'linear-gradient(135deg, #059669 0%, #0891b2 100%)',
                                    boxShadow: '0 6px 18px rgba(16, 185, 129, 0.45)',
                                    transform: 'translateY(-1px)',
                                  },
                                }}
                              >
                                <span>{t('library.followBtn', 'Theo dõi')}</span>
                              </Button>
                            )}
                          </Box>
                        </Paper>
                      </Grid>
                    );
                  })}
                </Grid>
              )}
            </Box>
          )}
        </>
      )}

      {playlistEditor && (
        <PlaylistEditorDialog
          playlist={playlistEditor.playlist}
          onClose={() => setPlaylistEditor(null)}
          onSaved={() => refreshSection('playlists')}
        />
      )}

      {uploadEditor && (
        <UploadSongDialog
          song={uploadEditor.song}
          onClose={() => setUploadEditor(null)}
          onSaved={() => refreshSection('uploads')}
        />
      )}

      {/* ================= 6. DELETE CONFIRMATION DIALOG ================= */}
      <Dialog
        open={deleteConfirmOpen}
        onClose={() => setDeleteConfirmOpen(false)}
        PaperProps={{
          sx: { borderRadius: '20px', p: 1 }
        }}
      >
        <DialogTitle sx={{ fontWeight: 900 }}>{t('library.deletePlaylistDialogTitle', 'Xóa danh sách phát')}</DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
            {t('library.deletePlaylistConfirmMsg', {
              name: playlistToDelete?.name || '',
              defaultValue: `Bạn có chắc muốn xóa playlist "${playlistToDelete?.name}" không? Bài hát trong playlist sẽ không bị xóa và hành động này không thể hoàn tác.`,
            })}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleteConfirmOpen(false)} sx={{ borderRadius: '10px', color: 'text.secondary', fontWeight: 700 }}>
            {t('library.cancelBtn', 'Hủy')}
          </Button>
          <Button onClick={handleConfirmDeletePlaylist} color="error" variant="contained" sx={{ borderRadius: '10px', px: 2.5, fontWeight: 700 }}>
            {t('library.confirmDeleteBtn', 'Đồng ý xóa')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ================= 6b. DELETE SONG CONFIRMATION DIALOG ================= */}
      <Dialog
        open={songDeleteConfirmOpen}
        onClose={() => {
          setSongDeleteConfirmOpen(false);
          setSongToDelete(null);
          setSongDeleteType('');
        }}
        PaperProps={{
          sx: { borderRadius: '20px', p: 1 }
        }}
      >
        <DialogTitle sx={{ fontWeight: 900 }}>
          {songDeleteType === 'favorite' && t('library.unfavoriteDialogTitle', 'Bỏ yêu thích bài hát')}
          {songDeleteType === 'upload' && t('library.deleteUploadDialogTitle', 'Xóa bài hát đã tải lên')}
          {songDeleteType === 'download' && t('library.deleteDownloadDialogTitle', 'Xóa lịch sử tải xuống')}
        </DialogTitle>
        <DialogContent>
          <Typography variant="body1" sx={{ color: 'text.secondary', fontWeight: 500 }}>
            {songDeleteType === 'favorite' && (
              t('library.unfavoriteConfirmMsg', { title: songToDelete?.title || '', defaultValue: `Bạn có chắc muốn bỏ yêu thích bài hát "${songToDelete?.title}" không?` })
            )}
            {songDeleteType === 'upload' && (
              t('library.deleteUploadConfirmMsg', { title: songToDelete?.title || '', defaultValue: `Bạn có chắc muốn xóa bài hát "${songToDelete?.title}" khỏi danh sách tải lên không? Thao tác này sẽ xóa tệp vĩnh viễn trên máy chủ Cloudinary và giải phóng dung lượng bộ nhớ của bạn.` })
            )}
            {songDeleteType === 'download' && (
              t('library.deleteDownloadConfirmMsg', { title: songToDelete?.title || '', defaultValue: `Bạn có chắc muốn xóa bài hát "${songToDelete?.title}" khỏi lịch sử tải xuống không? Tệp đã lưu ngoại tuyến của bạn sẽ không bị ảnh hưởng.` })
            )}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => {
              setSongDeleteConfirmOpen(false);
              setSongToDelete(null);
              setSongDeleteType('');
            }}
            sx={{ borderRadius: '10px', color: 'text.secondary', fontWeight: 700 }}
          >
            {t('library.cancelBtn', 'Hủy')}
          </Button>
          <Button onClick={handleConfirmDeleteSong} color="error" variant="contained" sx={{ borderRadius: '10px', px: 2.5, fontWeight: 700 }}>
            {t('library.confirmDeleteBtn', 'Đồng ý xóa')}
          </Button>
        </DialogActions>
      </Dialog>

    </ClientLayout>
  );
}

export default ClientLibrary;
