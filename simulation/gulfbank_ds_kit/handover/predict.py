"""Our final code. The organizers run:  python predict.py DATA_DIR OUT_DIR

It LOADS the two saved models from models/ (next to this file) and writes OUT_DIR/credit_submission.csv and
OUT_DIR/fraud_submission.csv. It never trains, uses only the files in DATA_DIR, and uses IDs only to join tables and to
group a card's or an account's own history (never as model inputs).

Part 1 is the credit pipeline (Task 1), Part 2 the fraud pipeline (Task 2). Both are the tested pipeline code from our
notebooks, unchanged. Fraud features look only at strictly earlier transactions, and each payment's score is computed
from that payment's own row (no ranking or rescaling across the file).
"""
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, IsolationForest, VotingClassifier

HERE = Path(__file__).resolve().parent  # the handover folder; models/ is next to this file


# #####################################################################################################
# PART 1: CREDIT EARLY WARNING (Task 1)
# #####################################################################################################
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


# #####################################################################################################
# PART 2: FRAUD TRIAGE (Task 2)
# #####################################################################################################
_BIG = 2**32   # lets us pack (group, time) into one sortable number; larger than any time in seconds we use


def to_seconds(ts):
    """Timestamps -> whole seconds since 2000-01-01 (plain integers are easy to search and compare)."""
    return (pd.to_datetime(ts) - pd.Timestamp("2000-01-01")).dt.total_seconds().astype("int64").to_numpy()


def window_stats(group, t, window=None, values=None):
    """For EVERY row, look at the other rows of the SAME group whose time is STRICTLY EARLIER (and, if
    `window` is given, no more than `window` seconds earlier). Return their count and the sum of each array
    in `values` (a dict name -> array), plus the seconds since the previous earlier row (`_prev_gap`).

    Rows with the same timestamp are never each other's 'past', so no tie-break on txn_id or row order is
    needed -- the result cannot depend on either (the shuffle test proves it)."""
    group = np.asarray(group, dtype="int64")
    t = np.asarray(t, dtype="int64")
    order = np.lexsort((t, group))                        # sort by group, then by time
    g, ts_s = group[order], t[order]
    key = g * _BIG + ts_s                                 # one sorted number per row: (group, time)
    hi = np.searchsorted(key, key, side="left")           # first row with time >= mine, so rows before it are earlier
    start = np.searchsorted(key, g * _BIG, side="left")   # first row of my group
    if window is None:
        lo = start                                        # no window: everything earlier in the group
    else:
        lo = np.searchsorted(key, g * _BIG + np.maximum(ts_s - window, 0), side="left")
    count = hi - lo                                       # earlier rows of my group inside the window
    out = {"count": count}
    for name, v in (values or {}).items():
        v = np.asarray(v, dtype="float64")[order]
        csum = pd.Series(v).groupby(g).cumsum().to_numpy()   # running total INSIDE each group (keeps numbers small)
        last = np.where(count > 0, csum[np.maximum(hi - 1, 0)], 0.0)
        before = np.where((count > 0) & (lo > start), csum[np.maximum(lo - 1, 0)], 0.0)
        out[name] = last - before                         # sum over exactly the rows in the window
    out["_prev_gap"] = np.where(hi > start, ts_s - ts_s[np.maximum(hi - 1, 0)], np.nan)
    inv = np.empty_like(order)
    inv[order] = np.arange(len(order))                    # put the answers back in the ORIGINAL row order
    return {k: np.asarray(x)[inv] for k, x in out.items()}


def other_cards_seen_before(device, account, t):
    """For rows that have a device: how many OTHER cards used this same device strictly earlier?
    A shared device across many cards is a classic fraud-ring signal.
    Method: first time each card used the device -> running total per device -> merge_asof (strictly before now)."""
    d = pd.DataFrame({"device": device, "account": account, "t": t}).reset_index(drop=True)
    pairs = d.groupby(["device", "account"], as_index=False)["t"].min().rename(columns={"t": "first_t"})
    per = pairs.groupby(["device", "first_t"]).size().rename("n").reset_index().sort_values("first_t")
    per["cum"] = per.groupby("device")["n"].cumsum()
    left = d.reset_index().sort_values("t")
    asof = pd.merge_asof(left, per[["device", "first_t", "cum"]], left_on="t", right_on="first_t",
                         by="device", allow_exact_matches=False, direction="backward").sort_values("index")
    own_first = d.merge(pairs, on=["device", "account"], how="left")["first_t"].to_numpy()
    own_before = (own_first < d["t"].to_numpy()).astype(int)    # did THIS card already use it earlier?
    return asof["cum"].fillna(0).to_numpy() - own_before


