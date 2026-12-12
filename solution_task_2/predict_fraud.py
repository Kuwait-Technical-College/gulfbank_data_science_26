"""Fraud half of the handover: score the test transactions with the saved model.

    python predict_fraud.py DATA_DIR OUT_DIR [--model PATH] [--anomaly PATH]

Writes OUT_DIR/fraud_submission.csv (txn_id, p_fraud). It only LOADS trained artifacts -- it never trains.
All the real work lives in fraud_pipeline.py, which the notebook writes and also uses, so the notebook and
this script can never disagree. `--anomaly` is the OPTIONAL isolation-forest file from Phase 4c (off by default).

On the real day the manual wants everything in handover/predict.py: paste the contents of fraud_pipeline.py
(above its `if __name__` guard, if any) into that file and call make_submission() from its main().
"""
import argparse
import sys
from pathlib import Path

import joblib

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fraud_pipeline as fp  # noqa: E402


def main(data_dir: Path, out_dir: Path, model_path: Path, anomaly_path: Path = None) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    model = joblib.load(model_path)
    anomaly = joblib.load(anomaly_path) if anomaly_path else None
    tables = fp.load_tables(data_dir)
    submission = fp.make_submission(tables, model, anomaly=anomaly)
    submission.to_csv(out_dir / "fraud_submission.csv", index=False)
    print("Wrote", out_dir / "fraud_submission.csv", f"({len(submission):,} rows)")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir", type=Path)
    ap.add_argument("out_dir", type=Path)
    ap.add_argument("--model", type=Path, default=HERE / "artifacts" / "fraud_model.joblib")
    ap.add_argument("--anomaly", type=Path, default=None)
    args = ap.parse_args()
    main(args.data_dir, args.out_dir, args.model, args.anomaly)
