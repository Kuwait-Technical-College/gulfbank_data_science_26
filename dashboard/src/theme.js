import { createTheme } from '@mui/material/styles';

// Palette shared with the slides (presentation.css): navy, red, green.
export const brand = {
  navy: '#0b2545',
  blue: '#1a3f7a',
  red: '#c8332f',
  green: '#2e7d4f',
  amber: '#d98a0b',
  ink: '#14213d',
  muted: '#5a6478',
  line: '#e3e8f0',
  canvas: '#f3f5f9',
};

// Chart colours (on white cards) for each ranking and reference line.
export const series = {
  model: '#1f5fbf',
  prob: '#8e5cc9',
  amount: '#e08a00',
  perfect: '#2e9e5b',
  random: '#8a94a6',
  loss: '#c8332f',
};

export const FONT = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const theme = createTheme({
  palette: {
    primary: { main: brand.blue, light: '#4a74b5', dark: '#122f5c', contrastText: '#ffffff' },
    secondary: { main: brand.red },
    success: { main: brand.green },
    warning: { main: brand.amber },
    error: { main: brand.red },
    info: { main: '#2f6fc4' },
    text: { primary: brand.ink, secondary: brand.muted },
    background: { default: brand.canvas, paper: '#ffffff' },
    divider: brand.line,
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: FONT,
    fontSize: 14,
    h1: { fontSize: '1.65rem', fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.25 },
    h2: { fontSize: '1.35rem', fontWeight: 700, letterSpacing: '-0.01em' },
    h3: { fontSize: '1.15rem', fontWeight: 650 },
    h4: { fontSize: '1.9rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.15 },
    h5: { fontSize: '1.1rem', fontWeight: 650 },
    h6: { fontSize: '1rem', fontWeight: 650 },
    subtitle1: { fontSize: '0.95rem', fontWeight: 650 },
    subtitle2: { fontSize: '0.85rem', fontWeight: 600 },
    body2: { fontSize: '0.85rem' },
    caption: { fontSize: '0.75rem' },
    overline: { fontSize: '0.68rem', fontWeight: 650, letterSpacing: '0.09em', lineHeight: 1.5 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: { fontVariantNumeric: 'tabular-nums', WebkitFontSmoothing: 'antialiased' },
      },
    },
    MuiCard: {
      defaultProps: { variant: 'outlined' },
      styleOverrides: { root: { borderRadius: 12, borderColor: brand.line, boxShadow: '0 1px 2px rgba(16,24,40,0.04)' } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { borderRadius: 8 } },
    },
    MuiChip: { styleOverrides: { root: { fontWeight: 600 } } },
    MuiToggleButton: {
      styleOverrides: {
        root: { textTransform: 'none', fontWeight: 600, borderColor: brand.line, '&.Mui-selected': { backgroundColor: 'rgba(26,63,122,0.09)', color: brand.blue } },
      },
    },
    MuiTooltip: { defaultProps: { arrow: true } },
    MuiLinearProgress: { styleOverrides: { root: { borderRadius: 6, height: 8, backgroundColor: '#e9edf4' }, bar: { borderRadius: 6 } } },
  },
});

export default theme;