# =====================================================================================================
# FEATURES
# =====================================================================================================
# A FIXED list of merchant categories, so training and prediction always produce the same columns.
# These are the 24 categories in merchants.csv (Phase 1 prints them; the notebook asserts that none is missing).
CATEGORIES = ["atm", "cafe", "charity", "clothing", "crypto", "department_store", "education", "electronics_online",
              "electronics_store", "food_delivery", "fuel", "furniture", "gaming", "gift_cards", "grocery", "hotel",
              "jewelry", "marketplace", "pharmacy", "restaurant", "ride_hailing", "streaming", "telecom", "travel_online"]
TINY_KWD = 5.0               # a "tiny" payment (card testing). It is roughly the 10th percentile of amounts (Phase 1)
BASE_FEATURES = [
    "amount_kwd", "amt_ratio_mean", "amt_z_log", "amt_to_limit", "amt_to_salary",                      # A
    "amt_vs_segment", "amt_vs_category",                                                               # A2 (peer baselines)
    "n_10m", "n_1h", "n_24h", "sum_1h", "sum_24h", "secs_since_prev", "n_tiny_1h",                     # B
    "n_6h", "n_tiny_24h", "n_new_merch_24h", "n_other_country_24h", "cp_other_country_12h",            # B2 (the card's last day)
    "country_share", "cp_country_share", "country_age_h", "channel_share", "category_share",           # C4 (is this usual for the card?)
    "n_clock_7d", "n_clock_other_35d", "n_clock_same_merch",                                           # B3 (clockwork timing)
    "dev_age_h", "n_dev_24h", "dev_n_prev",                                                            # C3 (this device on this card)
    "new_merchant_ever", "new_merchant_60d", "new_country_60d", "new_device_60d", "has_device",        # C
    "n_same_merch_amt",                                                                                # C2 (repeat payment)
    "device_other_cards", "merch_n_1h", "merch_n_24h",                                                 # D
    "hour", "is_night", "weekday", "is_online", "is_atm", "is_contactless",                            # E
]


# Computed (so the rules can use them) but NOT given to the model. Tiny payments are rare (about 1% of normal payments,
# 11% of frauds) and card testing is a pattern the model could under-weight, so a plain rule (three or more in an
# hour, 47% precision on the validation months) handles it. Re-test on the real data whether the model should get it.
RULE_ONLY = ["n_tiny_1h"]


def get_features():
    """Every column build_features produces (the rules may use all of them)."""
    return BASE_FEATURES + ["cat_" + c for c in CATEGORIES]


def model_features():
    """The columns the MODEL is trained on."""
    return [c for c in get_features() if c not in RULE_ONLY]


