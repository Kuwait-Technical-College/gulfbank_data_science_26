// Turns the committed dashboard/data/pack/ parts back into dashboard/data/explorer.sqlite (gunzip, then the indexes). The server runs
// this by itself when the database is missing, so a deploy only has to unpack (seconds) instead of building from the CSV files.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

const require = createRequire(import.meta.url);
const { indexSql } = require('../explorer-schema.js');

const DATA = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const PACK = path.join(DATA, 'pack');
const OUT = path.join(DATA, 'explorer.sqlite');
const TMP = `${OUT}.building`;

const parts = fs.existsSync(PACK) ? fs.readdirSync(PACK).filter((f) => f.startsWith('explorer.sqlite.gz.')).sort() : [];
if (!parts.length) throw new Error('no packed database in dashboard/data/pack/');
const t0 = Date.now();
fs.rmSync(TMP, { force: true });
await pipeline(
  async function* () { for (const f of parts) for await (const c of fs.createReadStream(path.join(PACK, f))) yield c; },
  zlib.createGunzip(),
  fs.createWriteStream(TMP),
);
const db = new DatabaseSync(TMP);
db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; PRAGMA temp_store = MEMORY;');
for (const sql of indexSql()) db.exec(sql);
db.exec('ANALYZE');
db.close();
fs.rmSync(OUT, { force: true });
fs.renameSync(TMP, OUT);
console.log(`unpacked ${OUT} (${(fs.statSync(OUT).size / 1048576).toFixed(0)} MB) in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
