#!/usr/bin/env python3
"""
check_setup.py -- mirrors the real kit's setup check (manual Step 2). Run this first:

    cd gulfbank_ds_kit
    python tools/check_setup.py

Prints "Ready. ..." when the data is present, your work folder is writable, and the required
libraries are importable. Otherwise prints "Not ready yet" and names each specific problem.
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
KIT_ROOT = HERE.parent
sys.path.insert(0, str(HERE))

REQUIRED_LIBS = ["pandas", "numpy", "sklearn", "joblib"]
REQUIRED_FILES = [
    "customers", "accounts", "account_months", "customer_months",
    "merchants", "transactions", "fraud_train_labels",
    "credit_test_accounts", "fraud_test_ids",
]


def main():
    problems = []

    data_dir = KIT_ROOT / "data"
    if not data_dir.exists():
        problems.append(f"Data folder {data_dir} does not exist. Run generate_portfolio.py first "
                         f"(see simulation/README.md).")
    else:
        for name in REQUIRED_FILES:
            if not (data_dir / f"{name}.csv").exists() and not (data_dir / f"{name}.parquet").exists():
                problems.append(f"Missing data file: {name}.csv (or .parquet) in {data_dir}")

    for lib in REQUIRED_LIBS:
        try:
            __import__(lib)
        except ImportError:
            problems.append(f"Missing Python library: {lib}. Install it (e.g. pip install {lib}).")

    work_dir = KIT_ROOT / "work"
    try:
        work_dir.mkdir(parents=True, exist_ok=True)
        probe = work_dir / ".write_test"
        probe.write_text("ok")
        probe.unlink()
    except Exception as e:
        problems.append(f"Your work/ folder is not writable: {e}")

    if problems:
        print("Not ready yet.")
        for p in problems:
            print(f"  - {p}")
        sys.exit(1)

    import pandas as pd

    customers = pd.read_csv(data_dir / "customers.csv")
    accounts = pd.read_csv(data_dir / "accounts.csv")
    tx = pd.read_csv(data_dir / "transactions.csv")
    credit_test = pd.read_csv(data_dir / "credit_test_accounts.csv")
    fraud_test = pd.read_csv(data_dir / "fraud_test_ids.csv")

    print(
        f"Ready. Data found in {data_dir}: {len(customers):,} customers, {len(accounts):,} accounts, "
        f"{len(tx):,} transactions;\n"
        f"{len(credit_test):,} accounts to score in Task 1 and {len(fraud_test):,} transactions to "
        f"score in Task 2.\n"
        f"Libraries and your work folder are fine. Next: open baseline/baseline.py "
        f"(or the notebook if you have Jupyter)."
    )


if __name__ == "__main__":
    main()
