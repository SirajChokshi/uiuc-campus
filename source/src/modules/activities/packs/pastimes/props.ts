import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Tape } from '../../play-world/pastimes/tape.ts';
import { GOAL, HOOPS, VOLLEY } from './rules.ts';
import { HOOP, YARD } from './venues.ts';

export const ORANGE = 0xe8550a, NAVY = 0x13294b, WHITE = 0xe8e8e2, STEEL = 0x3a414b, GOLD = 0xf2b705;
type V = [number, number, number];
const v3 = (a: V) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);

export class Parts {
  private list: THREE.BufferGeometry[] = [];
  seg: number;
  constructor(seg = 14) { this.seg = seg; }
  get empty() { return !this.list.length && !this.skipped; }
  dry = false;
  private skipped = false;
  add(g: THREE.BufferGeometry, color: number, m?: THREE.Matrix4): this {
    if (this.dry) { this.skipped = true; g.dispose(); return this; }
    if (m) g.applyMatrix4(m);
    g.deleteAttribute('uv');
    if (!g.index) return this.add(g.setIndex([...Array(g.attributes.position.count).keys()]), color);
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    this.list.push(g);
    return this;
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c); }
  rod(c: number, a: V, b: V, r: number, r2 = r, seg = this.seg) {
    const A = v3(a), B = v3(b), d = B.clone().sub(A), l = d.length();
    const m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1));
    return this.add(new THREE.CylinderGeometry(r2, r, l, seg, 1), c, m);
  }
  tube(c: number, pts: V[], r: number, seg = 20) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(v3)), seg, r, this.seg, false), c); }
  ball(c: number, p: V, r: number, sy = 1) { return this.add(new THREE.SphereGeometry(r, this.seg, Math.max(6, this.seg >> 1)).scale(1, sy, 1).translate(...p), c); }
  ring(c: number, p: V, R: number, r: number, n = 32) { return this.add(new THREE.TorusGeometry(R, r, 8, n).rotateX(Math.PI / 2).translate(...p), c); }
  lathe(c: number, prof: [number, number][], p: V = [0, 0, 0], n = this.seg * 2) { return this.add(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), n).translate(...p), c); }
  slab(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.04) {
    const s = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r;
    s.moveTo(-a, -b - r * 0.5); s.absarc(a, -b, r * 0.5, -Math.PI / 2, 0); s.absarc(a, b, r * 0.5, 0, Math.PI / 2); s.absarc(-a, b, r * 0.5, Math.PI / 2, Math.PI); s.absarc(-a, -b, r * 0.5, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.005, d - r), bevelEnabled: true, bevelSize: r * 0.5, bevelThickness: r * 0.5, bevelSegments: 2, curveSegments: 4 });
    return this.add(g.translate(x, y, z - d / 2 + r * 0.5), c);
  }
  k = 1;
  scaled(k: number) { this.k = k; return this; }
  geometry() {
    const g = mergeGeometries(this.list, false);
    if (this.k !== 1) g.scale(this.k, this.k, this.k);
    for (const q of this.list) q.dispose();
    this.list = [];
    return g;
  }
}

const shared = new Map<string, THREE.BufferGeometry | THREE.Texture>();
function once<T extends THREE.BufferGeometry | THREE.Texture>(key: string, make: () => T): T {
  let o = shared.get(key) as T | undefined;
  if (!o) shared.set(key, (o = make()));
  return o;
}
export interface Halo { g: THREE.Group; mat: THREE.MeshBasicNodeMaterial; mats: THREE.MeshBasicNodeMaterial[]; base: number[]; k: number; show(on: boolean, dt: number): boolean; tint(c: number): void }

export class Props {
  root = new THREE.Group();
  fine: boolean;
  shadows: boolean;
  paint: THREE.MeshStandardNodeMaterial;
  cloth?: THREE.MeshStandardNodeMaterial;
  private tape = new Tape();
  private halos: Halo[] = [];

