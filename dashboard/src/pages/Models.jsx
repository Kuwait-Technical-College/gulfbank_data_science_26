import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MuiLink from '@mui/material/Link';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { alpha } from '@mui/material/styles';
import ArrowForward from '@mui/icons-material/ArrowForward';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';

import { PageError, PageLoading } from '../components/DataState.jsx';
import Facts from '../components/Facts.jsx';
import { REPO_URL } from '../components/Layout.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import { useDataset } from '../data.js';
import { fmt } from '../format.js';
import { LIBRARIES, NOTES, SOURCES, WHY } from '../journey/libraries.js';

const head = { fontWeight: 650, color: 'text.secondary', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' };
const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', fontSize: '0.8rem', fontWeight: 600 };

const PILLS = {
  used: { label: 'Used', tone: 'success' },
  tried: { label: 'Tried, not shipped', tone: 'warning' },
  off: { label: 'Tried, switched off', tone: 'warning' },
  unused: { label: 'Not used', tone: 'neutral' },
};

function Pill({ status }) {
  const { label, tone } = PILLS[status];
  return (
    <Chip size="small" label={label}
      sx={(t) => {
        const neutral = tone === 'neutral';
        return {
          bgcolor: alpha(neutral ? t.palette.text.secondary : t.palette[tone].main, neutral ? 0.08 : 0.12),
          color: neutral ? t.palette.text.secondary : t.palette[tone].dark,
          fontWeight: 650,
        };
      }} />
  );
}

function SectionLabel({ children }) {
  return <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 0.75 }}>{children}</Typography>;
}

const sampling = (share) => (share >= 1 ? 'all of them' : share === 0.5 ? 'a random half' : `${Math.round(share * 100)}% at random`);
const stopping = (v) => (v === false ? 'off (the same data always gives the same model)' : String(v));
const treeSize = (s) => `up to ${s.max_depth} levels, ${s.max_leaf_nodes} leaves`;
const decimal = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));          // 1 -> 1.0, as scikit-learn writes it

// The wording of each rule; the thresholds come from the export (found by probing the pipeline's rule_p).
const RULE_TEXT = {
  n_10m: (r) => `${r.min} or more payments by the card within 10 minutes (a burst)`,
  n_1h: (r) => `${r.min} or more payments by the card in the previous hour (a spree)`,
  n_tiny_1h: (r, f) => `${r.min} or more tiny payments (under ${f.tiny_kwd} KWD) in the last hour (card testing)`,
};

// The settings tables are read from the saved model files, so every number here is what the organisers ran.
const fraudRows = (f) => [
  ['Models', String(f.members)],
  ['Trees', fmt(f.settings.max_iter)],
  ['Tree size', treeSize(f.settings)],
  ['Learning rate', String(f.settings.learning_rate)],
  ['Smallest leaf', `${f.settings.min_samples_leaf} payments`],
  ['Regularisation (L2)', decimal(f.settings.l2_regularization)],
  ['Signals tried at each split', sampling(f.settings.max_features)],
  ['Signals read', fmt(f.signals)],
  ['Early stopping', stopping(f.settings.early_stopping)],
  ['Random seed', String(f.settings.random_state)],
  ['Isolation-forest detector', f.anomaly_detector ? 'on' : 'off (tested, did not help)'],
];

const creditRows = (c) => {
  const s = c.settings, total = c.members.reduce((n, m) => n + m.trees, 0);
  return [
    ['Models averaged', String(c.members.length)],
    ['Random seeds', c.members.map((m) => m.seed).join(', ')],
    ['Averaging', c.voting === 'soft' ? 'soft vote: the mean of their chances' : c.voting],
    ['Trees', `${fmt(s.max_iter)} each (${fmt(total)} in total)`],
    ['Tree size', treeSize(s)],
    ['Learning rate', String(s.learning_rate)],
    ['Smallest leaf', `${s.min_samples_leaf} accounts`],
    ['Regularisation (L2)', decimal(s.l2_regularization)],
    ['Signals tried at each split', sampling(s.max_features)],
    ['Signals read', fmt(c.signals)],
    ['Early stopping', stopping(s.early_stopping)],
  ];
};

