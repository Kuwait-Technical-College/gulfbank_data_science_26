# Task 2: Fraud triage — step-by-step build plan

Goal: rank every June–November 2026 card transaction so the fraud team's top 0.5% (about 2,736 reviews)
catches as many **KWD of fraud** as possible. Background: [04-task2-fraud-triage.md](../docs/04-task2-fraud-triage.md),
scoring math: [05-scoring-formulas-explained.md](../docs/05-scoring-formulas-explained.md).

The plan has two layers:

- **Rehearse now** on the simulation (`simulation/gulfbank_ds_kit`), so the pipeline, tests and handover are
  ready before Saturday.
- **Build on the day** on the real data, using the same steps (Phases 0–6 below).

> The simulation's fraud patterns were written by us, so its scores say nothing about the real data. Use it
> to rehearse the *workflow*, never to pick features or tune numbers.

---

## 1. Facts that shape every decision

| # | Fact | What it means for us |
|---|---|---|
| 1 | Review budget K = 0.5% × 547,396 = **2,736**. Labelled fraud rate is 2,716 / 781,503 = **0.35%**, so the test set should hold about **1,900** frauds (assumes the same rate). | We can afford to review *more* transactions than there are frauds. The 2 KWD cost is paid for all K reviews no matter which we pick, so it is the same for every team. Our lever is **total fraud KWD inside our top K**, especially the large frauds. |
| 2 | The score ranks by **expected KWD saved**: `P(fraud) × amount`. | The probabilities must be *well calibrated across amount sizes*. Heavy resampling or `scale_pos_weight` distorts `p`, and `p × amount` then ranks wrongly. |
| 3 | Each transaction may use only **earlier** transactions (any card). Test rows from June on may use all training history *and* earlier test rows. | Every feature is a "look back" feature. We prove it with automated tests (Phase 2), not by eye. |
| 4 | History starts Sep 2025. Cards in training have short histories; cards in test (Jun–Nov) have long ones. | "First time at this shop / country / device" is common early and rare late. Ever-seen novelty features **drift**. Prefer windowed novelty (e.g. not seen in the last 60 days) and check drift (Phase 1). |
| 5 | Only 2,716 positives in total, about 300 a month. | A single validation split is noisy. We compare ideas on **several monthly folds** and the board moves ±0.02 by luck alone. |
| 6 | Fraud is worth **38 of the 70 automated points** (28 + 10 robustness) vs 32 for credit. The new portfolio has "a kind of fraud your training data never showed". | Generalising to unseen fraud types is the single biggest risk. Phase 5 is about this. |

## 2. Guardrails (never break these)

- No ID value as a feature (`txn_id`, `account_id`, `merchant_id`, `device_id`, `customer_id`). IDs are only
  for grouping and joining.
- No outside data, no hand-labelling, no whole-file statistics, no rank/scale across the whole test file.
  `value / (value + 1)` is fine because it looks at one row.
- No training on the new portfolio. One code path for both portfolios.
- Row order and ID order must not change any score (see the shuffle test below).

---

## Phase 0 — Setup and a safe first upload (about 15 min)

- [ ] 1. Open the workspace, run `python tools/check_setup.py`. Note whether **LightGBM** is installed (the
      manual's skeleton assumes it; locally we only have scikit-learn's `HistGradientBoostingClassifier`).
- [ ] 2. Run the baseline and upload its constant file once. This proves the upload path works.
- [ ] 3. Create the working notebook in `gulfbank_ds_kit/` (not `baseline/`). Keep one cell per step.
- [ ] 4. Start the experiment log (Section 4) with the baseline row.

## Phase 1 — Understand the real data (about 45 min)

Do this before writing features. Write each answer in the notebook.

