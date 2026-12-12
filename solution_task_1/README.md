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
(about 1.5 minutes). It needs the practice data (`python ../simulation/generate_portfolio.py`). It "uploads" to the practice
portal under its own team, `credit_solution_demo`, so it does not touch the fraud solution's team.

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

## Results on the practice data (so you know what "normal" looks like)

Mean score over three validation folds: lateness-band floor **0.302**, boosting **0.371**, logistic regression 0.365.
Practice portal board: **0.359** (new portfolio: 0.335). Real data will differ: re-measure everything.

## Using it on the real day

Redo Phase 1 on the real data, then re-run the folds. Paste `credit_pipeline.py` into `handover/predict.py` and call
`make_credit_submission()` from its `main()` (it is already tested to coexist with the fraud pipeline in one file: the two
use different function names). Ask an organizer whether a helper module inside `handover/` is accepted.

## Known limits

- The practice default process is simpler than a real bank's, so feature values and tree counts are not targets.
- Feature-group differences are mostly inside the noise: the real data may rank the groups differently.
- scikit-learn 1.9's boosting crashes on an all-missing training column (see plan Section 8); the notebook guards it.
