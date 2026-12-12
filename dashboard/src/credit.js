import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// =====================================================================================================
// Data: exported by tools/export_credit.py (window.CREDIT_DATA). The numbers in the results panel (caught,
// missed, loss, curves, calibration, importance) are exact on ALL accounts of the snapshot; the dots are a sample.
// =====================================================================================================
const DATA = window.CREDIT_DATA;
if (!DATA) {
  const e = document.getElementById('err');
  e.style.display = 'flex';
  e.textContent = 'data/credit_data.js is missing. Run: python dashboard/tools/export_credit.py';
  throw new Error('no data');
}
const M = DATA.meta, P = DATA.points, N = P.dpd.length, KMAX = M.kmax;
const MODES = ['model', 'late'];
const MODE_NAME = { model: 'Our model', late: 'Lateness only' };
const RANK = { model: P.rank_model, late: P.rank_late };
const COL = {
  caught: [0.24, 0.86, 0.52], missed: [1.0, 0.30, 0.37], alarm: [1.0, 0.69, 0.18], normal: [0.42, 0.50, 0.65],
  card: [0.50, 0.70, 1.0], consumer: [1.0, 0.62, 0.20], installment: [0.78, 0.57, 0.92], bad: [1.0, 0.30, 0.37],
};
const PROD = ['Credit card', 'Consumer loan', 'Installment loan'];
const PROD_COL = [COL.card, COL.consumer, COL.installment];
const hex = (c) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const $ = (id) => document.getElementById(id);

// World box: x = days late today, y = chance of default (log), z = cash withdrawn / usual salary
const W = 10, H = 6, DEPTH = 8;
const sx = (d) => (d / M.dpd_max_axis) * W;
const sy = (lp) => ((lp - M.lp_min) / (0 - M.lp_min)) * H;
const sz = (z) => (z / M.z_max) * DEPTH;
const CENTER = new THREE.Vector3(W / 2, H / 2, DEPTH / 2);
const state = { mode: 'model', K: M.k_default, color: 'outcome', wall: true, bulk: true, hover: -1, pinned: -1 };

// =====================================================================================================
// Renderer, camera, controls
// =====================================================================================================
const host = $('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
host.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b1220);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
const VIEWS = {
  iso: { pos: new THREE.Vector3(15.5, 9.2, 19.5), target: CENTER.clone() },
  front: { pos: new THREE.Vector3(W / 2, H / 2, DEPTH / 2 + 21), target: CENTER.clone() },
  side: { pos: new THREE.Vector3(W / 2 + 23, H / 2 + 1.2, DEPTH / 2), target: CENTER.clone() },
};
camera.position.copy(VIEWS.iso.pos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(VIEWS.iso.target);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.autoRotateSpeed = 0.7;
controls.minDistance = 6; controls.maxDistance = 60;

function label(text, { color = '#93a0b8', size = 0.5, bold = false } = {}) {
  const c = document.createElement('canvas');
  const px = 56, font = `${bold ? '700 ' : ''}${px}px -apple-system, Segoe UI, Roboto, Arial, sans-serif`;
  const ctx = c.getContext('2d'); ctx.font = font;
  c.width = Math.ceil(ctx.measureText(text).width) + 24; c.height = px + 24;
  const c2 = c.getContext('2d');
  c2.font = font; c2.fillStyle = color; c2.textBaseline = 'middle'; c2.textAlign = 'center';
  c2.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  spr.scale.set((c.width / c.height) * size, size, 1); spr.renderOrder = 10;
  return spr;
}

// =====================================================================================================
// Axes, box, grids
// =====================================================================================================
const staticGroup = new THREE.Group(); scene.add(staticGroup);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function lines(pairs, color, opacity) {
  const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pairs.flat()),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  staticGroup.add(l); return l;
}
lines([[V(0, 0, 0), V(W, 0, 0)], [V(0, 0, 0), V(0, H, 0)], [V(0, 0, 0), V(0, 0, DEPTH)], [V(W, 0, 0), V(W, H, 0)], [V(0, H, 0), V(W, H, 0)],
       [V(W, 0, 0), V(W, 0, DEPTH)], [V(0, 0, DEPTH), V(W, 0, DEPTH)], [V(0, H, 0), V(0, H, DEPTH)], [V(0, 0, DEPTH), V(0, H, DEPTH)],
       [V(W, H, 0), V(W, H, DEPTH)], [V(0, H, DEPTH), V(W, H, DEPTH)], [V(W, 0, DEPTH), V(W, H, DEPTH)]], 0x7f8db0, 0.55);
