# solution_task_2/ : fraud triage (Task 2)

| File | What it is |
|---|---|
| [fraud-model-plan.md](fraud-model-plan.md) | Step-by-step plan for Task 2 (fraud triage): facts, guardrails, Phases 0-6, day-of time budget, risks |
| [fraud_triage_solution.ipynb](fraud_triage_solution.ipynb) | The plan implemented on the practice data: the step-by-step notebook (Phases 0-6, plus 4b model families and 4c an anomaly detector) with explanations, comments and 16 charts. Saved with outputs, so you can read it without running it |
| `fraud_pipeline.py` | The tested code (features, model settings, prediction). **Written by the notebook** (`%%writefile`) and imported by it, so what is tested is exactly what ships |
| `predict_fraud.py` | `python predict_fraud.py DATA_DIR OUT_DIR [--anomaly PATH]`: loads the saved model and writes `fraud_submission.csv`, like the real handover script |
| `train_fraud.py` | `python train_fraud.py DATA_DIR MODEL_PATH`: the notebook's final fit without the notebook (all labelled transactions), for machines that only have the kit. Same predictions as the notebook's model |
| `artifacts/` | The saved model and the submission files it produced (git-ignored; recreated by the notebook) |
| [../dashboard/](../dashboard) | A 3D view of how the fraud model ranks payments |

The credit side (Task 1) is in [../solution_task_1/](../solution_task_1).

## The worked solution

It is for **learning the workflow**: the practice fraud is much easier than real fraud, so do not expect these
scores on Saturday.

### Run it

Open the notebook with the Python environment that has pandas, scikit-learn and matplotlib, choose **Run All**
(about 4 minutes). It needs the practice data (`python ../simulation/generate_portfolio.py`).

### What it demonstrates

- **Time-safe features:** every feature looks only at strictly earlier transactions, in a fast vectorised helper
  checked against brute force. Two automated tests (delete later rows, shuffle the rows) pass, and a
  deliberately leaky feature is shown failing the first one.
- **Fair comparison:** five rolling monthly folds, simple floors to beat, a "tight budget" score that mimics the
  real day (the real review budget is only ~1.4x the number of frauds), and feature-group ablations.
- **Robustness:** a leave-one-fraud-type-out test (device rings fall from 0.86 to 0.28 when never seen, rules
  win most of it back) and a rehearsal of the 14:00 new-portfolio step.
- **Shipping:** save the model, predict from a script, validate with the kit's checker, run the
  later-transactions check, and "upload" to the practice portal (team `solution_demo`).

### What was added from the external best-practice review (and what it showed)

| Addition | Result on the practice data |
|---|---|
| Data-quality report (reusable on the new portfolio) | All checks clean, because we generated the data clean. Its value is on the real files |
| Peer baselines (segment, merchant category) | Separates fraud on its own, but added nothing beyond the existing features in the ablation |
| Country-change count ("impossible travel" stand-in) | Fires on 48% of frauds vs 0.5% of normal payments, but again added nothing beyond the other features |
| Tiny payments in the last hour (card testing) | Fires on **0** training frauds, so it is a **rule**, not a model feature |
| Other model families + averages | Boosting at or near the top; logistic regression close; averages did not help |
| Isolation-forest anomaly detector | Loose floors hurt; strict floor neutral; **tested and left off** |

None of these moved the validation scores much because this practice data is easy. They are **hypotheses to test on
the real data** with the same folds and the same unseen-fraud-type test.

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

The code in `fraud_pipeline.py` and the notebook source reflect the changes above. The charts, tables and some
written comments inside the notebook were produced on the earlier practice data and are refreshed by **Run All**
(about 15 to 20 minutes on the real data).

### Using it on the real day

Reuse the structure, not the numbers: redo Phase 1 on the real data, then update the category list and the
rules in `rule_p`, and paste `fraud_pipeline.py` into `handover/predict.py` (the manual wants one file; ask an
organizer before adding helper files).

## Conventions

- Develop and rehearse against `simulation/gulfbank_ds_kit` first; the real workspace has the real data.
- What actually gets graded is `handover/predict.py` plus saved models inside the workspace's
  `gulfbank_ds_kit/handover/`. Anything here is preparation, not the deliverable.
- Never commit generated data, saved models or the practice answer key (see the repo `.gitignore`).
