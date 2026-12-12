#!/usr/bin/env python3
"""
Generate a fake "Gulf Bank Datathon" Data Science Track portfolio for local practice.

This creates:
  - gulfbank_ds_kit/data/          the data a participant sees (read-only, like the real workspace)
  - new_portfolio_release/         the "second portfolio" zip released ~14:00 on the real day
  - answer_key/                    SECRET ground truth, used only by portal/score_submission.py
                                    (this is what plays the role of the organizers' hidden answers --
                                    don't peek at it while practicing, or you'll fool yourself!)

Nothing here is real bank data. Every number is synthetic, generated from this script with a fixed
random seed so the whole team gets the identical practice dataset.

Usage:
    python generate_portfolio.py                 # default sizes, seed 42
    python generate_portfolio.py --small          # a tiny, fast dataset for quick smoke-tests
    python generate_portfolio.py --seed 7          # a different random practice set
"""
from __future__ import annotations

import argparse
import shutil
import uuid
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
KIT_DATA = HERE / "gulfbank_ds_kit" / "data"
NEW_PORTFOLIO_DIR = HERE / "new_portfolio_release"
ANSWER_KEY_DIR = HERE / "answer_key"

TODAY = pd.Timestamp("2026-05-31")                  # "today" in the simulated competition
MONTHS = pd.date_range("2024-01-01", "2026-05-31", freq="ME")           # 29 visible month-ends
FUTURE_MONTHS = pd.date_range("2026-06-30", "2026-11-30", freq="ME")    # 6 secret month-ends (credit)
ALL_MONTHS = MONTHS.append(FUTURE_MONTHS)                                # 35 total, internal use only
TXN_START = pd.Timestamp("2025-09-01")
TXN_END = pd.Timestamp("2026-11-30 23:59:59")
FRAUD_LABEL_CUTOFF = pd.Timestamp("2026-06-01")      # labels known up to 31 May 2026 (exclusive of June)

CATEGORIES = ["grocery", "electronics", "dining", "travel", "fuel", "online_services", "fashion", "pharmacy"]
HOME_COUNTRY = "KW"
FOREIGN_COUNTRIES = ["AE", "SA", "GB", "TR", "US", "IN"]


def rid(prefix: str, rng: np.random.Generator) -> str:
    """A random-looking, non-informative ID -- exactly the kind real IDs are: don't parse these."""
    return f"{prefix}{uuid.UUID(bytes=rng.bytes(16), version=4).hex[:12]}"


@dataclass
class PortfolioConfig:
    name: str
    n_customers: int
    seed: int
    priority_share: float = 0.10       # share of customers in the "Priority" segment
    preferred_share: float = 0.30
    base_default_rate: float = 0.09    # rough target share of accounts that default within 6m of a snapshot
    fraud_incident_rate: float = 0.06  # share of card accounts that suffer >=1 fraud incident
    extra_fraud_pattern: bool = False  # the new portfolio gets one pattern not seen in training


def gen_customers(cfg: PortfolioConfig, rng: np.random.Generator) -> pd.DataFrame:
    n = cfg.n_customers
    segment = rng.choice(
        ["Mass", "Preferred", "Priority"],
        size=n,
        p=[1 - cfg.preferred_share - cfg.priority_share, cfg.preferred_share, cfg.priority_share],
    )
    seg_salary_mult = pd.Series(segment).map({"Mass": 1.0, "Preferred": 1.8, "Priority": 3.2}).to_numpy()
    age = np.clip(rng.normal(40, 11, n), 18, 75).round().astype(int)
    nationality = rng.choice(["Kuwaiti", "Expat"], size=n, p=[0.6, 0.4])
    employer_type = rng.choice(
        ["government", "private", "semi_government", "self_employed"], size=n, p=[0.35, 0.40, 0.15, 0.10]
    )
    base_salary = rng.lognormal(mean=6.6, sigma=0.4, size=n) * seg_salary_mult  # KWD/month
    tenure_years = np.clip(rng.exponential(5, n), 0, 25).round(1)
    gender = rng.choice(["M", "F"], size=n)

    df = pd.DataFrame(
        {
            "customer_id": [rid("CUST", rng) for _ in range(n)],
            "age": age,
            "gender": gender,
            "nationality": nationality,
            "employer_type": employer_type,
            "monthly_salary": base_salary.round(1),
            "segment": segment,
            "tenure_years": tenure_years,
        }
    )

    # a latent risk score, used only internally to drive simulated behavior -- never exposed as a column
    risk = (
        -0.35 * (df.segment == "Priority").astype(float)
        - 0.15 * (df.segment == "Preferred").astype(float)
        + 0.30 * (df.employer_type == "self_employed").astype(float)
        - 0.20 * np.log1p(df.monthly_salary) + 0.20 * np.log1p(df.monthly_salary).mean()
        - 0.015 * (df.age - 40)
        + rng.normal(0, 0.35, n)
    )
    return df, risk.to_numpy()


