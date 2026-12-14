// The data explorer API: the two data sets (original and second portfolio) in one SQLite file, queried with paging,
// ordering and filtering done in SQL. The file is built from the CSV files by tools/build-explorer-db.mjs; if it is missing the server
// starts that build in a separate process (it takes a few minutes) and the API reports "building" until it is done.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { Worker } = require('node:worker_threads');
const express = require('express');

const { DATASETS, TABLES, columnsFor, tableName } = require('./explorer-schema.js');
const { where } = require('./explorer-query.js');

const DB_FILE = path.join(__dirname, 'data', 'explorer.sqlite');
const PACK = path.join(__dirname, 'data', 'pack');
// Prefer unpacking the committed database (seconds) over building it from the CSV files (about a minute on a small host)
const BUILDER = path.join(__dirname, 'tools', fs.existsSync(PACK) && fs.readdirSync(PACK).length ? 'unpack-explorer-db.mjs' : 'build-explorer-db.mjs');
const MAX_PAGE = 100;

let db = null, build = null, counts = null, buildError = null;
const cache = new Map();                                              // the database is read-only, so a profile never goes stale

// The chart queries scan up to a million rows and node:sqlite is synchronous, so they run in two worker threads, each with its own
// read-only connection; the server keeps answering other requests meanwhile.
const WORKERS = 2;
let pool = null, seq = 0;
const queue = [];                                                   // jobs nobody has started yet (dropped when nobody waits for them any more)

function start() {
  if (!pool) {
    pool = Array.from({ length: WORKERS }, () => {
      const w = new Worker(path.join(__dirname, 'explorer-worker.js'), { workerData: { file: DB_FILE } });
      w.busy = null;
      w.on('message', ({ result, error }) => { const j = w.busy; w.busy = null; if (j) (error ? j.reject(new Error(error)) : j.resolve(result)); pump(); });
      w.on('error', (e) => { if (w.busy) w.busy.reject(e); for (const j of queue.splice(0)) j.reject(e); pool = null; });
      return w;
    });
  }
}
function pump() {
  if (!pool) return;
  for (const w of pool) {
    if (w.busy) continue;
    let j;
    while ((j = queue.shift()) && j.refs <= 0) j.reject(new Error('cancelled'));
    if (!j) return;
    w.busy = j;
    w.postMessage({ ds: j.ds, table: j.table, column: j.column, filterModel: j.filterModel });
  }
}
// A profile job. Several identical requests share it; it is dropped from the queue when all of them have gone away.
function profile(job) {
  start();
  const j = { ...job, id: ++seq, refs: 1 };                       // 1 = the request that created it
  j.promise = new Promise((resolve, reject) => { j.resolve = resolve; j.reject = reject; });
  j.promise.catch(() => {});
  queue.push(j);
  pump();
  return j;
}

function open() {
  if (db) return db;
  if (!fs.existsSync(DB_FILE)) return null;
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(DB_FILE, { readOnly: true });
  counts = {};
  for (const r of db.prepare('SELECT ds, tbl, n FROM _meta').all()) counts[`${r.ds}.${r.tbl}`] = r.n;
  return db;
}

function startBuild() {
  if (build || open()) return;
  buildError = null;
  build = spawn(process.execPath, [BUILDER], { stdio: ['ignore', 'pipe', 'pipe'] });
  let tail = '';
  const keep = (b) => { tail = (tail + b.toString()).slice(-600); };
  build.stdout.on('data', keep); build.stderr.on('data', keep);
  build.on('close', (code) => { build = null; if (code !== 0) buildError = tail.trim() || `the build stopped with code ${code}`; });
}

const router = express.Router();

router.get('/meta', (req, res) => {
  const ready = Boolean(open());
  if (!ready) startBuild();
  res.json({
    status: ready ? 'ready' : buildError ? 'error' : 'building', error: buildError,
    datasets: Object.entries(DATASETS).map(([id, d]) => ({
      id, label: d.label, note: d.note,
      tables: Object.entries(TABLES).map(([t, def]) => ({
        id: t, label: def.label, group: def.group, about: def.about, rows: counts ? counts[`${id}.${t}`] : null,
        columns: columnsFor(t, id).map(({ name, type, means, pk }) => ({ name, type, means, pk: Boolean(pk) })),
      })),
    })),
  });
});

router.get('/rows', (req, res) => {
  if (!open()) { startBuild(); return res.status(503).json({ error: 'The database is still being built. Try again in a few minutes.' }); }
  try {
    const { ds, table } = req.query;
    if (!DATASETS[ds] || !TABLES[table]) return res.status(400).json({ error: 'unknown data set or table' });
    const cols = columnsFor(table, ds), name = tableName(ds, table);
    const pageSize = Math.min(MAX_PAGE, Math.max(1, parseInt(req.query.pageSize, 10) || 25));
    const page = Math.max(0, parseInt(req.query.page, 10) || 0);

    let filterModel = {};
    if (req.query.filter) { try { filterModel = JSON.parse(req.query.filter); } catch { return res.status(400).json({ error: 'the filter is not valid JSON' }); } }
    const params = [];
    const w = where(cols, filterModel, params);

    let order = '';
    if (req.query.sort) {
      const c = cols.find((x) => x.name === req.query.sort);
      if (!c) return res.status(400).json({ error: 'unknown column to sort by' });
      order = `ORDER BY ${c.name} ${req.query.order === 'desc' ? 'DESC' : 'ASC'}, rowid`;
    }

    const total = w ? db.prepare(`SELECT COUNT(*) AS n FROM ${name} ${w}`).get(...params).n : counts[`${ds}.${table}`];
    const rows = db.prepare(`SELECT rowid AS _id, * FROM ${name} ${w} ${order} LIMIT ${pageSize} OFFSET ${page * pageSize}`).all(...params);
    res.set('Cache-Control', 'no-store').json({ total, rows });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

router.get('/profile', async (req, res) => {
  if (!open()) { startBuild(); return res.status(503).json({ error: 'The database is still being built. Try again in a few minutes.' }); }
  try {
    const { ds, table } = req.query;
    if (!DATASETS[ds] || !TABLES[table]) return res.status(400).json({ error: 'unknown data set or table' });
    const c = columnsFor(table, ds).find((x) => x.name === req.query.column);
    if (!c) return res.status(400).json({ error: 'unknown column' });
    let filterModel = {};
    if (req.query.filter) { try { filterModel = JSON.parse(req.query.filter); } catch { return res.status(400).json({ error: 'the filter is not valid JSON' }); } }
    const key = `${ds}|${table}|${c.name}|${req.query.filter || ''}`;
    let job = cache.get(key);
    if (job) job.refs++;
    else {
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      job = profile({ ds, table, column: c.name, filterModel });
      cache.set(key, job);
      job.promise.catch(() => { if (cache.get(key) === job) cache.delete(key); });          // never keep a failed or cancelled profile
    }
    res.on('close', () => { job.refs--; });                                                   // the visitor left: no need to run it if it has not started
    res.set('Cache-Control', 'no-store').json(await job.promise);
  } catch (e) {
    if (!res.headersSent) res.status(400).json({ error: e.message });
  }
});

module.exports = { router, startBuild, warmUp: () => { if (!open()) startBuild(); } };