  again<T extends { dispose(): void } | THREE.Object3D>(make: () => T, kind?: abstract new (...a: any[]) => unknown): T { return this.tape.take(make, kind); }
  seal() { this.tape.seal(this.root); }
  rewind(part?: (o: THREE.Object3D) => void) { this.tape.rewind(part); this.cloth = undefined; this.halos = []; }
  get built() { return this.tape.ready; }
  get late() { return this.tape.late; }
  hush() {
    for (const h of this.halos) { h.k = 0; h.g.visible = false; }
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if ((o as THREE.Sprite).isSprite || (m.isMesh && (m.material as THREE.Material).type === 'MeshBasicNodeMaterial')) o.visible = false;
    });
  }
  private owned: { dispose(): void }[] = [];

  constructor(quality: string) {
    this.fine = quality !== 'low';
    this.shadows = this.fine;
    this.root.name = 'pastimes';
    this.paint = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.08 }); this.owned.push(this.paint);
  }
  keep<T extends { dispose(): void }>(o: T) {
    const got = this.tape.take(() => o, o.constructor as never);
    if (got !== o) { o.dispose(); return got; }
    this.owned.push(o); return o;
  }
  parts(seg = 14) { const p = new Parts(this.fine ? seg : Math.max(5, Math.round(seg * 0.6))); p.dry = this.tape.replaying; return p; }
  mesh(g: THREE.BufferGeometry | Parts, mat: THREE.Material = this.paint, parent: THREE.Object3D = this.root, shadow = true) {
    const m = this.tape.take(() => {
      const geo = g instanceof Parts ? g.geometry() : g, q = new THREE.Mesh(geo, mat);
      this.owned.push(geo);
      q.castShadow = shadow && this.shadows; q.receiveShadow = shadow;
      return q;
    }, THREE.Mesh);
    if (m.geometry !== g && !(g instanceof Parts)) g.dispose();
    parent.add(m);
    return m;
  }
  stock(key: string, make: () => Parts, mat: THREE.Material = this.paint, parent: THREE.Object3D = this.root, shadow = true) {
    const m = this.tape.take(() => {
      const q = new THREE.Mesh(this.shape(key, () => make().geometry()), mat);
      q.castShadow = shadow && this.shadows; q.receiveShadow = shadow;
      return q;
    }, THREE.Mesh);
    parent.add(m);
    return m;
  }
  shape(key: string, make: () => THREE.BufferGeometry) { return once(`${key}:${this.fine}`, make); }
  picture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    return once(key, () => this.paintOn(w, h, draw));
  }
  group(parent: THREE.Object3D = this.root) { const g = this.tape.take(() => new THREE.Group(), THREE.Group); parent.add(g); return g; }
  canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    return this.tape.take(() => { const t = this.paintOn(w, h, draw); this.owned.push(t); return t; }, THREE.CanvasTexture);
  }
  private paintOn(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  glow(color: number, opacity = 0.8) {
    return this.keep(new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  }
  halo(r: number, color: number, width = 0.1, parent: THREE.Object3D = this.root, fill = 0.14) {
    const g = this.group(parent), mat = this.glow(color, 0.9), mats = [mat];
    const part = (key: string, make: () => THREE.BufferGeometry, m: THREE.Material) => { const q = this.tape.take(() => { const o = new THREE.Mesh(this.shape(key, make), m); o.renderOrder = 2; return o; }, THREE.Mesh); g.add(q); };
    part(`ring${r}:${width}`, () => new THREE.RingGeometry(r - width, r, 48).rotateX(-Math.PI / 2), mat);
    if (fill) { mats.push(this.glow(color, fill)); part(`disc${r - width}`, () => new THREE.CircleGeometry(r - width, 48).rotateX(-Math.PI / 2), mats[1]); }
    const h: Halo = { g, mat, mats, base: [0.9, fill], k: 0,
      show(on, dt) {
        h.k = Math.min(1, Math.max(0, h.k + (on ? 5 : -5) * dt));
        g.visible = h.k > 0.01;
        for (let i = 0; i < mats.length; i++) mats[i].opacity = h.base[i] * h.k;
        return g.visible;
      },
      tint(c) { for (const m of mats) m.color.set(c); } };
    g.visible = false; this.halos.push(h);
    return h;
  }
  dispose() {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.tape.dispose();
    this.owned = [];
  }
}

export function basketballs(P: Props) {
  const tex = P.picture('leather', 256, 128, (g, w, h) => {
    g.fillStyle = '#c9591c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = i % 2 ? 'rgba(90,30,5,.28)' : 'rgba(255,170,90,.2)'; g.fillRect((i * 97.3) % w, (i * 57.7) % h, 1.6, 1.6); }
    g.strokeStyle = '#1c120c'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2);
    for (const x of [0, w / 2, w]) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (const x of [w / 4, (3 * w) / 4]) { g.moveTo(x - 30, 0); g.quadraticCurveTo(x + 6, h / 2, x - 30, h); g.moveTo(x + 30, 0); g.quadraticCurveTo(x - 6, h / 2, x + 30, h); }
    g.stroke();
  });
  const money = P.picture('money', 256, 128, (g, w, h) => {
    for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f1e8' : '#17386e'; g.fillRect((i * w) / 4, 0, w / 4, h); }
    g.fillStyle = '#f0b400'; g.fillRect(0, h * 0.36, w, h * 0.28);
    g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(0, h * 0.36, w, h * 0.28);
  });
  const geo = P.shape('bball', () => new THREE.SphereGeometry(0.12, P.fine ? 24 : 14, P.fine ? 16 : 10));
  const plain = P.keep(new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.62 }));
  const gold = P.keep(new THREE.MeshStandardNodeMaterial({ map: money, roughness: 0.5 }));
  return {
    one: (bonus: boolean) => { const m = P.again(() => new THREE.Mesh(geo, bonus ? gold : plain)); m.castShadow = P.shadows; P.root.add(m); return m; },
    many: (bonus: boolean, n: number, parent: THREE.Object3D) => { const m = P.keep(new THREE.InstancedMesh(geo, bonus ? gold : plain, n)); m.castShadow = P.shadows; m.frustumCulled = false; parent.add(m); return m; },
  };
}

