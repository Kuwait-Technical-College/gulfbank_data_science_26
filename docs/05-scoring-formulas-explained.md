# 5. Scoring Formulas, Explained and Worked by Hand

Both tasks' scores run from **0 to 1**, and points = `28 × score` for each task. The portal and
`tools/local_score.py` use the **exact same code** (`tools/ds_scoring.py`), so there is no mystery here —
run the local tool before every upload and trust the number it gives you.

## Task 1: Credit score

```
score = skill × (1 − 0.3 × loss_error)
```

It answers two separate questions and multiplies their effects together:
1. **Skill** — did we rank the real defaulters near the top of the list?
2. **Loss error** — are our stated probabilities honest enough that `expected loss = p_default × balance`
   is close to the real loss?

### Step 1 — Skill (ranking), worked example

Sort accounts from highest to lowest predicted risk. At each account that **really defaults**, record what
fraction of the list-so-far (down to this position) is made of real defaulters. Average those fractions —
this is **Average Precision (AP)**, exactly `sklearn.metrics.average_precision_score`.

Example: 10 accounts, 2 of which really default.

| Where the 2 defaulters land | The two "fraction so far" checks | Average (AP) |
|---|---|---|
| Positions 1 and 2 (both at the very top) | 1 of 1 = 1.00, 2 of 2 = 1.00 | **1.00 (perfect)** |
| Positions 1 and 4 | 1 of 1 = 1.00, 2 of 4 = 0.50 | **0.75** |
| Positions 5 and 10 (scattered) | 1 of 5 = 0.20, 2 of 10 = 0.20 | **0.20 (same as random)** |

Since random guessing already scores AP ≈ the default rate (here 2/10 = 0.2), we rescale so 0 = random
and 1 = perfect:

```
skill = (AP − default_rate) / (1 − default_rate)
```

For the middle row above: `skill = (0.75 − 0.2) / (1 − 0.2) = 0.55 / 0.8 = 0.6875 ≈ 0.69`.

### Step 2 — Loss error (are the numbers honest?), worked example

Sort all accounts by predicted `p_default`, split into **10 equal-sized groups**. In each group, compare:

```
your group's expected loss = sum(p_default × balance)   vs.   that group's real loss (sum of balances of accounts that actually defaulted)
```

Example (one group only, to show the idea): you expect **22,000 KWD** of loss in this group, the real
loss turns out to be **20,000 KWD** → the gap is **2,000 KWD**. Repeat for all 10 groups and **add up all
10 gaps**, then divide by the **real loss of the whole portfolio**:

```
loss_error = (sum of all 10 groups' |gap|) / (real total loss)      -- capped at 1
```

If the 10 gaps sum to 6,000 KWD and the whole portfolio's real loss is 100,000 KWD:
`loss_error = 6,000 / 100,000 = 0.06 (6%)`.

### Step 3 — Combine

```
score = skill × (1 − 0.3 × loss_error)
```

Continuing the example: `skill = 0.69`, `loss_error = 0.06` →
`score = 0.69 × (1 − 0.3 × 0.06) = 0.69 × 0.982 ≈ 0.68`.

**What this means practically:**
- A perfectly-ranked model with wildly wrong probabilities can still lose up to **30%** of its score
  (`loss_error` capped at 1, times the 0.3 weight).
- **Giving every account the same number scores ≈ 0** (no ranking signal at all).
- **Negative skill counts as 0** — you can't score below zero by being "worse than random" in a way that
  helps you.
- Ties are broken fairly, so **row order in your submission never matters**.

## Task 2: Fraud score

```
score = net_saved(your top K) / net_saved(perfect top K)
```

Where **K = 0.5% of the scored transactions, rounded down** (~2,700 on the full test set). A "review"
always costs **2 KWD**; catching a fraud **saves its full amount**.

```
net_saved(a list) = (sum of amounts of real frauds in that list) − 2 KWD × (size of the list)
```

### Worked example (from the manual)

1,000 transactions → review budget K = 5 (cost = 10 KWD). There are 4 real frauds in the whole set, worth
300, 120, 40, and 15 KWD.

| List | Frauds caught | Net saved | Score |
|---|---|---|---|
| **Perfect** (the actual largest frauds, however many fit in K) | all 4 | `300+120+40+15 − 10 = 465` | **1.00** |
| **Team A** | the 300 and the 120 | `300+120 − 10 = 410` | `410/465 ≈ 0.88` |
| **Team B** | the 40 and the 15 | `40+15 − 10 = 45` | `45/465 ≈ 0.10` |

Both teams caught exactly 2 of the 4 frauds — but Team A caught the *big* ones and scores almost **9×
higher**. This is the whole design intent of the task: **rank by expected KWD value
(`p_fraud × amount_kwd`), not by raw fraud probability.**

**What this means practically:**
- Only the **top 0.5%** of your list is ever reviewed — anything below that cutoff is scored as if it
  doesn't exist, good or bad.
- Only the **order** matters, not the absolute numbers — scores of `0.9` and `0.99` are indistinguishable
  if the resulting ranking (and thus the top-K set) is identical.
- Ties are broken fairly, so row order never matters here either.

## Robustness (14 points total: 4 credit + 10 fraud)

```
robustness_points = 4 × min(credit_score_original, credit_score_new_portfolio)
                   + 10 × min(fraud_score_original, fraud_score_new_portfolio)
```

Each task is scored **twice** — once on the original test data, once on the second ("new") portfolio
released around 14:00 — and only the **lower** of the two scores counts for these 14 points. **Fraud is
weighted more heavily here (10 vs. 4)** because the manual notes the new portfolio contains "a kind of
fraud your training data never showed" — i.e. the fraud model is specifically stress-tested for
generalization. **No upload for the new portfolio = a new score of 0 = 0 robustness points for that task**,
so uploading both robustness files is not optional if we want these points.

### Worked example from the manual

| Task | Original score | New portfolio score | Lower (counts) | Robustness points |
|---|---|---|---|---|
| Credit | 0.60 | 0.55 | 0.55 | `4 × 0.55 = 2.20` |
| Fraud | 0.90 | 0.70 | 0.70 | `10 × 0.70 = 7.00` |
| **Total** | | | | **9.20 of 14** |

(For reference, the *main* points in this same example would be `28 × 0.60 = 16.8` credit +
`28 × 0.90 = 25.2` fraud — robustness is a separate, additional pot of points, not a replacement.)

## The automated total: 70 points

| Part | Points |
|---|---|
| Task 1 (Credit) | `28 × credit_score` |
| Task 2 (Fraud) | `28 × fraud_score` |
| Robustness | `4 × min(credit scores) + 10 × min(fraud scores)` |
| **Automated total** | **70** |

The remaining **30 points** are judge-scored and only apply to the **top 4 teams** (business value &
insight 12, design & robustness 9, pitch & Q&A 9) — see
[07-day-of-playbook.md](07-day-of-playbook.md) for what happens if we make the top 4.

## The board vs. the final score — don't get fooled

- The live leaderboard ("the board") only reflects **30% of the test set**.
- The **final, official score uses the other 70%**, which no team sees during the day.
- Because of random luck in which 30% of accounts/transactions you happen to do well or badly on, the
  board can move **±0.04 (credit)** or **±0.02 (fraud)** just by chance, even with an unchanged model.
- **Use the board to confirm big changes work and your file is valid — use `tools/local_score.py` (our
  own held-out validation) to actually decide between model variants.** The manual's own example: a team
  that chased the board with 30 small tweaks scored worse in the final (0.62) than a team that trusted its
  local validation and uploaded only a few times (0.66 both on the board and in the final).
