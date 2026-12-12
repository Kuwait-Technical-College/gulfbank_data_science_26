import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export default function PageHeader({ title, description, chips = [], actions }) {
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'flex-end' } }}>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="h1" component="h1">{title}</Typography>
        {description && <Typography sx={{ color: 'text.secondary', mt: 0.75, maxWidth: 860 }}>{description}</Typography>}
        {chips.length > 0 && (
          <Stack direction="row" spacing={1} useFlexGap sx={{ mt: 1.5, flexWrap: 'wrap' }}>
            {chips.map((c) => <Chip key={c} size="small" variant="outlined" label={c} />)}
          </Stack>
        )}
      </Box>
      {actions && <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', flexShrink: 0, whiteSpace: 'nowrap', alignContent: 'flex-start', alignSelf: { md: 'flex-end' } }}>{actions}</Stack>}
    </Stack>
  );
}
