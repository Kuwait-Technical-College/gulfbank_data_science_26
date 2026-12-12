import { fmt, pct } from '../format.js';
import { DAY0, TYPE_NAME } from '../three/fraudScene.js';

export const MODES = ['value', 'prob', 'amount'];
export const MODE_NAME = { value: 'Our model', prob: 'Probability only', amount: 'Amount only' };
export const MODE_HINT = {
  value: 'Probability × amount: the expected KWD saved if we review it',
  prob: 'Ignores how big the payment is',
  amount: 'A simple floor: the biggest payments first',
};
export const CHANNEL = ['Chip / PIN', 'Contactless', 'Online', 'ATM'];

const WHEN = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

const rankedIndices = (rank) => {
  const idx = [];
  for (let i = 0; i < rank.length; i++) if (rank[i] > 0) idx.push(i);
  return idx.sort((a, b) => rank[a] - rank[b]);
};

// Everything the fraud page derives from window.FRAUD_DATA. The numbers for a budget (caught, missed, KWD, score) are exact
// over all payments; the points are a sample used for drawing and for the table of the highest-ranked payments.
export function prepareFraud(DATA) {
  const M = DATA.meta, P = DATA.points, N = P.la.length;
  const RANK = { value: P.rank_value, prob: P.rank_prob, amount: P.rank_amount };
  const orders = {};

  return {
    DATA, M, P, N, RANK, KMAX: M.kmax,

    order(mode) { return orders[mode] || (orders[mode] = rankedIndices(RANK[mode])); },

    results(mode, K) {
      const c = DATA.curves[mode], caught = c.caught_n[K];
      return {
        K, caught, missed: M.n_fraud - caught, wasted: K - caught,
        kwd: c.caught_kwd[K], cost: M.review_cost * K, net: c.net[K], score: c.score[K],
        perfectNet: Math.max(DATA.perfect.gain[K] - M.review_cost * K, 0),
        share: K / M.n_payments,
      };
    },

    when(i) { return WHEN.format(new Date(DAY0 + P.day[i] * 86400000)); },

    // Readable facts from the model's inputs (not an exact explanation of the score).
    signs(i) {
      const s = [];
      if (P.n10[i] >= 3) s.push(`${P.n10[i]} earlier payments on this card in the last 10 minutes`);
      if (P.dev_other[i] >= 1) s.push(`device already used on ${P.dev_other[i]} other card${P.dev_other[i] > 1 ? 's' : ''}`);
      if (P.ratio[i] >= 4) s.push(`amount is ${P.ratio[i].toFixed(1)}× this card's usual payment`);
      if (P.rep[i] >= 1) s.push(`same shop and same amount paid ${P.rep[i]} time${P.rep[i] > 1 ? 's' : ''} before (looks like a subscription: rarely fraud)`);
      if (P.newc[i]) s.push('country not used by this card in the last 60 days');
      if (P.hour[i] < 6) s.push('night-time payment (00:00 to 06:00)');
      if (P.ch[i] >= 2) s.push(`${CHANNEL[P.ch[i]]} channel`);
      if (P.rule[i]) s.push('a safety-net rule fired (minimum 50% chance)');
      return s;
    },

    // Short labels for the table (the same facts, as chips).
    chips(i) {
      const s = [];
      if (P.n10[i] >= 3) s.push('Burst');
      if (P.dev_other[i] >= 1) s.push('Shared device');
      if (P.ratio[i] >= 4) s.push(`${P.ratio[i].toFixed(0)}× usual`);
      if (P.newc[i]) s.push('New country');
      if (P.hour[i] < 6) s.push('Night');
      if (P.rep[i] >= 1) s.push('Repeat shop');
      return s;
    },

    status(i, mode, K) {
      const r = RANK[mode][i], reviewed = r > 0 && r <= K, fraud = P.fraud[i] === 1;
      if (reviewed) return fraud ? 'caught' : 'cleared';
      return fraud ? 'missed' : 'below';
    },

    kind(i) { return P.fraud[i] && P.ftype[i] ? TYPE_NAME[P.ftype[i]] : null; },

    chance(i) { return pct(P.p[i]); },
    expected(i) { return fmt(P.p[i] * P.amount[i], 2); },
  };
}
