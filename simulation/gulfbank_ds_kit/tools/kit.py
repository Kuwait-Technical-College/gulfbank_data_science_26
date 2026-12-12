"""
kit.py -- helper functions for the Gulf Bank Datathon Data Science Track (practice simulation).

This mirrors the real competition kit's `kit` module as described in the participant manual:
    import sys; sys.path.insert(0, "tools")
    import kit
    DATA = kit.data_dir()
    am = kit.read(DATA, "account_months")
    labels = kit.credit_labels(DATA, ["2025-03-31", "2025-11-30"])

Nothing in here should be considered "the answer" -- it only does the bookkeeping the manual says the
kit does for you (reading files, building credit labels from dpd history). Building features, training
models, and writing submissions is still entirely up to you.
"""
from __future__ import annotations

from pathlib import Path
from typing import Iterable, Optional

import pandas as pd

HERE = Path(__file__).resolve().parent
KIT_ROOT = HERE.parent  # .../gulfbank_ds_kit


def data_dir() -> Path:
    """Where the read-only data lives. Mirrors the real kit: data/ next to this tools/ folder."""
    d = KIT_ROOT / "data"
    if not d.exists():
        raise FileNotFoundError(
            f"The data folder {d} does not exist. Are you running from inside gulfbank_ds_kit? "
            f"Try: cd {KIT_ROOT}"
        )
    return d


def work_dir() -> Path:
    """Your own scratch space -- submissions should be written here before validating/uploading."""
    d = KIT_ROOT / "work"
    d.mkdir(parents=True, exist_ok=True)
    return d


def read(data: Path, name: str) -> pd.DataFrame:
    """Read one of the data files by name, preferring the faster parquet copy if present."""
    data = Path(data)
    parquet_path = data / f"{name}.parquet"
    csv_path = data / f"{name}.csv"
    if parquet_path.exists():
        df = pd.read_parquet(parquet_path)
    elif csv_path.exists():
        df = pd.read_csv(csv_path)
    else:
        raise FileNotFoundError(f"Could not find {name}.csv or {name}.parquet in {data}")
    if "month_end" in df.columns:
        df = df.copy()
        df["month_end"] = pd.to_datetime(df["month_end"])
    return df


def _month_ends(am: pd.DataFrame) -> list:
    return sorted(pd.to_datetime(am.month_end.unique()))


def credit_labels(
    data: Path,
    snapshots: Iterable[str],
    am: Optional[pd.DataFrame] = None,
    horizon_months: int = 6,
    default_dpd: int = 90,
) -> pd.DataFrame:
    """
    Build credit early-warning labels the same way the real kit does.

    For each snapshot month-end you give it:
      - take every account that EXISTS at the snapshot and is NOT YET `default_dpd`+ days past due,
      - look at the next `horizon_months` month-ends,
      - default_6m = 1 if dpd ever reaches `default_dpd`+ in that window, else 0.

    Returns one row per (snapshot, account) with columns:
        snapshot, account_id, default_6m, exposure_kwd (the balance at the snapshot)

    Raises a ValueError if a snapshot doesn't have `horizon_months` of future data available (exactly
    like the real kit: you cannot label a snapshot too close to the end of history).
    """
    if am is None:
        am = read(data, "account_months")
    months = _month_ends(am)
    out_frames = []

    for snap_str in snapshots:
        snap = pd.Timestamp(snap_str)
        if snap not in months:
            raise ValueError(f"{snap_str} is not a month-end present in account_months.month_end")
        t = months.index(snap)
        if t + horizon_months >= len(months):
            last_ok = months[len(months) - horizon_months - 1].date()
            raise ValueError(
                f"Snapshot {snap_str} needs {horizon_months} month-ends after it, but the data doesn't "
                f"go far enough. The last usable snapshot is {last_ok}."
            )

        at_snap = am[am.month_end == snap]
        eligible = at_snap.loc[at_snap.dpd < default_dpd, ["account_id", "balance"]].rename(
            columns={"balance": "exposure_kwd"}
        )

        future_window = months[t + 1 : t + 1 + horizon_months]
        future = am[am.month_end.isin(future_window) & am.account_id.isin(eligible.account_id)]
        defaulted_ids = set(future.loc[future.dpd >= default_dpd, "account_id"])

        eligible = eligible.copy()
        eligible["snapshot"] = snap.date().isoformat()
        eligible["default_6m"] = eligible.account_id.isin(defaulted_ids).astype(int)
        out_frames.append(eligible[["snapshot", "account_id", "default_6m", "exposure_kwd"]])

    return pd.concat(out_frames, ignore_index=True)


def last_usable_credit_snapshot(data: Path, am: Optional[pd.DataFrame] = None, horizon_months: int = 6) -> str:
    """Handy helper: what's the latest snapshot date you're allowed to build labels for?"""
    if am is None:
        am = read(data, "account_months")
    months = _month_ends(am)
    return months[len(months) - horizon_months - 1].date().isoformat()
