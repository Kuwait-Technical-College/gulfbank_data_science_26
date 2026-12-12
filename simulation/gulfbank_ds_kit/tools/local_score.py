#!/usr/bin/env python3
"""
local_score.py -- score your own validation predictions, with the EXACT same code the real portal
would use (see ds_scoring.py). No upload used, and it never looks at any hidden "secret" test labels --
only data you already have access to in data/, exactly like the real competition's local_score.py.

Usage (run from inside gulfbank_ds_kit, matching the manual's C5 / F4 steps):
    python tools/local_score.py credit work/val_credit.csv
    python tools/local_score.py fraud  work/val_fraud.csv

credit file must have columns: account_id, p_default
    -- predictions for every account that exists and is not yet 90+ DPD at the snapshot 2025-11-30
       (exactly the holdout snapshot suggested in the manual's Credit walkthrough, C3/C4).

fraud file must have columns: txn_id, p_fraud
    -- predictions for every labelled transaction from 2026-03-01 onward (the holdout suggested in the
       manual's Fraud walkthrough, F3).
"""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit  # noqa: E402
import ds_scoring  # noqa: E402

CREDIT_CHECK_SNAPSHOT = "2025-11-30"
FRAUD_CHECK_START = "2026-03-01"


def score_credit(path: Path) -> None:
    pred = pd.read_csv(path)
    required = {"account_id", "p_default"}
    missing = required - set(pred.columns)
    if missing:
        sys.exit(f"ERROR: {path} is missing columns: {sorted(missing)}")

    data = kit.data_dir()
    am = kit.read(data, "account_months")
    labels = kit.credit_labels(data, [CREDIT_CHECK_SNAPSHOT], am=am)

    merged = labels.merge(pred, on="account_id", how="left")
    n_missing = int(merged.p_default.isna().sum())
    if n_missing:
        print(f"Warning: {n_missing} of {len(merged)} accounts at {CREDIT_CHECK_SNAPSHOT} have no "
              f"prediction in your file -- scoring them as 0.0")
        merged["p_default"] = merged.p_default.fillna(0.0)

    result = ds_scoring.credit_score(
        merged.default_6m.to_numpy(), merged.p_default.to_numpy(), merged.exposure_kwd.to_numpy()
    )
    print(f"Local credit check -- snapshot {CREDIT_CHECK_SNAPSHOT} ({result.n} accounts)")
    print(result.describe())
    print("\n(0 = no better than guessing the base rate, 1 = perfect)")


def score_fraud(path: Path) -> None:
    pred = pd.read_csv(path)
    required = {"txn_id", "p_fraud"}
    missing = required - set(pred.columns)
    if missing:
        sys.exit(f"ERROR: {path} is missing columns: {sorted(missing)}")

    data = kit.data_dir()
    tx = kit.read(data, "transactions")[["txn_id", "ts", "amount_kwd"]]
    tx["ts"] = pd.to_datetime(tx.ts)
    labels = kit.read(data, "fraud_train_labels")
    d = tx.merge(labels, on="txn_id")
    fcheck = d[d.ts >= FRAUD_CHECK_START]

    merged = fcheck.merge(pred, on="txn_id", how="left")
    n_missing = int(merged.p_fraud.isna().sum())
    if n_missing:
        print(f"Warning: {n_missing} of {len(merged)} transactions since {FRAUD_CHECK_START} have no "
              f"prediction in your file -- scoring them as 0.0")
        merged["p_fraud"] = merged.p_fraud.fillna(0.0)

    result = ds_scoring.fraud_score(
        merged.is_fraud.to_numpy(), merged.p_fraud.to_numpy(), merged.amount_kwd.to_numpy()
    )
    print(f"Local fraud check -- transactions from {FRAUD_CHECK_START} on ({len(merged)} rows)")
    print(result.describe())
    print("\n(0 = nothing saved, 1 = perfect)")


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in ("credit", "fraud"):
        sys.exit("Usage: python tools/local_score.py credit|fraud YOUR_FILE.csv")
    task, path = sys.argv[1], Path(sys.argv[2])
    if not path.exists():
        sys.exit(f"ERROR: file not found: {path}")
    if task == "credit":
        score_credit(path)
    else:
        score_fraud(path)


if __name__ == "__main__":
    main()