def build_features(tx, merchants, accounts, customers):
    """Raw tables in -> one row of features per transaction out (indexed by txn_id).
    EVERY feature looks only at strictly earlier rows. The row order of `tx` does not matter."""
    df = tx.copy()
    df["ts"] = pd.to_datetime(df["ts"])
    # Join the extra information we need: the shop's category, the card's limit, the customer's salary
    df = df.merge(merchants[["merchant_id", "category"]], on="merchant_id", how="left")
    df = df.merge(accounts[["account_id", "customer_id", "principal_or_limit"]], on="account_id", how="left")
    df = df.merge(customers[["customer_id", "monthly_salary", "segment"]], on="customer_id", how="left")

    t = to_seconds(df["ts"])
    amount = df["amount_kwd"].to_numpy(dtype="float64")
    lamt = np.log1p(amount)                                # log amounts are far easier to compare than raw ones
    card = pd.factorize(df["account_id"])[0]               # an integer id per card (used only for GROUPING)
    DAY = 86400

    # --- A. amount vs this card's own history ---------------------------------------------------------
    hist = window_stats(card, t, None, {"amt": amount, "lamt": lamt, "lamt2": lamt ** 2})
    n = hist["count"].astype(float)
    n_safe = np.where(n > 0, n, np.nan)                    # a card's first payment has no history -> missing
    mean_amt = hist["amt"] / n_safe
    mean_l = hist["lamt"] / n_safe
    var_l = np.clip(hist["lamt2"] / n_safe - mean_l ** 2, 0, None)
    f = pd.DataFrame(index=df["txn_id"].to_numpy())
    f["amount_kwd"] = amount
    f["amt_ratio_mean"] = amount / mean_amt                # 3.0 means "three times this card's usual payment"
    # z-score of the log amount; the floor on the spread stops one odd payment on a short history from exploding
    f["amt_z_log"] = np.where(n >= 3, (lamt - mean_l) / np.maximum(np.sqrt(var_l), 0.25), np.nan)
    f["amt_to_limit"] = amount / df["principal_or_limit"].to_numpy()
    f["amt_to_salary"] = amount / df["monthly_salary"].to_numpy()

    # --- A2. peer baselines: how does this payment compare with what OTHER cards of the same customer segment,
    # or at the same kind of shop, paid EARLIER? This helps new cards that have almost no history of their own.
    # We use the log-amount difference (relative, so it survives a change of amount scale) and never the raw
    # segment label, because the new portfolio has a different segment mix.
    for name, key in (("amt_vs_segment", df["segment"].astype(str)), ("amt_vs_category", df["category"].astype(str))):
        peers = window_stats(pd.factorize(key)[0], t, None, {"lamt": lamt})
        f[name] = lamt - peers["lamt"] / np.where(peers["count"] > 0, peers["count"], np.nan)

    # --- B. velocity: how busy has this card been just before now? ------------------------------------
    f["n_10m"] = window_stats(card, t, 600)["count"]
    w1 = window_stats(card, t, 3600, {"amt": amount})
    w24 = window_stats(card, t, DAY, {"amt": amount})
    f["n_1h"], f["sum_1h"] = w1["count"], w1["amt"]
    f["n_24h"], f["sum_24h"] = w24["count"], w24["amt"]
    f["secs_since_prev"] = hist["_prev_gap"]
    # card testing: fraudsters often try a few tiny payments first to see if the card works
    tiny = (amount < TINY_KWD).astype(float)
    f["n_tiny_1h"] = window_stats(card, t, 3600, {"tiny": tiny})["tiny"]
    # The test-then-spend pattern takes hours, not minutes: a few tiny payments, then the big ones later the same day
    f["n_tiny_24h"] = window_stats(card, t, DAY, {"tiny": tiny})["tiny"]
    f["n_6h"] = window_stats(card, t, 6 * 3600)["count"]

    # --- C. novelty: first time at this shop / country / device? (windowed = stable over time) --------
    pair = pd.factorize(df["account_id"].astype(str) + "|" + df["merchant_id"].astype(str))[0]
    f["new_merchant_ever"] = (window_stats(pair, t, None)["count"] == 0).astype(int)      # kept for comparison only
    f["new_merchant_60d"] = (window_stats(pair, t, 60 * DAY)["count"] == 0).astype(int)
    cpair = pd.factorize(df["account_id"].astype(str) + "|" + df["country"].astype(str))[0]
    f["new_country_60d"] = (window_stats(cpair, t, 60 * DAY)["count"] == 0).astype(int)
    # How unsettled was the card's last day? New shops visited, and payments made in a DIFFERENT country than this one
    f["n_new_merch_24h"] = window_stats(card, t, DAY, {"nm": f["new_merchant_60d"].to_numpy()})["nm"]
    f["n_other_country_24h"] = f["n_24h"].to_numpy() - window_stats(cpair, t, DAY)["count"]
    # "Impossible travel": the physical card was used in another country less than 12 hours before this card-present payment
    present = (df["channel"] != "online").to_numpy().astype(float)
    f["cp_other_country_12h"] = present * (window_stats(card, t, 12 * 3600, {"cp": present})["cp"]
                                           - window_stats(cpair, t, 12 * 3600, {"cp": present})["cp"])
    # --- C4. is this usual FOR THIS CARD? Share of the card's earlier payments in this country / channel / kind of shop
    # (0 = never before). For card-present payments: the share of earlier card-present payments in this country, so a
    # card that has only ever been used physically at home stands out the first time it is swiped abroad.
    c_all = window_stats(cpair, t, None, {"cp": present})
    card_cp = window_stats(card, t, None, {"cp": present})["cp"]
    f["country_share"] = c_all["count"] / n_safe
    f["cp_country_share"] = np.where(present > 0, c_all["cp"] / np.where(card_cp > 0, card_cp, np.nan), np.nan)
    f["country_age_h"] = (t - pd.Series(t).groupby(cpair).transform("min").to_numpy()) / 3600.0   # 0 = first time in this country
    chpair = pd.factorize(df["account_id"].astype(str) + "|" + df["channel"].astype(str))[0]
    f["channel_share"] = window_stats(chpair, t, None)["count"] / n_safe
    catpair = pd.factorize(df["account_id"].astype(str) + "|" + df["category"].astype(str))[0]
    f["category_share"] = window_stats(catpair, t, None)["count"] / n_safe
    # --- B3. clockwork timing: people do not pay at exactly the same minute AND second on different days; a script does.
    # Count the card's EARLIER payments made at the same minute:second (a whole number of hours before this one).
    # Subscriptions also repeat like that, but at the same shop, so they are counted separately and taken out.
    clock = t % 3600
    card_clock = card.astype("int64") * 3600 + clock
    f["n_clock_7d"] = window_stats(card_clock, t, 7 * DAY)["count"]
    pair_clock = pd.factorize(pair.astype("int64") * 3600 + clock)[0]
    f["n_clock_same_merch"] = window_stats(pair_clock, t, None)["count"]
    f["n_clock_other_35d"] = window_stats(card_clock, t, 35 * DAY)["count"] - window_stats(pair_clock, t, 35 * DAY)["count"]
    # Repeat payment: how many EARLIER payments did this card make at this shop for exactly this amount? Subscriptions and
    # standing orders repeat like this and are almost never fraud. Counting earlier rows means same-second ties cannot matter.
    cents = np.round(amount * 1000).astype("int64")        # amounts have at most 3 decimals, so this is an exact key
    same = pd.factorize(df["account_id"].astype(str) + "|" + df["merchant_id"].astype(str) + "|" + pd.Series(cents).astype(str))[0]
    f["n_same_merch_amt"] = window_stats(same, t, None)["count"]
    has_dev = (df["device_id"].fillna("") != "").to_numpy()      # a blank device is information, not an error
    f["has_device"] = has_dev.astype(int)
    f["new_device_60d"] = 0
    f["device_other_cards"] = 0
    f["dev_age_h"] = np.nan          # hours since this card first used this device (missing = no device)
    f["n_dev_24h"] = 0               # this card's payments with this device in the last 24 hours
    f["dev_n_prev"] = 0              # this card's earlier payments with this device, ever
    if has_dev.any():
        d_ = df.loc[has_dev]
        dpair = pd.factorize(d_["account_id"].astype(str) + "|" + d_["device_id"].astype(str))[0]
        f.loc[has_dev, "new_device_60d"] = (window_stats(dpair, t[has_dev], 60 * DAY)["count"] == 0).astype(int)
        # A device that appeared on the card only hours ago and is already busy is the takeover pattern. The first use is
        # the earliest time of the pair, which is never later than the row itself, so nothing from the future is used.
        t_dev = t[has_dev]
        f.loc[has_dev, "dev_age_h"] = (t_dev - pd.Series(t_dev).groupby(dpair).transform("min").to_numpy()) / 3600.0
        f.loc[has_dev, "n_dev_24h"] = window_stats(dpair, t_dev, DAY)["count"]
        f.loc[has_dev, "dev_n_prev"] = window_stats(dpair, t_dev, None)["count"]
        # --- D. cross-card: has this device been used by OTHER cards before now? ---------------------
        f.loc[has_dev, "device_other_cards"] = other_cards_seen_before(
            d_["device_id"].to_numpy(), d_["account_id"].to_numpy(), t[has_dev])
    merch = pd.factorize(df["merchant_id"])[0]
    f["merch_n_1h"] = window_stats(merch, t, 3600)["count"]          # a shop suddenly flooded with payments
    f["merch_n_24h"] = window_stats(merch, t, DAY)["count"]

    # --- E. context ------------------------------------------------------------------------------------
    f["hour"] = df["ts"].dt.hour.to_numpy()
    f["is_night"] = (f["hour"] < 6).astype(int)
    f["weekday"] = df["ts"].dt.weekday.to_numpy()
    for ch in ("online", "atm", "contactless"):
        f["is_" + ch] = (df["channel"] == ch).astype(int).to_numpy()
    for c in CATEGORIES:
        f["cat_" + c] = (df["category"] == c).astype(int).to_numpy()
    return f[get_features()]


