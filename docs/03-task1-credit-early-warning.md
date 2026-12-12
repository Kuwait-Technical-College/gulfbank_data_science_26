# 3. Task 1 — Credit Early Warning (28 points, + 4 robustness points)

## The business question

It's 31 May 2026. The bank holds ~23,000 loans and credit cards that are **not yet** 90+ days past due.
For each one: **what's the chance it reaches 90+ DPD at any month-end from June to November 2026?**

This is a classic "early warning" system — banks want to call the customer, offer a payment plan, or
lower a credit limit *before* the loss happens, not after. See `slide_04.png` in `challenge_data/slides/` for the
business framing: by the time an account hits month 8 / 90+ days late, it's "in default" and that's the
event we're predicting 6 months ahead of time.

## What we're given

29 months of history (Jan 2024 – May 2026) per account and per customer:
`account_months.csv` (balance, due, paid, spend, dpd) and `customer_months.csv` (salary, spending, cash
withdrawals). See [02-data-dictionary.md](02-data-dictionary.md) for full column details.

## The trap: there is no label file — we must build labels ourselves

Unlike a typical Kaggle-style competition, there's no `credit_train_labels.csv`. We build training
examples using a technique called **snapshotting**:

1. Pick a past month-end, e.g. **2025-11-30**, and pretend it's "today."
2. Look at every account that existed and was **not yet 90+ DPD** at that date.
3. Look **forward six month-ends** (Dec 2025 → May 2026) — did the account hit 90+ DPD at any of them?
   If yes, label = **1**; if no, label = **0**.
4. Build that account's *features* using **only data up to 2025-11-30** — nothing from Dec 2025 onward
   (that would be leakage — see [06-rules-and-pitfalls.md](06-rules-and-pitfalls.md)).

