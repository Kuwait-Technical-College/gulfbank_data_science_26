"""
A WORKED EXAMPLE -- one way to solve both tasks, end to end, used to prove the whole simulation
(data -> features -> model -> submission -> scoring -> handover -> robustness) works correctly.

**Try building your own solution first** (see docs/03-task1-credit-early-warning.md and
docs/04-task2-fraud-triage.md). Come back to this afterwards to compare approaches, or if you want to
see a complete, runnable reference. This is deliberately a modest model, not a tuned winning entry --
the fun (and the point of the event) is for you to beat it.

Run from inside gulfbank_ds_kit:
    cd gulfbank_ds_kit
    python ../worked_example/build_and_score.py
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


KIT_ROOT = _find_kit_root()
sys.path.insert(0, str(KIT_ROOT / "tools"))
import kit
import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

DATA = kit.data_dir()

# ===========================================================================
# TASK 1: CREDIT EARLY WARNING
# ===========================================================================
print("=" * 70)
print("TASK 1: Credit early warning")
print("=" * 70)

am = kit.read(DATA, "account_months")
acc = kit.read(DATA, "accounts").set_index("account_id")
cm = kit.read(DATA, "customer_months")
cust = kit.read(DATA, "customers").set_index("customer_id")
months = sorted(am.month_end.unique())


def credit_features(snap: str) -> pd.DataFrame:
    snap_ts = pd.Timestamp(snap)
    t = months.index(snap_ts)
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

    f["snapshot"] = snap
    return f.rename_axis("account_id").reset_index()


FEATURE_COLS_CREDIT = [
    "dpd_now", "dpd_max_6m", "dpd_mean_6m", "dpd_trend", "paid_due_ratio_mean", "n_months_missed_6m",
    "balance_last", "spend_mean_6m", "principal_or_limit", "util", "is_card", "is_installment_loan",
    "annual_rate", "salary_mean_6m", "salary_drop", "cash_withdrawn_mean_6m", "debit_count_mean_6m",
    "age", "tenure_years", "is_priority", "is_preferred",
]

train_snaps = ["2024-11-30", "2025-01-31", "2025-03-31", "2025-05-31"]
check_snap = "2025-11-30"
print("Building labels...")
lab = kit.credit_labels(DATA, train_snaps + [check_snap], am=am)
print("Building features for", len(train_snaps) + 1, "snapshots...")
X = pd.concat([credit_features(s) for s in train_snaps + [check_snap]], ignore_index=True)
data = lab.merge(X, on=["snapshot", "account_id"])
train, check = data[data.snapshot != check_snap], data[data.snapshot == check_snap]
print(len(train), "training rows,", len(check), "check rows")

model_credit = HistGradientBoostingClassifier(max_depth=5, max_iter=200, random_state=0)
model_credit.fit(train[FEATURE_COLS_CREDIT], train.default_6m)
model_credit.feature_name_ = FEATURE_COLS_CREDIT  # mirror LightGBM's attribute, used by handover code

p = model_credit.predict_proba(check[FEATURE_COLS_CREDIT])[:, 1]
from sklearn.metrics import average_precision_score
rate = check.default_6m.mean()
ap = average_precision_score(check.default_6m, p)
skill = max((ap - rate) / (1 - rate), 0)
print(f"local AP={ap:.3f}  skill={skill:.3f}  mean(p)={p.mean():.4f}  real_rate={rate:.4f}")

pd.DataFrame({"account_id": check.account_id, "p_default": p}).to_csv(
    kit.work_dir() / "val_credit.csv", index=False
)

# Retrain on everything (train + check) for the real test
full = pd.concat([train, check], ignore_index=True)
model_credit.fit(full[FEATURE_COLS_CREDIT], full.default_6m)

test = kit.read(DATA, "credit_test_accounts").merge(credit_features("2026-05-31"), on="account_id", how="left")
test[FEATURE_COLS_CREDIT] = test[FEATURE_COLS_CREDIT].fillna(0)
p_test = model_credit.predict_proba(test[FEATURE_COLS_CREDIT])[:, 1]
pd.DataFrame({"account_id": test.account_id, "p_default": p_test}).to_csv(
    kit.work_dir() / "credit_submission.csv", index=False
)
print(f"Wrote {len(test)} rows to work/credit_submission.csv")

Path(KIT_ROOT / "handover" / "models").mkdir(parents=True, exist_ok=True)
joblib.dump(model_credit, KIT_ROOT / "handover" / "models" / "credit.joblib")
print("Saved handover/models/credit.joblib")

# ===========================================================================
# TASK 2: FRAUD TRIAGE
# ===========================================================================
print()
print("=" * 70)
print("TASK 2: Fraud triage")
print("=" * 70)

tx = kit.read(DATA, "transactions")
mer = kit.read(DATA, "merchants")[["merchant_id", "category"]]
tx["ts"] = pd.to_datetime(tx.ts)
tx = tx.merge(mer, on="merchant_id", how="left").sort_values(["ts", "txn_id"], kind="mergesort").reset_index(drop=True)
print(tx.shape, tx.ts.min(), "to", tx.ts.max())

g = tx.groupby("account_id", group_keys=False)
tx["n_prev"] = tx.groupby("account_id").cumcount()

# cumulative mean/std of this card's PAST amounts (never including the current row)
csum = tx.groupby("account_id")["amount_kwd"].cumsum() - tx["amount_kwd"]
tx["amount_mean_prev"] = csum / tx["n_prev"].replace(0, np.nan)
tx["amount_std_prev"] = g["amount_kwd"].apply(lambda s: s.shift().expanding().std())
tx["amount_z"] = (tx.amount_kwd - tx.amount_mean_prev) / tx.amount_std_prev.replace(0, np.nan)
tx["seconds_since_prev"] = g["ts"].apply(lambda s: s.diff().dt.total_seconds())


def _count_in_last_hour(group: pd.DataFrame) -> pd.Series:
    counts = group.set_index("ts").index.to_series().rolling("1h").count() - 1
    return pd.Series(counts.to_numpy(), index=group.index)


tx["txns_last_hour"] = g.apply(_count_in_last_hour)

tx["merchant_seen_before"] = (
    tx.groupby(["account_id", "merchant_id"]).cumcount()
)
tx["is_new_merchant_for_card"] = (tx["merchant_seen_before"] == 0).astype(int)
tx["is_foreign"] = (tx.country != "KW").astype(int)
tx["is_online"] = (tx.channel == "online").astype(int)
tx["is_atm"] = (tx.channel == "atm").astype(int)
tx["has_device"] = (tx.device_id.fillna("") != "").astype(int)

# device reuse across OTHER cards, strictly before this transaction's time (no look-ahead)
device_seen = {}
reused_flags = np.zeros(len(tx), dtype=int)
for i, row in enumerate(tx.itertuples(index=False)):
    dev = row.device_id
    if isinstance(dev, str) and dev:
        prior_accounts = device_seen.get(dev)
        if prior_accounts and (prior_accounts - {row.account_id}):
            reused_flags[i] = 1
        device_seen.setdefault(dev, set()).add(row.account_id)
tx["device_on_other_card_before"] = reused_flags

FEATURE_COLS_FRAUD = [
    "amount_kwd", "n_prev", "amount_z", "seconds_since_prev", "txns_last_hour",
    "is_new_merchant_for_card", "is_foreign", "is_online", "is_atm", "has_device",
    "device_on_other_card_before",
]
tx[FEATURE_COLS_FRAUD] = tx[FEATURE_COLS_FRAUD].fillna(-1)

labels = kit.read(DATA, "fraud_train_labels")
d = tx.merge(labels, on="txn_id")
ftrain, fcheck = d[d.ts < "2026-03-01"], d[d.ts >= "2026-03-01"]
print(len(ftrain), "train rows,", len(fcheck), "check rows,", ftrain.is_fraud.sum(), "train frauds")

model_fraud = HistGradientBoostingClassifier(
    max_depth=4, max_iter=120, l2_regularization=1.0, min_samples_leaf=25, random_state=0
)  # a bit of regularization matters here: fraud is a very rare event (few hundred positives),
   # and an unregularized model can overfit train-period idiosyncrasies and generalize badly
model_fraud.fit(ftrain[FEATURE_COLS_FRAUD], ftrain.is_fraud)
model_fraud.feature_name_ = FEATURE_COLS_FRAUD

pf = model_fraud.predict_proba(fcheck[FEATURE_COLS_FRAUD])[:, 1]
fcheck = fcheck.assign(value=pf * fcheck.amount_kwd)
K = int(0.005 * len(fcheck))
top = fcheck.nlargest(K, "value")
net = top.amount_kwd[top.is_fraud == 1].sum() - 2 * K
best = fcheck.amount_kwd[fcheck.is_fraud == 1].nlargest(K).sum() - 2 * K
print(f"local fraud score: {net / best:.3f}" if best > 0 else "local fraud score: n/a (no frauds in check set)")

v = pf * fcheck.amount_kwd
pd.DataFrame({"txn_id": fcheck.txn_id, "p_fraud": v / (v + 1)}).to_csv(
    kit.work_dir() / "val_fraud.csv", index=False
)

model_fraud.fit(d[FEATURE_COLS_FRAUD], d.is_fraud)

test = kit.read(DATA, "fraud_test_ids").merge(tx, on="txn_id", how="left")
value = model_fraud.predict_proba(test[FEATURE_COLS_FRAUD])[:, 1] * test.amount_kwd
pd.DataFrame({"txn_id": test.txn_id, "p_fraud": value / (value + 1)}).to_csv(
    kit.work_dir() / "fraud_submission.csv", index=False
)
print(f"Wrote {len(test)} rows to work/fraud_submission.csv")

joblib.dump(model_fraud, KIT_ROOT / "handover" / "models" / "fraud.joblib")
print("Saved handover/models/fraud.joblib")

print()
print("Next steps:")
print("  python tools/local_score.py credit work/val_credit.csv")
print("  python tools/local_score.py fraud  work/val_fraud.csv")
print("  python tools/validate_submission.py work/credit_submission.csv")
print("  python tools/validate_submission.py work/fraud_submission.csv")
