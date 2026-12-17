// The two journeys, as data: swimlane columns (who does it), one row per moment in time, top to bottom.
// Numbers come from the dashboard data files (the same exports as the other pages), so they cannot drift from the models.
import { fmt, kwd, pct } from '../format.js';

export const LANE_W = 300;
export const ROW_H = 180;
export const NODE_W = 252;
const TOP = 64;                         // room for the lane headers

function build(lanes, steps, edges) {
  const nodes = steps.map((s, i) => ({
    id: s.id,
    type: 'step',
    position: { x: s.lane * LANE_W + (LANE_W - (s.w || NODE_W)) / 2 + (s.dx || 0), y: TOP + s.row * ROW_H },
    data: { ...s, order: i },
    draggable: false,
  }));
  const edgeList = edges.map(([source, target, label, opts = {}]) => ({
    id: `${source}-${target}`, source, target, label, type: 'smoothstep', animated: !opts.loop,
    data: { loop: !!opts.loop }, sourceHandle: opts.from || 'b', targetHandle: opts.to || 't',
  }));
  return { lanes, nodes, edges: edgeList, height: TOP + (steps[steps.length - 1].row + 1) * ROW_H + 40, width: lanes.length * LANE_W };
}

export function fraudJourney(fraud) {
  const M = fraud.M, r = fraud.results('value', M.k_official);
  const perDay = Math.round(M.n_payments / M.days);
  const lanes = ['Customer and shop', 'Bank systems', 'Our fraud model', 'Fraud team'];
  const steps = [
    { id: 'pay', lane: 0, row: 0, kind: 'customer', icon: 'pay', title: 'A customer pays with a card',
      text: 'In a shop or online, at any hour.', stat: `${fmt(perDay)} payments a day`,
      detail: `In the ${fmt(M.days)} days we checked, the bank saw ${fmt(M.n_payments)} card payments. ${fmt(M.n_fraud)} of them (${pct(M.n_fraud / M.n_payments)}) were fraud, worth ${kwd(M.fraud_kwd)}.` },
    { id: 'log', lane: 1, row: 1, kind: 'bank', icon: 'bank', title: 'The bank approves and records it',
      text: 'Card, shop, amount, time, device and country go into the transaction log.',
      detail: 'Nothing changes for the customer. The model only reads what the bank already records.' },
    { id: 'history', lane: 1, row: 2, kind: 'data', icon: 'data', title: 'The card\u2019s history',
      text: 'Every earlier payment, device and shop of this card.', stat: 'only the past',
      detail: 'A payment is compared with what the same card did before it. Anything from the future is never used, and a test proves it: delete the later rows and the signals do not change.' },
    { id: 'signals', lane: 2, row: 3, kind: 'model', icon: 'signals', title: 'History becomes signals',
      text: 'Is this amount normal for this card? A burst of payments? The same minute and second as on earlier days? A device that joined the card hours ago?', stat: '68 signals',
      detail: 'Two signals found the most fraud: "clockwork" (a card paying at the same minute and second on different days, which a person never does) and a brand-new device that is already busy.' },
    { id: 'model', lane: 2, row: 4, kind: 'model', icon: 'model', title: 'Gradient-boosted trees',
      text: 'One model reads the signals and gives each payment a chance of fraud.', stat: '300 trees',
      detail: 'Trees ask a long series of simple questions ("is the device new? is the amount high for this card?"). Together they output a number from 0 to 1. Built with scikit-learn, the same library as the credit model.' },
    { id: 'rules', lane: 2, row: 5, kind: 'rule', icon: 'rules', title: 'Safety-net rules',
      text: '3+ payments in 10 minutes, 5+ in an hour (a spree), or 3+ tiny payments in an hour: at least a 50% chance.', stat: 'robustness 0.48 \u2192 0.68',
      detail: 'On a second portfolio the clockwork pattern almost disappeared and fraudsters worked in sprees. One simple rule fixed most of it, and it costs only 0.002 on the original data.' },
    { id: 'rank', lane: 2, row: 6, kind: 'model', icon: 'rank', title: 'Rank by money at risk',
      text: 'Chance of fraud \u00d7 amount, biggest first.', stat: 'chance \u00d7 amount',
      detail: `A 200 KWD fraud is worth more than a 5 KWD one. Ranking by amount alone recovers only ${kwd(fraud.results('amount', M.k_official).kwd)}; our ranking recovers ${kwd(r.kwd)}.` },
    { id: 'pass', lane: 1, row: 7, kind: 'bank', icon: 'bank', title: 'Everything else goes through',
      text: 'The other 99.5% of payments are not touched.',
      detail: 'The team cannot look at everything, so the model chooses where its limited time goes.' },
    { id: 'queue', lane: 3, row: 7, kind: 'people', icon: 'queue', title: 'Review queue: the top 0.5%',
      text: 'The payments most worth a look.', stat: `${fmt(M.k_official)} of ${fmt(M.n_payments)}`,
      detail: `The real test gives the team about 2,700 reviews over June to November. In our check the budget was ${fmt(M.k_official)} (0.5%).` },
    { id: 'review', lane: 3, row: 8, kind: 'people', icon: 'analyst', title: 'An analyst reviews each one',
      text: 'Each review costs 2 KWD and shows the reasons in plain words.', stat: `${kwd(r.cost)} in total`,
      detail: 'Every score has readable facts next to it (new device, burst of payments, same-second pattern), so the analyst can decide in seconds and the bank can explain the decision.' },
    { id: 'block', lane: 3, row: 9, kind: 'risk', icon: 'block', title: 'Fraud confirmed',
      text: 'Block the card, refund the customer, stop the next payment.', stat: `${fmt(r.caught)} frauds`,
      detail: `${fmt(r.caught)} of the ${fmt(M.n_fraud)} frauds were in the queue.` },
    { id: 'release', lane: 1, row: 9, kind: 'bank', icon: 'ok', title: 'Genuine: released',
      text: 'The card keeps working and the customer never notices.',
      detail: `${fmt(r.wasted)} of the reviews turned out to be genuine payments. That is the price of looking.` },
    { id: 'result', lane: 1, row: 10.4, kind: 'money', icon: 'money', w: 560, dx: LANE_W / 2, title: 'What the bank keeps',
      text: `${kwd(r.kwd)} of fraud stopped, minus ${kwd(r.cost)} of review cost`, stat: `${kwd(r.net)} net saved`,
      detail: `${pct(r.kwd / M.fraud_kwd)} of all fraud money recovered by looking at ${pct(r.share)} of payments. Score ${r.score.toFixed(3)} on the official measure.` },
  ];
  const edges = [
    ['pay', 'log'], ['log', 'history', 'saved'], ['history', 'signals', 'earlier payments only'],
    ['signals', 'model'], ['model', 'rules', 'chance of fraud'], ['rules', 'rank', 'final chance'],
    ['rank', 'queue', 'top 0.5%', { from: 'r', to: 't' }], ['rank', 'pass', 'the rest', { from: 'l', to: 't' }],
    ['queue', 'review'], ['review', 'block', 'fraud'], ['review', 'release', 'genuine', { from: 'l', to: 't' }],
    ['block', 'result', '', { from: 'b', to: 'r' }], ['release', 'result', '', { from: 'b', to: 'l' }],
    ['block', 'history', 'confirmed frauds become labels at the next retrain', { loop: true, from: 'r', to: 'r' }],
  ];
  return { ...build(lanes, steps, edges), key: 'fraud', unit: 'card payment' };
}