The real test works identically, just starting from **31 May 2026** and looking ahead to Nov 2026 (which
we can't see — that's what we're predicting).

**Why multiple snapshots help:** each month-end we pick gives one row per eligible account. Picking
several snapshots (e.g. 2025-03-31, 2025-04-30, 2025-05-31) gives the model more training rows — the
*same* account can appear multiple times (once per snapshot), each time as an independent example ("this
account, at this date, here's what happened next"). This is a free, large increase in training data with
no extra real-world data needed.

**The one hard constraint:** a snapshot needs six month-ends of "future" after it to know the true label.
Since the data ends 31 May 2026, the **last usable snapshot for labels is 2025-11-30**. Anything later
gives an error — there isn't enough future data to know the answer yet.

## The kit does the label-building for you

```python
import sys
sys.path.insert(0, "tools")      # run from ~/gulfbank_ds_kit
import kit

DATA = kit.data_dir()
labels = kit.credit_labels(DATA, ["2025-03-31", "2025-04-30", "2025-05-31"])
```

Returns one row per (snapshot, account):

| Column | Meaning |
|---|---|
| `snapshot` | The month-end asked for |
| `account_id` | The account |
| `default_6m` | **1 if it hit 90+ DPD in the next 6 month-ends, else 0 — this is the training label** |
| `exposure_kwd` | The balance at the snapshot (used later for loss scoring) |

**Suggested honest train/validation split** (used by the starter notebook): train on snapshots up to
**2025-05-31** (`kit.CREDIT_VALIDATION_TRAIN_LAST`), validate on **2025-11-30**
(`kit.CREDIT_VALIDATION_SNAPSHOT`, a month-end the model has never trained on; `kit.credit_validation(DATA)`
returns exactly those accounts and what they did next). This mimics the real test (a never-seen future period)
so your local score is trustworthy.

## Step-by-step build (mirrors the manual's C1–C8)

1. **Load data.** `account_months`, `accounts` (indexed by `account_id`), and the sorted list of all
   month-ends.
2. **Write a feature function `features(snap)`** that only looks at `month_end <= snap`. The starter has no
   features and no model yet (its `credit_scores` function gives every account the same number, and is the place to
   put ours) — building good features is the main lever we control. Ideas from the manual and slides:
   - **Lateness level & trend**: current `dpd`, max `dpd` in last 3/6 months, is it rising month over
     month?
   - **Payment behavior**: `paid / due` ratio, how many recent months had `paid < due`.
   - **Utilization**: `balance / principal_or_limit` (how much of the limit is used — cards especially).
   - **Product type**: `credit_card` vs `consumer_loan` vs `installment_loan` (different risk profiles).
   - **Customer-level stress signals** from `customer_months.csv`: a drop in `salary_credit`, rising
     `cash_withdrawn` (often a sign of cash-flow trouble), falling `debit_count`/`debit_spend`.
   - **Tenure / age / segment** from `customers.csv` (longer-tenured, higher-segment customers often
     behave differently).
3. **Build the training table**: stack `features(s)` for every chosen snapshot, merge with
   `kit.credit_labels(...)` on `["snapshot", "account_id"]`. Split into `train` (snapshots ≤ 2025-05-31)
   and `check` (the 2025-11-30 holdout).
4. **Train a model** (any library — LightGBM is what the handover skeleton assumes, but anything with
   `predict_proba` works) on `train[cols] -> train.default_6m`.
5. **Check the ranking locally**:
   ```python
   from sklearn.metrics import average_precision_score
   rate = check.default_6m.mean()
   skill = (average_precision_score(check.default_6m, p) - rate) / (1 - rate)
   ```
   0 = random, 1 = perfect. Also check `p.mean()` is close to `rate` — a sanity check that the model isn't
   wildly over- or under-confident (a first look at calibration).
6. **Run the official local scorer** (does the exact same math the portal uses, with calibration and loss
   error included, **without using an upload**):
   ```bash
   python tools/local_score.py ids credit                  # writes work/validation_credit_ids.csv (the accounts to score)
   # predict p_default for exactly those accounts and save account_id,p_default as work/val_credit.csv
   python tools/local_score.py credit work/val_credit.csv
   ```
   It prints the score, the ranking skill, the loss error, and the expected versus the real loss in KWD.
   (`python tools/validate_submission.py work/val_credit.csv --validation` checks the format of such a file.)
7. **Retrain on *all* snapshots** (not just the ones before the holdout — now that we've validated the
   approach, use every row we have) and predict on the real test set at **31 May 2026** for the accounts
   in `credit_test_accounts.csv`.
8. **Validate the file format**: `python tools/validate_submission.py work/credit_submission.csv` — must
   say `OK. 23,079 rows for credit; every ID is there exactly once ...`.
9. **Upload** `account_id,p_default` in the credit slot on the team page.

## What we submit

`credit_submission.csv` with columns `account_id,p_default` — one row per account in
`data/credit_test_accounts.csv`. Each `p_default` is a **real probability** from 0 to 1 (e.g. `0.03`
should really mean "about 3 in 100"), not just a relative risk score.

## How it's judged (see [05-scoring-formulas-explained.md](05-scoring-formulas-explained.md) for the math)

Two things, combined:
1. **Ranking skill** — did the accounts that really default end up near the top of the sorted list?
2. **Calibration (loss error)** — is `expected loss = p_default × balance` close to the *real* loss, when
   accounts are grouped into 10 risk buckets? Being well-ranked but dishonestly scaled still costs up to
   30% of the score.

## Improvement ideas, roughly in order of expected impact

1. Use **more snapshots** for training (more rows, more robust patterns).
2. Add **customer-level behavioral features** (salary drops, cash withdrawals) — these often catch
   trouble *before* it shows up in `dpd`.
3. Add **trend features** (is lateness/utilization getting worse over the last few months, not just its
   current value?).
4. Split behavior by **product type** (cards vs. loans may need different signals).
5. **Calibrate your probabilities** explicitly if your raw model scores look over/under-confident (e.g.
   via `sklearn.calibration.CalibratedClassifierCV`, or simply checking `p.mean()` vs. the real rate and
   adjusting).
