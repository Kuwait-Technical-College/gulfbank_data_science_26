# Task 1: Credit early warning — step-by-step build plan

Goal: for each of the ~23,079 loans and cards that are not yet 90+ days late on 31 May 2026, give the **honest
probability** that it reaches 90+ DPD at any month-end from June to November 2026. Background:
[03-task1-credit-early-warning.md](../docs/03-task1-credit-early-warning.md), scoring math:
[05-scoring-formulas-explained.md](../docs/05-scoring-formulas-explained.md). The matching fraud plan is
[fraud-model-plan.md](../solution_task_2/fraud-model-plan.md).

**Status: implemented.** The commented notebook, the tested pipeline and the prediction script are in this folder
([README.md](README.md)); the numbers it measured are summarised in Section 8 below. Where Section 8 differs from a
"(sim)" number in this plan, trust Section 9 (it comes from the finished pipeline and three validation folds).

Same two layers as the fraud plan:

- **Rehearse now** on the simulation (`simulation/gulfbank_ds_kit`).
- **Build on the day** on the real data, using the same phases.

> **Every number marked "(sim)" below was measured on our practice data, which we generated.** Its default process
> is simpler than a real bank's. Use the numbers to learn what *kind* of thing matters, never as targets for Saturday.
> Everything marked "(untested)" is an idea I have not run.

---

## 1. Facts that shape every decision

| # | Fact | What it means for us |
|---|---|---|
| 1 | Score = `skill × (1 − 0.3 × loss_error)`, and `loss_error` is capped at 1. | **Ranking skill is most of the score.** Perfect calibration keeps ~100% of it; terrible calibration costs at most 30%. Spend the time on ranking first. |
| 2 | **Loss error has a noise floor.** (sim) A *perfectly calibrated* model scored loss_error 0.21 on 2,463 accounts and 0.46 on 553 accounts, just from random outcomes. The floor shrinks roughly with the square root of the number of defaults, so on the real 23,079 accounts I would *expect* ~0.07 (the notebook later measured ~0.06 by simulation, see Section 8). | Do not chase small loss-error differences: they are mostly luck. Tuning calibration to a validation score of 0.18 vs 0.21 is fitting noise. |
| 3 | Defaults are spread out. (sim) 45% of all defaults came from accounts that were **current** at the snapshot; 55% from accounts already late (default rate 31% at 1–29 DPD, 53% at 30–59, 76% at 60–89, 4.5% if current). | Late accounts are easy; the *current* accounts hold nearly half the defaults and are where customer cash-flow signals (salary, cash withdrawals) can add value. |
| 4 | A "dpd now" ranking alone is strong. (sim) Ranking by current DPD gave skill 0.365 vs 0.377 for the full model. | Your model must beat this floor clearly, or it is not adding anything. Always report it. |
| 5 | **Time leakage inflates scores badly.** (sim) Random 70/30 split over rows: score 0.433. Honest time split: ~0.35. 87% of validation accounts also appear in training (same account, different snapshot). | Never split by random rows. Split by **snapshot date** (Phase 2). |
| 6 | The score on the board uses 30% of the test; the real final uses the other 70%. Validation noise is large. (sim) A bootstrap of 2,579 validation accounts gave score ±0.033. | Differences under ~0.02 between two ideas are **not real**. Decide by consistent wins across several validation snapshots. |
| 7 | **Skill transfers to a new portfolio; loss error is the fragile part.** (sim) On the new portfolio skill stayed ~0.39 but loss error rose to 0.45 (floor for 553 accounts: 0.46). Rescaling to the true default rate did not help, and dropping absolute-KWD features made it worse. | Robustness (4 points) is mostly about not breaking: run the unchanged code, don't over-react to a noisy loss-error number. Sample size of the real new portfolio is unknown. |
| 8 | Some accounts are new. (sim) ~11% of accounts at a snapshot had under 6 months of history, and 1,101 of 2,463 test accounts first appear in `account_months` after Jan 2024. `spend` is blank for loans (58% of rows). | Features must handle short history and missing values (boosted trees handle NaN natively). |
| 9 | Credit has **no future-leak rule like fraud's**, but the snapshot rule is the same idea: features use only `month_end <= snapshot`. | We prove it with an automated test (Phase 2), not by eye. |

## 2. Guardrails (never break these)

- No `account_id` / `customer_id` value as a feature (IDs are only for joining and grouping).
- No outside data. No hand-labelling.
- Features at snapshot `s` use rows with `month_end <= s` only. Training snapshots must be at least 6 months before any
  validation snapshot you test on (Phase 2).
