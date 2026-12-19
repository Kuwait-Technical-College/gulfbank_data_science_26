# Datathon site: presentation and model dashboards

One Node.js server (Express + EJS) serves everything we show. The dashboards are a **React + Material UI (MUI)** single-page app laid out like an internal bank tool (side menu, KPI cards, charts, data grids), with a three.js 3D explorer for each model.

| URL | What it is |
|---|---|
| `/` | Opens the dashboard overview |
| `/presentation` | The **presentation**: 4 slides for a 2-minute talk (GSAP animations). Arrows, space or click to move, `1`-`4` to jump, `N` for speaker notes, `F` for fullscreen |
| `/presentation/full` | The long 24-slide version (reveal.js, with the three explainer videos). Press `S` for the speaker view |
| `/dashboard` | **Overview** of both models: headline scores, gain curves and the comparison with simple baselines |
| `/fraud` | **Fraud triage** (Task 2): which payments the model sends for review |
| `/credit` | **Credit early warning** (Task 1): which accounts the model puts on a watch list |
| `/features` | **Features explained**: every signal each model uses (68 + 1 fraud, 78 credit), grouped, with a plain-words meaning and a search box. `npm run check:features` checks the list against the two pipelines |
| `/models` | **Models explained**: how each model is built (scikit-learn `HistGradientBoostingClassifier` for both tasks; fraud is one model plus three safety-net rules, credit is three models averaged) with its exact settings, and a table of the libraries used, tried (CatBoost, isolation forest) and left out (LightGBM). The settings are read from the saved model files by `tools/export_models.py` (`/models#fraud` and `/models#credit` jump to a card); the scores in the table are copied from the notebooks (`src/journey/libraries.js`) |
| `/explorer` | **Data explorer**: every table of the original data and of the second portfolio in a MUI data grid. Paging, sorting and filtering run on the server, in a SQLite database. The database is committed in packed form (`dashboard/data/pack/`, 122 MB in two gzip parts, no indexes); when `explorer.sqlite` is missing the server unpacks it at start-up (about 6 s, then the indexes), so a deploy never has to build it. To change the data: `npm run build:db` (from the CSV files, about 15 s), `npm run pack:db`, commit `dashboard/data/pack/`. Without a pack the server builds from the CSV files instead. Under the grid, a chart for every column follows the current filter (histograms, values, months, top values; card payments also have a fraud-rate view), and clicking a bar filters the table. Needs Node 22.13 or newer (`node:sqlite`) |
| `/journey` | **How it works in the bank**: a React Flow swimlane diagram for each model (fraud and credit), from the customer's action to the money saved, with a step-by-step *Walk through*. Numbers come from the same data files as the dashboards |
| `/healthz` | Health check for the host (`{"ok":true}`) |

Every dashboard page has a **View presentation** button in the top bar (and a *Presentation* entry in the side menu); the slides link to both dashboards. A **Try it in Colab** button and side-menu entry open `colab/gulfbank_try_it.ipynb` in Google Colab (`COLAB_URL` in `src/components/Layout.jsx`).

The `/credit` and `/fraud` pages each embed an explainer video from `public/media/` (`src/components/ExplainerVideo.jsx`). The videos are AI-generated, and each panel says so with an *AI-generated* tag and a caption. The credit video was made before the final model, so its panel notes the older figures.

## Run it

The `package.json` is at the **repository root**, so run everything from there:

```bash
npm install
npm run server     # http://localhost:3000   (PORT=8080 npm run server to change the port)
npm run dev        # the same, but nodemon rebuilds the bundle and restarts the server when server.js, views/ or src/ change
npm run build      # bundles dashboard/src into dashboard/public/dist (only needed after changing src/)
npm run build:db      # builds dashboard/data/explorer.sqlite from the CSV files
npm run pack:db       # packs it into dashboard/data/pack/ (committed; the server unpacks it at start-up: npm run unpack:db does the same by hand)
npm run build:slides   # writes presentation/index.html: the slides as ONE self-contained file (see below)
```

`npm start` is an alias of `npm run server` (it is what DigitalOcean runs by default).
Nothing needs to be built to run the site: the bundle (`public/dist/`) and the model data (`public/data/`) are committed.
The server adds a content hash to every script, style and data URL (`?v=3fa91c2e`), so a browser never shows stale code or data after a deploy.

