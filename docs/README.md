# Gulf Bank Datathon 2026 — Data Science Track: Prep Guide

This folder is our own study pack, built from `challenge_data/participant_manual_data_science_track.md`
(the official manual) plus the slide images and portal screenshots in `challenge_data/`. It explains
everything in plain language so the whole team — advanced or not — walks in on Dec 12 knowing exactly
what to build, in what order, and why.

**Read in this order:**

| # | File | What it's for |
|---|------|----------------|
| 1 | [01-glossary-for-beginners.md](01-glossary-for-beginners.md) | Plain-language explanations of every data-science term the manual uses (model, label, feature, leakage, calibration, average precision, etc.) — read this first if any term feels unfamiliar |
| 2 | [02-data-dictionary.md](02-data-dictionary.md) | What's in every data file, how the files connect, and gotchas in the data |
| 3 | [03-task1-credit-early-warning.md](03-task1-credit-early-warning.md) | Full walkthrough of Task 1: building labels, features, training, submitting |
| 4 | [04-task2-fraud-triage.md](04-task2-fraud-triage.md) | Full walkthrough of Task 2: time-safe features, training, the KWD-based submission |
| 5 | [05-scoring-formulas-explained.md](05-scoring-formulas-explained.md) | The exact scoring math for both tasks, worked by hand with small examples |
| 6 | [06-rules-and-pitfalls.md](06-rules-and-pitfalls.md) | The hard rules (disqualifying mistakes) and the two big "traps" baked into this competition |
| 7 | [07-day-of-playbook.md](07-day-of-playbook.md) | Minute-by-minute plan: sign-in, workspace, first upload, the 14:00 new portfolio, the 16:00 handover freeze |
| 8 | [08-data-model-diagram.md](08-data-model-diagram.md) | Visual ER diagram + data-flow diagram of all the files, with ready-to-use PNGs for slides |
| — | [../solution_task_2/fraud-model-plan.md](../solution_task_2/fraud-model-plan.md) | Step-by-step build plan for Task 2 (fraud triage) |
| — | [../solution_task_1/credit-model-plan.md](../solution_task_1/credit-model-plan.md) | Step-by-step build plan for Task 1 (credit early warning) |

## The challenge in one paragraph

We are the bank's data science team for one day. We build **two models** on Gulf Bank's synthetic data:

1. **Credit early warning** — for ~23,000 existing loans/cards, predict the chance each one becomes
   90+ days past due (i.e. defaults) sometime in the next 6 months.
2. **Fraud triage** — for ~547,000 card transactions from June–November 2026, score them so the fraud
   team's top 0.5% (the only ones they have time to review) contains as much real fraud value (in KWD)
   as possible.

Both models must also run, unchanged, on a **second "new portfolio"** of data released around 14:00 —
that's the **robustness** score. Everything (code + saved models) is handed over in one `predict.py` file
before the **16:00** freeze.

## Scoring at a glance (100 points total)

| Part | Points | Who/what scores it |
|---|---|---|
| Task 1 — Credit early warning | 28 | Automatic, from your uploaded `credit_submission.csv` |
| Task 2 — Fraud triage | 28 | Automatic, from your uploaded `fraud_submission.csv` |
| Robustness (both tasks on the new portfolio, lower of the two scores counts) | 14 (4 credit + 10 fraud) | Automatic |
| Judges (top 4 teams only): business value, design/robustness, pitch & Q&A | 30 | Human judges, after a short presentation |

**Key mindset:** the live leaderboard only shows 30% of the test data — it's a rough guide, not the
truth. The real (hidden) 70% decides final placement. Chase your own local validation score
(`tools/local_score.py`), not small movements on the board. See
[05-scoring-formulas-explained.md](05-scoring-formulas-explained.md) and
[07-day-of-playbook.md](07-day-of-playbook.md) for details.

## Where the real kit lives

All of the above is about the **documentation/brief** we received ahead of time (`challenge_data/`).
The actual coding kit (`gulfbank_ds_kit/`, with `data/`, `baseline/`, `tools/`, `work/`, `handover/`) is
what we use **inside the competition workspace**, which we open on the day via the portal
(`portal-679543755904.me-central1.run.app`). A local copy, with the real data, is in
[../simulation/gulfbank_ds_kit/](../simulation/gulfbank_ds_kit), so we can rehearse the same commands on our own
computer (`python tools/check_setup.py`, `local_score.py`, `check_handover.py`). The workspace itself is where the
final `handover/` code must run.
