# solution_task_1/ : credit early warning (Task 1)

The plan, implemented and tested on the practice simulation.

| File | What it is |
|---|---|
| [credit-model-plan.md](credit-model-plan.md) | Step-by-step plan (Phases 0-6), with Section 8 listing what the implementation measured |
| [credit_early_warning_solution.ipynb](credit_early_warning_solution.ipynb) | The step-by-step notebook (78 cells, 16 charts) with explanations and "what we saw" notes. Saved with outputs, so you can read it without running it |
| [credit_pipeline.py](credit_pipeline.py) | The tested code: features, model settings, submission. **Written by the notebook** (`%%writefile`) and imported by it, so what is tested is exactly what ships |
| [predict_credit.py](predict_credit.py) | `python predict_credit.py DATA_DIR OUT_DIR [--model PATH]`: loads the saved model and writes `credit_submission.csv`, like the real handover script |
| `artifacts/` | The saved model and the files it produced (git-ignored; recreated by the notebook) |

The fraud half is in [../solution_task_2/](../solution_task_2).

## Run it

Open the notebook with the Python environment that has pandas, scikit-learn and matplotlib and choose **Run All**
(about 10 minutes on the real data). It needs the competition data in `simulation/gulfbank_ds_kit/data`. It ends with the kit's own
local check (`tools/local_score.py`: accounts alive on 30 Nov 2025, model trained on snapshots up to 31 May 2025). The 14:00
new-portfolio steps run only when a compatible folder is present in `simulation/new_portfolio_release/`, and are skipped otherwise.

## What it demonstrates

- **Time-safe features:** 31 features in 8 groups, built from a month-by-account grid with backward-looking windows only.
  Checked against plain loops, and by the **delete-later-rows test** (passes; a deliberately leaky feature fails it).
- **An honest validation design:** every month-end is a training snapshot, but a snapshot `s` is allowed for validation
  snapshot `v` only if `s <= v - 6 months`; three validation snapshots; the official scorer; the bootstrap noise level.
- **Evidence, not feelings:** simple floors, feature-group ablations, number of trees, early stopping, calibration repairs,
  logistic benchmark, averaging, balance weighting. Most ideas are a tie inside the noise; isotonic calibration, 300 trees and
  random row splits are the ones that visibly go wrong.
- **Robustness and shipping:** skill by product, segment and history length; the loss-error noise floor by portfolio
  size; the prediction script; the kit's checker; shuffled-row and removed-month tests; the 14:00 new-portfolio drill.

## Results on the real data (so you know what "normal" looks like)

The kit's local check (30 Nov 2025 accounts, trained on snapshots up to 31 May 2025): score **0.579**, ranking skill 0.605, loss
error 0.142. The figures written inside the notebook (floor 0.302, boosting 0.371, logistic 0.365, practice board 0.359) came
from the older practice data and are refreshed by **Run All**. Re-measure everything on each new dataset.

## Using it on the real day

Redo Phase 1 on the real data, then re-run the folds. Paste `credit_pipeline.py` into `handover/predict.py` and call
`make_credit_submission()` from its `main()` (it is already tested to coexist with the fraud pipeline in one file: the two
use different function names). Ask an organizer whether a helper module inside `handover/` is accepted.

## Known limits

- The practice default process is simpler than a real bank's, so feature values and tree counts are not targets.
- Feature-group differences are mostly inside the noise: the real data may rank the groups differently.
- scikit-learn 1.9's boosting crashes on an all-missing training column (see plan Section 8); the notebook guards it.
