// What we used, tried and left out, in plain words (the "Models explained" page).
// The SETTINGS of the shipped models are not written here: tools/export_models.py reads them from the saved model files into
// public/data/model_info.js. The scores below are copied from the notebooks, so they are only as current as the last run of those:
//   fraud   solution_task_2/fraud_triage_solution.ipynb, Phase 4c (isolation forest) and Phase 4d (model size and CatBoost)
//   credit  the comment above CREDIT_MODEL_PARAMS in solution_task_1/credit_pipeline.py
// status: used | tried (tested, not shipped) | off (tested, switched off) | unused (never run)

export const SOURCES = {
  fraudNotebook: { label: 'Fraud notebook', path: 'solution_task_2/fraud_triage_solution.ipynb' },
  creditNotebook: { label: 'Credit notebook', path: 'solution_task_1/credit_early_warning_solution.ipynb' },
  fraudPipeline: { label: 'fraud_pipeline.py', path: 'solution_task_2/fraud_pipeline.py' },
  creditPipeline: { label: 'credit_pipeline.py', path: 'solution_task_1/credit_pipeline.py' },
};

export const LIBRARIES = [
  {
    id: 'hgb', name: 'HistGradientBoostingClassifier', library: 'scikit-learn', tasks: 'Fraud and credit', status: 'used',
    finding: 'The model in both tasks. It is built into scikit-learn, so the code we handed over needs nothing extra. It sorts each signal into bins first (a histogram), which keeps it fast on hundreds of thousands of rows, and it reads blank values directly.',
    sources: ['fraudPipeline', 'creditPipeline'],
  },
  {
    id: 'voting', name: 'VotingClassifier', library: 'scikit-learn', tasks: 'Credit', status: 'used',
    finding: 'Averages the chance of default from the three models (a \u201csoft\u201d vote). On three honest folds the final setup (78 signals, three models) scored 0.654 against 0.650 for the first version (58 signals, one model): within the noise of about 0.011, but never worse on any fold.',
    sources: ['creditPipeline'],
  },
  {
    id: 'iso', name: 'IsolationForest', library: 'scikit-learn', tasks: 'Fraud', status: 'off',
    finding: 'An \u201cis this payment unusual?\u201d detector that needs no labels. As a floor it raised too many false alarms: the tight-budget score fell from 0.957 to 0.482 when the 1% most unusual payments got a minimum chance. On its own it was far weaker (average precision 0.068 against 0.941). The three rules gave more protection per false alarm, so it stays off. It is still in the code.',
    sources: ['fraudNotebook'], where: 'Phase 4c',
  },
  {
    id: 'catboost', name: 'CatBoostClassifier', library: 'CatBoost', tasks: 'Fraud', status: 'tried',
    finding: 'A different boosted-trees library, tried at the same size (depth 6, 300 trees) on the same signals and folds. Mean of five monthly folds: 0.952, against 0.957 for the shipped model. Averaging the two gave 0.961 (+0.004), which is inside the month-to-month wobble and did not justify an extra library. CatBoost is not one of the kit\u2019s libraries.',
    sources: ['fraudNotebook'], where: 'Phase 4d',
  },
  {
    id: 'lightgbm', name: 'LGBMClassifier', library: 'LightGBM', tasks: 'Fraud and credit', status: 'unused',
    finding: 'Not installed in the environment we built the models in, so we never ran it. It is the same family as the scikit-learn model (histogram-based boosted trees). The credit notebook prints which of the two is available.',
    sources: ['creditNotebook'],
  },
];

// Why each model has the size it has.
export const WHY = {
  fraud: 'Medium-sized trees with early stopping off. With the clockwork-timing, device-age and usual-for-this-card signals, a bigger model added nothing: depth 8 with 600 trees scored 0.949 on the five monthly folds, against 0.957 for the shipped size. The gain is in the signals, not in the depth of the trees.',
  credit: 'Depth 5 with 500 trees at a gentle learning rate, each split looking at a random half of the signals. The three models differ only in their random seed, so averaging them smooths out the luck of any one draw.',
};

export const NOTES = {
  libraries: 'The kit\u2019s setup check looks for numpy, pandas and scikit-learn, so those are the libraries we can rely on in the organisers\u2019 workspace. Staying inside them means the model files we handed over load and run there without any extra install.',
  scores: 'Scores in the table are the notebooks\u2019 rolling-month checks (five monthly folds for fraud, three folds for credit), so they differ slightly from the official-budget scores on the Fraud and Credit pages.',
};