function footballParts(P: Props, k = 1) {
  const p = P.parts(12), L = 0.145 * k, R = 0.088 * k, prof: [number, number][] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12 * 2 - 1; prof.push([Math.max(0.004, R * Math.pow(Math.cos(t * 1.5), 0.85)), t * L]); }
  p.lathe(0x5e2c14, prof, [0, 0, 0], P.fine ? 20 : 12);
  for (const s of [-1, 1]) { const t0 = 0.5 * s, t1 = 0.6 * s, r = (t: number) => R * Math.pow(Math.cos(t * 1.5), 0.85) * 1.04; p.add(new THREE.CylinderGeometry(r(Math.max(t0, t1)), r(Math.min(t0, t1)), 0.1 * L, 16, 1, true).translate(0, 0.55 * L * s, 0), WHITE); }
  p.box(WHITE, 0, 0, R * 0.99, 0.008 * k, 0.1 * k, 0.006 * k);
  for (let i = -3; i <= 3; i++) p.box(WHITE, 0, i * 0.014 * k, R * (0.99 - Math.abs(i) * 0.006), 0.026 * k, 0.005 * k, 0.008 * k);
  return p;
}
export const football = (P: Props, k = 1.5) => P.stock(`fball${k}`, () => footballParts(P, k));

export function disc(P: Props) {
  const mat = P.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.35, emissive: 0x4a3820 }));
  return P.stock('disc', () => discParts(P), mat);
}
function discParts(P: Props) {
  const p = P.parts(16), n = P.fine ? 36 : 20, k = 1.7;
  p.lathe(0xfff2d8, [[0.128, -0.012], [0.137, -0.01], [0.138, 0.004], [0.128, 0.016], [0.1, 0.022], [0.05, 0.026], [0, 0.027]], [0, 0, 0], n);
  p.lathe(0xcfcac0, [[0, 0.02], [0.1, 0.016], [0.128, -0.012]], [0, 0, 0], n);
  p.lathe(ORANGE, [[0.118, 0.0195], [0.085, 0.025]], [0, 0, 0], n);
  p.lathe(NAVY, [[0.045, 0.0275], [0, 0.0285]], [0, 0, 0], n);
  p.box(NAVY, 0.06, 0.027, 0, 0.03, 0.002, 0.012);
  return p.scaled(k);
}
export function aura(P: Props, size: number) {
  const tex = P.picture('aura', 64, 64, (g) => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,200,0.8)'); r.addColorStop(0.4, 'rgba(255,130,30,0.4)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const sm = P.keep(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false })), s = P.again(() => new THREE.Sprite(sm), THREE.Sprite);
  s.scale.setScalar(size); P.root.add(s);
  return s;
}
export function trail(P: Props, n: number, color: number, parent: THREE.Object3D = P.root) {
  const m = P.keep(new THREE.InstancedMesh(P.shape('dot', () => new THREE.SphereGeometry(1, 6, 4)), P.glow(color, 0.75), n));
  m.frustumCulled = false; parent.add(m);
  return m;
}

 
export function hoop(P: Props, parent: THREE.Object3D) {
  P.stock('hoop', () => hoopParts(P), P.paint, parent);
  return P.stock('net', () => netParts(P), P.paint, parent);
}
function hoopParts(P: Props) {
  const H = HOOPS, body = P.parts(16), pz = -HOOP.pole, bz = H.boardZ - 0.045, mid = 3.425, bh = 1.14, bw = 1.9;
  body.tube(STEEL, [[0, -0.6, pz], [0, 1.5, pz], [0, 3.05, pz], [0, 3.36, pz + 0.12], [0, 3.4, pz + 0.5], [0, 3.4, bz - 0.1]], 0.115, P.fine ? 28 : 14);
  body.rod(NAVY, [0, 0.15, pz], [0, 1.95, pz], 0.2, 0.2, 18);
  body.rod(ORANGE, [0, 1.5, pz], [0, 1.68, pz], 0.205, 0.205, 18);
  body.rod(0x0c1a30, [0, 0.12, pz], [0, 0.18, pz], 0.205);
  body.rod(0x0c1a30, [0, 1.92, pz], [0, 1.98, pz], 0.205);
  for (const s of [-1, 1]) {
    body.rod(STEEL, [0, 2.75, pz], [s * 0.55, 3.1, bz - 0.08], 0.035, 0.035, 8);
    body.rod(STEEL, [0, 3.4, pz + 0.9], [s * 0.6, 3.75, bz - 0.08], 0.03, 0.03, 8);
  }
  body.box(STEEL, 0, 3.4, bz - 0.08, 1.3, 0.06, 0.05);
  body.slab(0xdfe3e6, 0, mid, bz, bw, bh, 0.08, 0.02);
  body.box(0x2a3038, 0, mid + bh / 2, bz, bw + 0.03, 0.04, 0.1);
  for (const s of [-1, 1]) body.box(0x2a3038, s * bw / 2, mid, bz, 0.04, bh, 0.1);
  body.slab(ORANGE, 0, mid - bh / 2, bz, bw + 0.04, 0.09, 0.13, 0.03);
  for (const s of [-1, 1]) body.slab(ORANGE, s * bw / 2, mid - bh / 2 + 0.18, bz, 0.09, 0.4, 0.13, 0.03);
  {
    const f = H.boardZ + 0.003;
    const line = (cx: number, cy: number, w: number, h: number, t: number) => {
      body.box(NAVY, cx, cy + h / 2, f, w + t, t, 0.006); body.box(NAVY, cx, cy - h / 2, f, w + t, t, 0.006);
      body.box(NAVY, cx - w / 2, cy, f, t, h, 0.006); body.box(NAVY, cx + w / 2, cy, f, t, h, 0.006);
    };
    line(0, mid, bw - 0.2, bh - 0.18, 0.05); line(0, H.rimY + 0.24, 0.6, 0.45, 0.05);
  }
  body.ring(0xe04e0c, [0, H.rimY, 0], H.rimR, 0.026, P.fine ? 40 : 24);
  body.box(0xc2440a, 0, H.rimY - 0.05, (H.boardZ - H.rimR) / 2 - 0.01, 0.16, 0.1, 0.12);
  body.box(0xc2440a, 0, H.rimY - 0.03, H.boardZ + 0.01, 0.26, 0.2, 0.02);
  return body;
}
function netParts(P: Props) {
  const H = HOOPS;

  const net = P.parts(3), N = 14, rows = 5, depth = 0.45;
  const pt = (i: number, j: number): V => { const t = j / rows, a = ((i + (j % 2) * 0.5) / N) * Math.PI * 2, r = H.rimR - 0.005 - 0.11 * Math.sin(t * 1.9); return [Math.cos(a) * r, -t * depth, Math.sin(a) * r]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) {
    const o = j % 2 ? 1 : -1;
    net.rod(0xf2f2ee, pt(i, j), pt(i, j + 1), 0.007, 0.007, 3); net.rod(0xf2f2ee, pt(i, j), pt(i + o, j + 1), 0.007, 0.007, 3);
  }
  return net;
}

