"""
baseline.py -- the starter baseline, mirrors the manual's baseline/baseline.ipynb.

Run it with:
    cd gulfbank_ds_kit
    python baseline/baseline.py

It loads the data, shows a quick look at it, and writes two VALID submission files into work/. There is
no model in here -- every prediction is the same constant number. It should score close to 0 on both
tasks. Use it to learn the file format and make your very first (practice) "upload" via the portal
simulator in simulation/portal/.

Your job: copy this structure into your own notebook and replace the constant predictions with a real
model. See docs/03-task1-credit-early-warning.md and docs/04-task2-fraud-triage.md for the full
step-by-step build.
"""
import os
import sys
from pathlib import Path


def _find_kit_root() -> Path:
    """Locate gulfbank_ds_kit (the folder containing tools/kit.py) regardless of the current working
    directory -- a plain `sys.path.insert(0, "tools")` only works if cwd happens to BE gulfbank_ds_kit,
    which a notebook kernel's cwd often isn't. Set DS_KIT_ROOT to override."""
    env = os.environ.get("DS_KIT_ROOT")
    candidates = [Path(env)] if env else []
    try:
        here = Path(__file__).resolve().parent
        candidates += [here, *here.parents]
    except NameError:
        pass  # no __file__ inside a Jupyter notebook -- fall back to cwd below
    candidates += [Path.cwd(), *Path.cwd().parents]
    for base in candidates:
        if (base / "tools" / "kit.py").exists():
            return base
        if (base / "gulfbank_ds_kit" / "tools" / "kit.py").exists():
            return base / "gulfbank_ds_kit"
    raise FileNotFoundError(
        "Could not find gulfbank_ds_kit (looked for tools/kit.py near the current file and working "
        "directory). Run from inside simulation/gulfbank_ds_kit, or set the DS_KIT_ROOT env var."
    )


sys.path.insert(0, str(_find_kit_root() / "tools"))
import kit
import pandas as pd

DATA = kit.data_dir()

# ---------------------------------------------------------------------------
# A quick look at the data
# ---------------------------------------------------------------------------
customers = kit.read(DATA, "customers")
accounts = kit.read(DATA, "accounts")
am = kit.read(DATA, "account_months")
tx = kit.read(DATA, "transactions")

print(f"{len(customers):,} customers, {len(accounts):,} accounts, {len(tx):,} transactions")
print("account_months columns:", list(am.columns))
print("transactions columns:", list(tx.columns))

months = sorted(am.month_end.unique())
print(f"account_months covers {len(months)} month-ends, {pd.Timestamp(months[0]).date()} to "
      f"{pd.Timestamp(months[-1]).date()}")

# ---------------------------------------------------------------------------
# Task 1: credit -- a "no model" baseline (constant prediction)
# ---------------------------------------------------------------------------
credit_test = kit.read(DATA, "credit_test_accounts")
# TODO (you): replace this constant with a real model's predicted chance of default.
credit_test["p_default"] = am.dpd.gt(0).mean()  # a naive constant: the overall share of late months

credit_sub = credit_test[["account_id", "p_default"]]
credit_sub.to_csv(kit.work_dir() / "credit_submission.csv", index=False)
print(f"Wrote {len(credit_sub):,} rows to work/credit_submission.csv (baseline, no model)")

# ---------------------------------------------------------------------------
# Task 2: fraud -- a "no model" baseline (constant prediction)
# ---------------------------------------------------------------------------
fraud_test = kit.read(DATA, "fraud_test_ids")
# TODO (you): replace this constant with a real model's fraud score, in KWD terms (see F3/F4 in the guide).
fraud_sub = fraud_test.copy()
fraud_sub["p_fraud"] = 0.001  # a naive constant: everyone gets the same tiny score

fraud_sub = fraud_sub[["txn_id", "p_fraud"]]
fraud_sub.to_csv(kit.work_dir() / "fraud_submission.csv", index=False)
print(f"Wrote {len(fraud_sub):,} rows to work/fraud_submission.csv (baseline, no model)")

print("\nNext: python tools/validate_submission.py work/credit_submission.csv")
print("      python tools/validate_submission.py work/fraud_submission.csv")
print("Then try the portal simulator (from the gulfbank_ds_kit folder):")
print("      python ../portal/portal.py upload myteam credit work/credit_submission.csv")
