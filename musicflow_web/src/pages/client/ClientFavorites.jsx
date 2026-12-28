import RecordTracks from '../../components/Layout/client/RecordTracks';
import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import useClientSession from '../../hooks/useClientSession';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientFavoritesApi } from '../../services/client.service';
import HeartFavoriteButton from '../../components/common/ui/client/HeartFavoriteButton';
import { useLanguage } from '../../context/LanguageContext';

function ClientFavorites() {
  const { t } = useLanguage();
  const [favorites, setFavorites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchFavorites = async () => {
    try {
      setLoading(true);
      setError('');
      const response = await clientFavoritesApi.getAll();
      setFavorites(response.data?.favorites || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể tải danh sách yêu thích.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFavorites();
  }, []);

  useEffect(() => {
    const handleFavoriteChanged = (e) => {
      const { songId, isFavorite } = e.detail || {};
      if (!songId) return;
      if (!isFavorite) {
        setFavorites((prev) => prev.filter((song) => song._id !== songId));
      } else {
        fetchFavorites();
      }
    };

    window.addEventListener('musicflow-favorite-changed', handleFavoriteChanged);
    return () => {
      window.removeEventListener('musicflow-favorite-changed', handleFavoriteChanged);
    };
  }, []);

  const handleRemove = async (songId) => {
    try {
      await clientFavoritesApi.remove(songId);
      setFavorites((prev) => prev.filter((song) => song._id !== songId));
      window.dispatchEvent(
        new CustomEvent('musicflow-favorite-changed', {
          detail: { songId, isFavorite: false },
        })
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Không thể xóa bài hát khỏi yêu thích.');
    }
  };

  const { userName } = useClientSession();
  return (
    <ClientLayout title={t('nav.favorites')}>
      {error && <Alert severity="error">{error}</Alert>}
      <RecordTracks favorite kind={t('library.title')} title={t('library.favoriteSongs')} byline={userName}
        songs={favorites} loading={loading} empty={t('favorites.empty')}
        actions={song => <HeartFavoriteButton checked size={34} color="#ff4e7c" title={t('favorites.removeTooltip')}
          onChange={event => { event.stopPropagation(); handleRemove(song._id); }} />} />
    </ClientLayout>
  );
}

export default ClientFavorites;