export function rack(P: Props, n: number, res: Parts, x: number, y: number, z: number, yaw: number) {
  const len = n * 0.3 + 0.1, c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (u: number, h: number, w: number): V => [x + u * c + w * s, y + h, z - u * s + w * c];
  for (const w of [-0.09, 0.09]) {
    res.rod(0x23272d, at(-len / 2, 0.74, w), at(len / 2, 0.74, w), 0.018, 0.018, 6);
    res.rod(0x23272d, at(-len / 2, 0.32, w), at(len / 2, 0.32, w), 0.018, 0.018, 6);
  }
  for (const e of [-1, 1]) {
    const u = (e * len) / 2;
    res.rod(ORANGE, at(u, 0.06, -0.24), at(u, 0.78, -0.1), 0.02, 0.02, 6); res.rod(ORANGE, at(u, 0.06, 0.24), at(u, 0.78, 0.1), 0.02, 0.02, 6);
    res.rod(ORANGE, at(u, 0.78, -0.1), at(u, 0.78, 0.1), 0.02, 0.02, 6); res.rod(ORANGE, at(u, 0.3, -0.18), at(u, 0.3, 0.18), 0.02, 0.02, 6);
    if (P.fine) for (const w of [-0.24, 0.24]) res.ball(0x151515, at(u, 0.05, w), 0.05);
  }
  return (i: number) => at((i - (n - 1) / 2) * 0.3, 0.84, 0);
}

