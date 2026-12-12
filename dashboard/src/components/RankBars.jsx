import Box from '@mui/material/Box';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// Horizontal bars to compare rankings (or feature groups): rows = [{ id, label, value (0 to 1), text, color, active }]
export default function RankBars({ rows, dense = false }) {
  return (
    <Stack spacing={dense ? 1.25 : 2}>
      {rows.map((r) => (
        <Box key={r.id}>
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Typography variant="body2" sx={{ fontWeight: r.active ? 700 : 500, display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
              <Box component="span" sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: r.color, flexShrink: 0 }} />
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</Box>
            </Typography>
            <Typography variant="body2" sx={{ fontWeight: 700, flexShrink: 0 }}>{r.text}</Typography>
          </Stack>
          <LinearProgress variant="determinate" value={Math.min(100, Math.max(0, r.value * 100))}
            sx={{ mt: 0.6, '& .MuiLinearProgress-bar': { bgcolor: r.color } }} />
        </Box>
      ))}
    </Stack>
  );
}
