import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AutoAwesomeOutlined from '@mui/icons-material/AutoAwesomeOutlined';

import Panel from './Panel.jsx';

// A narrated explainer video next to a short description, always labelled as AI-generated.
export default function ExplainerVideo({ title, subtitle, src, poster, seconds, points, note }) {
  return (
    <Panel title={title} subtitle={subtitle}
      action={<Chip size="small" color="primary" variant="outlined" icon={<AutoAwesomeOutlined />} label="AI-generated" />}>
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.4fr) minmax(0, 1fr)' }, alignItems: 'center' }}>
        <Box component="video" controls preload="metadata" poster={poster} aria-label={title}
          sx={{ display: 'block', width: '100%', aspectRatio: '16 / 9', borderRadius: 2, bgcolor: '#0b2545' }}>
          <source src={src} type="video/mp4" />
          Your browser cannot play this video.
        </Box>
        <Stack spacing={1.5}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Narrated video, {seconds} seconds. Turn the sound on and press play.
          </Typography>
          <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2' }}>
            {points.map((p) => <li key={p}>{p}</li>)}
          </Box>
          {note && <Typography variant="caption" sx={{ color: 'text.secondary' }}><b>Note.</b> {note}</Typography>}
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            <b>AI-generated content.</b> The voice and the pictures in this video were made with AI to explain the idea in simple words.
            The figures on this dashboard come from our own model runs.
          </Typography>
        </Stack>
      </Box>
    </Panel>
  );
}
