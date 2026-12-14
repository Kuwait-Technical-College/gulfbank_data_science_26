// Shared by the API (explorer.js) and the profile workers (explorer-worker.js): MUI filter model -> SQL, and the column profiles behind the charts.
const { DATASETS, TABLES, columnsFor, tableName } = require('./explorer-schema.js');

// ---- filters: MUI's filterModel -> a WHERE clause with bound parameters; names come only from the schema -------------------------
const NUMERIC = new Set(['=', '!=', '>', '>=', '<', '<=']);
const like = (v) => String(v).replace(/[\\%_]/g, '\\$&');

function condition(c, item, params) {
  const op = item.operator, v = item.value;
  if (op === 'isEmpty') return `(${c.name} IS NULL OR ${c.name} = '')`;
  if (op === 'isNotEmpty') return `(${c.name} IS NOT NULL AND ${c.name} != '')`;
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null;       // an unfinished filter row
  if (op === 'isAnyOf') {
    const list = (Array.isArray(v) ? v : [v]).map((x) => (c.type === 'text' ? String(x) : Number(x)));
    if (c.type !== 'text' && list.some(Number.isNaN)) throw new Error(`"${c.name}" needs numbers`);
    params.push(...list);
    return `${c.name} IN (${list.map(() => '?').join(',')})`;
  }
  if (c.type === 'text') {
    switch (op) {
      case 'contains': params.push(`%${like(v)}%`); return `${c.name} LIKE ? ESCAPE '\\'`;
      case 'doesNotContain': params.push(`%${like(v)}%`); return `(${c.name} IS NULL OR ${c.name} NOT LIKE ? ESCAPE '\\')`;
      case 'equals': case '=': case 'is': params.push(String(v)); return `${c.name} = ?`;
      case 'doesNotEqual': case '!=': case 'not': params.push(String(v)); return `(${c.name} IS NULL OR ${c.name} != ?)`;
      case 'startsWith': params.push(`${like(v)}%`); return `${c.name} LIKE ? ESCAPE '\\'`;
      case 'endsWith': params.push(`%${like(v)}`); return `${c.name} LIKE ? ESCAPE '\\'`;
      case '>': case '>=': case '<': case '<=': params.push(String(v)); return `${c.name} ${op} ?`;     // dates sort as text
      default: throw new Error(`unknown operator "${op}"`);
    }
  }
  if (!NUMERIC.has(op)) throw new Error(`unknown operator "${op}"`);
  const n = Number(v);
  if (Number.isNaN(n)) throw new Error(`"${c.name}" needs a number`);
  params.push(n);
  return `${c.name} ${op} ?`;
}

function where(cols, filterModel, params) {
  const items = (filterModel && filterModel.items) || [];
  const parts = [];
  for (const item of items) {
    const c = cols.find((x) => x.name === item.field);
    if (!c) throw new Error(`unknown column "${item.field}"`);
    const s = condition(c, item, params);
    if (s) parts.push(s);
  }
  return parts.length ? `WHERE (${parts.join(filterModel.logicOperator === 'or' ? ' OR ' : ' AND ')})` : '';
}

// ---- column profiles: the data behind the explorer's charts (they follow the grid's current filter) -----------------------------------
const DATE_COLUMNS = { ts: 7, month_end: 7, open_date: 4 };          // how many characters of the text to group by (month or year)
const MAX_CATEGORIES = 40, TOP_N = 12, BINS = 40;

