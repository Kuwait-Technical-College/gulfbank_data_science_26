# solution_task_1/ : credit early warning (Task 1)

The plan, implemented and tested on the real competition data.

| File | What it is |
|---|---|
| [credit-model-plan.md](credit-model-plan.md) | Step-by-step plan (Phases 0-6), with Section 8 listing what the implementation measured |
| [credit_early_warning_solution.ipynb](credit_early_warning_solution.ipynb) | The step-by-step notebook (78 cells, 16 charts) with explanations and "what we saw" notes. Saved with outputs, so you can read it without running it |
| [credit_pipeline.py](credit_pipeline.py) | The tested code: features, model settings, submission. **Written by the notebook** (`%%writefile`) and imported by it, so what is tested is exactly what ships |
| [predict_credit.py](predict_credit.py) | `python predict_credit.py DATA_DIR OUT_DIR [--model PATH]`: loads the saved model and writes `credit_submission.csv`, like the real handover script |
| [train_credit.py](train_credit.py) | `python train_credit.py DATA_DIR MODEL_PATH`: the notebook's final fit without the notebook (all labelled snapshots), for machines that only have the kit. Same predictions as the notebook's model |
| `artifacts/` | The saved model and the files it produced (git-ignored; recreated by the notebook) |

The fraud half is in [../solution_task_2/](../solution_task_2).

## Run it

Open the notebook with the Python environment that has pandas, scikit-learn and matplotlib and choose **Run All**
(about 20 minutes on the real data). It needs the competition data in `simulation/gulfbank_ds_kit/data`. It ends with the kit's own
local check (`tools/local_score.py`: accounts alive on 30 Nov 2025, model trained on snapshots up to 31 May 2025). The 14:00
new-portfolio steps run only when a compatible folder is present in `simulation/new_portfolio_release/`, and are skipped otherwise.

## What it demonstrates

- **Time-safe features:** 58 features in 9 groups, built from a month-by-account grid with backward-looking windows only.
  Checked against plain loops, and by the **delete-later-rows test** (passes; a deliberately leaky feature fails it).
- **An honest validation design:** every month-end is a training snapshot, but a snapshot `s` is allowed for validation
  snapshot `v` only if `s <= v - 6 months`; three validation snapshots; the official scorer; the bootstrap noise level.
- **Evidence, not feelings:** simple floors, feature-group ablations, number of trees, early stopping, calibration repairs,
  logistic benchmark, averaging, balance weighting. Cash-flow features are the group that matters most; more trees and
  a deeper model help on the real data's size; calibration repairs, averaging and balance weighting do not.
- **Robustness and shipping:** skill by product, segment and history length; the loss-error noise floor by portfolio
  size; the prediction script; the kit's checker; shuffled-row and removed-month tests; the 14:00 new-portfolio drill.

## Results on the real data (so you know what "normal" looks like)

The kit's local check (30 Nov 2025 accounts, trained on snapshots up to 31 May 2025): score **0.631**, ranking skill 0.652, loss
error 0.107. Mean score over the three validation folds: **0.650** (lateness-band floor 0.351, lateness-only boosting 0.433,
logistic regression 0.537). Removing the cash-flow features costs 0.110, the largest by far. The first, smaller model
(31 features, depth 3, 100 trees) scored 0.579 on the same local check and 0.597 on the portal's board. The loss error of a
*perfect* model on a portfolio of this size is about 0.105, so calibration has little left to give. Re-measure everything on
each new dataset.

**Final model (15:30 update):** 78 features in 12 groups (20 added: roll rates and streaks, whole-customer totals, money-flow
steadiness) and the average of three boosted-tree models (depth 5, 500 trees, each split sees a random half of the features).
Mean score over the three folds: **0.654** against 0.650 before (0.636 against 0.631 on the 30 Nov 2025 fold). The gain is
inside the noise of about 0.011, but no fold got worse. The other numbers in this file and in the notebook's saved outputs are
from the 58-feature single model.

## Using it on the real day

Redo Phase 1 on the real data, then re-run the folds. Paste `credit_pipeline.py` into `handover/predict.py` and call
`make_credit_submission()` from its `main()` (it is already tested to coexist with the fraud pipeline in one file: the two
use different function names). Ask an organizer whether a helper module inside `handover/` is accepted.

## Known limits

- Feature values and tree counts depend on the amount of data: the first, shallower settings were chosen on a much smaller dataset.
- The board of the real test (June to November 2026) is the future; expect it to run lower, and its loss error higher, than the local check.
- scikit-learn 1.9's boosting crashes on an all-missing training column (see plan Section 8); the notebook guards it.
