# Handover notes

Team: Anas Najaa, Ali Nama, Hoor Hassan

## What we built

- Credit early warning: gradient-boosted trees (scikit-learn, the average of 3 fits) on 78 features that look only
  backwards from the last month-end. Lateness today is the strongest single signal; the customer's cash flow (salary
  credit against the usual, cash withdrawals, balance next to salary), their other accounts and their payment habits
  find the accounts that are not late yet.
- Fraud triage: gradient-boosted trees (scikit-learn) on 68 features, each built only from strictly earlier
  transactions. We rank by chance of fraud x amount, because the score rewards KWD saved. Three plain rules sit under
  the model as a minimum probability of 0.5: 3+ payments in 10 minutes, 5+ payments in the previous hour, and 3+ tiny
  payments in the previous hour.

## Why we built it this way

- Credit: there is no label file, so we built labels from past month-ends and validated only on months whose six-month
  outcome was already known. Removing the cash-flow features cost the most score, which matches the business sense
  that cash-flow stress comes before a missed payment.
- Fraud: the largest gains came from features that describe behaviour, not shops: payments repeating at the exact same
  minute and second on different days (scripted use of a card), tiny test payments followed by large ones on a device
  that is new to the card, and a card used in person in a country where it was never used in person before.
- The new portfolio contained a fraud our labels never showed (a card tapped many times at different shops within an
  hour or two). A model cannot learn what its labels do not show, so we added the 5+ payments in an hour rule, which is
  the manual's "many payments in a short time" warning sign. We studied the new portfolio but never trained on it.

## Known limitations / what we'd try next with more time

- The spree rule cannot flag the first five payments of a spree, because only earlier payments may be used.
- The exact-second timing feature relies on a regularity in this data; real fraud would need a looser version.
- Fraud scores lower on the new portfolio than on the original, so new fraud types remain the main risk. With more
  time we would add an unsupervised check for cards whose behaviour suddenly changes.
- Credit probabilities were not recalibrated for the new portfolio.

## How to run it

```bash
python predict.py DATA_DIR OUT_DIR
```

Requires `models/credit.joblib` and `models/fraud.joblib` in this folder (saved with `joblib.dump`, scikit-learn
models only). It loads the models and never trains.
