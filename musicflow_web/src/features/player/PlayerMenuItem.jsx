import { Box, MenuItem, SvgIcon, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';

const icons = {
  favorite: ['#ff789e', '#c51f58', <>
    <path d="M12 21C9 18.8 2 14 2 8.7a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3C22 14 15 18.8 12 21Z" fill="currentColor" stroke="none" />
    <path d="M5.6 9a2.6 2.6 0 0 1 2.6-2.6" stroke="white" strokeWidth="1.6" />
  </>],
  queue: ['#ad98ff', '#6743cf', <>
    <path d="M3 5h10M3 10h7M3 15h4" opacity=".8" />
    <path d="M16 17V8l5-1.5V10l-5 1.5" fill="currentColor" />
    <ellipse cx="13" cy="17.5" rx="3.1" ry="2.5" fill="currentColor" />
  </>],
  comments: ['#78baff', '#1464c7', <>
    <path d="M9 14v1a3 3 0 0 0 3 3h4l4 3v-3a3 3 0 0 0 2-3v-4a3 3 0 0 0-3-3h-2" fill="currentColor" opacity=".42" />
    <path d="M6 3h7a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H9l-5 3.5v-4A4 4 0 0 1 2 10V7a4 4 0 0 1 4-4Z" fill="currentColor" fillOpacity=".2" />
    <path d="M6 8.5h.01M9.5 8.5h.01M13 8.5h.01" strokeWidth="2.4" />
  </>],
  share: ['#58d9ef', '#007891', <>
    <path d="m3 10 18-7-6 18-4.5-7Z" fill="currentColor" fillOpacity=".24" />
    <path d="M10.5 14 21 3l-6 18Z" fill="currentColor" fillOpacity=".7" />
  </>],
  download: ['#4adcb0', '#05785a', <>
    <path d="M3 15v2a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-2" opacity=".65" />
    <path d="M12 3v12m-5-5 5 5 5-5" strokeWidth="2.6" />
  </>],
  vocals: ['#ffb96e', '#ab5107', <>
    <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" fillOpacity=".4" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6M2 6v2m20-2v2" />
  </>],
  soundQuality: ['#e198ff', '#8c30ba', <>
    <path d="M4 6v12M12 3v18M20 6v12" opacity=".55" />
    <path d="M4 10v3m8-6v4m8 1v3" strokeWidth="4.5" />
  </>],
};

export default function PlayerMenuItem({ icon, selected, detail, children, ...props }) {
  const [dark, light, glyph] = icons[icon];
  return (
    <MenuItem {...props} selected={Boolean(selected)} sx={theme => {
      const accent = theme.palette.mode === 'dark' ? dark : light;
      return {
        gap: 1.5, minHeight: 46, py: 0.8, px: 1.25, borderRadius: '11px',
        fontSize: 14, fontWeight: 550, whiteSpace: 'normal',
        '&.Mui-selected': { bgcolor: alpha(accent, 0.1) },
        '&:hover, &.Mui-focusVisible, &.Mui-selected:hover': { bgcolor: alpha(accent, 0.15) },
        '& .action-icon': {
          width: 32, height: 32, flexShrink: 0, display: 'grid', placeItems: 'center',
          borderRadius: '10px', color: selected ? (theme.palette.mode === 'dark' ? '#10121c' : '#fff') : accent,
          background: selected ? accent : `linear-gradient(145deg, ${alpha(accent, 0.19)}, ${alpha(accent, 0.065)})`,
          boxShadow: `inset 0 0 0 1px ${alpha(accent, 0.16)}`,
        },
        '@media (prefers-reduced-motion: no-preference)': {
          '& .action-icon': { transition: 'transform 160ms ease' },
          '&:hover .action-icon, &.Mui-focusVisible .action-icon': { transform: 'scale(1.07)' },
        },
        '& .action-detail': {
          ml: 'auto', px: 0.85, borderRadius: '7px', color: accent, bgcolor: alpha(accent, 0.12),
          fontSize: 11, lineHeight: '21px', fontWeight: 750, fontVariantNumeric: 'tabular-nums',
        },
      };
    }}>
      <Box component="span" className="action-icon">
        <SvgIcon sx={{ fontSize: 20, fill: 'none' }} stroke="currentColor" strokeWidth="1.9"
          strokeLinecap="round" strokeLinejoin="round">{glyph}</SvgIcon>
      </Box>
      {children}
      {Boolean(detail) && <Typography component="span" className="action-detail">{detail}</Typography>}
    </MenuItem>
  );
}
