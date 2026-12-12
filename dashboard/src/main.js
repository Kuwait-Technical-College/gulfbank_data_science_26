import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// =====================================================================================================
// Data: exported by tools/export_data.py (window.FRAUD_DATA). Everything numeric about the budget (caught,
// missed, KWD, score, wall position) is exact on ALL payments; the dots are a sample for drawing.
// =====================================================================================================
const DATA = window.FRAUD_DATA;
if (!DATA) {
  const e = document.getElementById('err');
  e.style.display = 'flex';
  e.textContent = 'data/fraud_data.js is missing. Run: python dashboard/tools/export_data.py';
  throw new Error('no data');
}
const M = DATA.meta, P = DATA.points, N = P.la.length;
const MODES = ['value', 'prob', 'amount'];
const MODE_NAME = { value: 'Our model', prob: 'Probability only', amount: 'Amount only' };
const RANK = { value: P.rank_value, prob: P.rank_prob, amount: P.rank_amount };
const KMAX = M.kmax;

const COL = {
  caught: [0.24, 0.86, 0.52], missed: [1.0, 0.30, 0.37], alarm: [1.0, 0.69, 0.18], normal: [0.42, 0.50, 0.65],
  burst: [1.0, 0.62, 0.20], ring: [0.78, 0.57, 0.92], single: [0.30, 0.82, 0.95], fraud: [1.0, 0.30, 0.37],
};
const TYPE_NAME = { 1: 'Burst of payments', 2: 'Shared device (ring)', 3: 'Single large payment' };
const TYPE_COL = { 1: COL.burst, 2: COL.ring, 3: COL.single };
const hex = (c) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const fmt = (v, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const $ = (id) => document.getElementById(id);

// World box: x = amount (log), y = chance of fraud (log), z = time
const W = 10, H = 6, DEPTH = 8;
const sx = (la) => ((la - M.la_min) / (M.la_max - M.la_min)) * W;
const sy = (lp) => ((lp - M.lp_min) / (0 - M.lp_min)) * H;
const sz = (day) => (day / M.days) * DEPTH;
const CENTER = new THREE.Vector3(W / 2, H / 2, DEPTH / 2);

const state = { mode: 'value', K: M.k_official, color: 'outcome', wall: true, bulk: true, hover: -1, pinned: -1 };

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
  time: { pos: new THREE.Vector3(W / 2 - 23, H / 2 + 1.2, DEPTH / 2), target: CENTER.clone() },     // from the left, so time runs left to right
};
camera.position.copy(VIEWS.iso.pos);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(VIEWS.iso.target);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.autoRotateSpeed = 0.7;
controls.minDistance = 6;
controls.maxDistance = 60;

// =====================================================================================================
// Text labels (canvas sprites)
// =====================================================================================================
function label(text, { color = '#93a0b8', size = 0.5, bold = false, bg = null } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const px = 56, font = `${bold ? '700 ' : ''}${px}px -apple-system, Segoe UI, Roboto, Arial, sans-serif`;
  ctx.font = font;
  const wText = Math.ceil(ctx.measureText(text).width) + 24;
  c.width = wText; c.height = px + 24;
  const ctx2 = c.getContext('2d');
  if (bg) { ctx2.fillStyle = bg; ctx2.beginPath(); ctx2.roundRect(0, 0, c.width, c.height, 18); ctx2.fill(); }
  ctx2.font = font; ctx2.fillStyle = color; ctx2.textBaseline = 'middle'; ctx2.textAlign = 'center';
  ctx2.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  spr.scale.set((c.width / c.height) * size, size, 1);
  spr.renderOrder = 10;
  return spr;
}