const dTicks = [0, 30, 60, 90], zTicks = [0, 0.4, 0.8, 1.2, 1.6];
const pTicks = [];
for (let t = Math.ceil(M.lp_min); t <= 0; t++) pTicks.push(t);
const gridPairs = [];
dTicks.forEach((d) => gridPairs.push([V(sx(d), 0, 0), V(sx(d), 0, DEPTH)], [V(sx(d), 0, 0), V(sx(d), H, 0)]));
zTicks.forEach((z) => gridPairs.push([V(0, 0, sz(z)), V(W, 0, sz(z))], [V(0, 0, sz(z)), V(0, H, sz(z))]));
pTicks.forEach((t) => gridPairs.push([V(0, sy(t), 0), V(W, sy(t), 0)], [V(0, sy(t), 0), V(0, sy(t), DEPTH)]));
lines(gridPairs, 0x4a5878, 0.28);
const zLabels = [], dLabels = [];
dTicks.forEach((d) => { const s = label(String(d), { size: 0.42 }); s.position.set(sx(d), -0.45, DEPTH + 0.35); staticGroup.add(s); dLabels.push(s); });
const pctName = (t) => (t >= 0 ? '100%' : t === -1 ? '10%' : t === -2 ? '1%' : t === -3 ? '0.1%' : t === -4 ? '0.01%' : '0.001%');
pTicks.forEach((t) => { const s = label(pctName(t), { size: 0.42 }); s.position.set(-0.7, sy(t), DEPTH + 0.2); staticGroup.add(s); });
zTicks.forEach((z) => { const s = label(Math.round(z * 100) + '%', { size: 0.42 }); s.position.set(W + 0.9, -0.45, sz(z)); staticGroup.add(s); zLabels.push(s); });
const ax1 = label('Days late today →', { color: '#cdd6e8', size: 0.5, bold: true }); ax1.position.set(W / 2, -1.0, DEPTH + 1.9); staticGroup.add(ax1); dLabels.push(ax1);
const ax2 = label('↑ Chance of default (log)', { color: '#cdd6e8', size: 0.5, bold: true }); ax2.position.set(1.9, H + 0.75, DEPTH); staticGroup.add(ax2);
const ax3 = label('Cash withdrawn ÷ salary →', { color: '#cdd6e8', size: 0.5, bold: true }); ax3.position.set(W + 2.7, -1.4, DEPTH / 2); staticGroup.add(ax3); zLabels.push(ax3);
const viewDir = new THREE.Vector3();
function updateAxisLabels() {
  camera.getWorldDirection(viewDir);
  const endOnZ = Math.abs(viewDir.z) > 0.965, endOnX = Math.abs(viewDir.x) > 0.965;
  const nearRight = camera.position.x > W / 2;
  zLabels.forEach((s) => { s.visible = !endOnZ; s.position.x = nearRight ? W + (s === ax3 ? 2.7 : 0.9) : -(s === ax3 ? 2.7 : 0.9); });
  dLabels.forEach((s) => (s.visible = !endOnX));
}