export function goalposts(P: Props, parent: THREE.Object3D) {
  const { half, top } = GOAL;
  P.stock('posts', () => postParts(P), P.paint, parent);
  return [-1, 1].map((s) => { const m = P.stock('ribbon', () => P.parts(4).box(0xff4a1c, 0.8, 0, 0, 1.6, 0.22, 0.015).box(WHITE, 1.1, 0, 0, 0.18, 0.225, 0.02), P.paint, parent, false); m.position.set(s * half, top - 0.15, 0); return m; });
}
function postParts(P: Props) {
  const b = P.parts(14), Y = 0xf0b90b, { half, bar, top } = GOAL;
  b.tube(Y, [[0, -0.8, -1.8], [0, 1.2, -1.8], [0, 2.3, -1.78], [0, 2.75, -1.35], [0, 3.0, -0.6], [0, bar, 0]], 0.16, P.fine ? 28 : 14);
  b.rod(Y, [-half, bar, 0], [half, bar, 0], 0.11); b.ball(Y, [0, bar, 0], 0.16);
  for (const s of [-1, 1]) {
    b.rod(Y, [s * half, bar, 0], [s * half, top, 0], 0.085, 0.065);
    b.ball(Y, [s * half, bar, 0], 0.108); b.ball(Y, [s * half, top, 0], 0.066);
  }
  b.rod(NAVY, [0, -0.3, -1.8], [0, 1.9, -1.8], 0.42, 0.42, 20);
  for (const h of [0.45, 1.45]) b.rod(ORANGE, [0, h, -1.8], [0, h + 0.14, -1.8], 0.428, 0.428, 20);
  return b;
}

