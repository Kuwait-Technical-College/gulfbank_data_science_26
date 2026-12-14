// The tables of the data explorer: which CSV files are loaded into SQLite, their columns and what each column means.
// Shared by the builder (tools/build-explorer-db.mjs) and the API (explorer.js). Column names are checked against the
// CSV header at build time, and the API only ever uses names from this list (never anything typed by a visitor).
const path = require('node:path');

const KIT = path.join(__dirname, '..', 'simulation', 'gulfbank_ds_kit');

const DATASETS = {
  main: { label: 'Original data', note: 'The competition data we trained on and checked against.', dir: path.join(KIT, 'data') },
  new: { label: 'Second portfolio', note: 'The new portfolio released at 14:00 to test robustness.', dir: path.join(KIT, 'data_new_portfolio') },
};

// type: text | int | real.   pk: primary key.   index: worth an index (filtering and ordering stay fast).
const col = (name, type, means, opts = {}) => ({ name, type, means, ...opts });

const TABLES = {
  transactions: {
    label: 'Card payments', file: 'transactions.csv', group: 'Fraud',
    about: 'One row per card payment. The fraud model scores every one of these.',
    columns: [
      col('txn_id', 'text', 'Payment ID.', { pk: true }),
      col('account_id', 'text', 'The card (an account ID).', { index: true }),
      col('ts', 'text', 'When it was paid (date and time).', { index: true }),
      col('amount_kwd', 'real', 'Amount in KWD.', { index: true }),
      col('merchant_id', 'text', 'The shop.', { index: true }),
      col('channel', 'text', 'pos (chip), online, atm or contactless.'),
      col('country', 'text', 'Country of the payment.'),
      col('device_id', 'text', 'Device used (blank when unknown).'),
      col('is_fraud', 'int', '1 = fraud, 0 = genuine, blank = not labelled (the test period).', { only: ['main'] }),
    ],
  },
  merchants: {
    label: 'Shops', file: 'merchants.csv', group: 'Fraud',
    about: 'One row per shop.',
    columns: [
      col('merchant_id', 'text', 'Shop ID.', { pk: true }),
      col('category', 'text', 'Kind of shop.', { index: true }),
      col('country', 'text', 'Country of the shop.'),
    ],
  },
  accounts: {
    label: 'Accounts (loans and cards)', file: 'accounts.csv', group: 'Credit',
    about: 'One row per loan or credit card. Cards used in payments are accounts too.',
    columns: [
      col('account_id', 'text', 'Account ID.', { pk: true }),
      col('customer_id', 'text', 'The customer who owns it.', { index: true }),
      col('product', 'text', 'credit_card, consumer_loan or installment_loan.', { index: true }),
      col('open_date', 'text', 'When it was opened.'),
      col('principal_or_limit', 'real', 'Loan amount, or card limit, in KWD.'),
      col('annual_rate', 'real', 'Yearly interest rate.'),
      col('tenor_months', 'int', 'Length of the loan in months.'),
      col('installment', 'real', 'Monthly instalment in KWD.'),
    ],
  },
  account_months: {
    label: 'Account month-ends', file: 'account_months.csv', group: 'Credit',
    about: 'One row per account per month-end. dpd (days past due) of 90 or more is a default.',
    columns: [
      col('account_id', 'text', 'Account ID.', { index: true }),
      col('month_end', 'text', 'The month-end date.', { index: true }),
      col('balance', 'real', 'Balance owed in KWD.'),
      col('due', 'real', 'Amount due that month in KWD.'),
      col('paid', 'real', 'Amount paid that month in KWD.'),
      col('spend', 'real', 'Card spending that month (blank for loans).'),
      col('dpd', 'int', 'Days past due. 90 or more = default.', { index: true }),
    ],
  },
  customers: {
    label: 'Customers', file: 'customers.csv', group: 'Credit',
    about: 'One row per customer.',
    columns: [
      col('customer_id', 'text', 'Customer ID.', { pk: true }),
      col('age', 'int', 'Age in years.'),
      col('gender', 'text', 'M or F.'),
      col('nationality', 'text', 'Kuwaiti or Expat.'),
      col('employer_type', 'text', 'Kind of employer.'),
      col('monthly_salary', 'real', 'Monthly salary in KWD.'),
      col('segment', 'text', 'Customer segment.', { index: true }),
      col('tenure_years', 'real', 'Years as a customer.'),
    ],
  },
  customer_months: {
    label: 'Customer month-ends', file: 'customer_months.csv', group: 'Credit',
    about: 'One row per customer per month-end: salary and current-account activity.',
    columns: [
      col('customer_id', 'text', 'Customer ID.', { index: true }),
      col('month_end', 'text', 'The month-end date.', { index: true }),
      col('salary_credit', 'real', 'Salary received that month in KWD.'),
      col('end_balance', 'real', 'Current-account balance at month-end in KWD.'),
      col('debit_spend', 'real', 'Debit-card spending in KWD.'),
      col('cash_withdrawn', 'real', 'Cash withdrawn in KWD.'),
      col('debit_count', 'int', 'Number of debit-card payments.'),
    ],
  },
};

// Columns of a table for one dataset (is_fraud only exists where labels were given).
const columnsFor = (table, ds) => TABLES[table].columns.filter((c) => !c.only || c.only.includes(ds));
const tableName = (ds, table) => `${ds}_${table}`;

// The secondary indexes (filtering and ordering stay fast). The packed database ships without them, to be smaller; unpack recreates them.
function indexSql() {
  const out = [];
  for (const ds of Object.keys(DATASETS)) {
    for (const t of Object.keys(TABLES)) {
      const name = tableName(ds, t), cols = columnsFor(t, ds);
      if (ds === 'main' && t === 'transactions') out.push(`CREATE INDEX ${name}_is_fraud ON ${name}(is_fraud)`);
      for (const c of cols) if (c.index) out.push(`CREATE INDEX ${name}_${c.name} ON ${name}(${c.name})`);
    }
  }
  return out;
}

module.exports = { DATASETS, TABLES, columnsFor, tableName, indexSql };