export function creditJourney(credit) {
  const M = credit.M, r = credit.results('model', M.k_default), base = credit.results('late', M.k_default);
  const lanes = ['Customer', 'Bank systems', 'Our credit model', 'Risk team'];
  const steps = [
    { id: 'borrow', lane: 0, row: 0, kind: 'customer', icon: 'pay', title: 'A customer borrows',
      text: 'A loan or a credit card, repaid month by month.', stat: `${fmt(M.n_accounts)} live accounts`,
      detail: `${fmt(M.n_defaults)} of the ${fmt(M.n_accounts)} accounts (${pct(M.default_rate)}) went 90+ days late in the six months after ${M.snapshot}.` },
    { id: 'records', lane: 1, row: 1, kind: 'bank', icon: 'bank', title: 'Month-end records',
      text: 'Balance, days late, amount paid against due, salary in, cash withdrawn.',
      detail: 'Account tables and customer tables the bank already keeps. Nothing new is collected.' },
    { id: 'snapshot', lane: 1, row: 2, kind: 'data', icon: 'data', title: 'A snapshot of one day',
      text: `Only what the bank knew on ${M.snapshot}.`, stat: 'only the past',
      detail: 'Every signal looks backwards from the snapshot date. A test proves it: delete everything after the date, rebuild, and nothing changes.' },
    { id: 'signals', lane: 2, row: 3, kind: 'model', icon: 'signals', title: 'Records become signals',
      text: 'Lateness, payments vs due, cash flow, the customer\u2019s other accounts, trends.', stat: '78 signals',
      detail: 'Cash flow (salary stopping, cash withdrawn, a falling balance) was the strongest group. No single signal matters much: the picture comes from the customer as a whole.' },
    { id: 'model', lane: 2, row: 4, kind: 'model', icon: 'model', title: 'Three tree models, averaged',
      text: 'Each estimates the chance of going 90+ days late within six months.', stat: '3 \u00d7 500 trees',
      detail: 'The three models differ only in their random seed. Averaging them makes the ranking steadier, and it was never worse on any honest fold. Built with scikit-learn, the same library as the fraud model.' },
    { id: 'loss', lane: 2, row: 5, kind: 'model', icon: 'rank', title: 'Chance \u00d7 balance',
      text: 'The expected loss of each account in KWD.', stat: 'expected loss',
      detail: `Our expected loss for the portfolio was ${kwd(M.expected_loss_kwd)}; the real loss was ${kwd(M.actual_loss_kwd)}.` },
    { id: 'normal', lane: 1, row: 6, kind: 'bank', icon: 'bank', title: 'The other 95%',
      text: 'Normal monthly monitoring.',
      detail: 'Most accounts are fine, so they stay in the usual process.' },
    { id: 'watch', lane: 3, row: 6, kind: 'people', icon: 'queue', title: 'Watch list: the top 5%',
      text: 'The accounts most likely to default.', stat: `${fmt(M.k_default)} accounts`,
      detail: 'The list is ordered, so the team can start at the top and stop when its time runs out.' },
    { id: 'act', lane: 3, row: 7, kind: 'people', icon: 'analyst', title: 'The risk team steps in early',
      text: 'Call the customer, offer a payment plan, or lower the limit.',
      detail: 'Six months of warning is the point: the conversation happens before the account is 90 days late.' },
    { id: 'back', lane: 0, row: 9, kind: 'customer', icon: 'ok', title: 'Back on track',
      text: 'Some customers recover with a little help.',
      detail: 'How many recover depends on the action taken. The competition data cannot say, so we do not claim a number.' },
    { id: 'loss2', lane: 3, row: 9, kind: 'risk', icon: 'block', title: 'Loss avoided or reduced',
      text: 'Smaller balance, tighter limit, earlier recovery.',
      detail: 'The flagged defaults carry the loss that can still be reduced.' },
    { id: 'result', lane: 1, row: 10.4, kind: 'money', icon: 'money', w: 560, dx: LANE_W / 2, title: 'What the bank sees',
      text: `${fmt(r.caught)} of ${fmt(M.n_defaults)} defaults flagged, including ${fmt(r.current)} of the ${fmt(M.defaults_current)} that looked fine today (lateness alone: ${fmt(base.current)})`,
      stat: `${kwd(r.loss)} of ${kwd(M.loss_kwd)} loss flagged`,
      detail: `Lateness alone flags ${fmt(base.caught)} defaults carrying ${kwd(base.loss)}. Our ranking flags ${fmt(r.caught)} carrying ${kwd(r.loss)}. Official score ${M.score.toFixed(3)}.` },
  ];
  const edges = [
    ['borrow', 'records'], ['records', 'snapshot', 'month-end'], ['snapshot', 'signals', 'only the past'],
    ['signals', 'model'], ['model', 'loss', 'chance of default'],
    ['loss', 'watch', 'top 5%', { from: 'r', to: 't' }], ['loss', 'normal', 'the rest', { from: 'l', to: 't' }],
    ['watch', 'act'], ['act', 'back', 'recovers', { from: 'l', to: 't' }], ['act', 'loss2', 'still at risk'],
    ['back', 'result', '', { from: 'b', to: 'l' }], ['loss2', 'result', '', { from: 'b', to: 'r' }],
    ['result', 'records', 'next month: score again', { loop: true, from: 'l', to: 'l' }],
  ];
  return { ...build(lanes, steps, edges), key: 'credit', unit: 'customer' };
}
