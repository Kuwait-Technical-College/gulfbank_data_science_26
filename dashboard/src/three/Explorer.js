import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// A small 3D scatter "explorer" shared by the fraud and credit dashboards. A page describes its data in a config object
// (see fraudScene.js and creditScene.js); this class owns the renderer, camera, axes, points, hover/click and the cut-off marker.
//
// cfg = {
//   N, pos (Float32Array N*3, world coordinates), hot (Uint8Array N, 1 = a fraud / default, drawn bigger and on top),
//   axes: { x, y, z }   ticks, grid lines and titles in world coordinates,
//   sideView: { name, dx }   the third camera preset (looking along the x axis from dx),
//   initial: { mode, K, color, wall, bulk, autoRotate },
//   style(i, state, out)   writes [r, g, b, alpha, size] for point i into out,
//   setupCut(engine)       returns { update(state) } and manages the wall / plane that marks the review budget
// }

export const BOX = { W: 10, H: 6, D: 8 };
export const FONT = '"Inter Variable", Inter, system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';
const BACKGROUND = 0x0b1730;

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function makeLabel(text, { color = '#93a0b8', size = 0.5, bold = false, bg = null } = {}) {
  const px = 56;
  const font = `${bold ? 700 : 500} ${px}px ${FONT}`;
  const c = document.createElement('canvas');
  const measure = c.getContext('2d');
  measure.font = font;
  c.width = Math.ceil(measure.measureText(text).width) + 24;
  c.height = px + 24;
  const g = c.getContext('2d');                       // resizing a canvas resets its state, so set everything again
  if (bg) { g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 18); g.fill(); }
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.textAlign = 'center';
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  spr.scale.set((c.width / c.height) * size, size, 1);
  spr.renderOrder = 10;
  return spr;
}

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

