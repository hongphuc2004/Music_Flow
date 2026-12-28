import { createTheme } from '@mui/material/styles';
import '../../../assets/be-vietnam-pro/font.css';

export default function listenerTheme(mode) {
  const dark = mode === 'dark';
  return createTheme({
    palette: {
      mode,
      primary: { main: dark ? '#a9a0ff' : '#6246d9', contrastText: dark ? '#17132c' : '#fff' },
      secondary: { main: dark ? '#57deca' : '#00796e' },
      background: { default: dark ? '#0e0f16' : '#f8f9fc', paper: dark ? '#191a25' : '#fff' },
      text: { primary: dark ? '#f7f7fb' : '#191928', secondary: dark ? '#acafc2' : '#64677b' },
      divider: dark ? '#292b38' : '#e6e7ef',
    },
    typography: {
      fontFamily: '"Be Vietnam Pro", "Segoe UI", sans-serif',
      h4: { fontSize: '1.75rem', fontWeight: 700, letterSpacing: '-0.04em' },
      h5: { fontSize: '1.27rem', fontWeight: 700, letterSpacing: '-0.035em' },
      h6: { fontSize: '1.1rem', fontWeight: 600, letterSpacing: '-0.02em' },
      button: { textTransform: 'none', fontWeight: 600 },
    },
    components: {
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { borderRadius: 12 } } },
      MuiButtonBase: { styleOverrides: { root: { '&.Mui-focusVisible': { outline: '2px solid #8877fa', outlineOffset: 2 } } } },
    },
  });
}
