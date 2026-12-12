"""Credit half of the handover: score the test accounts with the saved model.

    python predict_credit.py DATA_DIR OUT_DIR [--model PATH]

Writes OUT_DIR/credit_submission.csv (account_id, p_default). It only LOADS the trained model; it never trains.
All the real work lives in credit_pipeline.py, which the notebook writes and also uses, so the notebook and this
script cannot disagree.

On the real day the manual wants everything in handover/predict.py: paste the contents of credit_pipeline.py into
that file (replace the `credit_features` skeleton) and call make_credit_submission() from its main().
"""
import argparse
import sys
from pathlib import Path

import joblib

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import credit_pipeline as cp  # noqa: E402


def main(data_dir: Path, out_dir: Path, model_path: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    model = joblib.load(model_path)
    submission = cp.make_credit_submission(cp.load_credit_tables(data_dir), model)
    submission.to_csv(out_dir / "credit_submission.csv", index=False)
    print("Wrote", out_dir / "credit_submission.csv", f"({len(submission):,} rows, mean p = {submission.p_default.mean():.4f})")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("data_dir", type=Path)
    ap.add_argument("out_dir", type=Path)
    ap.add_argument("--model", type=Path, default=HERE / "artifacts" / "credit_model.joblib")
    args = ap.parse_args()
    main(args.data_dir, args.out_dir, args.model)