// =====================================================================================================
// The points
// =====================================================================================================
const vertexShader = `
  attribute float aSize; attribute vec4 aColor; uniform float uPR; varying vec4 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPR * (22.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const fragmentShader = `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float a = smoothstep(0.5, 0.40, d);
    vec3 rgb = vColor.rgb * (d > 0.36 ? 0.62 : 1.0);
    gl_FragColor = vec4(rgb, vColor.a * a);
  }`;
function makePoints(count, order) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, uniforms: { uPR: { value: renderer.getPixelRatio() } } }));
  pts.frustumCulled = false; pts.renderOrder = order; scene.add(pts); return pts;
}
// x = days late: most accounts are exactly 0, so spread them a little (a fixed jitter) to see the stack
const jitter = (i) => ((((i * 2654435761) >>> 0) % 1000) / 1000 - 0.5);
const slot = new Int32Array(N);
let nBulk = 0, nDef = 0;
for (let i = 0; i < N; i++) slot[i] = P.y[i] ? nDef++ : nBulk++;
const bulk = makePoints(nBulk, 1), defs = makePoints(nDef, 3);
const worldPos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  const arr = (P.y[i] ? defs : bulk).geometry.attributes.position.array, k = slot[i] * 3;
  const x = sx(Math.max(0, P.dpd[i] + (P.dpd[i] === 0 ? jitter(i) * 1.2 + 0.6 : jitter(i) * 0.8)));
  arr[k] = worldPos[i * 3] = x; arr[k + 1] = worldPos[i * 3 + 1] = sy(P.lp[i]); arr[k + 2] = worldPos[i * 3 + 2] = sz(P.z[i]);
}
function setPoint(i, c, a, size) {
  const o = P.y[i] ? defs : bulk, k = slot[i];
  const col = o.geometry.attributes.aColor.array, sizes = o.geometry.attributes.aSize.array;
  col[k * 4] = c[0]; col[k * 4 + 1] = c[1]; col[k * 4 + 2] = c[2]; col[k * 4 + 3] = a; sizes[k] = size;
}
function recolor() {
  const r = RANK[state.mode], K = state.K;
  for (let i = 0; i < N; i++) {
    const isD = P.y[i] === 1, on = r[i] > 0 && r[i] <= K;
    if (state.color === 'outcome') {
      if (isD) setPoint(i, on ? COL.caught : COL.missed, 1, 9);
      else if (on) setPoint(i, COL.alarm, 0.9, 3.6);
      else setPoint(i, COL.normal, state.bulk ? 0.22 : 0, 1.9);
    } else if (state.color === 'truth') {
      if (isD) setPoint(i, COL.bad, 1, 8.5);
      else setPoint(i, COL.normal, state.bulk ? 0.26 : 0, 2.0);
    } else {
      setPoint(i, PROD_COL[P.prod[i]] || COL.normal, isD ? 1 : state.bulk ? 0.4 : 0, isD ? 8.5 : 2.4);
    }
  }
  [bulk, defs].forEach((o) => { o.geometry.attributes.aColor.needsUpdate = true; o.geometry.attributes.aSize.needsUpdate = true; });
}

// =====================================================================================================
// The cut-off plane: risk above it (model) or lateness beyond it (lateness only) is on the watch list
// =====================================================================================================
const planeGeo = new THREE.BufferGeometry();
planeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
planeGeo.setIndex([0, 1, 2, 0, 2, 3]);
const plane = new THREE.Mesh(planeGeo, new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
plane.renderOrder = 2; scene.add(plane);
const planeEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(0, 0, 0), V(1, 0, 0), V(1, 1, 0), V(0, 1, 0)]), new THREE.LineBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.9 }));
planeEdge.renderOrder = 4; scene.add(planeEdge);
const planeTag = label('on the watch list ↑', { color: '#ffb02e', size: 0.5, bold: true });
scene.add(planeTag);
function updatePlane() {
  const K = state.K, show = state.wall && K > 0;
  plane.visible = planeEdge.visible = planeTag.visible = show;
  if (!show) return;
  let q;
  if (state.mode === 'model') {
    const y = THREE.MathUtils.clamp(sy(DATA.thr.model[K]), 0, H);
    q = [V(0, y, 0), V(W, y, 0), V(W, y, DEPTH), V(0, y, DEPTH)];
    planeTag.position.set(W - 1.8, Math.min(y + 0.55, H - 0.2), DEPTH * 0.5); planeTag.material.map.needsUpdate = true;
  } else {
    const x = THREE.MathUtils.clamp(sx(Math.max(DATA.thr.late[K], 0.5)), 0, W);
    q = [V(x, 0, 0), V(x, H, 0), V(x, H, DEPTH), V(x, 0, DEPTH)];
    planeTag.position.set(Math.min(x + 1.6, W - 1.0), H - 0.6, DEPTH * 0.5);
  }
  const pa = planeGeo.attributes.position.array;
  q.forEach((v, i) => { pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z; });
  planeGeo.attributes.position.needsUpdate = true; planeGeo.computeBoundingSphere();
  planeEdge.geometry.setFromPoints(q);
}

// =====================================================================================================
// Results panel, charts
// =====================================================================================================
const GCOL = { model: '#7fb2ff', late: '#ffb02e', perfect: '#3ddc84', random: '#93a0b8' };
function prep(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight, ctx = canvas.getContext('2d');
  canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  ctx.font = '10px -apple-system, Segoe UI, sans-serif'; ctx.fillStyle = '#93a0b8'; ctx.lineWidth = 1;
  return { ctx, w, h };
}
const niceStep = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
function drawGain() {
  const { ctx, w, h } = prep($('gain'));
  const L = 38, R = 8, T = 12, B = 34, pw = w - L - R, ph = h - T - B, ymax = M.n_defaults * 1.05;
  const X = (k) => L + (k / KMAX) * pw, Y = (v) => T + ph - (v / ymax) * ph;
  ctx.strokeStyle = 'rgba(255,255,255,.10)';
  const ys = niceStep(ymax / 4);
  for (let v = 0; v <= ymax; v += ys) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(fmt(v), L - 4, Y(v) + 3); }
  [0, 1, 2, 3, 4].map((q) => Math.round((q * KMAX) / 4)).forEach((k) => { ctx.textAlign = k === KMAX ? 'right' : 'center'; ctx.fillText(fmt(k), X(k) + (k === KMAX ? 2 : 0), h - 18); });
  const line = (arr, color, wd, dash) => { ctx.beginPath(); ctx.setLineDash(dash || []); ctx.strokeStyle = color; ctx.lineWidth = wd; arr.forEach((v, k) => (k ? ctx.lineTo(X(k), Y(v)) : ctx.moveTo(X(k), Y(v)))); ctx.stroke(); ctx.setLineDash([]); };
  line(DATA.perfect.caught, GCOL.perfect, 1.5, [4, 3]);
  line([0, M.n_defaults * KMAX / M.n_accounts], GCOL.random, 1, [2, 3]);
  MODES.filter((m) => m !== state.mode).forEach((m) => line(DATA.curves[m].caught, GCOL[m], 1.2));
  line(DATA.curves[state.mode].caught, GCOL[state.mode], 2.6);
  const K = state.K; ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(K), T); ctx.lineTo(X(K), T + ph); ctx.stroke();
  ctx.fillStyle = GCOL[state.mode]; ctx.beginPath(); ctx.arc(X(K), Y(DATA.curves[state.mode].caught[K]), 4, 0, 7); ctx.fill();
  ctx.fillStyle = '#93a0b8'; ctx.textAlign = 'right'; ctx.fillText('accounts on the watch list →', w - R, h - 4);
}
function drawCalib() {
  const { ctx, w, h } = prep($('calib'));
  const g = DATA.calibration, L = 44, R = 6, T = 10, B = 34, pw = w - L - R, ph = h - T - B;
  const ymax = Math.max(...g.map((r) => Math.max(r.expected_kwd, r.actual_kwd))) * 1.1;
  const Y = (v) => T + ph - (v / ymax) * ph, slotW = pw / g.length;
  ctx.strokeStyle = 'rgba(255,255,255,.10)';
  const ys = niceStep(ymax / 4);
  for (let v = 0; v <= ymax; v += ys) { ctx.beginPath(); ctx.moveTo(L, Y(v)); ctx.lineTo(w - R, Y(v)); ctx.stroke(); ctx.textAlign = 'right'; ctx.fillText(v >= 1e6 ? (v / 1e6) + 'M' : v >= 1e3 ? (v / 1e3) + 'k' : String(v), L - 4, Y(v) + 3); }
  g.forEach((r, i) => {
    const x = L + i * slotW + slotW * 0.12, bw = slotW * 0.38;
    ctx.fillStyle = '#7fb2ff'; ctx.fillRect(x, Y(r.expected_kwd), bw, T + ph - Y(r.expected_kwd));
    ctx.fillStyle = '#ff4d5e'; ctx.fillRect(x + bw + 1, Y(r.actual_kwd), bw, T + ph - Y(r.actual_kwd));
    ctx.fillStyle = '#93a0b8'; ctx.textAlign = 'center'; ctx.fillText(String(i + 1), L + i * slotW + slotW / 2, h - 20);
  });
  ctx.textAlign = 'left'; ctx.fillStyle = '#7fb2ff'; ctx.fillText('■ model expects', L + 4, h - 4);
  ctx.fillStyle = '#ff4d5e'; ctx.fillText('■ really lost', L + 100, h - 4);
  ctx.fillStyle = '#93a0b8'; ctx.textAlign = 'right'; ctx.fillText('risk group (1 = safest) →', w - R, h - 4);
}
function updateResults() {
  const K = state.K, c = DATA.curves[state.mode], caught = c.caught[K], cur = c.caught_current[K], loss = c.loss_kwd[K];
  const recall = caught / M.n_defaults, prec = K ? caught / K : 0, lift = K ? prec / M.default_rate : 0;
  $('kValue').textContent = fmt(K); $('kPct').textContent = `accounts · ${(100 * K / M.n_accounts).toFixed(1)}% of all`; $('kSlider').value = K;
  $('rRecall').textContent = (100 * recall).toFixed(0) + '%'; $('rRecallBar').style.width = (100 * recall).toFixed(1) + '%';
  $('rCaught').textContent = `${caught} of ${M.n_defaults}`; $('rCurrent').textContent = `${cur} of ${M.defaults_current}`;
  $('rMissed').textContent = String(M.n_defaults - caught); $('rFalse').textContent = fmt(K - caught);
  $('rLoss').textContent = `${fmt(loss)} of ${fmt(M.loss_kwd)} KWD`; $('rLift').textContent = K ? lift.toFixed(1) + '×' : '–';
  $('narr').innerHTML = K === 0
    ? `With an empty list nothing is caught. Drag the list size to see how many defaults the <b>${MODE_NAME[state.mode].toLowerCase()}</b> ranking finds.`
    : `Watching the top <b>${fmt(K)}</b> accounts (${(100 * K / M.n_accounts).toFixed(1)}%) catches <b>${caught} of ${M.n_defaults}</b> defaults, ${lift.toFixed(1)} times better than picking at random. `
      + `<b>${cur}</b> of them were <b>current</b> today: ${state.mode === 'model' ? 'lateness alone cannot see these, the cash-flow and payment signals can' : 'a lateness-only list finds almost none of these'}.`;
  $('modeBars').innerHTML = MODES.map((m) => {
    const s = DATA.curves[m].caught[K] / M.n_defaults;
    return `<div class="mbar ${m === state.mode ? 'cur' : ''}"><div class="t"><span style="color:${GCOL[m]}">● ${MODE_NAME[m]}</span><span>${(100 * s).toFixed(0)}% (${DATA.curves[m].caught[K]})</span></div><div class="bar"><i style="width:${(s * 100).toFixed(1)}%;background:${GCOL[m]}"></i></div></div>`;
  }).join('');
  drawGain();
}
function staticPanels() {
  $('snapName').textContent = M.snapshot; $('kDef').textContent = fmt(M.n_defaults); $('kSlider').max = KMAX;
  $('official').innerHTML = `<div><b>${M.score.toFixed(3)}</b><small>score</small></div><div><b>${M.skill.toFixed(3)}</b><small>ranking skill</small></div><div><b>${M.lce.toFixed(3)}</b><small>loss error</small></div>`;
  const mx = Math.max(...DATA.importance.map((r) => r.drop), 1e-9);
  const NAMES = { E_cashflow: 'Cash flow (salary, cash, balance)', A_lateness: 'Lateness', B_payment: 'Payment behaviour', F_cross_account: 'Customer\'s other accounts',
    C_exposure: 'Balance, limit, spend', G_trends: 'Trends', I_affordability: 'Affordability (debt vs salary)', D_product: 'Product', H_history: 'History' };
  $('imp').innerHTML = DATA.importance.map((r) => `<div class="mbar"><div class="t"><span>${NAMES[r.group] || r.group}</span><span>${r.drop.toFixed(3)}</span></div><div class="bar"><i style="width:${Math.max(0, r.drop) / mx * 100}%;background:#c792ea"></i></div></div>`).join('')
    + '<p class="sub" style="font-size:11px;margin:4px 0 0">Drop in average precision when this group of inputs is shuffled on the accounts shown.</p>';
  drawCalib();
}

// =====================================================================================================
// Legend, hover, click
// =====================================================================================================
function updateLegend() {
  requestAnimationFrame(() => layoutScene());
  const item = (c, t) => `<span><i style="background:${hex(c)}"></i>${t}</span>`;
  $('legend').innerHTML = state.color === 'outcome'
    ? item(COL.caught, 'Default caught') + item(COL.missed, 'Default missed') + item(COL.alarm, 'Watched, no default') + item(COL.normal, 'No default (a sample)')
    : state.color === 'truth' ? item(COL.bad, 'Defaulted') + item(COL.normal, 'Did not default (a sample)')
    : PROD.map((t, i) => item(PROD_COL[i], t)).join('');
}
const tip = $('tip'), v3 = new THREE.Vector3();
let mouse = { x: -1, y: -1, in: false }, dirty = true;
function pick() {
  const rect = renderer.domElement.getBoundingClientRect(), w = rect.width, h = rect.height;
  let best = -1, bd = 1e9;
  camera.updateMatrixWorld();
  for (let i = 0; i < N; i++) {
    if (!P.y[i] && !state.bulk && !(RANK[state.mode][i] > 0 && RANK[state.mode][i] <= state.K)) continue;
    v3.set(worldPos[i * 3], worldPos[i * 3 + 1], worldPos[i * 3 + 2]).project(camera);
    if (v3.z > 1 || v3.z < -1) continue;
    const dx = (v3.x * 0.5 + 0.5) * w - mouse.x, dy = (-v3.y * 0.5 + 0.5) * h - mouse.y, d = Math.hypot(dx, dy) * (P.y[i] ? 0.6 : 1);
    if (d < bd) { bd = d; best = i; }
  }
  return bd < 14 ? best : -1;
}
const pct = (p) => (p >= 0.1 ? (p * 100).toFixed(0) : (p * 100).toFixed(p >= 0.001 ? 1 : 2)) + '%';
function pointText(i) {
  const r = RANK[state.mode][i], on = r > 0 && r <= state.K;
  const verdict = on ? '<span class="tag" style="background:rgba(255,176,46,.18);color:#ffb02e">on the watch list</span>' : '<span class="tag ok">not watched</span>';
  const truth = P.y[i] ? '<span class="tag bad">DEFAULTED</span>' : '<span class="tag ok">no default</span>';
  return `${truth} ${verdict}<br>${PROD[P.prod[i]]} · balance <b>${fmt(P.bal[i])} KWD</b><br>Days late today <b>${P.dpd[i]}</b>`
    + `<br>Chance of default <b>${pct(P.p[i])}</b><br>Rank (${MODE_NAME[state.mode].toLowerCase()}): <b>${r ? '#' + fmt(r) : 'beyond #' + fmt(KMAX)}</b>`;
}
function signs(i) {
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
}
function renderPinned() {
  const i = state.pinned, box = $('sel');
  if (i < 0) { box.style.display = 'none'; return; }
  const sg = signs(i);
  $('selBody').innerHTML = `<h3>Selected account</h3>${pointText(i)}<h3 style="margin-top:10px">Warning signs present</h3>`
    + (sg.length ? `<ul>${sg.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="sub" style="margin:4px 0 0">None of the usual warning signs: this looks like an ordinary account.</p>')
    + '<p class="sub" style="margin:8px 0 0;font-size:11px">Readable facts from the model\'s inputs, not an exact explanation of its score.</p>';
  box.style.display = 'block';
}
const ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }));
ring.visible = false; ring.renderOrder = 12; scene.add(ring);
function placeRing(i) {
  if (i < 0) { ring.visible = false; return; }
  ring.position.set(worldPos[i * 3], worldPos[i * 3 + 1], worldPos[i * 3 + 2]); ring.visible = true;
}
function refresh() { recolor(); updatePlane(); updateResults(); renderPinned(); }

