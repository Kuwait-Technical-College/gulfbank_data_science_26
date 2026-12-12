# 4. Task 2 — Fraud Triage (28 points, + 10 robustness points)

## The business question

The fraud team can only review **0.5% of card transactions** from June–November 2026 — about **2,700
transactions** out of 547,396. Each review costs **2 KWD** (staff time). Catching a fraud saves the
**full transaction amount**. **Which transactions should make that top 0.5%, to save the most money?**

See `slide_05.png` in `challenge_data/slides/`: a 2,000 KWD fraud matters far more than a 5 KWD one — this task
rewards thinking in **money**, not just in "is this fraud, yes/no."

## What we're given

Every card transaction from **September 2025 onward** (`transactions.csv`), with merchants, channels,
countries, and devices, and a label file (`fraud_train_labels.csv`) covering transactions **up to 31 May
2026** (2,716 of them are fraud — a very rare event, out of ~780k labelled rows).

## The hard rule: only the past, never the future

> When a payment arrives, the bank must decide **on the spot**. It knows that payment and everything
> before it. It does not know the future.

The test file holds June–November 2026 **all at once**, so technically the future of every test
transaction sits right there in the file — but using it would be unrealistic (impossible in production)
and is explicitly disallowed. "Later" means **any transaction with a later timestamp than the one being
scored, on any card** — not just that specific card.

| Allowed (looks back) | Not allowed (looks forward) |
|---|---|
| Payments on this card in the last hour | Payments on this card in the next hour |
| This card's average amount *before* this payment | The average over the whole file |
| A shop/device/country this card has never used before (checking history) | A shop/device that appears many times *later* |
| Ranking within what's known at that moment | **Ranking or rescaling your final scores across the whole file** (this still uses future info — see [06-rules-and-pitfalls.md](06-rules-and-pitfalls.md)) |

Credit (Task 1) doesn't have this issue — it's fixed at a single date (31 May), so everything is already
past. This "only the past" rule is specific to fraud, and it also applies on the new portfolio released at
14:00.

## Step-by-step build (mirrors the manual's F1–F6)

1. **Load and sort by time.**
   ```python
   tx = kit.read(DATA, "transactions")
   mer = kit.read(DATA, "merchants")[["merchant_id", "category"]]
   tx["ts"] = pd.to_datetime(tx.ts)
   tx = tx.merge(mer, on="merchant_id", how="left").sort_values("ts").reset_index(drop=True)
   ```
   This is non-negotiable — `transactions.csv` is **not** in time order, and every subsequent feature
   depends on correct ordering.