function ModelCard({ id, title, subtitle, to, chips, rows, how, rules, why }) {
  return (
    <Box id={id} sx={{ display: 'flex', minWidth: 0, scrollMarginTop: '84px' }}>
      <Panel title={title} subtitle={subtitle} sx={{ flex: 1 }}
        action={<Button component={Link} nativeButton={false} to={to} endIcon={<ArrowForward />}>Dashboard</Button>}>
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
            {chips.map((c) => (c.code
              ? <Chip key={c.label} size="small" color="primary" label={c.label} sx={{ ...mono, fontSize: '0.75rem' }} />
              : <Chip key={c.label} size="small" variant="outlined" label={c.label} />))}
          </Stack>
          <Box>
            <SectionLabel>Settings</SectionLabel>
            <Facts rows={rows} />
          </Box>
          <Box>
            <SectionLabel>How the score is made</SectionLabel>
            <Typography variant="body2">{how}</Typography>
          </Box>
          {rules && (
            <Box>
              <SectionLabel>Safety-net rules</SectionLabel>
              <List dense disablePadding>
                {rules.map((r) => (
                  <ListItem key={r.signal} disableGutters sx={{ alignItems: 'flex-start', py: 0.25 }}>
                    <ListItemIcon sx={{ minWidth: 28, mt: 0.5 }}><ShieldOutlined sx={{ fontSize: 17, color: 'primary.main' }} /></ListItemIcon>
                    <ListItemText primary={r.text} secondary={`sets the chance of fraud to at least ${r.floor}%`}
                      slotProps={{ primary: { variant: 'body2' }, secondary: { variant: 'caption' } }} />
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
          <Box>
            <SectionLabel>Why this size</SectionLabel>
            <Typography variant="body2">{why}</Typography>
          </Box>
        </Stack>
      </Panel>
    </Box>
  );
}

// A link such as /models#fraud lands on the card (the router does not scroll to anchors by itself).
function useScrollToHash() {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return undefined;
    const timer = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
    return () => clearTimeout(timer);
  }, [hash]);
}

function Models({ info }) {
  const { fraud: f, credit: c, library } = info;
  useScrollToHash();

  const rules = f.rules.map((r) => ({
    signal: r.signal,
    floor: Math.round(r.floor * 100),
    text: (RULE_TEXT[r.signal] || ((x) => `${x.min} or more on ${x.signal}`))(r, f),
  }));

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Models: how each one is built"
        description="Both tasks use gradient-boosted decision trees from scikit-learn. This page shows the exact settings of the model files we handed over, and which other libraries we tried or left out."
        chips={[`${library.name} ${library.version}`, `Fraud: ${f.members} model + ${f.rules.length} rules`, `Credit: ${c.members.length} models averaged`]}
      />

      <Alert severity="info">
        <b>One library, two ways to use it.</b> Both tasks use scikit-learn&rsquo;s <Box component="span" sx={mono}>{f.estimator}</Box>.
        Fraud is one model plus {f.rules.length} safety-net rules, ranked by chance &times; amount. Credit is {c.members.length} models averaged.
        Nothing outside scikit-learn is in the model files we handed over.
      </Alert>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' } }}>
        <ModelCard id="fraud" title="Fraud triage (Task 2)" subtitle={`One model plus ${f.rules.length} safety-net rules`} to="/fraud"
          chips={[{ label: `${library.name} ${library.version}` }, { label: f.estimator, code: true }]}
          rows={fraudRows(f)}
          how="The model gives each payment a chance of fraud between 0 and 1. A rule can lift that chance to at least 50%. The review order is chance × amount, biggest first, so the payments with the most money at risk reach the fraud team first."
          rules={rules}
          why={WHY.fraud} />
        <ModelCard id="credit" title="Credit early warning (Task 1)" subtitle={`${c.members.length} models, averaged`} to="/credit"
          chips={[{ label: `${library.name} ${library.version}` }, { label: c.estimator, code: true }, { label: `${c.members.length} × ${c.member_estimator}`, code: true }]}
          rows={creditRows(c)}
          how="Each of the three models gives an account a chance of reaching 90+ days late within six months, and the three chances are averaged. Chance × balance is the expected loss in KWD, which is how the loss error is checked against what really happened."
          why={WHY.credit} />
      </Box>

      <Panel title="Libraries: used, tried and left out" subtitle="What we ran, what we tested, and what we never installed" flush>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" aria-label="Libraries used, tried and left out">
            <TableHead>
              <TableRow>
                <TableCell sx={head}>Model</TableCell>
                <TableCell sx={head}>Used for</TableCell>
                <TableCell sx={head}>Status</TableCell>
                <TableCell sx={head}>What we found</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {LIBRARIES.map((r) => (
                <TableRow key={r.id} hover>
                  <TableCell sx={{ verticalAlign: 'top', minWidth: 230 }}>
                    <Box sx={mono}>{r.name}</Box>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>{r.library}</Typography>
                  </TableCell>
                  <TableCell sx={{ verticalAlign: 'top', whiteSpace: 'nowrap' }}>{r.tasks}</TableCell>
                  <TableCell sx={{ verticalAlign: 'top', whiteSpace: 'nowrap' }}><Pill status={r.status} /></TableCell>
                  <TableCell sx={{ verticalAlign: 'top', minWidth: 360 }}>
                    {r.finding}
                    <Box sx={{ mt: 0.75 }}>
                      {r.sources.map((key, i) => (
                        <Typography key={key} variant="caption" sx={{ color: 'text.secondary', mr: 1.5 }}>
                          {i === 0 ? 'Source: ' : ''}
                          <MuiLink href={`${REPO_URL}/blob/main/${SOURCES[key].path}`} target="_blank" rel="noopener noreferrer">
                            {SOURCES[key].label}{r.where && i === 0 ? `, ${r.where}` : ''}
                          </MuiLink>
                        </Typography>
                      ))}
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      </Panel>

      <Stack spacing={1}>
        <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 900 }}>{NOTES.libraries}</Typography>
        <Typography variant="caption" sx={{ color: 'text.secondary', maxWidth: 900 }}>
          {NOTES.scores} The settings above come from {info.source}, written by <Box component="span" sx={mono}>dashboard/tools/export_models.py</Box>.
        </Typography>
      </Stack>
    </Stack>
  );
}

export default function ModelsPage() {
  const { data, error } = useDataset('models');
  if (error) return <PageError error={error} />;
  if (!data) return <PageLoading what="the model settings" />;
  return <Models info={data} />;
}
