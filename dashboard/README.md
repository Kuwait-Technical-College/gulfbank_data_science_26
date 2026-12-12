# Model dashboards in 3D

Two interactive Three.js pages, built on the competition data. Use the tabs at the top of the left panel to switch between them:

- [index.html](index.html): **Fraud triage** (Task 2): which payments the model sends for review.
- [credit.html](credit.html): **Credit early warning** (Task 1): which accounts the model puts on a watch list.

## Open it

Double-click [index.html](index.html) or [credit.html](credit.html). No server and no internet are needed: Three.js is bundled in `dist/app.js` and `dist/credit.js`, and the data is in `data/fraud_data.js` and `data/credit_data.js`.

## Fraud triage: what you see

Each dot is one payment the model had never seen (March to May 2026, scored by a model trained on earlier payments).

- **x** = payment amount (log), **y** = the model's chance of fraud (log), **z** = time.
- The **cut-off wall** separates the payments reviewed within the budget from the rest. Its tilt depends on the ranking:
  diagonal for probability × amount (our model), flat for probability only, upright for amount only.
- Colours: green = fraud caught, red = fraud missed, orange = reviewed but not fraud, grey = ordinary payment.
- Use the slider (or the arrow keys) to change the review budget. The right panel shows the exact score, frauds caught and net KWD saved.
- Click a dot to pin it. The card lists readable warning signs (such as a device shared with other cards).

Deep links (put after `#` in the URL, join with `&`):
`mode=value|prob|amount`, `k=0..3000`, `color=outcome|truth|type`, `view=iso|front|time`, `sel=<dot index>`, `hide=1`, `fold=l|r`, `wall=0`, `bulk=0`.
Example: `index.html#mode=amount&k=1341&view=front`.

## Fraud triage: exact versus sampled

- Numbers in the right panel and the gain curve are **exact** over all 268,328 scored payments (the last three labelled months, March to May 2026, scored by a model trained on earlier payments). The exporter cross-checks the official budget (K=1,341) against `ds_scoring`.
- The dots are a **sample**: all 943 frauds, the top 3,000 of each ranking and 9,000 random ordinary payments.
- "Kind of fraud" (burst, shared device, single large payment) is taken from the labels and is only used for colour.
- "Warning signs" are readable features, not an exact explanation of the model's score.

## Fraud triage: honest limits

- This is a check on three past months; the real test (June to November 2026) may look different.
- Probability × amount scores about 0.81, probability only about 0.80 and the amount-only floor about 0.23 at the official budget, so multiplying by the amount helps only a little on this data.
- The official budget (K=0.5% of the payments, about 1.4 reviews per fraud) is tight: missing a large fraud really hurts.

## Credit early warning: what you see

Each dot is one loan or card that was not yet 90 days late on 30 Nov 2025, scored by a model that had only seen snapshots up to 31 May 2025. The outcomes are real: the data runs to 31 May 2026, so we know which accounts reached 90+ days late in the following six month-ends.

- **x** = days late today, **y** = the model's chance of default (log), **z** = cash withdrawn as a share of the customer's usual salary.
- The **cut-off plane** separates the accounts on the watch list from the rest: flat across the risk axis for our model, upright across the days-late axis for the lateness-only floor.
- Colours: green = default caught, red = default missed, orange = watched but did not default, grey = no default.
- The slider sets the size of the watch list. The right panel shows defaults caught, how many of them were **current today** (lateness alone cannot see these), the real loss caught, the gain curve, ten calibration groups (expected versus real loss in KWD) and which groups of inputs the model leans on.
- The score, ranking skill and loss error shown match `tools/local_score.py` (0.631, 0.652 and 0.107).

Deep links: `mode=model|late`, `k=0..6000`, `color=outcome|truth|product`, `view=iso|front|side`, `sel=<dot index>`, `hide=1`, `fold=l|r`, `wall=0`, `bulk=0`.
Example: `credit.html#mode=late&k=1155&view=front`.

## Credit early warning: exact versus sampled

- Numbers in the right panel, the curves, the calibration groups and the importance bars are **exact** over all 23,094 accounts of the snapshot (715 defaults, 340 of them from accounts that were current). The exporter cross-checks the score against `ds_scoring`.
- The dots are a **sample**: every default, the 3,000 accounts the model ranks highest and 7,000 random others.
- "What the model leans on" shuffles one group of inputs at a time on these accounts and shows the drop in average precision.

## Credit early warning: honest limits

- It is one past snapshot. On the real test the board score has run lower and its loss error higher.
- A *perfect* model has a loss error of about 0.105 on a portfolio of this size, so the 0.107 shown is already at that floor.

## Rebuild

```bash
python3 dashboard/tools/export_data.py     # retrains the fraud model and rewrites data/fraud_data.js
python3 dashboard/tools/export_credit.py   # retrains the credit model and rewrites data/credit_data.js
cd dashboard && npm install && npm run build   # bundles src/main.js and src/credit.js into dist/ and stamps both pages
```

The exporters need the competition data in `simulation/gulfbank_ds_kit/data` and import `solution_task_2/fraud_pipeline.py` and `solution_task_1/credit_pipeline.py` (written by the two solution notebooks).
`node_modules/` is git-ignored; `dist/` and `data/` are committed so the pages work straight after cloning.
