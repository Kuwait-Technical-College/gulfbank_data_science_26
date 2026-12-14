import { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import InputAdornment from '@mui/material/InputAdornment';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import CreditScoreOutlined from '@mui/icons-material/CreditScoreOutlined';
import GppMaybeOutlined from '@mui/icons-material/GppMaybeOutlined';
import SearchOutlined from '@mui/icons-material/SearchOutlined';

import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import { useDataset } from '../data.js';
import { CREDIT_GROUPS, FRAUD_GROUPS, FRAUD_GROUP_DROP } from '../journey/features.js';
import { brand } from '../theme.js';

const head = { fontWeight: 650, color: 'text.secondary', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' };
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap', verticalAlign: 'top' };

const label = (g) => `${g.id.split('_')[0]}. ${g.name}`;
const countOf = (g) => g.features.reduce((n, x) => n + x.count, 0);

// Horizontal bars, biggest first. Click a bar to jump to the table of that group.
function GroupChart({ rows, valueName, note }) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <Panel title="Which groups matter most" subtitle={valueName}>
      <Stack spacing={1.1} role="list" aria-label="Group importance">
        {rows.map((r, i) => (
          <Box key={r.id} role="listitem">
            <Box component="button" type="button" onClick={() => document.getElementById(`group-${r.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              sx={{ all: 'unset', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '280px 1fr 150px' }, gap: { xs: 0.25, md: 1.5 }, alignItems: 'center', width: '100%', cursor: 'pointer', borderRadius: 1, py: 0.25, '&:hover, &:focus-visible': { bgcolor: 'action.hover' } }}>
              <Typography variant="body2" sx={{ fontWeight: i === 0 ? 700 : 500 }}>{r.label}</Typography>
              <Box sx={{ height: 14, bgcolor: 'action.hover', borderRadius: 1, overflow: 'hidden' }}>
                <Box sx={{ height: '100%', width: `${(Math.max(0, r.value) / max) * 100}%`, bgcolor: i === 0 ? brand.red : brand.blue, borderRadius: 1, transition: 'width .4s' }} />
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, textAlign: { md: 'right' } }}>
                {r.value.toFixed(3)} <Box component="span" sx={{ fontWeight: 400, color: 'text.secondary' }}>&middot; {r.n} {r.n === 1 ? 'signal' : 'signals'}</Box>
              </Typography>
            </Box>
          </Box>
        ))}
      </Stack>
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2 }}>{note}</Typography>
    </Panel>
  );
}

const INTRO = {
  fraud: 'Each payment becomes 68 numbers (signals) that the model reads, plus one more (tiny payments in the last hour) that only a rule reads. Every signal looks only at payments made before it.',
  credit: 'Each account at each month-end becomes 78 numbers (signals) in 12 groups. Every signal looks only at records up to that month-end, never later.',
};

function Group({ g, importance, maxImportance }) {
  const count = g.total;
  return (
    <Panel title={label(g)} subtitle={g.idea}
      action={<Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {importance != null && <Chip size="small" color="primary" variant="outlined" label={`scrambling it costs ${importance.toFixed(3)} score`} />}
        <Chip size="small" label={`${count} ${count === 1 ? 'signal' : 'signals'}`} />
      </Stack>}
      flush>
      {importance != null && <LinearProgress variant="determinate" value={Math.min(100, (Math.max(0, importance) / maxImportance) * 100)} sx={{ height: 4, '& .MuiLinearProgress-bar': { bgcolor: brand.blue } }} aria-label="Importance of the group" />}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" aria-label={g.name}>
          <TableHead><TableRow>
            <TableCell sx={{ ...head, width: 230 }}>Signal</TableCell><TableCell sx={head}>What it is</TableCell><TableCell sx={head}>Why it can help</TableCell>
          </TableRow></TableHead>
          <TableBody>
            {g.features.map((x) => (
              <TableRow key={x.name} hover>
                <TableCell sx={mono}>{x.name}</TableCell>
                <TableCell sx={{ verticalAlign: 'top', minWidth: 260 }}>{x.means}</TableCell>
                <TableCell sx={{ verticalAlign: 'top', color: 'text.secondary', minWidth: 220 }}>{x.matters}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    </Panel>
  );
}

export default function FeaturesPage() {
  const [which, setWhich] = useState('fraud');
  const [q, setQ] = useState('');
  const credit = useDataset('credit');
  const groups = which === 'fraud' ? FRAUD_GROUPS : CREDIT_GROUPS;
  const importance = useMemo(() => Object.fromEntries((credit.data?.importance || []).map((r) => [r.group, r.drop])), [credit.data]);
  const maxImportance = Math.max(1e-9, ...Object.values(importance));

  const chart = useMemo(() => {
    const rows = groups.map((g) => ({ id: g.id, label: label(g), n: countOf(g), value: which === 'fraud' ? FRAUD_GROUP_DROP[g.id] : importance[g.id] }))
      .filter((r) => r.value != null).sort((a, b) => b.value - a.value);
    return rows;
  }, [groups, which, importance]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const all = groups.map((g) => ({ ...g, total: countOf(g) }));
    if (!t) return all;
    return all.map((g) => ({ ...g, features: g.features.filter((x) => `${x.name} ${x.means} ${x.matters} ${g.name}`.toLowerCase().includes(t)) })).filter((g) => g.features.length);
  }, [groups, q]);

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Features: what each model looks at"
        description="A feature (signal) is a number we work out for each payment or account so the model can tell trouble from normal. These are all of them, grouped by idea, in plain words."
        chips={which === 'fraud' ? ['Fraud: 68 + 1 rule-only', '11 groups'] : ['Credit: 78', '12 groups']}
        actions={(
          <ToggleButtonGroup exclusive size="small" color="primary" value={which} onChange={(_, v) => v && setWhich(v)} aria-label="Choose a model">
            <ToggleButton value="fraud"><GppMaybeOutlined sx={{ mr: 1 }} fontSize="small" />Fraud</ToggleButton>
            <ToggleButton value="credit"><CreditScoreOutlined sx={{ mr: 1 }} fontSize="small" />Credit</ToggleButton>
          </ToggleButtonGroup>
        )}
      />
      <Typography sx={{ color: 'text.secondary', maxWidth: 900 }}>{INTRO[which]}
        {which === 'credit' && ' The bar under each group title repeats its importance from the chart.'}
      </Typography>
      {chart.length > 0 && (which === 'fraud'
        ? <GroupChart rows={chart} valueName="Drop in the fraud score when the model is retrained without the group (mean of five monthly folds)"
            note="Clockwork timing is worth 0.096 of the score on its own: without it, average precision falls from 0.949 to 0.726. Every other group changes the score by 0.015 or less when removed alone, because the groups partly cover for each other. They are still there for robustness: the clockwork pattern almost vanished on the second portfolio." />
        : <GroupChart rows={chart} valueName="Drop in the score when the group is scrambled in the final model (higher = the model leans on it more)"
            note="Cash flow is worth 0.143 of the score, far more than any other group, and no single signal is worth more than 0.015: the model reads the customer as a whole." />)}
      <TextField size="small" placeholder="Search a signal or a word, for example device, salary or night" value={q} onChange={(e) => setQ(e.target.value)} sx={{ maxWidth: 520, bgcolor: 'background.paper' }}
        slotProps={{ input: { startAdornment: <InputAdornment position="start"><SearchOutlined fontSize="small" /></InputAdornment> }, htmlInput: { 'aria-label': 'Search the signals' } }} />
      {shown.length === 0 && <Typography sx={{ color: 'text.secondary' }}>No signal matches &ldquo;{q}&rdquo;.</Typography>}
      {shown.map((g) => (
        <Box key={g.id} id={`group-${g.id}`} sx={{ scrollMarginTop: '80px' }}>
          <Group g={g} importance={which === 'credit' ? importance[g.id] : null} maxImportance={maxImportance} />
        </Box>
      ))}
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        &ldquo;Why it can help&rdquo; is the reasoning behind each signal, not a measured effect. The notebooks measure what each group is worth (Phase 3 and 4).
      </Typography>
    </Stack>
  );
}
