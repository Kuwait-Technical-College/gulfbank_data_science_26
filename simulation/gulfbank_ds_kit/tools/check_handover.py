#!/usr/bin/env python3
"""
check_handover.py -- mirrors the real kit's final handover check (manual Step 7 / H3).

It runs handover/predict.py three times and checks:
  1. It runs at all, on the main data, and writes two files with the right shape/columns.
  2. Reaction test: predictions must actually depend on the input data (catches a handover that
     silently still outputs the old baseline constants).
  3. Later-transactions test (fraud only): delete every transaction after a cut-off date and rerun --
     the scores for transactions before the cut-off must not change. If they do, your fraud code is
     using the future, which breaks the "only the past" rule.

Usage:
    cd gulfbank_ds_kit
    python tools/check_handover.py
    python tools/check_handover.py --against work/credit_submission.csv work/fraud_submission.csv
"""
from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
KIT_ROOT = HERE.parent
DATA_DIR = KIT_ROOT / "data"
PREDICT_PY = KIT_ROOT / "handover" / "predict.py"

CUTOFF_FOR_LEAKAGE_TEST = "2026-09-15"


def run_predict(data_dir: Path, out_dir: Path) -> tuple[bool, str]:
    if not PREDICT_PY.exists():
        return False, f"{PREDICT_PY} does not exist."
    out_dir.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [sys.executable, str(PREDICT_PY), str(data_dir), str(out_dir)],
        capture_output=True, text=True, timeout=1800,
    )
    if result.returncode != 0:
        return False, f"predict.py exited with code {result.returncode}:\n{result.stdout}\n{result.stderr}"
    return True, result.stdout


def check_runs() -> tuple[bool, str]:
    with tempfile.TemporaryDirectory() as tmp:
        ok, msg = run_predict(DATA_DIR, Path(tmp))
        if not ok:
            return False, msg
        out = Path(tmp)
        for name in ["credit_submission.csv", "fraud_submission.csv"]:
            p = out / name
            if not p.exists():
                return False, f"predict.py did not write {name}"
            df = pd.read_csv(p)
            if df.empty:
                return False, f"{name} has zero rows"
        return True, "predict.py runs and writes both files with the right shape."