### The slides as one file

`presentation/index.html` is generated from `views/presentation.ejs`. GSAP, the styles, the slide script and both charts (as base64 images) are
inlined, so it opens from disk (double-click it) and needs no internet, apart from the two "Open the dashboard" buttons in slide 2, which point to
the hosted site. Set `LIVE_BASE` when running the build to use another address. The long deck (`/presentation/full`) is only served by the site.
Edit the slides in `views/presentation.ejs` and rebuild; do not edit the generated file by hand.

## Folders

```
dashboard/
  server.js         Express app: routes, gzip, caching, health check
  build.mjs         esbuild script behind `npm run build` and `npm run dev`
  views/            EJS: presentation.ejs (4 slides), presentation-full.ejs (24 slides), app.ejs (the shell of the React app), 404.ejs
  src/              React + MUI sources
    App.jsx, theme.js, data.js, format.js
    components/     Layout (top bar, side menu), KpiCard, Panel, GainChart, data grid, 3D canvas host ...
    pages/          Overview.jsx, Fraud.jsx, Credit.jsx, Features.jsx, Models.jsx, Explorer.jsx, Journey.jsx
    journey/        text and diagrams as data: features.js, flows.js, libraries.js (libraries used, tried and left out)
    models/         numbers derived from the exported data (results for a budget, warning signs, table rows)
    three/          the shared 3D engine (Explorer.js) and the two scenes (fraudScene.js, creditScene.js)
  public/dist/      the bundle: app.js, app.css and the Inter font (built from src/, committed)
  public/data/      fraud_data.js, credit_data.js and model_info.js (written by the exporters in tools/)
  public/css, js, media/   the slides (GSAP and reveal.js are served from node_modules at /vendor/gsap/ and /vendor/reveal/)
  tools/            Python exporters that write public/data/ (export_data.py and export_credit.py retrain the models; export_models.py only reads the saved ones)
```

React, MUI, React Flow (`@xyflow/react`), three.js and esbuild are build-time (dev) dependencies. The server itself needs only `express`, `ejs`, `compression`, `gsap` and `reveal.js`.

## Deploy on DigitalOcean

**App Platform** (simplest): create an app from the repository and leave the *Source Directory* as `/` (that is where `package.json` is).
The Node.js buildpack installs with `npm ci`, runs `npm run build`, removes the dev dependencies and starts the app. Set the run command to
`npm run server` (or leave it empty: `npm start` does the same). App Platform sets `PORT` for you; use `/healthz` as the health check.

**Droplet**: install Node 20 or newer, clone the repository, then

```bash
npm ci
npm run build                                   # or skip it: the committed bundle is already built
PORT=8080 NODE_ENV=production npm run server    # keep it running with pm2 or a systemd unit, and put nginx in front for HTTPS
```

On the long deck the three videos are about 64 MB in total and are only fetched when a visitor presses play (`preload="metadata"`, with range requests).

## Fraud triage: what you see

Each dot is one payment the model had never seen (March to May 2026, scored by a model trained on earlier payments).

- **x** = payment amount (log), **y** = the model's chance of fraud (log), **z** = time.
- The **cut-off wall** separates the payments reviewed within the budget from the rest. Its tilt depends on the ranking:
  diagonal for probability × amount (our model), flat for probability only, upright for amount only.
- Colours: green = fraud caught, red = fraud missed, orange = reviewed but not fraud, grey = ordinary payment.
- The four KPI cards (score, frauds caught, net KWD saved, reviews with no fraud) and the gain curve follow the **review budget slider** (or the arrow keys while the 3D view is focused).
- Click a dot (or a row of the *Highest-ranked payments* table) to select it. The card lists readable warning signs (such as a device shared with other cards).

Deep links (put after `#` in the URL, join with `&`):
`mode=value|prob|amount`, `k=0..3000`, `color=outcome|truth|type`, `view=iso|front|time`, `sel=<dot index>`, `wall=0`, `bulk=0`.
Example: `/fraud#mode=amount&k=1341&view=front`.

## Fraud triage: exact versus sampled

