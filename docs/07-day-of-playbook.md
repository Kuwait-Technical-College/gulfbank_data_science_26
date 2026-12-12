# 7. Day-of Playbook

A minute-by-minute operational plan, built from Steps 1–7 of the manual. Print or keep this open on a
second screen during the event.

## The timeline

| Time | What happens | What we should be doing |
|---|---|---|
| 9:00 | Arrive | Arrive on time, sign in, open the workspace (first start can take a few minutes — wait, don't keep clicking). **Bring:** laptop and charger |
| 9:30 | Start | Run `check_setup.py`, make our first (near-zero) baseline upload to confirm the pipeline works end to end |
| 9:30 – ~14:00 | Main building window | Build & iterate on both models using local validation (`tools/local_score.py`), upload occasionally to confirm board scores track local ones |
| ~14:00 | **New portfolio released** | Download zip, unzip, run our *existing, unchanged* `predict.py` on it, validate, upload both robustness files |
| 14:00 – 16:00 | Final push | Keep improving both models on the *original* labelled data (never train on the new portfolio — it has no labels); re-run on both portfolios after any code change; keep `handover/predict.py` in sync |
| 15:45 | **Checklist** (below) | Confirm everything is uploaded and `check_handover.py` passes |
| **16:00** | **Last upload — final code must be in `handover/`** | Stop. No more uploads or `handover/` changes accepted |
| 16:30 | Top 4 announced → pitches | If selected: write the one-page insight report and prepare to present |
| 17:30 | Closing ceremony (both tracks) | Per the timeline slide (`challenge_data/slides/slide_17.png`) |

## Step 1 — Sign in
- Portal: `portal-679543755904.me-central1.run.app`
- Use the **team ID**, not the team name, with the team password. All members share one ID/password.

## Step 2 — Open the workspace
- Team page → section 1 → **Open workspace**. First start can take up to 3 minutes.
- If stuck: close tab → **Open workspace** again. If it shows "Your server is stopping", wait 3–4
  minutes, refresh periodically until **Start My Server** appears, then click it. Fails twice → organizer
  desk (files are safe).
- In a Terminal **inside the workspace** (not our own laptop):
  ```bash
  cd ~/gulfbank_ds_kit
  python tools/check_setup.py
  ```
  Must print **Ready** with the data counts. If "Not ready yet", it names the specific problem to fix.

### The kit folder layout
| Folder | What it is |
|---|---|
| `data/` | Read-only data files (CSV + Parquet) |
| `baseline/` | Starter notebook (`baseline.ipynb`, same code as `baseline.py`) — loads the data, shows how to build credit labels and score locally, and writes valid-but-zero-score files (every score the same) that prove the format works |
| `tools/` | `check_setup.py`, `validate_submission.py`, `local_score.py`, `check_handover.py` (with its helper `handover_checks.py`), `kit.py`, `ds_scoring.py` |
| `work/` | Our own scratch space — submissions get written here before download/upload |
| `handover/` | Final `predict.py` + saved models go here before 16:00 |

## Step 3 — Build both models
1. Run `baseline/baseline.ipynb` fully first — it shows the data, writes valid-but-zero-score files, and
   proves the whole pipeline (read data → write submission → validate) works before we touch modeling.
2. Open a **new notebook inside `gulfbank_ds_kit`** (not inside `baseline/`) for real work.
3. Follow the Credit path (C1–C8) and Fraud path (F1–F6) — fully detailed in
   [03-task1-credit-early-warning.md](03-task1-credit-early-warning.md) and
   [04-task2-fraud-triage.md](04-task2-fraud-triage.md).
4. **Always check locally before uploading** (no upload used, exact portal math):
   ```bash
   python tools/local_score.py ids credit      # and: ids fraud. Writes the ids to predict in work/
   # predict for those ids, save work/val_credit.csv and work/val_fraud.csv, then:
   python tools/local_score.py credit work/val_credit.csv
   python tools/local_score.py fraud work/val_fraud.csv
   ```

### Save models as we go — needed at 14:00 and 16:00
```python
import joblib, pathlib
pathlib.Path("handover/models").mkdir(parents=True, exist_ok=True)
joblib.dump(model_credit, "handover/models/credit.joblib")
joblib.dump(model_fraud, "handover/models/fraud.joblib")
```
Do this **every time we land on a better model** — at 14:00 the handover code must *load* a saved model,
it cannot train (the new portfolio has no labels).

### Turn the notebook into `handover/predict.py` early (don't leave this to the last hour)
1. Save both models (above). Sanity-check the files loaded correctly:
   ```python
   for name in ["credit", "fraud"]:
       print(name, "->", joblib.load(f"handover/models/{name}.joblib").feature_name_[:3])
   ```
2. Open `handover/predict.py`, replace its contents with the provided skeleton (full text in the manual,
   section "Turn your notebook into handover/predict.py"), then paste **our own** feature code where the
   `TODO`s are — matching exactly what we validated in the notebook.
3. Test it:
   ```bash
   cd ~/gulfbank_ds_kit
   python handover/predict.py data work/handover_out
   python tools/check_handover.py --against work/handover_out/credit_submission.csv work/handover_out/fraud_submission.csv
   ```
   First command must print `Wrote ...`. The check takes ~1 minute and must end with
   **`All good: nothing to fix`**.

## Step 4 — Check files and upload
```bash
python tools/validate_submission.py work/credit_submission.csv
python tools/validate_submission.py work/fraud_submission.csv
```
Then: download from `work/` in the file browser (right-click → Download) → team page section 3 → choose
the file in the right slot → **Upload** → wait for the page to reload before doing the next one.

**Limits:** 10 uploads/hour, 40 total. A file that fails validation does not use an upload slot.

## Step 5 — Read the board correctly
- The board = 30% of test data; final score = the other 70%, which no team has seen.
- Expect ±0.04 (credit) / ±0.02 (fraud) of pure noise on the board — **don't chase small movements**.
- Trust **big** changes on the board; use our own local validation for fine-tuning.
- Pick which of our uploads "counts" in section 4 of the team page ("Your uploads") if we ever want a
  different one than our current best-on-board.

## Step 6 — The new portfolio (~14:00)
**Be ready *before* 14:00**: `handover/predict.py` must already load saved models and run end-to-end —
there is no time to debug a first-ever run under time pressure.

1. Team page → **Download the new portfolio** (zip, ~52 MB).
2. In the workspace, open `gulfbank_ds_kit` → click the **Upload** button (up-arrow icon) at top of the
   file list → choose the zip. **Do not drag-and-drop it** (known to fail).
3. In the Terminal:
   ```bash
   cd ~/gulfbank_ds_kit
   unzip -q gulf-bank-datathon-ds-new-portfolio.zip -d ~
   python handover/predict.py ~/gulfbank_ds_new_portfolio ~/new_out
   ```
4. Validate the new files (note the `--data` flag points at the new portfolio):
   ```bash
   python tools/validate_submission.py ~/new_out/credit_submission.csv --data ~/gulfbank_ds_new_portfolio
   python tools/validate_submission.py ~/new_out/fraud_submission.csv --data ~/gulfbank_ds_new_portfolio
   ```
5. Download both from `~/new_out` (click the **home/folder icon** at the top of the file browser, then
   open `new_out`) and upload them into the two **Robustness** slots.

**Allowed after 14:00:** study the new data, add/change features, add rule-based signals, retrain on the
**original labelled data**, save new models, rerun on both portfolios.
**Not allowed:** training on the new portfolio (it has no labels), hand-labeling its rows, or using
different code for each portfolio — **one `predict.py` must serve both.**

> **Caution:** if the code changes after 14:00, rerun it on **both** portfolios and re-upload **all four**
> files again (credit, fraud, robustness-credit, robustness-fraud). A mismatch between the final code's
> output and what was uploaded is treated as a failure in the automated check.

## Step 7 — Handover (before 16:00)
1. Final code in `handover/predict.py`, models in `handover/models/`.
2. Fill in `handover/NOTES.md` — plain words, ~5 minutes: what we built and why.
3. Test with the files we uploaded **last**:
   ```bash
   cd ~/gulfbank_ds_kit
   python tools/check_handover.py --against work/credit_submission.csv work/fraud_submission.csv
   ```
   Must end in **PASS**. Fix every FAIL before 16:00.
4. **After 16:00, do not touch anything in `handover/`.**

### Checklist at 15:45
- [ ] Credit and fraud files uploaded
- [ ] Both Robustness files uploaded
- [ ] `handover/predict.py` and saved models present in the workspace
- [ ] `handover/NOTES.md` filled in
- [ ] `check_handover.py` says **PASS**

## If we make the top 4
- One extra question from the bank.
- Write a one-page insight report using `templates/insight_report.md` in the kit.
- Present to judges. **Every team member should be able to explain what was built and why** — the judges
  are bankers (`challenge_data/slides/slide_07.png`): they value **accurate, safe, and explainable** solutions, not just a high
  score.
- Judge scoring: business value & insight (12), design & robustness (9), pitch & Q&A (9) = 30 points.

## Quick troubleshooting (from the manual's "If you are stuck" table)
| Problem | Fix |
|---|---|
| Cannot find a credit training file | Normal — there is none; build labels from `account_months.csv` (see Task 1 guide) |
| `cd ~/gulfbank_ds_kit` fails | We're typing on our own laptop — use the Terminal **inside the workspace** |
| "The data folder ... does not exist" | Not in the kit folder — `cd ~/gulfbank_ds_kit` first |
| My upload is "Not accepted" | Read the message; run `validate_submission.py` first — a failed file doesn't use an upload |
| Chose two files, only one sent | Upload one at a time; wait for reload between uploads |
| Robustness slots are locked | They open at ~14:00 when the new portfolio is released |
| `check_handover.py` FAIL on "Reaction" | Scores don't change when the data changes — the starter does this; put the real model in `predict.py` |
| `check_handover.py` FAIL on "Later transactions" | Fraud code is using future transactions, or ranking/rescaling across the whole file — remove that |
| "Uploads are closed" | It's after 16:00 |

**Who to ask, in this order** (from the orientation slides):
1. **The assistant** (bottom-right button on every portal page) — ask it first, in English or Arabic.
2. **Mentors in the room** — for help with our approach or code.
3. **The organizer desk** — for system problems (workspace won't open, sign-in, uploads).
