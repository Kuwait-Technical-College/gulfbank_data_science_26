import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import Slider from '@mui/material/Slider';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Close from '@mui/icons-material/Close';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import PlayArrow from '@mui/icons-material/PlayArrow';
import ReportProblemOutlined from '@mui/icons-material/ReportProblemOutlined';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import ShieldOutlined from '@mui/icons-material/ShieldOutlined';
import SpeedOutlined from '@mui/icons-material/SpeedOutlined';
import Stop from '@mui/icons-material/Stop';
import WarningAmberOutlined from '@mui/icons-material/WarningAmberOutlined';

import BankGrid from '../components/BankGrid.jsx';
import { PageError, PageLoading } from '../components/DataState.jsx';
import ExplorerCanvas, { Legend } from '../components/ExplorerCanvas.jsx';
import ExplainerVideo from '../components/ExplainerVideo.jsx';
import Facts from '../components/Facts.jsx';
import GainChart from '../components/GainChart.jsx';
import KpiCard from '../components/KpiCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import RankBars from '../components/RankBars.jsx';
import StatusChip, { SignChips } from '../components/StatusChip.jsx';
import useSweep from '../components/useSweep.js';
import { useDataset } from '../data.js';
import { fmt, hex, kwd, pct, thin } from '../format.js';
import { CHANNEL, MODES, MODE_HINT, MODE_NAME, prepareFraud } from '../models/fraud.js';
import { series as palette } from '../theme.js';
import { COL, TYPE_COL, TYPE_NAME, createFraudExplorer } from '../three/fraudScene.js';

const VIEWS = [['iso', '3D'], ['front', 'Amount × risk'], ['time', 'Over time']];
const COLOR_MODES = [['outcome', 'Outcome of the review'], ['truth', 'Truth: fraud or normal'], ['type', 'Kind of fraud']];
const SERIES_COLOR = { value: palette.model, prob: palette.prob, amount: palette.amount };
const RESULT_LABELS = { caught: 'Fraud caught', cleared: 'Reviewed, no fraud', missed: 'Fraud missed', below: 'Below the budget' };
// The 3D panel stays in view (sticky) while the controls and the selected-payment card scroll next to it.
const CANVAS_HEIGHT = { xs: 440, md: 540, lg: 'clamp(480px, calc(100vh - 190px), 780px)' };

function SectionLabel({ children }) {
  return <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 0.75 }}>{children}</Typography>;
}

function PaymentFacts({ model, i, mode, K }) {
  const { P, RANK, KMAX } = model;
  const r = RANK[mode][i], reviewed = r > 0 && r <= K;
  return (
    <Box>
      <Stack direction="row" spacing={0.75} sx={{ mb: 1.25 }}>
        <Chip size="small" color={P.fraud[i] ? 'error' : 'default'} label={P.fraud[i] ? 'FRAUD' : 'Ordinary'} />
        <Chip size="small" variant="outlined" color={reviewed ? 'warning' : 'default'} label={reviewed ? 'Sent to review' : 'Not reviewed'} />
      </Stack>
      <Facts dense rows={[
        ['Amount', kwd(P.amount[i], 2)],
        ['Chance of fraud', pct(P.p[i])],
        ['Expected value', kwd(P.p[i] * P.amount[i], 2)],
        [`Rank (${MODE_NAME[mode].toLowerCase()})`, r ? `#${fmt(r)}` : `beyond #${fmt(KMAX)}`],
      ]} />
    </Box>
  );
}