- Output a probability from 0 to 1 for every account in `credit_test_accounts.csv`, exactly once.
- One code path for both portfolios; models are loaded, never trained, in `predict.py`.

---

## Phase 0 — Setup and a safe first upload (about 15 min)

- [ ] 1. `python tools/check_setup.py`; note whether LightGBM is installed.
- [ ] 2. Run the baseline, upload the constant file once (proves the upload path).
- [ ] 3. Create the working notebook in `gulfbank_ds_kit/` (not `baseline/`). Start the experiment log (Section 5).

## Phase 1 — Understand the real data (about 40 min)

- [ ] 4. **Data-quality check**: duplicate `(account_id, month_end)` rows, negative balances or dues, missing values,
      accounts whose months have gaps, `dpd` values that do not follow the "+~30 per month" pattern from the manual
      (23, 53, 83, 113...), customers with no rows in `customer_months`.
- [ ] 5. **The default process.** Real base rate per snapshot (is it stable month to month?), default rate by DPD band
      at the snapshot, by product (card vs loans), by segment. (sim) base rate was a steady 8.5–10%.
- [ ] 6. **Where the defaults come from**: share of defaults from current vs already-late accounts. This tells us how
      much a cash-flow model can add beyond lateness.
- [ ] 7. **Cure behaviour**: of accounts that were late at a snapshot, how many returned to 0 DPD, and how fast?
- [ ] 8. **New and short-history accounts**: how many test accounts have under 6 months of history, and do they
      default differently?
- [ ] 9. **Customer cash-flow signals**: do salary drops or cash-withdrawal jumps precede default? Look at the six
      months before default for defaulters vs matched non-defaulters.
- [ ] 10. **Test vs train populations** (analysis only): compare the 31 May 2026 accounts with a past snapshot on
      product mix, balance, DPD mix, segment mix. Anything very different is a robustness risk.

## Phase 2 — Labels, validation design and leakage tests, before features (about 30 min)

- [ ] 11. **Understand the labels by re-deriving them.** Rebuild one snapshot's `default_6m` with your own plain code
      and confirm it matches `kit.credit_labels` exactly. (sim) it did: 2,474 accounts, 223 defaults. The last usable
      snapshot is **2025-11-30** (it needs six month-ends after it).
- [ ] 12. **Use every month-end as a snapshot.** (sim) more snapshots helped consistently: mean validation score 0.315
      with 1 snapshot, 0.330 with 3, 0.353 with all allowed monthly snapshots. Rows from one account across months are
      correlated, so they are not independent examples, but they still help.
- [ ] 13. **The honest validation rule.** A training snapshot `s` is allowed for validation snapshot `v` only if its
      six-month label window ends on or before `v`, i.e. `s <= v − 6 months`. Use several validation snapshots, for
      example the last three that leave enough training history (sim: May, Aug and Nov 2025). The kit's suggested
      check (train ≤ 2025-05-31, validate 2025-11-30) is one of these.
- [ ] 14. **Metric.** Use `tools/ds_scoring.credit_score(y, p, exposure)`. Report **skill, loss error and score**
      separately for every experiment, plus mean predicted `p` vs the real default rate.
- [ ] 15. **Floors to beat**: random (score ~0), `dpd_now` alone (skill 0.365 sim), and a logistic regression on the
      same features.
- [ ] 16. **Leakage test** (tested; copy as-is). Delete every row after the snapshot from the history tables and
      rebuild the features. They must not change:

```python
def credit_prefix_test(build_fn, am, cm, snap, tol=1e-9):
    """Features at `snap` must be identical when every row AFTER `snap` is deleted from the history tables.
    build_fn(am, cm, snap) must return one row per account with an `account_id` column."""
    snap = pd.Timestamp(snap)
    full = build_fn(am, cm, snap).set_index("account_id")
    cut = build_fn(am[am.month_end <= snap], cm[cm.month_end <= snap], snap).set_index("account_id")   # the world as it was at `snap`
    cols = [c for c in full.columns if c != "snapshot"]
    diff = (full.loc[cut.index, cols].fillna(-999) - cut[cols].fillna(-999)).abs().max()
    return "PASS" if (diff <= tol).all() and len(cut) == len(full) else f"FAIL: {dict(diff[diff > tol])}"
```

  Run on the simulation (the code above, extracted from this file and executed): honest features **PASS**; a
  deliberately leaky "next month's DPD" feature **FAIL** (`next_month_dpd` changed by 87).

