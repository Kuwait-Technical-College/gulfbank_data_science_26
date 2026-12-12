"""Fraud pipeline: features, model settings and prediction. Written by fraud_triage_solution.ipynb.
Every feature looks ONLY at strictly earlier transactions (see window_stats)."""
import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, IsolationForest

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