- [ ] 4b. **Data-quality check** (the notebook has `data_quality_report`): duplicate `txn_id`, identical rows
      apart from the id, amount <= 0, missing values, unparseable timestamps, absurd amounts (a unit mistake?),
      cards or shops missing from their tables, customers without a segment, and the list of merchant categories
      (the feature code hard-codes it). Rerun it on the new portfolio at 14:00. The practice data is generated
      clean, so only the real data can tell us whether this matters.
- [ ] 5. Load transactions, merchants and `fraud_train_labels`; sort by `ts`. Check `ts` resolution (seconds?)
      and how many rows share the same card and second.
- [ ] 6. Look at actual values: `channel`, `country` (is there a home country? derive it per card as the most
      frequent earlier country instead of hard-coding one), merchant `category`, share of blank `device_id`.
- [ ] 7. **Anatomy of fraud** (labelled rows only): amount distribution fraud vs not; share by channel,
      country, category, hour of day; share with blank device; how many frauds per card.
- [ ] 8. **Fraud types.** Group the known frauds by simple behaviour (burst of payments, single large
      payment, shared device across cards, foreign/ATM...). Count each type and its total KWD. This tells us
      where the money is and sets up leave-one-type-out testing in Phase 5.
- [ ] 9. **Drift check.** Compare Sep–Dec with Jan–May for amount quantiles, channel mix, new-merchant rate and
      history length. Then compare train vs test features (analysis only, no labels, never part of the
      pipeline). Anything that moves a lot is a drift risk.
- [ ] 10. Check the relation to accounts/customers: card limit and customer salary are available through the
      join. Are frauds large relative to the limit?

## Phase 2 — Validation harness and tests, before features (about 30 min)

- [ ] 11. **Folds.** Rolling origin by month: validate on Jan, Feb, Mar, Apr, May, each trained only on data
      before that month. Also keep the official check (train before 2026-03-01, check from 2026-03-01) because
      `tools/local_score.py` uses it. On each fold, K = 0.5% of that fold's rows, as in the real score.
- [ ] 12. **Metric.** Use the kit's `tools/ds_scoring.py`. Check its function names first; if unsure, rewrite
      the six-line metric from Appendix A and confirm it reproduces `local_score.py` on the same predictions.
- [ ] 13. **Floors to beat** on every fold: random order; rank by `amount` alone; rank by a simple rule such as
      "many payments in the last hour". Any model must clearly beat these.
- [ ] 14. **Two automated self-tests** run after every change to features (tested; copy as-is):

```python
def prefix_invariance_test(build_fn, tx, cutoff, cols, tol=1e-9):
    """Features for rows before `cutoff` must not change when later rows are deleted."""
    full = build_fn(tx)[cols]
    part = build_fn(tx[tx.ts < cutoff])[cols]          # both indexed by txn_id
    diff = (full.loc[part.index].fillna(-999) - part.fillna(-999)).abs().max()
    return "PASS" if (diff <= tol).all() else f"FAIL: {dict(diff[diff > tol])}"

def shuffle_test(build_fn, tx, cols, tol=1e-9):
    """Row order must not matter."""
    a = build_fn(tx)[cols]
    b = build_fn(tx.sample(frac=1, random_state=1))[cols].loc[a.index]
    return "PASS" if (a.fillna(-999) - b.fillna(-999)).abs().max().max() <= tol else "FAIL"
```

  Both returned `max diff 0.0` on the simulation for `n_prev` and `amt_mean_prev` (the code above was run
  exactly as written), and the prefix test correctly **failed** on a deliberately leaky feature. Also run `tools/check_handover.py` at the end of every
  phase from Phase 3 on; it does the same check on the final `predict.py`.

## Phase 3 — Features (about 90 min)

**Design rule: "past" means a strictly earlier timestamp.** Same-second rows are not each other's past.
This removes any need to break ties with `txn_id` or row order (which the rules forbid using; our earlier
worked example sorted ties by `txn_id`, so the final code should not copy that). Tested pattern:

