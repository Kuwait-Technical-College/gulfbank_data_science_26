"""
ds_scoring.py -- the exact scoring code used both by tools/local_score.py (your own machine) and by
simulation/portal/score_submission.py (the practice "online portal"). Keeping this logic in one place
means your local check and the "official" score are always computed identically, just like the real
Gulf Bank Datathon kit promises.

Task 1 (credit):   score = skill * (1 - 0.3 * loss_error)
Task 2 (fraud):    score = net_saved(your top 0.5%) / net_saved(a perfect top 0.5%)

See docs/05-scoring-formulas-explained.md in the project root for the worked-by-hand explanation.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.metrics import average_precision_score

N_LOSS_GROUPS = 10
REVIEW_BUDGET_FRACTION = 0.005  # the fraud team can review 0.5% of transactions
REVIEW_COST_KWD = 2.0


@dataclass
class CreditScoreResult:
    score: float
    skill: float
    loss_error: float
    default_rate: float
    n: int

    def describe(self) -> str:
        return (
            f"Score: {self.score:.3f}  (0 to 1)\n"
            f"  ranking skill       : {self.skill:.3f}\n"
            f"  loss (calibration) error: {self.loss_error:.3f}\n"
            f"  real default rate   : {self.default_rate:.4f}  over n={self.n} accounts"
        )


@dataclass
class FraudScoreResult:
    score: float
    net_saved: float
    perfect_saved: float
    k: int
    n_fraud_caught: int
    n_fraud_total: int

    def describe(self) -> str:
        return (
            f"Score: {self.score:.3f}  (0 to 1)\n"
            f"  reviewed (K = 0.5%) : {self.k}\n"
            f"  net saved           : {self.net_saved:.1f} KWD\n"
            f"  perfect net saved   : {self.perfect_saved:.1f} KWD\n"
            f"  fraud caught in top : {self.n_fraud_caught} of {self.n_fraud_total} total frauds in this set"
        )


def credit_score(y_true: np.ndarray, p_pred: np.ndarray, exposure_kwd: np.ndarray) -> CreditScoreResult:
    """
    y_true        : 1/0 array, did the account really default in the next 6 month-ends
    p_pred        : your predicted chance of default (0 to 1)
    exposure_kwd  : the balance at the snapshot, used to turn chance into expected KWD loss
    """
    y_true = np.asarray(y_true, dtype=float)
    p_pred = np.asarray(p_pred, dtype=float)
    exposure_kwd = np.asarray(exposure_kwd, dtype=float)
    n = len(y_true)
    rate = float(y_true.mean())

    if rate <= 0 or rate >= 1:
        # Degenerate set (no positives, or all positives) -- AP isn't meaningful; treat skill as 0.
        skill = 0.0
    else:
        ap = float(average_precision_score(y_true, p_pred))
        skill = (ap - rate) / (1 - rate)
        skill = max(skill, 0.0)  # "negative skill counts as 0"

    # ---- loss error: 10 equal-sized groups sorted by p_pred, compare expected vs real loss ----
    order = np.argsort(-p_pred)  # highest predicted risk first (order doesn't affect the math, just tidy)
    y_sorted = y_true[order]
    exp_sorted = exposure_kwd[order]
    p_sorted = p_pred[order]

    group_edges = np.linspace(0, n, N_LOSS_GROUPS + 1).astype(int)
    total_real_loss = float((y_true * exposure_kwd).sum())
    gap_sum = 0.0
    if total_real_loss > 0:
        for g in range(N_LOSS_GROUPS):
            lo, hi = group_edges[g], group_edges[g + 1]
            if hi <= lo:
                continue
            expected_loss = float((p_sorted[lo:hi] * exp_sorted[lo:hi]).sum())
            real_loss = float((y_sorted[lo:hi] * exp_sorted[lo:hi]).sum())
            gap_sum += abs(expected_loss - real_loss)
        loss_error = min(gap_sum / total_real_loss, 1.0)
    else:
        loss_error = 1.0 if gap_sum > 0 else 0.0

    score = skill * (1 - 0.3 * loss_error)
    return CreditScoreResult(score=score, skill=skill, loss_error=loss_error, default_rate=rate, n=n)


def fraud_score(is_fraud: np.ndarray, p_fraud: np.ndarray, amount_kwd: np.ndarray) -> FraudScoreResult:
    """
    is_fraud    : 1/0 array, the real label
    p_fraud     : your score, higher = review first (does not need to be a calibrated probability)
    amount_kwd  : the transaction amount
    """
    is_fraud = np.asarray(is_fraud, dtype=float)
    p_fraud = np.asarray(p_fraud, dtype=float)
    amount_kwd = np.asarray(amount_kwd, dtype=float)
    n = len(is_fraud)
    k = int(REVIEW_BUDGET_FRACTION * n)
    k = max(k, 0)

    if k == 0:
        return FraudScoreResult(score=0.0, net_saved=0.0, perfect_saved=0.0, k=0,
                                 n_fraud_caught=0, n_fraud_total=int(is_fraud.sum()))

    order = np.argsort(-p_fraud)
    top_idx = order[:k]
    caught_amount = float(amount_kwd[top_idx][is_fraud[top_idx] == 1].sum())
    net_saved = caught_amount - REVIEW_COST_KWD * k

    fraud_amounts = amount_kwd[is_fraud == 1]
    perfect_amount = float(np.sort(fraud_amounts)[::-1][:k].sum())
    perfect_saved = perfect_amount - REVIEW_COST_KWD * k

    if perfect_saved <= 0:
        score = 0.0
    else:
        score = max(net_saved / perfect_saved, 0.0)
        score = min(score, 1.0)

    return FraudScoreResult(
        score=score,
        net_saved=net_saved,
        perfect_saved=perfect_saved,
        k=k,
        n_fraud_caught=int(is_fraud[top_idx].sum()),
        n_fraud_total=int(is_fraud.sum()),
    )


def board_split(n: int, seed: int = 2026, board_fraction: float = 0.30) -> np.ndarray:
    """
    Deterministically split n rows into 'board' (True) vs 'final' (False), mimicking the real portal's
    30%-board / 70%-final split. Same seed -> same split every time, for a given n, so re-scoring the
    same test set is stable.
    """
    rng = np.random.default_rng(seed)
    is_board = np.zeros(n, dtype=bool)
    n_board = int(round(n * board_fraction))
    idx = rng.choice(n, size=n_board, replace=False)
    is_board[idx] = True
    return is_board