// =====================================================================================================
// Controls and events
// =====================================================================================================
let camTween = null;
function setView(name, instant) {
  const v = VIEWS[name]; if (!v) return;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === name));
  if (instant) { camera.position.copy(v.pos); controls.target.copy(v.target); }
  else camTween = { t0: performance.now(), dur: 650, p0: camera.position.clone(), p1: v.pos.clone(), t0v: controls.target.clone(), t1: v.target.clone() };
  dirty = true;
}
function setMode(m) { state.mode = m; document.querySelectorAll('#modeBtns button').forEach((b) => b.classList.toggle('on', b.dataset.mode === m)); refresh(); }
function setColor(c) { state.color = c; $('colorSel').value = c; updateLegend(); refresh(); }
let sweepRaf = 0;
function stopSweep() { if (sweepRaf) cancelAnimationFrame(sweepRaf); sweepRaf = 0; $('btnSweep').textContent = '▶ Sweep'; }
function setK(k, fromUser = true) { if (fromUser) stopSweep(); state.K = Math.max(0, Math.min(KMAX, Math.round(k))); refresh(); }
document.querySelectorAll('#modeBtns button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$('colorSel').onchange = (e) => setColor(e.target.value);
$('kSlider').addEventListener('input', (e) => setK(+e.target.value));
$('btnFive').onclick = () => setK(M.k_default); $('btnDef').onclick = () => setK(M.n_defaults);
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
$('tWall').onchange = (e) => { state.wall = e.target.checked; updatePlane(); dirty = true; };
$('tBulk').onchange = (e) => { state.bulk = e.target.checked; refresh(); };
$('tRotate').onchange = (e) => { controls.autoRotate = e.target.checked; dirty = true; };
$('btnSweep').onclick = () => {
  if (sweepRaf) { stopSweep(); return; }
  $('btnSweep').textContent = '■ Stop';
  const t0 = performance.now(), dur = 7000;
  const step = (t) => { const u = Math.min((t - t0) / dur, 1), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; setK(e * KMAX, false); if (u < 1) sweepRaf = requestAnimationFrame(step); else stopSweep(); };
  setK(0, false); sweepRaf = requestAnimationFrame(step);
};
$('btnAbout').onclick = () => ($('about').style.display = 'flex'); $('aboutClose').onclick = () => ($('about').style.display = 'none');
$('about').addEventListener('click', (e) => { if (e.target === $('about')) $('about').style.display = 'none'; });
const toggleUI = () => { document.body.classList.toggle('hide-ui'); layoutScene(); }; $('btnHide').onclick = toggleUI;
function fold(id, btn) { const p = $(id); p.classList.toggle('folded'); $(btn).textContent = p.classList.contains('folded') ? '+' : '–'; layoutScene(); drawGain(); drawCalib(); }
$('foldL').onclick = () => fold('left', 'foldL'); $('foldR').onclick = () => fold('right', 'foldR');
if (window.innerWidth < 1180) fold('right', 'foldR');
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  if (e.key === 'h' || e.key === 'H') toggleUI();
  else if (e.key === 'ArrowRight') { setK(state.K + (e.shiftKey ? 10 : 1)); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { setK(state.K - (e.shiftKey ? 10 : 1)); e.preventDefault(); }
  else if (e.key === 'Escape') { $('about').style.display = 'none'; }
});
const cvs = renderer.domElement;
cvs.addEventListener('pointermove', (e) => { const r = cvs.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: true }; dirty = true; tip.style.left = Math.min(e.clientX + 14, window.innerWidth - 270) + 'px'; tip.style.top = (e.clientY + 14) + 'px'; });
cvs.addEventListener('pointerleave', () => { mouse.in = false; tip.style.display = 'none'; state.hover = -1; if (state.pinned < 0) placeRing(-1); });
let downAt = null;
cvs.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
cvs.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) return;
  const i = pick(); state.pinned = i === state.pinned ? -1 : i; placeRing(state.pinned >= 0 ? state.pinned : state.hover); renderPinned();
});
$('selX').onclick = () => { state.pinned = -1; placeRing(-1); renderPinned(); };