// =====================================================================================================
// Axes, box, grids
// =====================================================================================================
const staticGroup = new THREE.Group();
scene.add(staticGroup);
function lines(pairs, color, opacity) {
  const g = new THREE.BufferGeometry().setFromPoints(pairs.flat());
  const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  staticGroup.add(l);
  return l;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// box edges
lines([[V(0, 0, 0), V(W, 0, 0)], [V(0, 0, 0), V(0, H, 0)], [V(0, 0, 0), V(0, 0, DEPTH)], [V(W, 0, 0), V(W, H, 0)], [V(0, H, 0), V(W, H, 0)],
       [V(W, 0, 0), V(W, 0, DEPTH)], [V(0, 0, DEPTH), V(W, 0, DEPTH)], [V(0, H, 0), V(0, H, DEPTH)], [V(0, 0, DEPTH), V(0, H, DEPTH)],
       [V(W, H, 0), V(W, H, DEPTH)], [V(0, H, DEPTH), V(W, H, DEPTH)], [V(W, 0, DEPTH), V(W, H, DEPTH)]], 0x7f8db0, 0.55);
// grids: floor (y=0), back wall (z=0), left wall (x=0)
const gridPairs = [];
const amtTicks = [0, 1, 2, 3].filter((t) => t >= M.la_min && t <= M.la_max);       // 1, 10, 100, 1000 KWD
const pTicks = [-6, -5, -4, -3, -2, -1, 0];
const dayTicks = [0, 31, 61, 92].filter((d) => d <= M.days + 0.5);
amtTicks.forEach((t) => { gridPairs.push([V(sx(t), 0, 0), V(sx(t), 0, DEPTH)], [V(sx(t), 0, 0), V(sx(t), H, 0)]); });
dayTicks.forEach((d) => { gridPairs.push([V(0, 0, sz(d)), V(W, 0, sz(d))], [V(0, 0, sz(d)), V(0, H, sz(d))]); });
pTicks.forEach((t) => { gridPairs.push([V(0, sy(t), 0), V(W, sy(t), 0)], [V(0, sy(t), 0), V(0, sy(t), DEPTH)]); });
lines(gridPairs, 0x4a5878, 0.28);

const timeLabels = [], amountLabels = [];
const amtName = (t) => (t >= 3 ? '1,000' : String(Math.round(Math.pow(10, t))));
amtTicks.forEach((t) => { const s = label(amtName(t), { size: 0.42 }); s.position.set(sx(t), -0.45, DEPTH + 0.35); staticGroup.add(s); amountLabels.push(s); });
[-6, -4, -2, 0].forEach((t) => { const txt = t === 0 ? '100%' : t === -2 ? '1%' : t === -4 ? '0.01%' : '0.0001%'; const s = label(txt, { size: 0.42 }); s.position.set(-0.55, sy(t), DEPTH + 0.2); staticGroup.add(s); });
const DAY0 = new Date(Date.UTC(2026, 2, 1));
dayTicks.forEach((d) => { const dt = new Date(DAY0.getTime() + d * 86400000); const t = dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); const s = label(t, { size: 0.42 }); s.position.set(W + 0.9, -0.45, sz(d)); staticGroup.add(s); timeLabels.push(s); });
const ax1 = label('Payment amount (KWD, log) →', { color: '#cdd6e8', size: 0.5, bold: true }); ax1.position.set(W / 2, -1.0, DEPTH + 1.9); staticGroup.add(ax1);
const ax2 = label("↑ Chance of fraud (log)", { color: '#cdd6e8', size: 0.5, bold: true }); ax2.position.set(1.6, H + 0.75, DEPTH); staticGroup.add(ax2);
const ax3 = label('Time (Mar–May) →', { color: '#cdd6e8', size: 0.5, bold: true }); ax3.position.set(W + 1.3, -1.6, DEPTH / 2); staticGroup.add(ax3); timeLabels.push(ax3);
amountLabels.push(ax1);
const viewDir = new THREE.Vector3();
function updateAxisLabels() {          // hide labels of an axis that is seen end-on (they would pile up on top of each other)
  camera.getWorldDirection(viewDir);
  const endOnZ = Math.abs(viewDir.z) > 0.965, endOnX = Math.abs(viewDir.x) > 0.965;
  const nearRight = camera.position.x > W / 2;          // keep the date labels on the side of the box facing the camera
  timeLabels.forEach((s) => { s.visible = !endOnZ; s.position.x = nearRight ? W + (s === ax3 ? 1.3 : 0.9) : -(s === ax3 ? 1.3 : 0.9); });
  amountLabels.forEach((s) => (s.visible = !endOnX));
}

