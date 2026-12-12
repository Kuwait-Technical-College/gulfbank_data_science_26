"""
predict_filled.py -- a COMPLETE, filled-in version of handover/predict.py, matching the features and
models built in worked_example/build_and_score.py.

This is for testing the full handover pipeline (tools/check_handover.py) end to end. To use it:

    cp worked_example/predict_filled.py gulfbank_ds_kit/handover/predict.py
    cd gulfbank_ds_kit
    python ../worked_example/build_and_score.py          # (re)creates handover/models/*.joblib
    python handover/predict.py data work/handover_out
    python tools/check_handover.py --against work/credit_submission.csv work/fraud_submission.csv

Study this alongside handover/predict.py's skeleton (with TODOs) to see what a filled-in version looks
like -- then write your OWN features into the skeleton once you have your own model. Don't just copy
this file as your final handover: it won't score well on the real event's actual data, and the judges'
code review is looking for understanding, not a copy of a sample.
"""
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent  # the handover folder; models/ is next to this file


def credit_features(am: pd.DataFrame, acc: pd.DataFrame, cust: pd.DataFrame, cm: pd.DataFrame, snap) -> pd.DataFrame:
    months = sorted(am.month_end.unique())
    t = months.index(pd.Timestamp(snap))
    w = am[am.month_end.isin(months[max(0, t - 5):t + 1])].sort_values("month_end")
    g = w.groupby("account_id")

    f = pd.DataFrame(index=w.account_id.unique())
    f["dpd_now"] = g.dpd.last()
    f["dpd_max_6m"] = g.dpd.max()
    f["dpd_mean_6m"] = g.dpd.mean()
    first_last = g.dpd.agg(["first", "last"])
    f["dpd_trend"] = first_last["last"] - first_last["first"]
    f["paid_due_ratio_mean"] = (w.assign(r=lambda d: d.paid / d.due.replace(0, np.nan))
                                 .groupby("account_id").r.mean())
    f["n_months_missed_6m"] = g.apply(lambda d: (d.paid < d.due * 0.99).sum(), include_groups=False)
    f["balance_last"] = g.balance.last()
    f["spend_mean_6m"] = g.spend.mean()

    accounts_here = acc.loc[acc.index.intersection(f.index)]
    f["principal_or_limit"] = accounts_here.principal_or_limit
    f["util"] = f["balance_last"] / f["principal_or_limit"].replace(0, np.nan)
    f["is_card"] = (accounts_here["product"] == "credit_card").astype(int)
    f["is_installment_loan"] = (accounts_here["product"] == "installment_loan").astype(int)
    f["annual_rate"] = accounts_here.annual_rate

    cust_ids = accounts_here.customer_id
    cm_w = cm[cm.month_end.isin(months[max(0, t - 5):t + 1]) & cm.customer_id.isin(cust_ids)]
    cg = cm_w.groupby("customer_id")
    cust_feat = pd.DataFrame(index=cust_ids.unique())
    cust_feat["salary_mean_6m"] = cg.salary_credit.mean()
    sf = cg.salary_credit.agg(["first", "last"])
    cust_feat["salary_drop"] = (sf["first"] - sf["last"]) / sf["first"].replace(0, np.nan)
    cust_feat["cash_withdrawn_mean_6m"] = cg.cash_withdrawn.mean()
    cust_feat["debit_count_mean_6m"] = cg.debit_count.mean()

    f = f.join(cust_ids.to_frame("customer_id"))
    f = f.join(cust_feat, on="customer_id")
    cust_here = cust.loc[cust.index.intersection(f.customer_id)]
    f = f.join(cust_here[["age", "tenure_years", "segment"]], on="customer_id")
    f["is_priority"] = (f["segment"] == "Priority").astype(int)
    f["is_preferred"] = (f["segment"] == "Preferred").astype(int)
    f = f.drop(columns=["segment", "customer_id"])
    return f.rename_axis("account_id").reset_index()


