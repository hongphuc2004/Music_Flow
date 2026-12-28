import { Box, CircularProgress, LinearProgress, Stack, Typography } from '@mui/material';
import { CheckCircleRounded, RadioButtonUncheckedRounded } from '@mui/icons-material';
import { useLanguage } from '../../context/LanguageContext';

export default function SyncProgress({ job, transcribing }) {
  const { t } = useLanguage();
  const text = key => t('artistPortal.lyricsDialog.' + key);
  const percent = Math.min(100, Math.max(0, job?.progressPercent ?? 0));
  const stages = [
    ['PENDING', 'queued'],
    ['STARTING DOWNLOADING PREPROCESSING', 'prepare'],
    transcribing ? ['TRANSCRIBING', 'recognize'] : ['SEPARATING ALIGNING', 'align'],
    [transcribing ? 'ALIGNING POSTPROCESSING' : 'POSTPROCESSING', 'refine'],
    ['FINALIZING COMPLETED', 'finishSync'],
  ];
  const stage = job?.stage || (job?.status === 'pending' || !percent ? 'PENDING' : 'STARTING');
  const current = Math.max(0, stages.findIndex(([keys]) => keys.split(' ').includes(stage)));
  const delayed = current === 0 && job?.checkedAt - Date.parse(job?.createdAt) > 60000;
  return (
    <Box sx={{ pt: 2.5 }}>
      <Stack direction="row" alignItems="center" gap={2} justifyContent="space-between" aria-live="polite">
        <Typography fontSize={14} fontWeight={700}>{job?.progressMessage || text(stages[current][1])}</Typography>
        <Typography fontWeight={800} fontSize={24} color="#67e8f9">{percent}%</Typography>
      </Stack>
      <LinearProgress aria-label={text(stages[current][1])} variant="determinate" value={percent}
        sx={{ mt: 1, mb: 2, height: 6, borderRadius: 4, bgcolor: '#ffffff14',
          '& .MuiLinearProgress-bar': { borderRadius: 4, background: 'linear-gradient(90deg,#8078ff,#52e6f5)' } }} />
      {stages.map(([, key], index) => (
        <Stack key={key} direction="row" alignItems="center" gap={1.5} py={1.1}
          sx={{ color: index === current ? '#71efff' : index < current ? '#d9e4f8' : '#8b9ab5' }}>
          {index === current ? <CircularProgress size={18} color="inherit" /> :
            index < current ? <CheckCircleRounded sx={{ fontSize: 18, color: '#52ddb3' }} /> :
              <RadioButtonUncheckedRounded sx={{ fontSize: 18 }} />}
          <Typography fontWeight={index === current ? 800 : 600} fontSize={14}>{text(key)}</Typography>
        </Stack>
      ))}
      {delayed && <Typography role="status" variant="body2" color="#ffd296">{text('queueDelay')}</Typography>}
    </Box>
  );
}
