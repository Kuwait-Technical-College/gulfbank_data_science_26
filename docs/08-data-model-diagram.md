# 8. Data Model: The Files and How They Connect

A visual companion to [02-data-dictionary.md](02-data-dictionary.md). Two diagrams: a full entity
relationship (ER) view with columns, and a simpler "data flow into the two tasks" view that's closer to
what you'd actually put on a presentation slide.

Both are also exported as ready-to-use PNGs in [images/](images) — drop these straight into a slide deck:
- [images/data-model-er-diagram.png](images/data-model-er-diagram.png)
- [images/data-flow-diagram.png](images/data-flow-diagram.png)

The Mermaid source below (same content) renders directly in VS Code's Markdown preview and on GitHub if
you'd rather regenerate or tweak them — right-click the rendered diagram → "Save as image", or paste the
code block into the [Mermaid Live Editor](https://mermaid.live/) and export as PNG/SVG.

## Full entity relationship diagram

![Data model ER diagram](images/data-model-er-diagram.png)

```mermaid
erDiagram
    CUSTOMERS ||--o{ ACCOUNTS : "owns"
    CUSTOMERS ||--o{ CUSTOMER_MONTHS : "monthly history"
    ACCOUNTS ||--o{ ACCOUNT_MONTHS : "monthly history"
    ACCOUNTS ||--o{ TRANSACTIONS : "card payments"
    MERCHANTS ||--o{ TRANSACTIONS : "at merchant"
    TRANSACTIONS |o--o| FRAUD_TRAIN_LABELS : "labelled, up to 31 May 2026"
    ACCOUNTS |o--o| CREDIT_TEST_ACCOUNTS : "scored in Task 1"
    TRANSACTIONS |o--o| FRAUD_TEST_IDS : "scored in Task 2, Jun 2026 on"

    CUSTOMERS {
        string customer_id PK "random, never a feature"
        int age
        string gender
        string nationality "Kuwaiti / Expat"
        string employer_type
        float monthly_salary
        string segment "Mass / Preferred / Priority"
        float tenure_years
    }
    ACCOUNTS {
        string account_id PK "random, never a feature"
        string customer_id FK
        string product "credit_card / consumer_loan / installment_loan"
        date open_date
        float principal_or_limit "loan amount, or card limit"
        float annual_rate
        int tenor_months
        float installment
    }
    ACCOUNT_MONTHS {
        string account_id FK
        date month_end "Jan 2024 to May 2026, 29 months"
        float balance
        float due "payment due that month"
        float paid
        float spend "cards only"
        int dpd "days past due -- 90+ = default"
    }
    CUSTOMER_MONTHS {
        string customer_id FK
        date month_end "Jan 2024 to May 2026"
        float salary_credit
        float end_balance
        float debit_spend
        float cash_withdrawn
        int debit_count
    }
    MERCHANTS {
        string merchant_id PK
        string category
        string country
    }
    TRANSACTIONS {
        string txn_id PK "random, never a feature"
        string account_id FK "the card"
        datetime ts "Sep 2025 to Nov 2026, NOT sorted"
        float amount_kwd
        string merchant_id FK
        string channel "pos / contactless / online / atm"
        string country
        string device_id "blank 79% of the time"
    }
    FRAUD_TRAIN_LABELS {
        string txn_id FK
        int is_fraud "1 = fraud, 2716 of 781503 rows"
    }
    CREDIT_TEST_ACCOUNTS {
        string account_id FK "23,079 rows -- you predict p_default"
    }
    FRAUD_TEST_IDS {
        string txn_id FK "547,396 rows -- you predict p_fraud"
    }
```

**How to read the relationship markers:** `||` = exactly one, `o{` = zero or many, `|o--o|` = an optional
one-to-one link (e.g. not every transaction has a fraud label — only the ones before 31 May 2026 do).

## Data flow into the two tasks (slide-friendly version)

![Data flow into the two tasks](images/data-flow-diagram.png)

```mermaid
flowchart LR
    subgraph Static["Who's who"]
        CUST[customers<br/>30,000]
        ACC[accounts<br/>31,952 loans/cards]
        MER[merchants<br/>3,646 shops]
    end

    subgraph History["History, Jan 2024 - May 2026"]
        AM[account_months<br/>balance, due, paid, dpd]
        CM[customer_months<br/>salary, cash, spend]
    end

    subgraph Txns["Card payments, Sep 2025 - Nov 2026"]
        TX[transactions<br/>amount, channel, device, country]
    end

    CUST --> ACC --> AM
    CUST --> CM
    ACC --> TX
    MER --> TX

    AM --> LABELS1["kit.credit_labels()<br/>builds default_6m from dpd"]
    CM --> FEAT1[Your credit features]
    AM --> FEAT1
    LABELS1 --> MODEL1[("Model 1:<br/>Credit early warning")]
    FEAT1 --> MODEL1
    MODEL1 --> SUB1["credit_submission.csv<br/>account_id, p_default"]

    TX --> FEAT2["Your fraud features<br/>(only the past!)"]
    TX --> LABELS2["fraud_train_labels<br/>is_fraud, up to 31 May"]
    FEAT2 --> MODEL2[("Model 2:<br/>Fraud triage")]
    LABELS2 --> MODEL2
    MODEL2 --> SUB2["fraud_submission.csv<br/>txn_id, p_fraud"]

    SUB1 --> SCORE["Scored by the portal<br/>28 + 28 + 14 robustness pts"]
    SUB2 --> SCORE
```

## Row counts at a glance

| File | Rows | Role |
|---|---|---|
| customers.csv | 30,000 | Who |
| accounts.csv | 31,952 | What (loan/card) |
| account_months.csv | 711,857 | Credit history + labels |
| customer_months.csv | 870,000 | Credit behavioral signal |
| merchants.csv | 3,646 | Fraud context |
| transactions.csv | 1,328,899 | Fraud history + test |
| fraud_train_labels.csv | 781,503 | Fraud labels (to 31 May 2026) |
| credit_test_accounts.csv | 23,079 | Task 1 test set |
| fraud_test_ids.csv | 547,396 | Task 2 test set |

## The one-sentence version (for the slide narration)

*"Customers own accounts; accounts and customers each have a monthly history; cards also generate
transactions at merchants. We turn the account history into credit-default labels ourselves, and the
bank already tells us which transactions were fraud up to 31 May — everything after that, in both
tasks, is what we're scored on."*
