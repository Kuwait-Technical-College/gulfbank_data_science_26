// Every feature (signal) each model uses, grouped as in the pipelines, with a plain-words meaning.
// tools/check_features.mjs (npm run check:features) compares these lists with solution_task_*/..._pipeline.py, so a feature cannot be added to
// a model without being explained here, and nothing explained here can be missing from the model.
//   means:   what the number is
//   matters: why it can help (the reasoning behind it, not a measured effect size)

const f = (name, means, matters, count = 1) => ({ name, means, matters, count });

export const FRAUD_GROUPS = [
  { id: 'A', name: 'Amount against the card\u2019s own history', idea: 'Is this payment unusually large for this card?', features: [
    f('amount_kwd', 'The payment amount in KWD.', 'Large payments cost more when they are fraud, so they matter most for the money.'),
    f('amt_ratio_mean', 'Amount divided by the card\u2019s average earlier payment (3 = three times its usual).', 'Fraudsters spend big compared with the real owner.'),
    f('amt_z_log', 'How many standard deviations above the card\u2019s usual amount, on a log scale. Needs at least 3 earlier payments.', 'Tells a normal large payment (this card often pays large) from a surprising one.'),
    f('amt_to_limit', 'Amount divided by the card\u2019s limit.', 'Takeovers often drain a large part of the limit.'),
    f('amt_to_salary', 'Amount divided by the customer\u2019s monthly salary.', 'A payment that is big for this customer\u2019s means is a warning.'),
  ] },
  { id: 'A2', name: 'Peer baselines', idea: 'How does the amount compare with what other cards or shops saw?', features: [
    f('amt_vs_segment', 'Log of the amount minus the average log amount earlier paid by customers of the same segment.', 'Helps new cards that have almost no history of their own.'),
    f('amt_vs_category', 'Log of the amount minus the average log amount earlier paid at the same kind of shop.', 'A 300 KWD payment is normal at a jeweller and odd at a caf\u00e9.'),
  ] },
  { id: 'B', name: 'Velocity', idea: 'Is the card suddenly busy?', features: [
    f('n_10m', 'Payments by this card in the last 10 minutes.', 'Bursts of payments are typical of fraud. A rule also looks at it (3 or more).'),
    f('n_1h', 'Payments by this card in the last hour.', 'Sprees: 5 or more in an hour is always worth a look.'),
    f('n_24h', 'Payments by this card in the last 24 hours.', 'A busy day for a quiet card.'),
    f('sum_1h', 'Total KWD paid by this card in the last hour.', 'Money leaving quickly.'),
    f('sum_24h', 'Total KWD paid by this card in the last 24 hours.', 'Money leaving quickly over a day.'),
    f('secs_since_prev', 'Seconds since this card\u2019s previous payment.', 'Very short gaps mean scripted or rushed use.'),
    f('n_tiny_1h', 'Payments under 5 KWD by this card in the last hour. Used only by a rule, not by the model.', 'Fraudsters test a stolen card with tiny payments first. A rule flags 3 or more.'),
  ] },
  { id: 'B2', name: 'The card\u2019s last day', idea: 'Has the card been unsettled for hours, not just minutes?', features: [
    f('n_6h', 'Payments by this card in the last 6 hours.', 'Test-then-spend takes hours, so a window longer than an hour catches it.'),
    f('n_tiny_24h', 'Payments under 5 KWD in the last 24 hours.', 'Tiny test payments, followed later by the big ones.'),
    f('n_new_merch_24h', 'Payments in the last 24 hours at shops this card had not used in 60 days.', 'A burst of unfamiliar shops.'),
    f('n_other_country_24h', 'Payments in the last 24 hours made in a different country than this one.', 'A card jumping between countries.'),
    f('cp_other_country_12h', 'For a card-present payment: card-present payments in another country in the last 12 hours (\u201cimpossible travel\u201d).', 'A physical card cannot be in two countries within hours.'),
  ] },
  { id: 'C4', name: 'Is this usual for this card?', idea: 'Is the country, channel or kind of shop normal for this card?', features: [
    f('country_share', 'Share of the card\u2019s earlier payments made in this country (0 = never before).', 'A first payment abroad stands out.'),
    f('cp_country_share', 'The same share, counting only card-present payments.', 'A card only ever swiped at home, swiped abroad for the first time.'),
    f('country_age_h', 'Hours since the card first paid in this country (0 = first time).', 'Separates a brand-new country from a settled one.'),
    f('channel_share', 'Share of the card\u2019s earlier payments made through this channel (online, ATM, contactless, chip).', 'A card that never pays online suddenly does.'),
    f('category_share', 'Share of the card\u2019s earlier payments at this kind of shop.', 'Unusual shop types for this card (electronics, gift cards, crypto).'),
  ] },
  { id: 'B3', name: 'Clockwork timing', idea: 'Does the card pay at exactly the same minute and second on different days? People do not; scripts do.', features: [
    f('n_clock_7d', 'Earlier payments by this card at the same minute:second within 7 days.', 'The strongest pattern we found: 2 or more earlier matches was 99.9% fraud in our data.'),
    f('n_clock_other_35d', 'The same count over 35 days, at other shops only.', 'Repeats at different shops cannot be subscriptions.'),
    f('n_clock_same_merch', 'Earlier payments at the same minute:second at this same shop.', 'Subscriptions repeat like this and are almost never fraud, so this count lets the model discount them.'),
  ] },
  { id: 'C3', name: 'This device on this card', idea: 'Did the device join the card only hours ago, and is it already busy?', features: [
    f('dev_age_h', 'Hours since this card first used this device (missing if there is no device).', 'A device that appeared hours ago is the account-takeover pattern. 1 to 24 hours old was 26.6% fraud in our data.'),
    f('n_dev_24h', 'This card\u2019s payments with this device in the last 24 hours.', 'A new device that is already busy.'),
    f('dev_n_prev', 'This card\u2019s earlier payments with this device, ever.', 'A long-trusted device is a good sign.'),
  ] },
  { id: 'C', name: 'Novelty', idea: 'Is something new: shop, country or device?', features: [
    f('new_merchant_ever', 'First ever payment by this card at this shop (1 or 0).', 'Fraud is often at shops the owner never used.'),
    f('new_merchant_60d', 'No payment by this card at this shop in the last 60 days (1 or 0).', 'The same idea with a window that stays stable over time.'),
    f('new_country_60d', 'No payment by this card in this country in the last 60 days (1 or 0).', 'A new country.'),
    f('new_device_60d', 'This card has not used this device in the last 60 days (1 or 0).', 'A new device.'),
    f('has_device', 'A device ID is present on the payment (1 or 0).', 'A blank device is information, not an error.'),
  ] },
  { id: 'C2', name: 'Repeat payment', idea: 'Has this card paid this shop this exact amount before?', features: [
    f('n_same_merch_amt', 'Earlier payments by this card at this shop for exactly this amount.', 'Subscriptions and standing orders repeat like this and almost never turn out to be fraud.'),
  ] },
  { id: 'D', name: 'Across cards', idea: 'Is this device or shop busy with other cards?', features: [
    f('device_other_cards', 'Other cards that used this device earlier.', 'One device on many cards suggests a fraud tool.'),
    f('merch_n_1h', 'Payments at this shop by any card in the last hour.', 'A shop suddenly flooded with payments.'),
    f('merch_n_24h', 'Payments at this shop by any card in the last 24 hours.', 'The same, over a day.'),
  ] },
  { id: 'E', name: 'Context', idea: 'When and how was it paid?', features: [
    f('hour', 'Hour of the day (0 to 23).', 'Fraud has its own hours.'),
    f('is_night', 'Paid before 6 am (1 or 0).', 'Owners sleep; scripts do not.'),
    f('weekday', 'Day of the week (0 = Monday).', 'Weekly rhythm.'),
    f('is_online', 'Paid online (1 or 0).', 'Online is easier to abuse than a chip and PIN.'),
    f('is_atm', 'Paid at an ATM (1 or 0).', 'Cash-out.'),
    f('is_contactless', 'Paid contactless (1 or 0).', 'A different risk profile from chip and PIN.'),
    f('cat_<shop type>', '24 columns, one per kind of shop (atm, cafe, charity, clothing, crypto, department_store, education, electronics_online, electronics_store, food_delivery, fuel, furniture, gaming, gift_cards, grocery, hotel, jewelry, marketplace, pharmacy, restaurant, ride_hailing, streaming, telecom, travel_online). 1 for the payment\u2019s kind of shop, 0 otherwise.', 'Some kinds of shop (gift cards, crypto, online electronics) are favourites for fraud.', 24),
  ] },
];

