import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

// A white card with a header row (title, subtitle, optional actions) and a body. Used for every block on the dashboards.
export default function Panel({ title, subtitle, action, children, sx, bodySx, flush = false }) {
  return (
    <Card sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, ...sx }}>
      {(title || action) && (
        <Stack direction="row" spacing={2}
          sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2.5, py: 1.75, borderBottom: '1px solid', borderColor: 'divider', minHeight: 62 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" component="h2" noWrap>{title}</Typography>
            {subtitle && <Typography variant="body2" sx={{ color: 'text.secondary' }}>{subtitle}</Typography>}
          </Box>
          {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
        </Stack>
      )}
      <Box sx={{ p: flush ? 0 : 2.5, flex: 1, minHeight: 0, minWidth: 0, ...bodySx }}>{children}</Box>
    </Card>
  );
}
