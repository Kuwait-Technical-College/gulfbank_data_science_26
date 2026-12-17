import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import MuiLink from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import ArrowForward from '@mui/icons-material/ArrowForward';
import CreditScoreOutlined from '@mui/icons-material/CreditScoreOutlined';
import GppMaybeOutlined from '@mui/icons-material/GppMaybeOutlined';
import SpeedOutlined from '@mui/icons-material/SpeedOutlined';
import TaskAltOutlined from '@mui/icons-material/TaskAltOutlined';

import { PageError, PageLoading } from '../components/DataState.jsx';
import Facts from '../components/Facts.jsx';
import GainChart from '../components/GainChart.jsx';
import KpiCard from '../components/KpiCard.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import { useDataset } from '../data.js';
import { fmt, kwd, pct, thin } from '../format.js';
import { MODES as CREDIT_MODES, MODE_NAME as CREDIT_NAME, prepareCredit } from '../models/credit.js';
import { MODES as FRAUD_MODES, MODE_NAME as FRAUD_NAME, prepareFraud } from '../models/fraud.js';
import { series as palette } from '../theme.js';

const FRAUD_COLOR = { value: palette.model, prob: palette.prob, amount: palette.amount };
const CREDIT_COLOR = { model: palette.model, late: palette.amount };
const head = { fontWeight: 650, color: 'text.secondary', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' };

function Overview({ fraud, credit }) {
  const FM = fraud.M, CM = credit.M, FD = fraud.DATA, CD = credit.DATA;
  const f = useMemo(() => fraud.results('value', FM.k_official), [fraud, FM]);
  const c = useMemo(() => credit.results('model', CM.k_default), [credit, CM]);

  const fraudChart = useMemo(() => ({
    ks: thin(Array.from({ length: fraud.KMAX + 1 }, (_, i) => i)),
    series: [
      { id: 'perfect', label: 'Perfect list', data: thin(FD.perfect.gain), color: palette.perfect, dashed: true },
      ...FRAUD_MODES.map((m) => ({ id: m, label: FRAUD_NAME[m], data: thin(FD.curves[m].caught_kwd), color: FRAUD_COLOR[m] })),
    ],
  }), [fraud, FD]);

  const creditChart = useMemo(() => {
    const ks = thin(Array.from({ length: credit.KMAX + 1 }, (_, i) => i));
    return {
      ks,
      series: [
        { id: 'perfect', label: 'Perfect list', data: thin(CD.perfect.caught), color: palette.perfect, dashed: true },
        { id: 'random', label: 'Picking at random', data: ks.map((k) => (k * CM.n_defaults) / CM.n_accounts), color: palette.random, dashed: true },
        ...CREDIT_MODES.map((m) => ({ id: m, label: CREDIT_NAME[m], data: thin(CD.curves[m].caught), color: CREDIT_COLOR[m] })),
      ],
    };
  }, [credit, CD, CM]);

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Overview"
        description="Two leaks in a bank's money, one model for each: customers who stop paying (spotted six months early) and card fraud (the team can review only 0.5% of payments)."
        chips={['Competition data', `Fraud check ${FM.period}`, `Credit snapshot ${CM.snapshot}`]}
      />

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', lg: 'repeat(4, 1fr)' } }}>
        <KpiCard label="Fraud score" icon={<SpeedOutlined />} tone="primary" value={f.score.toFixed(3)} progress={f.score}
          hint={`At the official budget of ${fmt(FM.k_official)} reviews. 1.0 is a perfect list.`} />
        <KpiCard label="Frauds caught" icon={<GppMaybeOutlined />} tone="success" value={`${fmt(f.caught)} of ${fmt(FM.n_fraud)}`} progress={f.caught / FM.n_fraud}
          hint={`${kwd(f.net)} net saved after review costs.`} />
        <KpiCard label="Credit score" icon={<CreditScoreOutlined />} tone="primary" value={CM.score.toFixed(3)} progress={CM.score}
          hint={`Ranking skill ${CM.skill.toFixed(3)}, loss error ${CM.lce.toFixed(3)}.`} />
        <KpiCard label="Defaults caught" icon={<TaskAltOutlined />} tone="success" value={`${fmt(c.caught)} of ${fmt(CM.n_defaults)}`} progress={c.recall}
          hint={`On the top-5% watch list. ${fmt(c.current)} came from accounts that were current today.`} />
      </Box>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' } }}>
        <Panel title="Fraud triage (Task 2)" subtitle="Which payments the fraud team reviews"
          action={<Button component={Link} nativeButton={false} to="/fraud" endIcon={<ArrowForward />}>Open</Button>}>
          <GainChart ks={fraudChart.ks} series={fraudChart.series} K={FM.k_official} kmax={fraud.KMAX} activeId="value" xLabel="Payments reviewed" yLabel="Fraud KWD caught"
            marks={[]} height={260} />
          <Box sx={{ mt: 2 }}>
            <Facts rows={[
              ['Check period', FM.period],
              ['Payments scored', fmt(FM.n_payments)],
              ['Official budget', `${fmt(FM.k_official)} reviews (${pct(f.share)})`],
              ['Fraud stopped', kwd(f.kwd)],
              ['Review cost', kwd(f.cost)],
            ]} />
          </Box>
        </Panel>

        <Panel title="Credit early warning (Task 1)" subtitle="Which accounts are heading for 90+ days late"
          action={<Button component={Link} nativeButton={false} to="/credit" endIcon={<ArrowForward />}>Open</Button>}>
          <GainChart ks={creditChart.ks} series={creditChart.series} K={CM.k_default} kmax={credit.KMAX} activeId="model" xLabel="Accounts on the watch list" yLabel="Defaults caught"
            marks={[]} height={260} />
          <Box sx={{ mt: 2 }}>
            <Facts rows={[
              ['Snapshot', CM.snapshot],
              ['Outcome window', CM.outcome_window],
              ['Accounts scored', fmt(CM.n_accounts)],
              ['Watch list', `${fmt(CM.k_default)} accounts (top 5%)`],
              ['Loss covered', `${kwd(c.loss)} of ${kwd(CM.loss_kwd)}`],
            ]} />
          </Box>
        </Panel>
      </Box>

      <Panel title="Our models against simple baselines" subtitle="Each baseline is what you would do without a model" flush>
        <Box sx={{ display: 'grid', gap: 0, gridTemplateColumns: { xs: '1fr', lg: 'repeat(2, minmax(0, 1fr))' } }}>
          <Box sx={{ overflowX: 'auto', borderRight: { lg: '1px solid' }, borderColor: 'divider' }}>
            <Typography variant="subtitle2" sx={{ px: 2.5, pt: 2 }}>Fraud: at the official budget of {fmt(FM.k_official)} reviews</Typography>
            <Table size="small" aria-label="Fraud rankings">
              <TableHead><TableRow>
                <TableCell sx={head}>Ranking</TableCell><TableCell sx={head} align="right">Score</TableCell><TableCell sx={head} align="right">Frauds caught</TableCell><TableCell sx={head} align="right">Net saved (KWD)</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {FRAUD_MODES.map((m) => {
                  const r = fraud.results(m, FM.k_official);
                  return (
                    <TableRow key={m} selected={m === 'value'}>
                      <TableCell>{FRAUD_NAME[m]} {m === 'value' && <Chip size="small" color="primary" label="Ours" sx={{ ml: 0.5, height: 20 }} />}</TableCell>
                      <TableCell align="right">{r.score.toFixed(3)}</TableCell>
                      <TableCell align="right">{fmt(r.caught)}</TableCell>
                      <TableCell align="right">{fmt(r.net)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
          <Box sx={{ overflowX: 'auto' }}>
            <Typography variant="subtitle2" sx={{ px: 2.5, pt: 2 }}>Credit: on the top-5% watch list ({fmt(CM.k_default)} accounts)</Typography>
            <Table size="small" aria-label="Credit rankings">
              <TableHead><TableRow>
                <TableCell sx={head}>Ranking</TableCell><TableCell sx={head} align="right">Defaults caught</TableCell><TableCell sx={head} align="right">Share of defaults</TableCell><TableCell sx={head} align="right">Lift</TableCell>
              </TableRow></TableHead>
              <TableBody>
                {CREDIT_MODES.map((m) => {
                  const r = credit.results(m, CM.k_default);
                  return (
                    <TableRow key={m} selected={m === 'model'}>
                      <TableCell>{CREDIT_NAME[m]} {m === 'model' && <Chip size="small" color="primary" label="Ours" sx={{ ml: 0.5, height: 20 }} />}</TableCell>
                      <TableCell align="right">{fmt(r.caught)}</TableCell>
                      <TableCell align="right">{(100 * r.recall).toFixed(0)}%</TableCell>
                      <TableCell align="right">{r.lift.toFixed(1)}×</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        </Box>
      </Panel>

      <Panel title="How to read these numbers">
        <Box component="ul" sx={{ m: 0, pl: 2.5, typography: 'body2', '& li': { mb: 0.75 } }}>
          <li>Every figure is a check on past data the models had not seen during training. The real test runs on June to November 2026, where fraud and defaults may look different.</li>
          <li>The numbers are exact over all payments and accounts of the check and match the official scoring code. The dots in the 3D views are a sample used for drawing.</li>
          <li>The credit score is ranking skill reduced by the loss error: a model must rank accounts well <i>and</i> state honest KWD losses.</li>
          <li>The fraud score is the share of the best possible net saving that the review list achieves, with each review costing 2 KWD.</li>
          <li>Both models are scikit-learn gradient-boosted trees: the fraud model is one model plus three safety-net rules, the credit model is three models averaged. <MuiLink component={Link} to="/models">Models explained</MuiLink> shows the exact settings and the libraries we tried or left out.</li>
        </Box>
      </Panel>
    </Stack>
  );
}

export default function OverviewPage() {
  const fraudData = useDataset('fraud');
  const creditData = useDataset('credit');
  const fraud = useMemo(() => (fraudData.data ? prepareFraud(fraudData.data) : null), [fraudData.data]);
  const credit = useMemo(() => (creditData.data ? prepareCredit(creditData.data) : null), [creditData.data]);
  const error = fraudData.error || creditData.error;
  if (error) return <PageError error={error} />;
  if (!fraud || !credit) return <PageLoading />;
  return <Overview fraud={fraud} credit={credit} />;
}