// =====================================================================================================
// Layout and render loop
// =====================================================================================================
function layoutScene() {
  const w = host.clientWidth, h = host.clientHeight, hidden = document.body.classList.contains('hide-ui');
  const reserve = (id) => (hidden || $(id).classList.contains('folded') ? 0 : $(id).offsetWidth + 24);
  const lw = reserve('left'), rw = reserve('right');
  const freeW = Math.max(240, w - lw - rw), cx = lw + freeW / 2, freeH = Math.max(240, h - 96);
  const root = document.documentElement.style;
  root.setProperty('--cx', cx + 'px'); root.setProperty('--fw', (freeW - 8) + 'px');
  root.setProperty('--hb', (16 + $('legend').offsetHeight + 8) + 'px');
  camera.zoom = THREE.MathUtils.clamp(Math.min(freeW / 1000, freeH / 860), 0.45, 1.0);
  camera.setViewOffset(w, h, -(cx - w / 2), 0, w, h);
  camera.updateProjectionMatrix(); dirty = true;
}
function resize() { const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h; layoutScene(); drawGain(); drawCalib(); }
window.addEventListener('resize', resize);
function frame(now) {
  if (camTween) {
    const u = Math.min((now - camTween.t0) / camTween.dur, 1), e = 1 - Math.pow(1 - u, 3);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e); controls.target.lerpVectors(camTween.t0v, camTween.t1, e); if (u >= 1) camTween = null; dirty = true;
  }
  controls.update(); updateAxisLabels();
  if (controls.autoRotate) dirty = true;
  if (dirty && mouse.in) {
    const i = pick();
    if (i !== state.hover) { state.hover = i; if (state.pinned < 0) placeRing(i); }
    if (i >= 0) { tip.innerHTML = pointText(i); tip.style.display = 'block'; cvs.style.cursor = 'pointer'; } else { tip.style.display = 'none'; cvs.style.cursor = ''; }
  }
  dirty = false;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
// Optional deep link, e.g.  credit.html#mode=late&k=1155&color=truth&view=front&sel=12&hide=1
const q = new URLSearchParams(location.hash.slice(1));
staticPanels();
if (MODES.includes(q.get('mode'))) setMode(q.get('mode'));
if (['outcome', 'truth', 'product'].includes(q.get('color'))) setColor(q.get('color'));
if (q.has('k')) setK(+q.get('k'), false);
if (q.get('wall') === '0') { $('tWall').checked = false; state.wall = false; }
if (q.get('bulk') === '0') { $('tBulk').checked = false; state.bulk = false; }
if (q.get('hide') === '1') toggleUI();
if (q.get('fold') === 'r' && !$('right').classList.contains('folded')) fold('right', 'foldR');
if (q.get('fold') === 'l') fold('left', 'foldL');
updateLegend(); resize(); refresh();
if (VIEWS[q.get('view')]) setView(q.get('view'), true);
if (q.has('sel') && +q.get('sel') >= 0 && +q.get('sel') < N) { state.pinned = +q.get('sel'); placeRing(state.pinned); renderPinned(); }
requestAnimationFrame(frame);