def gen_accounts(cfg: PortfolioConfig, customers: pd.DataFrame, cust_risk: np.ndarray, rng: np.random.Generator):
    rows = []
    risk_out = []
    for cust_id, salary, seg, risk in zip(customers.customer_id, customers.monthly_salary, customers.segment, cust_risk):
        n_acc = rng.choice([1, 2], p=[0.85, 0.15])
        for _ in range(n_acc):
            product = rng.choice(
                ["credit_card", "consumer_loan", "installment_loan"], p=[0.45, 0.30, 0.25]
            )
            open_date = pd.Timestamp("2021-01-01") + pd.Timedelta(days=int(rng.integers(0, 1850)))
            if product == "credit_card":
                principal = round(float(np.clip(salary * rng.uniform(1.5, 4.0), 300, 15000)), 1)
                annual_rate = round(rng.uniform(0.28, 0.36), 3)
                tenor = None
                installment = None
            else:
                principal = round(float(np.clip(salary * rng.uniform(2.0, 8.0), 1000, 40000)), 1)
                annual_rate = round(rng.uniform(0.10, 0.22), 3)
                tenor = int(rng.choice([12, 24, 36, 48, 60]))
                r_m = annual_rate / 12
                installment = round(principal * r_m / (1 - (1 + r_m) ** (-tenor)), 2) if r_m > 0 else round(principal / tenor, 2)

            acct_risk = risk + (0.18 if product == "credit_card" else 0.07 if product == "installment_loan" else 0.0)
            rows.append(
                {
                    "account_id": rid("ACC", rng),
                    "customer_id": cust_id,
                    "product": product,
                    "open_date": open_date.date().isoformat(),
                    "principal_or_limit": principal,
                    "annual_rate": annual_rate,
                    "tenor_months": tenor,
                    "installment": installment,
                }
            )
            risk_out.append(acct_risk)
    return pd.DataFrame(rows), np.array(risk_out)


def _stress_markov(n_customers: int, n_months: int, rng: np.random.Generator) -> np.ndarray:
    """1 = this customer is financially 'stressed' this month, else 0. Independent per customer."""
    state = np.zeros((n_customers, n_months), dtype=np.int8)
    cur = np.zeros(n_customers, dtype=np.int8)
    for m in range(n_months):
        to_stressed = (cur == 0) & (rng.random(n_customers) < 0.035)
        stay_stressed = (cur == 1) & (rng.random(n_customers) < 0.60)
        cur = (to_stressed | stay_stressed).astype(np.int8)
        state[:, m] = cur
    return state


