"""Credit early-warning pipeline: features, model settings and prediction.
Written by credit_early_warning_solution.ipynb (the notebook and predict_credit.py both use this file).

Every feature at month-end `s` is computed from rows with month_end <= s only. The code makes this true by
construction: each feature is a backward-looking window (rolling / shift / cumulative) over a month-by-account grid,
and the notebook proves it with a test (delete every later row, rebuild, nothing may change).
"""
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier

# Which columns belong to which idea (the notebook drops one group at a time to see what it is worth)
CREDIT_FEATURE_GROUPS = {
    "A_lateness": ["dpd_now", "dpd_max_6m", "dpd_6m_ago", "n_late_months_6m"],
    "B_payment": ["pay_ratio_now", "pay_ratio_mean_3m", "n_short_months_6m", "shortfall_now"],
    "C_exposure": ["balance", "limit", "utilisation", "spend_mean_3m"],
    "D_product": ["is_card", "is_consumer_loan", "annual_rate"],
    "E_cashflow": ["salary_ratio", "cash_ratio", "debit_spend_ratio", "debit_count_ratio", "cust_balance_ratio"],
    "F_cross_account": ["cust_n_accounts", "cust_other_accounts_late", "cust_balance_share"],
    "G_trends": ["dpd_change_3m", "balance_growth_3m", "spend_accel", "cured_before", "months_since_late", "n_late_months_12m"],
    "H_history": ["months_of_history", "account_age_months"],
}
CREDIT_FEATURES = [c for cols in CREDIT_FEATURE_GROUPS.values() for c in cols]

CREDIT_MODEL_PARAMS = dict(
    max_depth=3, learning_rate=0.06, max_iter=100, min_samples_leaf=40, l2_regularization=1.0,
    early_stopping=False,      # sklearn silently turns early stopping ON above 10,000 rows: that makes runs differ
    random_state=0,
)


def load_credit_tables(data_dir):
    """Read the tables credit needs. Prefers CSV (what the organisers' workspace has), falls back to parquet."""
    data_dir = Path(data_dir)
    out = {}
    for name in ["account_months", "accounts", "customer_months", "credit_test_accounts"]:
        csv, pq = data_dir / f"{name}.csv", data_dir / f"{name}.parquet"
        if csv.exists() or pq.exists():
            out[name] = pd.read_csv(csv) if csv.exists() else pd.read_parquet(pq)
    for name in ["account_months", "customer_months"]:
        out[name]["month_end"] = pd.to_datetime(out[name]["month_end"])
    out["accounts"]["open_date"] = pd.to_datetime(out["accounts"]["open_date"])
    return out


def _grid(df, row_col, col_col, values, months):
    """Long table -> wide grid: one ROW per month-end, one COLUMN per account (or customer). Missing = NaN.
    A wide grid makes 'the last 6 months' a simple rolling window, and a missing month cannot shift the window."""
    g = df.pivot_table(index=col_col, columns=row_col, values=values, aggfunc="last")
    return g.T.reindex(months).astype(float)


