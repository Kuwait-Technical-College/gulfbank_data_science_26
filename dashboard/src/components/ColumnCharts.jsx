import { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { BarChart } from '@mui/x-charts/BarChart';

import { compact, fmt } from '../format.js';
import { brand } from '../theme.js';

const KIND_TEXT = {
  category: 'Rows per value', top: 'The most frequent values', values: 'Rows per value', time: 'Rows per month', histogram: 'How the values are spread',
};
const num = (v) => (v == null ? '' : Math.abs(v) >= 1000 ? compact(v) : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));

// The chart of one column. It follows the grid's filter; clicking a bar filters the grid to that value (or range, or month).
function ColumnCard({ ds, table, column, filterKey, onPick }) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [mode, setMode] = useState('rows');

  useEffect(() => {
    const ctl = new AbortController();
    const q = new URLSearchParams({ ds, table, column: column.name });
    if (filterKey) q.set('filter', filterKey);
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(`/api/explorer/profile?${q}`, { signal: ctl.signal })
      .then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(new Error(j.error || r.statusText)))))
      .then((data) => setState({ data, error: null, loading: false }))
      .catch((e) => { if (e.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e })); });
    return () => ctl.abort();
  }, [ds, table, column.name, filterKey]);

  const d = state.data;
  const items = d ? d.items : [];
  const hasRate = Boolean(d && d.hasLabels && items.some((i) => i.l > 0));
  const rate = mode === 'rate' && hasRate;
  const overall = useMemo(() => {
    const f = items.reduce((n, i) => n + (i.f || 0), 0), l = items.reduce((n, i) => n + (i.l || 0), 0);
    return l ? (100 * f) / l : 0;
  }, [items]);

  const horizontal = d && (d.kind === 'category' || d.kind === 'top');
  const labels = items.map((i) => (typeof i.label === 'number' ? num(i.from) : i.label));
  const values = items.map((i) => (rate ? (i.l ? (100 * i.f) / i.l : 0) : i.n));
  const fmtVal = (v) => (rate ? `${Number(v).toFixed(2)}%` : fmt(v));
  const series = [{ data: values, color: rate ? brand.red : brand.blue, valueFormatter: (v) => (v == null ? '' : fmtVal(v)) }];
  const axisFmt = (v, ctx) => (ctx && ctx.location === 'tick' ? (rate ? `${v}%` : compact(v)) : fmtVal(v));
  const click = (_, { dataIndex }) => onPick(column, d, items[dataIndex], dataIndex === items.length - 1);

  return (
    <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 2, bgcolor: 'background.paper', minWidth: 0, position: 'relative' }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'flex-start', mb: 0.5 }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: '0.9rem' }}>{column.name}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', lineHeight: 1.35 }}>{column.means}</Typography>
        </Box>
        {hasRate && (
          <ToggleButtonGroup exclusive size="small" value={mode} onChange={(_, v) => v && setMode(v)} aria-label={`Chart of ${column.name}`}>
            <ToggleButton value="rows" sx={{ py: 0.1, px: 1, fontSize: '0.72rem' }}>Rows</ToggleButton>
            <ToggleButton value="rate" sx={{ py: 0.1, px: 1, fontSize: '0.72rem' }}>Fraud rate</ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>
      <Box sx={{ minHeight: 4 }}>{state.loading && <LinearProgress />}</Box>

      {state.error && <Typography color="error" variant="body2" sx={{ py: 3 }}>{state.error.message}</Typography>}
      {d && d.kind === 'empty' && <Typography variant="body2" sx={{ color: 'text.secondary', py: 6, textAlign: 'center' }}>No values in the rows shown.</Typography>}
      {d && d.kind === 'unique' && (
        <Typography variant="body2" sx={{ color: 'text.secondary', py: 5, textAlign: 'center' }}>
          Every value is different: an ID, so there is no shape to chart. Filter the table by it to follow one {column.name.replace(/_id$/, '').replace('txn', 'payment')}.
        </Typography>
      )}
      {d && d.kind !== 'empty' && d.kind !== 'unique' && (
        <Box sx={{ opacity: state.loading ? 0.45 : 1, transition: 'opacity .2s' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            {rate ? `Share of labelled payments that are fraud (overall ${overall.toFixed(2)}%)` : KIND_TEXT[d.kind]}
          </Typography>
          <BarChart
            height={horizontal ? Math.max(170, 26 * items.length + 40) : 210}
            layout={horizontal ? 'horizontal' : 'vertical'}
            {...(horizontal
              ? { yAxis: [{ scaleType: 'band', data: labels, width: 96 }], xAxis: [{ valueFormatter: axisFmt, tickNumber: 5 }] }
              : { xAxis: [{ scaleType: 'band', data: labels, tickLabelInterval: (_, i) => i % Math.ceil(items.length / 6) === 0 }],
                  yAxis: [{ width: 48, valueFormatter: axisFmt }] })}
            series={series}
            grid={{ [horizontal ? 'vertical' : 'horizontal']: true }}
            margin={{ top: 8, right: 12, bottom: 4, left: 4 }}
            skipAnimation hideLegend
            onItemClick={click}
            sx={{ '& .MuiChartsGrid-line': { stroke: '#e9edf4' }, '& .MuiBarElement-root': { cursor: 'pointer' } }}
          />
          <Stack direction="row" useFlexGap sx={{ gap: 0.75, flexWrap: 'wrap', mt: 0.5 }}>
            <Chip size="small" variant="outlined" label={`${fmt(d.total - d.nulls)} filled`} />
            {d.nulls > 0 && <Chip size="small" variant="outlined" label={`${fmt(d.nulls)} blank`} />}
            {d.min != null && <Chip size="small" variant="outlined" label={`min ${num(d.min)} · avg ${num(d.avg)} · max ${num(d.max)}`} />}
            {d.zeros > 0 && d.kind !== 'values' && <Chip size="small" variant="outlined" label={`${fmt(d.zeros)} are 0`} />}
            {d.distinct != null ? <Chip size="small" variant="outlined" label={`${d.distinct} different`} /> : <Chip size="small" variant="outlined" label={`more than 40 different${d.kind === 'top' ? ' (top 12 shown)' : ''}`} />}
            {d.kind === 'histogram' && (d.below > 0 || d.above > 0) && (
              <Chip size="small" variant="outlined" label={`not shown: ${fmt(d.below)} below ${num(d.lo)}, ${fmt(d.above)} above ${num(d.hi)}`} />
            )}
          </Stack>
        </Box>
      )}
    </Box>
  );
}

export default function ColumnCharts({ ds, table, filterModel, onPick }) {
  // Only filters that really restrict rows count (a half-filled filter row is ignored by the server too)
  const filterKey = useMemo(() => {
    const items = filterModel.items.filter((i) => (i.value !== undefined && i.value !== '' && !(Array.isArray(i.value) && !i.value.length)) || i.operator === 'isEmpty' || i.operator === 'isNotEmpty');
    return items.length ? JSON.stringify({ items, logicOperator: filterModel.logicOperator || 'and' }) : '';
  }, [filterModel]);
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))', xl: 'repeat(3, minmax(0, 1fr))' } }}>
      {table.columns.map((c) => <ColumnCard key={c.name} ds={ds} table={table.id} column={c} filterKey={filterKey} onPick={onPick} />)}
    </Box>
  );
}
