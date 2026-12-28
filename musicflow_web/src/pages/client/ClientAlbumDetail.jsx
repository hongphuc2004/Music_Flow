import RecordTracks from '../../components/Layout/client/RecordTracks';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Alert, Stack } from '@mui/material';
import ClientLayout from '../../components/Layout/client/ClientLayout';
import { clientAlbumsApi } from '../../services/client.service';
import { getArtistPath } from '../../utils/shareUtil';
import { useLanguage } from '../../context/LanguageContext';

function ClientAlbumDetail() {
  const { albumId } = useParams();
  const { t } = useLanguage();

  const [album, setAlbum] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    let active = true;

    const fetchAlbum = async () => {
      try {
        setLoading(true);
        setError('');
        const res = await clientAlbumsApi.getById(albumId);
        if (!active) return;
        setAlbum(res.data?.data || null);
      } catch (err) {
        if (!active) return;
        setError(err.response?.data?.message || t('albums.loadAlbumError', 'Không thể tải thông tin album.'));
      } finally {
        if (active) setLoading(false);
      }
    };

    if (albumId) fetchAlbum();
    return () => {
      active = false;
    };
  }, [albumId, t]);

  const artists = album?.artists || [];
  return (
    <ClientLayout title={album?.title || t('albums.title')}>
      {error ? <Alert severity="error">{error}</Alert> : (
        <RecordTracks key={albumId} title={album?.title} album={album?.title} cover={album?.coverImage || album?.songs?.[0]?.imageUrl}
          kind={t('albums.title')} back="/albums" songs={album?.songs || []} loading={loading} empty={t('albums.emptyAlbum')}
          byline={artists.length ? (
            <Stack direction="row" flexWrap="wrap" gap={1.5} sx={{ '& a': { color: 'inherit', textDecoration: 'none' }, '& a:hover': { textDecoration: 'underline' } }}>
              {artists.map(artist => <Link key={artist._id || artist.name} to={getArtistPath(artist)}>{artist.name}</Link>)}
            </Stack>
          ) : t('albums.variousArtists')} />
      )}
    </ClientLayout>
  );
}

export default ClientAlbumDetail;