function profileColumn(db, ds, table, c, filterModel) {
  const cols = columnsFor(table, ds), name = tableName(ds, table);
  const params = [];
  const w = where(cols, filterModel, params);
  const and = (cond) => (w ? `${w} AND ${cond}` : `WHERE ${cond}`);
  const get = (sql, ...extra) => db.prepare(sql).get(...params, ...extra);
  const all = (sql, ...extra) => db.prepare(sql).all(...params, ...extra);
  // Where the payments have fraud labels, every bar also gets a fraud rate
  const lab = cols.some((x) => x.name === 'is_fraud') && c.name !== 'is_fraud';
  const extra = lab ? ', SUM(is_fraud) AS f, COUNT(is_fraud) AS l' : '';
  const item = (r, label, from, to) => ({ label, from, to, n: r.n, ...(lab ? { f: r.f || 0, l: r.l || 0 } : {}) });

  const numeric = c.type !== 'text';
  const base = get(`SELECT COUNT(*) AS total, COUNT(${c.name}) AS filled${numeric ? `, MIN(${c.name}) AS mn, MAX(${c.name}) AS mx, AVG(${c.name}) AS av, SUM(${c.name} = 0) AS zeros` : ''} FROM ${name} ${w}`);
  const out = { column: c.name, type: c.type, total: base.total, nulls: base.total - base.filled, hasLabels: lab };
  if (!base.filled) return { ...out, kind: 'empty', items: [] };
  if (numeric) Object.assign(out, { min: base.mn, max: base.mx, avg: base.av, zeros: base.zeros || 0 });

  // "How many different values" is only worth an exact answer when it is small; the scan stops as soon as it has seen enough
  const few = get(`SELECT COUNT(*) AS n FROM (SELECT DISTINCT ${c.name} FROM ${name} ${and(`${c.name} IS NOT NULL`)} LIMIT ${MAX_CATEGORIES + 1})`).n <= MAX_CATEGORIES;
  if (few) out.distinct = get(`SELECT COUNT(DISTINCT ${c.name}) AS n FROM ${name} ${w}`).n;

  if (DATE_COLUMNS[c.name]) {
    const k = DATE_COLUMNS[c.name];
    const rows = all(`SELECT substr(${c.name}, 1, ${k}) AS v, COUNT(*) AS n${extra} FROM ${name} ${and(`${c.name} IS NOT NULL`)} GROUP BY v ORDER BY v`);
    return { ...out, kind: 'time', unit: k === 7 ? 'month' : 'year', items: rows.map((r) => item(r, r.v)) };
  }
  if (!numeric) {
    const rows = all(`SELECT ${c.name} AS v, COUNT(*) AS n${extra} FROM ${name} ${and(`${c.name} IS NOT NULL`)} GROUP BY v ORDER BY n DESC, v LIMIT ${few ? MAX_CATEGORIES : TOP_N}`);
    if (!few && rows[0] && rows[0].n === 1) return { ...out, kind: 'unique', items: [] };      // an ID: every value appears once, a chart would say nothing
    return { ...out, kind: few ? 'category' : 'top', items: rows.map((r) => item(r, r.v)) };
  }
  if (few) {
    const rows = all(`SELECT ${c.name} AS v, COUNT(*) AS n${extra} FROM ${name} ${and(`${c.name} IS NOT NULL`)} GROUP BY v ORDER BY v`);
    return { ...out, kind: 'values', items: rows.map((r) => item(r, String(r.v), r.v, r.v)) };
  }
  // A histogram between the 1st and 99th percentile (taken on a sample of about 50,000 rows), so a few huge amounts do not squash
  // everything else into one bar. The two tails are counted and shown as a note.
  const step = Math.max(1, Math.floor(base.filled / 50000));
  const sample = all(`SELECT ${c.name} AS v FROM ${name} ${and(`${c.name} IS NOT NULL AND rowid % ${step} = 0`)} ORDER BY ${c.name}`).map((r) => r.v);
  let lo = sample[Math.floor(sample.length * 0.01)], hi = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.99))];
  if (!(hi > lo)) { lo = base.mn; hi = base.mx; }
  if (!(hi > lo)) return { ...out, kind: 'values', items: [{ label: String(lo), from: lo, to: lo, n: base.filled }] };
  const w8 = (hi - lo) / BINS;
  const rows = db.prepare(`SELECT CASE WHEN ${c.name} < ? THEN -1 WHEN ${c.name} > ? THEN ${BINS} ELSE MIN(${BINS - 1}, CAST((${c.name} - ?) / ? AS INTEGER)) END AS b, COUNT(*) AS n${extra} FROM ${name} ${and(`${c.name} IS NOT NULL`)} GROUP BY b`)
    .all(lo, hi, lo, w8, ...params);
  const byBin = new Map(rows.map((r) => [r.b, r]));
  const items = Array.from({ length: BINS }, (_, b) => {
    const r = byBin.get(b) || { n: 0, f: 0, l: 0 };
    const from = lo + b * w8, to = b === BINS - 1 ? hi : lo + (b + 1) * w8;
    return item(r, from, from, to);
  });
  return { ...out, kind: 'histogram', lo, hi, below: (byBin.get(-1) || {}).n || 0, above: (byBin.get(BINS) || {}).n || 0, items };
}

module.exports = { where, profileColumn };
