import * as THREE from 'three/webgpu';

const NAVY = 0x1d2c4a, WHITE = 0xe9eae6, GLASS = 0x0b1219, DARK = 0x25282c, STEEL = 0x6d737a, ORANGE = 0xe8551f;

class Mesh {
  p: number[] = []; n: number[] = []; c: number[] = [];
  private col = new THREE.Color();
  private e1 = new THREE.Vector3(); private e2 = new THREE.Vector3(); private nn = new THREE.Vector3();

  skin(rings: V[][], paint: (i: number, j: number, m: V) => number) {
    const k = rings[0].length, mid = rings.map((r) => r.reduce<V>((s, v) => [s[0] + v[0] / k, s[1] + v[1] / k, s[2] + v[2] / k], [0, 0, 0]));
    const sub = (a: V, b: V, o: THREE.Vector3) => o.set(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const nor = rings.map((r, i) => r.map((v, j) => {
      sub(r[(j + 1) % k], r[(j + k - 1) % k], this.e1); sub(rings[Math.min(rings.length - 1, i + 1)][j], rings[Math.max(0, i - 1)][j], this.e2);
      const q = new THREE.Vector3().crossVectors(this.e1, this.e2);
      const o = sub(v, mid[i], new THREE.Vector3());
      if (q.lengthSq() < 1e-10) q.copy(o);
      if (q.dot(o) < 0) q.negate();
      return q.normalize();
    }));
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < k; j++) {
      const j1 = (j + 1) % k, q: [number, number][] = [[i, j], [i, j1], [i + 1, j1], [i + 1, j]];
      const v = q.map(([a, b]) => rings[a][b]);
      const m: V = [0, 1, 2].map((x) => (v[0][x] + v[1][x] + v[2][x] + v[3][x]) / 4) as V;
      this.col.set(paint(i, j, m));
      this.nn.crossVectors(sub(v[1], v[0], this.e1), sub(v[2], v[0], this.e2));
      const flip = this.nn.dot(nor[i][j]) < 0;
      for (const t of flip ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) {
        const w = nor[q[t][0]][q[t][1]];
        this.p.push(...v[t]); this.n.push(w.x, w.y, w.z); this.c.push(this.col.r, this.col.g, this.col.b);
      }
    }
  }

  add(g: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    this.col.set(color);
    const P = geo.attributes.position, N = geo.attributes.normal;
    for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(this.col.r, this.col.g, this.col.b); }
    geo.dispose(); g.dispose();
    return this;
  }

  rod(a: V, b: V, r: number, color = DARK) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    const g = new THREE.CylinderGeometry(r, r, l, 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    return this.add(g, color, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }

  plate(out: [number, number][], x: number, t: number, color: number) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(out.map(([z, y]) => new THREE.Vector2(z, y))), { depth: t, bevelEnabled: false });
    g.translate(0, 0, -t / 2);
    return this.add(g, color, x, 0, 0, 0, -Math.PI / 2);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}
type V = [number, number, number];

type Sec = [number, number, number, number];
const SEG = 24;
function loft(secs: Sec[], steps = 3, square = 0.75): V[][] {
  const at = (i: number, u: number, k: number) => {
    const g = (n: number) => secs[Math.max(0, Math.min(secs.length - 1, n))][k];
    const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2);
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  };
  const rings: V[][] = [];
  for (let i = 0; i <= (secs.length - 1) * steps; i++) {
    const s = Math.min(secs.length - 2, Math.floor(i / steps)), u = i / steps - s;
    const z = secs[s][0] + (secs[s + 1][0] - secs[s][0]) * u, w = Math.max(0.01, at(s, u, 1)), top = at(s, u, 2), bot = at(s, u, 3), cy = (top + bot) / 2, h = (top - bot) / 2;
    rings.push(Array.from({ length: SEG }, (_, j) => {
      const a = (j / SEG) * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), f = (v: number) => Math.sign(v) * Math.abs(v) ** square;
      return [w * f(c), cy + h * f(n), z] as V;
    }));
  }
  return rings;
}

const CABIN: Sec[] = [[-2.75, 0.05, -0.42, -0.5], [-2.6, 0.45, -0.2, -0.72], [-2.25, 0.78, 0.05, -0.88], [-1.75, 0.98, 0.5, -0.95], [-1.2, 1.08, 0.88, -0.98], [-0.5, 1.12, 1.0, -1.0], [0.4, 1.12, 1.02, -0.98], [1.2, 1.05, 1.0, -0.9], [1.8, 0.85, 0.95, -0.6], [2.4, 0.55, 0.85, -0.1], [3.0, 0.4, 0.78, 0.12]];
const BOOM: Sec[] = [[2.9, 0.4, 0.78, 0.12], [4.2, 0.3, 0.72, 0.24], [5.6, 0.22, 0.7, 0.36], [6.8, 0.16, 0.7, 0.44], [7.0, 0.02, 0.6, 0.56]];
const COWL: Sec[] = [[-0.9, 0.1, 0.98, 0.8], [-0.5, 0.5, 1.35, 0.8], [0.3, 0.62, 1.5, 0.8], [1.4, 0.58, 1.45, 0.75], [2.2, 0.4, 1.2, 0.7], [2.7, 0.15, 0.9, 0.7]];

