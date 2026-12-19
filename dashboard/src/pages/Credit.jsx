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
import { BarChart } from '@mui/x-charts/BarChart';
import AccountTreeOutlined from '@mui/icons-material/AccountTreeOutlined';
import Close from '@mui/icons-material/Close';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import NotificationsActiveOutlined from '@mui/icons-material/NotificationsActiveOutlined';
import PlayArrow from '@mui/icons-material/PlayArrow';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import Stop from '@mui/icons-material/Stop';
import TaskAltOutlined from '@mui/icons-material/TaskAltOutlined';
import TrendingUpOutlined from '@mui/icons-material/TrendingUpOutlined';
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
import { compact, fmt, hex, kwd, pct, thin } from '../format.js';
import { GROUP_NAME, MODES, MODE_HINT, MODE_NAME, PRODUCT, prepareCredit } from '../models/credit.js';
import { brand, series as palette } from '../theme.js';
import { COL, PROD_COL, createCreditExplorer } from '../three/creditScene.js';

const VIEWS = [['iso', '3D'], ['front', 'Lateness × risk'], ['side', 'Cash × risk']];
const COLOR_MODES = [['outcome', 'Outcome of the watch list'], ['truth', 'Truth: defaulted or not'], ['product', 'Product']];
const SERIES_COLOR = { model: palette.model, late: palette.amount };
const RESULT_LABELS = { caught: 'Default caught', cleared: 'Watched, no default', missed: 'Default missed', below: 'Not watched' };
// The 3D panel stays in view (sticky) while the controls and the selected-account card scroll next to it.
const CANVAS_HEIGHT = { xs: 440, md: 540, lg: 'clamp(480px, calc(100vh - 190px), 780px)' };

function SectionLabel({ children }) {
  return <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 0.75 }}>{children}</Typography>;
}

function AccountFacts({ model, i, mode, K }) {
  const { P, RANK, KMAX } = model;
  const r = RANK[mode][i], on = r > 0 && r <= K;
  return (
    <Box>
      <Stack direction="row" spacing={0.75} sx={{ mb: 1.25 }}>
        <Chip size="small" color={P.y[i] ? 'error' : 'default'} label={P.y[i] ? 'DEFAULTED' : 'No default'} />
        <Chip size="small" variant="outlined" color={on ? 'warning' : 'default'} label={on ? 'On the watch list' : 'Not watched'} />
      </Stack>
      <Facts dense rows={[
        ['Product', PRODUCT[P.prod[i]]],
        ['Balance', kwd(P.bal[i])],
        ['Days late today', String(P.dpd[i])],
        ['Chance of default', pct(P.p[i])],
        [`Rank (${MODE_NAME[mode].toLowerCase()})`, r ? `#${fmt(r)}` : `beyond #${fmt(KMAX)}`],
      ]} />
    </Box>
  );
}

function AboutDialog({ open, onClose, model }) {
  const { M } = model;
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth scroll="paper">
      <DialogTitle>About this chart</DialogTitle>
      <DialogContent dividers>
        <Typography gutterBottom sx={{ color: 'text.secondary' }}>Competition data. The outcomes shown are what really happened.</Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>What you are looking at</Typography>
        <Typography variant="body2" sx={{ mb: 2 }}>
          Every dot is one loan or card that was <b>not yet 90 days late on {M.snapshot}</b>. The model learned only from snapshots up to 31 May 2025, so it <b>never saw these accounts
          or their outcomes</b>. Red and green dots are accounts that really reached 90+ days late within the next six month-ends ({M.outcome_window}).
        </Typography>
        <Typography variant="body2">
          The axes are: <b>days late today</b> (left to right), the model's <b>chance of default</b> (bottom to top, log scale) and <b>cash withdrawn as a share of the customer's usual salary</b> (front to back),
          one of the cash-flow signals the model uses.
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>The cut-off plane</Typography>
        <Typography variant="body2">
          The watch list is the top of the ranking. With the model, the cut is a flat plane across the risk axis: everything above it is on the list. With lateness only, it is an upright plane
          across the days-late axis. Slide the list size and the plane moves.
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>Why this page exists</Typography>
        <Typography variant="body2">
          Many defaults come from accounts that are <b>current today</b>. Lateness alone cannot see them (try the lateness-only ranking and watch the number under &ldquo;from accounts that were current&rdquo;).
          The model finds some of them through cash-flow signals such as salary credits and cash withdrawals.
        </Typography>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>What is exact and what is a sample</Typography>
        <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2' }}>
          <li>The numbers are computed on <b>all</b> {fmt(M.n_accounts)} accounts of the snapshot. The score, ranking skill and loss error match the official scoring code (<code>tools/local_score.py</code>).</li>
          <li>For drawing, we show every account that defaulted, the accounts the model ranks highest, and a random sample of the rest. The table lists the highest-ranked accounts among the ones drawn.</li>
          <li>&ldquo;What the model leans on&rdquo; shuffles one group of features at a time and shows how much the ranking quality (average precision) drops.</li>
          <li>&ldquo;Warning signs&rdquo; on a selected account are readable facts from the model's inputs, not an exact explanation of its score.</li>
        </Box>
        <Typography variant="subtitle2" sx={{ mt: 2 }}>Be careful</Typography>
        <Typography variant="body2">
          This is a check on one past snapshot. The real test is the future (June to November 2026), where the board score has been lower and its loss error higher.
        </Typography>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}