```python
df = df.sort_values(["account_id", "ts"], kind="mergesort")
df["n_prev"] = df.groupby("account_id")["ts"].rank(method="min").astype(int) - 1   # strictly earlier rows
# sums: aggregate to (card, ts) first, then cumsum - own, then merge back (see the test in Phase 2)
```

Build in this order and re-run both self-tests after each group. Priority = expected value / effort.

| Group | Features (all from earlier rows only) | Shift risk |
|---|---|---|
| **A. Amount vs the card's own past** | amount ÷ card mean, ÷ card max, z-score; amount ÷ card limit (join `accounts`); amount ÷ customer salary | Low. Relative features survive a change in amount scale. |
| **A2. Peer baselines** *(added from an external best-practice review)* | log-amount minus the earlier average for the same customer segment, and for the same merchant category. Helps cards with little history. Use as a *relative* number, never the raw segment label (the new portfolio has a different segment mix) | Low |
| **B. Velocity** | payments, distinct merchants and total KWD in the last 10 min / 1 h / 24 h; seconds since last payment; **tiny payments in the last hour** (card testing, see the note below) | Low |
| **C. Novelty (windowed)** | merchant / country / device / channel / category not seen on this card in the last 30–60 days; "first ever" flag kept as a separate feature | **High for "first ever"** (fact 4). Prefer the windowed version. |
| **C2. Country change** *(added)* | number of payments in the last 2 h from a *different* country. A stand-in for "impossible travel": we have no coordinates, only `country`. Implemented as (all recent payments) minus (same-country recent payments), so same-second ties cannot change it | Low |
| **D. Cross-card** | device seen on other cards before now (count of distinct other cards); merchant's recent payment volume | Medium. Tested approach: first-seen time per (device, card), cumulative count per device, then `pd.merge_asof(..., by="device_id", allow_exact_matches=False)` and subtract the card's own earlier appearance. It matched a brute-force check on all 13,003 simulated device rows (19 of them non-zero). |
| **E. Context** | hour, weekday, channel, merchant category, `has_device`, foreign vs the card's usual country | Low. Avoid hard-coded country names. |
| **F. Merchant risk from labels** *(optional, last)* | fraud rate of a merchant using only labels known before the transaction | **High.** Test rows from Jun on have no fresh labels, so training must use the same staleness. Skip unless the other groups plateau. |

Notes:
- **Card testing (tiny payments) belongs in a rule, not in the model, when the training data has none.** In the
  simulation the feature fired on 0 of 217 training frauds but on 0.6% of normal payments, so a model would learn
  "tiny payments mean normal", the opposite of the truth. Compute it, keep it out of the model's columns, and let a
  plain rule (three or more tiny payments in an hour) raise the score. On the real data first check whether it
  fires on any known fraud; if it does, it may deserve to be a model feature. Set the "tiny" threshold from the
  real amount distribution (we used 5 KWD).
- **Brute-force test every count feature.** The test must include rows where the feature fires (a plain random
  sample can have only a handful). Our first attempt of this check was itself wrong (a timestamp unit mistake), so
  test the test.
- `n_prev` and card-history length are risky as raw features (fact 4). Cap them or drop them if the drift check
  in step 9 shows a shift.
- Vectorise. 1.3M rows with row-by-row Python loops will be slow, and `check_handover.py` runs `predict.py`
  three times. Time `predict.py` early and keep it to a few minutes.
- Fill missing values with an explicit sentinel (or let the GBM handle NaN) the same way in training and
  prediction.

## Phase 4 — Model and objective (about 60 min)

- [ ] 15. **Start simple:** one gradient-boosted tree model, shallow (depth about 3–4), regularised
      (`l2_regularization`, `min_samples_leaf` about 25+), fixed random seed. In the simulation an
      unregularised model scored **0.0** after the retrain-on-all step while a lightly regularised one scored
      **1.0**, so the step that validation never sees is the one that can break. Mimic it: the last rolling
      fold already "trains on everything before the fold, scores after".
