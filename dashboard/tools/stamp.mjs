// Stamps a content hash into the <script src> URLs of each page so a browser can never show a stale bundle
// or stale data after a rebuild:  dist/app.js?v=3fa91c2e   data/fraud_data.js?v=77b0d1aa
// Run automatically by `npm run build`; the Python exporters do the same for their data file.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hash = (file) => createHash('md5').update(readFileSync(join(root, file))).digest('hex').slice(0, 8);
const pages = {
  'index.html': ['dist/app.js', 'data/fraud_data.js'],
  'credit.html': ['dist/credit.js', 'data/credit_data.js'],
};
for (const [page, files] of Object.entries(pages)) {
  if (!existsSync(join(root, page))) continue;
  let html = readFileSync(join(root, page), 'utf8');
  for (const file of files) {
    const re = new RegExp(`src="${file.replace(/[./]/g, (c) => '\\' + c)}(\\?v=[0-9a-f]+)?"`);
    if (!re.test(html)) throw new Error(`${page} has no <script src="${file}">`);
    html = html.replace(re, `src="${file}?v=${hash(file)}"`);
  }
  writeFileSync(join(root, page), html);
  console.log(`stamped ${page}`);
}
