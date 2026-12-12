import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';

// One headline number: a small caps label, a big value, an optional progress bar and a one-line explanation.
export default function KpiCard({ label, value, unit, hint, icon, tone = 'primary', progress }) {
  return (
    <Card sx={{ p: 2.25, height: '100%' }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Typography variant="overline" sx={{ color: 'text.secondary' }}>{label}</Typography>
        {icon && (
          <Box sx={(t) => ({ width: 34, height: 34, borderRadius: 2, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: alpha(t.palette[tone].main, 0.1), color: `${tone}.main` })}>
            {icon}
          </Box>
        )}
      </Stack>
      <Typography variant="h4" sx={{ mt: 0.5 }}>
        {value}
        {unit && <Typography component="span" variant="body2" sx={{ color: 'text.secondary', ml: 0.75, fontWeight: 600 }}>{unit}</Typography>}
      </Typography>
      {progress != null && (
        <LinearProgress variant="determinate" value={Math.min(100, Math.max(0, progress * 100))}
          sx={(t) => ({ mt: 1.5, '& .MuiLinearProgress-bar': { bgcolor: t.palette[tone].main } })} />
      )}
      {hint && <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1.25 }}>{hint}</Typography>}
    </Card>
  );
}
