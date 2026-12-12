# solution_task_2/ : fraud triage (Task 2)

| File | What it is |
|---|---|
| [fraud-model-plan.md](fraud-model-plan.md) | Step-by-step plan for Task 2 (fraud triage): facts, guardrails, Phases 0-6, day-of time budget, risks |
| [fraud_triage_solution.ipynb](fraud_triage_solution.ipynb) | The plan implemented on the real data: the step-by-step notebook (Phases 0-6, plus 4b model families, 4c an anomaly detector and 4d more capacity and CatBoost) with explanations, comments and charts. Saved with outputs, so you can read it without running it |
| `fraud_pipeline.py` | The tested code (features, model settings, prediction). **Written by the notebook** (`%%writefile`) and imported by it, so what is tested is exactly what ships |
| `predict_fraud.py` | `python predict_fraud.py DATA_DIR OUT_DIR [--anomaly PATH]`: loads the saved model and writes `fraud_submission.csv`, like the real handover script |
| `train_fraud.py` | `python train_fraud.py DATA_DIR MODEL_PATH`: the notebook's final fit without the notebook (all labelled transactions), for machines that only have the kit. Same predictions as the notebook's model |
| `artifacts/` | The saved model and the submission files it produced (git-ignored; recreated by the notebook) |
| [../dashboard/](../dashboard) | 3D views of the fraud and credit models |

The credit side (Task 1) is in [../solution_task_1/](../solution_task_1).

## The worked solution

Every number below is an honest out-of-time check on the real data (train on earlier months, test on later ones). The real
test is the future (June to November 2026), so expect a little less.

**Result:** the official local check scores **0.851** (491 of 943 frauds caught in the top 1,341). The first, small model scored
0.809 (414 caught). The model we ship is scikit-learn gradient boosting with depth 8, 63 leaves and 600 trees; the gain is
about +0.045 on each of five rolling folds. **CatBoost ties it and averaging the two adds nothing reliable, so CatBoost is
not used** (it is also not one of the kit's required libraries).

### Run it

Open the notebook with the Python environment that has pandas, scikit-learn and matplotlib, choose **Run All**
(about 30 minutes on the real data). It needs the competition data in `simulation/gulfbank_ds_kit/data`. CatBoost is optional:
Phase 4d skips it when it is not installed.

### What it demonstrates

- **Time-safe features:** every feature looks only at strictly earlier transactions, in a fast vectorised helper
  checked against brute force. Two automated tests (delete later rows, shuffle the rows) pass, and a
  deliberately leaky feature is shown failing the first one.
- **Fair comparison:** five rolling monthly folds, simple floors to beat, a "tight budget" score that mimics the
  real day (the real review budget is only ~1.4x the number of frauds), and feature-group ablations.
- **Robustness:** a leave-one-fraud-type-out test (a large single payment falls from 0.73 to 0.59 when never seen, the
  hardest case; bursts 0.81 to 0.76; device rings 0.92 to 0.84) and a rehearsal of the new-portfolio step.
- **Shipping:** save the model, predict from a script, validate with the kit's checker, run the
  later-transactions check, and score with the kit's own `local_score.py`.

### What was added from the external best-practice review (and what it showed)

| Addition | Result on the real data |
|---|---|
| Data-quality report (reusable on the new portfolio) | Clean, except 1,111 payments above 100x the median (large but real) |
| Peer baselines (segment, merchant category) | Separates fraud on its own, but added nothing beyond the existing features in the ablation |
| Repeat payment (same shop, same amount, seen before) | 0.3% of frauds against 19% of normal payments, but removing it changes nothing |
| Tiny payments in the last hour (card testing) | 11% of frauds against 1% of normal payments; three or more in an hour is 47% precise, so it is a **rule** |
| Other model families + averages | Random forest ties boosting; logistic regression is far behind (0.27 against 0.62 average precision) |
| Bigger boosting model (depth 8, 600 trees) | **+0.045 on every fold**: the shipped model |
| CatBoost, and the average with it | Ties the scikit-learn model; average within noise; **not used** |
| Isolation-forest anomaly detector | Loose floors hurt; strict floor neutral; **tested and left off** |

The velocity features (payments in the last 10 minutes, hour and day) are by far the most important group: removing them
halves average precision.

### Known quirks of the data (measured on the real data)

- **Night payments:** about 25% of frauds happen between midnight and 6am against about 3% of normal payments, a strong
  but not perfect signal (the older practice data had no normal payments at night at all).
- **Subscriptions:** about 23% of all payments fall in the 08:00 hour, mostly online telecom, streaming and charity
  payments. Many repeat the same shop and amount every month, and almost never turn out to be fraud (0.3% of frauds are
  such repeats against 19% of normal payments), which is why the model has an `n_same_merch_amt` feature.
- **Country:** the payment country always equals the shop's country, so a country *mismatch* carries no information
  and there is no country-change feature.
- **Rules:** two of the four first rules (a device already used on other cards; a big amount in a new country) fired on
  too many normal payments (4.6% and 7.4% precision) and cut the validation score from 0.81 to 0.71 and the average
  precision from 0.60 to 0.42. Only the burst rule (93% precision) and the card-testing rule (47%) are kept.

### Notes on the saved notebook

The code in `fraud_pipeline.py`, the written notes and the outputs of every analysis cell reflect the real data and the shipped
model. Two small leftovers: the chart in Phase 1a still carries the old titles ("practice simulation"; its numbers are the
real ones), and the new-portfolio rehearsal in Phase 5b is skipped in the saved run because it looks for the old
`simulation/new_portfolio_release/` folder. The real new portfolio is in `simulation/gulfbank_ds_kit/data_new_portfolio`; point
`NEW_DATA` at it to run the rehearsal.

### Using it on the real day

Reuse the structure, not the numbers: redo Phase 1 on the real data, then update the category list and the
rules in `rule_p`, and paste `fraud_pipeline.py` into `handover/predict.py` (the manual wants one file; ask an
organizer before adding helper files).

## Conventions

- Develop and rehearse against `simulation/gulfbank_ds_kit` first; the real workspace has the real data.
- What actually gets graded is `handover/predict.py` plus saved models inside the workspace's
  `gulfbank_ds_kit/handover/`. Anything here is preparation, not the deliverable.
- Never commit generated data, saved models or the practice answer key (see the repo `.gitignore`).
