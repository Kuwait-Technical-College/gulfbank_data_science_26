# 1. Glossary for Beginners

Everything here is explained as if you'd never heard the term before. Each entry ties back to how it's
used in *this* competition.

## The absolute basics

**Model.** A program that has learned a pattern from past examples and can make predictions about new
cases. In our case: "given what we know about this loan today, what's the chance it goes bad?" We don't
hand-write the rules; the model learns them from thousands of historical examples.

**Features.** The input numbers we feed the model about each row (account, transaction, etc.) — for
example "days past due right now", "balance divided by credit limit", "how many payments in the last
hour". Choosing and building good features (*feature engineering*) is most of the real work in this
competition — the model-fitting step itself is a couple of lines of code.

**Label / target.** The correct answer we want the model to learn to predict. For Task 1 the label is
`default_6m` (1 if the account went 90+ days late within 6 months, else 0). For Task 2 the label is
`is_fraud` (1 if the transaction was fraud). A row with a known label is called a **training example**.

**Training.** Showing the model many (features, label) pairs so it can learn the relationship. After
training, the model can take features it has *never seen the label for* and output a prediction.

**Training set / test set.** The training set has known labels (we built them, or were given them). The
test set is what we must predict for — we send in *only* the chance/score, never the label, because we
(and the organizers) don't know the true answer for the future period.

**Snapshot.** A specific past month-end we pretend is "today" in order to manufacture a training example.
Explained in detail in [03-task1-credit-early-warning.md](03-task1-credit-early-warning.md) — this is the
single most important idea in Task 1, because there is no ready-made label file for credit.

## Why "chance" (probability) and not just "yes/no"

Instead of predicting a hard 0/1 answer, we predict a **probability** between 0 and 1 (e.g. `0.03` means
"about a 3-in-100 chance"). This is important for two reasons:

1. **Ranking.** The bank wants to know *which* accounts/transactions are riskiest relative to each other,
   so it can act on the worst ones first with limited staff time.
2. **Real-world decisions depend on the actual number, not just the order.** The bank sets aside money
   (provisions) based on the expected loss, so `0.03` must really mean "3 in 100", not just "riskier than
   `0.02`". This honesty-of-the-number property is called **calibration** (see below).

Most ML classifiers (logistic regression, LightGBM, XGBoost, random forest, etc.) have a
`.predict_proba(X)` method that outputs exactly this kind of probability — that's what both starter code
skeletons (`model.predict_proba(...)[:, 1]`) are using.

## Ranking quality: Average Precision (AP) and "skill"

**Average Precision (AP)** answers: *if I sort all accounts from riskiest to safest, how early do the
real defaulters appear?* Walk down your sorted list; every time you hit a real defaulter, note what
fraction of the list-so-far is made of defaulters ("precision at this point"). Average those fractions
over all the defaulters you found. A perfect model puts every defaulter at the very top, giving AP = 1.
A random ordering gives AP ≈ the overall default rate (e.g. if 20% of accounts default, random AP ≈ 0.2).

Because that baseline (random) value changes depending on how common defaults/fraud are, the manual
rescales AP into **skill**:

```
skill = (AP - random_rate) / (1 - random_rate)
```

So skill = 0 means "no better than guessing the base rate", and skill = 1 means "perfect ranking". This
is the same idea used for both tasks' "ranking" component. `scikit-learn`'s
`average_precision_score(y_true, y_score)` computes the raw AP for you — see the exact worked example in
[05-scoring-formulas-explained.md](05-scoring-formulas-explained.md).

## Calibration (are the probabilities honest?)

A model can rank perfectly (always put defaulters above non-defaulters) while still outputting silly
numbers, e.g. "0.99 chance" for everyone that defaults and "0.98" for everyone that doesn't — the order is
right but the numbers are dishonest. **Calibration error** measures how far your stated probabilities are
from the real-world frequency. Task 1's score multiplies the ranking skill by a calibration penalty, so a
well-ranked but badly-calibrated submission still loses up to 30% of its score. Fixing this usually just
means: don't let your model's raw scores be arbitrarily scaled — many tree libraries are already fairly
well calibrated out of the box, but always sanity-check with the local scorer.

## Leakage (the #1 way to accidentally cheat yourself)

**Leakage** = accidentally giving the model information it wouldn't have had at prediction time, making
it look great in testing but fail (or get disqualified) for real. This competition has two deliberate
"traps" built around leakage — see [06-rules-and-pitfalls.md](06-rules-and-pitfalls.md) for the full
treatment:

- **Task 1:** features must only use history *up to* the snapshot date, never anything after it.
- **Task 2:** a transaction's score may only use that transaction and *earlier* ones on *any* card — never
  a later transaction, and never any whole-file statistic (like dividing by the column max), because that
  silently uses the future.

## Train/validation split, and why we hold out a later time period

To check if a model actually generalizes (works on data it hasn't memorized), we don't test it on the
same rows it trained on. Instead we **hold out** a later, separate period:

- Task 1: train on snapshots up to **2025-05-31**, validate on **2025-11-30** (a date the model never
  trained on).
- Task 2: train on transactions before **2026-03-01**, validate on the last 3 labelled months.

This mimics the real test, which is *also* a future period the model has never seen. If your validation
score looks great but the leaderboard score is much worse, that's a strong signal of leakage or overfitting.

## Other terms used in the manual/kit

| Term | Meaning here |
|---|---|
| **DPD (days past due)** | How many days since the oldest unpaid bill, measured at each month-end. 90+ DPD = "default" in this competition. |
| **90+ days past due (default)** | The official definition of "bad" for Task 1 — a universal banking convention, not something specific to this event. |
| **Exposure / balance** | The KWD amount at risk on an account — used to turn "chance of default" into "expected money lost" (`p_default × balance`). |
| **Expected loss** | `probability × amount at risk`. Used for Task 1's loss-error scoring and matches how real banks size their loss provisions. |
| **KWD** | Kuwaiti Dinar, the currency all amounts are in. |
| **Precision / recall** | Precision = "of the ones I flagged, how many were really positive?" Recall = "of all the real positives, how many did I flagged?" AP summarizes the trade-off between these across every possible cutoff. |
| **Review budget / top-K** | Task 2 can only review the top 0.5% of transactions (≈2,700) — anything ranked below that is worthless for scoring, so you're optimizing *who makes the cutoff*, not the whole list's order. |
| **joblib** | A Python library used to save (`joblib.dump`) and load (`joblib.load`) a trained model to/from a file, so the handover script can reuse a model without retraining. |
| **LightGBM** | A popular, fast gradient-boosted-trees library; the starter code assumes you might use it (`model.feature_name_`), but any library works as long as you keep track of your own feature column list. |
| **Parquet** | A compressed, columnar file format — same data as the CSVs, just smaller and faster to load with `pandas.read_parquet`. |
| **Robustness (new portfolio)** | A second, unlabeled dataset released ~14:00 that your *already-written, unchanged* code must also score well on — tests that your model generalizes beyond the training customers, not just memorizes them. |
| **Handover** | The final `predict.py` + saved models the organizers run themselves after 16:00, on both portfolios, to officially score and (for top teams) inspect your code. |
