export const MODES = ['model', 'late'];
export const MODE_NAME = { model: 'Our model', late: 'Lateness only' };
export const MODE_HINT = {
  model: 'Chance of default from lateness, payments and cash flow',
  late: 'A simple floor: the most days late first',
};
export const PRODUCT = ['Credit card', 'Consumer loan', 'Installment loan'];
export const GROUP_NAME = {
  E_cashflow: 'Cash flow (salary, cash, balance)',
  A_lateness: 'Lateness',
  B_payment: 'Payment behaviour',
  F_cross_account: "Customer's other accounts",
  C_exposure: 'Balance, limit, spend',
  G_trends: 'Trends',
  I_affordability: 'Affordability (debt vs salary)',
  D_product: 'Product',
  H_history: 'History',
};

const rankedIndices = (rank) => {
  const idx = [];
  for (let i = 0; i < rank.length; i++) if (rank[i] > 0) idx.push(i);
  return idx.sort((a, b) => rank[a] - rank[b]);
};

// Everything the credit page derives from window.CREDIT_DATA. The numbers for a list size are exact over all accounts of the
// snapshot; the points are a sample used for drawing and for the table of the highest-ranked accounts.
export function prepareCredit(DATA) {
  const M = DATA.meta, P = DATA.points, N = P.dpd.length;
  const RANK = { model: P.rank_model, late: P.rank_late };
  const orders = {};

  return {
    DATA, M, P, N, RANK, KMAX: M.kmax,

    order(mode) { return orders[mode] || (orders[mode] = rankedIndices(RANK[mode])); },

    results(mode, K) {
      const c = DATA.curves[mode], caught = c.caught[K], current = c.caught_current[K];
      const precision = K ? caught / K : 0;
      return {
        K, caught, current, missed: M.n_defaults - caught, wasted: K - caught,
        recall: caught / M.n_defaults, precision, lift: K ? precision / M.default_rate : 0,
        loss: c.loss_kwd[K], share: K / M.n_accounts,
      };
    },

    // Readable facts from the model's inputs (not an exact explanation of the score).
    signs(i) {
      const s = [];
      if (P.dpd[i] >= 1) s.push(`${P.dpd[i]} days late today`);
      else if (P.dpd_max[i] >= 1) s.push(`current today, but was up to ${P.dpd_max[i]} days late in the last 6 months`);
      if (P.short[i] >= 2) s.push(`paid less than due in ${P.short[i]} of the last 6 months`);
      if (P.unpaid[i] >= 1) s.push(`${P.unpaid[i]} month${P.unpaid[i] > 1 ? 's' : ''} with no payment at all (last 6)`);
      if (P.sal3[i] <= 0.8) s.push(`salary credits fell to ${P.sal3[i].toFixed(2)}× the usual (last 3 months)`);
      if (P.cash3[i] >= 1.5) s.push(`cash withdrawals at ${P.cash3[i].toFixed(1)}× the usual (last 3 months)`);
      if (P.z[i] >= 0.5) s.push(`cash withdrawn is ${(P.z[i] * 100).toFixed(0)}% of the usual salary`);
      if (P.balneg[i] >= 1) s.push(`current account overdrawn in ${P.balneg[i]} of the last 6 months`);
      if (P.util[i] >= 0.9) s.push(`using ${(P.util[i] * 100).toFixed(0)}% of the limit`);
      if (P.other_late[i] >= 1) s.push(`${P.other_late[i]} other account${P.other_late[i] > 1 ? 's' : ''} of this customer ${P.other_late[i] > 1 ? 'are' : 'is'} late`);
      return s;
    },

    chips(i) {
      const s = [];
      if (P.dpd[i] >= 1) s.push(`${P.dpd[i]} days late`);
      else if (P.dpd_max[i] >= 1) s.push('Was late');
      if (P.short[i] >= 2) s.push('Short payments');
      if (P.sal3[i] <= 0.8) s.push('Salary down');
      if (P.cash3[i] >= 1.5) s.push('Cash up');
      if (P.balneg[i] >= 1) s.push('Overdrawn');
      if (P.util[i] >= 0.9) s.push('Near limit');
      if (P.other_late[i] >= 1) s.push('Other account late');
      return s;
    },

    status(i, mode, K) {
      const r = RANK[mode][i], on = r > 0 && r <= K, bad = P.y[i] === 1;
      if (on) return bad ? 'caught' : 'cleared';
      return bad ? 'missed' : 'below';
    },
  };
}