function CreditDashboard({ model }) {
  const { DATA, M, P, N, KMAX, RANK } = model;
  const q = useMemo(() => new URLSearchParams(window.location.hash.slice(1)), []);          // deep links: /credit#mode=late&k=1155&view=front
  const clampK = useCallback((k) => Math.max(0, Math.min(KMAX, Math.round(Number(k) || 0))), [KMAX]);

  const [mode, setMode] = useState(MODES.includes(q.get('mode')) ? q.get('mode') : 'model');
  const [K, setK] = useState(q.has('k') ? clampK(q.get('k')) : M.k_default);
  const [color, setColor] = useState(COLOR_MODES.some(([v]) => v === q.get('color')) ? q.get('color') : 'outcome');
  const [view, setView] = useState(VIEWS.some(([v]) => v === q.get('view')) ? q.get('view') : 'iso');
  const [wall, setWall] = useState(q.get('wall') !== '0');
  const [bulk, setBulk] = useState(q.get('bulk') !== '0');
  const [rotate, setRotate] = useState(false);
  const [pinned, setPinned] = useState(q.has('sel') && +q.get('sel') >= 0 && +q.get('sel') < N ? +q.get('sel') : -1);
  const [about, setAbout] = useState(false);

  const setBudget = useCallback((k) => setK(clampK(k)), [clampK]);
  const sweep = useSweep(setBudget, KMAX, 7000);
  const stopSweep = sweep.stop;
  const userK = useCallback((k) => { stopSweep(); setBudget(k); }, [stopSweep, setBudget]);
  const dK = useDeferredValue(K);

  const res = useMemo(() => model.results(mode, K), [model, mode, K]);
  const engineState = useMemo(() => ({ mode, K, color, wall, bulk, autoRotate: rotate }), [mode, K, color, wall, bulk, rotate]);
  const create = useCallback((host, handlers) => createCreditExplorer(host, model, handlers), [model]);

  const onKey = useCallback((e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    userK(K + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1));
    e.preventDefault();
  }, [K, userK]);
  const onPick = useCallback((i) => setPinned((p) => (i < 0 || i === p ? -1 : i)), []);

  const legend = useMemo(() => {
    const item = (c, label) => ({ color: hex(c), label });
    if (color === 'outcome') return [item(COL.caught, 'Default caught'), item(COL.missed, 'Default missed'), item(COL.alarm, 'Watched, no default'), item(COL.normal, 'No default (a sample)')];
    if (color === 'truth') return [item(COL.bad, 'Defaulted'), item(COL.normal, 'Did not default (a sample)')];
    return PRODUCT.map((t, i) => item(PROD_COL[i], t));
  }, [color]);

  const chart = useMemo(() => {
    const ks = thin(Array.from({ length: KMAX + 1 }, (_, i) => i));
    const line = (id, label, data, colour, dashed) => ({ id, label, data, color: colour, dashed });
    return {
      ks,
      series: [
        line('perfect', 'Perfect list', thin(DATA.perfect.caught), palette.perfect, true),
        line('random', 'Picking at random', ks.map((k) => (k * M.n_defaults) / M.n_accounts), palette.random, true),
        ...MODES.map((m) => line(m, MODE_NAME[m], thin(DATA.curves[m].caught), SERIES_COLOR[m])),
      ],
    };
  }, [DATA, M, KMAX]);

  const rows = useMemo(() => model.order(mode).map((i) => ({
    id: i, rank: RANK[mode][i], product: PRODUCT[P.prod[i]], dpd: P.dpd[i], bal: P.bal[i], p: P.p[i], signs: model.chips(i),
  })), [model, mode, RANK, P]);

  const columns = useMemo(() => [
    { field: 'rank', headerName: 'Rank', type: 'number', width: 76, headerAlign: 'left', align: 'left', valueFormatter: (v) => `#${fmt(v)}` },
    { field: 'product', headerName: 'Product', width: 140 },
    { field: 'dpd', headerName: 'Days late', type: 'number', width: 104 },
    { field: 'bal', headerName: 'Balance (KWD)', type: 'number', width: 140, valueFormatter: (v) => fmt(v) },
    { field: 'p', headerName: 'Chance of default', type: 'number', width: 156, valueFormatter: (v) => pct(v) },
    { field: 'signs', headerName: 'Warning signs', flex: 1, minWidth: 230, sortable: false, renderCell: ({ value }) => <SignChips items={value} /> },
    {
      field: 'status', headerName: 'Result at this list size', width: 192,
      valueGetter: (_, row) => model.status(row.id, mode, dK),
      renderCell: ({ value }) => <StatusChip status={value} labels={RESULT_LABELS} />,
    },
  ], [model, mode, dK]);

  const groupMax = Math.max(...DATA.importance.map((r) => r.drop), 1e-9);
  const signs = pinned >= 0 ? model.signs(pinned) : [];
  const renderTip = (i) => <AccountFacts model={model} i={i} mode={mode} K={K} />;

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Credit early warning"
        description="Which loans and cards are heading for 90+ days late? Every dot is an account the model had never seen."
        chips={[`Snapshot ${M.snapshot}`, `Outcome window ${M.outcome_window}`, `${fmt(M.n_accounts)} accounts`, `${fmt(M.n_defaults)} defaults (${pct(M.default_rate)})`, 'Model: scikit-learn boosted trees']}
        actions={(
          <>
            <Button component={Link} nativeButton={false} to="/models#credit" variant="outlined" startIcon={<AccountTreeOutlined />}>Model details</Button>
            <Button variant="outlined" startIcon={<InfoOutlined />} onClick={() => setAbout(true)}>About this chart</Button>
          </>
        )}
      />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}>
        <KpiCard label="Defaults caught" icon={<TaskAltOutlined />} tone="success" value={`${fmt(res.caught)} of ${fmt(M.n_defaults)}`} progress={res.recall}
          hint={`${(100 * res.recall).toFixed(0)}% of the defaults are on the list. ${fmt(res.missed)} missed.`} />
        <KpiCard label="From current accounts" icon={<NotificationsActiveOutlined />} tone="primary" value={`${fmt(res.current)} of ${fmt(M.defaults_current)}`} progress={res.current / M.defaults_current}
          hint="Defaults from accounts that were current today. Lateness alone cannot see these." />
        <KpiCard label="Loss covered" icon={<SavingsOutlined />} tone="info" value={fmt(res.loss)} unit="KWD" progress={res.loss / M.loss_kwd}
          hint={`Real loss on the accounts caught, of ${kwd(M.loss_kwd)} lost on all defaults in the window.`} />
        <KpiCard label="Lift vs random" icon={<TrendingUpOutlined />} tone="warning" value={K ? `${res.lift.toFixed(1)}×` : '–'}
          hint={`Better than picking accounts at random. ${fmt(res.wasted)} watched accounts did not default (${pct(res.share)} of all accounts are watched).`} />
      </Box>

      <Alert severity="info" icon={<WarningAmberOutlined fontSize="inherit" />} sx={{ alignItems: 'center' }}>
        {K === 0
          ? <>With an empty list nothing is caught. Drag the list size to see how many defaults the <b>{MODE_NAME[mode].toLowerCase()}</b> ranking finds.</>
          : <>Watching the top <b>{fmt(K)}</b> accounts ({(100 * res.share).toFixed(1)}%) catches <b>{fmt(res.caught)} of {fmt(M.n_defaults)}</b> defaults, {res.lift.toFixed(1)} times better than picking at random.
            {' '}<b>{fmt(res.current)}</b> of them were <b>current</b> today: {mode === 'model' ? 'lateness alone cannot see these, the cash-flow and payment signals can.' : 'a lateness-only list finds almost none of these.'}</>}
      </Alert>

      <ExplainerVideo title="How the credit model works" subtitle="A 60-second explainer" seconds={60}
        src="/media/credit-model-explainer.mp4" poster="/media/credit-model-explainer-poster.jpg"
        points={[
          'Lateness is the strongest warning, but nearly half of all defaults come from accounts that are current today.',
          'The model reads cash flow instead: salary credits, cash withdrawals, short payments and trouble on other accounts.',
          'Every account gets a probability of reaching 90+ days late within six months.',
        ]}
        note="The video was made earlier in the project. It mentions 58 signals, 300 trees and a score of about 0.65. The final model uses 78 signals and averages 3 models of 500 trees (see Models explained); the story is the same." />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px', xl: 'minmax(0, 1fr) 390px' }, alignItems: 'start' }}>
        <Panel title="3D model explorer" subtitle="Every dot is an account the model never saw" flush
          sx={{ position: { lg: 'sticky' }, top: { lg: 88 } }}
          action={(
            <ToggleButtonGroup size="small" exclusive value={view} onChange={(_, v) => v && setView(v)} aria-label="Camera view">
              {VIEWS.map(([v, label]) => <ToggleButton key={v} value={v} sx={{ px: 1.5, whiteSpace: 'nowrap' }}>{label}</ToggleButton>)}
            </ToggleButtonGroup>
          )}>
          <ExplorerCanvas create={create} state={engineState} view={view} pinned={pinned} onPick={onPick} onKey={onKey} renderTip={renderTip}
            height={CANVAS_HEIGHT}
            hint="Drag to rotate · scroll to zoom · right-drag to pan · hover or click a dot · ← → change the list size"
            legend={<Legend items={legend} />} />
        </Panel>

        <Stack spacing={2.5}>
          <Panel title="Model controls" subtitle="Change what the 3D view and the numbers show">
            <Stack spacing={2.75}>
              <Box>
                <SectionLabel>1 · How the watch list is ranked</SectionLabel>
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
                <SectionLabel>2 · Watch-list size</SectionLabel>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
                  <Typography variant="h4">{fmt(K)}</Typography>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>accounts · {(100 * res.share).toFixed(1)}% of all</Typography>
                </Stack>
                <Slider value={K} min={0} max={KMAX} step={1} onChange={(_, v) => userK(v)} aria-label="Number of accounts on the watch list"
                  valueLabelDisplay="auto" valueLabelFormat={(v) => fmt(v)} marks={[{ value: M.k_default }]} sx={{ mt: 0.5 }} />
                <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
                  <Button size="small" variant="outlined" onClick={() => userK(M.k_default)}>Top 5% ({fmt(M.k_default)})</Button>
                  <Button size="small" variant="outlined" onClick={() => userK(M.n_defaults)}>As many as defaults ({fmt(M.n_defaults)})</Button>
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
                  <FormControlLabel control={<Switch size="small" checked={wall} onChange={(e) => setWall(e.target.checked)} />} label="Show the cut-off plane" />
                  <FormControlLabel control={<Switch size="small" checked={bulk} onChange={(e) => setBulk(e.target.checked)} />} label="Show accounts that did not default" />
                  <FormControlLabel control={<Switch size="small" checked={rotate} onChange={(e) => setRotate(e.target.checked)} />} label="Auto-rotate" />
                </Stack>
              </Box>
            </Stack>
          </Panel>

          <Panel title="Selected account" subtitle={pinned >= 0 ? `Account sample #${fmt(pinned + 1)}` : 'Click a dot or a table row to inspect it'}
            action={pinned >= 0 ? <IconButton size="small" aria-label="Clear the selection" onClick={() => setPinned(-1)}><Close fontSize="small" /></IconButton> : null}>
            {pinned < 0 ? (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>Nothing selected yet. The card lists the readable warning signs behind the model's score.</Typography>
            ) : (
              <>
                <AccountFacts model={model} i={pinned} mode={mode} K={K} />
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
                ) : <Typography variant="body2" sx={{ color: 'text.secondary' }}>None of the usual warning signs: this looks like an ordinary account.</Typography>}
                <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 1 }}>Readable facts from the model's inputs, not an exact explanation of its score.</Typography>
              </>
            )}
          </Panel>
        </Stack>
      </Box>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px', xl: 'minmax(0, 1fr) 390px' }, alignItems: 'stretch' }}>
        <Panel title="Defaults caught as the list grows" subtitle="Accounts that really reached 90+ days late, found by each ranking. The amber line is the current list size">
          <GainChart ks={chart.ks} series={chart.series} K={dK} kmax={KMAX} activeId={mode} xLabel="Accounts on the watch list" yLabel="Defaults caught"
            marks={[{ k: M.k_default, label: 'top 5%' }]} height={320} />
        </Panel>
        <Panel title="Defaults caught, by ranking" subtitle="At the current list size">
          <RankBars rows={MODES.map((m) => {
            const caught = DATA.curves[m].caught[dK];
            return { id: m, label: MODE_NAME[m], value: caught / M.n_defaults, text: `${(100 * caught / M.n_defaults).toFixed(0)}% (${fmt(caught)})`, color: SERIES_COLOR[m], active: m === mode };
          })} />
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 2.5 }}>
            A lateness-only list is a simple floor: it can only see accounts that are already late.
          </Typography>
        </Panel>
      </Box>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' }, alignItems: 'stretch' }}>
        <Panel title="Is the risk honest?" subtitle="Ten equal groups of accounts, safest to riskiest: loss the model expects versus loss that happened (KWD)">
          <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 1.5, flexWrap: 'wrap' }}>
            <Chip variant="outlined" label={`Score ${M.score.toFixed(3)}`} />
            <Chip variant="outlined" label={`Ranking skill ${M.skill.toFixed(3)}`} />
            <Chip variant="outlined" label={`Loss error ${M.lce.toFixed(3)}`} />
          </Stack>
          <BarChart
            height={300}
            xAxis={[{ data: DATA.calibration.map((_, i) => String(i + 1)), scaleType: 'band', label: 'Risk group (1 = safest)' }]}
            yAxis={[{ width: 62, valueFormatter: (v) => compact(v) }]}
            series={[
              { data: DATA.calibration.map((r) => r.expected_kwd), label: 'Model expects', color: palette.model, valueFormatter: (v) => kwd(v) },
              { data: DATA.calibration.map((r) => r.actual_kwd), label: 'Really lost', color: palette.loss, valueFormatter: (v) => kwd(v) },
            ]}
            grid={{ horizontal: true }}
            margin={{ top: 10, right: 12, bottom: 6, left: 4 }}
            skipAnimation
            sx={{ '& .MuiChartsGrid-line': { stroke: '#e9edf4' } }}
          />
        </Panel>
        <Panel title="What the model leans on" subtitle="Drop in average precision when one group of inputs is shuffled on the accounts shown">
          <RankBars dense rows={DATA.importance.map((r) => ({
            id: r.group, label: GROUP_NAME[r.group] || r.group, value: Math.max(0, r.drop) / groupMax, text: r.drop.toFixed(3), color: brand.blue, active: false,
          }))} />
        </Panel>
      </Box>

      <Panel title="Highest-ranked accounts" subtitle={`The accounts the “${MODE_NAME[mode].toLowerCase()}” ranking puts first. Click a row to find it in the 3D view`} flush>
        <BankGrid rows={rows} columns={columns} selected={pinned} onSelect={(id) => setPinned(id)} height={560} />
      </Panel>

      <AboutDialog open={about} onClose={() => setAbout(false)} model={model} />
    </Stack>
  );
}

export default function CreditPage() {
  const { data, error } = useDataset('credit');
  const model = useMemo(() => (data ? prepareCredit(data) : null), [data]);
  if (error) return <PageError error={error} />;
  if (!model) return <PageLoading what="the credit model data" />;
  return <CreditDashboard model={model} />;
}
