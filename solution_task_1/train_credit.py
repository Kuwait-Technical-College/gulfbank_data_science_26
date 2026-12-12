"""Train the final credit model on the data in the kit and save it (the same final fit as the notebook).

    python train_credit.py DATA_DIR MODEL_PATH        e.g.  python work/train_credit.py data handover/models/credit.joblib

Uses every snapshot that has six month-ends of follow-up, all CREDIT_FEATURES, and the settings in credit_pipeline.py.
Run it in the environment that will run predict_credit.py so the saved model matches that scikit-learn version.
"""
import sys
from pathlib import Path

import joblib
import pandas as pd

HERE = Path(__file__).resolve().parent
KIT_TOOLS = next((p for p in (Path.cwd() / "tools", HERE.parent / "tools", HERE.parent / "simulation" / "gulfbank_ds_kit" / "tools")
                  if (p / "kit.py").exists()), None)
if KIT_TOOLS is None:
    sys.exit("Run this from the kit folder (the one that contains tools/kit.py).")
sys.path.insert(0, str(KIT_TOOLS))
sys.path.insert(0, str(HERE))
import credit_pipeline as cp  # noqa: E402
import kit  # noqa: E402


def main(data_dir: Path, model_path: Path) -> None:
    tables = cp.load_credit_tables(data_dir)
    am = tables["account_months"]
    months = sorted(am["month_end"].unique())
    snapshots = [pd.Timestamp(m).date().isoformat() for m in months[: len(months) - kit.WINDOW]]
    labels = kit.credit_labels(data_dir, snapshots, am=am.assign(month_end=am["month_end"].dt.strftime("%Y-%m-%d")))
    panel = cp.build_panel(am, tables["customer_months"], tables["accounts"])
    train = cp.training_table(panel, labels)
    use = [c for c in cp.CREDIT_FEATURES if train[c].notna().any()]
    if use != cp.CREDIT_FEATURES:
        print("dropping empty features:", sorted(set(cp.CREDIT_FEATURES) - set(use)))
    model = cp.make_credit_model().fit(train[use], train["default_6m"])
    model_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(model, model_path)
    print(f"Saved {model_path} (trained on {len(train):,} rows, {len(snapshots)} snapshots, {len(use)} features)")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("Usage: python train_credit.py DATA_DIR MODEL_PATH")
    main(Path(sys.argv[1]), Path(sys.argv[2]))