// =====================================================================================================
// The points: bulk (ordinary payments, reviewed or not) and frauds drawn on top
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
  const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, uniforms: { uPR: { value: renderer.getPixelRatio() } } });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = order;
  scene.add(pts);
  return pts;
}
const slot = new Int32Array(N);          // index of each payment inside its own Points object
let nBulk = 0, nFraud = 0;
for (let i = 0; i < N; i++) slot[i] = P.fraud[i] ? nFraud++ : nBulk++;
const bulk = makePoints(nBulk, 1), fraud = makePoints(nFraud, 3);
const worldPos = new Float32Array(N * 3);
for (let i = 0; i < N; i++) {
  const arr = (P.fraud[i] ? fraud : bulk).geometry.attributes.position.array, k = slot[i] * 3;
  arr[k] = worldPos[i * 3] = sx(P.la[i]); arr[k + 1] = worldPos[i * 3 + 1] = sy(P.lp[i]); arr[k + 2] = worldPos[i * 3 + 2] = sz(P.day[i]);
}
const visible = new Uint8Array(N);

function setPoint(i, c, a, size) {
  const o = P.fraud[i] ? fraud : bulk, k = slot[i];
  const col = o.geometry.attributes.aColor.array, sizes = o.geometry.attributes.aSize.array;
  col[k * 4] = c[0]; col[k * 4 + 1] = c[1]; col[k * 4 + 2] = c[2]; col[k * 4 + 3] = a; sizes[k] = size;
  visible[i] = a > 0.01 ? 1 : 0;
}
function recolor() {
  const r = RANK[state.mode], K = state.K;
  for (let i = 0; i < N; i++) {
    const isF = P.fraud[i] === 1, rv = r[i] > 0 && r[i] <= K;
    if (state.color === 'outcome') {
      if (isF) setPoint(i, rv ? COL.caught : COL.missed, 1, 10);
      else if (rv) setPoint(i, COL.alarm, 0.95, 4.6);
      else setPoint(i, COL.normal, state.bulk ? 0.26 : 0, 2.0);
    } else if (state.color === 'truth') {
      if (isF) setPoint(i, COL.fraud, 1, 9);
      else setPoint(i, COL.normal, state.bulk ? 0.30 : 0, 2.1);
    } else {
      if (isF) setPoint(i, TYPE_COL[P.ftype[i]] || COL.fraud, 1, 9.5);
      else setPoint(i, COL.normal, state.bulk ? 0.30 : 0, 2.1);
    }
  }
  [bulk, fraud].forEach((o) => { o.geometry.attributes.aColor.needsUpdate = true; o.geometry.attributes.aSize.needsUpdate = true; });
}

// =====================================================================================================
// The cut-off wall: the set of points whose ranking score equals the K-th best score
// =====================================================================================================
const wallGeo = new THREE.BufferGeometry();
wallGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
wallGeo.setIndex([0, 1, 2, 0, 2, 3]);
const wallMesh = new THREE.Mesh(wallGeo, new THREE.MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
wallMesh.renderOrder = 0;
const wallEdge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(), V(), V(), V()]), new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.95, depthWrite: false }));
const wallTag = label('REVIEWED SIDE', { color: '#ffd27a', size: 0.46, bold: true, bg: 'rgba(60,40,5,.78)' });
scene.add(wallMesh, wallEdge, wallTag);
const COEF = { value: [1, 1], prob: [0, 1], amount: [1, 0] };      // a*log(amount) + b*log(p) = c