# =====================================================================================================
# MODEL SETTINGS: one place, so the notebook and the prediction script cannot disagree
# =====================================================================================================
# The model we SHIP: medium-sized trees with early stopping OFF, so the same data always gives the same model. With the
# clockwork-timing, device-age and usual-for-this-card features the signal is strong enough that a larger model adds
# nothing: on five rolling monthly folds this scores 0.959 against 0.958 for the small model (the earlier feature set
# scored 0.812), and it trains in about half a minute.
FINAL_MODEL_PARAMS = dict(max_depth=6, max_leaf_nodes=31, max_iter=300, learning_rate=0.06,
                          l2_regularization=1.0, min_samples_leaf=20, early_stopping=False, random_state=0)
# The first, small settings: roughly ten times faster, used for the many quick comparisons in Phases 4 to 5.
FAST_MODEL_PARAMS = dict(max_depth=4, max_iter=150, learning_rate=0.08,
                         l2_regularization=1.0, min_samples_leaf=25, random_state=0)


def make_model(**overrides):
    """The model we ship: regularised gradient-boosted trees (scikit-learn, so there is nothing extra to install)."""
    return HistGradientBoostingClassifier(**{**FINAL_MODEL_PARAMS, **overrides})


def make_fast_model():
    """The small first model, kept for quick experiments."""
    return HistGradientBoostingClassifier(**FAST_MODEL_PARAMS)


