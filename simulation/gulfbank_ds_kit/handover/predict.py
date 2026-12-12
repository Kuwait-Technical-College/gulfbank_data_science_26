"""Your final code. The organizers run:  python predict.py DATA_DIR OUT_DIR

This is the skeleton from the participant manual ("Turn your notebook into handover/predict.py"),
adapted for the practice simulation. Replace every TODO with your own feature code, copied from your
working notebook -- do not rewrite it from scratch here.
"""
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent  # the handover folder; models/ is next to this file


def credit_features(am, acc, snap):  # same as your notebook's feature function (am, acc are passed in here)
    months = sorted(am.month_end.unique())
    t = months.index(snap)
    w = am[am.month_end.isin(months[max(0, t - 5):t + 1])]
    f = pd.DataFrame(index=w.account_id.unique())
    f["dpd_max_6m"] = w.groupby("account_id").dpd.max()
    # TODO: paste the rest of your credit features here (must only use month_end <= snap)
    return f.rename_axis("account_id").reset_index()


def fraud_features(data):  # same as your notebook's F1 + F2
    tx = pd.read_csv(data / "transactions.csv")
    tx["ts"] = pd.to_datetime(tx.ts)
    # Tip: if two transactions share the exact same second, a plain sort_values("ts") can order them
    # differently depending on how many rows are in the file (quicksort isn't "stable" for ties).
    # Break ties on something fixed, e.g. txn_id, so your features are 100% reproducible either way:
    tx = tx.sort_values(["ts", "txn_id"], kind="mergesort").reset_index(drop=True)
    g = tx.groupby("account_id")
    tx["n_prev"] = g.cumcount()
    # TODO: paste the rest of your F1 + F2 code here (merchants merge, your other time-safe features)
    return tx


def main(data: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)

    model_credit = joblib.load(HERE / "models" / "credit.joblib")  # load, never train here
    am = pd.read_csv(data / "account_months.csv")
    am["month_end"] = pd.to_datetime(am["month_end"])
    acc = pd.read_csv(data / "accounts.csv").set_index("account_id")
    snap = sorted(am.month_end.unique())[-1]  # the last month-end in the data
    test = pd.read_csv(data / "credit_test_accounts.csv").merge(
        credit_features(am, acc, snap), on="account_id", how="left"
    )
    feature_cols = getattr(model_credit, "feature_name_", None) or model_credit.feature_names_in_
    p = model_credit.predict_proba(test[list(feature_cols)])[:, 1]
    pd.DataFrame({"account_id": test.account_id, "p_default": p}).to_csv(
        out / "credit_submission.csv", index=False
    )

    model_fraud = joblib.load(HERE / "models" / "fraud.joblib")
    tx = fraud_features(data)
    test = pd.read_csv(data / "fraud_test_ids.csv").merge(tx, on="txn_id", how="left")
    feature_cols_f = getattr(model_fraud, "feature_name_", None) or model_fraud.feature_names_in_
    value = model_fraud.predict_proba(test[list(feature_cols_f)])[:, 1] * test.amount_kwd
    pd.DataFrame({"txn_id": test.txn_id, "p_fraud": value / (value + 1)}).to_csv(
        out / "fraud_submission.csv", index=False
    )
    print("Wrote", out / "credit_submission.csv", "and", out / "fraud_submission.csv")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python predict.py DATA_DIR OUT_DIR")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