def gen_monthly_histories(cfg: PortfolioConfig, customers: pd.DataFrame, accounts: pd.DataFrame, acc_risk: np.ndarray, rng: np.random.Generator):
    """Simulate the FULL timeline (visible 29 months + 6 secret future months) for every account, and the
    visible 29 months of customer behaviour. Returns (account_months_full, customer_months_visible)."""
    cust_index = {c: i for i, c in enumerate(customers.customer_id)}
    stress = _stress_markov(len(customers), len(ALL_MONTHS), rng)  # customer-month stress flags

    # ---- customer_months (visible window only; drives/leaks into account behaviour) ----
    cm_rows = []
    base_salary = customers.monthly_salary.to_numpy()
    base_cash = np.clip(base_salary * rng.uniform(0.05, 0.18, len(customers)), 20, None)
    base_spend = np.clip(base_salary * rng.uniform(0.15, 0.55, len(customers)), 50, None)
    end_balance = base_salary * rng.uniform(0.3, 1.2, len(customers))
    for m_idx, month_end in enumerate(MONTHS):
        is_stressed = stress[:, m_idx] == 1
        salary_credit = base_salary * rng.normal(1.0, 0.03, len(customers)) * np.where(is_stressed, 0.55, 1.0)
        cash_withdrawn = base_cash * rng.normal(1.0, 0.25, len(customers)) * np.where(is_stressed, 2.4, 1.0)
        debit_spend = base_spend * rng.normal(1.0, 0.20, len(customers)) * np.where(is_stressed, 0.80, 1.0)
        debit_count = np.clip((debit_spend / np.clip(base_spend / 18, 3, None)).round(), 0, None)
        end_balance = end_balance + salary_credit - debit_spend - cash_withdrawn + rng.normal(0, 25, len(customers))
        cm_rows.append(
            pd.DataFrame(
                {
                    "customer_id": customers.customer_id,
                    "month_end": month_end.date().isoformat(),
                    "salary_credit": np.clip(salary_credit, 0, None).round(1),
                    "end_balance": end_balance.round(1),
                    "debit_spend": np.clip(debit_spend, 0, None).round(1),
                    "cash_withdrawn": np.clip(cash_withdrawn, 0, None).round(1),
                    "debit_count": debit_count.astype(int),
                }
            )
        )
    customer_months = pd.concat(cm_rows, ignore_index=True)

    # ---- account_months (FULL timeline, visible + secret future, trimmed to each account's open_date) ----
    am_rows = []
    open_dates = pd.to_datetime(accounts.open_date)
    for row_i, acc in accounts.reset_index(drop=True).iterrows():
        risk = acc_risk[row_i]
        base_miss_p = float(np.clip(1 / (1 + np.exp(-(1.8 * risk - 3.1))), 0.003, 0.30))
        cust_i = cust_index[acc.customer_id]
        product = acc["product"]
        principal = acc.principal_or_limit
        installment = acc.installment if acc.installment is not None else max(principal * 0.05, 15)
        dpd = 0
        balance = principal if product == "credit_card" else principal
        defaulted = False
        mean_spend = np.clip(principal * rng.uniform(0.08, 0.35), 20, None) if product == "credit_card" else 0.0

        for m_idx, month_end in enumerate(ALL_MONTHS):
            if month_end < open_dates.iloc[row_i]:
                continue
            is_stressed = bool(stress[cust_i, min(m_idx, stress.shape[1] - 1)])
            miss_mult = 3.2 if is_stressed else 1.0

            if product == "credit_card":
                spend = max(0.0, rng.normal(mean_spend, mean_spend * 0.4))
                due = float(np.clip(max(balance * 0.05, 15), 0, max(balance, 0) or 15))
            else:
                spend = np.nan
                due = installment if not defaulted else installment

            if defaulted:
                paid = 0.0
                dpd = min(dpd + int(rng.integers(26, 34)), 420)
            elif dpd == 0:
                miss_p = min(base_miss_p * miss_mult, 0.65)
                missed = rng.random() < miss_p
                if missed:
                    paid = 0.0
                    dpd = int(rng.integers(5, 29))
                else:
                    paid = due
                    dpd = 0
            else:
                cure_p = max(0.06, 0.55 - 0.004 * dpd) * (0.5 if is_stressed else 1.0)
                cured = rng.random() < cure_p
                if cured:
                    paid = due + dpd_catchup if (dpd_catchup := due * rng.uniform(0.3, 1.2)) else due
                    dpd = 0
                else:
                    paid = 0.0
                    dpd = min(dpd + int(rng.integers(27, 33)), 420)
                    if dpd >= 90:
                        defaulted = True

            if product == "credit_card":
                balance = max(0.0, balance + spend - paid)
            else:
                if paid > 0:
                    balance = max(0.0, balance - due * 0.72)
                else:
                    balance = balance * (1 + acc.annual_rate / 12)

            am_rows.append(
                {
                    "account_id": acc.account_id,
                    "month_end": month_end.date().isoformat(),
                    "balance": round(balance, 1),
                    "due": round(due, 1),
                    "paid": round(paid, 1),
                    "spend": None if np.isnan(spend) else round(spend, 1),
                    "dpd": int(dpd),
                }
            )
    account_months_full = pd.DataFrame(am_rows)
    account_months_full["month_end"] = pd.to_datetime(account_months_full["month_end"])
    return account_months_full, customer_months


