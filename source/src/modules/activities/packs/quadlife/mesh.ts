import { tag } from '../../play-real/sweep/quadlife.ts';
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const ORANGE = 0xe0500c, NAVY = 0x142a52, CREAM = 0xe6e1d3, CHROME = 0xb8bec6, IRON = 0x24272c;
export type P3 = [number, number, number];
const V = (p: P3) => new THREE.Vector3(p[0], p[1], p[2]);
const UP = new THREE.Vector3(0, 1, 0);
type G2 = CanvasRenderingContext2D;

export class Parts {
  private list: THREE.BufferGeometry[] = [];
  xf: THREE.Matrix4 | null = null;
  n: number;
  constructor(n = 16) { this.n = n; }
  place(x: number, y: number, z: number, yaw = 0, tilt = 0, roll = 0) {
    this.xf = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, roll, 'YXZ')), new THREE.Vector3(1, 1, 1));
    return this;
  }
  home() { this.xf = null; return this; }
  add(g: THREE.BufferGeometry, color: number | ((p: THREE.Vector3, c: THREE.Color) => void)) {
    if (this.xf) g.applyMatrix4(this.xf);
    g.deleteAttribute('uv');
    const pos = g.attributes.position;
    if (!g.index) g.setIndex(Array.from({ length: pos.count }, (_, i) => i));
    const col = new Float32Array(pos.count * 3), c = new THREE.Color(typeof color === 'number' ? color : 0xffffff), p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      if (typeof color !== 'number') color(p.fromBufferAttribute(pos, i), c);
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.list.push(g);
    return this;
  }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number) { return this.add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c); }
  pad(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03) {
    r = Math.min(r, w / 2.2, h / 2.2, d / 2.2);
    const a = w / 2 - r, b = h / 2 - r, s = new THREE.Shape();
    s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, d - 2 * r), bevelEnabled: true, bevelSize: r, bevelThickness: r, bevelSegments: 3, curveSegments: 2 });
    return this.add(g.translate(x, y, z - d / 2 + r), c);
  }
  rod(c: number, a: P3, b: P3, r: number, r1 = r, seg = this.n) {
    const A = V(a), d = V(b).sub(A), l = d.length();
    const g = new THREE.CylinderGeometry(r1, r, l, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
    A.addScaledVector(d, l / 2);
    return this.add(g.translate(A.x, A.y, A.z), c);
  }
  tube(c: number, pts: P3[], r: number, steps = 16, seg = 6) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(V)), steps, r, seg, false), c); }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, top = r) { return this.add(new THREE.CylinderGeometry(top, r, h, this.n).translate(x, y, z), c); }
  ball(c: number, x: number, y: number, z: number, r: number, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(r, this.n, Math.max(6, this.n >> 1)).scale(sx, sy, sz).translate(x, y, z), c); }
  hoop(c: number, x: number, y: number, z: number, R: number, r: number) { return this.add(new THREE.TorusGeometry(R, r, 6, this.n * 2).rotateX(Math.PI / 2).translate(x, y, z), c); }
  lathe(c: number, prof: [number, number][], x = 0, y = 0, z = 0, seg = this.n * 2) { return this.add(new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), seg).translate(x, y, z), c); }
  get empty() { return !this.list.length; }
  build() {
    const g = mergeGeometries(this.list, false);
    for (const q of this.list) q.dispose();
    this.list = [];
    return g;
  }
}

