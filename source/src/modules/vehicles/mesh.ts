import * as THREE from 'three';
import { markVertices } from './hillclimb/mem-veh-pack.ts';

export const L = { none: 0, head: 1, tail: 2, reverse: 3, left: 4, right: 5, emA: 6, emB: 7, always: 8, cabin: 9, drl: 10, brake: 11 } as const;

export const RIG = { fixed: 0, roll: 1, steerRoll: 2, steer: 3, door: 4, crank: 5, helm: 6, pedal: 7 } as const;
export const SECTION = 8;
export type Rig = [x: number, y: number, z: number, code: number];
const FIXED: Rig = [0, 0, 0, 0];

export interface Mat { c: THREE.Color; rough: number; metal: number; paint: number; light: number; coat: number }
const mat = (c: THREE.ColorRepresentation, rough: number, metal = 0, o: Partial<Mat> = {}): Mat => ({ c: new THREE.Color(c), rough, metal, paint: 0, light: 0, coat: 0, ...o });

export const M = {
  paint: mat(0xffffff, 0.38, 0.45, { paint: 1, coat: 1 }),
  paintDark: mat(0x9a9a9a, 0.4, 0.45, { paint: 1, coat: 1 }),
  black: mat(0x16171a, 0.6),
  gloss: mat(0x0c0d0f, 0.2, 0.2, { coat: 1 }),
  rubber: mat(0x1a1a1b, 0.85),
  under: mat(0x0d0d0e, 0.9),
  chrome: mat(0xd8dadc, 0.14, 1),
  alloy: mat(0xb4b7bb, 0.3, 1),
  gunmetal: mat(0x4a4d52, 0.35, 1),
  steel: mat(0x8d9094, 0.45, 0.8),
  disc: mat(0x6a6a6a, 0.5, 0.9),
  glass: mat(0x0b1016, 0.05, 0.3, { coat: 1 }),
  cabin: mat(0x232427, 0.8),
  seat: mat(0x3a3836, 0.85),
  seam: mat(0x0a0a0a, 0.7),
  head: mat(0xdfe6ee, 0.1, 0.5, { light: L.head, coat: 1 }),
  drl: mat(0xf2f5ff, 0.2, 0, { light: L.drl }),
  lens: mat(0x2a2e34, 0.08, 0.6, { coat: 1 }),
  tail: mat(0x7a0606, 0.15, 0.1, { light: L.tail, coat: 1 }),
  rev: mat(0xb8bcc0, 0.15, 0.4, { light: L.reverse, coat: 1 }),
  indL: mat(0xc86a08, 0.2, 0.1, { light: L.left, coat: 1 }),
  indR: mat(0xc86a08, 0.2, 0.1, { light: L.right, coat: 1 }),
  amber: mat(0xc86a08, 0.25, 0.1, { coat: 1 }),
  red: mat(0x8a0a0a, 0.25, 0.1, { coat: 1 }),
  white: mat(0xe6e6e2, 0.4, 0.1, { coat: 0.6 }),
  lit: mat(0xfff4dc, 0.4, 0, { light: L.cabin }),
};
export const solid = (c: THREE.ColorRepresentation, rough = 0.4, metal = 0.1, coat = 0.7) => mat(c, rough, metal, { coat });
export const lamp = (c: THREE.ColorRepresentation, light: number) => mat(c, 0.2, 0.1, { light, coat: 1 });

export type P3 = [number, number, number];
export type UVRect = [u0: number, v0: number, u1: number, v1: number];
export const WHITE_UV: [number, number] = [0.002, 0.998];

export class MeshBuilder {
  pos: number[] = []; nrm: number[] = []; col: number[] = []; surf: number[] = []; uv: number[] = []; idx: number[] = []; rigs: number[] = [];
  rig: Rig = FIXED;
  xf = new THREE.Matrix4();
  private nm = new THREE.Matrix3();
  lod: number;
  constructor(lod = 0) { this.lod = lod; }

