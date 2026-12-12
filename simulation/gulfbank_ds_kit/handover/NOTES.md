# Handover notes

Fill this in before the 16:00 freeze. Plain words, about 5 minutes -- the judges read a short
plain-language summary of this (and of an AI's read of your code), not your raw code.

## What we built

- Credit early warning: <one or two sentences -- what kind of model, what the strongest features were>
- Fraud triage: <one or two sentences -- what kind of model, what the strongest features were>

## Why we built it this way

<Briefly: what made the biggest difference to your local validation score? Any business reasoning
behind a feature choice (e.g. "cash withdrawals spike before a missed payment")?>

## Known limitations / what we'd try next with more time

<Be honest. This is a design/robustness signal to the judges, not a confession.>

## How to run it

```bash
python predict.py DATA_DIR OUT_DIR
```

Requires: `models/credit.joblib`, `models/fraud.joblib` (saved with `joblib.dump`) in this folder.