def gen_merchants(rng: np.random.Generator, n: int = 220) -> pd.DataFrame:
    cat = rng.choice(CATEGORIES, size=n)
    country = rng.choice([HOME_COUNTRY] * 6 + FOREIGN_COUNTRIES, size=n)
    return pd.DataFrame({"merchant_id": [rid("MER", rng) for _ in range(n)], "category": cat, "country": country})


def gen_transactions(cfg: PortfolioConfig, accounts: pd.DataFrame, merchants: pd.DataFrame, rng: np.random.Generator):
    cards = accounts[accounts["product"] == "credit_card"].reset_index(drop=True)
    txn_rows = []
    window_weeks = (TXN_END - TXN_START).days / 7

    cat_by_country = {c: merchants[merchants.country == HOME_COUNTRY].merchant_id.to_numpy() for c in ["home"]}
    foreign_merchants = merchants[merchants.country != HOME_COUNTRY].merchant_id.to_numpy()
    home_merchants = merchants[merchants.country == HOME_COUNTRY].merchant_id.to_numpy()
    merch_country = merchants.set_index("merchant_id").country

    for _, acc in cards.iterrows():
        weekly_rate = rng.uniform(0.6, 7.0)
        n_txn = int(rng.poisson(weekly_rate * window_weeks))
        mean_amt = float(np.clip(rng.lognormal(2.6, 0.6), 3, 400))
        std_amt = mean_amt * 0.45
        own_devices = [rid("DEV", rng) for _ in range(int(rng.integers(1, 3)))]
        offsets = rng.random(n_txn) * (TXN_END - TXN_START).total_seconds()
        hour_bias = rng.choice([9, 13, 18, 20, 21], size=n_txn)

        for k in range(n_txn):
            ts = TXN_START + pd.Timedelta(seconds=float(offsets[k]))
            ts = ts.replace(hour=int(np.clip(hour_bias[k] + rng.integers(-2, 3), 0, 23)))
            merchant_id = rng.choice(home_merchants) if rng.random() > 0.03 else rng.choice(foreign_merchants)
            amount = max(0.5, rng.normal(mean_amt, std_amt))
            channel = rng.choice(["pos", "contactless", "online", "atm"], p=[0.38, 0.35, 0.22, 0.05])
            device_id = ""
            if rng.random() < 0.21:
                device_id = own_devices[rng.integers(len(own_devices))] if rng.random() > 0.08 else rid("DEV", rng)
            txn_rows.append(
                {
                    "txn_id": rid("TXN", rng),
                    "account_id": acc.account_id,
                    "ts": ts,
                    "amount_kwd": round(amount, 2),
                    "merchant_id": merchant_id,
                    "channel": channel,
                    "country": merch_country.get(merchant_id, HOME_COUNTRY),
                    "device_id": device_id,
                    "is_fraud": 0,
                }
            )

        # -------- fraud incidents on this card --------
        if rng.random() < cfg.fraud_incident_rate:
            incident = rng.choice(["burst", "single", "ring"], p=[0.45, 0.40, 0.15])
            start = TXN_START + pd.Timedelta(seconds=float(rng.random() * (TXN_END - TXN_START).total_seconds()))
            if incident == "burst":
                k = int(rng.integers(4, 9))
                for i in range(k):
                    ts = start + pd.Timedelta(minutes=float(rng.uniform(i * 2, i * 2 + 8)))
                    txn_rows.append(
                        {
                            "txn_id": rid("TXN", rng),
                            "account_id": acc.account_id,
                            "ts": ts,
                            "amount_kwd": round(max(5.0, rng.normal(mean_amt * 4.5, mean_amt)), 2),
                            "merchant_id": rng.choice(foreign_merchants),
                            "channel": rng.choice(["online", "contactless"]),
                            "country": rng.choice(FOREIGN_COUNTRIES),
                            "device_id": rid("DEV", rng) if rng.random() > 0.4 else "",
                            "is_fraud": 1,
                        }
                    )
            elif incident == "single":
                txn_rows.append(
                    {
                        "txn_id": rid("TXN", rng),
                        "account_id": acc.account_id,
                        "ts": start,
                        "amount_kwd": round(max(20.0, mean_amt * rng.uniform(8, 20)), 2),
                        "merchant_id": rng.choice(foreign_merchants),
                        "channel": rng.choice(["online", "pos"]),
                        "country": rng.choice(FOREIGN_COUNTRIES),
                        "device_id": rid("DEV", rng) if rng.random() > 0.5 else "",
                        "is_fraud": 1,
                    }
                )
            else:  # "ring": a compromised device reused on this and a few sibling cards (added later in bulk)
                pass

    # device-ring incidents spanning multiple cards
    n_rings = max(1, int(len(cards) * cfg.fraud_incident_rate * 0.25))
    for _ in range(n_rings):
        ring_device = rid("DEV", rng)
        victims = cards.sample(n=min(len(cards), int(rng.integers(3, 7))), random_state=int(rng.integers(0, 1e9)))
        start = TXN_START + pd.Timedelta(seconds=float(rng.random() * (TXN_END - TXN_START).total_seconds()))
        for i, (_, v) in enumerate(victims.iterrows()):
            ts = start + pd.Timedelta(minutes=float(rng.uniform(i * 3, i * 3 + 20)))
            txn_rows.append(
                {
                    "txn_id": rid("TXN", rng),
                    "account_id": v.account_id,
                    "ts": ts,
                    "amount_kwd": round(max(5.0, rng.normal(mean_amt * 2.2, mean_amt * 0.5)), 2),
                    "merchant_id": rng.choice(merchants.merchant_id.to_numpy()),
                    "channel": rng.choice(["online", "contactless"]),
                    "country": rng.choice([HOME_COUNTRY] + FOREIGN_COUNTRIES),
                    "device_id": ring_device,
                    "is_fraud": 1,
                }
            )

    if cfg.extra_fraud_pattern:
        # A pattern NOT present in the main training portfolio: a burst of tiny cross-border ATM
        # "card testing" transactions followed by one larger withdrawal -- tests generalization.
        n_atm = max(1, int(len(cards) * 0.01))
        victims = cards.sample(n=min(len(cards), n_atm), random_state=int(rng.integers(0, 1e9)))
        for _, v in victims.iterrows():
            start = TXN_START + pd.Timedelta(seconds=float(rng.random() * (TXN_END - TXN_START).total_seconds()))
            for i in range(int(rng.integers(3, 6))):
                ts = start + pd.Timedelta(minutes=float(i * rng.uniform(1, 4)))
                txn_rows.append(
                    {
                        "txn_id": rid("TXN", rng),
                        "account_id": v.account_id,
                        "ts": ts,
                        "amount_kwd": round(float(rng.uniform(1, 6)), 2),
                        "merchant_id": rng.choice(foreign_merchants),
                        "channel": "atm",
                        "country": rng.choice(FOREIGN_COUNTRIES),
                        "device_id": "",
                        "is_fraud": 1,
                    }
                )
            ts = start + pd.Timedelta(minutes=float(rng.uniform(20, 40)))
            txn_rows.append(
                {
                    "txn_id": rid("TXN", rng),
                    "account_id": v.account_id,
                    "ts": ts,
                    "amount_kwd": round(float(rng.uniform(150, 400)), 2),
                    "merchant_id": rng.choice(foreign_merchants),
                    "channel": "atm",
                    "country": rng.choice(FOREIGN_COUNTRIES),
                    "device_id": "",
                    "is_fraud": 1,
                }
            )

    tx = pd.DataFrame(txn_rows)
    tx = tx[(tx.ts >= TXN_START) & (tx.ts <= TXN_END)].reset_index(drop=True)
    # Shuffle on purpose: the real transactions.csv is "not in time order" -- practice sorting it yourself.
    tx = tx.sample(frac=1.0, random_state=int(rng.integers(0, 1e9))).reset_index(drop=True)
    return tx