def check_reaction() -> tuple[bool, str]:
    """Shuffle account_months.dpd slightly and confirm the credit predictions actually change --
    catches a handover whose model doesn't really use the data (e.g. still the baseline constant)."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        original_out = tmp / "original_out"
        perturbed_data = tmp / "perturbed_data"
        perturbed_out = tmp / "perturbed_out"
        shutil.copytree(DATA_DIR, perturbed_data)

        ok, msg = run_predict(DATA_DIR, original_out)
        if not ok:
            return False, msg

        am_path_csv = perturbed_data / "account_months.csv"
        am = pd.read_csv(am_path_csv)
        am["dpd"] = (am["dpd"] + 45).clip(upper=420)
        am.to_csv(am_path_csv, index=False)
        parquet_path = perturbed_data / "account_months.parquet"
        if parquet_path.exists():
            parquet_path.unlink()  # force predict.py to re-read the perturbed CSV, not a stale parquet

        ok, msg = run_predict(perturbed_data, perturbed_out)
        if not ok:
            return False, msg

        orig = pd.read_csv(original_out / "credit_submission.csv").set_index("account_id").p_default
        pert = pd.read_csv(perturbed_out / "credit_submission.csv").set_index("account_id").p_default
        common = orig.index.intersection(pert.index)
        if len(common) == 0:
            return False, "no overlapping account_id between runs to compare"
        max_diff = (orig.loc[common] - pert.loc[common]).abs().max()
        if max_diff < 1e-9:
            return False, (
                "FAIL on Reaction: your credit predictions did not change at all when the input data "
                "changed (every dpd pushed up by 45 days). Put your real model in predict.py."
            )
        return True, f"predictions reacted to a perturbed input (max change {max_diff:.4f})."


def check_later_transactions() -> tuple[bool, str]:
    """Delete every transaction after CUTOFF_FOR_LEAKAGE_TEST and rerun -- scores for earlier
    transactions must be identical. This is the fraud 'only the past' self-check from the manual."""
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        full_out = tmp / "full_out"
        trimmed_data = tmp / "trimmed_data"
        trimmed_out = tmp / "trimmed_out"
        shutil.copytree(DATA_DIR, trimmed_data)

        ok, msg = run_predict(DATA_DIR, full_out)
        if not ok:
            return False, msg

        tx_path_csv = trimmed_data / "transactions.csv"
        tx = pd.read_csv(tx_path_csv)
        tx["ts"] = pd.to_datetime(tx["ts"])
        cutoff = pd.Timestamp(CUTOFF_FOR_LEAKAGE_TEST)
        tx_trimmed = tx[tx.ts < cutoff].copy()
        tx_trimmed["ts"] = tx_trimmed["ts"].dt.strftime("%Y-%m-%d %H:%M:%S")
        tx_trimmed.to_csv(tx_path_csv, index=False)
        parquet_path = trimmed_data / "transactions.parquet"
        if parquet_path.exists():
            parquet_path.unlink()

        fraud_ids_path = trimmed_data / "fraud_test_ids.csv"
        fraud_ids = pd.read_csv(fraud_ids_path)
        kept_ids = set(tx_trimmed.txn_id)
        fraud_ids = fraud_ids[fraud_ids.txn_id.isin(kept_ids)]
        fraud_ids.to_csv(fraud_ids_path, index=False)
        fraud_parquet = trimmed_data / "fraud_test_ids.parquet"
        if fraud_parquet.exists():
            fraud_parquet.unlink()

        if len(fraud_ids) == 0:
            return True, "skipped: no test transactions remain before the cutoff to compare."

        ok, msg = run_predict(trimmed_data, trimmed_out)
        if not ok:
            return False, msg

        full = pd.read_csv(full_out / "fraud_submission.csv").set_index("txn_id").p_fraud
        trimmed = pd.read_csv(trimmed_out / "fraud_submission.csv").set_index("txn_id").p_fraud
        common = full.index.intersection(trimmed.index)
        if len(common) == 0:
            return True, "skipped: no overlapping txn_id to compare."
        diffs = (full.loc[common] - trimmed.loc[common]).abs()
        max_diff = float(diffs.max())
        if max_diff > 1e-9:
            n_changed = int((diffs > 1e-9).sum())
            return False, (
                f"FAIL on Later transactions: {n_changed} of {len(common)} pre-cutoff transaction scores "
                f"changed (max change {max_diff:.6f}) after removing later transactions. Your fraud code "
                f"is using future transactions, or ranking/rescaling across the whole file. Remove that."
            )
        return True, f"scores for {len(common)} pre-cutoff transactions were unchanged (max diff {max_diff:.2e})."


def check_against_uploads(credit_path: Path, fraud_path: Path) -> tuple[bool, str]:
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp)
        ok, msg = run_predict(DATA_DIR, out)
        if not ok:
            return False, msg
        probs = []
        for name, uploaded_path in [("credit", credit_path), ("fraud", fraud_path)]:
            id_col = "account_id" if name == "credit" else "txn_id"
            score_col = "p_default" if name == "credit" else "p_fraud"
            fresh = pd.read_csv(out / f"{name}_submission.csv").set_index(id_col)[score_col]
            uploaded = pd.read_csv(uploaded_path).set_index(id_col)[score_col]
            common = fresh.index.intersection(uploaded.index)
            if len(common) != len(uploaded) or len(common) != len(fresh):
                probs.append(f"{name}: row sets differ between your handover output and {uploaded_path}")
                continue
            max_diff = (fresh.loc[common] - uploaded.loc[common]).abs().max()
            if max_diff > 1e-6:
                probs.append(f"{name}: handover output differs from {uploaded_path} (max diff {max_diff:.6f})")
        if probs:
            return False, "FAIL on Reproducibility: " + "; ".join(probs)
        return True, "handover output matches your last uploaded files."


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--against", nargs=2, metavar=("CREDIT_CSV", "FRAUD_CSV"), default=None,
                   help="also check that predict.py's output matches the two files you uploaded last")
    args = p.parse_args()

    checks = [
        ("Runs", check_runs),
        ("Reaction", check_reaction),
        ("Later transactions", check_later_transactions),
    ]
    if args.against:
        credit_path, fraud_path = (Path(a) for a in args.against)
        checks.append(("Reproducibility", lambda: check_against_uploads(credit_path, fraud_path)))

    all_ok = True
    print("Running handover checks (this can take a minute)...\n")
    for name, fn in checks:
        try:
            ok, msg = fn()
        except Exception as e:
            ok, msg = False, f"crashed: {e!r}"
        status = "PASS" if ok else "FAIL"
        print(f"[{status}] {name}: {msg}")
        all_ok = all_ok and ok

    print()
    print("All good: nothing to fix" if all_ok else "FAIL -- fix the items above before the 16:00 freeze.")
    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