  get count() { return this.pos.length / 3; }

  with(m: THREE.Matrix4, f: () => void) {
    const old = this.xf;
    this.xf = old.clone().multiply(m); this.nm.getNormalMatrix(this.xf);
    f();
    this.xf = old; this.nm.getNormalMatrix(this.xf);
    return this;
  }
  both(f: (s: number) => void) { f(1); f(-1); return this; }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, m: Mat, u = WHITE_UV[0], v = WHITE_UV[1]) {
    const e = this.xf.elements, n = this.nm.elements;
    this.pos.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    const a = n[0] * nx + n[3] * ny + n[6] * nz, b = n[1] * nx + n[4] * ny + n[7] * nz, c = n[2] * nx + n[5] * ny + n[8] * nz, l = Math.hypot(a, b, c) || 1;
    this.nrm.push(a / l, b / l, c / l);
    this.col.push(m.c.r, m.c.g, m.c.b);
    this.surf.push(m.rough, m.metal, m.coat * 0.99 + (m.paint ? 2 : 0), m.light);
    this.uv.push(u, v);
    this.rigs.push(this.rig[0], this.rig[1], this.rig[2], this.rig[3]);
    return this.count - 1;
  }
  tri(a: number, b: number, c: number) { if (this.xf.determinant() < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c); }

  quad(a: P3, b: P3, c: P3, d: P3, m: Mat, r?: UVRect) {
    const n = faceN(a, b, c, d);
    const i = this.vert(...a, ...n, m, r?.[0], r?.[1]);
    this.vert(...b, ...n, m, r?.[2], r?.[1]); this.vert(...c, ...n, m, r?.[2], r?.[3]); this.vert(...d, ...n, m, r?.[0], r?.[3]);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    return this;
  }

  grid(rows: P3[][], pick: Mat | ((i: number, j: number) => Mat | null), o: { flip?: boolean; uv?: (i: number, j: number) => [number, number]; closed?: boolean; crease?: number } = {}) {
    const R = rows.length, C = rows[0].length, sg = o.flip ? -1 : 1;
    const fn: (P3 | null)[][] = [];
    for (let i = 0; i < R - 1; i++) {
      fn.push([]);
      for (let j = 0; j < C - 1; j++) {
        const n = faceN(rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]);
        fn[i].push([n[0] * sg, n[1] * sg, n[2] * sg]);
      }
    }
    const cr = o.crease ?? 0.5;
    const cache = new Map<string, number>();
    const vn = (i: number, j: number, ref: P3): P3 => {
      let x = 0, y = 0, z = 0;
      for (let a = i - 1; a <= i; a++) for (let b0 = j - 1; b0 <= j; b0++) {
        let b = b0;
        if (o.closed) b = (b + C - 1) % (C - 1);
        const n = fn[a]?.[b];
        if (!n || n[0] * ref[0] + n[1] * ref[1] + n[2] * ref[2] < cr) continue;
        x += n[0]; y += n[1]; z += n[2];
      }
      const l = Math.hypot(x, y, z) || 1;
      return [x / l, y / l, z / l];
    };
    const ids = new Map<Mat, number>();
    const get = (i: number, j: number, m: Mat, ref: P3) => {
      let id = ids.get(m); if (id === undefined) ids.set(m, (id = ids.size));
      const n = vn(i, j, ref);
      const key = `${i},${j},${id},${Math.round(n[0] * 50)},${Math.round(n[1] * 50)},${Math.round(n[2] * 50)}`;
      let k = cache.get(key);
      if (k === undefined) { const t = o.uv?.(i, j); cache.set(key, (k = this.vert(...rows[i][j], ...n, m, t?.[0], t?.[1]))); }
      return k;
    };
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
      const m = typeof pick === 'function' ? pick(i, j) : pick;
      if (!m) continue;
      const ref = fn[i][j]!;
      const a = get(i, j, m, ref), b = get(i + 1, j, m, ref), c = get(i + 1, j + 1, m, ref), d = get(i, j + 1, m, ref);
      if (o.flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
    }
    return this;
  }

  cap(ring: P3[], n: P3, m: Mat) {
    const c: P3 = [0, 0, 0];
    for (const p of ring) { c[0] += p[0] / ring.length; c[1] += p[1] / ring.length; c[2] += p[2] / ring.length; }
    const ci = this.vert(...c, ...n, m), s = this.count;
    for (const p of ring) this.vert(...p, ...n, m);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], f = faceN(c, a, b, b);
      if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] >= 0) this.tri(ci, s + i, s + ((i + 1) % ring.length));
      else this.tri(ci, s + ((i + 1) % ring.length), s + i);
    }
    return this;
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, r = 0) {
    r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
    if (r > 0.004 && this.lod < 2) return this.rbox(x, y, z, w, h, d, m, r);
    const X = w / 2, Y = h / 2, Z = d / 2;
    const p = (a: number, b: number, c: number): P3 => [x + a * X, y + b * Y, z + c * Z];
    this.quad(p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), m);
    this.quad(p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), m);
    this.quad(p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1), m);
    if (this.lod < 2) this.quad(p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1), m);
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), m);
    this.quad(p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), m);
    return this;
  }

  private rbox(x: number, y: number, z: number, w: number, h: number, d: number, m: Mat, r: number) {
    const H = [w / 2, h / 2, d / 2], seg = this.lod === 0 ? 2 : 1;
    const steps = (hh: number) => {
      const out: number[] = [];
      for (let i = seg; i >= 0; i--) out.push(-(hh - r) - r * Math.tan((i / seg) * Math.PI / 4));
      for (let i = 0; i <= seg; i++) out.push(hh - r + r * Math.tan((i / seg) * Math.PI / 4));
      return out;
    };
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, su = steps(H[u]), sv = steps(H[v]), base = this.count;
      for (const a of su) for (const b of sv) {
        const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = a; p[v] = b;
        const c = p.map((q, k) => Math.max(-(H[k] - r), Math.min(H[k] - r, q)));
        const n = p.map((q, k) => q - c[k]), l = Math.hypot(n[0], n[1], n[2]);
        this.vert(x + c[0] + (n[0] / l) * r, y + c[1] + (n[1] / l) * r, z + c[2] + (n[2] / l) * r, n[0], n[1], n[2], m);
      }
      const N = sv.length;
      for (let i = 0; i < su.length - 1; i++) for (let j = 0; j < N - 1; j++) {
        const a = base + i * N + j, b = a + N, c = b + 1, e = a + 1;
        if (s > 0) { this.tri(a, b, c); this.tri(a, c, e); } else { this.tri(a, c, b); this.tri(a, e, c); }
      }
    }
    return this;
  }

  tube(pts: P3[], r: number, m: Mat, seg = 8, caps = true) {
    seg = this.lod === 0 ? seg : this.lod === 1 ? Math.max(4, seg >> 1) : 3;
    const rows: P3[][] = [], t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
      t.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
      if (prev) a.copy(prev).addScaledVector(t, -prev.dot(t)).normalize();
      else a.set(Math.abs(t.x) < 0.9 ? 1 : 0, Math.abs(t.x) < 0.9 ? 0 : 1, 0).cross(t).normalize();
      prev = a.clone();
      b.crossVectors(t, a);
      const row: P3[] = [];
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, c = Math.cos(an) * r, s = Math.sin(an) * r;
        row.push([pts[i][0] + a.x * c + b.x * s, pts[i][1] + a.y * c + b.y * s, pts[i][2] + a.z * c + b.z * s]);
      }
      rows.push(row);
    }
    this.grid(rows, m, { flip: true, closed: true, crease: -0.2 });
    if (caps && this.lod < 2) {
      const d = (i: number, j: number): P3 => { t.set(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1], pts[j][2] - pts[i][2]).normalize(); return [t.x, t.y, t.z]; };
      this.cap(rows[0].slice(0, -1), d(1, 0), m);
      this.cap(rows[rows.length - 1].slice(0, -1), d(pts.length - 2, pts.length - 1), m);
    }
    return this;
  }

  lathe(prof: [number, number][], pick: Mat | ((i: number) => Mat), seg = 24, a0 = 0, a1 = Math.PI * 2) {
    const rows: P3[][] = prof.map(([x, r]) => {
      const row: P3[] = [];
      for (let k = 0; k <= seg; k++) { const an = a0 + ((a1 - a0) * k) / seg; row.push([x, Math.cos(an) * r, Math.sin(an) * r]); }
      return row;
    });
    return this.grid(rows, typeof pick === 'function' ? (i) => pick(i) : pick, { flip: true, closed: a1 - a0 > 6.28, crease: 0.6 });
  }

  blob(x: number, y: number, z: number, rx: number, ry: number, rz: number, m: Mat, seg = 10) {
    seg = this.lod ? Math.max(5, seg >> 1) : seg;
    const rows: P3[][] = [], R = Math.max(3, seg >> 1);
    for (let i = 0; i <= R; i++) {
      const ph = (i / R) * Math.PI, row: P3[] = [];
      for (let k = 0; k <= seg; k++) { const an = (k / seg) * Math.PI * 2; row.push([x + Math.cos(ph) * rx, y + Math.sin(ph) * Math.cos(an) * ry, z + Math.sin(ph) * Math.sin(an) * rz]); }
      rows.push(row);
    }
    return this.grid(rows, m, { closed: true, crease: -0.5 });
  }

  extrude(prof: [number, number][], x0: number, x1: number, m: Mat, side: Mat = m) {
    const shape = prof.map(([z, y]) => new THREE.Vector2(z, y));
    const cw = THREE.ShapeUtils.isClockWise(shape);
    const tris = THREE.ShapeUtils.triangulateShape(shape, []);
    for (const [x, s] of [[x1, 1], [x0, -1]]) {
      const base = this.count;
      for (const [z, y] of prof) this.vert(x, y, z, s, 0, 0, side);
      for (const [a, b, c] of tris) {
        const A = prof[a], B = prof[b], C = prof[c];
        const nx = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
        if (nx * s > 0) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b);
      }
    }
    for (let i = 0; i < prof.length; i++) {
      const [za, ya] = prof[i], [zb, yb] = prof[(i + 1) % prof.length];
      const A: P3 = [x0, ya, za], B: P3 = [x1, ya, za], C: P3 = [x1, yb, zb], D: P3 = [x0, yb, zb];
      const n = faceN(A, B, C, D), oz = (yb - ya) * (cw ? -1 : 1), oy = -(zb - za) * (cw ? -1 : 1);
      if (n[2] * oz + n[1] * oy >= 0) this.quad(A, B, C, D, m); else this.quad(A, D, C, B, m);
    }
    return this;
  }

  place(o: MeshBuilder, x: number, y: number, z: number, flip: boolean, rig: Rig) {
    const base = this.count, k = flip ? -1 : 1;
    for (let i = 0; i < o.count; i++) {
      this.pos.push(o.pos[i * 3] * k + x, o.pos[i * 3 + 1] + y, o.pos[i * 3 + 2] * k + z);
      this.nrm.push(o.nrm[i * 3] * k, o.nrm[i * 3 + 1], o.nrm[i * 3 + 2] * k);
      this.rigs.push(rig[0], rig[1], rig[2], rig[3]);
    }
    for (const v of o.col) this.col.push(v);
    for (const v of o.surf) this.surf.push(v);
    for (const v of o.uv) this.uv.push(v);
    for (const i of o.idx) this.idx.push(i + base);
    return this;
  }

  append(o: MeshBuilder) {
    const base = this.count;
    for (const v of o.pos) this.pos.push(v);
    for (const v of o.nrm) this.nrm.push(v);
    for (const v of o.col) this.col.push(v);
    for (const v of o.surf) this.surf.push(v);
    for (const v of o.uv) this.uv.push(v);
    for (const v of o.rigs) this.rigs.push(v);
    for (const i of o.idx) this.idx.push(i + base);
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry(), n = this.count, S = 19, buf = new Float32Array(n * S);
    for (let i = 0; i < n; i++) {
      const o = i * S;
      for (let k = 0; k < 3; k++) { buf[o + k] = this.pos[i * 3 + k]; buf[o + 3 + k] = this.nrm[i * 3 + k]; buf[o + 6 + k] = this.col[i * 3 + k]; }
      for (let k = 0; k < 4; k++) { buf[o + 9 + k] = this.surf[i * 4 + k]; buf[o + 15 + k] = this.rigs[i * 4 + k]; }
      buf[o + 13] = this.uv[i * 2]; buf[o + 14] = this.uv[i * 2 + 1];
    }
    return vehicleGeometry(buf, this.idx.some((i) => i >= 65535) ? Uint32Array.from(this.idx) : Uint16Array.from(this.idx));
  }
}