- [ ] 16. **Compare objectives on the same folds** (keep a row per variant in the log):
  1. `p × amount` from a plain classifier (the baseline),
  2. rank by `p` only (to confirm that amount matters),
  3. classifier trained with `sample_weight = amount` (or a capped amount),
  4. `p^a × amount` with `a` in {0.5, 1, 2},
  5. a blend of the GBM score with a simple rule score (Phase 5).
- [ ] 17. **Imbalance:** do not oversample or reweight classes for the ranking model; if you do, recalibrate
      afterwards (isotonic or Platt, fit on the validation fold) before multiplying by amount.
- [ ] 18. **Accept a change only if it helps on most folds**, not just the mean. Fraud labels are few, so one
      big fraud can swing a fold. Record the mean, the worst fold and the official-check score.
- [ ] 18b. **Other model families** (notebook Phase 4b): random forest, extra trees and logistic regression on the
      same folds. In the simulation boosting was at or near the top and logistic regression, the easiest to explain
      to a regulator, was close behind; averaging models did not beat the single boosting model. Keep logistic
      regression as a benchmark. When combining models, **average probabilities, never ranks** (ranking across the
      whole file uses later rows and breaks rule 3).
- [ ] 18c. **Unsupervised anomaly detector** (isolation forest, notebook Phase 4c) fitted on training-period features
      only. Try it as a floor, as a model column and alone, on both the rolling folds and the unseen-fraud-type
      test (hiding that type from the detector too). In the simulation the loose floors (top 1% and 0.5%) hurt a lot
      because ordinary payments look unusual too and crowd out fraud at a tight budget; the strict floor (0.1%) was
      neutral, and the rule safety net protected more per false alarm. **Left off.** Adopt it only if the strict floor
      helps on the unseen-type test without hurting the folds.
- [ ] 19. Fix the number of trees from the folds; for the final fit use that fixed number on all labelled data.
      No early stopping on a set that is also used for choosing.

## Phase 5 — Robustness for the new portfolio (about 60 min, plus after 14:00)

Before 14:00 (nothing to run on yet, but prepare):

- [ ] 20. **Leave-one-fraud-type-out test** using the types from step 8: train without one type, test on it.
      A model that collapses here will probably collapse on the new portfolio's new fraud.
- [ ] 21. Prefer behavioural, relative signals (groups A, B, C, E) over memorising specific merchants,
      devices or absolute amounts. Check that dropping a single feature group does not zero the score.
- [ ] 22. Write 2–3 **rule scores** (allowed by the manual): e.g. many payments in a short window, new device
      plus new country, amount far above the card's norm. Evaluate each alone and as a blend; they cover fraud
      types the GBM never saw.
- [ ] 23. `predict.py` must work on any data folder with the same columns (no hard-coded paths, dates or
      values such as a fixed "last month" or a country name).

At about 14:00 (you may study the new data, never train on it):

- [ ] 24. Run the *unchanged* `predict.py` on the new portfolio, validate with `--data`, upload both
      robustness files immediately (a missing upload scores 0).
- [ ] 25. Study the new data: feature distributions vs the original (amount, channel mix, device blank share,
      velocity). Inspect the top 50 highest-scored new transactions by eye: do they look like fraud? Look for
      patterns the model scores low (e.g. tiny repeated payments, ATM bursts).
- [ ] 26. If something clearly needs fixing: add or change features or rules, **retrain on the original
      labelled data**, save models, rerun on **both** portfolios and re-upload **all four** files. Otherwise
      leave the code alone.

## Phase 6 — Ship (start early; final by 15:45)

- [ ] 27. **Get `handover/predict.py` working by about 12:30** with the first reasonable model, then update it
      as the model improves. Do not leave this for the last hour.
- [ ] 28. Keep one source of truth for features: write them as a function in the notebook, paste it unchanged
      into `predict.py`, then confirm with `check_handover.py --against <last uploaded files>` that the output
      is identical. If you want a helper module inside `handover/`, ask the organizers first; a single
      `predict.py` is the safe default.
