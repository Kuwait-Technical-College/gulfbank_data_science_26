#!/usr/bin/env python3
"""
validate_submission.py -- checks a submission file before you "upload" it, exactly like the manual's
Step 4 and C7/F6. A file that fails this check would not be scored (and on the real portal, would not
use up one of your limited uploads).

Usage:
    python tools/validate_submission.py work/credit_submission.csv
    python tools/validate_submission.py work/fraud_submission.csv
    python tools/validate_submission.py ~/new_out/credit_submission.csv --data ~/gulfbank_ds_new_portfolio
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import kit  # noqa: E402

CREDIT_COLS = ["account_id", "p_default"]
FRAUD_COLS = ["txn_id", "p_fraud"]


def fail(msg: str) -> None:
    print(f"FAILED. {msg}")
    sys.exit(1)


def detect_task(df: pd.DataFrame) -> str:
    cols = set(df.columns)
    if set(CREDIT_COLS) <= cols:
        return "credit"
    if set(FRAUD_COLS) <= cols:
        return "fraud"
    fail(f"Columns {list(df.columns)} don't match either credit ({CREDIT_COLS}) or fraud ({FRAUD_COLS}).")


def validate(path: Path, data_dir: Path) -> None:
    try:
        df = pd.read_csv(path)
    except Exception as e:
        fail(f"could not read {path} as CSV: {e}")
        return

    task = detect_task(df)
    id_col, score_col = (CREDIT_COLS if task == "credit" else FRAUD_COLS)
    id_file = "credit_test_accounts" if task == "credit" else "fraud_test_ids"
    expected_ids = kit.read(data_dir, id_file)[id_col].astype(str)

    extra_cols = [c for c in df.columns if c not in (id_col, score_col)]
    if extra_cols:
        print(f"Note: ignoring extra columns {extra_cols} (only {id_col},{score_col} are used).")

    if df[id_col].isna().any():
        fail(f"{id_col} has missing (blank) values.")

    got_ids = df[id_col].astype(str)
    n_dupes = int(got_ids.duplicated().sum())
    if n_dupes:
        fail(f"{id_col} has {n_dupes} duplicate rows. Every ID must appear exactly once.")

    missing = set(expected_ids) - set(got_ids)
    extra = set(got_ids) - set(expected_ids)
    if missing:
        sample = list(missing)[:5]
        fail(f"{len(missing)} IDs from {id_file}.csv are missing from your file, e.g. {sample}")
    if extra:
        sample = list(extra)[:5]
        fail(f"Your file has {len(extra)} IDs not found in {id_file}.csv, e.g. {sample}")

    if df[score_col].isna().any():
        fail(f"{score_col} has missing (blank) values.")
    try:
        scores = df[score_col].astype(float)
    except Exception:
        fail(f"{score_col} has non-numeric values.")
        return
    if (scores < 0).any() or (scores > 1).any():
        bad = scores[(scores < 0) | (scores > 1)].head(5).tolist()
        fail(f"{score_col} must be between 0 and 1. Found out-of-range values, e.g. {bad}")

    n = len(expected_ids)
    print(f"OK. {n:,} rows for {task}; every ID is there exactly once; {score_col} is between 0 and 1.")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("submission_csv", type=Path)
    p.add_argument("--data", type=Path, default=None,
                   help="data folder to validate IDs against (defaults to this kit's data/ folder; "
                        "pass the new-portfolio data folder when checking robustness files)")
    args = p.parse_args()

    data_dir = args.data if args.data else kit.data_dir()
    validate(args.submission_csv, Path(data_dir))


if __name__ == "__main__":
    main()