export function vehicleGeometry(buf: Float32Array, idx: Uint16Array | Uint32Array, known?: ArrayLike<number> | null) {
  const g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(buf, 19);
  markVertices(ib);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3));
  g.setAttribute('vcol', new THREE.InterleavedBufferAttribute(ib, 3, 6));
  g.setAttribute('surf', new THREE.InterleavedBufferAttribute(ib, 4, 9));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 13));
  g.setAttribute('rig', new THREE.InterleavedBufferAttribute(ib, 4, 15));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (known) { g.boundingBox = new THREE.Box3(new THREE.Vector3(known[0], known[1], known[2]), new THREE.Vector3(known[3], known[4], known[5])); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(known[6], known[7], known[8]), known[9]); }
  else bound(g, buf);
  g.userData.shared = true;
  return g;
}

function bound(g: THREE.BufferGeometry, b: Float32Array) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let o = 0; o < b.length; o += 19) {
    const x = b[o], y = b[o + 1], z = b[o + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  if (!b.length || x0 > x1) { g.computeBoundingSphere(); g.computeBoundingBox(); return; }
  const box = (g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1)));
  const s = (g.boundingSphere = new THREE.Sphere()), c = box.getCenter(s.center), cx = c.x, cy = c.y, cz = c.z;
  let most = 0;
  for (let o = 0; o < b.length; o += 19) {
    const dx = cx - b[o], dy = cy - b[o + 1], dz = cz - b[o + 2], d = dx * dx + dy * dy + dz * dz;
    if (d > most) most = d;
  }
  s.radius = Math.sqrt(most);
}

export function faceN(a: P3, b: P3, c: P3, d: P3): P3 {
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
  let l = Math.hypot(x, y, z);
  if (l < 1e-12) {
    const px = b[0] - a[0], py = b[1] - a[1], pz = b[2] - a[2];
    x = py * uz - pz * uy; y = pz * ux - px * uz; z = px * uy - py * ux; l = Math.hypot(x, y, z) || 1;
  }
  return [x / l, y / l, z / l];
}

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s));

export function curve(keys: [number, number][]) {
  const n = keys.length, d: number[] = [], t: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  t.push(d[0]);
  for (let i = 1; i < n - 1; i++) t.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  t.push(d[n - 2]);
  return (x: number) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (keys[i + 1][0] < x) i++;
    const h = keys[i + 1][0] - keys[i][0], u = (x - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * keys[i][1] + (u3 - 2 * u2 + u) * h * t[i] + (-2 * u3 + 3 * u2) * keys[i + 1][1] + (u3 - u2) * h * t[i + 1];
  };
}
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
