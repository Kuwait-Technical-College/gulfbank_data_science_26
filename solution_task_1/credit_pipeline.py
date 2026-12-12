"""Credit early-warning pipeline: features, model settings and prediction.
Written by credit_early_warning_solution.ipynb (the notebook and predict_credit.py both use this file).

Every feature at month-end `s` is computed from rows with month_end <= s only. The code makes this true by
construction: each feature is a backward-looking window (rolling / shift / cumulative) over a month-by-account grid,
and the notebook proves it with a test (delete every later row, rebuild, nothing may change).
"""
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, VotingClassifier

# Which columns belong to which idea (the notebook drops one group at a time to see what it is worth)
CREDIT_FEATURE_GROUPS = {
    "A_lateness": ["dpd_now", "dpd_max_6m", "dpd_6m_ago", "n_late_months_6m", "dpd_1m_ago", "dpd_2m_ago", "dpd_3m_ago", "dpd_mean_6m"],
    "B_payment": ["pay_ratio_now", "pay_ratio_mean_3m", "n_short_months_6m", "shortfall_now",
                  "pay_ratio_min_6m", "pay_ratio_mean_6m", "shortfall_sum_3m", "unpaid_months_6m"],
    "C_exposure": ["balance", "limit", "utilisation", "spend_mean_3m", "due_to_balance", "spend_to_limit"],
    "D_product": ["is_card", "is_consumer_loan", "annual_rate", "months_to_maturity"],
    "E_cashflow": ["salary_ratio", "cash_ratio", "debit_spend_ratio", "debit_count_ratio", "cust_balance_ratio",
                   "sal_ratio_3m", "sal_zero_6m", "sal_min_ratio_6m", "cash_ratio_3m", "cash_max_ratio_6m", "cash_to_sal",
                   "bal_to_sal", "bal_neg_6m", "bal_min_ratio_3m", "dsp_to_sal", "dcnt_ratio_3m"],
    "F_cross_account": ["cust_n_accounts", "cust_other_accounts_late", "cust_balance_share"],
    "G_trends": ["dpd_change_3m", "balance_growth_3m", "spend_accel", "cured_before", "months_since_late", "n_late_months_12m",
                 "balance_growth_6m", "util_change_3m"],
    "H_history": ["months_of_history", "account_age_months"],
    "I_affordability": ["debt_service", "limit_to_sal", "bal_to_annual_sal"],
    "J_roll": ["dpd_change_1m", "dpd_max_12m", "late_streak", "short_streak", "paid_to_balance", "due_growth_3m",
               "shortfall_to_due_3m", "shortfall_to_sal", "due_to_sal"],
    "K_customer": ["cust_max_dpd", "cust_other_dpd_sum", "cust_other_short", "cust_due_to_sal", "cust_debt_to_sal", "cover_months"],
    "L_flow": ["sal_cv_6m", "net_flow_to_sal", "net_flow_to_sal_3m", "cbal_change_3m", "sal_low_streak"],
}
CREDIT_FEATURES = [c for cols in CREDIT_FEATURE_GROUPS.values() for c in cols]

