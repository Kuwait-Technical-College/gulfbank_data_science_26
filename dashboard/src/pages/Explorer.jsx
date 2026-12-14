import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import LinearProgress from '@mui/material/LinearProgress';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import { DataGrid } from '@mui/x-data-grid';

import ColumnCharts from '../components/ColumnCharts.jsx';
import { PageError, PageLoading } from '../components/DataState.jsx';
import PageHeader from '../components/PageHeader.jsx';
import Panel from '../components/Panel.jsx';
import { fmt } from '../format.js';

const num = (v) => (v == null ? '' : Math.abs(v) >= 1000 ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }) : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
const numOld = (v) => (v == null ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 }));
const ID_COLUMNS = /(^|_)id$/;

function columnsFor(table) {
  return table.columns.map((c) => ({
    field: c.name, headerName: c.name, description: c.means, type: c.type === 'text' ? 'string' : 'number',
    width: c.name === 'ts' ? 170 : c.type === 'text' ? (ID_COLUMNS.test(c.name) ? 140 : 130) : 130,
    align: c.type === 'text' ? 'left' : 'right', headerAlign: c.type === 'text' ? 'left' : 'right',
    // ids and counts are shown as they are; money and ratios with thousands separators
    valueFormatter: c.type === 'real' ? (v) => num(v) : undefined,
    cellClassName: c.name === 'is_fraud' ? (p) => (p.value === 1 ? 'is-fraud' : '') : undefined,
  }));
}

function TableGrid({ ds, table }) {
  const [paginationModel, setPaginationModel] = useState({ page: 0, pageSize: 25 });
  const [sortModel, setSortModel] = useState([]);
  const [gridFilter, setGridFilter] = useState({ items: [] });     // the grid's own filter (the free grid allows a single filter row)
  const [picks, setPicks] = useState([]);                          // filters made by clicking a bar in a chart: [{ field, label, items }]
  // Both are applied together (AND), on the server
  const filterModel = useMemo(() => ({ logicOperator: 'and', items: [...gridFilter.items, ...picks.flatMap((p) => p.items)] }), [gridFilter, picks]);
  const [state, setState] = useState({ rows: [], total: table.rows, loading: true, error: null });
  const rowCount = useRef(table.rows);                 // keeps the page count steady while a new count is loading
  const columns = useMemo(() => columnsFor(table), [table]);

  useEffect(() => {
    const ctl = new AbortController();
    const q = new URLSearchParams({ ds, table: table.id, page: paginationModel.page, pageSize: paginationModel.pageSize });
    if (sortModel[0]) { q.set('sort', sortModel[0].field); q.set('order', sortModel[0].sort); }
    if (filterModel.items.length) q.set('filter', JSON.stringify(filterModel));
    setState((s) => ({ ...s, loading: true, error: null }));
    fetch(`/api/explorer/rows?${q}`, { signal: ctl.signal })
      .then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(new Error(j.error || r.statusText)))))
      .then((j) => { rowCount.current = j.total; setState({ rows: j.rows, total: j.total, loading: false, error: null }); })
      .catch((e) => { if (e.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e })); });
    return () => ctl.abort();
  }, [ds, table, paginationModel, sortModel, filterModel]);

  // Clicking a bar in a chart filters the grid (and so every other chart) to that value, month or range.
  const pick = (column, profile, it, isLast) => {
    const f = column.name;
    const make = (operator, value) => ({ id: `${f}-${operator}`, field: f, operator, value });
    let items, label;
    if (profile.kind === 'time') { items = [make('startsWith', it.label)]; label = `${f} in ${it.label}`; }
    else if (column.type === 'text') { items = [make('equals', it.label)]; label = `${f} = ${it.label}`; }
    else if (profile.kind === 'values') { items = [make('=', it.from)]; label = `${f} = ${it.label}`; }
    else { items = [make('>=', it.from), make(isLast ? '<=' : '<', it.to)]; label = `${f}: ${num(it.from)} to ${num(it.to)}`; }
    setPicks((all) => [...all.filter((x) => x.field !== f), { field: f, label, items }]);
    setPaginationModel((p) => ({ ...p, page: 0 }));
  };

  const filtered = filterModel.items.some((i) => i.value !== undefined && i.value !== '' || i.operator === 'isEmpty' || i.operator === 'isNotEmpty');
  const active = gridFilter.items.length > 0 || picks.length > 0;
  const clearAll = () => { setGridFilter({ items: [] }); setPicks([]); setPaginationModel((p) => ({ ...p, page: 0 })); };
  return (
    <Stack spacing={3}>
      <Panel
        title={table.label}
        subtitle={table.about}
        action={<Chip size="small" color={filtered ? 'primary' : 'default'} label={filtered ? `${fmt(state.total)} of ${fmt(table.rows)} rows match` : `${fmt(table.rows)} rows`} />}
        flush>
        {picks.length > 0 && (
        <Stack direction="row" useFlexGap sx={{ gap: 1, flexWrap: 'wrap', px: 2, py: 1.25, borderBottom: '1px solid', borderColor: 'divider', alignItems: 'center' }}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>Chart filters</Typography>
          {picks.map((p) => <Chip key={p.field} size="small" color="primary" label={p.label} onDelete={() => { setPicks((all) => all.filter((x) => x.field !== p.field)); setPaginationModel((q) => ({ ...q, page: 0 })); }} />)}
        </Stack>
      )}
      {state.error && <Alert severity="warning" sx={{ m: 2 }}>{state.error.message}</Alert>}
        <Box sx={{ height: 680, width: '100%' }}>
          <DataGrid
            rows={state.rows} columns={columns} getRowId={(r) => r._id} loading={state.loading}
            paginationMode="server" sortingMode="server" filterMode="server" rowCount={state.total ?? rowCount.current}
            paginationModel={paginationModel} onPaginationModelChange={setPaginationModel}
            sortModel={sortModel} onSortModelChange={(m) => { setSortModel(m); setPaginationModel((p) => ({ ...p, page: 0 })); }}
            filterModel={gridFilter} onFilterModelChange={(m) => { setGridFilter(m); setPaginationModel((p) => ({ ...p, page: 0 })); }}
            filterDebounceMs={400} pageSizeOptions={[10, 25, 50, 100]} showToolbar
            rowHeight={40} columnHeaderHeight={44} disableRowSelectionOnClick hideFooterSelectedRowCount
            sx={{
              border: 0, fontSize: '0.85rem',
              '& .MuiDataGrid-columnHeaders': { bgcolor: '#f7f9fc' },
              '& .MuiDataGrid-columnHeaderTitle': { fontWeight: 650, color: 'text.secondary', fontSize: '0.75rem', letterSpacing: '0.03em' },
              '& .MuiDataGrid-cell.is-fraud': { bgcolor: 'rgba(200,51,47,0.12)', color: '#c8332f', fontWeight: 700 },
              '& .MuiDataGrid-cell:focus, & .MuiDataGrid-cell:focus-within': { outline: 'none' },
            }}
          />
        </Box>
      </Panel>
      <Panel
        title="Column charts"
        subtitle="One chart per column, for the rows that match the filter. Click a bar to filter the table to it."
        action={active ? <Button size="small" onClick={clearAll}>Clear filters</Button> : null}>
        <ColumnCharts ds={ds} table={table} filterModel={filterModel} onPick={pick} />
      </Panel>
    </Stack>
  );
}

