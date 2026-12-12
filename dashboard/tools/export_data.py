#!/usr/bin/env python3
"""Export the fraud model's predictions for the 3D dashboard.

    python dashboard/tools/export_data.py

What it does (the same official check as the solution notebook):
  1. builds the time-safe features for every transaction (solution_task_2/fraud_pipeline.py),
  2. trains the model on labelled payments BEFORE 1 March 2026,
  3. scores the labelled payments from 1 March 2026 on (the model has never seen them),
  4. ranks every payment three ways (expected value, probability only, amount only) and computes the EXACT
     gain / score curves and cut-off thresholds on the FULL set,
  5. writes a sample of points for drawing: every payment that any ranking would review (top 2,000 each),
     every fraud, and a random sample of the rest.

Output: dashboard/data/fraud_data.js  (window.FRAUD_DATA = {...}), loaded by index.html with a plain <script> tag so
the dashboard works by double-clicking index.html (no server, no internet).

The data is the competition data (the real files in simulation/gulfbank_ds_kit/data). Fraud types are tagged from the
labels for colouring only; they are not used by the model.
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
SIM = ROOT / "simulation"
sys.path.insert(0, str(ROOT / "solution_task_2"))
sys.path.insert(0, str(SIM / "gulfbank_ds_kit" / "tools"))
import kit            # noqa: E402
import ds_scoring     # noqa: E402
import fraud_pipeline as fp   # noqa: E402

OUT = ROOT / "dashboard" / "data" / "fraud_data.js"
SPLIT = pd.Timestamp("2026-03-01")
KMAX = 3000            # the slider goes from 0 to KMAX reviews (the official budget is about 1,340)
TOP_PER_MODE = 3000    # every payment that any ranking puts in its top 3,000 is exported
N_BULK = 9000          # plus a random sample of the remaining normal payments
SEED = 7
MODES = ["value", "prob", "amount"]


def fraud_types(df):
    """Tag each fraud as burst / device ring / single large (analysis only, uses the labels)."""
    f = df[df.is_fraud == 1].sort_values(["account_id", "ts"]).copy()
    gap = f.groupby("account_id").ts.diff().dt.total_seconds().fillna(1e9)
    f["episode"] = (gap > 3600).cumsum()
    f["episode_size"] = f.groupby("episode")["amount_kwd"].transform("size")
    cards_per_device = f[f.device_id.fillna("") != ""].groupby("device_id").account_id.nunique()
    f["shared"] = f.device_id.map(cards_per_device).fillna(0) >= 2
    code = np.where(f.shared, 2, np.where(f.episode_size >= 3, 1, 3))      # 1 burst, 2 device ring, 3 single large
    out = pd.Series(0, index=df.index)
    out.loc[f.index] = code
    return out.to_numpy()


def rank_desc(score, tiebreak):
    """1-based rank, best first. Ties are broken by `tiebreak` (larger first), then by position (stable)."""
    order = np.lexsort((-tiebreak, -score))            # lexsort: last key is the primary one
    rank = np.empty(len(score), dtype=np.int64)
    rank[order] = np.arange(1, len(score) + 1)
    return rank, order


def main():
    data = kit.data_dir()
    tx = kit.read(data, "transactions")
    tx["ts"] = pd.to_datetime(tx["ts"])
    mer, acc, cus = (kit.read(data, n) for n in ("merchants", "accounts", "customers"))
    lab = kit.read(data, "fraud_train_labels")

    print("building features ...")
    F = fp.build_features(tx, mer, acc, cus)
    d = tx.merge(lab, on="txn_id").set_index("txn_id")
    XR = F.loc[d.index]
    X = XR[fp.model_features()]
    y = d.is_fraud.to_numpy()
    train = (d.ts < SPLIT).to_numpy()
    val = ~train

    print(f"training on {train.sum():,} payments before {SPLIT:%d %b %Y}, scoring {val.sum():,} after ...")
    model = fp.make_model().fit(X[train], y[train])
    p_model = model.predict_proba(X[val])[:, 1]
    rule = fp.rule_p(XR[val])
    p_final = np.maximum(p_model, rule)                       # what the real submission uses (model + rule safety net)
    dv = d[val].copy()
    amount = dv.amount_kwd.to_numpy()
    yv = y[val]
    n, n_fraud = len(dv), int(yv.sum())
    K_off, K_tight = int(0.005 * n), int(np.ceil(1.4 * n_fraud))
    print(f"{n:,} payments, {n_fraud} frauds ({amount[yv == 1].sum():,.0f} KWD), K official {K_off}, K tight {K_tight}")

    scores = {"value": p_final * amount, "prob": p_final, "amount": amount}
    ranks, orders = {}, {}
    for m in MODES:
        ranks[m], orders[m] = rank_desc(scores[m], amount)

    # ---- exact curves on the FULL set, for K = 0..KMAX -------------------------------------------------
    fraud_amounts_sorted = np.sort(amount[yv == 1])[::-1]
    perfect_gain = np.concatenate([[0.0], np.cumsum(fraud_amounts_sorted)])
    ks = np.arange(0, KMAX + 1)
    curves, thr = {}, {}
    for m in MODES:
        o = orders[m]
        caught_kwd = np.concatenate([[0.0], np.cumsum(amount[o] * (yv[o] == 1))])[: KMAX + 1]
        caught_n = np.concatenate([[0], np.cumsum(yv[o] == 1)])[: KMAX + 1]
        perf = perfect_gain[np.minimum(ks, n_fraud)]
        net = caught_kwd - 2.0 * ks
        perfect_net = perf - 2.0 * ks
        score = np.where(perfect_net > 0, np.clip(net / np.where(perfect_net > 0, perfect_net, 1), 0, 1), 0.0)
        curves[m] = {"caught_kwd": np.round(caught_kwd, 2).tolist(), "caught_n": caught_n.tolist(),
                     "net": np.round(net, 2).tolist(), "score": np.round(score, 4).tolist()}
        s_sorted = scores[m][o]
        # cut-off in log10 units: between rank K and rank K+1 (for K=0, just above the best payment)
        logs = np.log10(np.maximum(s_sorted[: KMAX + 1], 1e-12))             # log scores of ranks 1..KMAX+1
        thr[m] = np.round(np.concatenate([[logs[0] + 0.05], (logs[:-1] + logs[1:]) / 2]), 4).tolist()
    perfect_curve = {"gain": np.round(perfect_gain[np.minimum(ks, n_fraud)], 2).tolist()}

    # ---- cross-check against the official scorer (so the dashboard cannot silently disagree with the portal) ----
    off = ds_scoring.net_saved((scores["value"]).tolist(), yv.astype(int).tolist(), amount.tolist())
    off_score = float(min(1.0, max(0.0, off["share"])))
    mine = curves["value"]["score"][K_off]
    print(f"cross-check at official K={K_off}: ds_scoring {off_score:.4f} (K={off['alerts']}) vs dashboard {mine:.4f}")
    assert off["alerts"] == K_off and abs(off_score - mine) < 1e-3, "dashboard score disagrees with the official scoring code"
    raw = ds_scoring.net_saved((p_model * amount).tolist(), yv.astype(int).tolist(), amount.tolist())["share"]
    print(f"(model without the rule safety net, p x amount: official-K score {raw:.4f})")

    # ---- which points to draw ---------------------------------------------------------------------------
    keep = np.zeros(n, dtype=bool)
    for m in MODES:
        keep |= ranks[m] <= TOP_PER_MODE
    keep |= yv == 1
    rng = np.random.default_rng(SEED)
    rest = np.where(~keep)[0]
    keep[rng.choice(rest, size=min(N_BULK, len(rest)), replace=False)] = True
    idx = np.where(keep)[0]
    print(f"drawing {len(idx):,} of {n:,} payments (all frauds, every payment any ranking would review, a random sample of the rest)")

    ftype = fraud_types(dv.assign(is_fraud=yv))
    t0 = SPLIT
    days = ((dv.ts - t0).dt.total_seconds() / 86400).to_numpy()
    ch_code = dv.channel.map({"pos": 0, "contactless": 1, "online": 2, "atm": 3}).fillna(0).astype(int).to_numpy()
    Xv = XR[val]
    r1 = lambda a: np.round(np.asarray(a, dtype=float)[idx], 2).tolist()
    r3 = lambda a: np.round(np.asarray(a, dtype=float)[idx], 3).tolist()

    def rank_or_zero(m):
        r = ranks[m][idx]
        return np.where(r <= KMAX, r, 0).tolist()

    points = {
        "la": np.round(np.log10(np.maximum(amount, 0.01))[idx], 3).tolist(),
        "lp": np.round(np.log10(np.maximum(p_final, 1e-6))[idx], 3).tolist(),
        "day": r3(days),
        "fraud": yv[idx].tolist(),
        "ftype": ftype[idx].tolist(),
        "amount": r1(amount),
        "p": np.round(p_final[idx], 5).tolist(),
        "rule": (rule[idx] > 0).astype(int).tolist(),
        "rank_value": rank_or_zero("value"), "rank_prob": rank_or_zero("prob"), "rank_amount": rank_or_zero("amount"),
        "hour": Xv["hour"].to_numpy()[idx].astype(int).tolist(),
        "n10": Xv["n_10m"].to_numpy()[idx].astype(int).tolist(),
        "dev_other": Xv["device_other_cards"].to_numpy()[idx].astype(int).tolist(),
        "ratio": r1(np.nan_to_num(Xv["amt_ratio_mean"].to_numpy(), nan=0.0)),
        "rep": Xv["n_same_merch_amt"].to_numpy()[idx].astype(int).tolist(),
        "newc": Xv["new_country_60d"].to_numpy()[idx].astype(int).tolist(),
        "hasdev": Xv["has_device"].to_numpy()[idx].astype(int).tolist(),
        "ch": ch_code[idx].tolist(),
    }

    payload = {
        "meta": {
            "title": "Fraud triage: how the model picks which payments to review",
            "source": "Competition data (the real data provided for the challenge)",
            "period": f"{dv.ts.min():%d %b %Y} to {dv.ts.max():%d %b %Y}",
            "days": float(np.ceil(days.max())),
            "trained_before": f"{SPLIT:%d %b %Y}",
            "n_payments": int(n), "n_fraud": n_fraud, "fraud_kwd": round(float(amount[yv == 1].sum()), 2),
            "k_official": K_off, "k_tight": K_tight, "kmax": KMAX, "review_cost": 2.0,
            "n_drawn": int(len(idx)), "bulk_note": f"grey cloud = a random {N_BULK:,} of the ordinary payments",
            "lp_min": -6.0, "la_min": -0.5, "la_max": round(float(np.ceil(np.log10(amount.max()) * 2) / 2), 1),
        },
        "modes": {"value": "Our model: probability x amount", "prob": "Probability only (ignore the amount)", "amount": "Amount only (a simple floor)"},
        "curves": curves, "perfect": perfect_curve, "thr": thr, "points": points,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("window.FRAUD_DATA = " + json.dumps(payload, separators=(",", ":")) + ";\n")
    for m in MODES:
        print(f"  {m:6s} score at K={K_off}: {curves[m]['score'][K_off]:.3f} | at K={K_tight}: {curves[m]['score'][K_tight]:.3f} | "
              f"net KWD at K={K_off}: {curves[m]['net'][K_off]:,.0f}")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1e6:.2f} MB)")
    stamp_html()


def stamp_html():
    """Put a content hash into the <script src> URLs so a browser never shows stale data or code."""
    import hashlib, re
    html_path = ROOT / "dashboard" / "index.html"
    html = html_path.read_text()
    for rel in ("dist/app.js", "data/fraud_data.js"):
        f = ROOT / "dashboard" / rel
        if f.exists():
            h = hashlib.md5(f.read_bytes()).hexdigest()[:8]
            html = re.sub(rf'src="{re.escape(rel)}(\?v=[0-9a-f]+)?"', f'src="{rel}?v={h}"', html)
    html_path.write_text(html)


if __name__ == "__main__":
    main()