def fraud_features(data: Path) -> pd.DataFrame:
    tx = pd.read_csv(data / "transactions.csv")
    mer = pd.read_csv(data / "merchants.csv")[["merchant_id", "category"]]
    tx["ts"] = pd.to_datetime(tx.ts)
    tx = tx.merge(mer, on="merchant_id", how="left").sort_values(["ts", "txn_id"], kind="mergesort").reset_index(drop=True)

    g = tx.groupby("account_id", group_keys=False)
    tx["n_prev"] = tx.groupby("account_id").cumcount()
    csum = tx.groupby("account_id")["amount_kwd"].cumsum() - tx["amount_kwd"]
    tx["amount_mean_prev"] = csum / tx["n_prev"].replace(0, np.nan)
    tx["amount_std_prev"] = g["amount_kwd"].apply(lambda s: s.shift().expanding().std())
    tx["amount_z"] = (tx.amount_kwd - tx.amount_mean_prev) / tx.amount_std_prev.replace(0, np.nan)
    tx["seconds_since_prev"] = g["ts"].apply(lambda s: s.diff().dt.total_seconds())

    def _count_in_last_hour(group):
        counts = group.set_index("ts").index.to_series().rolling("1h").count() - 1
        return pd.Series(counts.to_numpy(), index=group.index)

    tx["txns_last_hour"] = g.apply(_count_in_last_hour)
    tx["merchant_seen_before"] = tx.groupby(["account_id", "merchant_id"]).cumcount()
    tx["is_new_merchant_for_card"] = (tx["merchant_seen_before"] == 0).astype(int)
    tx["is_foreign"] = (tx.country != "KW").astype(int)
    tx["is_online"] = (tx.channel == "online").astype(int)
    tx["is_atm"] = (tx.channel == "atm").astype(int)
    tx["has_device"] = (tx.device_id.fillna("") != "").astype(int)

    device_seen: dict[str, set] = {}
    reused_flags = np.zeros(len(tx), dtype=int)
    for i, row in enumerate(tx.itertuples(index=False)):
        dev = row.device_id
        if isinstance(dev, str) and dev:
            prior_accounts = device_seen.get(dev)
            if prior_accounts and (prior_accounts - {row.account_id}):
                reused_flags[i] = 1
            device_seen.setdefault(dev, set()).add(row.account_id)
    tx["device_on_other_card_before"] = reused_flags

    feature_cols = [
        "amount_kwd", "n_prev", "amount_z", "seconds_since_prev", "txns_last_hour",
        "is_new_merchant_for_card", "is_foreign", "is_online", "is_atm", "has_device",
        "device_on_other_card_before",
    ]
    tx[feature_cols] = tx[feature_cols].fillna(-1)
    return tx


def main(data: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)

    model_credit = joblib.load(HERE / "models" / "credit.joblib")
    am = pd.read_csv(data / "account_months.csv")
    am["month_end"] = pd.to_datetime(am["month_end"])
    acc = pd.read_csv(data / "accounts.csv").set_index("account_id")
    cust = pd.read_csv(data / "customers.csv").set_index("customer_id")
    cm = pd.read_csv(data / "customer_months.csv")
    cm["month_end"] = pd.to_datetime(cm["month_end"])
    snap = sorted(am.month_end.unique())[-1]
    test = pd.read_csv(data / "credit_test_accounts.csv").merge(
        credit_features(am, acc, cust, cm, snap), on="account_id", how="left"
    )
    cols_credit = list(model_credit.feature_name_)
    test[cols_credit] = test[cols_credit].fillna(0)
    p = model_credit.predict_proba(test[cols_credit])[:, 1]
    pd.DataFrame({"account_id": test.account_id, "p_default": p}).to_csv(
        out / "credit_submission.csv", index=False
    )

    model_fraud = joblib.load(HERE / "models" / "fraud.joblib")
    tx = fraud_features(data)
    test = pd.read_csv(data / "fraud_test_ids.csv").merge(tx, on="txn_id", how="left")
    cols_fraud = list(model_fraud.feature_name_)
    value = model_fraud.predict_proba(test[cols_fraud])[:, 1] * test.amount_kwd
    pd.DataFrame({"txn_id": test.txn_id, "p_fraud": value / (value + 1)}).to_csv(
        out / "fraud_submission.csv", index=False
    )
    print("Wrote", out / "credit_submission.csv", "and", out / "fraud_submission.csv")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python predict.py DATA_DIR OUT_DIR")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