function clipLine(a, b, c) {
  const pts = [], add = (x, y) => { if (x >= M.la_min - 1e-6 && x <= M.la_max + 1e-6 && y >= M.lp_min - 1e-6 && y <= 1e-6) pts.push([x, y]); };
  if (b !== 0) { add(M.la_min, (c - a * M.la_min) / b); add(M.la_max, (c - a * M.la_max) / b); }
  if (a !== 0) { add(( c - b * M.lp_min) / a, M.lp_min); add((c - b * 0) / a, 0); }
  if (pts.length < 2) return null;
  let best = [pts[0], pts[1]], bd = -1;                                     // the two farthest-apart intersections
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]); if (d > bd) { bd = d; best = [pts[i], pts[j]]; } }
  return best;
}
function updateWall() {
  const [a, b] = COEF[state.mode], c = DATA.thr[state.mode][state.K];
  const seg = state.wall && state.K > 0 ? clipLine(a, b, c) : null;
  wallMesh.visible = wallEdge.visible = wallTag.visible = !!seg;
  if (!seg) return;
  const [[x1, y1], [x2, y2]] = seg;
  const q = [V(sx(x1), sy(y1), 0), V(sx(x2), sy(y2), 0), V(sx(x2), sy(y2), DEPTH), V(sx(x1), sy(y1), DEPTH)];
  const pa = wallGeo.attributes.position.array;
  q.forEach((v, i) => { pa[i * 3] = v.x; pa[i * 3 + 1] = v.y; pa[i * 3 + 2] = v.z; });
  wallGeo.attributes.position.needsUpdate = true; wallGeo.computeBoundingSphere();
  wallEdge.geometry.setFromPoints(q);
  // tag on the reviewed side (the direction in which the ranking score increases), near the front edge
  const mx = (q[0].x + q[1].x) / 2, my = (q[0].y + q[1].y) / 2, n = Math.hypot(a * (W / (M.la_max - M.la_min)), b * (H / -M.lp_min)) || 1;
  const nx = (a * (W / (M.la_max - M.la_min))) / n, ny = (b * (H / -M.lp_min)) / n;
  wallTag.position.set(THREE.MathUtils.clamp(mx + nx * 2.0, 1.2, W - 1.2), THREE.MathUtils.clamp(my + ny * 2.0, 0.5, H - 0.5), DEPTH * 0.5);
}

