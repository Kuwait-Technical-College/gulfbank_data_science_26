window.MODEL_INFO = {
 "library": {
  "name": "scikit-learn",
  "version": "1.9.0"
 },
 "source": "the saved model files",
 "fraud": {
  "estimator": "HistGradientBoostingClassifier",
  "members": 1,
  "settings": {
   "max_iter": 300,
   "max_depth": 6,
   "max_leaf_nodes": 31,
   "learning_rate": 0.06,
   "min_samples_leaf": 20,
   "l2_regularization": 1.0,
   "max_features": 1.0,
   "early_stopping": false,
   "random_state": 0
  },
  "signals": 68,
  "rules": [
   {
    "signal": "n_10m",
    "min": 3,
    "floor": 0.5
   },
   {
    "signal": "n_1h",
    "min": 5,
    "floor": 0.5
   },
   {
    "signal": "n_tiny_1h",
    "min": 3,
    "floor": 0.5
   }
  ],
  "tiny_kwd": 5.0,
  "anomaly_detector": false
 },
 "credit": {
  "estimator": "VotingClassifier",
  "member_estimator": "HistGradientBoostingClassifier",
  "voting": "soft",
  "weights": null,
  "members": [
   {
    "seed": 0,
    "trees": 500
   },
   {
    "seed": 1,
    "trees": 500
   },
   {
    "seed": 2,
    "trees": 500
   }
  ],
  "settings": {
   "max_iter": 500,
   "max_depth": 5,
   "max_leaf_nodes": 31,
   "learning_rate": 0.05,
   "min_samples_leaf": 40,
   "l2_regularization": 1.0,
   "max_features": 0.5,
   "early_stopping": false
  },
  "signals": 78
 }
};