export default function ExplorerPage() {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState(null);
  const [dsId, setDsId] = useState('main');
  const [tableId, setTableId] = useState('transactions');

  const load = useCallback(() => fetch('/api/explorer/meta').then((r) => r.json()).then(setMeta, setError), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {                                              // while the server builds the database, ask again every 3 seconds
    if (!meta || meta.status !== 'building') return undefined;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [meta, load]);

  if (error) return <PageError error={error} />;
  if (!meta) return <PageLoading what="the data explorer" />;
  if (meta.status === 'error') return <Alert severity="error">The database could not be built: {meta.error}</Alert>;
  if (meta.status === 'building') {
    return (
      <Stack spacing={2} sx={{ py: 8, maxWidth: 560, mx: 'auto', textAlign: 'center' }}>
        <Typography variant="h2">Preparing the data</Typography>
        <Typography sx={{ color: 'text.secondary' }}>The first time, the server loads the CSV files into a SQLite database. This takes a minute or two, and this page will open by itself.</Typography>
        <LinearProgress />
      </Stack>
    );
  }

  const ds = meta.datasets.find((d) => d.id === dsId);
  const table = ds.tables.find((t) => t.id === tableId);
  return (
    <Stack spacing={3}>
      <PageHeader
        title="Data explorer"
        description="Browse every table of both data sets. Sorting, searching and filtering happen in a SQLite database on the server, so even the million-row payment table stays quick. Use the Filters button in the grid's toolbar, or click a column header to sort."
        chips={['Original data and second portfolio', 'Read only']}
        actions={(
          <ToggleButtonGroup exclusive size="small" color="primary" value={dsId} onChange={(_, v) => v && setDsId(v)} aria-label="Choose a data set">
            {meta.datasets.map((d) => <ToggleButton key={d.id} value={d.id}>{d.label}</ToggleButton>)}
          </ToggleButtonGroup>
        )}
      />
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: -1 }}>{ds.note}</Typography>
      <Tabs value={tableId} onChange={(_, v) => setTableId(v)} variant="scrollable" scrollButtons="auto" aria-label="Choose a table"
        sx={{ bgcolor: 'background.paper', borderRadius: 2, border: '1px solid', borderColor: 'divider' }}>
        {ds.tables.map((t) => <Tab key={t.id} value={t.id} label={`${t.group}: ${t.label}`} sx={{ textTransform: 'none', fontWeight: 600 }} />)}
      </Tabs>
      <TableGrid key={`${dsId}.${tableId}`} ds={dsId} table={table} />
      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
        Hover a column title to see what it means. Bars are counts of rows; for card payments the Fraud rate switch shows how often each bar is fraud. Amounts are in KWD. The fraud labels (is_fraud) exist only for the training period of the original data; blank means not labelled.
      </Typography>
    </Stack>
  );
}
