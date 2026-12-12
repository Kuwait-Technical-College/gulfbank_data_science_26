import { useMemo } from 'react';
import { ChartsReferenceLine } from '@mui/x-charts/ChartsReferenceLine';
import { LineChart } from '@mui/x-charts/LineChart';

import { compact, fmt } from '../format.js';
import { brand } from '../theme.js';

// A "gain" chart: how much is found (y) as the review budget / watch list grows (x), one line per ranking.
// series = [{ id, label, data, color, dashed }]; ks = the x values (same length as each data array); K = the current budget.
export default function GainChart({ ks, series, K, kmax, xLabel, yLabel, yFormat = fmt, marks = [], height = 300, activeId }) {
  const lineSx = useMemo(() => {
    const sx = { '& .MuiLineElement-root': { strokeWidth: 2 }, '& .MuiChartsGrid-line': { stroke: '#e9edf4' } };
    series.filter((s) => s.dashed).forEach((s) => { sx[`& .MuiLineElement-series-${s.id}`] = { strokeDasharray: '6 5', strokeWidth: 1.6 }; });
    if (activeId) sx[`& .MuiLineElement-series-${activeId}`] = { strokeWidth: 3.4 };
    return sx;
  }, [series, activeId]);

  return (
    <LineChart
      height={height}
      xAxis={[{ data: ks, scaleType: 'linear', min: 0, max: kmax, label: xLabel, valueFormatter: (v, ctx) => (ctx && ctx.location === 'tick' ? compact(v) : fmt(v)) }]}
      yAxis={[{ label: yLabel, width: 64, valueFormatter: (v, ctx) => (ctx && ctx.location === 'tick' ? compact(v) : yFormat(v)) }]}
      series={series.map((s) => ({
        id: s.id, label: s.label, data: s.data, color: s.color, showMark: false, curve: 'linear',
        valueFormatter: (v) => (v == null ? '' : yFormat(v)),
      }))}
      grid={{ horizontal: true }}
      margin={{ top: 10, right: 32, bottom: 6, left: 4 }}
      skipAnimation
      sx={lineSx}
    >
      {marks.map((m) => (
        <ChartsReferenceLine key={m.label} x={m.k} label={m.label} labelAlign="start"
          lineStyle={{ stroke: '#9aa5b8', strokeDasharray: '3 4' }} labelStyle={{ fontSize: 11, fill: brand.muted }} />
      ))}
      <ChartsReferenceLine x={K} lineStyle={{ stroke: brand.amber, strokeWidth: 2 }} />
    </LineChart>
  );
}