## Phase 3 — Features (about 75 min)

All features use only `month_end <= snapshot`. Build in this order and rerun the leakage test after each group.

| Group | Features | Notes |
|---|---|---|
| **A. Lateness** *(the backbone)* | DPD now, max DPD in the last 6 months, DPD 6 months ago, number of months with DPD > 0 | (sim) removing this group cost the most (score 0.353 → 0.307) |
| **B. Payment behaviour** | `paid / due` averaged over recent months; months with `paid < due`; most recent shortfall | (sim) no extra value beyond lateness, but cheap and sensible |
| **C. Exposure** | balance, limit (`principal_or_limit`), utilisation `balance / limit`, mean card `spend` | `spend` is blank for loans: leave as missing |
| **D. Product** | card vs consumer loan vs installment loan, annual rate | (sim) card default rate 10.2% vs consumer loan 6.9% |
| **E. Customer cash-flow** | salary credit now vs 6-month mean (drop), cash withdrawn now vs mean (jump), debit-card spending and count trend | (sim) removing this group cost 0.013 in score: the main source of signal beyond lateness for *current* accounts |
| **F. Cross-account** *(untested)* | the same customer's other accounts: any late? total balance? number of products | A customer who misses payments on one account often does on others. Cheap to try via `accounts.customer_id` |
| **G. Trends** *(untested)* | DPD slope over the last 3 months, balance growth, spending acceleration on cards, cure history (was late before, then paid) | Likely valuable for the current-but-risky accounts |

Notes:
- Prefer **relative** features (ratios, changes) over absolute KWD where both exist. (sim) on the new portfolio relative
  features did *not* help, so keep both and let the folds decide.
- Account age / months of history is a legitimate feature (it is data up to the snapshot) but short-history accounts have
  noisy lateness features; check the model's skill on them separately.
- Segment: if used, use it as a numeric/categorical input knowingly. The new portfolio has a different segment mix
  (sim: Priority 10% → 17%), so check that skill does not depend on it.

## Phase 4 — Model and calibration (about 60 min)

- [ ] 17. **Start simple and shallow.** Gradient-boosted trees, depth 3–4, `min_samples_leaf` ≥ 40, l2 regularisation,
      learning rate ~0.06.
- [ ] 18. **Turn off silent early stopping, and fix the number of trees.** scikit-learn's
      `HistGradientBoostingClassifier` switches early stopping on by itself above 10,000 training rows, holding out a
      random 10% of rows. (sim) that alone moved the score between 0.317 and 0.349 across five seeds (about as large
      as the validation noise itself); with `early_stopping=False` all five seeds gave exactly 0.336. Set
      `early_stopping=False` and choose `max_iter` from the folds.
- [ ] 19. **Do not over-train.** (sim) With early stopping off: 50 trees skill 0.362 / loss error 0.161; 100 trees
      0.354 / 0.147; 150 trees 0.352 / 0.152; **300 trees 0.347 / 0.251**. More trees pushed the average predicted
      probability *below* the real rate (0.079 vs 0.085) and loss error up. Pick the iteration count by the mean of
      skill and loss error across the validation snapshots, and prefer the smaller number when close.
- [ ] 20. **Calibration: check, don't engineer.** After fitting, always compare mean `p` with the real default rate
      on the validation snapshots and look at a calibration table by decile. Tested options (sim, mean over three
      validation snapshots, score): raw model **0.353**; Platt scaling 0.351; one overall scale factor 0.349;
      **isotonic regression 0.325 (worse)**. Isotonic hurts because its step function creates ties that damage the
      ranking. Use the raw probabilities unless the decile table shows a *consistent* bias across snapshots.
- [ ] 21. **Balance weighting does not help.** (sim) weighting training rows by balance: score 0.356 vs 0.353 (noise).
      Skip.
- [ ] 22. **Benchmark with logistic regression** on the same features (sim: 0.358, a tie with boosting inside the
      noise). It is the easiest model to explain to the judges. If a fancy model barely beats it, be suspicious of
      the fancy model. Logistic regression was much worse on the new portfolio (sim: score 0.275, loss error 0.78 vs 0.340 for
      boosting), so use it as a benchmark, not as the final model. Averaging the two was better on the main test
      (0.371 vs 0.365) but worse on the new portfolio (0.288 vs 0.340): not proven. **Average probabilities, never
      ranks.**
- [ ] 23. **Accept a change only if it wins on most validation snapshots**, not just on average; remember the ±0.02
      noise level.