# Depth 5 with 500 trees at a gentle rate, each split looking at a random half of the features. Three such models that
# differ only in their random seed are averaged: on three honest folds this scored 0.654 against 0.650 for one model
# with 300 trees on the first 58 features (within the noise of about 0.011, but never worse on any fold).
CREDIT_MODEL_PARAMS = dict(
    max_depth=5, learning_rate=0.05, max_iter=500, min_samples_leaf=40, l2_regularization=1.0, max_features=0.5,
    early_stopping=False,      # sklearn silently turns early stopping ON above 10,000 rows: that makes runs differ
    random_state=0,
)
CREDIT_MODEL_SEEDS = (0, 1, 2)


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

    # ---- E2. more cash-flow signals: the last three months against the six before, months without a salary, an
    # overdrawn current account, and spending next to the usual salary ----------------------------------------------
    def cgrid(col):
        return _grid(cm, "month_end", "customer_id", col, months).reindex(columns=cust_ids)

    SAL, CASH, DSP, DCNT, CBAL = (cgrid(c) for c in ["salary_credit", "cash_withdrawn", "debit_spend", "debit_count", "end_balance"])

    def recent_vs_prior(G):                            # mean of the last 3 months / mean of the 6 months before them
        prior = G.shift(3).rolling(6, min_periods=2).mean()
        return (G.rolling(3, min_periods=1).mean() / prior.where(prior > 0)).clip(upper=5)

    sal6 = SAL.rolling(6, min_periods=2).mean()
    sal6 = sal6.where(sal6 > 0)                        # the usual salary (mean of the last six months); 0 means unknown
    f["sal_ratio_3m"] = to_accounts(recent_vs_prior(SAL))
    f["sal_zero_6m"] = to_accounts((SAL <= 0).astype(float).where(SAL.notna()).rolling(6, min_periods=1).sum())
    f["sal_min_ratio_6m"] = to_accounts(vs_prior("salary_credit").rolling(6, min_periods=1).min())
    f["cash_ratio_3m"] = to_accounts(recent_vs_prior(CASH))
    f["cash_max_ratio_6m"] = to_accounts(vs_prior("cash_withdrawn").rolling(6, min_periods=1).max())
    f["cash_to_sal"] = to_accounts((CASH / sal6).clip(upper=5))
    f["bal_to_sal"] = to_accounts((CBAL / sal6).clip(-5, 20))
    f["bal_neg_6m"] = to_accounts((CBAL < 0).astype(float).where(CBAL.notna()).rolling(6, min_periods=1).sum())
    f["bal_min_ratio_3m"] = to_accounts(vs_prior("end_balance").rolling(3, min_periods=1).min())
    f["dsp_to_sal"] = to_accounts((DSP / sal6).clip(upper=5))
    f["dcnt_ratio_3m"] = to_accounts(recent_vs_prior(DCNT))

    # ---- I. affordability: the account next to the customer's usual salary (taken from customer_months) -----------
    sal_acc = to_accounts(sal6)
    f["debt_service"] = (DPD * 0 + info["installment"].astype(float).to_numpy()) / sal_acc
    f["limit_to_sal"] = f["limit"] / sal_acc
    f["bal_to_annual_sal"] = BAL / (sal_acc * 12)

    # ---- A2/B2/C2. a closer look at the account itself (all backward-looking) --------------------------------------
    f["dpd_1m_ago"], f["dpd_2m_ago"], f["dpd_3m_ago"] = DPD.shift(1), DPD.shift(2), DPD.shift(3)
    f["dpd_mean_6m"] = DPD.rolling(6, min_periods=1).mean()
    f["pay_ratio_min_6m"] = ratio.rolling(6, min_periods=1).min()
    f["pay_ratio_mean_6m"] = ratio.rolling(6, min_periods=1).mean()
    f["shortfall_sum_3m"] = (DUE - PAID).clip(lower=0).rolling(3, min_periods=1).sum()
    f["unpaid_months_6m"] = ((PAID <= 0) & (DUE > 0)).astype(float).where(DUE.notna()).rolling(6, min_periods=1).sum()
    f["balance_growth_6m"] = BAL / BAL.shift(6).where(lambda x: x > 0) - 1
    f["util_change_3m"] = (BAL - BAL.shift(3)) / limit
    f["due_to_balance"] = DUE / BAL.where(BAL > 0)
    f["spend_to_limit"] = SPEND / limit
    f["months_to_maturity"] = (DPD * 0 + info["tenor_months"].astype(float).to_numpy()) - f["account_age_months"]

    # ---- J. roll rates and streaks: is the account getting worse this month, and for how many months in a row? ------
    def streak(flag):                                  # length of the current run of 1s (a missing month breaks the run)
        a = flag.fillna(0).to_numpy()
        out = np.zeros_like(a)
        for i in range(a.shape[0]):
            out[i] = (out[i - 1] + 1) * a[i] if i else a[i]
        return pd.DataFrame(out, index=flag.index, columns=flag.columns).where(flag.notna())

    shortfall = (DUE - PAID).clip(lower=0)
    f["dpd_change_1m"] = DPD - DPD.shift(1)
    f["dpd_max_12m"] = DPD.rolling(12, min_periods=1).max()
    f["late_streak"] = streak(late)
    f["short_streak"] = streak(short)
    f["paid_to_balance"] = (PAID / BAL.where(BAL > 0)).clip(upper=2)
    f["due_growth_3m"] = DUE / DUE.shift(3).where(lambda x: x > 0) - 1
    f["shortfall_to_due_3m"] = shortfall.rolling(3, min_periods=1).sum() / DUE.rolling(3, min_periods=1).sum().where(lambda x: x > 0)
    f["shortfall_to_sal"] = shortfall / sal_acc
    f["due_to_sal"] = DUE / sal_acc

    # ---- L. the customer's money flow: how steady is the salary, and is more going out than coming in? -------------
    net = (SAL - DSP - CASH) / sal6
    f["sal_cv_6m"] = to_accounts(SAL.rolling(6, min_periods=3).std() / sal6)
    f["net_flow_to_sal"] = to_accounts(net.clip(-5, 5))
    f["net_flow_to_sal_3m"] = to_accounts(net.rolling(3, min_periods=1).mean().clip(-5, 5))
    f["cbal_change_3m"] = to_accounts(((CBAL - CBAL.shift(3)) / sal6).clip(-10, 10))
    f["sal_low_streak"] = to_accounts(streak((SAL < 0.8 * SAL.shift(1).rolling(6, min_periods=2).mean()).astype(float).where(SAL.notna())))
    f["_sal"], f["_cbal"] = sal_acc, to_accounts(CBAL)   # helpers for the customer totals below (not features)

    # ---- F. the customer's other accounts (same month only, so no future) -------------------------------------
    cu = am.merge(acc[["customer_id"]], left_on="account_id", right_index=True, how="left")
    cu["is_late"] = (cu["dpd"] > 0).astype(float)
    cu["n_acc"] = 1.0
    by = cu.groupby(["customer_id", "month_end"])
    cu["cust_n_accounts"] = by["n_acc"].transform("sum")
    cu["cust_other_accounts_late"] = by["is_late"].transform("sum") - cu["is_late"]
    cu["cust_balance_share"] = cu["balance"] / by["balance"].transform("sum").where(lambda x: x > 0)
    # K. the customer as a whole: the worst account, the others' lateness and short payments, total dues
    cu["is_short"] = (cu["paid"] < cu["due"] * 0.999).astype(float)
    cu["cust_max_dpd"] = by["dpd"].transform("max")
    cu["cust_other_dpd_sum"] = by["dpd"].transform("sum") - cu["dpd"]
    cu["cust_other_short"] = cu.groupby(["customer_id", "month_end"])["is_short"].transform("sum") - cu["is_short"]
    cu["cust_total_due"] = by["due"].transform("sum")
    cu["cust_total_bal"] = by["balance"].transform("sum")
    cust_cols = cu[["account_id", "month_end", "cust_n_accounts", "cust_other_accounts_late", "cust_balance_share",
                    "cust_max_dpd", "cust_other_dpd_sum", "cust_other_short", "cust_total_due", "cust_total_bal"]]

    # ---- long form: one row per account-month, values looked up from the grids --------------------------------
    out = am[["account_id", "month_end"]].copy()
    mpos = months.get_indexer(out["month_end"])
    apos = pd.Index(ids).get_indexer(out["account_id"])
    for name, G in f.items():
        out[name] = G.to_numpy()[mpos, apos]
    out = out.merge(cust_cols, on=["account_id", "month_end"], how="left")
    out["cust_due_to_sal"] = out["cust_total_due"] / out["_sal"]
    out["cust_debt_to_sal"] = out["cust_total_bal"] / (out["_sal"] * 12)
    out["cover_months"] = (out["_cbal"] / out["cust_total_due"].where(out["cust_total_due"] > 0)).clip(-20, 50)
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
    """The model we ship: the average of the predicted probabilities of three boosted-tree models (one per seed)."""
    params = {**CREDIT_MODEL_PARAMS, **overrides}
    try:
        HistGradientBoostingClassifier(max_features=0.5)
    except TypeError:                                  # scikit-learn older than 1.4 has no feature sampling
        params.pop("max_features", None)
    models = [(f"seed{seed}", HistGradientBoostingClassifier(**{**params, "random_state": seed})) for seed in CREDIT_MODEL_SEEDS]
    return VotingClassifier(models, voting="soft")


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