2. **Build time-safe features from each card's own past**, using only `cumcount`, `cumsum`, `diff`,
   `shift`, or rolling windows computed on the **sorted** data, grouped by `account_id` (and optionally by
   `device_id`/`merchant_id` for cross-card history). The starter has no features and no model yet (its
   `fraud_scores` function gives every transaction the same number, and is the place to put ours). Good ideas
   from the manual and slides:
   - **Amount vs. the card's own history**: how does this amount compare to this card's recent average /
     max (z-score style, computed only from earlier rows)?
   - **Velocity**: number of payments on this card in the last hour / day (a burst of taps is suspicious —
     see `slide_05.png`'s "6 payments in 10 minutes" example).
   - **Novelty**: first time this card has used this merchant / country / device (checking only earlier
     history for that card).
   - **Time since last payment** on this card (`diff` on `ts` within the group).
   - **Cross-card device reuse**: has this `device_id` been used by *other* cards before now (a classic
     fraud ring signal) — again, only counting earlier timestamps.
   - **Risky categories/channels**: certain merchant categories or channels (e.g. `online`, `atm`) may
     have higher base fraud rates — safe to use since it's static merchant info, not future transaction
     data.

3. **Train on older months, check on the last 3 labelled months**:
   ```python
   d = tx.merge(kit.read(DATA, "fraud_train_labels"), on="txn_id")
   ftrain, fcheck = d[d.ts < "2026-03-01"], d[d.ts >= "2026-03-01"]
   ```
   This mirrors Task 1's holdout idea — validate on data the model has never trained on.

4. **Turn fraud probability into KWD value**, cut to the top 0.5%, and compute net savings:
   ```python
   fcheck = fcheck.assign(value=pf * fcheck.amount_kwd)   # expected KWD saved by reviewing it
   K = int(0.005 * len(fcheck))
   top = fcheck.nlargest(K, "value")
   net = top.amount_kwd[top.is_fraud == 1].sum() - 2 * K
   best = fcheck.amount_kwd[fcheck.is_fraud == 1].nlargest(K).sum() - 2 * K
   print("local fraud score:", round(net / best, 3))    # 0 = nothing saved, 1 = perfect
   ```
   **This is the key design idea of Task 2**: don't rank by "chance of fraud" alone — rank by
   **expected money saved (`p_fraud × amount_kwd`)**. A very likely but tiny fraud may rank below a less
   certain but huge one, and that's correct behavior given the scoring rule.

5. **Check your score locally** (no upload used). `python tools/local_score.py ids fraud` writes
   `work/validation_fraud_ids.csv`: the labelled transactions from `kit.FRAUD_VALIDATION_START` (1 March 2026),
   the same rows as `fcheck` above. Train only on transactions before that date, then:
   ```python
   v = pf * fcheck.amount_kwd
   pd.DataFrame({"txn_id": fcheck.txn_id, "p_fraud": v / (v + 1)}).to_csv("work/val_fraud.csv", index=False)
   !python tools/local_score.py fraud work/val_fraud.csv
   ```
   It prints the score, how many frauds the top K caught, and the KWD saved, the review cost and the net, next to
   what a perfect list would net.
   Note the `v / (v + 1)` trick: it squashes an unbounded KWD "value" into a 0–1-ish score **using only
   that one row's own value** — never the whole column's max/min, which would leak future information
   (see the caution below).

6. **Retrain on all labelled data**, score the real test transactions (June 2026 on,
   `fraud_test_ids.csv`), and write `fraud_submission.csv`.

7. **Validate the file**: `python tools/validate_submission.py work/fraud_submission.csv`, then upload
   `txn_id,p_fraud` in the fraud slot.

> **Caution (straight from the manual):** do not rank or rescale your scores across the whole file (e.g.
> dividing everything by the column's maximum). That uses later transactions and breaks the "only the
> past" rule. `value / (value + 1)` is fine — it only ever looks at one row's own value.

## What we submit

`fraud_submission.csv` with columns `txn_id,p_fraud` — one row per transaction in `fraud_test_ids.csv`.
Higher = review first. The value doesn't need to be a true probability the way Task 1's does (only the
*order* matters for scoring — see below) — but it must be computed one-row-at-a-time, respecting the
time rule.

## How it's judged (see [05-scoring-formulas-explained.md](05-scoring-formulas-explained.md) for the math)

- Take **K = 0.5% of the scored transactions**, rounded down (~2,700 on the full test set).
- Sort by our `p_fraud`, take the top K.
- **Net saved = sum of amounts of the real frauds in our top K − 2 KWD × K.**
- **Perfect list** = the K actually-largest frauds, scored the same way.
- **Score = net saved ÷ perfect's net saved**, clipped to 0–1.
- Only the **top 0.5%** counts — everything below that cutoff contributes nothing, good or bad. And only
  the **order** matters within scoring — `0.9` and `0.99` score identically if the ranking is the same.

## Improvement ideas, roughly in order of expected impact

1. **Velocity features** — how many payments this card made in the last hour/day; streaks of brand-new
   shops in a short window (a classic card-testing / takeover pattern).
2. **Risky categories** — some merchant categories are intrinsically riskier.
3. **Device reuse across cards** — a device already seen on *other* cards before now is a strong fraud-ring
   signal.
4. **Amount anomalies** — deviation from this specific card's own typical amount, not the whole
   population's.
5. Remember the task rewards **catching large-value fraud**, not just any fraud — don't over-optimize for
   raw classification accuracy if it comes at the cost of missing a few huge frauds.

## Self-check for the "only the past" rule

Straight from the manual's Appendix B — do this before every upload:

> Delete every transaction after some date (e.g. 15 September) and run your code again. The scores of the
> earlier transactions must **not change**. If any of them changes, your code is using the future.