export class Kit {
  root = new THREE.Group();
  fine: boolean;
  paint: THREE.MeshStandardNodeMaterial;
  metal: THREE.MeshStandardNodeMaterial;
  cloth: THREE.MeshStandardNodeMaterial;
  private owned: { dispose(): void }[] = [];
  constructor(quality: string) {
    this.fine = quality !== 'low';
    this.root.name = 'quadlife';
    this.paint = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 }));
    this.metal = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.85 }));
    this.cloth = this.keep(new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }));
  }
  keep<T extends { dispose(): void }>(o: T) { this.owned.push(o); return o; }
  parts(n = 16) { return new Parts(this.fine ? n : Math.max(6, Math.round(n * 0.65))); }
  mesh(g: Parts | THREE.BufferGeometry, parent: THREE.Object3D = this.root, mat: THREE.Material = this.paint, shadow = true) {
    const m = new THREE.Mesh(this.keep(g instanceof Parts ? g.build() : g), mat);
    m.castShadow = shadow && this.fine; m.receiveShadow = shadow;
    parent.add(m);
    return m;
  }
  group(parent: THREE.Object3D = this.root, x = 0, y = 0, z = 0, yaw = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = yaw; parent.add(g); return g;
  }
  canvas(w: number, h: number, draw: (g: G2, w: number, h: number) => void) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d')!, w, h);
    const t = this.keep(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
  }
  printed(map: THREE.Texture, o: THREE.MeshStandardNodeMaterialParameters = {}) { return this.keep(new THREE.MeshStandardNodeMaterial({ map, roughness: 0.6, ...o })); }
  glow(color: number, opacity = 0.85, add = false) {
    return this.keep(new THREE.MeshBasicNodeMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  }
  ring(r: number, color: number, parent: THREE.Object3D, w = 0.08, fill = 0.12) {
    const g = this.group(parent), mat = this.glow(color, 0.9);
    g.userData.mark = true;
    this.mesh(new THREE.RingGeometry(r - w, r, 56).rotateX(-Math.PI / 2), g, mat, false);
    if (fill) this.mesh(new THREE.CircleGeometry(r - w, 56).rotateX(-Math.PI / 2), g, this.glow(color, fill), false);
    return { g, mat };
  }
  panel(parent: THREE.Object3D, w: number, h: number, draw: (g: G2, w: number, h: number) => void, o: { lit?: number; px?: number; clear?: boolean } = {}) {
    const px = (o.px ?? 512) * (this.fine ? 1 : 0.75), t = this.canvas(px, Math.round((px * h) / w), draw);
    const lit = o.lit ? { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: o.lit } : {};
    const mat = this.printed(t, { ...lit, ...(o.clear ? { alphaTest: 0.5 } : {}) });
    return this.mesh(new THREE.PlaneGeometry(w, h), parent, mat, false);
  }
  dispose() {
    this.root.removeFromParent();
    for (const o of this.owned) o.dispose();
    this.owned = [];
  }
}

 
export function canopy(k: Kit, parent: THREE.Object3D, a: number, b: number, size = 3, h = 2.15) {
  const frame = k.parts(8), s = size / 2;
  const cs: [number, number][] = [[-s, -s], [s, -s], [s, s], [-s, s]];
  for (const [x, z] of cs) { frame.box(CHROME, x, h / 2, z, 0.035, h, 0.035); frame.box(IRON, x, 0.01, z, 0.14, 0.02, 0.14); frame.pad(IRON, x, 0.1, z, 0.16, 0.2, 0.16, 0.04); }
  k.mesh(frame, parent, k.metal);
  const pos: number[] = [], col: number[] = [];
  const tri = (c: number, ...p: P3[]) => { const q = new THREE.Color(c); for (const v of p) { pos.push(...v); col.push(q.r, q.g, q.b); } };
  const N = 6, peak = h + 0.75;
  const roof = (c0: [number, number], c1: [number, number], u: number, v: number): P3 => {
    const ex = c0[0] + (c1[0] - c0[0]) * u, ez = c0[1] + (c1[1] - c0[1]) * u, sag = Math.sin(u * Math.PI) * 0.05 * (1 - v);
    return [ex * (1 - v), h + (peak - h) * Math.pow(v, 1.5) - sag, ez * (1 - v)];
  };
  for (let i = 0; i < 4; i++) {
    const c0 = cs[i], c1 = cs[(i + 1) % 4];
    for (let j = 0; j < N; j++) {
      const c = j % 2 ? b : a, u0 = j / N, u1 = (j + 1) / N;
      for (let m = 0; m < 4; m++) {
        const A = roof(c0, c1, u0, m / 4), B = roof(c0, c1, u1, m / 4), C = roof(c0, c1, u1, (m + 1) / 4), D = roof(c0, c1, u0, (m + 1) / 4);
        tri(c, A, B, C); tri(c, A, C, D);
      }
      const A = roof(c0, c1, u0, 0), B = roof(c0, c1, u1, 0), A2: P3 = [A[0], h - 0.25, A[2]], B2: P3 = [B[0], h - 0.25, B[2]];
      tri(a, A, A2, B); tri(a, B, A2, B2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return k.mesh(g, parent, k.cloth);
}

export function bunting(k: Kit, parent: THREE.Object3D, a: P3, b: P3, colors: number[], sag = 0.4) {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(3, Math.floor(L / 0.32));
  const at = (u: number): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * sag, a[2] + (b[2] - a[2]) * u];
  const pos: number[] = [], col: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = at((i + 0.08) / n), q = at((i + 0.92) / n), m = at((i + 0.5) / n), c = new THREE.Color(colors[i % colors.length]);
    pos.push(...p, ...q, m[0], m[1] - 0.3, m[2]);
    for (let j = 0; j < 3; j++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  return k.mesh(g, parent, k.cloth, false);
}

export function banner(k: Kit, parent: THREE.Object3D, x: number, y: number, z: number, a: string, b: string, text: string, yaw = 0, h = 3.4) {
  const g = k.group(parent, x, y, z, yaw), p = k.parts(8);
  p.cyl(IRON, 0, 0.04, 0, 0.26, 0.08, 0.2);
  p.tube(IRON, [[0, 0, 0], [0, h - 0.6, 0], [0.12, h - 0.2, 0], [0.5, h, 0]], 0.018, 14);
  k.mesh(p, g);
  const H = h - 0.7, W = 0.62;
  const face = (flip: boolean) => {
    const m = k.panel(g, W, H, (c, w, hh) => {
      c.save(); if (flip) { c.translate(w, 0); c.scale(-1, 1); }
      c.beginPath(); c.moveTo(0, hh); c.lineTo(0, w); c.quadraticCurveTo(0, w * 0.2, w * 0.8, 0); c.quadraticCurveTo(w * 1.05, w * 0.3, w, w * 1.2); c.lineTo(w * 0.9, hh * 0.94); c.lineTo(0, hh); c.closePath(); c.clip();
      c.fillStyle = a; c.fillRect(0, 0, w, hh); c.fillStyle = b; c.beginPath(); c.moveTo(0, hh * 0.8); c.lineTo(w, hh * 0.72); c.lineTo(w, hh); c.lineTo(0, hh); c.fill();
      c.restore();
      c.fillStyle = '#fff';
      c.translate(w * 0.5, hh * 0.45); c.rotate(-Math.PI / 2);
      c.font = `800 ${w * 0.52}px 'GC Display', 'Arial Narrow', system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 0, 0, hh * 0.52);
    }, { clear: true, px: 128 });
    m.position.set(W / 2, 0.7 + H / 2, 0);
    if (flip) m.rotation.y = Math.PI; else m.castShadow = k.fine;
  };
  face(false); face(true);
  return tag(g, 'sign', 'banner');
}

export function cooler(p: Parts, x: number, y: number, z: number, yaw: number, c = 0xd96a12) {
  const keep = p.xf;
  p.place(x, y, z, yaw);
  p.pad(c, 0, 0.2, 0, 0.66, 0.38, 0.4, 0.04); p.pad(CREAM, 0, 0.42, 0, 0.68, 0.08, 0.42, 0.03);
  for (const s of [-1, 1]) p.pad(CREAM, s * 0.35, 0.28, 0, 0.03, 0.04, 0.18, 0.01);
  p.xf = keep;
}