function livery(_i: number, j: number, [, , z]: V) {
  const row = j < SEG / 2 ? (j < 6 ? j : 11 - j) : (j < 18 ? 11 - j : j - 24);
  if (z > -2.4 && z < -1.1 && row >= 0 && row < 5) return z > -1.25 ? DARK : GLASS;
  if (row >= 1 && row < 4 && ((z > -1.0 && z < -0.3) || (z > -0.1 && z < 1.0))) return GLASS;
  if (row < -2) return NAVY;
  if (row === -2) return ORANGE;
  return z > 1.5 ? NAVY : WHITE;
}

export const LAMP: V = [0.55, -1.12, -1.55];
export const HUB: V = [0, 2.0, 0.25];
export const TAIL: V = [0.24, 0.95, 6.75];

export function airframe() {
  const m = new Mesh();
  m.skin(loft(CABIN, 4), livery);
  m.skin(loft(BOOM, 3, 1), (_i, _j, [, , z]) => (z > 4.6 && z < 5.0 ? ORANGE : z > 5.0 && z < 5.4 ? WHITE : NAVY));
  m.skin(loft(COWL, 3), (_i, _j, [x, , z]) => (Math.abs(x) > 0.5 && z > 0.6 && z < 1.3 ? DARK : NAVY));
  for (const s of [-1, 1]) m.rod([s * 0.3, 1.2, 1.9], [s * 0.42, 1.25, 2.45], 0.14, STEEL);
  m.add(new THREE.CylinderGeometry(0.11, 0.16, 0.6, 10), DARK, 0, 1.72, 0.25);
  m.add(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 12), STEEL, 0, 2.0, 0.25);
  m.add(new THREE.SphereGeometry(0.2, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), DARK, 0, 2.07, 0.25);
  m.plate([[6.1, 0.6], [6.95, 0.55], [7.55, 2.05], [7.05, 2.05]], 0, 0.1, WHITE);
  m.plate([[7.0, 1.75], [7.45, 1.75], [7.57, 2.07], [7.1, 2.07]], 0, 0.12, ORANGE);
  m.plate([[6.3, 0.5], [6.9, 0.5], [7.1, -0.25], [6.8, -0.25]], 0, 0.08, NAVY);
  m.add(new THREE.BoxGeometry(2.7, 0.07, 0.55), WHITE, 0, 0.55, 5.3);
  for (const s of [-1, 1]) m.plate([[5.0, 0.2], [5.55, 0.2], [5.7, 1.0], [5.25, 1.0]], s * 1.35, 0.06, NAVY);
  for (const s of [-1, 1]) {
    m.rod([s * 1.15, -1.6, -1.5], [s * 1.15, -1.6, 1.6], 0.06);
    m.rod([s * 1.15, -1.6, -1.5], [s * 1.15, -1.38, -2.0], 0.055);
    for (const z of [-0.9, 0.9]) { m.rod([s * 0.5, -0.9, z], [s * 0.95, -1.15, z], 0.055); m.rod([s * 0.95, -1.15, z], [s * 1.15, -1.6, z], 0.055); }
    m.add(new THREE.BoxGeometry(0.25, 0.04, 1.2), STEEL, s * 1.0, -1.22, 0);
  }
  m.add(new THREE.SphereGeometry(0.26, 12, 10), DARK, -0.3, -1.05, -1.9);
  m.add(new THREE.CylinderGeometry(0.2, 0.24, 0.4, 12), DARK, ...LAMP);
  m.rod([0, -0.95, 0.6], [0, -1.35, 0.8], 0.025);
  m.rod([0, 0.75, 3.6], [0, 1.15, 3.85], 0.025);
  m.rod([0, 0.95, -1.0], [0, 1.35, -1.25], 0.03, STEEL);
  return m.build();
}

export function blades() {
  const m = new Mesh();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, c = Math.cos(a), s = Math.sin(a);
    m.add(new THREE.BoxGeometry(5.0, 0.035, 0.32), DARK, c * 2.8, 0, -s * 2.8, 0, a);
    m.add(new THREE.BoxGeometry(0.35, 0.04, 0.33), WHITE, c * 5.15, 0, -s * 5.15, 0, a);
  }
  return m.build();
}

export function tailBlades() {
  const m = new Mesh();
  m.add(new THREE.BoxGeometry(0.04, 1.7, 0.16), DARK).add(new THREE.BoxGeometry(0.04, 0.16, 1.7), DARK);
  return m.build();
}

export function blur(r: number) {
  const n = 128, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = ((j + 0.5) / n) * 2 - 1, q = Math.hypot(x, y), a = Math.atan2(y, x);
    const sweep = ((a / (Math.PI / 2)) % 1 + 1) % 1, tip = q > 0.92 ? 1 : 0;
    const alpha = q > 1 || q < 0.08 ? 0 : (0.1 + 0.4 * sweep ** 3 + tip * 0.04) * Math.min(1, (1 - q) * 40);
    const v = tip ? 90 : 30;
    d.set([v, v, v, Math.round(alpha * 255)], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  const mat = new THREE.MeshBasicNodeMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2).rotateX(-Math.PI / 2), mat);
}
