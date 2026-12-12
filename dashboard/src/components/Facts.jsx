import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';

// A small label / value list: rows = [[label, value], ...]
export default function Facts({ rows, dense = false }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 2, rowGap: dense ? 0.4 : 0.75, alignItems: 'baseline' }}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ display: 'contents' }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>{label}</Typography>
          <Typography variant="body2" sx={{ fontWeight: 650, textAlign: 'right' }}>{value}</Typography>
        </Box>
      ))}
    </Box>
  );
}
