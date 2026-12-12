import * as THREE from 'three';

import { BOX, Explorer, V, makeLabel } from './Explorer.js';

// 3D view of the credit model: x = days late today, y = the model's chance of default (log), z = cash withdrawn / usual salary.
export const COL = {
  caught: [0.24, 0.86, 0.52], missed: [1.0, 0.30, 0.37], alarm: [1.0, 0.69, 0.18], normal: [0.42, 0.50, 0.65],
  card: [0.50, 0.70, 1.0], consumer: [1.0, 0.62, 0.20], installment: [0.78, 0.57, 0.92], bad: [1.0, 0.30, 0.37],
};
export const PROD = ['Credit card', 'Consumer loan', 'Installment loan'];
export const PROD_COL = [COL.card, COL.consumer, COL.installment];

// Most accounts are exactly 0 days late, so spread them a little (a fixed jitter) to see the stack.
const jitter = (i) => ((((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5);
const pctName = (t) => (t >= 0 ? '100%' : t === -1 ? '10%' : t === -2 ? '1%' : t === -3 ? '0.1%' : t === -4 ? '0.01%' : '0.001%');

export function createCreditExplorer(host, model, handlers) {
  const { DATA, M, P, N, RANK } = model;
  const { W, H, D } = BOX;
  const sx = (d) => (d / M.dpd_max_axis) * W;
  const sy = (lp) => ((lp - M.lp_min) / (0 - M.lp_min)) * H;
  const sz = (z) => (z / M.z_max) * D;

  const pos = new Float32Array(N * 3), hot = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const days = Math.max(0, P.dpd[i] + (P.dpd[i] === 0 ? jitter(i) * 1.2 + 0.6 : jitter(i) * 0.8));
    pos[i * 3] = sx(days); pos[i * 3 + 1] = sy(P.lp[i]); pos[i * 3 + 2] = sz(P.z[i]);
    hot[i] = P.y[i] ? 1 : 0;
  }

  const dTicks = [0, 30, 60, 90], zTicks = [0, 0.4, 0.8, 1.2, 1.6], pTicks = [];
  for (let t = Math.ceil(M.lp_min); t <= 0; t++) pTicks.push(t);
  const axes = {
    x: { grid: dTicks.map(sx), ticks: dTicks.map((d) => ({ at: sx(d), text: String(d) })), title: 'Days late today →' },
    y: { grid: pTicks.map(sy), ticks: pTicks.map((t) => ({ at: sy(t), text: pctName(t) })), tickX: -0.7, titleX: 1.9, title: '↑ Chance of default (log)' },
    z: { grid: zTicks.map(sz), ticks: zTicks.map((z) => ({ at: sz(z), text: `${Math.round(z * 100)}%` })), titleOff: 1.9, titleY: -1.4, title: 'Cash ÷ salary →' },
  };

  const style = (i, st, out) => {
    const r = RANK[st.mode][i], on = r > 0 && r <= st.K, isD = P.y[i] === 1;
    let c, a, s;
    if (st.color === 'outcome') {
      if (isD) { c = on ? COL.caught : COL.missed; a = 1; s = 9; }
      else if (on) { c = COL.alarm; a = 0.9; s = 3.6; }
      else { c = COL.normal; a = st.bulk ? 0.22 : 0; s = 1.9; }
    } else if (st.color === 'truth') {
      if (isD) { c = COL.bad; a = 1; s = 8.5; } else { c = COL.normal; a = st.bulk ? 0.26 : 0; s = 2.0; }
    } else { c = PROD_COL[P.prod[i]] || COL.normal; a = isD ? 1 : st.bulk ? 0.4 : 0; s = isD ? 8.5 : 2.4; }
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = a; out[4] = s;
  };

  // The cut-off plane: risk above it (model) or lateness beyond it (lateness only) puts an account on the watch list.
  const setupCut = (ex) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const plane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
    plane.renderOrder = 2;
    const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(1, 0, 0), V(1, 1, 0), V(0, 1, 0)]), new THREE.LineBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.9 }));
    edge.renderOrder = 4;
    const tag = makeLabel('on the watch list ↑', { color: '#ffb02e', size: 0.5, bold: true });
    ex.scene.add(plane, edge, tag);
    return {
      update(st) {
        const K = st.K, show = st.wall && K > 0;
        plane.visible = edge.visible = tag.visible = show;
        if (!show) return;
        let q;
        if (st.mode === 'model') {
          const y = THREE.MathUtils.clamp(sy(DATA.thr.model[K]), 0, H);
          q = [V(0, y, 0), V(W, y, 0), V(W, y, D), V(0, y, D)];
          tag.position.set(W - 1.8, Math.min(y + 0.55, H - 0.2), D * 0.5);
        } else {
          const x = THREE.MathUtils.clamp(sx(Math.max(DATA.thr.late[K], 0.5)), 0, W);
          q = [V(x, 0, 0), V(x, H, 0), V(x, H, D), V(x, 0, D)];
          tag.position.set(Math.min(x + 1.6, W - 1.0), H - 0.6, D * 0.5);
        }
        const pa = geo.attributes.position.array;
        q.forEach((v, i) => { pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z; });
        geo.attributes.position.needsUpdate = true;
        geo.computeBoundingSphere();
        edge.geometry.setFromPoints(q);
      },
    };
  };

  return new Explorer(host, {
    N, pos, hot, axes, style, setupCut,
    sideView: { name: 'side', dx: 23 },
    initial: { mode: 'model', K: M.k_default, color: 'outcome', wall: true, bulk: true, autoRotate: false },
  }, handlers);
}
