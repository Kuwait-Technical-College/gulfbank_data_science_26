# Fraud triage in 3D

An interactive Three.js view of the Task 2 fraud model (practice simulation data, not the competition data).

## Open it

Double-click [index.html](index.html). No server and no internet are needed: Three.js is bundled in `dist/app.js` and the data is in `data/fraud_data.js`.

## What you see

Each dot is one payment the model had never seen (March to May 2026, scored by a model trained on earlier payments).

- **x** = payment amount (log), **y** = the model's chance of fraud (log), **z** = time.
- The **cut-off wall** separates the payments reviewed within the budget from the rest. Its tilt depends on the ranking:
  diagonal for probability × amount (our model), flat for probability only, upright for amount only.
- Colours: green = fraud caught, red = fraud missed, orange = reviewed but not fraud, grey = ordinary payment.
- Use the slider (or the arrow keys) to change the review budget. The right panel shows the exact score, frauds caught and net KWD saved.
- Click a dot to pin it. The card lists readable warning signs (such as a device shared with other cards).

Deep links (put after `#` in the URL, join with `&`):
`mode=value|prob|amount`, `k=0..1000`, `color=outcome|truth|type`, `view=iso|front|time`, `sel=<dot index>`, `hide=1`, `fold=l|r`, `wall=0`, `bulk=0`.
Example: `index.html#mode=amount&k=90&view=front`.

## Exact versus sampled

- Numbers in the right panel and the gain curve are **exact** over all 76,166 scored payments. The exporter cross-checks the official budget (K=380) against `ds_scoring`.
- The dots are a **sample**: all 64 frauds, the top 2,000 of each ranking and 9,000 random ordinary payments.
- "Kind of fraud" (burst, shared device, single large payment) is taken from the labels and is only used for colour.
- "Warning signs" are readable features, not an exact explanation of the model's score.

## Honest limits

- The data is synthetic and the fraud is easy: scores near 1.000 are not expected on real data.
- On this data, probability only ties probability × amount. The amount only floor scores about 0.45.
- The practice budget is much larger relative to the number of frauds than in the real competition.

## Rebuild

```bash
/opt/anaconda3/bin/python3 dashboard/tools/export_data.py   # retrains the model and rewrites data/fraud_data.js
cd dashboard && npm install && npm run build                # bundles src/main.js into dist/app.js and stamps index.html
```

The exporter needs the simulation data (git-ignored; run `simulation/generate_portfolio.py` first) and imports `solution_task_2/fraud_pipeline.py`.
`node_modules/` is git-ignored; `dist/app.js` and `data/fraud_data.js` are committed so the page works straight after cloning.
