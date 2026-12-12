# 6. Rules and Pitfalls

The official rules are short, but breaking them **can lead to disqualification** — not just a lower
score. Read this section as a team before writing any feature code.

## The disqualifying rules (Appendix B of the manual, plus the orientation slides)

Appendix B lists the first three. The orientation deck (`challenge_data/slides/slide_18.png`) adds the
last two, so treat all five as hard rules for the Data Science track.

1. **Outside data.** Use only the files provided. No external data sources. No manually labeling test
   rows by hand (even if you think you can infer the truth — don't).
2. **IDs and row order.** All IDs (`customer_id`, `account_id`, `txn_id`, `merchant_id`, `device_id`) are
   **random** — they carry no real signal. A model that uses an ID value itself (e.g. hashing it, parsing
   it, using it as a categorical feature) or that relies on the order rows appear in a file is
   **disqualified**. (Grouping *by* an ID to compute a history, e.g. `groupby("account_id")`, is fine and
   expected — the rule is about using the ID's *value* as a predictive input, not about using it to join
   /aggregate data.)
3. **Later transactions (fraud only).** Score each transaction using only that transaction and earlier
   ones. This includes the *final* step of producing your submission — no ranking or rescaling of scores
   across the whole file, because that implicitly uses every other transaction's (including future ones')
   values.
4. **Sharing code or keys between teams.** Listed under "Not allowed" on the orientation slide. Keep our
   notebooks, models and `predict.py` inside our team — and don't borrow another team's.
5. **Changing anything after the freeze.** `handover/` is frozen at 16:00 (see the submission mechanics
   below).

> If a rule is ever unclear, **ask an organizer before building on it** — don't guess and risk the whole
> team's submission. Per the orientation deck, **a jury committee decides any dispute**, so ask *before*
> building, not after.

## The two built-in "traps" (see `challenge_data/slides/slide_09.png`)

The manual is explicit that the data is designed with two traps in mind — anticipate them rather than
discovering them the hard way:

### Trap 1 — Credit has no label file
There's no ready-made `credit_train_labels.csv`. You must construct labels yourself using the
**snapshot** technique (pick a past month-end, look 6 months forward, label 1/0). Full details in
[03-task1-credit-early-warning.md](03-task1-credit-early-warning.md). The sub-trap within this: it's easy
to accidentally build a feature using data *after* the snapshot date (e.g. `dpd` from next month) — always
filter `month_end <= snap` before computing anything.

### Trap 2 — Fraud: only the past
The transaction file contains the whole test period (June–Nov 2026) at once, so the temptation is to use
file-wide statistics. But production fraud detection happens **in real time, one transaction at a time**,
with zero visibility into the future. Any feature or post-processing step that peeks forward will look
great in testing (because the future literally tells you the answer) and then either fail the manual's
built-in leakage check, or — worse — get flagged in the automated code check after 16:00. Full detail and
the self-check procedure in [04-task2-fraud-triage.md](04-task2-fraud-triage.md).

## Concrete do's and don'ts (straight from the manual's tables)

### Credit — time cutoff
| Allowed | Not allowed |
|---|---|
| Features built from `month_end <= snapshot` | Any `account_months`/`customer_months` row with `month_end > snapshot` |
| Multiple snapshots on/before 2025-05-31 for training | A snapshot after 2025-11-30 (not enough future data exists to know the true label) |

### Fraud — time cutoff
| Allowed (uses the past) | Not allowed (uses the future) |
|---|---|
| Payments on this card in the last hour | Payments on this card in the next hour |
| This card's average amount *before* this payment | The average over the whole file |
| A device already seen on *other* cards before now | A device that appears on other cards *later* |
| Anything in the training period (before 1 June — it's earlier than *every* test transaction) | Ranking or rescaling your scores across the whole file (e.g. `score / score.max()`) |

**Self-check (do this before every fraud upload):** delete every transaction after some cut-off date
(e.g. 15 September) and rerun your pipeline. The scores for transactions *before* that date must come out
**identical** to before. If any of them changed, something in your pipeline is using the future — find and
remove it.

## Submission mechanics that can silently cost points

- **Uploads are limited**: 10/hour, 40 total per team. **A file that fails `validate_submission.py` does
  not count against this limit** — so always validate locally first, but don't treat the limit as
  unlimited either.
- **Upload one file at a time**, and wait for the page to reload before uploading the next — choosing two
  files at once can result in only one being sent.
- **The board shows only 30%** of the test set; final ranking uses the other 70% — don't over-fit to small
  board movements (see [05-scoring-formulas-explained.md](05-scoring-formulas-explained.md)).
- **Robustness needs separate uploads**: running your code on the new portfolio only produces local files
  — you still have to upload both resulting CSVs into the two "Robustness" slots, or you get **0**
  robustness points for that task, even if your code ran perfectly.
- **If you change your code after 14:00**, you must rerun it on **both** portfolios and re-upload **all
  four** files (credit, fraud, robustness-credit, robustness-fraud) again — the automated code check
  compares your final `predict.py`'s output against what you uploaded, and a mismatch is a fail.
- **Nothing in `handover/` may change after 16:00.**

## What the automated code check (post-16:00) looks for

For the top teams, the organizers re-run `predict.py` themselves and an AI assistant reads the code (the
judges only see a plain-language summary, they don't read raw code):

1. Runs your handover code on the test files — the result **must match** what you uploaded.
2. Runs it again with later transactions removed — the earlier scores **must not change** (this is the
   fraud "only the past" check, run for real).
3. Looks for ID values used as model inputs, outside data, or hard-coded/hand-typed answers.

We can run all three checks ourselves anytime (it runs `handover/predict.py` about three times, so allow a few
minutes; `--quick` does only the first):
```bash
python tools/check_handover.py --against work/credit_submission.csv work/fraud_submission.csv
```
It prints **pass / concern / fail** in plain words for each step: **Replay** (same scores as the files we uploaded),
**Later transactions** (scores of earlier payments must not change when later ones are removed) and **Reaction**
(scores must follow the data when the data changes). The third check catches code that only looks up stored answers.
**Code that doesn't run at all counts as an automatic fail.** "Hiding what the code does on purpose"
(obfuscation) is itself against the rules — organizers decide on any disqualification, the AI only
reports facts.
