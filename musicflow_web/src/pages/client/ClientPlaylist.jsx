import RecordTracks from '../../components/Layout/client/RecordTracks';
import { useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Alert, Avatar, Box, Button, Stack, Typography } from '@mui/material';
import { PersonAddRounded as FollowIcon, PersonRemoveRounded as UnfollowIcon } from '@mui/icons-material';
import useClientSession from '../../hooks/useClientSession';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientPlaylistsApi, clientArtistApi, clientSongsApi } from '../../services/client.service';
import useAppToast from '../../components/common/js/useAppToast';
import { getArtistPath, toZingArtistSlug } from '../../utils/shareUtil';
import { useLanguage } from '../../context/LanguageContext';

function formatNumber(num) {
  if (!num && num !== 0) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return Number(num).toLocaleString('vi-VN');
}

function ClientPlaylist() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const { playlistId } = useParams();
  const { showToast } = useAppToast();

  const [playlist, setPlaylist] = useState(null);
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Participating artists follow state
  const [followMap, setFollowMap] = useState({});
  const [artistFollowers, setArtistFollowers] = useState({});

  const isLoggedIn = Boolean(localStorage.getItem('role')) || Boolean(localStorage.getItem('accessToken')) || Boolean(localStorage.getItem('userId'));

  const openLoginModal = () => {
    const nextParams = new URLSearchParams(location.search);
    nextParams.set('auth', 'login');
    navigate(`${location.pathname}?${nextParams.toString()}`);
  };

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    let isMounted = true;

    const fetchPlaylistData = async () => {
      try {
        setLoading(true);
        setError('');

        if (!playlistId) return;

        // Check if this is an automated Artist Collection (e.g. artist-{artistSlugOrId}-{collectionType})
        const isArtistCol = playlistId.startsWith('artist-') || /-(best_songs|top_hits|recent_releases|all_songs)$/.test(playlistId);

        if (isArtistCol) {
          let aId = '';
          let colType = 'best_songs';

          const colMatch = playlistId.match(/^(?:artist-)?(.+)-(best_songs|top_hits|recent_releases|all_songs)$/);
          if (colMatch) {
            aId = colMatch[1];
            colType = colMatch[2];
          } else {
            const raw = playlistId.replace(/^artist-/, '');
            const lastDash = raw.lastIndexOf('-');
            if (lastDash > 0) {
              aId = raw.slice(0, lastDash);
              colType = raw.slice(lastDash + 1);
            } else {
              aId = raw;
            }
          }

          const [profRes, sRes] = await Promise.allSettled([
            clientArtistApi.getProfile(aId),
            clientSongsApi.search({ artistId: aId }),
          ]);

          if (!isMounted) return;

          const artist = profRes.status === 'fulfilled' && profRes.value?.data?.artist ? profRes.value.data.artist : {};
          const allSongs = sRes.status === 'fulfilled' && Array.isArray(sRes.value?.data) ? sRes.value.data : (artist.songs || []);

          // Canonicalize address bar URL to clean artist slug (e.g. /playlists/artist-MIN-best_songs)
          const cleanSlug = artist.slug || (artist.name ? toZingArtistSlug(artist.name) : '');
          if (cleanSlug) {
            const targetUrl = `/playlists/artist-${cleanSlug}-${colType}`;
            if (location.pathname !== targetUrl) {
              navigate(`${targetUrl}${location.search}`, { replace: true });
            }
          }

          let targetSongs = allSongs;
          const artistLabel = artist.name || t('playlist.artistFallback', 'Nghệ Sĩ');
          const artistLowerLabel = artist.name || t('playlist.artistLowerFallback', 'nghệ sĩ');
          let title = t('playlist.collectionTitle', { name: artistLabel, defaultValue: `Tuyển Tập ${artistLabel}` });
          let desc = t('playlist.collectionDesc', { name: artistLowerLabel, defaultValue: `Tuyển tập các ca khúc chọn lọc của ${artistLowerLabel}` });

          if (colType === 'best_songs') {
            const sorted = [...allSongs].sort((a, b) => ((b.playCount || 0) * 1.5 + (b.likeCount || 0) * 2) - ((a.playCount || 0) * 1.5 + (a.likeCount || 0) * 2));
            targetSongs = sorted.slice(0, 10);
            title = t('playlist.bestSongsTitle', { name: artistLabel, defaultValue: `Những Bài Hát Hay Nhất Của ${artistLabel}` });
            desc = t('playlist.bestSongsDesc', { name: artistLowerLabel, defaultValue: `Tuyển tập các ca khúc đỉnh nhất và được yêu thích nhất của ${artistLowerLabel}` });
          } else if (colType === 'top_hits') {
            const sorted = [...allSongs].sort((a, b) => (b.playCount || 0) - (a.playCount || 0));
            targetSongs = sorted.slice(0, 10);
            title = t('playlist.topHitsTitle', { name: artistLabel, defaultValue: `Top Hits ${artistLabel}` });
            desc = t('playlist.topHitsDesc', { name: artistLowerLabel, defaultValue: `Tuyển tập các ca khúc có lượt nghe nhiều nhất của ${artistLowerLabel}` });
          } else if (colType === 'recent_releases') {
            const sorted = [...allSongs].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
            targetSongs = sorted.slice(0, 10);
            title = t('playlist.recentTitle', 'Tuyển Tập Ca Khúc Mới Nhất');
            desc = t('playlist.recentDesc', { name: artistLowerLabel, defaultValue: `Phát hành gần đây của ${artistLowerLabel}` });
          } else {
            title = t('playlist.allSongsTitle', { name: artistLabel, defaultValue: `Trọn Bộ Tuyển Tập ${artistLabel}` });
            desc = t('playlist.allSongsDesc', { count: allSongs.length, name: artistLowerLabel, defaultValue: `Toàn bộ ${allSongs.length} tác phẩm của ${artistLowerLabel} trên MusicFlow` });
          }

          const playlistData = {
            _id: cleanSlug ? `artist-${cleanSlug}-${colType}` : playlistId,
            name: title,
            description: desc,
            coverImage: targetSongs[0]?.imageUrl || artist.avatar || '',
            createdBy: { name: t('playlist.curatedByDefault', 'MusicFlow Tuyển Tập') },
            songs: targetSongs,
            isArtistCollection: true,
            isBestOf: colType === 'best_songs',
            artist,
          };

          setPlaylist(playlistData);
          setSongs(targetSongs);
        } else {
          // Standard User / System Playlist from DB
          const response = isLoggedIn
            ? await clientPlaylistsApi.getById(playlistId)
            : await clientPlaylistsApi.getSystemById(playlistId);

          if (!isMounted) return;

          const playlistData = response.data?.playlist || null;
          setPlaylist(playlistData);
          setSongs(Array.isArray(playlistData?.songs) ? playlistData.songs : []);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.response?.data?.message || t('playlist.loadError', 'Không thể tải dữ liệu tuyển tập/playlist.'));
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchPlaylistData();

    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlistId, isLoggedIn]);

  // Extract all participating artists across all songs in this playlist
  const participatingArtists = useMemo(() => {
    const map = new Map();
    songs.forEach((song) => {
      if (Array.isArray(song.artists)) {
        song.artists.forEach((artist) => {
          if (artist && (artist._id || artist.id)) {
            const id = String(artist._id || artist.id);
            if (!map.has(id)) {
              map.set(id, {
                _id: id,
                name: artist.name || t('playlist.artistFallback', 'Nghệ sĩ'),
                slug: artist.slug || (artist.name ? toZingArtistSlug(artist.name) : ''),
                avatar: artist.avatar || '',
                followers: artist.followersCount || artist.followers || 0,
              });
            }
          }
        });
      }
    });
    return Array.from(map.values());
  }, [songs, t]);

  // Fetch follow status for participating artists
  useEffect(() => {
    const artistIds = participatingArtists.map((a) => a._id);
    if (!artistIds.length) return;

    const initialFollowers = {};
    participatingArtists.forEach((a) => {
      initialFollowers[a._id] = a.followers;
    });
    setArtistFollowers(initialFollowers);

    if (isLoggedIn) {
      clientArtistApi
        .getBatchFollowStatus(artistIds)
        .then((res) => {
          if (res.data?.followStatusMap) {
            setFollowMap(res.data.followStatusMap);
          }
        })
        .catch(() => {});
    }
  }, [participatingArtists, isLoggedIn]);

  const handleToggleFollowArtist = async (artist) => {
    if (!isLoggedIn) {
      showToast({
        message: t('playlist.loginToFollow', 'Vui lòng đăng nhập để quan tâm nghệ sĩ này.'),
        severity: 'warning',
      });
      openLoginModal();
      return;
    }

    try {
      const res = await clientArtistApi.toggleFollow(artist._id);
      if (res?.data?.success) {
        const isNowFollowing = res.data.isFollowing;
        setFollowMap((prev) => ({ ...prev, [artist._id]: isNowFollowing }));
        if (typeof res.data.followers === 'number') {
          setArtistFollowers((prev) => ({ ...prev, [artist._id]: res.data.followers }));
        } else {
          setArtistFollowers((prev) => ({
            ...prev,
            [artist._id]: Math.max(0, (prev[artist._id] || 0) + (isNowFollowing ? 1 : -1)),
          }));
        }
        showToast({
          message: isNowFollowing
            ? t('playlist.followedToast', { name: artist.name, defaultValue: `Đã quan tâm ${artist.name}` })
            : t('playlist.unfollowedToast', { name: artist.name, defaultValue: `Đã bỏ quan tâm ${artist.name}` }),
          severity: 'success',
        });
      }
    } catch {
      showToast({
        message: t('playlist.followError', 'Không thể cập nhật trạng thái quan tâm. Vui lòng thử lại.'),
        severity: 'error',
      });
    }
  };

  const { userId } = useClientSession();
  const owner = playlist?.userId || playlist?.createdBy;
  const canEdit = !playlist?.isArtistCollection && userId && String(owner?._id || owner) === userId;

  const handleRemoveSongFromPlaylist = async (songToRemove) => {
    const sId = songToRemove?._id || songToRemove?.id;
    if (!sId || !playlistId || playlist?.isArtistCollection) return;

    try {
      await clientPlaylistsApi.removeSong(playlistId, sId);
      setSongs((prev) => prev.filter((s) => (s._id || s.id) !== sId));
      showToast({
        severity: 'success',
        message: t('playlist.removedSongToast', {
          title: songToRemove.title || t('playlist.thisSong', 'này'),
          defaultValue: `Đã xóa bài hát "${songToRemove.title || 'này'}" khỏi playlist.`,
        }),
      });
    } catch (err) {
      showToast({
        severity: 'error',
        message: err.response?.data?.message || t('playlist.removeSongError', 'Có lỗi xảy ra khi xóa bài hát.'),
      });
    }
  };

  return (
    <ClientLayout title={playlist?.name || t('playlist.title', 'Chi tiết Tuyển tập')}>
      {error && <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>{error}</Alert>}

      <Stack spacing={4}>
        {!error && <RecordTracks key={playlistId} songs={songs} loading={loading}
          kind={playlist?.isArtistCollection ? t('playlist.collectionBadge') : 'Playlist'}
          title={playlist?.name || t('playlist.defaultName')} description={playlist?.description}
          cover={(playlist?.isBestOf && playlist?.artist?.avatar) || playlist?.coverImage || songs[0]?.imageUrl}
          byline={playlist?.artist?.name || owner?.name || t('playlist.curatedByDefault')}
          empty={t('playlist.empty')} onRemove={canEdit ? handleRemoveSongFromPlaylist : undefined} />}
        {!loading && !error && participatingArtists.length > 0 && (
          <Box sx={{ width: '100%', pt: 2 }}>
            <Typography
              variant="h5"
              sx={{
                fontWeight: 800,
                letterSpacing: '-0.3px',
                fontSize: { xs: 20, sm: 22 },
                mb: 3,
              }}
            >
              {t('playlist.participatingArtists', 'Nghệ Sĩ Tham Gia')}
            </Typography>

            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: 'repeat(2, 1fr)',
                  sm: 'repeat(3, 1fr)',
                  md: 'repeat(5, 1fr)',
                },
                gap: 3,
                width: '100%',
              }}
            >
              {participatingArtists.map((art) => {
                const isFollowing = !!followMap[art._id];
                const followers = artistFollowers[art._id] ?? art.followers;

                return (
                  <Box
                    key={art._id}
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      textAlign: 'center',
                    }}
                  >
                    {/* Circular Avatar exactly matching ZingMP3 screenshot */}
                    <Avatar
                      src={art.avatar}
                      alt={art.name}
                      onClick={() => navigate(getArtistPath(art))}
                      sx={{
                        width: { xs: 110, sm: 125, md: 135 },
                        height: { xs: 110, sm: 125, md: 135 },
                        cursor: 'pointer',
                        mb: 1.5,
                        boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
                        border: '2px solid transparent',
                        transition: 'all 0.25s ease',
                        '&:hover': {
                          transform: 'scale(1.05)',
                          borderColor: 'primary.main',
                        },
                      }}
                    >
                      {art.name.charAt(0)}
                    </Avatar>

                    {/* Artist Name */}
                    <Typography
                      variant="subtitle1"
                      fontWeight={750}
                      noWrap
                      onClick={() => navigate(getArtistPath(art))}
                      sx={{
                        cursor: 'pointer',
                        maxWidth: '100%',
                        fontSize: 14.5,
                        lineHeight: 1.3,
                        '&:hover': { color: 'primary.main' },
                      }}
                    >
                      {art.name}
                    </Typography>

                    {/* Follower Count */}
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={500}
                      sx={{ mt: 0.25, mb: 1.5, display: 'block' }}
                    >
                      {t('playlist.followersCount', { count: formatNumber(followers), defaultValue: `${formatNumber(followers)} quan tâm` })}
                    </Typography>

                    {/* Pill Follow Button */}
                    <Button
                      variant={isFollowing ? 'outlined' : 'contained'}
                      size="small"
                      onClick={() => handleToggleFollowArtist(art)}
                      startIcon={
                        isFollowing ? (
                          <UnfollowIcon sx={{ fontSize: 15 }} />
                        ) : (
                          <FollowIcon sx={{ fontSize: 15 }} />
                        )
                      }
                      sx={{
                        borderRadius: '9999px',
                        px: 2,
                        py: 0.6,
                        fontSize: 11,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: 0.5,
                        bgcolor: isFollowing
                          ? 'background.paper'
                          : (theme) =>
                              theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)',
                        color: isFollowing ? 'text.secondary' : 'text.primary',
                        borderColor: isFollowing ? 'divider' : 'transparent',
                        '&:hover': {
                          borderColor: 'primary.main',
                          color: 'primary.main',
                          bgcolor: isFollowing ? 'action.hover' : 'rgba(108,99,255,0.12)',
                        },
                      }}
                    >
                      {isFollowing ? t('playlist.followingBtn', 'ĐÃ QUAN TÂM') : t('playlist.followBtn', 'QUAN TÂM')}
                    </Button>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}
      </Stack>
    </ClientLayout>
  );
}

export default ClientPlaylist;