def rule_p(F):
    """Plain 'domain knowledge' rules (the manual's own warning signs). Returns 0.5 when a rule fires, else 0.
    They act as a safety net for kinds of fraud the model has never seen, because a model can only learn what its
    labels show. Only rules that are rare among normal payments are kept: a shared device (4.6% precision) and a big
    amount in a new country (7.4%) fired on too many normal payments, so they were dropped (see Phase 4).

    The spree rule is the manual's "many payments in a short time" over an hour instead of ten minutes. In the labelled
    data five or more payments in the previous hour happen on only 3 payments in 10,000, so the model learned nothing
    about them; in the second portfolio a stolen card is tapped many times at different shops within an hour or two."""
    burst = F["n_10m"] >= 3                                         # many payments in a few minutes
    spree = F["n_1h"] >= 5                                          # five or more payments in the previous hour
    card_testing = F["n_tiny_1h"] >= 3                              # three or more tiny payments in the last hour
    return np.where(burst | spree | card_testing, 0.5, 0.0)


# =====================================================================================================
# OPTIONAL: an unsupervised "is this payment unusual?" detector (isolation forest)
# =====================================================================================================
# Switched OFF by default: in our tests it did not help (see the notebook, Phase 4c). It is kept so you can
# re-test it on the real data. Scale-free, behavioural columns only (no raw amount, no ids).
ANOMALY_COLS = ["amt_ratio_mean", "amt_z_log", "amt_to_limit", "amt_to_salary", "amt_vs_segment", "amt_vs_category",
                "n_10m", "n_1h", "n_24h", "secs_since_prev", "new_merchant_60d", "new_country_60d", "new_device_60d",
                "has_device", "n_same_merch_amt", "device_other_cards", "merch_n_1h", "merch_n_24h", "hour",
                "is_online", "is_atm", "is_contactless", "n_tiny_1h"]