export function tee(P: Props) { return P.stock('tee', () => P.parts(10).lathe(ORANGE, [[0, 0], [0.09, 0], [0.085, 0.015], [0.05, 0.03], [0.035, 0.06], [0.02, 0.06], [0, 0.05]], [0, 0, 0], 14)); }

export function cone(p: Parts, x: number, y: number, z: number, c = ORANGE, h = 0.3) {
  p.lathe(c, [[0, h], [h * 0.18, h], [h * 0.5, 0.02], [h * 0.55, 0], [0, 0]].reverse() as [number, number][], [x, y, z], 12);
}

export class Paint {
  private pos: number[] = [];
  private idx: number[] = [];
  private height: (x: number, z: number) => number;
  constructor(height: (x: number, z: number) => number) { this.height = height; }
  line(x0: number, z0: number, x1: number, z1: number, w = 0.08) {
    const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l / 1.5)), nx = (-(z1 - z0) / l) * w / 2, nz = ((x1 - x0) / l) * w / 2, base = this.pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
      for (const s of [1, -1]) this.pos.push(x + nx * s, this.height(x + nx * s, z + nz * s) + 0.05, z + nz * s);
      if (i) { const k = base + i * 2; this.idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  arc(x: number, z: number, r: number, a0: number, a1: number, w = 0.08) {
    const n = Math.ceil(((a1 - a0) * r) / 0.5);
    for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n; this.line(x + Math.sin(a) * r, z + Math.cos(a) * r, x + Math.sin(b) * r, z + Math.cos(b) * r, w); }
  }
  build(P: Props, parent: THREE.Object3D, color = WHITE) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setIndex(this.idx); g.computeVertexNormals();
    const nrm = g.attributes.normal; for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
    const mat = P.keep(new THREE.MeshStandardNodeMaterial({ color, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const m = P.mesh(g, mat, parent, false); m.receiveShadow = true;
    return m;
  }
}

export function courtLines(P: Props, parent: THREE.Object3D, h: (x: number, z: number) => number, arc: number, half: number) {
  const p = new Paint(h);
  p.line(-half, -1.6, half, -1.6); p.line(-half, -1.6, -half, 11); p.line(half, -1.6, half, 11); p.line(-half, 11, half, 11);
  p.line(-2.45, -1.6, -2.45, 4.2); p.line(2.45, -1.6, 2.45, 4.2); p.line(-2.45, 4.2, 2.45, 4.2); p.arc(0, 4.2, 1.8, -Math.PI / 2, Math.PI / 2);
  p.arc(0, 0, arc - 0.15, -Math.PI / 2, Math.PI / 2);
  for (const s of [-1, 1]) p.line(s * (arc - 0.15), 0, s * (arc - 0.15), -1.6);
  p.build(P, parent);
}
export function yardLines(P: Props, parent: THREE.Object3D, h: (x: number, z: number) => number, width: number) {
  const p = new Paint(h), w = Math.min(width, 14);
  p.line(-w, 0, w, 0, 0.25); p.line(-w, 0, -w, 56 * YARD, 0.2); p.line(w, 0, w, 56 * YARD, 0.2);
  for (let i = 10; i <= 55; i += 5) p.line(-w, i * YARD, w, i * YARD, i === 10 ? 0.25 : 0.12);
  for (let i = 11; i < 55; i++) if (i % 5) for (const s of [-5, 5]) p.line(s - 0.3, i * YARD, s + 0.3, i * YARD, 0.1);
  p.build(P, parent);
}

export class Scoreboard {
  g: THREE.Group;
  private tex: THREE.CanvasTexture;
  private last = '';
  constructor(P: Props, parent: THREE.Object3D, title: string, scale = 1) {
    this.g = P.group(parent); this.g.scale.setScalar(scale);
    P.stock('board', () => {
      const b = P.parts(10);
      b.slab(0x1b2028, 0, 1.9, 0, 2.3, 1.2, 0.16, 0.04); b.box(ORANGE, 0, 2.53, 0, 2.34, 0.08, 0.2);
      for (const s of [-0.8, 0.8]) { b.rod(STEEL, [s, -0.4, -0.05], [s, 1.4, -0.05], 0.05); b.box(STEEL, s, 0.03, -0.05, 0.12, 0.06, 0.8); }
      return b;
    }, P.paint, this.g);
    this.title = title;
    this.tex = P.canvas(512, 256, () => {});
    const mat = P.keep(new THREE.MeshStandardNodeMaterial({ map: this.tex, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: 0.9, roughness: 0.5 }));
    this.mesh(P, mat);
  }
  private title: string;
  private mesh(P: Props, mat: THREE.Material) { P.mesh(new THREE.PlaneGeometry(2.16, 1.08).translate(0, 1.9, 0.085), mat, this.g, false); }
  show(score: string, left: string, right: string) {
    const key = score + left + right;
    if (key === this.last) return;
    this.last = key;
    const g = (this.tex.image as HTMLCanvasElement).getContext('2d')!;
    g.fillStyle = '#0b1220'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#13294b'; g.fillRect(0, 0, 512, 56);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff'; g.font = '800 32px system-ui, sans-serif'; g.fillText(this.title.toUpperCase(), 256, 30, 480);
    g.fillStyle = '#ff8a2a'; g.font = '900 104px ui-monospace, monospace'; g.fillText(score, 256, 126);
    g.fillStyle = '#ffd166'; g.font = '700 30px ui-monospace, monospace';
    g.fillText(left, 128, 216, 230); g.fillText(right, 384, 216, 230);
    this.tex.needsUpdate = true;
  }
}

export function flagPole(p: Parts, x: number, y: number, z: number, h = 3) {
  p.rod(0x22252a, [x, y, z], [x, y + 0.05, z], 0.2, 0.16, 10);
  p.rod(0x8c939c, [x, y, z], [x, y + h, z], 0.018, 0.012, 6);
}
export function pennant(P: Props) {
  const g = P.shape('pennant', () => {
    const g = new THREE.PlaneGeometry(0.9, 0.5, 8, 1).translate(0.45, 0, 0), a = g.attributes.position;
    for (let i = 0; i < a.count; i++) { const t = a.getX(i) / 0.9; a.setY(i, a.getY(i) * (1 - t * 0.9)); }
    return g;
  });
  const mat = (P.cloth ??= P.keep(new THREE.MeshStandardNodeMaterial({ color: ORANGE, side: THREE.DoubleSide, roughness: 0.7, emissive: 0x2a0c00 })));
  const m = P.again(() => new THREE.Mesh(g, mat), THREE.Mesh); P.root.add(m);
  return m;
}

export const TEAL = 0x12b5a6;
export function volleyball(P: Props, r: number) {
  const tex = P.picture('vball', 256, 128, (g, w, h) => {
    const cols = ['#f7c21a', '#f6f6f0', '#1f5fd0'];
    for (let i = 0; i < 6; i++) {
      g.fillStyle = cols[i % 3];
      for (const o of [-w, 0, w]) { const x = (i * w) / 6 + o; g.beginPath(); g.moveTo(x - 30, 0); g.lineTo(x + 14, 0); g.bezierCurveTo(x + 50, h * 0.35, x + 10, h * 0.65, x + 46, h); g.lineTo(x + 2, h); g.bezierCurveTo(x - 34, h * 0.65, x + 6, h * 0.35, x - 30, 0); g.fill(); }
    }
  });
  const mat = P.keep(new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.5, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22 }));
  return P.mesh(new THREE.SphereGeometry(r, P.fine ? 24 : 14, P.fine ? 16 : 10), mat);
}