def build_portfolio(cfg: PortfolioConfig, out_dir: Path, answer_dir: Path, include_train_labels: bool):
    rng = np.random.default_rng(cfg.seed)
    out_dir.mkdir(parents=True, exist_ok=True)
    answer_dir.mkdir(parents=True, exist_ok=True)

    customers, cust_risk = gen_customers(cfg, rng)
    accounts, acc_risk = gen_accounts(cfg, customers, cust_risk, rng)
    account_months_full, customer_months = gen_monthly_histories(cfg, customers, accounts, acc_risk, rng)
    merchants = gen_merchants(rng)
    tx = gen_transactions(cfg, accounts, merchants, rng)

    # ---- split visible vs secret for credit ----
    account_months_visible = account_months_full[account_months_full.month_end <= TODAY].copy()
    last_rows = account_months_visible.sort_values("month_end").groupby("account_id").tail(1)
    eligible = last_rows[last_rows.dpd < 90].account_id
    future = account_months_full[account_months_full.month_end.isin(FUTURE_MONTHS)]
    defaulted_future = set(future[future.dpd >= 90].account_id)
    credit_test_accounts = pd.DataFrame({"account_id": sorted(eligible)})
    credit_answers = credit_test_accounts.assign(
        true_default_6m=credit_test_accounts.account_id.isin(defaulted_future).astype(int)
    ).merge(
        last_rows[["account_id", "balance"]].rename(columns={"balance": "balance_may2026"}), on="account_id"
    )

    # ---- split visible vs secret for fraud ----
    fraud_test_ids = pd.DataFrame({"txn_id": tx.loc[tx.ts >= FRAUD_LABEL_CUTOFF, "txn_id"]})
    fraud_answers = tx.loc[tx.ts >= FRAUD_LABEL_CUTOFF, ["txn_id", "is_fraud", "amount_kwd"]].rename(
        columns={"is_fraud": "true_is_fraud"}
    )
    tx_visible = tx.drop(columns=["is_fraud"]).copy()  # the participant NEVER sees the is_fraud column directly
    tx_visible["ts"] = tx_visible["ts"].dt.strftime("%Y-%m-%d %H:%M:%S")

    # ---- write the files a participant sees ----
    def save(df: pd.DataFrame, name: str):
        df.to_csv(out_dir / f"{name}.csv", index=False)
        try:
            df.to_parquet(out_dir / f"{name}.parquet", index=False)
        except Exception:
            pass  # parquet is a nice-to-have; CSV is authoritative

    save(customers, "customers")
    save(accounts, "accounts")
    save(account_months_visible, "account_months")
    save(customer_months, "customer_months")
    save(merchants, "merchants")
    save(tx_visible, "transactions")
    save(credit_test_accounts, "credit_test_accounts")
    save(fraud_test_ids, "fraud_test_ids")
    if include_train_labels:
        train_labels = tx.loc[tx.ts < FRAUD_LABEL_CUTOFF, ["txn_id", "is_fraud"]]
        save(train_labels, "fraud_train_labels")

    # ---- write the secret answer key (NOT inside the participant-visible data folder) ----
    credit_answers.to_csv(answer_dir / "credit_test_answers.csv", index=False)
    fraud_answers.to_csv(answer_dir / "fraud_test_answers.csv", index=False)

    return {
        "customers": len(customers),
        "accounts": len(accounts),
        "transactions": len(tx_visible),
        "credit_test_accounts": len(credit_test_accounts),
        "fraud_test_ids": len(fraud_test_ids),
        "credit_default_rate": float(credit_answers.true_default_6m.mean()),
        "fraud_rate": float(tx.is_fraud.mean()),
    }


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--n-customers", type=int, default=3000, help="customers in the MAIN practice portfolio")
    p.add_argument("--n-customers-new", type=int, default=700, help="customers in the 14:00 NEW portfolio")
    p.add_argument("--small", action="store_true", help="shortcut for a tiny, fast smoke-test dataset")
    p.add_argument("--force", action="store_true", help="overwrite existing generated data")
    args = p.parse_args()

    if args.small:
        args.n_customers, args.n_customers_new = 400, 120

    if KIT_DATA.exists() and any(KIT_DATA.iterdir()) and not args.force:
        print(f"{KIT_DATA} already has data. Re-run with --force to regenerate.")
        return

    for d in [KIT_DATA, NEW_PORTFOLIO_DIR, ANSWER_KEY_DIR]:
        if d.exists():
            shutil.rmtree(d)

    print("Generating the MAIN practice portfolio (this is what the baseline/starter notebook uses)...")
    main_cfg = PortfolioConfig(name="main", n_customers=args.n_customers, seed=args.seed)
    main_stats = build_portfolio(main_cfg, KIT_DATA, ANSWER_KEY_DIR, include_train_labels=True)

    print("Generating the NEW portfolio (released ~14:00 on the real day; no label files)...")
    new_data_dir = NEW_PORTFOLIO_DIR / "gulfbank_ds_new_portfolio"
    new_answer_dir = ANSWER_KEY_DIR / "new_portfolio"
    new_cfg = PortfolioConfig(
        name="new", n_customers=args.n_customers_new, seed=args.seed + 1,
        priority_share=0.18, preferred_share=0.34, fraud_incident_rate=0.07, extra_fraud_pattern=True,
    )
    new_stats = build_portfolio(new_cfg, new_data_dir, new_answer_dir, include_train_labels=False)
    (new_answer_dir).mkdir(parents=True, exist_ok=True)
    for fname in ["credit_test_answers.csv", "fraud_test_answers.csv"]:
        pass  # already written by build_portfolio() into new_answer_dir

    zip_path = NEW_PORTFOLIO_DIR / "gulf-bank-datathon-ds-new-portfolio.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in new_data_dir.glob("*"):
            zf.write(f, arcname=f"gulfbank_ds_new_portfolio/{f.name}")
    print(f"Zipped the new portfolio -> {zip_path}")

    print("\nReady. Practice data generated:")
    print(f"  MAIN:  {main_stats['customers']} customers, {main_stats['accounts']} accounts, "
          f"{main_stats['transactions']} transactions; {main_stats['credit_test_accounts']} accounts to "
          f"score in Task 1 and {main_stats['fraud_test_ids']} transactions to score in Task 2.")
    print(f"         credit default rate ~{main_stats['credit_default_rate']:.1%}, "
          f"fraud rate ~{main_stats['fraud_rate']:.3%}")
    print(f"  NEW:   {new_stats['customers']} customers, {new_stats['accounts']} accounts, "
          f"{new_stats['transactions']} transactions; {new_stats['credit_test_accounts']} / "
          f"{new_stats['fraud_test_ids']} to score (zipped, released separately).")
    print(f"\nData folder a participant uses: {KIT_DATA}")
    print(f"Secret answer key (do not peek!): {ANSWER_KEY_DIR}")


if __name__ == "__main__":
    main()
