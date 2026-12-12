# 2. Data Dictionary

All files live in `data/` inside the workspace (read-only), as both `.csv` and a faster `.parquet` copy
with identical content — use whichever, results are the same. **All amounts are in KWD.** Dates are
`YYYY-MM-DD`; timestamps are `YYYY-MM-DD HH:MM:SS`.

## How the files connect

```
customers (30,000)  --1-to-many-->  accounts (31,952, loans/cards)
                                        |
                                        |--1-to-many--> account_months (monthly history per account)
customers --1-to-many--> customer_months (monthly history per customer)

accounts (as a card) --1-to-many--> transactions (card payments)
transactions --many-to-1--> merchants (3,646 shops)
transactions --1-to-1 (partial)--> fraud_train_labels (only rows labelled up to 31 May 2026)
```

A transaction belongs to a card (`account_id`). The card belongs to a customer (`customer_id` in
`accounts`). One customer can have several accounts (e.g. a card and a loan).

## File-by-file

### `customers.csv` — 30,000 rows, one per customer
Used for: Credit (Task 1), as a feature source via `customer_months`.

| Column | Meaning |
|---|---|
| `customer_id` | Random ID — **never use as a feature** (see rules) |
| `age` | Customer age |
| `gender` | — |
| `nationality` | `Kuwaiti` / `Expat` |
| `employer_type` | — |
| `monthly_salary` | — |
| `segment` | `Mass` / `Preferred` / `Priority` |
| `tenure_years` | How long they've banked with us |

### `accounts.csv` — 31,952 rows, one per loan or credit card
Used for: Credit (Task 1).

| Column | Meaning |
|---|---|
| `account_id` | Random ID — **never use as a feature** |
| `customer_id` | Links to `customers.csv` |
| `product` | `credit_card` / `consumer_loan` / `installment_loan` |
| `open_date` | — |
| `principal_or_limit` | Loan amount, or card credit limit |
| `annual_rate` | — |
| `tenor_months` | — |
| `installment` | — |

### `account_months.csv` — 711,857 rows, one per account per month-end (Jan 2024 – May 2026, 29 months)
Used for: Credit (Task 1) — **this is where both your labels and most features come from.**

| Column | Meaning |
|---|---|
| `account_id` | Links to `accounts.csv` |
| `month_end` | The month-end date of this row |
| `balance` | Balance at month-end |
| `due` | Payment **due that month** (not total still owed) |
| `paid` | Amount actually paid that month |
| `spend` | Card purchases that month — **blank for loans**, only cards have spend |
| `dpd` | Days past due at month-end (see "Reading due/paid/dpd" below) |

### `customer_months.csv` — 870,000 rows, one per customer per month
Used for: Credit (Task 1), as extra behavioral features (salary drops, cash withdrawals, spending trend).

| Column | Meaning |
|---|---|
| `customer_id` | Links to `customers.csv` |
| `month_end` | — |
| `salary_credit` | Salary received that month |
| `end_balance` | Current-account balance at month-end |
| `debit_spend` | — |
| `cash_withdrawn` | — |
| `debit_count` | Number of debit-card payments |

### `transactions.csv` — 1,328,899 rows, one per card payment (Sep 2025 – Nov 2026)
Used for: Fraud (Task 2). **Not in time order — sort by `ts` before computing anything over time.**

| Column | Meaning |
|---|---|
| `txn_id` | Random ID — **never use as a feature** |
| `account_id` | The card making the payment |
| `ts` | Timestamp |
| `amount_kwd` | Transaction amount |
| `merchant_id` | Links to `merchants.csv` |
| `channel` | `pos` / `contactless` / `online` / `atm` |
| `country` | — |
| `device_id` | **Blank for 79% of rows** — blank is information (e.g. older/offline channels), not a data-quality problem |

### `merchants.csv` — 3,646 rows, one per shop
| Column | Meaning |
|---|---|
| `merchant_id` | Links to `transactions.csv` |
| `category` | Merchant category |
| `country` | — |

### `fraud_train_labels.csv` — 781,503 rows, labelled transactions up to 31 May 2026
Used for: Fraud (Task 2) **labels**. Only 2,716 of these are fraud (a very rare-event problem).

| Column | Meaning |
|---|---|
| `txn_id` | Links to `transactions.csv` |
| `is_fraud` | 1 = fraud |

### `credit_test_accounts.csv` — 23,079 rows, one per account to score (Task 1 test set)
Just `account_id`. Accounts already 90+ DPD on 31 May are **excluded** (they're already in default, nothing
to "warn" about).

### `fraud_test_ids.csv` — 547,396 rows, one per transaction to score (Task 2 test set, June 2026 onward)
Just `txn_id`.

## Reading `due`, `paid`, and `dpd` correctly

This is the trickiest part of the data and worth re-reading carefully:

- `due` is **the payment due that specific month**, not the total balance still owed.
- In the very first month of history (Jan 2024), `paid` can be `0` with `dpd` still `0` — that payment
  happened before the history window starts, so there's nothing wrong, it's just invisible to us.
- `dpd` counts days **since the oldest unpaid due date**, measured at each month-end. So if a customer
  misses a payment for the first time, the next month-end might show something like `23` days past due
  (not a clean 30, because of how the due date falls inside the month) — then it climbs roughly +30 per
  month if they keep missing: `23 → 53 → 83 → 113`. Once it crosses **90**, the account is in default.

## Other things to know (from Appendix C of the manual)

1. **The transaction file is not in time order.** Always `sort_values("ts")` before computing
   cumulative/rolling features.
2. **Fraud labels stop at 31 May 2026.** Everything from June on is unlabeled — that's exactly what you
   score for Task 2.
3. **There is no credit label file.** You must build labels yourself from `dpd` in `account_months.csv`
   — see [03-task1-credit-early-warning.md](03-task1-credit-early-warning.md).
4. **The loss amount for Task 1** uses each test account's `balance` at 31 May 2026.
5. **`spend` is blank for loans** — only cards have card purchases.
6. **`device_id` is blank for 79% of transactions** — treat "blank" itself as a feature value, don't drop
   those rows.
7. **Three separate, non-reconciling money sources**: transaction amounts (`transactions.csv`), monthly
   card spend (`account_months.spend`), and monthly debit/cash totals (`customer_months.csv`) are
   independent signals that don't need to add up to each other — use them as separate features, don't try
   to "reconcile" them.
8. **All IDs are random** (`customer_id`, `account_id`, `txn_id`, `merchant_id`, `device_id`) — never use
   an ID value itself as a model input, and never rely on row order. See
   [06-rules-and-pitfalls.md](06-rules-and-pitfalls.md).
9. **The new portfolio** (released ~14:00) has the exact same files/columns, minus any label files. The
   customers, amounts, and segment mix are different from the training portfolio — that's the whole point
   of the robustness check.