- The KPI cards, the gain curve and the score bars are **exact** over all 268,328 scored payments (the last three labelled months, March to May 2026, scored by a model trained on earlier payments). The exporter cross-checks the official budget (K=1,341) against `ds_scoring`.
- The dots are a **sample**: all 943 frauds, the top 3,000 of each ranking and 9,000 random ordinary payments. The table lists the highest-ranked of those payments.
- "Kind of fraud" (burst, shared device, single large payment) is taken from the labels and is only used for colour.
- "Warning signs" are readable features, not an exact explanation of the model's score.

## Fraud triage: honest limits

- This is a check on three past months; the real test (June to November 2026) may look different.
- Probability × amount scores about 0.85, probability only about 0.82 and the amount-only floor about 0.23 at the official budget, so multiplying by the amount helps only a little on this data.
- The official budget (K=0.5% of the payments, about 1.4 reviews per fraud) is tight: missing a large fraud really hurts.

## Credit early warning: what you see

Each dot is one loan or card that was not yet 90 days late on 30 Nov 2025, scored by a model that had only seen snapshots up to 31 May 2025. The outcomes are real: the data runs to 31 May 2026, so we know which accounts reached 90+ days late within the next six month-ends.

- **x** = days late today, **y** = the model's chance of default (log), **z** = cash withdrawn as a share of the customer's usual salary.
- The **cut-off plane** separates the accounts on the watch list from the rest: flat across the risk axis for our model, upright across the days-late axis for the lateness-only floor.
- Colours: green = default caught, red = default missed, orange = watched but did not default, grey = no default.
- The slider sets the size of the watch list. The KPI cards show defaults caught, how many of them were **current today** (lateness alone cannot see these), the real loss covered and the lift over picking at random. Below the 3D view: the gain curve, ten calibration groups (expected versus real loss), what the model leans on and the *Highest-ranked accounts* table.
- The score, ranking skill and loss error shown match `tools/local_score.py` (0.631, 0.652 and 0.107).

Deep links: `mode=model|late`, `k=0..6000`, `color=outcome|truth|product`, `view=iso|front|side`, `sel=<dot index>`, `wall=0`, `bulk=0`.
Example: `/credit#mode=late&k=1155&view=front`.

## Credit early warning: exact versus sampled

- The KPI cards, the curves, the calibration groups and the importance bars are **exact** over all 23,094 accounts of the snapshot (715 defaults, 340 of them from accounts that were current). The exporter cross-checks the score, ranking skill and loss error against `ds_scoring`.
- The dots are a **sample**: every default, the 3,000 accounts the model ranks highest and 7,000 random others. The table lists the highest-ranked of those accounts.
- "What the model leans on" shuffles one group of inputs at a time on these accounts and shows the drop in average precision.

## Credit early warning: honest limits

- It is one past snapshot. On the real test the board score has run lower and its loss error higher.
- A *perfect* model has a loss error of about 0.105 on a portfolio of this size, so the 0.107 shown is already at that floor.

## Refresh the data and rebuild

```bash
python3 dashboard/tools/export_data.py     # retrains the fraud model and rewrites public/data/fraud_data.js (a few minutes)
python3 dashboard/tools/export_credit.py   # retrains the credit model and rewrites public/data/credit_data.js (under 1 minute)
python3 dashboard/tools/export_models.py   # reads the saved models in handover/models and rewrites public/data/model_info.js (seconds, nothing is trained)
npm run build                              # only after changing dashboard/src (run from the repository root)
```

The exporters need the competition data in `simulation/gulfbank_ds_kit/data` and import `solution_task_2/fraud_pipeline.py` and `solution_task_1/credit_pipeline.py` (written by the two solution notebooks), so re-run them whenever a model changes.
Slide and dashboard text quotes numbers from the exporters' output (`views/presentation.ejs`, `views/presentation-full.ejs`, the "About this chart" dialogs in `src/pages/`): update them too.
`node_modules/` is git-ignored; `public/dist/` and `public/data/` are committed so the site works straight after `npm install`.

## Logos

`public/media/logos/`: `ktech.png` (the main logo: sidebar, favicon source, title slide and the corner of every slide), `coded.png` and `gulfbank.png` (cropped from the combined partner image). They sit on white tiles because the artwork has a white background. The standalone slides file inlines them like the charts.
