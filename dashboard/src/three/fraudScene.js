import * as THREE from 'three';

import { BOX, Explorer, V, makeLabel } from './Explorer.js';

// 3D view of the fraud model: x = payment amount (log), y = the model's chance of fraud (log), z = time.
export const COL = {
  caught: [0.24, 0.86, 0.52], missed: [1.0, 0.30, 0.37], alarm: [1.0, 0.69, 0.18], normal: [0.42, 0.50, 0.65],
  burst: [1.0, 0.62, 0.20], ring: [0.78, 0.57, 0.92], single: [0.30, 0.82, 0.95], fraud: [1.0, 0.30, 0.37],
};
export const TYPE_NAME = { 1: 'Burst of payments', 2: 'Shared device (ring)', 3: 'Single large payment' };
export const TYPE_COL = { 1: COL.burst, 2: COL.ring, 3: COL.single };
export const DAY0 = Date.UTC(2026, 2, 1);          // day 0 of the check period: 1 March 2026

const COEF = { value: [1, 1], prob: [0, 1], amount: [1, 0] };      // the wall is a*log(amount) + b*log(p) = c

export function createFraudExplorer(host, model, handlers) {
  const { DATA, M, P, N, RANK } = model;
  const { W, H, D } = BOX;
  const sx = (la) => ((la - M.la_min) / (M.la_max - M.la_min)) * W;
  const sy = (lp) => ((lp - M.lp_min) / (0 - M.lp_min)) * H;
  const sz = (day) => (day / M.days) * D;

  const pos = new Float32Array(N * 3), hot = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = sx(P.la[i]); pos[i * 3 + 1] = sy(P.lp[i]); pos[i * 3 + 2] = sz(P.day[i]);
    hot[i] = P.fraud[i] ? 1 : 0;
  }

  const amtTicks = [0, 1, 2, 3].filter((t) => t >= M.la_min && t <= M.la_max);        // 1, 10, 100, 1,000 KWD
  const dayTicks = [0, 31, 61, 92].filter((d) => d <= M.days + 0.5);
  const dayName = (d) => new Date(DAY0 + d * 86400000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const axes = {
    x: { grid: amtTicks.map(sx), ticks: amtTicks.map((t) => ({ at: sx(t), text: t >= 3 ? '1,000' : String(Math.round(10 ** t)) })), title: 'Payment amount (KWD, log) →' },
    y: {
      grid: [-6, -5, -4, -3, -2, -1, 0].map(sy),
      ticks: [[-6, '0.0001%'], [-4, '0.01%'], [-2, '1%'], [0, '100%']].map(([t, text]) => ({ at: sy(t), text })),
      tickX: -0.55, titleX: 1.6, title: '↑ Chance of fraud (log)',
    },
    z: { grid: dayTicks.map(sz), ticks: dayTicks.map((d) => ({ at: sz(d), text: dayName(d) })), titleOff: 1.3, titleY: -1.6, title: 'Time (Mar–May) →' },
  };

  const style = (i, st, out) => {
    const r = RANK[st.mode][i], reviewed = r > 0 && r <= st.K, isF = P.fraud[i] === 1;
    let c, a, s;
    if (st.color === 'outcome') {
      if (isF) { c = reviewed ? COL.caught : COL.missed; a = 1; s = 10; }
      else if (reviewed) { c = COL.alarm; a = 0.95; s = 4.6; }
      else { c = COL.normal; a = st.bulk ? 0.26 : 0; s = 2.0; }
    } else if (st.color === 'truth') {
      if (isF) { c = COL.fraud; a = 1; s = 9; } else { c = COL.normal; a = st.bulk ? 0.3 : 0; s = 2.1; }
    } else if (isF) { c = TYPE_COL[P.ftype[i]] || COL.fraud; a = 1; s = 9.5; }
    else { c = COL.normal; a = st.bulk ? 0.3 : 0; s = 2.1; }
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = a; out[4] = s;
  };

  // The cut-off wall: the set of points whose ranking score equals the K-th best score.
  const setupCut = (ex) => {
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
    wallGeo.setIndex([0, 1, 2, 0, 2, 3]);
    const wallMesh = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    wallMesh.renderOrder = 0;
    const wallEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(), V(), V(), V()]), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, depthWrite: false }));
    const wallTag = makeLabel('REVIEWED SIDE', { color: '#ffd27a', size: 0.46, bold: true, bg: 'rgba(60,40,5,.78)' });
    ex.scene.add(wallMesh, wallEdge, wallTag);

    const clipLine = (a, b, c) => {
      const pts = [], add = (x, y) => { if (x >= M.la_min - 1e-6 && x <= M.la_max + 1e-6 && y >= M.lp_min - 1e-6 && y <= 1e-6) pts.push([x, y]); };
      if (b !== 0) { add(M.la_min, (c - a * M.la_min) / b); add(M.la_max, (c - a * M.la_max) / b); }
      if (a !== 0) { add((c - b * M.lp_min) / a, M.lp_min); add(c / a, 0); }
      if (pts.length < 2) return null;
      let best = [pts[0], pts[1]], bd = -1;                                 // the two farthest-apart intersections
      for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
        if (d > bd) { bd = d; best = [pts[i], pts[j]]; }
      }
      return best;
    };

    return {
      update(st) {
        const [a, b] = COEF[st.mode], seg = st.wall && st.K > 0 ? clipLine(a, b, DATA.thr[st.mode][st.K]) : null;
        wallMesh.visible = wallEdge.visible = wallTag.visible = !!seg;
        if (!seg) return;
        const [[x1, y1], [x2, y2]] = seg;
        const q = [V(sx(x1), sy(y1), 0), V(sx(x2), sy(y2), 0), V(sx(x2), sy(y2), D), V(sx(x1), sy(y1), D)];
        const pa = wallGeo.attributes.position.array;
        q.forEach((v, i) => { pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z; });
        wallGeo.attributes.position.needsUpdate = true;
        wallGeo.computeBoundingSphere();
        wallEdge.geometry.setFromPoints(q);
        // tag on the reviewed side (the direction in which the ranking score increases), near the middle of the wall
        const mx = (q[0].x + q[1].x) / 2, my = (q[0].y + q[1].y) / 2;
        const gx = a * (W / (M.la_max - M.la_min)), gy = b * (H / -M.lp_min), n = Math.hypot(gx, gy) || 1;
        wallTag.position.set(THREE.MathUtils.clamp(mx + (gx / n) * 2.0, 1.2, W - 1.2), THREE.MathUtils.clamp(my + (gy / n) * 2.0, 0.5, H - 0.5), D * 0.5);
      },
    };
  };

  return new Explorer(host, {
    N, pos, hot, axes, style, setupCut,
    sideView: { name: 'time', dx: -23 },                    // from the left, so time runs left to right
    initial: { mode: 'value', K: M.k_official, color: 'outcome', wall: true, bulk: true, autoRotate: false },
  }, handlers);
}