// =====================================================================================================
// Results panel, narrative, mode bars, gain curve
// =====================================================================================================
const gain = $('gain'), gctx = gain.getContext('2d');
const GCOL = { value: '#7fb2ff', prob: '#c792ea', amount: '#ffb02e', perfect: '#3ddc84' };
function drawGain() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = gain.clientWidth, h = gain.clientHeight;
  gain.width = w * dpr; gain.height = h * dpr; gctx.setTransform(dpr, 0, 0, dpr, 0, 0); gctx.clearRect(0, 0, w, h);
  const L = 38, R = 8, T = 14, B = 34, pw = w - L - R, ph = h - T - B, ymax = M.fraud_kwd * 1.2;
  const X = (k) => L + (k / KMAX) * pw, Y = (v) => T + ph - (v / ymax) * ph;
  gctx.font = '10px -apple-system, Segoe UI, sans-serif'; gctx.fillStyle = '#93a0b8'; gctx.strokeStyle = 'rgba(255,255,255,.10)'; gctx.lineWidth = 1;
  const niceStep = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; };
  const yStep = niceStep(ymax / 4);
  for (let v = 0; v <= ymax; v += yStep) { gctx.beginPath(); gctx.moveTo(L, Y(v)); gctx.lineTo(w - R, Y(v)); gctx.stroke(); gctx.textAlign = 'right'; gctx.fillText(fmt(v), L - 4, Y(v) + 3); }
  [0, 1, 2, 3, 4].map((q) => Math.round((q * KMAX) / 4)).forEach((k) => { gctx.textAlign = k === KMAX ? 'right' : 'center'; gctx.fillText(String(k), X(k) + (k === KMAX ? 2 : 0), h - 18); });
  const line = (arr, color, wd, dash) => { gctx.beginPath(); gctx.setLineDash(dash || []); gctx.strokeStyle = color; gctx.lineWidth = wd; arr.forEach((v, k) => (k ? gctx.lineTo(X(k), Y(v)) : gctx.moveTo(X(k), Y(v)))); gctx.stroke(); gctx.setLineDash([]); };
  line(DATA.perfect.gain, GCOL.perfect, 1.5, [4, 3]);
  MODES.filter((m) => m !== state.mode).forEach((m) => line(DATA.curves[m].caught_kwd, GCOL[m], 1.2));
  line(DATA.curves[state.mode].caught_kwd, GCOL[state.mode], 2.6);
  [[M.k_tight, 'tight'], [M.k_official, '0.5%']].forEach(([k, t]) => { gctx.strokeStyle = 'rgba(255,255,255,.28)'; gctx.setLineDash([2, 3]); gctx.beginPath(); gctx.moveTo(X(k), T); gctx.lineTo(X(k), T + ph); gctx.stroke(); gctx.setLineDash([]); gctx.fillStyle = '#93a0b8'; gctx.textAlign = 'center'; gctx.fillText(t, X(k) + (k === M.k_tight ? -12 : 14), T + 6); });
  const K = state.K; gctx.strokeStyle = '#ffb02e'; gctx.lineWidth = 1.5; gctx.beginPath(); gctx.moveTo(X(K), T); gctx.lineTo(X(K), T + ph); gctx.stroke();
  gctx.fillStyle = GCOL[state.mode]; gctx.beginPath(); gctx.arc(X(K), Y(DATA.curves[state.mode].caught_kwd[K]), 4, 0, 7); gctx.fill();
  gctx.fillStyle = '#93a0b8'; gctx.textAlign = 'right'; gctx.fillText('payments reviewed →', w - R, h - 4);
}
function updateResults() {
  const K = state.K, c = DATA.curves[state.mode];
  const caughtN = c.caught_n[K], kwd = c.caught_kwd[K], net = c.net[K], score = c.score[K], perfectNet = DATA.perfect.gain[K] - 2 * K;
  $('kValue').textContent = fmt(K); $('kSlider').value = K;
  $('rScore').textContent = score.toFixed(3); $('rScoreBar').style.width = (score * 100).toFixed(1) + '%';
  $('rCaught').textContent = `${caughtN} of ${M.n_fraud}`; $('rMissed').textContent = String(M.n_fraud - caughtN);
  $('rFalse').textContent = fmt(K - caughtN); $('rKwd').textContent = fmt(kwd) + ' KWD';
  $('rCost').textContent = fmt(2 * K) + ' KWD'; $('rNet').textContent = fmt(net) + ' KWD'; $('rPerfect').textContent = fmt(Math.max(perfectNet, 0)) + ' KWD';
  $('narr').innerHTML = K === 0
    ? `With no reviews, nothing is saved. Drag the budget to see how many frauds the <b>${MODE_NAME[state.mode].toLowerCase()}</b> ranking catches.`
    : `Reviewing the top <b>${fmt(K)}</b> of ${fmt(M.n_payments)} payments (${(100 * K / M.n_payments).toFixed(2)}%) catches <b>${caughtN} of ${M.n_fraud}</b> frauds worth <b>${fmt(kwd)} KWD</b>. `
      + `Reviews cost ${fmt(2 * K)} KWD, so the team nets <b>${fmt(net)} KWD</b>${perfectNet > 0 ? ` of the ${fmt(perfectNet)} KWD a perfect list would save` : ''}.`;
  $('modeBars').innerHTML = MODES.map((m) => {
    const s = DATA.curves[m].score[K];
    return `<div class="mbar ${m === state.mode ? 'cur' : ''}"><div class="t"><span style="color:${GCOL[m]}">● ${DATA.modes[m]}</span><span>${s.toFixed(3)}</span></div><div class="bar"><i style="width:${(s * 100).toFixed(1)}%;background:${GCOL[m]}"></i></div></div>`;
  }).join('');
  drawGain();
}
function updateLegend() {
  requestAnimationFrame(() => layoutScene());
  const item = (c, t) => `<span><i style="background:${hex(c)}"></i>${t}</span>`;
  $('legend').innerHTML = state.color === 'outcome'
    ? item(COL.caught, 'Fraud caught') + item(COL.missed, 'Fraud missed') + item(COL.alarm, 'Reviewed, not fraud') + item(COL.normal, 'Ordinary payment (a sample)')
    : state.color === 'truth' ? item(COL.fraud, 'Fraud') + item(COL.normal, 'Ordinary payment (a sample)')
    : [1, 2, 3].map((t) => item(TYPE_COL[t], TYPE_NAME[t])).join('') + item(COL.normal, 'Ordinary payment (a sample)');
}
function refresh() { recolor(); updateWall(); updateResults(); renderPinned(); }