def _anomaly_matrix(F):
    M = F[ANOMALY_COLS].copy()
    M["secs_since_prev"] = np.log1p(M["secs_since_prev"])        # gaps span seconds to months, so use the log
    return M.fillna(-1).to_numpy()


def fit_anomaly(F_train, seed=0, max_rows=100_000):
    """Fit on TRAINING-period features only (no labels needed). Never fit it on the new portfolio."""
    rows = np.random.default_rng(seed).choice(len(F_train), size=min(len(F_train), max_rows), replace=False)
    M = _anomaly_matrix(F_train.iloc[rows])
    forest = IsolationForest(n_estimators=100, max_samples=256, random_state=seed, n_jobs=-1).fit(M)
    return {"forest": forest, "train_scores": -forest.score_samples(M)}     # higher score = more unusual


def anomaly_score(F, art):
    return -art["forest"].score_samples(_anomaly_matrix(F))        # one row at a time: uses only that row


def anomaly_floor(F, art, quantile=0.999):
    """A minimum probability of 0.5 for payments more unusual than the `quantile` of the TRAINING scores
    (a fixed threshold saved with the model, so it never looks at the other test rows)."""
    return np.where(anomaly_score(F, art) > np.quantile(art["train_scores"], quantile), 0.5, 0.0)


# =====================================================================================================
# PREDICTION: read the tables, build features, score the test transactions
# =====================================================================================================
def load_tables(data_dir):
    """Read the tables the fraud model needs from a data folder (works for the main data and the new portfolio)."""
    from pathlib import Path
    p = Path(data_dir)
    return {name: pd.read_csv(p / f"{name}.csv")
            for name in ("transactions", "merchants", "accounts", "customers", "fraud_test_ids")}


def make_submission(tables, model, use_rules=True, anomaly=None, anomaly_quantile=0.999):
    """Return the fraud submission (txn_id, p_fraud) with one row per transaction in fraud_test_ids.
    `anomaly` is the optional dict from fit_anomaly (None = off, the default)."""
    F = build_features(tables["transactions"], tables["merchants"], tables["accounts"], tables["customers"])
    test = tables["fraud_test_ids"]
    X = F.loc[test["txn_id"]]                                         # rows in the same order as fraud_test_ids
    p = model.predict_proba(X[list(model.feature_names_in_)])[:, 1]   # the model's own column order
    if use_rules:
        p = np.maximum(p, rule_p(X))                                  # rules act as a minimum probability
    if anomaly is not None:
        p = np.maximum(p, anomaly_floor(X, anomaly, anomaly_quantile))
    value = p * X["amount_kwd"].to_numpy()                            # expected KWD saved by reviewing this payment
    # value / (value + 1) squashes into 0-1 and looks at ONE row at a time, so it uses nothing from other rows
    return pd.DataFrame({"txn_id": test["txn_id"].to_numpy(), "p_fraud": value / (value + 1)})


# #####################################################################################################
# RUN: load the saved models, score both test lists, write the two submission files
# #####################################################################################################
def main(data: Path, out: Path):
    out.mkdir(parents=True, exist_ok=True)

    model_credit = joblib.load(HERE / "models" / "credit.joblib")          # load, never train here
    credit = make_credit_submission(load_credit_tables(data), model_credit)
    credit.to_csv(out / "credit_submission.csv", index=False)

    model_fraud = joblib.load(HERE / "models" / "fraud.joblib")
    fraud = make_submission(load_tables(data), model_fraud)
    fraud.to_csv(out / "fraud_submission.csv", index=False)

    print("Wrote", out / "credit_submission.csv", f"({len(credit):,} rows) and",
          out / "fraud_submission.csv", f"({len(fraud):,} rows)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python predict.py DATA_DIR OUT_DIR")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