export const CREDIT_GROUPS = [
  { id: 'A_lateness', name: 'Lateness', idea: 'How late the account is and has been (days past due).', features: [
    f('dpd_now', 'Days late at the snapshot.', 'The backbone: an account already late is far more likely to reach 90 days.'),
    f('dpd_max_6m', 'Worst lateness in the last 6 months.', 'Recent trouble leaves a trace even if the account is current today.'),
    f('dpd_6m_ago', 'Days late six months before the snapshot.', 'Long-run behaviour.'),
    f('n_late_months_6m', 'Months in the last 6 with any lateness.', 'Repeated slips are a pattern, one slip may be a mistake.'),
    f('dpd_1m_ago', 'Days late one month before the snapshot.', 'The recent path.'),
    f('dpd_2m_ago', 'Days late two months before.', 'The recent path.'),
    f('dpd_3m_ago', 'Days late three months before.', 'The recent path.'),
    f('dpd_mean_6m', 'Average days late over the last 6 months.', 'A smooth summary of lateness.'),
  ] },
  { id: 'B_payment', name: 'Payment behaviour', idea: 'Does the customer pay what is due?', features: [
    f('pay_ratio_now', 'Paid divided by due this month (capped at 2).', 'Paying less than due is an early sign of strain.'),
    f('pay_ratio_mean_3m', 'Average of that ratio over 3 months.', 'Steadier than one month.'),
    f('pay_ratio_mean_6m', 'Average of that ratio over 6 months.', 'Longer view.'),
    f('pay_ratio_min_6m', 'Lowest ratio in the last 6 months.', 'The worst month in half a year.'),
    f('n_short_months_6m', 'Months in the last 6 where less than the amount due was paid.', 'Repeated shortfalls.'),
    f('shortfall_now', 'KWD due but not paid this month.', 'The size of the gap.'),
    f('shortfall_sum_3m', 'KWD due but not paid over 3 months.', 'The size of the gap over time.'),
    f('unpaid_months_6m', 'Months in the last 6 where nothing was paid although something was due.', 'A stronger sign than paying a little less.'),
  ] },
  { id: 'C_exposure', name: 'Balance and limit', idea: 'How much is owed, against how much is allowed.', features: [
    f('balance', 'The account balance in KWD.', 'The money at risk, and a bigger debt is harder to repay.'),
    f('limit', 'The card limit, or the original loan amount.', 'Scale of the account.'),
    f('utilisation', 'Balance divided by limit.', 'A card used up to its limit is a classic stress sign.'),
    f('spend_mean_3m', 'Average monthly card spend over 3 months (blank for loans).', 'Spending behaviour.'),
    f('due_to_balance', 'Amount due divided by balance.', 'How fast the debt is meant to shrink.'),
    f('spend_to_limit', 'This month\u2019s spend divided by the limit (blank for loans).', 'A sudden surge against the limit.'),
  ] },
  { id: 'D_product', name: 'Product', idea: 'What kind of account it is.', features: [
    f('is_card', 'A credit card (1 or 0).', 'Cards and loans behave differently.'),
    f('is_consumer_loan', 'A consumer loan (1 or 0).', 'Product mix.'),
    f('annual_rate', 'The yearly interest rate.', 'Risk-based pricing: higher rates often go to riskier customers.'),
    f('months_to_maturity', 'The term in months minus the account\u2019s age.', 'Time left to repay.'),
  ] },
  { id: 'E_cashflow', name: 'Cash flow', idea: 'What the customer\u2019s salary, cash and current account are doing. The strongest group.', features: [
    f('salary_ratio', 'Salary credited this month divided by the average of the previous 6 months (capped at 5).', 'Salary stopping or falling is the earliest sign of trouble.'),
    f('cash_ratio', 'Cash withdrawn this month against the previous 6 months\u2019 average.', 'Sudden cash-hunting.'),
    f('debit_spend_ratio', 'Debit-card spending this month against the previous 6 months.', 'Spending behaviour changing.'),
    f('debit_count_ratio', 'Number of debit-card payments this month against the previous 6 months.', 'Activity drying up or spiking.'),
    f('cust_balance_ratio', 'Current-account balance against the previous 6 months\u2019 average.', 'A shrinking cushion.'),
    f('sal_ratio_3m', 'Average salary of the last 3 months against the 6 months before them.', 'A trend, not one month.'),
    f('sal_zero_6m', 'Months with no salary credited in the last 6.', 'Lost job or moved bank.'),
    f('sal_min_ratio_6m', 'The lowest salary ratio in the last 6 months.', 'The worst dip.'),
    f('cash_ratio_3m', 'Average cash withdrawn over 3 months against the 6 before.', 'A cash trend.'),
    f('cash_max_ratio_6m', 'The highest cash-withdrawal ratio in the last 6 months.', 'The biggest spike.'),
    f('cash_to_sal', 'Cash withdrawn divided by the usual salary.', 'Cash large next to income.'),
    f('bal_to_sal', 'Current-account balance divided by the usual salary.', 'How many salaries of cushion the customer holds.'),
    f('bal_neg_6m', 'Months overdrawn in the last 6.', 'Living in the red.'),
    f('bal_min_ratio_3m', 'The lowest balance ratio in the last 3 months.', 'The deepest recent drop.'),
    f('dsp_to_sal', 'Debit spending divided by the usual salary.', 'Spending large next to income.'),
    f('dcnt_ratio_3m', 'Number of debit payments over 3 months against the 6 before.', 'An activity trend.'),
  ] },
  { id: 'F_cross_account', name: 'Other accounts of the same customer', idea: 'The customer\u2019s other accounts in the same month.', features: [
    f('cust_n_accounts', 'How many accounts the customer has.', 'More accounts, more ways to be stretched, or more to lose.'),
    f('cust_other_accounts_late', 'How many of the customer\u2019s other accounts are late now.', 'Trouble on one account spreads.'),
    f('cust_balance_share', 'This account\u2019s share of the customer\u2019s total balance.', 'Which debt matters most to the customer.'),
  ] },
  { id: 'G_trends', name: 'Trends', idea: 'Which way things are moving.', features: [
    f('dpd_change_3m', 'Days late now minus days late 3 months ago.', 'Getting worse or better.'),
    f('balance_growth_3m', 'Balance growth over 3 months.', 'A growing debt.'),
    f('balance_growth_6m', 'Balance growth over 6 months.', 'The longer view.'),
    f('spend_accel', 'This month\u2019s card spend against its 6-month average.', 'A spending surge.'),
    f('util_change_3m', 'Change in balance over 3 months as a share of the limit.', 'Utilisation creeping up.'),
    f('cured_before', 'Was late earlier but is current now (1 or 0).', 'Accounts that recovered before are more likely to slip again.'),
    f('months_since_late', 'Months since the most recent late month.', 'Recent lateness weighs more than old.'),
    f('n_late_months_12m', 'Months in the last 12 with any lateness.', 'A longer record of slips.'),
  ] },
  { id: 'H_history', name: 'History', idea: 'How long we have known the account.', features: [
    f('months_of_history', 'Months of records for the account.', 'Short histories are noisier.'),
    f('account_age_months', 'Months since the account was opened.', 'New accounts behave differently.'),
  ] },
  { id: 'I_affordability', name: 'Affordability', idea: 'The account next to the customer\u2019s usual salary.', features: [
    f('debt_service', 'The monthly instalment divided by the usual salary.', 'The share of income the repayment takes.'),
    f('limit_to_sal', 'The limit divided by the usual salary.', 'A limit large for the income.'),
    f('bal_to_annual_sal', 'The balance divided by a year of salary.', 'How many years of salary the debt represents.'),
  ] },
  { id: 'J_roll', name: 'Roll rates and streaks', idea: 'Is the account getting worse this month, and for how many months in a row?', features: [
    f('dpd_change_1m', 'Days late now minus a month ago.', 'Rolling into a worse bucket.'),
    f('dpd_max_12m', 'Worst lateness in the last 12 months.', 'The long record.'),
    f('late_streak', 'Consecutive months, up to now, with any lateness.', 'A run of lateness rarely ends by itself.'),
    f('short_streak', 'Consecutive months, up to now, paying less than due.', 'A run of shortfalls.'),
    f('paid_to_balance', 'Paid this month divided by the balance (capped at 2).', 'How fast the debt is being repaid.'),
    f('due_growth_3m', 'Amount due now against 3 months ago.', 'A payment that is growing.'),
    f('shortfall_to_due_3m', 'Unpaid share of what was due over 3 months.', 'How much of the obligation is being missed.'),
    f('shortfall_to_sal', 'This month\u2019s shortfall divided by the usual salary.', 'The shortfall against income.'),
    f('due_to_sal', 'The amount due divided by the usual salary.', 'The payment burden.'),
  ] },
  { id: 'K_customer', name: 'The customer as a whole', idea: 'All of the customer\u2019s accounts together.', features: [
    f('cust_max_dpd', 'Days late on the customer\u2019s worst account.', 'One bad account tells about the person.'),
    f('cust_other_dpd_sum', 'Total days late on the customer\u2019s other accounts.', 'Trouble elsewhere.'),
    f('cust_other_short', 'How many other accounts paid less than due this month.', 'Stress across the customer\u2019s accounts.'),
    f('cust_due_to_sal', 'Total due on all accounts divided by the usual salary.', 'The total payment burden.'),
    f('cust_debt_to_sal', 'Total balance on all accounts divided by a year of salary.', 'Total debt against income.'),
    f('cover_months', 'Current-account balance divided by total due: months of payments the customer could cover.', 'How long the customer could keep paying from savings.'),
  ] },
  { id: 'L_flow', name: 'Money flow', idea: 'Is the salary steady, and is more going out than coming in?', features: [
    f('sal_cv_6m', 'How uneven the salary is over 6 months (spread divided by average).', 'Irregular income is harder to plan around.'),
    f('net_flow_to_sal', 'Salary minus debit spending minus cash, as a share of the usual salary.', 'Negative means the customer is spending more than they earn.'),
    f('net_flow_to_sal_3m', 'The same, averaged over 3 months.', 'A steadier version.'),
    f('cbal_change_3m', 'Change in the current-account balance over 3 months, as a share of salary.', 'Savings shrinking.'),
    f('sal_low_streak', 'Consecutive months with a salary below 80% of the recent average.', 'A run of low pay.'),
  ] },
];

// How much each fraud group is worth: the drop in the fraud score (mean of five monthly folds, Jan to May 2026) when the model is retrained
// without that group. From solution_task_2/fraud_triage_solution.ipynb, Phase 4 ("score drop" column of the group ablation).
// Credit groups are measured differently (scrambling a group in the final model); that comes from credit_data.js (importance).
export const FRAUD_GROUP_DROP = { A: 0.007, A2: 0.0, B: 0.002, B2: -0.001, B3: 0.096, C: 0.006, C2: 0.0, C3: 0.01, C4: 0.015, D: 0.003, E: 0.011 };