function AboutDialog({ open, onClose, model }) {
  const { M } = model;
  const score = (m) => model.results(m, M.k_official).score.toFixed(2);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>About this chart</DialogTitle>
      <DialogContent dividers>
        <Typography gutterBottom sx={{ color: 'text.secondary' }}>Competition data. The outcomes shown are what really happened.</Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>What you are looking at</Typography>
        <Typography variant="body2">
          Every dot is one card payment from March to May 2026 that the model <b>never saw during training</b> (it learned only from payments before 1 March).
          The three axes are: <b>amount</b> (left to right, log scale), the model's <b>chance of fraud</b> (bottom to top, log scale) and <b>time</b> (front to back).
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>The cut-off wall</Typography>
        <Typography variant="body2">
          The fraud team can review only a few payments. Our model ranks them by <b>chance × amount</b>, the money we expect to save. On a log-log chart that is a straight
          diagonal line, so the cut-off is a wall: everything on the upper-right side is sent to review. Slide the budget and the wall moves. Switch the ranking to
          &ldquo;probability only&rdquo; and the wall turns flat; &ldquo;amount only&rdquo; turns it upright. The wall position comes from the exact scores of all {fmt(M.n_payments)} payments.
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>What is exact and what is a sample</Typography>
        <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2' }}>
          <li>The numbers (caught, missed, KWD, score) are computed on <b>all</b> payments and match the official scoring code.</li>
          <li>For drawing, we show all {fmt(M.n_fraud)} frauds, every payment any ranking would review at the largest budget, and a random sample of the other ordinary payments (the grey cloud).</li>
          <li>The table lists the highest-ranked payments among the ones drawn.</li>
          <li>&ldquo;Kind of fraud&rdquo; is tagged from the labels (burst, device ring, single large) purely for colouring. The model never sees it.</li>
        </Box>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>Reading the &ldquo;warning signs&rdquo;</Typography>
        <Typography variant="body2">
          They are readable facts from the model's inputs (for example, many payments in 10 minutes). They are <b>not</b> an exact explanation of why the model gave that score.
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>Be careful with the scores</Typography>
        <Typography variant="body2">
          This is a check on three past months (the last three labelled ones). The real test is the future (June to November 2026), where fraud may look different.
          Here &ldquo;our model&rdquo; scores about {score('value')} and &ldquo;probability only&rdquo; about {score('prob')}, so multiplying by the amount helps only a little;
          the amount-only floor is far behind (about {score('amount')}).
        </Typography>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}

