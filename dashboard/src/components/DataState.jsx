import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';

export function PageLoading({ what = 'the model data' }) {
  return (
    <Box sx={{ py: 12, display: 'grid', placeItems: 'center', gap: 2, textAlign: 'center' }}>
      <CircularProgress size={34} />
      <Typography sx={{ color: 'text.secondary' }}>Loading {what}…</Typography>
    </Box>
  );
}

export function PageError({ error }) {
  return <Alert severity="error" sx={{ mt: 2 }}>{String((error && error.message) || error)}</Alert>;
}
