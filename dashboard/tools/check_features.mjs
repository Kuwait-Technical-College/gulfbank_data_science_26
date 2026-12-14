// Checks that dashboard/src/journey/features.js explains exactly the features the two pipelines use.
//
//   npm run check:features
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const names = (text) => [...text.matchAll(/"([A-Za-z_0-9]+)"/g)].map((m) => m[1]);

// features.js is an ES module without a package "type": load a copy with the .mjs extension
const tmp = path.join(ROOT, 'node_modules', '.cache-features.mjs');
fs.writeFileSync(tmp, fs.readFileSync(path.join(ROOT, 'dashboard', 'src', 'journey', 'features.js')));
const { FRAUD_GROUPS, CREDIT_GROUPS } = await import(pathToFileURL(tmp).href);
fs.rmSync(tmp);

// Fraud: BASE_FEATURES (45 names) + one column per shop category (24), as get_features() builds them
const fraudSrc = read('solution_task_2/fraud_pipeline.py');
const base = names(fraudSrc.match(/BASE_FEATURES = \[([\s\S]*?)\n\]/)[1]);
const cats = names(fraudSrc.match(/CATEGORIES = \[([\s\S]*?)\]/)[1]).map((c) => `cat_${c}`);
const fraudExpected = [...base, ...cats];
const fraudShown = FRAUD_GROUPS.flatMap((g) => g.features.flatMap((x) => (x.name === 'cat_<shop type>' ? cats : [x.name])));

// Credit: CREDIT_FEATURE_GROUPS, group by group
const creditSrc = read('solution_task_1/credit_pipeline.py');
const block = creditSrc.match(/CREDIT_FEATURE_GROUPS = \{([\s\S]*?)\n\}/)[1];
const creditExpected = {};
for (const m of block.matchAll(/"([A-Z]_[a-z_]+)":\s*\[([\s\S]*?)\]/g)) creditExpected[m[1]] = names(m[2]);

const problems = [];
const diff = (what, expected, shown) => {
  const e = new Set(expected), s = new Set(shown);
  for (const n of e) if (!s.has(n)) problems.push(`${what}: ${n} is in the pipeline but not explained`);
  for (const n of s) if (!e.has(n)) problems.push(`${what}: ${n} is explained but not in the pipeline`);
  if (shown.length !== s.size) problems.push(`${what}: a feature is listed twice`);
};
diff('fraud', fraudExpected, fraudShown);
diff('credit groups', Object.keys(creditExpected), CREDIT_GROUPS.map((g) => g.id));
for (const g of CREDIT_GROUPS) diff(`credit ${g.id}`, creditExpected[g.id] || [], g.features.map((x) => x.name));

if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
const nCredit = Object.values(creditExpected).flat().length;
console.log(`ok: ${fraudExpected.length} fraud features (${fraudExpected.length - 1} for the model + n_tiny_1h for a rule) in ${FRAUD_GROUPS.length} groups, ${nCredit} credit features in ${CREDIT_GROUPS.length} groups`);