// =====================================================================================================
// Hover and click: nearest dot in screen space
// =====================================================================================================
const CH = ['Chip / PIN', 'Contactless', 'Online', 'ATM'];
const tip = $('tip'), v3 = new THREE.Vector3();
let mouse = { x: -1, y: -1, in: false }, dirty = true;
function pick() {
  const rect = renderer.domElement.getBoundingClientRect(), w = rect.width, h = rect.height;
  let best = -1, bd = 1e9;
  camera.updateMatrixWorld();
  for (let i = 0; i < N; i++) {
    if (!visible[i]) continue;
    v3.set(worldPos[i * 3], worldPos[i * 3 + 1], worldPos[i * 3 + 2]).project(camera);
    if (v3.z > 1 || v3.z < -1) continue;
    const dx = (v3.x * 0.5 + 0.5) * w - mouse.x, dy = (-v3.y * 0.5 + 0.5) * h - mouse.y, d = Math.hypot(dx, dy) * (P.fraud[i] ? 0.6 : 1);
    if (d < bd) { bd = d; best = i; }
  }
  return bd < 14 ? best : -1;
}
function pointText(i) {
  const r = RANK[state.mode][i], rv = r > 0 && r <= state.K;
  const verdict = rv ? '<span class="tag fraud" style="background:rgba(255,176,46,.18);color:#ffb02e">sent to review</span>' : '<span class="tag ok">not reviewed</span>';
  const truth = P.fraud[i] ? '<span class="tag fraud">FRAUD</span>' : '<span class="tag ok">ordinary</span>';
  return `${truth} ${verdict}<br>Amount <b>${fmt(P.amount[i], 2)} KWD</b><br>Chance of fraud <b>${P.p[i] >= 0.1 ? (P.p[i] * 100).toFixed(0) : (P.p[i] * 100).toFixed(P.p[i] >= 0.001 ? 2 : 4)}%</b>`
    + `<br>Expected value <b>${fmt(P.p[i] * P.amount[i], 2)} KWD</b><br>Rank (${MODE_NAME[state.mode].toLowerCase()}): <b>${r ? '#' + r : 'beyond #' + KMAX}</b>`;
}
function signs(i) {
  const s = [];
  if (P.n10[i] >= 3) s.push(`${P.n10[i]} earlier payments on this card in the last 10 minutes`);
  if (P.dev_other[i] >= 1) s.push(`device already used on ${P.dev_other[i]} other card${P.dev_other[i] > 1 ? 's' : ''}`);
  if (P.ratio[i] >= 4) s.push(`amount is ${P.ratio[i].toFixed(1)}× this card's usual payment`);
  if (P.rep[i] >= 1) s.push(`same shop and same amount paid ${P.rep[i]} time${P.rep[i] > 1 ? 's' : ''} before (looks like a subscription: rarely fraud)`);
  if (P.newc[i]) s.push('country not used by this card in the last 60 days');
  if (P.hour[i] < 6) s.push('night-time payment (00:00 to 06:00)');
  if (P.ch[i] >= 2) s.push(`${CH[P.ch[i]]} channel`);
  if (P.rule[i]) s.push('a safety-net rule fired (minimum 50% chance)');
  return s;
}
function renderPinned() {
  const i = state.pinned, box = $('sel');
  if (i < 0) { box.style.display = 'none'; return; }
  const when = new Date(DAY0.getTime() + P.day[i] * 86400000).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
  const sg = signs(i);
  $('selBody').innerHTML = `<h3>Selected payment · ${when}</h3>${pointText(i)}`
    + (P.fraud[i] && P.ftype[i] ? `<br>Kind of fraud (from the labels): <b>${TYPE_NAME[P.ftype[i]]}</b>` : '')
    + `<h3 style="margin-top:10px">Warning signs present</h3>` + (sg.length ? `<ul>${sg.map((t) => `<li>${t}</li>`).join('')}</ul>` : '<p class="sub" style="margin:4px 0 0">None of the usual warning signs: this looks like an ordinary payment.</p>')
    + '<p class="sub" style="margin:8px 0 0;font-size:11px">Readable facts from the model\'s inputs, not an exact explanation of its score.</p>';
  box.style.display = 'block';
}
const ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.stroke(); return new THREE.CanvasTexture(c); })(), transparent: true, depthTest: false, sizeAttenuation: false }));
ring.scale.set(0.045, 0.045, 1); ring.visible = false; ring.renderOrder = 20; scene.add(ring);
function placeRing(i) { ring.visible = i >= 0; if (i >= 0) ring.position.set(worldPos[i * 3], worldPos[i * 3 + 1], worldPos[i * 3 + 2]); }
renderer.domElement.addEventListener('pointermove', (e) => { const r = renderer.domElement.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: true }; dirty = true; tip.style.left = Math.min(e.clientX + 14, window.innerWidth - 280) + 'px'; tip.style.top = e.clientY + 14 + 'px'; });
renderer.domElement.addEventListener('pointerleave', () => { mouse.in = false; state.hover = -1; tip.style.display = 'none'; if (state.pinned < 0) placeRing(-1); });
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 4) return;          // a drag, not a click
  const i = pick(); state.pinned = i; placeRing(i >= 0 ? i : state.hover >= 0 ? state.hover : -1); renderPinned();
});
$('selX').onclick = () => { state.pinned = -1; renderPinned(); placeRing(-1); };
controls.addEventListener('change', () => { dirty = true; });