export function volleyNet(P: Props, parent: THREE.Object3D, span: number, hw: number, cover: boolean) {
  const { netTop: hi, netLow: lo } = VOLLEY, e = hw + 0.15;
  const tex = P.picture('mesh', 64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = cover ? 'rgba(28,40,64,0.92)' : 'rgba(30,34,40,0.16)'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = cover ? 'rgba(150,165,190,0.75)' : 'rgba(30,34,40,1)';
    g.fillRect(0, 0, 10, 64); g.fillRect(0, 0, 64, 10);
  });
  P.stock(`vnet${span.toFixed(2)}:${hw.toFixed(2)}:${cover}`, () => {
    const b = P.parts(12);
    for (const s of [-1, 1]) {
      const x = s * span;
      b.rod(STEEL, [x, -0.3, 0], [x, hi + 0.15, 0], 0.075);
      b.rod(NAVY, [x, 0.12, 0], [x, 1.8, 0], 0.11, 0.11, 16); b.rod(ORANGE, [x, 1.25, 0], [x, 1.42, 0], 0.115, 0.115, 16);
      b.ball(STEEL, [x, hi + 0.15, 0], 0.08);
      if (!cover) for (const y of [lo + 0.03, hi - 0.03]) b.rod(WHITE, [x, y, 0], [s * e, y, 0], 0.012, 0.012, 4);
      b.box(WHITE, s * hw, (hi + lo) / 2, 0, 0.06, hi - lo, 0.07);
      for (let i = 0; i < 8; i++) b.rod(i % 2 ? WHITE : 0xe23b2e, [s * hw, hi + i * 0.1, 0.04], [s * hw, hi + (i + 1) * 0.1, 0.04], 0.014, 0.014, 6);
    }
    const w = (cover ? span : e) * 2;
    b.box(WHITE, 0, hi - 0.04, 0, w, 0.1, 0.06); b.box(WHITE, 0, lo + 0.03, 0, w, 0.08, 0.06);
    return b;
  }, P.paint, parent);
  const w = (cover ? span : e) * 2, h = hi - lo - 0.06, geo = new THREE.PlaneGeometry(w, h).translate(0, lo + 0.03 + h / 2, 0), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 0.13), uv.getY(i) * (h / 0.13));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mat = P.keep(new THREE.MeshStandardNodeMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8, transparent: !cover, depthWrite: cover }));
  const front = P.mesh(geo, mat, parent, false);
  if (cover) { front.position.z = 0.022; const back = P.again(() => new THREE.Mesh(front.geometry, mat), THREE.Mesh); back.position.z = -0.022; parent.add(back); }
  return front;
}
export function volleyLines(P: Props, parent: THREE.Object3D, h: (x: number, z: number) => number, hw: number, hl: number) {
  const p = new Paint(h);
  for (const s of [-1, 1]) { p.line(s * hw, -hl, s * hw, hl, 0.07); p.line(-hw, s * hl, hw, s * hl, 0.07); }
  p.build(P, parent, 0x2f63d0);
}
