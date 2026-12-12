"""Train the final fraud model on the data in the kit and save it (the same final fit as the notebook).

    python train_fraud.py DATA_DIR MODEL_PATH        e.g.  python work/train_fraud.py data handover/models/fraud.joblib

Uses every labelled transaction in fraud_train_labels.csv, the model columns and the settings in fraud_pipeline.py.
Run it in the environment that will run predict_fraud.py so the saved model matches that scikit-learn version.
"""
import sys
from pathlib import Path

import joblib
import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import fraud_pipeline as fp  # noqa: E402


def main(data_dir: Path, model_path: Path) -> None:
    tables = fp.load_tables(data_dir)
    F = fp.build_features(tables["transactions"], tables["merchants"], tables["accounts"], tables["customers"])
    labels = pd.read_csv(Path(data_dir) / "fraud_train_labels.csv")
    X = F.loc[labels["txn_id"], fp.model_features()]
    model = fp.make_model().fit(X, labels["is_fraud"].to_numpy())
    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, model_path)
    print(f"Saved {model_path} (trained on {len(X):,} rows, {int(labels['is_fraud'].sum()):,} frauds, {X.shape[1]} features)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python train_fraud.py DATA_DIR MODEL_PATH")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
