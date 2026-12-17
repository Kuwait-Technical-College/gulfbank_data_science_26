#!/usr/bin/env python3
"""Export the settings of the two shipped models for the dashboard's "Models explained" page (/models).

    python3 dashboard/tools/export_models.py

The settings are read from the model files we handed over (simulation/gulfbank_ds_kit/handover/models/credit.joblib and
fraud.joblib), so the page describes exactly what the organisers ran. Those files are not in git: when they are missing, the
settings come from the pipelines' own factory functions (make_model, make_credit_model) instead. The saved models are compared
with the pipelines (a difference is printed as a WARNING) and the rule thresholds are found by probing rule_p, so the page cannot
drift from the code. Nothing is trained: this takes a few seconds.

Output: dashboard/public/data/model_info.js (window.MODEL_INFO = {...}), loaded on demand by dashboard/src/data.js.
"""
import inspect
import json
import sys
from pathlib import Path

import joblib
import pandas as pd
import sklearn

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "solution_task_1"))
sys.path.insert(0, str(ROOT / "solution_task_2"))
sys.path.insert(0, str(ROOT / "simulation" / "gulfbank_ds_kit" / "tools"))
import credit_pipeline as cp   # noqa: E402
import fraud_pipeline as fp    # noqa: E402

HANDOVER = ROOT / "simulation" / "gulfbank_ds_kit" / "handover" / "models"
OUT = ROOT / "dashboard" / "public" / "data" / "model_info.js"
SHOWN = ["max_iter", "max_depth", "max_leaf_nodes", "learning_rate", "min_samples_leaf",
         "l2_regularization", "max_features", "early_stopping", "random_state"]
RULE_SIGNALS = ("n_10m", "n_1h", "n_tiny_1h")      # the columns rule_p reads


def warn(message):
    print(f"WARNING: {message}", file=sys.stderr)


def settings(estimator):
    """The hyper-parameters worth showing, as plain Python values."""
    params = estimator.get_params()
    return {k: params[k] for k in SHOWN}


def saved_or_built(name, build):
    """The model file we handed over when it exists, else a fresh unfitted model from the pipeline. Also says which."""
    path = HANDOVER / f"{name}.joblib"
    if path.exists():
        return joblib.load(path), True
    return build(), False


def trained_with(model):
    """The scikit-learn version that built a saved model (pickles remember it)."""
    return model.__dict__.get("_sklearn_version") or sklearn.__version__


def probe(signal):
    """The smallest value of `signal` that makes rule_p fire (every other column 0) and the minimum chance it sets."""
    for k in range(1, 200):
        row = pd.DataFrame({c: [k if c == signal else 0] for c in RULE_SIGNALS})
        floor = float(fp.rule_p(row)[0])
        if floor > 0:
            return {"signal": signal, "min": k, "floor": floor}
    raise SystemExit(f"rule_p never fires on {signal}: update RULE_SIGNALS in this script")


def fraud_info():
    model, saved = saved_or_built("fraud", fp.make_model)
    if settings(model) != settings(fp.make_model()):
        warn("the saved fraud model differs from fp.make_model(): " + json.dumps(settings(model)))
    columns = list(getattr(model, "feature_names_in_", fp.model_features()))
    if columns != fp.model_features():
        warn("the saved fraud model reads different columns from fp.model_features()")
    return saved, trained_with(model), {
        "estimator": type(model).__name__,
        "members": 1,
        "settings": settings(model),
        "signals": len(columns),
        "rules": [probe(s) for s in RULE_SIGNALS],
        "tiny_kwd": fp.TINY_KWD,
        # the optional isolation-forest floor is off unless make_submission is called with anomaly=...
        "anomaly_detector": inspect.signature(fp.make_submission).parameters["anomaly"].default is not None,
    }


def credit_info():
    model, saved = saved_or_built("credit", cp.make_credit_model)
    members = list(getattr(model, "estimators_", None) or [e for _, e in model.estimators])
    shared = {json.dumps({k: v for k, v in settings(e).items() if k != "random_state"}, sort_keys=True) for e in members}
    if len(shared) != 1:
        warn("the three credit models differ in more than their random seed")
    if [settings(e) for e in members] != [settings(e) for _, e in cp.make_credit_model().estimators]:
        warn("the saved credit model differs from cp.make_credit_model()")
    signals = len(members[0].feature_names_in_) if hasattr(members[0], "feature_names_in_") else len(cp.CREDIT_FEATURES)
    return saved, trained_with(model), {
        "estimator": type(model).__name__,
        "member_estimator": type(members[0]).__name__,
        "voting": model.voting,
        "weights": None if model.weights is None else list(model.weights),
        "members": [{"seed": settings(e)["random_state"], "trees": int(getattr(e, "n_iter_", settings(e)["max_iter"]))} for e in members],
        "settings": {k: v for k, v in settings(members[0]).items() if k != "random_state"},
        "signals": signals,
    }


def main():
    fraud_saved, fraud_version, fraud = fraud_info()
    credit_saved, credit_version, credit = credit_info()
    if fraud_version != credit_version:
        warn(f"the two models were saved by different scikit-learn versions ({fraud_version}, {credit_version})")
    if fraud_version != sklearn.__version__:
        warn(f"the models were saved by scikit-learn {fraud_version} but this is {sklearn.__version__}")
    info = {
        "library": {"name": "scikit-learn", "version": fraud_version},
        "source": "the saved model files" if fraud_saved and credit_saved else "the pipeline code (the saved model files were not found)",
        "fraud": fraud,
        "credit": credit,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("window.MODEL_INFO = " + json.dumps(info, indent=1) + ";\n")
    print(f"wrote {OUT.relative_to(ROOT)} from {info['source']}")
    print(f"  fraud : {fraud['estimator']}, {fraud['settings']['max_iter']} trees, {fraud['signals']} signals, "
          f"{len(fraud['rules'])} rules, isolation forest {'on' if fraud['anomaly_detector'] else 'off'}")
    print(f"  credit: {credit['estimator']} ({credit['voting']}) of {len(credit['members'])} x {credit['member_estimator']}, "
          f"{credit['members'][0]['trees']} trees each, {credit['signals']} signals")


if __name__ == "__main__":
    main()
