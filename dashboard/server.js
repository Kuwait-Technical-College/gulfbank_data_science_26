// Gulf Bank Datathon 2026, Data Science Track: the presentation and the model dashboards.
//   /               opens the dashboard overview
//   /presentation   the 4-slide, 2-minute presentation (GSAP)
//   /presentation/full   the long 24-slide version (reveal.js)
//   /dashboard  overview of both models (React + MUI single-page app, src/)
//   /fraud      Task 2, fraud triage
//   /credit     Task 1, credit early warning
//   /features   every feature of both models in plain words
//   /models     both models explained: exact settings, and the libraries used, tried and left out
//   /explorer   browse both data sets (SQLite, server-side paging, ordering and filtering)
//   /journey    both models as a journey through the bank (React Flow)
//   /healthz    health check for the host
// Run from the repository root:  npm run server  (or npm run dev for auto-restart with nodemon).
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const compression = require('compression');
const express = require('express');

const explorer = require('./explorer.js');

const PUBLIC = path.join(__dirname, 'public');
const REVEAL = path.dirname(require.resolve('reveal.js/package.json'));
const GSAP = path.join(path.dirname(require.resolve('gsap/package.json')), 'dist');
const YEAR = 60 * 60 * 24 * 365;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);                       // behind the host's load balancer / nginx
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// asset('dist/app.js') -> '/dist/app.js?v=3fa91c2e'. The hash is of the file's content (cached until the file changes),
// so a browser can never keep a stale bundle or stale data after a deploy.
const hashes = new Map();
function asset(rel) {
  const file = path.join(PUBLIC, rel);
  const { mtimeMs } = fs.statSync(file);
  let entry = hashes.get(rel);
  if (!entry || entry.mtimeMs !== mtimeMs) {
    entry = { mtimeMs, hash: crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex').slice(0, 8) };
    hashes.set(rel, entry);
  }
  return `/${rel}?v=${entry.hash}`;
}
app.locals.asset = asset;

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});
app.use(compression());

app.use('/api/explorer', explorer.router);
app.get('/healthz', (req, res) => res.json({ ok: true }));

// Versioned URLs (?v=hash) never change, so they are cached for a year. Everything else is revalidated (ETag).
// Videos are served with Range support, so they can be seeked while they load.
app.use((req, res, next) => {
  if (req.query.v) res.set('Cache-Control', `public, max-age=${YEAR}, immutable`);
  else if (req.path.startsWith('/media/')) res.set('Cache-Control', 'public, max-age=86400');
  next();
});
app.use('/vendor/reveal/dist', express.static(path.join(REVEAL, 'dist')));
app.use('/vendor/reveal/plugin', express.static(path.join(REVEAL, 'plugin')));
app.use('/vendor/gsap', express.static(GSAP));
app.use(express.static(PUBLIC));

// Pages always revalidate: they hold the versioned asset URLs, so a new deploy shows up on the next load.
const page = (view, locals) => (req, res) => {
  res.set('Cache-Control', 'no-cache');
  res.render(view, locals);
};
app.get('/', (req, res) => res.redirect('/dashboard'));
app.get('/presentation', page('presentation', { title: 'Gulf Bank Datathon 2026 - Data Science Track' }));
app.get('/presentation/full', page('presentation-full', { title: 'Gulf Bank Datathon 2026 - full presentation' }));
// The three dashboard routes share one React single-page app (views/app.ejs); the router in src/App.jsx picks the page.
const SITE = 'Gulf Bank Datathon 2026';
app.get('/dashboard', page('app', { title: `Overview | ${SITE}` }));
app.get('/fraud', page('app', { title: `Fraud triage | ${SITE}` }));
app.get('/credit', page('app', { title: `Credit early warning | ${SITE}` }));
app.get('/features', page('app', { title: `Features explained | ${SITE}` }));
app.get('/models', page('app', { title: `Models explained | ${SITE}` }));
app.get('/explorer', page('app', { title: `Data explorer | ${SITE}` }));
app.get('/journey', page('app', { title: `How it works in the bank | ${SITE}` }));

app.use((req, res) => res.status(404).render('404', { title: 'Page not found' }));
app.use((err, req, res, next) => {            // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).type('text').send('Something went wrong.');
});

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => { console.log(`Listening on http://localhost:${port}`); explorer.warmUp(); });   // unpack the explorer database now, not at the first visit
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
