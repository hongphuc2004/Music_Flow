import { Drawer, Box, Stack, Typography, IconButton, Button } from '@mui/material';
import {
  CloseRounded as CloseIcon,
  QueueMusicRounded as QueueMusicIcon,
} from '@mui/icons-material';
import { useClientPlayer } from './ClientPlayerProvider';
import QueueTracks from './QueueTracks';
import { useLanguage } from '../../context/LanguageContext';

function ClientQueueDrawer({ open, onClose, fallbackQueue = [] }) {
  const { t } = useLanguage();
  const { currentSong, queue, isPlaying, playSong, radio, selectRadio } = useClientPlayer();

  const displayQueue = Array.isArray(queue) && queue.length > 0 ? queue : (Array.isArray(fallbackQueue) ? fallbackQueue : []);

  const handlePlaySong = (song) => {
    playSong(song, { queue: displayQueue });
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 400 },
          background: 'linear-gradient(180deg, #0f172a 0%, #080d1a 100%)',
          boxShadow: '-8px 0 30px rgba(0, 0, 0, 0.5)',
          borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          zIndex: 1200, // standard MUI Drawer z-index (lies below dialogs but above player bar 1150)
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          p: 2,
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          background: 'rgba(255, 255, 255, 0.01)',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={1} alignItems="center">
            <QueueMusicIcon sx={{ color: '#14b8a6' }} />
            <Typography variant="h6" fontWeight={700} color="#fff">
              {t('queue.title', { defaultValue: 'Danh sách phát ({{count}})', count: displayQueue.length })}
            </Typography>
          </Stack>
          <IconButton onClick={onClose} sx={{ color: 'rgba(255, 255, 255, 0.6)' }}>
            <CloseIcon />
          </IconButton>
        </Stack>
      </Box>

      {radio?.enabled && (
        <Button onClick={() => selectRadio(radio.id, false)} sx={{ textTransform: 'none' }}>
          {t('aiMood.stopRadio')}
        </Button>
      )}

      {/* Queue List */}
      <Box
        sx={{
          flexGrow: 1,
          p: 2,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
          '&::-webkit-scrollbar': { width: 5 },
          '&::-webkit-scrollbar-track': { bgcolor: 'transparent' },
          '&::-webkit-scrollbar-thumb': { bgcolor: 'rgba(255, 255, 255, 0.12)', borderRadius: 10 },
        }}
      >
        <QueueTracks songs={displayQueue} currentSong={currentSong} isPlaying={isPlaying} onSelect={handlePlaySong} />
      </Box>
    </Drawer>
  );
}

export default ClientQueueDrawer;
