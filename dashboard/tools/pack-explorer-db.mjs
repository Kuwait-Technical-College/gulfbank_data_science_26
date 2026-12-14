// Packs dashboard/data/explorer.sqlite into dashboard/data/pack/ so it can be committed: indexes dropped (the unpack step recreates
// them), vacuumed, gzipped and cut into parts below GitHub's 100 MB file limit.
//
//   npm run build:db     (once, from the CSV files)
//   npm run pack:db      (then commit dashboard/data/pack/)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';

const DATA = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'data');
const SRC = path.join(DATA, 'explorer.sqlite');
const SLIM = path.join(DATA, 'explorer.slim.tmp');
const PACK = path.join(DATA, 'pack');
const PART = 90 * 1000 * 1000;

if (!fs.existsSync(SRC)) throw new Error('run npm run build:db first');
fs.copyFileSync(SRC, SLIM);
const db = new DatabaseSync(SLIM);
for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all()) db.exec(`DROP INDEX ${name}`);
db.exec('VACUUM');
db.close();

fs.rmSync(PACK, { recursive: true, force: true });
fs.mkdirSync(PACK, { recursive: true });
let part = 0, used = 0, out = null;
const nextPart = () => { if (out) out.end(); out = fs.createWriteStream(path.join(PACK, `explorer.sqlite.gz.${String(part++).padStart(3, '0')}`)); used = 0; };
nextPart();
await pipeline(
  fs.createReadStream(SLIM),
  zlib.createGzip({ level: 9 }),
  async function* (source) {                                 // cut the gzip stream into parts of at most PART bytes
    for await (let chunk of source) {
      while (chunk.length) {
        if (used >= PART) nextPart();
        const piece = chunk.subarray(0, PART - used);
        if (!out.write(piece)) await new Promise((r) => out.once('drain', r));
        used += piece.length; chunk = chunk.subarray(piece.length);
      }
    }
    out.end();
  },
);
fs.rmSync(SLIM);
const files = fs.readdirSync(PACK);
console.log(`wrote ${files.length} parts to dashboard/data/pack/ (${(files.reduce((n, f) => n + fs.statSync(path.join(PACK, f)).size, 0) / 1048576).toFixed(0)} MB)`);
