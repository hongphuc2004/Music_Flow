import RecordTracks from '../../components/Layout/client/RecordTracks';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Alert } from '@mui/material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientPlaylistsApi } from '../../services/client.service';
import { useLanguage } from '../../context/LanguageContext';

function ClientCollection() {
  const { t } = useLanguage();
  const { collectionId } = useParams();

  const [playlist, setPlaylist] = useState(null);
  const [songs, setSongs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    let active = true;
    const fetchPlaylist = async () => {
      try {
        setLoading(true);
        setError('');

        const response = await clientPlaylistsApi.getSystemById(collectionId);
        if (!active) return;
        const playlistData = response.data?.playlist || null;
        setPlaylist(playlistData);
        setSongs(Array.isArray(playlistData?.songs) ? playlistData.songs : []);
      } catch (err) {
        if (active) setError(err.response?.data?.message || t('collection.loadError', 'Không thể tải dữ liệu bộ sưu tập.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    if (collectionId) fetchPlaylist();
    return () => { active = false; };
  }, [collectionId, t]);

  return (
    <ClientLayout title={playlist?.name || t('collection.title')}>
      {error ? <Alert severity="error">{error}</Alert> : (
        <RecordTracks key={collectionId} title={playlist?.name || t('collection.untitled')} kind={t('collection.badge')}
          cover={playlist?.coverImage || songs[0]?.imageUrl} byline={playlist?.createdBy?.name || 'MusicFlow'}
          description={playlist?.description} songs={songs} loading={loading} empty={t('collection.empty')} />
      )}
    </ClientLayout>
  );
}

export default ClientCollection;
