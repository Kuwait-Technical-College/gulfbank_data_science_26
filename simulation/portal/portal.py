#!/usr/bin/env python3
"""
portal.py -- a local stand-in for the real competition portal (team page uploads + leaderboard).

It never sees your code or your model -- only the prediction files you "upload" -- exactly like the
real portal. It uses the SECRET answer key in ../answer_key/ (which real participants never see) to
score you, the same way the organizers' server does.

Commands:
    python portal.py init TEAM
    python portal.py upload TEAM credit            gulfbank_ds_kit/work/credit_submission.csv
    python portal.py upload TEAM fraud              gulfbank_ds_kit/work/fraud_submission.csv
    python portal.py upload TEAM robustness_credit  new_out/credit_submission.csv
    python portal.py upload TEAM robustness_fraud   new_out/fraud_submission.csv
    python portal.py status TEAM
    python portal.py select TEAM credit 2            # pick upload #2 as the one that counts (optional)
    python portal.py finalize TEAM                   # reveal the official (post-16:00) score

Limits (same as the real event): 10 uploads per hour, 40 uploads in total, per team. A file that fails
validation does not use an upload.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
SIM_ROOT = HERE.parent
KIT_TOOLS = SIM_ROOT / "gulfbank_ds_kit" / "tools"
ANSWER_KEY = SIM_ROOT / "answer_key"
STATE_DIR = HERE / "state"

sys.path.insert(0, str(KIT_TOOLS))
import ds_scoring  # noqa: E402

MAIN_DATA = SIM_ROOT / "gulfbank_ds_kit" / "data"
NEW_DATA_DEFAULT = SIM_ROOT / "new_portfolio_release" / "gulfbank_ds_new_portfolio"

TOTAL_UPLOAD_LIMIT = 40
HOURLY_UPLOAD_LIMIT = 10

SLOT_INFO = {
    "credit": {"id_col": "account_id", "score_col": "p_default", "label": "Task 1 - Credit early warning"},
    "fraud": {"id_col": "txn_id", "score_col": "p_fraud", "label": "Task 2 - Fraud triage"},
    "robustness_credit": {"id_col": "account_id", "score_col": "p_default", "label": "Robustness - Credit (new portfolio)"},
    "robustness_fraud": {"id_col": "txn_id", "score_col": "p_fraud", "label": "Robustness - Fraud (new portfolio)"},
}


def _state_path(team: str) -> Path:
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    return STATE_DIR / f"{team}.json"


def _load_state(team: str) -> dict:
    path = _state_path(team)
    if not path.exists():
        sys.exit(f"No team '{team}' found. Run: python portal.py init {team}")
    return json.loads(path.read_text())


def _save_state(team: str, state: dict) -> None:
    _state_path(team).write_text(json.dumps(state, indent=2, default=str))


def cmd_init(args):
    path = _state_path(args.team)
    if path.exists() and not args.force:
        sys.exit(f"Team '{args.team}' already exists. Use --force to reset it.")
    state = {"team": args.team, "created_at": datetime.now().isoformat(), "uploads": {k: [] for k in SLOT_INFO}}
    _save_state(args.team, state)
    print(f"Team '{args.team}' created. {TOTAL_UPLOAD_LIMIT} uploads total, {HOURLY_UPLOAD_LIMIT}/hour.")


def _count_recent_uploads(state: dict) -> tuple[int, int]:
    all_ts = []
    for uploads in state["uploads"].values():
        all_ts.extend(u["timestamp"] for u in uploads)
    total = len(all_ts)
    now = datetime.now()
    recent = sum(1 for t in all_ts if now - datetime.fromisoformat(t) < timedelta(hours=1))
    return total, recent


def _validate_format(df: pd.DataFrame, slot: str, id_universe: set) -> str | None:
    info = SLOT_INFO[slot]
    id_col, score_col = info["id_col"], info["score_col"]
    if id_col not in df.columns or score_col not in df.columns:
        return f"columns must be {id_col},{score_col} -- got {list(df.columns)}"
    if df[id_col].isna().any():
        return f"{id_col} has missing values"
    ids = df[id_col].astype(str)
    if ids.duplicated().any():
        return f"{id_col} has duplicate rows -- every ID must appear exactly once"
    missing = id_universe - set(ids)
    extra = set(ids) - id_universe
    if missing:
        return f"{len(missing)} required IDs are missing from your file"
    if extra:
        return f"your file has {len(extra)} IDs that don't belong to this test set"
    if df[score_col].isna().any():
        return f"{score_col} has missing values"
    try:
        scores = df[score_col].astype(float)
    except Exception:
        return f"{score_col} has non-numeric values"
    if (scores < 0).any() or (scores > 1).any():
        return f"{score_col} must be between 0 and 1"
    return None


def _score_main(slot: str, df: pd.DataFrame) -> dict:
    task = "credit" if slot == "credit" else "fraud"
    if task == "credit":
        ans = pd.read_csv(ANSWER_KEY / "credit_test_answers.csv")
        merged = ans.merge(df, on="account_id", how="left")
        is_board = ds_scoring.board_split(len(merged), seed=2026)
        board = merged[is_board]
        final = merged[~is_board]
        board_r = ds_scoring.credit_score(board.true_default_6m.to_numpy(), board.p_default.to_numpy(), board.balance_may2026.to_numpy())
        final_r = ds_scoring.credit_score(final.true_default_6m.to_numpy(), final.p_default.to_numpy(), final.balance_may2026.to_numpy())
        return {
            "board_score": board_r.score, "final_score": final_r.score,
            "board_skill": board_r.skill, "board_loss_error": board_r.loss_error,
        }
    else:
        ans = pd.read_csv(ANSWER_KEY / "fraud_test_answers.csv")
        merged = ans.merge(df, on="txn_id", how="left")
        is_board = ds_scoring.board_split(len(merged), seed=4042)
        board = merged[is_board]
        final = merged[~is_board]
        board_r = ds_scoring.fraud_score(board.true_is_fraud.to_numpy(), board.p_fraud.to_numpy(), board.amount_kwd.to_numpy())
        final_r = ds_scoring.fraud_score(final.true_is_fraud.to_numpy(), final.p_fraud.to_numpy(), final.amount_kwd.to_numpy())
        return {
            "board_score": board_r.score, "final_score": final_r.score,
            "board_net_saved": board_r.net_saved, "board_k": board_r.k,
        }


def _score_new_portfolio(slot: str, df: pd.DataFrame) -> dict:
    """The new portfolio is scored once, in full -- no board/30%-final split (it's released too late
    in the day for that distinction to matter)."""
    task = "credit" if "credit" in slot else "fraud"
    new_answers = ANSWER_KEY / "new_portfolio"
    if task == "credit":
        ans = pd.read_csv(new_answers / "credit_test_answers.csv")
        merged = ans.merge(df, on="account_id", how="left")
        r = ds_scoring.credit_score(merged.true_default_6m.to_numpy(), merged.p_default.to_numpy(), merged.balance_may2026.to_numpy())
        return {"score": r.score, "skill": r.skill, "loss_error": r.loss_error}
    else:
        ans = pd.read_csv(new_answers / "fraud_test_answers.csv")
        merged = ans.merge(df, on="txn_id", how="left")
        r = ds_scoring.fraud_score(merged.true_is_fraud.to_numpy(), merged.p_fraud.to_numpy(), merged.amount_kwd.to_numpy())
        return {"score": r.score, "net_saved": r.net_saved, "k": r.k}


def cmd_upload(args):
    state = _load_state(args.team)
    slot = args.slot
    if slot not in SLOT_INFO:
        sys.exit(f"Unknown slot '{slot}'. Choose from: {list(SLOT_INFO)}")

    path = Path(args.file)
    if not path.exists():
        sys.exit(f"File not found: {path}")

    is_robustness = slot.startswith("robustness")
    data_dir = Path(args.data) if args.data else (NEW_DATA_DEFAULT if is_robustness else MAIN_DATA)
    id_file = "credit_test_accounts" if "credit" in slot else "fraud_test_ids"
    id_col = SLOT_INFO[slot]["id_col"]
    id_universe = set(pd.read_csv(data_dir / f"{id_file}.csv")[id_col].astype(str))

    try:
        df = pd.read_csv(path)
    except Exception as e:
        print(f"✗ Not accepted: could not read {path} as CSV ({e})")
        sys.exit(1)

    problem = _validate_format(df, slot, id_universe)
    if problem:
        print(f"✗ Not accepted: {problem}")
        print("(This does not use an upload. Run tools/validate_submission.py for a full report.)")
        sys.exit(1)

    total, recent = _count_recent_uploads(state)
    if not args.ignore_limits:
        if total >= TOTAL_UPLOAD_LIMIT:
            sys.exit(f"✗ Uploads are closed: your team already used all {TOTAL_UPLOAD_LIMIT} uploads.")
        if recent >= HOURLY_UPLOAD_LIMIT:
            sys.exit(f"✗ Hourly limit reached ({HOURLY_UPLOAD_LIMIT}/hour). Try again later.")

    if is_robustness:
        result = _score_new_portfolio(slot, df)
        record = {"timestamp": datetime.now().isoformat(), "file": str(path), **result}
        state["uploads"][slot].append(record)
        _save_state(args.team, state)
        print(f"✓ Accepted: {SLOT_INFO[slot]['label']}")
        print(f"Score: {result['score']:.3f} (0 to 1)")
    else:
        result = _score_main(slot, df)
        record = {"timestamp": datetime.now().isoformat(), "file": str(path), **result}
        state["uploads"][slot].append(record)
        _save_state(args.team, state)
        print(f"✓ Accepted: {SLOT_INFO[slot]['label']}")
        print(f"Score on the board part: {result['board_score']:.3f} (0 to 1)")
        if slot == "credit":
            print(f"ranking skill {result['board_skill']:.3f} · calibration error {result['board_loss_error']:.3f}")
        else:
            print(f"K reviewed {result['board_k']} · net saved on board {result['board_net_saved']:.1f} KWD")
        print("(The final score, on the other 70% of the test data, is revealed by `finalize` after 16:00.)")

    total, recent = _count_recent_uploads(state)
    print(f"\nUploads used: {total}/{TOTAL_UPLOAD_LIMIT} total, {recent}/{HOURLY_UPLOAD_LIMIT} this hour.")


def cmd_status(args):
    state = _load_state(args.team)
    total, recent = _count_recent_uploads(state)
    print(f"Team: {state['team']}")
    print(f"Uploads used: {total}/{TOTAL_UPLOAD_LIMIT} total, {recent}/{HOURLY_UPLOAD_LIMIT} this hour.\n")
    for slot, info in SLOT_INFO.items():
        uploads = state["uploads"][slot]
        print(f"[{slot}] {info['label']} -- {len(uploads)} upload(s)")
        if not uploads:
            print("    (none yet)")
            continue
        best_idx = max(range(len(uploads)), key=lambda i: uploads[i].get("board_score", uploads[i].get("score", 0)))
        selected_idx = state.get("selected", {}).get(slot, best_idx)
        for i, u in enumerate(uploads):
            marker = " <- counts" if i == selected_idx else ""
            score_desc = f"board={u['board_score']:.3f}" if "board_score" in u else f"score={u['score']:.3f}"
            print(f"    #{i}: {u['timestamp'][:19]}  {score_desc}{marker}")
        print()


def cmd_select(args):
    state = _load_state(args.team)
    uploads = state["uploads"].get(args.slot, [])
    if not (0 <= args.index < len(uploads)):
        sys.exit(f"Upload #{args.index} does not exist for slot {args.slot} (have {len(uploads)}).")
    state.setdefault("selected", {})[args.slot] = args.index
    _save_state(args.team, state)
    print(f"Upload #{args.index} in slot '{args.slot}' now counts for scoring.")


def cmd_finalize(args):
    state = _load_state(args.team)

    def picked(slot):
        uploads = state["uploads"][slot]
        if not uploads:
            return None
        best_idx = max(range(len(uploads)), key=lambda i: uploads[i].get("board_score", uploads[i].get("score", 0)))
        idx = state.get("selected", {}).get(slot, best_idx)
        return uploads[idx]

    credit = picked("credit")
    fraud = picked("fraud")
    rob_credit = picked("robustness_credit")
    rob_fraud = picked("robustness_fraud")

    credit_final = credit["final_score"] if credit else 0.0
    fraud_final = fraud["final_score"] if fraud else 0.0
    credit_new = rob_credit["score"] if rob_credit else 0.0
    fraud_new = rob_fraud["score"] if rob_fraud else 0.0

    credit_robust = min(credit_final, credit_new)
    fraud_robust = min(fraud_final, fraud_new)

    credit_points = 28 * credit_final
    fraud_points = 28 * fraud_final
    robustness_points = 4 * credit_robust + 10 * fraud_robust
    total = credit_points + fraud_points + robustness_points

    print("=" * 60)
    print(f"FINAL (official) score for team '{state['team']}' -- computed on the other 70% of the test data")
    print("=" * 60)
    print(f"Task 1 Credit   : final_score={credit_final:.3f}  -> {credit_points:.2f} / 28 points")
    print(f"Task 2 Fraud    : final_score={fraud_final:.3f}  -> {fraud_points:.2f} / 28 points")
    print(f"Robustness      : credit(min of {credit_final:.3f}, {credit_new:.3f})={credit_robust:.3f}, "
          f"fraud(min of {fraud_final:.3f}, {fraud_new:.3f})={fraud_robust:.3f}")
    print(f"                -> {robustness_points:.2f} / 14 points")
    print("-" * 60)
    print(f"AUTOMATED TOTAL : {total:.2f} / 70 points")
    print("=" * 60)
    if not rob_credit or not rob_fraud:
        print("Note: missing a robustness upload scores 0 for that task's robustness points, as in the real event.")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("init")
    s.add_argument("team")
    s.add_argument("--force", action="store_true")
    s.set_defaults(func=cmd_init)

    s = sub.add_parser("upload")
    s.add_argument("team")
    s.add_argument("slot", choices=list(SLOT_INFO))
    s.add_argument("file")
    s.add_argument("--data", default=None, help="override data folder (for custom --data paths)")
    s.add_argument("--ignore-limits", action="store_true", help="skip the 10/hour, 40-total upload limits")
    s.set_defaults(func=cmd_upload)

    s = sub.add_parser("status")
    s.add_argument("team")
    s.set_defaults(func=cmd_status)

    s = sub.add_parser("select")
    s.add_argument("team")
    s.add_argument("slot", choices=list(SLOT_INFO))
    s.add_argument("index", type=int)
    s.set_defaults(func=cmd_select)

    s = sub.add_parser("finalize")
    s.add_argument("team")
    s.set_defaults(func=cmd_finalize)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