// =====================================================================================================
// UI wiring
// =====================================================================================================
function setK(k, fromUser = true) { if (fromUser) stopSweep(); state.K = Math.max(0, Math.min(KMAX, Math.round(k))); refresh(); }
$('kTight').textContent = M.k_tight; $('kOff').textContent = M.k_official; $('kSlider').max = KMAX;
$('kSlider').addEventListener('input', (e) => setK(+e.target.value));
$('btnTight').onclick = () => setK(M.k_tight); $('btnOfficial').onclick = () => setK(M.k_official);
function setMode(m) { state.mode = m; document.querySelectorAll('#modeBtns button').forEach((x) => x.classList.toggle('on', x.dataset.mode === m)); refresh(); }
function setColor(c) { state.color = c; $('colorSel').value = c; updateLegend(); refresh(); }
document.querySelectorAll('#modeBtns button').forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$('colorSel').onchange = (e) => setColor(e.target.value);
$('tWall').onchange = (e) => { state.wall = e.target.checked; updateWall(); };
$('tBulk').onchange = (e) => { state.bulk = e.target.checked; recolor(); };
$('tRotate').onchange = (e) => { controls.autoRotate = e.target.checked; };
let camTween = null;
function setView(name, instant = false) {
  document.querySelectorAll('[data-view]').forEach((x) => x.classList.toggle('on', x.dataset.view === name));
  const v = VIEWS[name]; if (!v) return;
  if (instant) { camera.position.copy(v.pos); controls.target.copy(v.target); controls.update(); dirty = true; return; }
  camTween = { t0: performance.now(), dur: 700, p0: camera.position.clone(), t0v: controls.target.clone(), p1: v.pos, t1: v.target };
}
document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => setView(b.dataset.view)));
let sweepRaf = 0;
function stopSweep() { if (sweepRaf) { cancelAnimationFrame(sweepRaf); sweepRaf = 0; $('btnSweep').classList.remove('on'); } }
$('btnSweep').onclick = () => {
  if (sweepRaf) return stopSweep();
  $('btnSweep').classList.add('on'); const t0 = performance.now(), dur = 12000;
  const step = (t) => { const u = Math.min((t - t0) / dur, 1), e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; setK(e * KMAX, false); if (u < 1) sweepRaf = requestAnimationFrame(step); else stopSweep(); };
  setK(0, false); sweepRaf = requestAnimationFrame(step);
};
$('btnAbout').onclick = () => ($('about').style.display = 'flex'); $('aboutClose').onclick = () => ($('about').style.display = 'none');
$('about').addEventListener('click', (e) => { if (e.target === $('about')) $('about').style.display = 'none'; });
const toggleUI = () => { document.body.classList.toggle('hide-ui'); layoutScene(); }; $('btnHide').onclick = toggleUI;
function fold(id, btn) { const p = $(id); p.classList.toggle('folded'); $(btn).textContent = p.classList.contains('folded') ? '+' : '–'; layoutScene(); drawGain(); }
$('foldL').onclick = () => fold('left', 'foldL'); $('foldR').onclick = () => fold('right', 'foldR');
if (window.innerWidth < 1180) fold('right', 'foldR');      // small screens: start with the results panel collapsed
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'SELECT') return;
  if (e.key === 'h' || e.key === 'H') toggleUI();
  else if (e.key === 'ArrowRight') { setK(state.K + (e.shiftKey ? 10 : 1)); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { setK(state.K - (e.shiftKey ? 10 : 1)); e.preventDefault(); }
  else if (e.key === 'Escape') { $('about').style.display = 'none'; }
});