function FraudDashboard({ model }) {
  const { DATA, M, P, N, KMAX, RANK } = model;
  const q = useMemo(() => new URLSearchParams(window.location.hash.slice(1)), []);          // deep links: /fraud#mode=amount&k=1341&view=front
  const clampK = useCallback((k) => Math.max(0, Math.min(KMAX, Math.round(Number(k) || 0))), [KMAX]);

  const [mode, setMode] = useState(MODES.includes(q.get('mode')) ? q.get('mode') : 'value');
  const [K, setK] = useState(q.has('k') ? clampK(q.get('k')) : M.k_official);
  const [color, setColor] = useState(COLOR_MODES.some(([v]) => v === q.get('color')) ? q.get('color') : 'outcome');
  const [view, setView] = useState(VIEWS.some(([v]) => v === q.get('view')) ? q.get('view') : 'iso');
  const [wall, setWall] = useState(q.get('wall') !== '0');
  const [bulk, setBulk] = useState(q.get('bulk') !== '0');
  const [rotate, setRotate] = useState(false);
  const [pinned, setPinned] = useState(q.has('sel') && +q.get('sel') >= 0 && +q.get('sel') < N ? +q.get('sel') : -1);
  const [about, setAbout] = useState(false);

  const setBudget = useCallback((k) => setK(clampK(k)), [clampK]);
  const sweep = useSweep(setBudget, KMAX, 12000);
  const stopSweep = sweep.stop;
  const userK = useCallback((k) => { stopSweep(); setBudget(k); }, [stopSweep, setBudget]);
  const dK = useDeferredValue(K);                                       // the charts and the table can lag a frame behind the slider

  const res = useMemo(() => model.results(mode, K), [model, mode, K]);
  const engineState = useMemo(() => ({ mode, K, color, wall, bulk, autoRotate: rotate }), [mode, K, color, wall, bulk, rotate]);
  const create = useCallback((host, handlers) => createFraudExplorer(host, model, handlers), [model]);

  const onKey = useCallback((e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    userK(K + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    e.preventDefault();
  }, [K, userK]);
  const onPick = useCallback((i) => setPinned((p) => (i < 0 || i === p ? -1 : i)), []);

  const legend = useMemo(() => {
    const item = (c, label) => ({ color: hex(c), label });
    if (color === 'outcome') return [item(COL.caught, 'Fraud caught'), item(COL.missed, 'Fraud missed'), item(COL.alarm, 'Reviewed, not fraud'), item(COL.normal, 'Ordinary payment (a sample)')];
    if (color === 'truth') return [item(COL.fraud, 'Fraud'), item(COL.normal, 'Ordinary payment (a sample)')];
    return [1, 2, 3].map((t) => item(TYPE_COL[t], TYPE_NAME[t])).concat(item(COL.normal, 'Ordinary payment (a sample)'));
  }, [color]);

  const chart = useMemo(() => {
    const ks = thin(Array.from({ length: KMAX + 1 }, (_, i) => i));
    const line = (id, label, arr, colour, dashed) => ({ id, label, data: thin(arr), color: colour, dashed });
    return {
      ks,
      series: [line('perfect', 'Perfect list', DATA.perfect.gain, palette.perfect, true),
        ...MODES.map((m) => line(m, MODE_NAME[m], DATA.curves[m].caught_kwd, SERIES_COLOR[m]))],
    };
  }, [DATA, KMAX]);

  const rows = useMemo(() => model.order(mode).map((i) => ({
    id: i, rank: RANK[mode][i], when: model.when(i), amount: P.amount[i], p: P.p[i], ev: P.p[i] * P.amount[i],
    channel: CHANNEL[P.ch[i]], signs: model.chips(i),
  })), [model, mode, RANK, P]);

  const columns = useMemo(() => [
    { field: 'rank', headerName: 'Rank', type: 'number', width: 76, headerAlign: 'left', align: 'left', valueFormatter: (v) => `#${fmt(v)}` },
    { field: 'when', headerName: 'Time', width: 118, sortable: false },
    { field: 'amount', headerName: 'Amount (KWD)', type: 'number', width: 130, valueFormatter: (v) => fmt(v, 2) },
    { field: 'p', headerName: 'Chance of fraud', type: 'number', width: 140, valueFormatter: (v) => pct(v) },
    { field: 'ev', headerName: 'Expected (KWD)', type: 'number', width: 140, valueFormatter: (v) => fmt(v, 2) },
    { field: 'channel', headerName: 'Channel', width: 104 },
    { field: 'signs', headerName: 'Warning signs', flex: 1, minWidth: 220, sortable: false, renderCell: ({ value }) => <SignChips items={value} /> },
    {
      field: 'status', headerName: 'Result at this budget', width: 188,
      valueGetter: (_, row) => model.status(row.id, mode, dK),
      renderCell: ({ value }) => <StatusChip status={value} labels={RESULT_LABELS} />,
    },
  ], [model, mode, dK]);

  const kind = pinned >= 0 ? model.kind(pinned) : null;
  const signs = pinned >= 0 ? model.signs(pinned) : [];
  const renderTip = (i) => <PaymentFacts model={model} i={i} mode={mode} K={K} />;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Fraud triage"
        description="How the model picks which card payments the fraud team reviews. Every dot is a payment the model had never seen."
        chips={[`Check period ${M.period}`, `${fmt(M.n_payments)} payments`, `${fmt(M.n_fraud)} frauds (${kwd(M.fraud_kwd)})`, `Trained before ${M.trained_before}`, 'Model: scikit-learn boosted trees']}
        actions={(
          <>
            <Button component={Link} nativeButton={false} to="/models#fraud" variant="outlined" startIcon={<AccountTreeOutlined />}>Model details</Button>
            <Button variant="outlined" startIcon={<InfoOutlined />} onClick={() => setAbout(true)}>About this chart</Button>
          </>
        )}
      />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}>
        <KpiCard label="Score at this budget" icon={<SpeedOutlined />} tone="primary" value={res.score.toFixed(3)} progress={res.score}
          hint={`1.0 is a perfect list. Ranking: ${MODE_NAME[mode].toLowerCase()}.`} />
        <KpiCard label="Frauds caught" icon={<ShieldOutlined />} tone="success" value={`${fmt(res.caught)} of ${fmt(M.n_fraud)}`} progress={res.caught / M.n_fraud}
          hint={`${fmt(res.missed)} missed. ${kwd(res.kwd)} of fraud stopped.`} />
        <KpiCard label="Net saved" icon={<SavingsOutlined />} tone="info" value={fmt(res.net)} unit="KWD"
          hint={`Fraud stopped minus ${kwd(res.cost)} of review cost. A perfect list saves ${kwd(res.perfectNet)}.`} />
        <KpiCard label="Reviews with no fraud" icon={<ReportProblemOutlined />} tone="warning" value={fmt(res.wasted)}
          hint={K ? `${pct(res.wasted / K)} of the ${fmt(K)} payments reviewed (${pct(res.share)} of all payments).` : 'No payments reviewed yet.'} />
      </Box>

      <Alert severity="info" icon={<WarningAmberOutlined fontSize="inherit" />} sx={{ alignItems: 'center' }}>
        {K === 0
          ? <>With no reviews, nothing is saved. Drag the budget to see how many frauds the <b>{MODE_NAME[mode].toLowerCase()}</b> ranking catches.</>
          : <>Reviewing the top <b>{fmt(K)}</b> of {fmt(M.n_payments)} payments ({(100 * res.share).toFixed(2)}%) catches <b>{fmt(res.caught)} of {fmt(M.n_fraud)}</b> frauds worth <b>{kwd(res.kwd)}</b>.
            Reviews cost {kwd(res.cost)}, so the team nets <b>{kwd(res.net)}</b>{res.perfectNet > 0 ? <> of the {kwd(res.perfectNet)} a perfect list would save</> : null}.</>}
      </Alert>

      <ExplainerVideo title="How fraud triage works" subtitle="A 30-second explainer" seconds={30}
        src="/media/fraud-triage-explainer.mp4" poster="/media/fraud-triage-explainer-poster.jpg"
        points={[
          'The fraud team can review only a tiny share of payments, at 2 KWD each.',
          'Payments are ranked by chance of fraud times amount, so a big fraud outranks a small one.',
          'Only what was known at that moment is used: bursts of payments, new shops and new devices.',
        ]} />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px', xl: 'minmax(0, 1fr) 390px' }, alignItems: 'start' }}>
        <Panel title="3D model explorer" subtitle="Every dot is a payment the model never saw" flush
          sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}
          action={(
            <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => v && setView(v)} aria-label="Camera view">
              {VIEWS.map(([v, label]) => <ToggleButton key={v} value={v} sx={{ px: 1.5, whiteSpace: 'nowrap' }}>{label}</ToggleButton>)}
            </ToggleButtonGroup>
          )}>
          <ExplorerCanvas create={create} state={engineState} view={view} pinned={pinned} onPick={onPick} onKey={onKey} renderTip={renderTip}
            height={CANVAS_HEIGHT}
            hint="Drag to rotate · scroll to zoom · right-drag to pan · hover or click a dot · ← → change the budget"
            legend={<Legend items={legend} />} />
        </Panel>

        <Stack spacing={2.5}>
          <Panel title="Model controls" subtitle="Change what the 3D view and the numbers show">
            <Stack spacing={2.75}>
              <Box>
                <SectionLabel>1 · How the list is ranked</SectionLabel>
                <ToggleButtonGroup orientation="vertical" fullWidth exclusive size="small" value={mode} onChange={(_, v) => v && setMode(v)} aria-label="Ranking">
                  {MODES.map((m) => (
                    <ToggleButton key={m} value={m} sx={{ justifyContent: 'flex-start', textAlign: 'left', py: 1 }}>
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 650, color: 'inherit' }}>{MODE_NAME[m]}</Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>{MODE_HINT[m]}</Typography>
                      </Box>
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>

              <Box>
                <SectionLabel>2 · Review budget</SectionLabel>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
                  <Typography variant="h4">{fmt(K)}</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>payments reviewed · {pct(res.share)} of all</Typography>
                </Stack>
                <Slider value={K} min={0} max={KMAX} step={1} onChange={(_, v) => userK(v)} aria-label="Number of payments reviewed"
                  valueLabelDisplay="auto" valueLabelFormat={(v) => fmt(v)} marks={[{ value: M.k_official }]} sx={{ mt: 0.5 }} />
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  <Button size="small" variant="outlined" onClick={() => userK(M.k_tight)}>Tight ({fmt(M.k_tight)})</Button>
                  <Button size="small" variant="outlined" onClick={() => userK(M.k_official)}>Official 0.5% ({fmt(M.k_official)})</Button>
                  <Button size="small" variant={sweep.running ? 'contained' : 'outlined'} startIcon={sweep.running ? <Stop /> : <PlayArrow />} onClick={sweep.toggle}>
                    {sweep.running ? 'Stop' : 'Sweep'}
                  </Button>
                </Stack>
              </Box>

              <Box>
                <SectionLabel>3 · Colour by</SectionLabel>
                <Select size="small" fullWidth value={color} onChange={(e) => setColor(e.target.value)}>
                  {COLOR_MODES.map(([v, label]) => <MenuItem key={v} value={v}>{label}</MenuItem>)}
                </Select>
              </Box>

              <Box>
                <SectionLabel>Display</SectionLabel>
                <Stack>
                  <FormControlLabel control={<Switch size="small" checked={wall} onChange={(e) => setWall(e.target.checked)} />} label="Show the cut-off wall" />
                  <FormControlLabel control={<Switch size="small" checked={bulk} onChange={(e) => setBulk(e.target.checked)} />} label="Show ordinary payments" />
                  <FormControlLabel control={<Switch size="small" checked={rotate} onChange={(e) => setRotate(e.target.checked)} />} label="Auto-rotate" />
                </Stack>
              </Box>
            </Stack>
          </Panel>

          <Panel title="Selected payment" subtitle={pinned >= 0 ? model.when(pinned) : 'Click a dot or a table row to inspect it'}
            action={pinned >= 0 ? <IconButton size="small" aria-label="Clear the selection" onClick={() => setPinned(-1)}><Close fontSize="small" /></IconButton> : null}>
            {pinned < 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>Nothing selected yet. The card lists the readable warning signs behind the model's score.</Typography>
            ) : (
              <>
                <PaymentFacts model={model} i={pinned} mode={mode} K={K} />
                {kind && <Typography variant="body2" sx={{ mt: 1.5 }}>Kind of fraud (from the labels): <b>{kind}</b></Typography>}
                <SectionLabel>Warning signs present</SectionLabel>
                {signs.length ? (
                  <List dense disablePadding>
                    {signs.map((s) => (
                      <ListItem key={s} disableGutters sx={{ alignItems: 'flex-start', py: 0.25 }}>
                        <ListItemIcon sx={{ minWidth: 26, mt: 0.5 }}><WarningAmberOutlined sx={{ fontSize: 16 }} color="warning" /></ListItemIcon>
                        <ListItemText primary={s} slotProps={{ primary: { variant: 'body2' } }} />
                      </ListItem>
                    ))}
                  </List>
                ) : <Typography variant="body2" sx={{ color: 'text.secondary' }}>None of the usual warning signs: this looks like an ordinary payment.</Typography>}
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>Readable facts from the model's inputs, not an exact explanation of its score.</Typography>
              </>
            )}
          </Panel>
        </Stack>
      </Box>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px', xl: 'minmax(0, 1fr) 390px' }, alignItems: 'stretch' }}>
        <Panel title="Fraud value caught as the budget grows" subtitle="KWD of fraud stopped by each ranking. The amber line is the current budget">
          <GainChart ks={chart.ks} series={chart.series} K={dK} kmax={KMAX} activeId={mode} xLabel="Payments reviewed" yLabel="Fraud KWD caught" yFormat={(v) => fmt(v)}
            marks={[{ k: M.k_official, label: '0.5%' }]} height={320} />
        </Panel>
        <Panel title="Score by ranking" subtitle="At the current budget (1.0 is a perfect list)">
          <RankBars rows={MODES.map((m) => ({
            id: m, label: MODE_NAME[m], value: DATA.curves[m].score[dK], text: DATA.curves[m].score[dK].toFixed(3), color: SERIES_COLOR[m], active: m === mode,
          }))} />
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.5 }}>
            Multiplying the chance of fraud by the amount helps only a little over the probability alone; ranking by amount alone is far behind.
          </Typography>
        </Panel>
      </Box>

      <Panel title="Highest-ranked payments" subtitle={`The payments the “${MODE_NAME[mode].toLowerCase()}” ranking puts first. Click a row to find it in the 3D view`} flush>
        <BankGrid rows={rows} columns={columns} selected={pinned} onSelect={(id) => setPinned(id)} height={560} />
      </Panel>

      <AboutDialog open={about} onClose={() => setAbout(false)} model={model} />
    </Stack>
  );
}

export default function FraudPage() {
  const { data, error } = useDataset('fraud');
  const model = useMemo(() => (data ? prepareFraud(data) : null), [data]);
  if (error) return <PageError error={error} />;
  if (!model) return <PageLoading what="the fraud model data" />;
  return <FraudDashboard model={model} />;
}