export class Explorer {
  constructor(host, cfg, handlers = {}) {
    const { W, H, D } = BOX;
    this.host = host;
    this.cfg = cfg;
    this.handlers = handlers;
    this.state = { ...cfg.initial };
    this.hover = -1;
    this.pinned = -1;
    this.mouse = { x: -1, y: -1, in: false };
    this.downAt = null;
    this.dirty = true;
    this.camTween = null;
    this.raf = 0;
    this.disposed = false;
    this.dir = V();
    this.tmp = V();

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.canvas = this.renderer.domElement;
    Object.assign(this.canvas.style, { display: 'block', width: '100%', height: '100%', cursor: 'grab' });
    host.appendChild(this.canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BACKGROUND);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300);
    const centre = V(W / 2, H / 2, D / 2);
    this.views = {
      iso: { pos: V(15.5, 9.2, 19.5), target: centre.clone() },
      front: { pos: V(W / 2, H / 2, D / 2 + 21), target: centre.clone() },
      [cfg.sideView.name]: { pos: V(W / 2 + cfg.sideView.dx, H / 2 + 1.2, D / 2), target: centre.clone() },
    };
    this.camera.position.copy(this.views.iso.pos);
    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.target.copy(this.views.iso.target);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.08, autoRotateSpeed: 0.7, minDistance: 6, maxDistance: 60 });
    this.controls.autoRotate = !!this.state.autoRotate;
    this.controls.addEventListener('change', () => { this.dirty = true; });

    this.buildStatic();
    this.buildPoints();
    this.cut = cfg.setupCut(this);
    this.buildRing();
    this.bind();
    this.resize();
    this.recolor();
    this.cut.update(this.state);
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
  }

  // ----- axes, box and grid ------------------------------------------------------------------------------
  buildStatic() {
    const { W, H, D } = BOX, a = this.cfg.axes;
    const group = new THREE.Group();
    this.scene.add(group);
    const lines = (pairs, color, opacity) => group.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(pairs.flat()),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false })));
    lines([[V(0, 0, 0), V(W, 0, 0)], [V(0, 0, 0), V(0, H, 0)], [V(0, 0, 0), V(0, 0, D)], [V(W, 0, 0), V(W, H, 0)], [V(0, H, 0), V(W, H, 0)],
           [V(W, 0, 0), V(W, 0, D)], [V(0, 0, D), V(W, 0, D)], [V(0, H, 0), V(0, H, D)], [V(0, 0, D), V(0, H, D)],
           [V(W, H, 0), V(W, H, D)], [V(0, H, D), V(W, H, D)], [V(W, 0, D), V(W, H, D)]], 0x7f8db0, 0.55);
    const grid = [];
    a.x.grid.forEach((x) => grid.push([V(x, 0, 0), V(x, 0, D)], [V(x, 0, 0), V(x, H, 0)]));
    a.z.grid.forEach((z) => grid.push([V(0, 0, z), V(W, 0, z)], [V(0, 0, z), V(0, H, z)]));
    a.y.grid.forEach((y) => grid.push([V(0, y, 0), V(W, y, 0)], [V(0, y, 0), V(0, y, D)]));
    lines(grid, 0x4a5878, 0.28);

    this.xLabels = [];
    this.zLabels = [];
    const add = (s, pos) => { s.position.set(...pos); group.add(s); return s; };
    a.x.ticks.forEach(({ at, text }) => this.xLabels.push(add(makeLabel(text, { size: 0.42 }), [at, -0.45, D + 0.35])));
    a.y.ticks.forEach(({ at, text }) => add(makeLabel(text, { size: 0.42 }), [a.y.tickX, at, D + 0.2]));
    a.z.ticks.forEach(({ at, text }) => {
      const s = add(makeLabel(text, { size: 0.42 }), [W + 0.9, -0.45, at]);
      s.userData.off = 0.9;
      this.zLabels.push(s);
    });
    const title = { color: '#cdd6e8', size: 0.5, bold: true };
    this.xLabels.push(add(makeLabel(a.x.title, title), [W / 2, -1.0, D + 1.9]));
    add(makeLabel(a.y.title, title), [a.y.titleX, H + 0.75, D]);
    const zt = add(makeLabel(a.z.title, title), [W + a.z.titleOff, a.z.titleY, D / 2]);
    zt.userData.off = a.z.titleOff;
    this.zLabels.push(zt);
    this.staticGroup = group;
  }

  // Hide the labels of an axis that is seen end-on (they would pile up), and keep the third axis's labels on the near side.
  updateAxisLabels() {
    const { W } = BOX;
    this.camera.getWorldDirection(this.dir);
    const endOnZ = Math.abs(this.dir.z) > 0.965, endOnX = Math.abs(this.dir.x) > 0.965;
    const nearRight = this.camera.position.x > W / 2;
    this.zLabels.forEach((s) => { s.visible = !endOnZ; s.position.x = nearRight ? W + s.userData.off : -s.userData.off; });
    this.xLabels.forEach((s) => { s.visible = !endOnX; });
  }

  // ----- points ------------------------------------------------------------------------------------------
  makePoints(count, order) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 4), 4));
    g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
    const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, uniforms: { uPR: { value: this.renderer.getPixelRatio() } } });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = order;
    this.scene.add(pts);
    return pts;
  }

  buildPoints() {
    const { N, pos, hot } = this.cfg;
    this.slot = new Int32Array(N);
    let nBulk = 0, nHot = 0;
    for (let i = 0; i < N; i++) this.slot[i] = hot[i] ? nHot++ : nBulk++;
    this.bulk = this.makePoints(nBulk, 1);
    this.hot = this.makePoints(nHot, 3);
    for (let i = 0; i < N; i++) {
      const arr = (hot[i] ? this.hot : this.bulk).geometry.attributes.position.array, k = this.slot[i] * 3;
      arr[k] = pos[i * 3]; arr[k + 1] = pos[i * 3 + 1]; arr[k + 2] = pos[i * 3 + 2];
    }
    this.visible = new Uint8Array(N);
    this.out = [0, 0, 0, 0, 0];
  }

  recolor() {
    const { N, hot, style } = this.cfg, out = this.out, st = this.state;
    const ab = this.bulk.geometry.attributes, ah = this.hot.geometry.attributes;
    for (let i = 0; i < N; i++) {
      style(i, st, out);
      const a = hot[i] ? ah : ab, k = this.slot[i], col = a.aColor.array;
      col[k * 4] = out[0]; col[k * 4 + 1] = out[1]; col[k * 4 + 2] = out[2]; col[k * 4 + 3] = out[3];
      a.aSize.array[k] = out[4];
      this.visible[i] = out[3] > 0.01 ? 1 : 0;
    }
    [ab, ah].forEach((a) => { a.aColor.needsUpdate = true; a.aSize.needsUpdate = true; });
  }

  // ----- the ring that marks the hovered / selected point -------------------------------------------------
  buildRing() {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.arc(32, 32, 26, 0, 7); x.stroke();
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, sizeAttenuation: false }));
    this.ring.scale.set(0.045, 0.045, 1);
    this.ring.visible = false;
    this.ring.renderOrder = 20;
    this.scene.add(this.ring);
  }

  placeRing(i) {
    this.ring.visible = i >= 0;
    if (i >= 0) { const p = this.cfg.pos; this.ring.position.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); }
    this.dirty = true;
  }

  // ----- hover and click: nearest visible dot in screen space ------------------------------------------------
  pick() {
    const { N, pos, hot } = this.cfg, rect = this.canvas.getBoundingClientRect(), w = rect.width, h = rect.height, v = this.tmp;
    let best = -1, bd = 1e9;
    this.camera.updateMatrixWorld();
    for (let i = 0; i < N; i++) {
      if (!this.visible[i]) continue;
      v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).project(this.camera);
      if (v.z > 1 || v.z < -1) continue;
      const dx = (v.x * 0.5 + 0.5) * w - this.mouse.x, dy = (-v.y * 0.5 + 0.5) * h - this.mouse.y;
      const d = Math.hypot(dx, dy) * (hot[i] ? 0.6 : 1);
      if (d < bd) { bd = d; best = i; }
    }
    return bd < 14 ? best : -1;
  }

  screenOf(i) {                                         // client coordinates of a point (used to test clicks)
    const r = this.canvas.getBoundingClientRect(), p = this.cfg.pos;
    this.camera.updateMatrixWorld();
    this.tmp.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).project(this.camera);
    return { x: r.left + (this.tmp.x * 0.5 + 0.5) * r.width, y: r.top + (-this.tmp.y * 0.5 + 0.5) * r.height };
  }

  bind() {
    const c = this.canvas;
    this.onMove = (e) => {
      const r = c.getBoundingClientRect();
      this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top, in: true };
      this.dirty = true;
    };
    this.onLeave = () => {
      this.mouse.in = false;
      if (this.hover !== -1) { this.hover = -1; this.handlers.onHover?.(-1); }
      if (this.pinned < 0) this.placeRing(-1);
      c.style.cursor = 'grab';
    };
    this.onDown = (e) => { this.downAt = [e.clientX, e.clientY]; };
    this.onUp = (e) => {
      if (!this.downAt || Math.hypot(e.clientX - this.downAt[0], e.clientY - this.downAt[1]) > 4) return;       // a drag, not a click
      this.handlers.onPick?.(this.pick());
    };
    c.addEventListener('pointermove', this.onMove);
    c.addEventListener('pointerleave', this.onLeave);
    c.addEventListener('pointerdown', this.onDown);
    c.addEventListener('pointerup', this.onUp);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.host);
  }

  // ----- public API --------------------------------------------------------------------------------------
  setState(patch) {
    const s = this.state;
    let recolor = false, cut = false;
    for (const k of Object.keys(patch)) {
      if (s[k] === patch[k]) continue;
      s[k] = patch[k];
      if (k === 'mode' || k === 'K' || k === 'color' || k === 'bulk') recolor = true;
      if (k === 'mode' || k === 'K' || k === 'wall') cut = true;
      if (k === 'autoRotate') this.controls.autoRotate = !!s[k];
    }
    if (recolor) this.recolor();
    if (cut) this.cut.update(s);
    this.dirty = true;
  }

  setView(name, instant = false) {
    const v = this.views[name];
    if (!v) return;
    if (instant) {
      this.camera.position.copy(v.pos);
      this.controls.target.copy(v.target);
      this.controls.update();
    } else {
      this.camTween = { t0: performance.now(), dur: 700, p0: this.camera.position.clone(), q0: this.controls.target.clone(), p1: v.pos, q1: v.target };
    }
    this.dirty = true;
  }

  setPinned(i) {
    this.pinned = i;
    this.placeRing(i >= 0 ? i : this.hover);
  }

  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight;
    if (!w || !h || this.disposed) return;
    const reserve = Math.min(96, h * 0.2);                 // room at the bottom for the hint and the legend that the page overlays
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.zoom = THREE.MathUtils.clamp(Math.min(w / 800, (h - reserve - 24) / 640), 0.4, 1.25);
    this.camera.setViewOffset(w, h, 0, reserve / 2, w, h);   // shifts the picture up by half of that room
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  frame(now) {
    if (this.disposed) return;
    if (this.camTween) {
      const t = this.camTween, u = Math.min((now - t.t0) / t.dur, 1), e = 1 - Math.pow(1 - u, 3);
      this.camera.position.lerpVectors(t.p0, t.p1, e);
      this.controls.target.lerpVectors(t.q0, t.q1, e);
      if (u >= 1) this.camTween = null;
      this.dirty = true;
    }
    const moved = this.controls.update();
    if (this.controls.autoRotate || moved) this.dirty = true;
    this.updateAxisLabels();
    if (this.dirty && this.mouse.in) {
      const i = this.pick();
      if (i !== this.hover) { this.hover = i; if (this.pinned < 0) this.placeRing(i); }
      this.canvas.style.cursor = i >= 0 ? 'pointer' : 'grab';
      this.handlers.onHover?.(i, this.mouse);
    }
    if (this.dirty) { this.dirty = false; this.renderer.render(this.scene, this.camera); }
    this.raf = requestAnimationFrame(this.frame);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    const c = this.canvas;
    c.removeEventListener('pointermove', this.onMove);
    c.removeEventListener('pointerleave', this.onLeave);
    c.removeEventListener('pointerdown', this.onDown);
    c.removeEventListener('pointerup', this.onUp);
    this.controls.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      mats.forEach((m) => { m.map?.dispose(); m.dispose(); });
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
    c.remove();
  }
}