## Phase 5 — Robustness for the 14:00 new portfolio (about 45 min, plus after 14:00)

Before 14:00:
- [ ] 24. Make `predict.py` handle any data folder with the same files (no hard-coded dates: use the last month-end in
      `account_months`, exactly as the manual's skeleton does).
- [ ] 25. Check that predictions do not depend on the segment mix: score a validation snapshot separately for each
      segment and product and confirm skill is similar.
- [ ] 26. Make sure missing values and short-history accounts cannot crash the code or produce NaN probabilities
      (assert there are no NaNs in the output).

At about 14:00 (study, never train on it):
- [ ] 27. Run the **unchanged** `predict.py` on the new portfolio, validate with `--data`, upload both robustness
      files immediately (no upload = zero robustness points).
- [ ] 28. Compare the new portfolio with the original: product mix, DPD mix, balances, segment mix, share of short-history
      accounts, and the **distribution of your predicted probabilities** (mean `p`, share above 50%). A very different
      shape is a warning; a slightly different mean is expected.
- [ ] 29. Expect loss error to be noisy on a small portfolio (noise floor above). Do not change the model because of one
      noisy number; change it only for a visible bug (NaNs, a feature that is constant or missing on the new data).
- [ ] 30. If you change code, retrain on the **original** labelled data only, rerun on **both** portfolios and
      re-upload **all four** files.

## Phase 6 — Ship (start early; final by 15:45)

- [ ] 31. **Get `handover/predict.py` working by about 12:30**, then update it as the model improves.
- [ ] 32. Keep one feature function: paste it unchanged from the notebook into `predict.py` (if the fraud code goes
      in the same file, keep both pipelines' function names different: ours are prefixed `credit_`); confirm with
      `check_handover.py --against <last uploaded files>` that the output is identical. Reproducibility depends on
      `early_stopping=False` and a fixed `random_state` (Phase 4 step 18).
- [ ] 33. Final checks: models are loaded not trained, no ID in the features, output has exactly the test accounts and
      values in [0, 1], `NOTES.md` explains the idea in plain words (accurate, safe, explainable).
- [ ] 34. Upload cadence: a few uploads at big milestones. The board shows 30% of the test and moves by luck.

---

## 3. Time budget on the day (credit share; assumes one person per task)

| Time | Focus |
|---|---|
| 9:30–10:10 | Phase 0 and Phase 1 |
| 10:10–10:40 | Phase 2 (labels, folds, floors, leakage test) |
| 10:40–12:00 | Phase 3 features A, C, D, E first; then B, F, G |
| 12:00–12:30 | First model + **first working `predict.py`** (steps 17, 31) |
| 12:30–13:45 | Phase 4 (trees, calibration check, logistic benchmark); Phase 5 steps 24–26 |
| 14:00 | New portfolio: steps 27–28 |
| 14:15–15:15 | Fixes only for real bugs; otherwise improve on validation |
| 15:15–15:45 | Final retrain, rerun both portfolios, upload all four files, `NOTES.md`, `check_handover.py` PASS |
| 16:00 | Freeze |

**Decision gates:** (A) beats `dpd_now` alone and logistic regression on most validation snapshots before 12:30;
(B) leakage test and `check_handover.py` pass before 14:00; (C) all four uploads done, `handover/` untouched after 16:00.

## 4. How credit and fraud share the day

Credit is worth 32 of the 70 automated points (28 + 4), fraud 38 (28 + 10). Credit's data is smaller and the pipeline is
faster to iterate, so a strong credit model is realistic early; use any time saved on fraud's unseen-pattern risk. If the
team is split, share the one handover file carefully (one `predict.py` runs both tasks).

## 5. Experiment log (copy into the notebook or a CSV)

| # | Change | Skill (mean of folds) | Loss error | Score | Mean p vs real rate | Leakage test | Keep? |
|---|---|---|---|---|---|---|---|
| 0 | `dpd_now` alone (floor) | | n/a | n/a | n/a | n/a | |
| 1 | logistic regression, features A–E | | | | | | |
| 2 | boosting, 100 trees, features A–E | | | | | | |

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Random-row split inflates the score | Time split by snapshot; honest rule `s <= v − 6 months` (Phase 2) |
| A feature peeks past the snapshot | `credit_prefix_test` after every feature group |
| Over-reading noisy validation numbers | Several validation snapshots; ignore differences under ~0.02; report the noise floor |
| Silent early stopping changes results between runs | `early_stopping=False`, fixed `random_state` and iteration count |
| Too many trees drift calibration | Choose iterations by skill and loss error together; compare mean `p` with the real rate |
| Over-engineering calibration | Raw probabilities by default; never isotonic; one scale factor only for a consistent bias |
| New portfolio looks different | Unchanged code, no NaNs, compare distributions, do not tune to a noisy loss error |
| Short-history or new accounts break features | NaN-tolerant model, assert no NaN output, check skill on short-history accounts |
| `predict.py` slow or brittle | Vectorise features, time it early, no hard-coded dates |
| A feature column is empty in the training rows (sklearn 1.9 boosting crashes) | Check `df[col].notna().any()` before fitting; see Section 8 |

## 7. Rehearse now on the simulation (what to do before Saturday)

Everything below is done in [credit_early_warning_solution.ipynb](credit_early_warning_solution.ipynb); re-run it, then repeat the steps on the real data.

1. Rebuild the labels yourself for one snapshot and match `kit.credit_labels` (step 11).
2. Build features A, C, D, E with the snapshot rule; pass `credit_prefix_test`.
3. Reproduce the honest-vs-leaky comparison and the snapshot-count comparison on the simulation.
4. Fit boosting (100 trees, early stopping off) and logistic regression on the same folds; compare to the `dpd_now` floor.
5. Build `handover/predict.py`, pass `check_handover.py`, then run the 14:00 drill on the practice portal.
6. Time every step.

## 8. What the implementation measured (practice data, three validation folds: Nov, Aug and May 2025)

All from [credit_early_warning_solution.ipynb](credit_early_warning_solution.ipynb), which reproduces them on Run All.

| Finding | Number |
|---|---|
| Floors | constant 0.000, random 0.002, lateness-band probabilities 0.302, rank by `dpd_now` (skill only) skill 0.332 |
| Boosting, all 31 features, 100 trees, depth 3, early stopping off | score **0.371** (skill 0.388, loss error 0.144), folds 0.363 / 0.363 / 0.387 |
| Lateness feature group only | 0.350: the other groups add about +0.02, about the size of the noise (the full model wins all three folds) |
| Dropping one feature group at a time | every change is inside the noise band (cash flow costs most: -0.012) |
| Bootstrap noise | +/- 0.036 for one fold, about +/- 0.021 for the mean of three |
| Early stopping ON vs OFF (same model, 5 seeds) | 0.354 to 0.374 vs exactly 0.363 every time |
| Trees 25 / 50 / 100 / 150 / 200 / 300 | scores 0.361 / 0.374 / 0.371 / 0.357 / 0.351 / 0.349; skill falls steadily, loss error jumps after 100 |
| Training snapshots: 1 / 3 / all allowed / random row split | 0.321 / 0.335 / 0.371 / **0.413 (cheating)** |
| Calibration: raw / one scale / Platt / isotonic | 0.361 / 0.359 / 0.365 / **0.323** |
| Logistic regression / average of the two / balance-weighted | 0.365 / 0.370 / 0.362: a tie with boosting inside the noise |
| What the model leans on | `dpd_now` far above everything else (permutation importance) |
| Loss error of a perfect model, by portfolio size | 0.61 (250), 0.44 (500), 0.30 (1,000), 0.19 (2,500), 0.13 (5,000), 0.09 (10,000), **0.06 (23,079)** |
| Practice portal | board 0.359 (skill 0.392); new portfolio (553 accounts) 0.335 |

**Two traps found while building it** (both worth knowing on Saturday):

1. **scikit-learn 1.9's `HistGradientBoostingClassifier` crashes (`window shape cannot be larger than input array
   shape`) if any feature column is entirely missing in the training rows.** This happens when you train on only the
   first months (nobody has "lateness 6 months ago" yet). The notebook drops empty columns for such experiments and
   asserts there are none for the final model.
2. **A one-file `predict.py` that contains both pipelines needs distinct function names** (`load_tables`,
   `make_model` and `make_submission` exist in both). Tested: the fraud and credit pipelines pasted into one file
   pass `tools/check_handover.py` (runs, reacts to input changes, no use of later transactions).

## 9. Open questions to settle early (ask the assistant or an organizer)

- Is a helper module inside `handover/` accepted, or must everything be in one file?
- Is LightGBM installed in the workspace?
- Do accounts that disappear from `account_months` before November (paid-off loans, closed cards) count as non-default
  in the hidden answers? (`kit.credit_labels` treats them as non-default; check how many such accounts exist.)