// =====================================================================================================
// Render loop
// =====================================================================================================
// Keep the 3D scene centred and fully visible in the free space between the two panels.
function layoutScene() {
  const w = host.clientWidth, h = host.clientHeight, hidden = document.body.classList.contains('hide-ui');
  const reserve = (id) => (hidden || $(id).classList.contains('folded') ? 0 : $(id).offsetWidth + 24);      // a collapsed panel frees its column
  const lw = reserve('left'), rw = reserve('right');
  const freeW = Math.max(240, w - lw - rw), cx = lw + freeW / 2, freeH = Math.max(240, h - 96);
  const root = document.documentElement.style;
  root.setProperty('--cx', cx + 'px'); root.setProperty('--fw', (freeW - 8) + 'px');
  root.setProperty('--hb', (16 + $('legend').offsetHeight + 8) + 'px');
  camera.zoom = THREE.MathUtils.clamp(Math.min(freeW / 1000, freeH / 860), 0.45, 1.0);
  camera.setViewOffset(w, h, -(cx - w / 2), 0, w, h);
  camera.updateProjectionMatrix(); dirty = true;
}
function resize() {
  const w = host.clientWidth, h = host.clientHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = 42; layoutScene(); drawGain();
}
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
    if (i >= 0) { tip.innerHTML = pointText(i); tip.style.display = 'block'; renderer.domElement.style.cursor = 'pointer'; } else { tip.style.display = 'none'; renderer.domElement.style.cursor = ''; }
  }
  dirty = false;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
// Optional deep link, e.g.  index.html#mode=amount&k=90&color=type&view=front&sel=123&hide=1
const q = new URLSearchParams(location.hash.slice(1));
if (MODES.includes(q.get('mode'))) setMode(q.get('mode'));
if (['outcome', 'truth', 'type'].includes(q.get('color'))) setColor(q.get('color'));
if (q.has('k')) setK(+q.get('k'), false);
if (q.get('wall') === '0') { $('tWall').checked = false; state.wall = false; updateWall(); }
if (q.get('bulk') === '0') { $('tBulk').checked = false; state.bulk = false; }
if (q.get('hide') === '1') toggleUI();
if (q.get('fold') === 'r' && !$('right').classList.contains('folded')) fold('right', 'foldR');
if (q.get('fold') === 'l') fold('left', 'foldL');
updateLegend(); resize(); refresh();
if (VIEWS[q.get('view')]) setView(q.get('view'), true);
if (q.has('sel') && +q.get('sel') >= 0 && +q.get('sel') < N) { state.pinned = +q.get('sel'); placeRing(state.pinned); renderPinned(); }
requestAnimationFrame(frame);
function screenOf(i) { const r = renderer.domElement.getBoundingClientRect(); camera.updateMatrixWorld(); v3.set(worldPos[i * 3], worldPos[i * 3 + 1], worldPos[i * 3 + 2]).project(camera); return { x: r.left + (v3.x * 0.5 + 0.5) * r.width, y: r.top + (-v3.y * 0.5 + 0.5) * r.height }; }
window.__dash = { state, setK, refresh, camera, controls, data: DATA, screenOf };      // handy for debugging in the console
