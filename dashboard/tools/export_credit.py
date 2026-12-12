#!/usr/bin/env python3
"""Export the credit early-warning model's predictions for the credit page of the dashboard (dashboard/src/pages/Credit.jsx).

    python dashboard/tools/export_credit.py

What it does (an honest, out-of-time check, the same design as the kit's local check for Task 1):
  1. builds the time-safe features for every account-month (solution_task_1/credit_pipeline.py),
  2. trains the model ONLY on snapshots up to 31 May 2025 (their six-month outcomes were known by then),
  3. scores the accounts alive on 30 Nov 2025 (never seen in training) and compares with what really happened
     over the next six month-ends (the outcomes are known: the data runs to 31 May 2026),
  4. ranks the accounts two ways (our model, and lateness only as a simple floor) and computes the EXACT gain curves,
     calibration groups and feature-group importance on the FULL set,
  5. writes a sample of accounts for drawing: every account that defaulted, the top 3,000 by risk and a random sample.

Output: dashboard/public/data/credit_data.js (window.CREDIT_DATA = {...}), loaded on demand by the React app (dashboard/src/data.js) with a plain <script> tag.
Everything is checked against ds_scoring, the same scoring code as the portal and tools/local_score.py.
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

warnings.filterwarnings("ignore")
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "solution_task_1"))
sys.path.insert(0, str(ROOT / "simulation" / "gulfbank_ds_kit" / "tools"))
import kit                # noqa: E402
import ds_scoring         # noqa: E402
import credit_pipeline as cp   # noqa: E402

OUT = ROOT / "dashboard" / "public" / "data" / "credit_data.js"
KMAX = 6000            # the slider goes from 0 to KMAX accounts on the watch list
TOP_N = 3000           # every account in the model's top 3,000 is exported for drawing
N_BULK = 7000          # plus a random sample of the rest
SEED = 11
MODES = ["model", "late"]
PRODUCTS = {"credit_card": 0, "consumer_loan": 1, "installment_loan": 2}


def rank_desc(score, tiebreak):
    order = np.lexsort((-tiebreak, -score))
    rank = np.empty(len(score), dtype=np.int64)
    rank[order] = np.arange(1, len(score) + 1)
    return rank, order


def main():
    data = kit.data_dir()
    am = kit.read(data, "account_months"); acc = kit.read(data, "accounts"); cm = kit.read(data, "customer_months")
    am["month_end"] = pd.to_datetime(am.month_end); cm["month_end"] = pd.to_datetime(cm.month_end)
    acc["open_date"] = pd.to_datetime(acc.open_date)
    months = [pd.Timestamp(m) for m in sorted(am.month_end.unique())]
    mpos = {m: i for i, m in enumerate(months)}
    last_ok = months[-1 - kit.WINDOW]

    print("building features ...")
    panel = cp.build_panel(am, cm, acc)
    snaps = [m.date().isoformat() for m in months if m <= last_ok]
    labels = kit.credit_labels(data, snaps, am=am.assign(month_end=am.month_end.dt.strftime("%Y-%m-%d")))
    xa = cp.training_table(panel, labels)
    xa["mpos"] = xa.month_end.map(mpos)

    v_snap, t_last = pd.Timestamp(kit.CREDIT_VALIDATION_SNAPSHOT), pd.Timestamp(kit.CREDIT_VALIDATION_TRAIN_LAST)
    train = xa[xa.mpos <= mpos[t_last]]
    val = xa[xa.mpos == mpos[v_snap]].reset_index(drop=True)
    feats = [c for c in cp.CREDIT_FEATURES if train[c].notna().any()]
    print(f"training on {len(train):,} rows from snapshots up to {t_last:%d %b %Y}, scoring {len(val):,} accounts at {v_snap:%d %b %Y} ...")
    model = cp.make_credit_model().fit(train[feats], train.default_6m)
    p = model.predict_proba(val[feats])[:, 1]
    y = val.default_6m.to_numpy().astype(int)
    expo = val.exposure_kwd.to_numpy().astype(float)
    n, n_def = len(val), int(y.sum())
    dpd = val.dpd_now.to_numpy().astype(float)
    cur = dpd == 0
    print(f"{n:,} accounts, {n_def} defaults ({100 * n_def / n:.2f}%), {int((y[cur] == 1).sum())} of them from accounts that were current")

    # ---- the official score, and our own copy of the pieces, cross-checked ------------------------------------
    truth = kit.credit_validation(data)
    assert set(truth.ids) == set(val.account_id), "validation accounts differ from the kit's local check"
    official = ds_scoring.score_credit(truth, dict(zip(val.account_id, p)), "all")
    mine = ds_scoring.CreditEval(p.tolist(), y.tolist(), expo.tolist()).metrics()
    assert abs(official["score"] - mine["score"]) < 1e-9
    print(f"official local check: score {official['score']:.3f} | skill {official['ap_skill']:.3f} | loss error {official['lce']:.3f}")

    # ---- two rankings ---------------------------------------------------------------------------------------
    rng = np.random.default_rng(SEED)
    scores = {"model": p, "late": dpd}
    tiebreak = {"model": expo, "late": rng.random(n)}        # lateness has huge ties (most accounts are current): break them at random
    ranks, orders = {}, {}
    for m in MODES:
        ranks[m], orders[m] = rank_desc(scores[m], tiebreak[m])
    ks = np.arange(0, KMAX + 1)
    curves, thr = {}, {}
    for m in MODES:
        o = orders[m]
        caught = np.concatenate([[0], np.cumsum(y[o] == 1)])[: KMAX + 1]
        caught_cur = np.concatenate([[0], np.cumsum((y[o] == 1) & cur[o])])[: KMAX + 1]
        loss = np.concatenate([[0.0], np.cumsum(expo[o] * (y[o] == 1))])[: KMAX + 1]
        curves[m] = {"caught": caught.tolist(), "caught_current": caught_cur.tolist(), "loss_kwd": np.round(loss, 1).tolist()}
        s_sorted = scores[m][o]
        edge = np.maximum(s_sorted[: KMAX + 1], 1e-9) if m == "model" else s_sorted[: KMAX + 1]
        thr[m] = np.round(np.concatenate([[edge[0] + (0.05 if m == "late" else 0)], (edge[:-1] + edge[1:]) / 2]), 6).tolist()
    thr["model"] = np.round(np.log10(np.maximum(np.array(thr["model"]), 1e-9)), 4).tolist()
    perfect = {"caught": np.minimum(ks, n_def).tolist()}

    # ---- calibration: ten equal groups sorted by risk (the official loss-error idea) -----------------------------
    order = np.argsort(p, kind="stable")
    groups = []
    for g in np.array_split(order, 10):
        groups.append({"n": int(len(g)), "mean_p": round(float(p[g].mean()), 5), "real_rate": round(float(y[g].mean()), 5),
                       "expected_kwd": round(float((expo[g] * p[g]).sum()), 0), "actual_kwd": round(float((expo[g] * y[g]).sum()), 0)})
    lce_mine = sum(abs(g["expected_kwd"] - g["actual_kwd"]) for g in groups) / sum(g["actual_kwd"] for g in groups)
    print(f"loss error from the ten groups: {lce_mine:.3f} (official {official['lce']:.3f})")

    # ---- what the model leans on: shuffle one feature group at a time on the validation accounts ------------------
    base_ap = average_precision_score(y, p)
    imp = []
    for g, cols in cp.CREDIT_FEATURE_GROUPS.items():
        cols = [c for c in cols if c in feats]
        drops = []
        for rep in range(3):
            xv = val[feats].copy()
            perm = np.random.default_rng(SEED + rep).permutation(n)
            xv[cols] = xv[cols].to_numpy()[perm]
            drops.append(base_ap - average_precision_score(y, model.predict_proba(xv)[:, 1]))
        imp.append({"group": g, "drop": round(float(np.mean(drops)), 4), "n": len(cols)})
    imp.sort(key=lambda r: -r["drop"])
    print("importance (drop in average precision):", [(r["group"], r["drop"]) for r in imp])

    # ---- which accounts to draw ----------------------------------------------------------------------------
    keep = (ranks["model"] <= TOP_N) | (y == 1)
    rest = np.where(~keep)[0]
    keep[rng.choice(rest, size=min(N_BULK, len(rest)), replace=False)] = True
    idx = np.where(keep)[0]
    print(f"drawing {len(idx):,} of {n:,} accounts (every default, the top {TOP_N:,} by risk, a random sample of the rest)")

    f = lambda col: val[col].to_numpy().astype(float)
    cash_to_sal = np.clip(np.nan_to_num(f("cash_to_sal"), nan=0.0), 0, 1.6)
    prod = acc.set_index("account_id").loc[val.account_id, "product"].map(PRODUCTS).to_numpy()
    r2 = lambda a, d=2: np.round(np.asarray(a, dtype=float)[idx], d).tolist()
    ri = lambda m: np.where(ranks[m][idx] <= KMAX, ranks[m][idx], 0).tolist()
    points = {
        "dpd": np.asarray(dpd)[idx].astype(int).tolist(),
        "lp": np.round(np.log10(np.maximum(p, 1e-6))[idx], 3).tolist(),
        "z": r2(cash_to_sal, 3),
        "y": y[idx].tolist(), "p": np.round(p[idx], 5).tolist(), "bal": r2(expo), "prod": prod[idx].astype(int).tolist(),
        "rank_model": ri("model"), "rank_late": ri("late"),
        "dpd_max": np.nan_to_num(f("dpd_max_6m"), nan=0)[idx].astype(int).tolist(),
        "short": np.nan_to_num(f("n_short_months_6m"), nan=0)[idx].astype(int).tolist(),
        "unpaid": np.nan_to_num(f("unpaid_months_6m"), nan=0)[idx].astype(int).tolist(),
        "sal3": r2(np.nan_to_num(f("sal_ratio_3m"), nan=1.0)),
        "cash3": r2(np.nan_to_num(f("cash_ratio_3m"), nan=1.0)),
        "balneg": np.nan_to_num(f("bal_neg_6m"), nan=0)[idx].astype(int).tolist(),
        "util": r2(np.nan_to_num(f("utilisation"), nan=0)),
        "other_late": np.nan_to_num(f("cust_other_accounts_late"), nan=0)[idx].astype(int).tolist(),
    }
    meta = {
        "title": "Credit early warning: who is heading for trouble",
        "source": "Competition data (the real data provided for the challenge)",
        "snapshot": f"{v_snap:%d %b %Y}", "outcome_window": f"{months[mpos[v_snap] + 1]:%b %Y} to {months[mpos[v_snap] + kit.WINDOW]:%b %Y}",
        "trained_before": f"{t_last:%d %b %Y}",
        "n_accounts": int(n), "n_defaults": n_def, "default_rate": round(n_def / n, 5),
        "n_current": int(cur.sum()), "defaults_current": int(((y == 1) & cur).sum()),
        "loss_kwd": round(float((expo * y).sum()), 0), "exposure_kwd": round(float(expo.sum()), 0),
        "score": round(official["score"], 4), "skill": round(official["ap_skill"], 4), "lce": round(min(1.0, official["lce"]), 4),
        "expected_loss_kwd": round(official["expected_loss_kwd"], 0), "actual_loss_kwd": round(official["actual_loss_kwd"], 0),
        "kmax": KMAX, "k_default": int(round(n * 0.05)), "n_drawn": int(len(idx)),
        "lp_min": round(float(np.floor(np.log10(max(p.min(), 1e-6)))), 0), "z_max": 1.6, "dpd_max_axis": 90,
        "bulk_note": f"grey cloud = a random {N_BULK:,} of the accounts that did not default",
    }
    payload = {"meta": meta, "modes": {"model": "Our model", "late": "Lateness only (a simple floor)"},
               "curves": curves, "perfect": perfect, "thr": thr, "calibration": groups, "importance": imp, "points": points}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("window.CREDIT_DATA = " + json.dumps(payload, separators=(",", ":")) + ";\n")
    k5 = meta["k_default"]
    for m in MODES:
        c = curves[m]
        print(f"  {m:5s} top {k5:,} accounts catch {c['caught'][k5]} of {n_def} defaults ({100 * c['caught'][k5] / n_def:.0f}%), "
              f"{c['caught_current'][k5]} of {meta['defaults_current']} from current accounts")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size / 1e6:.2f} MB)")


if __name__ == "__main__":
    main()
