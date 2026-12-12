// Stamps a content hash into the <script src> URLs in index.html so a browser can never show a stale bundle
// or stale data after a rebuild:  dist/app.js?v=3fa91c2e   data/fraud_data.js?v=77b0d1aa
// Run automatically by `npm run build`; the Python exporter does the same for the data file.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hash = (file) => createHash('md5').update(readFileSync(join(root, file))).digest('hex').slice(0, 8);
let html = readFileSync(join(root, 'index.html'), 'utf8');
for (const file of ['dist/app.js', 'data/fraud_data.js']) {
  const re = new RegExp(`src="${file.replace(/[./]/g, (c) => '\\' + c)}(\\?v=[0-9a-f]+)?"`);
  if (!re.test(html)) throw new Error(`index.html has no <script src="${file}">`);
  html = html.replace(re, `src="${file}?v=${hash(file)}"`);
}
writeFileSync(join(root, 'index.html'), html);
console.log('stamped index.html');
