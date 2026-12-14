// Loads both data sets (the CSV files in simulation/gulfbank_ds_kit) into ONE SQLite file for the data explorer.
//
//   npm run build:db          writes dashboard/data/explorer.sqlite (about 1 GB; not committed)
//
// The server runs this by itself the first time the explorer is opened and the file is missing. It builds into a temporary file
// and renames it at the end, so a half-built database is never served.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { DATASETS, TABLES, columnsFor, tableName } = require('../explorer-schema.js');

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data', 'explorer.sqlite');
const TMP = `${OUT}.building`;
const SQL_TYPE = { text: 'TEXT', int: 'INTEGER', real: 'REAL' };

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.rmSync(TMP, { force: true });
const db = new DatabaseSync(TMP);
db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY;');
db.exec('CREATE TABLE _meta (ds TEXT, tbl TEXT, n INTEGER, PRIMARY KEY (ds, tbl))');
const t0 = Date.now();

async function load(ds, table) {
  const def = TABLES[table], cols = columnsFor(table, ds), name = tableName(ds, table);
  const file = path.join(DATASETS[ds].dir, def.file);
  const csvCols = cols.filter((c) => c.name !== 'is_fraud');          // is_fraud comes from the labels file, not from this CSV
  db.exec(`CREATE TABLE ${name} (${cols.map((c) => `${c.name} ${SQL_TYPE[c.type]}${c.pk ? ' PRIMARY KEY' : ''}`).join(', ')})`);
  const ins = db.prepare(`INSERT INTO ${name} (${csvCols.map((c) => c.name).join(',')}) VALUES (${csvCols.map(() => '?').join(',')})`);

  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  let header = null, n = 0;
  db.exec('BEGIN');
  for await (const line of rl) {
    if (!line) continue;
    const f = line.split(',');                                           // these files have no quoted fields
    if (!header) {
      header = f;
      if (header.join() !== csvCols.map((c) => c.name).join()) throw new Error(`${file}: header ${header} does not match the schema`);
      continue;
    }
    ins.run(...csvCols.map((c, i) => (f[i] === '' || f[i] === undefined ? null : c.type === 'text' ? f[i] : Number(f[i]))));
    if (++n % 200000 === 0) { db.exec('COMMIT; BEGIN'); process.stdout.write(`  ${name}: ${n.toLocaleString()} rows\r`); }
  }
  db.exec('COMMIT');

  if (ds === 'main' && table === 'transactions') {                       // the fraud labels of the training period
    db.exec('CREATE TEMP TABLE labels (txn_id TEXT PRIMARY KEY, is_fraud INTEGER)');
    const li = db.prepare('INSERT INTO labels VALUES (?, ?)');
    const lrl = readline.createInterface({ input: fs.createReadStream(path.join(DATASETS.main.dir, 'fraud_train_labels.csv')), crlfDelay: Infinity });
    let first = true;
    db.exec('BEGIN');
    for await (const line of lrl) { if (first) { first = false; continue; } if (line) { const [id, y] = line.split(','); li.run(id, Number(y)); } }
    db.exec('COMMIT');
    db.exec(`UPDATE ${name} SET is_fraud = (SELECT is_fraud FROM labels WHERE labels.txn_id = ${name}.txn_id)`);
    db.exec('DROP TABLE labels');
    db.exec(`CREATE INDEX ${name}_is_fraud ON ${name}(is_fraud)`);
  }
  for (const c of cols) if (c.index) db.exec(`CREATE INDEX ${name}_${c.name} ON ${name}(${c.name})`);
  db.prepare('INSERT INTO _meta VALUES (?, ?, ?)').run(ds, table, n);
  console.log(`${name}: ${n.toLocaleString()} rows (${((Date.now() - t0) / 1000).toFixed(0)} s)${' '.repeat(20)}`);
}

for (const ds of Object.keys(DATASETS)) for (const table of Object.keys(TABLES)) await load(ds, table);
db.exec('ANALYZE');
db.close();
fs.rmSync(OUT, { force: true });
fs.renameSync(TMP, OUT);
console.log(`wrote ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(0)} MB) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