def build_panel(am, cm, acc):
    """Features for EVERY (account, month-end) that exists, using only that month and earlier ones.
    Returns one row per account-month: account_id, month_end, then CREDIT_FEATURES."""
    am = am.sort_values(["account_id", "month_end"]).reset_index(drop=True)
    months = pd.date_range(am["month_end"].min(), am["month_end"].max(), freq="ME")
    if not set(am["month_end"]).issubset(set(months)):
        raise ValueError("month_end values are not calendar month-ends; check the data")

    acc = acc.drop_duplicates("account_id").set_index("account_id")
    ids = list(pd.Index(am["account_id"].unique()))
    info = acc.reindex(ids)

    # ---- the account grids (rows = months, columns = accounts) -------------------------------------------------
    DPD, BAL, DUE, PAID, SPEND = (_grid(am, "month_end", "account_id", c, months).reindex(columns=ids)
                                  for c in ["dpd", "balance", "due", "paid", "spend"])

    f = {}
    # A. lateness (the backbone)
    f["dpd_now"] = DPD
    f["dpd_max_6m"] = DPD.rolling(6, min_periods=1).max()
    f["dpd_6m_ago"] = DPD.shift(6)
    late = (DPD > 0).astype(float).where(DPD.notna())
    f["n_late_months_6m"] = late.rolling(6, min_periods=1).sum()
    f["n_late_months_12m"] = late.rolling(12, min_periods=1).sum()

    # B. payment behaviour (paid / due; due of 0 means nothing was asked, so the ratio is unknown)
    ratio = (PAID / DUE.where(DUE > 0)).clip(upper=2)
    short = (PAID < DUE * 0.999).astype(float).where(DUE.notna() & (DUE > 0))
    f["pay_ratio_now"] = ratio
    f["pay_ratio_mean_3m"] = ratio.rolling(3, min_periods=1).mean()
    f["n_short_months_6m"] = short.rolling(6, min_periods=1).sum()
    f["shortfall_now"] = (DUE - PAID).clip(lower=0)

    # C. exposure (card `spend` is blank for loans; that is real missing data, left as NaN)
    limit = info["principal_or_limit"].to_numpy(dtype=float)
    f["balance"] = BAL
    f["limit"] = DPD * 0 + limit                      # same shape as the grid; constant per account
    f["utilisation"] = BAL / f["limit"].where(f["limit"] > 0)
    f["spend_mean_3m"] = SPEND.rolling(3, min_periods=1).mean()
    f["spend_accel"] = SPEND / SPEND.rolling(6, min_periods=1).mean().where(lambda x: x > 0)

    # G. trends
    f["dpd_change_3m"] = DPD - DPD.shift(3)
    f["balance_growth_3m"] = BAL / BAL.shift(3).where(lambda x: x > 0) - 1
    ever_late_before = (DPD.shift(1) > 0).astype(float).cummax()
    f["cured_before"] = (ever_late_before.eq(1) & DPD.eq(0)).astype(float).where(DPD.notna())
    idx = pd.DataFrame(np.arange(len(months), dtype=float)[:, None] * np.ones((1, len(ids))), index=months, columns=ids)
    last_late_idx = idx.where(DPD > 0).ffill()        # month number of the most recent late month (up to now)
    f["months_since_late"] = idx - last_late_idx

    # D. product, H. history
    f["is_card"] = DPD * 0 + (info["product"] == "credit_card").to_numpy(dtype=float)
    f["is_consumer_loan"] = DPD * 0 + (info["product"] == "consumer_loan").to_numpy(dtype=float)
    f["annual_rate"] = DPD * 0 + info["annual_rate"].to_numpy(dtype=float)
    f["months_of_history"] = DPD.notna().cumsum().where(DPD.notna())
    opened = pd.to_datetime(info["open_date"])      # a string in the raw files
    age = ((pd.Series(months.year * 12 + months.month, index=months).to_numpy()[:, None])
           - (opened.dt.year * 12 + opened.dt.month).to_numpy(dtype=float)[None, :])
    f["account_age_months"] = pd.DataFrame(age, index=months, columns=ids)

    # ---- E. customer cash-flow: "this month versus the previous six" (customer grids) -------------------------
    cm = cm.sort_values(["customer_id", "month_end"])
    cust_ids = list(pd.Index(info["customer_id"].dropna().unique()))
    cust_of = pd.Series(info["customer_id"].to_numpy(), index=ids)

    def vs_prior(col):
        G = _grid(cm, "month_end", "customer_id", col, months).reindex(columns=cust_ids)
        prior = G.shift(1).rolling(6, min_periods=2).mean()
        return (G / prior.where(prior > 0)).clip(upper=5)

    def to_accounts(G):                                # copy each customer's column onto that customer's accounts
        return G.reindex(columns=cust_of.to_numpy()).set_axis(ids, axis=1)

    f["salary_ratio"] = to_accounts(vs_prior("salary_credit"))
    f["cash_ratio"] = to_accounts(vs_prior("cash_withdrawn"))
    f["debit_spend_ratio"] = to_accounts(vs_prior("debit_spend"))
    f["debit_count_ratio"] = to_accounts(vs_prior("debit_count"))
    f["cust_balance_ratio"] = to_accounts(vs_prior("end_balance"))

    # ---- F. the customer's other accounts (same month only, so no future) -------------------------------------
    cu = am.merge(acc[["customer_id"]], left_on="account_id", right_index=True, how="left")
    cu["is_late"] = (cu["dpd"] > 0).astype(float)
    cu["n_acc"] = 1.0
    by = cu.groupby(["customer_id", "month_end"])
    cu["cust_n_accounts"] = by["n_acc"].transform("sum")
    cu["cust_other_accounts_late"] = by["is_late"].transform("sum") - cu["is_late"]
    cu["cust_balance_share"] = cu["balance"] / by["balance"].transform("sum").where(lambda x: x > 0)
    cust_cols = cu[["account_id", "month_end", "cust_n_accounts", "cust_other_accounts_late", "cust_balance_share"]]

    # ---- long form: one row per account-month, values looked up from the grids --------------------------------
    out = am[["account_id", "month_end"]].copy()
    mpos = months.get_indexer(out["month_end"])
    apos = pd.Index(ids).get_indexer(out["account_id"])
    for name, G in f.items():
        out[name] = G.to_numpy()[mpos, apos]
    out = out.merge(cust_cols, on=["account_id", "month_end"], how="left")
    return out[["account_id", "month_end"] + CREDIT_FEATURES]


def features_at(panel, snap):
    """The rows of the panel that belong to one month-end (the 'snapshot')."""
    return panel[panel["month_end"] == pd.Timestamp(snap)].reset_index(drop=True)


def training_table(panel, labels):
    """Attach labels (kit.credit_labels output) to the panel rows of the same snapshot and account."""
    lab = labels.copy()
    lab["month_end"] = pd.to_datetime(lab["snapshot"])
    return lab.merge(panel, on=["account_id", "month_end"], how="left")


def make_credit_model(**overrides):
    return HistGradientBoostingClassifier(**{**CREDIT_MODEL_PARAMS, **overrides})


def make_credit_submission(tables, model, features=None):
    """Score the accounts in credit_test_accounts at the LAST month-end of the data. Never trains."""
    am, acc, cm = tables["account_months"], tables["accounts"], tables["customer_months"]
    snap = am["month_end"].max()                       # no hard-coded dates: works on any portfolio
    panel = features_at(build_panel(am, cm, acc), snap)
    test = tables["credit_test_accounts"][["account_id"]].merge(panel, on="account_id", how="left")
    cols = list(features if features is not None else getattr(model, "feature_names_in_", CREDIT_FEATURES))
    p = np.clip(model.predict_proba(test[cols])[:, 1], 0.0, 1.0)
    if np.isnan(p).any():
        raise ValueError("NaN probabilities: check the features of the test accounts")
    return pd.DataFrame({"account_id": test["account_id"], "p_default": p})