- [ ] 29. Final checks: `predict.py` loads saved models (never trains), no ID in the feature list, the output
      transform is row-wise `value / (value + 1)`, runtime is acceptable, `NOTES.md` explains the idea in plain
      words for the judges (accurate, safe, explainable).
- [ ] 30. Upload cadence: a few uploads at big milestones, not many small tweaks (board moves ±0.02 by luck;
      10 per hour, 40 total).

---

## 3. Time budget on the day (fraud share, assuming one person per task)

| Time | Focus |
|---|---|
| 9:30–10:15 | Phase 0 and Phase 1 |
| 10:15–10:45 | Phase 2 (folds, floors, self-tests) |
| 10:45–12:15 | Phase 3 features A, B, E first; then C, D |
| 12:15–12:45 | First model + **first working `predict.py`** (steps 15, 27) |
| 12:45–13:45 | Phase 4 objective comparison; Phase 5 steps 20–23 |
| 14:00 | New portfolio: steps 24–25 |
| 14:15–15:15 | Fixes only if step 25 shows a real problem; otherwise improve on validation |
| 15:15–15:45 | Final retrain, re-run both portfolios, upload all four files, `NOTES.md`, `check_handover.py` PASS |
| 16:00 | Freeze |

**Decision gates:** (A) model clearly beats all floors on most folds before 12:30; (B) both self-tests pass
and `check_handover.py` passes before 14:00; (C) all four uploads done and `handover/` untouched after 16:00.

## 4. Experiment log (copy into the notebook or a CSV)

| # | Change | Fold mean | Worst fold | Official check | Self-tests | Keep? |
|---|---|---|---|---|---|---|
| 0 | rank by amount only (floor) | | | | n/a | |
| 1 | GBM, features A+B, `p × amount` | | | | | |

## 5. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A feature accidentally uses the future | Prefix and shuffle tests after every change; `check_handover.py` |
| Same-second ties make results depend on row/ID order | Strictly-earlier definition of "past" (Phase 3) |
| Novelty features drift as history grows | Windowed novelty; drift check in step 9; cap history length |
| Retrain-on-all step overfits and nobody notices | Regularised model; last rolling fold mimics the final fit |
| Rare labels make validation noisy | Several monthly folds; judge by most folds, not one |
| New fraud type is missed | Behavioural features, rule blend, leave-one-type-out test |
| `predict.py` too slow or breaks on new data | Vectorised code, time it early, no hard-coded values, test on the new-portfolio folder |
| Over-tuning to the board | Decide with local folds; trust big moves only |

## 6. Rehearse now on the simulation (what to do before Saturday)

A finished, commented walk-through of Phases 0–6 lives in
[`fraud_triage_solution.ipynb`](fraud_triage_solution.ipynb) (read
its [README](README.md) first). Try the steps yourself, then compare with it.
Note that the practice fraud is far easier than real fraud, so the notebook's scores are not a target.

1. Run Phases 0–2 against `simulation/gulfbank_ds_kit` (data already generated).
2. Implement feature groups A, B and E in the notebook with the strictly-earlier pattern; pass both tests.
3. Fit the baseline model and compare floors, objectives 1–3 and a rule blend on rolling folds.
4. Build `handover/predict.py`, pass `tools/check_handover.py`, then run the 14:00 drill: unzip the new
   portfolio, validate, upload both robustness files to the practice portal, run `finalize`.
5. Time every step. The goal is to know how long each takes, so Saturday has no surprises.

## 7. Open questions to settle early (ask the assistant or an organizer)

- Is a helper module next to `predict.py` inside `handover/` accepted, or must everything be in one file?
- Is `LightGBM` installed in the workspace? (affects `feature_name_` handling in the skeleton)
- Are same-second ties handled the way we assume? (Our strictly-earlier design avoids needing an answer.)
