import { CELLS, K, cellUv, type SquirrelMesh } from './mesh.ts';
import { B, BONES, EYE, EYE_R, FOOD_AT, FORE, HIND, NOSE, TAIL, TAIL_LEN, TAIL_ROOT, TAIL_SEG, type P3 } from './skeleton.ts';

type V = [number, number, number];
type C4 = [number, number, number, number];
const mmv = (p: P3): V => [p[0] * 1000, p[1] * 1000, p[2] * 1000];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
const madd = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpV = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mx = (p: V, s: number): V => [p[0] * s, p[1], p[2]];

let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const rr = (a: number, b: number) => a + (b - a) * rnd();


const RG = { torso: 0, head: 1, jaw: 2, limb: 3 };
interface Prim { f: (x: number, y: number, z: number) => number; k: number; region: number; bone: number; c: V; R: number; cut?: boolean }

const prims = (minR: number): Prim[] => {
  const out: Prim[] = [];
  const ell = (c: V, r: V, k: number, region: number, bone = -1, pitch = 0, yaw = 0, cut = false) => {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    out.push({ k, region, bone, c, R: Math.max(...r) + k, cut, f: (x, y, z) => {
      const dx = x - c[0], dy = y - c[1], dz = z - c[2];
      const x1 = dx * cy - dz * sy, z1 = dx * sy + dz * cy;
      const y2 = dy * cp - z1 * sp, z2 = dy * sp + z1 * cp;
      const a = x1 / r[0], b = y2 / r[1], d = z2 / r[2];
      const k0 = Math.sqrt(a * a + b * b + d * d), k1 = Math.sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (d / r[2]) ** 2);
      return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(...r);
    } });
  };
  const cone = (a: V, b: V, r0: number, r1: number, k: number, region: number, bone = -1) => {
    r0 = Math.max(r0, minR); r1 = Math.max(r1, minR);
    const ab = sub(b, a), L2 = dot(ab, ab);
    out.push({ k, region, bone, c: lerpV(a, b, 0.5), R: Math.sqrt(L2) / 2 + Math.max(r0, r1) + k, f: (x, y, z) => {
      const dx = x - a[0], dy = y - a[1], dz = z - a[2];
      const t = clamp01((dx * ab[0] + dy * ab[1] + dz * ab[2]) / L2);
      const ex = dx - ab[0] * t, ey = dy - ab[1] * t, ez = dz - ab[2] * t;
      return Math.sqrt(ex * ex + ey * ey + ez * ez) - (r0 + (r1 - r0) * t);
    } });
  };
  const { torso: T, head: H, jaw: J, limb: L } = RG;
  ell([0, 78, 56], [32, 38, 40], 18, T);
  ell([0, 81, 18], [37, 43, 48], 20, T);
  ell([0, 78, -22], [29, 35, 42], 20, T, -1, 0.05);
  cone([0, 82, -46], [0, 97, -86], 28, 22, 14, T, -1);
  ell([0, 74, -64], [19, 18, 26], 12, T, -1, -0.4);
  ell([0, 104, -99], [22, 21.5, 25], 10, H, B.head, 0.05);
  ell([0, 109, -117], [16.5, 14.5, 21], 10, H, B.head, 0.42);
  cone([0, 102, -118], [0, 97, -137], 14.5, 9, 9, H, B.head);
  ell([0, 98.5, -135], [10.5, 9, 9.5], 7, H, B.head);
  cone([0, 90, -102], [0, 88, -132], 10, 4.8, 5, J, B.jaw);
  for (const s of [-1, 1]) {
    ell([s * 10.5, 97, -102], [12.5, 14.5, 16], 9, H, B.head);
    ell([s * 5.5, 94.5, -133], [6.5, 6.5, 9], 5, H, B.head);
    ell([s * 13, 114.5, -110], [5, 3.5, 9], 5, H, B.head);
    const e = mx(mmv(EYE), s);
    ell(e, [EYE_R * 1000 * 0.9, EYE_R * 1000 * 0.8, EYE_R * 1000 * 1.05], 2.5, H, B.head, 0, 0, true);
    const A = s < 0 ? B.armL : B.armR, F = FORE.map((p) => mx(mmv(p), s));
    ell(add(lerpV(F[0], F[1], 0.1), [-s * 3, 8, 2]), [11.5, 21, 16], 11, L, A, 0.3);
    cone(add(F[0], [-s * 2, 0, 0]), F[1], 13, 9.5, 9, L, A);
    cone(F[1], add(F[2], [0, 1, 0]), 10, 5.6, 5, L, A + 1);
    const G = s < 0 ? B.legL : B.legR, Q = HIND.map((p) => mx(mmv(p), s));
    ell(add(lerpV(Q[0], Q[1], 0.3), [-s * 6, 5, 10]), [16, 31, 29], 14, L, G, -0.6);
    cone(Q[0], Q[1], 18, 11.5, 10, L, G);
    cone(Q[1], Q[2], 11, 6, 7, L, G + 1);
    cone(add(lerpV(Q[1], Q[2], 0.1), [-s * 2, 5, 9]), lerpV(Q[1], Q[2], 0.65), 12.5, 7.5, 9, L, G + 1);
    ell(add(lerpV(Q[1], [s * 18, 62, -5], 0.5), [-s * 8, 4, 6]), [9, 16, 22], 12, T, -1, -0.3);
  }
  return [...out.filter((p) => !p.cut), ...out.filter((p) => p.cut)];
};

const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

class Field {
  P: Prim[]; adds: Prim[];
  constructor(minR: number) { this.P = prims(minR); this.adds = this.P.filter((p) => !p.cut); }
  d(x: number, y: number, z: number) {
    let d = 1e3;
    for (const p of this.P) {
      const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], far = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.R;
      if (p.cut) { if (far < 4) d = -smin(-d, p.f(x, y, z), p.k); continue; }
      if (far > d) continue;
      d = smin(d, p.f(x, y, z), p.k);
    }
    return d;
  }
  n(p: V, e = 0.6): V {
    return norm([this.d(p[0] + e, p[1], p[2]) - this.d(p[0] - e, p[1], p[2]), this.d(p[0], p[1] + e, p[2]) - this.d(p[0], p[1] - e, p[2]), this.d(p[0], p[1], p[2] + e) - this.d(p[0], p[1], p[2] - e)]);
  }
}


type W = [number, number][];
interface Vert { p: V; n: V; c: C4; uv: [number, number]; kind: number; frost: number; w: number[] }
const SOLID_UV = cellUv(CELLS.solid, 0.5, 0.5);

const weights = (w: W): number[] => { const a = new Array(BONES).fill(0); for (const [b, v] of w) a[b] += v; return a; };

class Builder {
  v: Vert[] = []; idx: number[] = [];
  vert(p: V, n: V, c: C4, w: number[], kind: number = K.fur, uv: [number, number] = SOLID_UV, frost = 0) {
    this.v.push({ p, n: norm(n), c, uv, kind, frost, w }); return this.v.length - 1;
  }
  tri(a: number, b: number, c: number) {
    const A = this.v[a], f = cross(sub(this.v[b].p, A.p), sub(this.v[c].p, A.p));
    if (dot(f, add(add(A.n, this.v[b].n), this.v[c].n)) < 0) this.idx.push(a, c, b); else this.idx.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  grid(ni: number, nj: number, wrap: boolean, at: (i: number, j: number) => number) {
    const base = this.v.length, cols = nj + (wrap ? 0 : 1);
    for (let i = 0; i <= ni; i++) for (let j = 0; j < cols; j++) at(i, j);
    for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) {
      const j1 = wrap ? (j + 1) % cols : j + 1;
      this.quad(base + i * cols + j, base + i * cols + j1, base + (i + 1) * cols + j1, base + (i + 1) * cols + j);
    }
  }
  out(): SquirrelMesh {
    const n = this.v.length;
    if (n > 65535) throw new Error('too many vertices');
    const m: SquirrelMesh = { count: n, pos: new Float32Array(n * 3), nrm: new Float32Array(n * 3), coat: new Float32Array(n * 4), tex: new Float32Array(n * 4), bones: new Float32Array(n * 4), weights: new Float32Array(n * 4), index: Uint16Array.from(this.idx) };
    this.v.forEach((v, i) => {
      m.pos.set(mul(v.p, 0.001), i * 3); m.nrm.set(v.n, i * 3); m.coat.set(v.c, i * 4); m.tex.set([v.uv[0], v.uv[1], v.kind, v.frost], i * 4);
      const top = v.w.map((w, b) => [w, b]).filter((e) => e[0] > 1e-4).sort((a, b) => b[0] - a[0]).slice(0, 4);
      while (top.length < 4) top.push([0, top[0][1]]);
      const s = top.reduce((a, e) => a + e[0], 0);
      top.forEach(([w, b], k) => { m.bones[i * 4 + k] = b; m.weights[i * 4 + k] = w / s; });
    });
    return m;
  }
}


const SPINE: [number, number][] = [[14, 24], [-26, 24], [-60, 16], [-80, 11]];
function spineWeights(z: number): number[] {
  const a = new Array(BONES).fill(0);
  let carry = 1;
  for (let i = 0; i < SPINE.length; i++) {
    const [jz, hw] = SPINE[i], fwd = ss(jz + hw, jz - hw, z);
    a[i] += carry * (1 - fwd); carry *= fwd;
  }
  a[B.head] += carry;
  return a;
}

const blob = (p: V, c: V, r: V) => { const q = Math.hypot((Math.abs(p[0]) - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]); return 1 - ss(0.45, 1.15, q); };

const AXIS: [number, number, number][] = [[-155, 97, 8], [-135, 97, 13], [-112, 101, 22], [-90, 100, 24], [-66, 88, 26], [-40, 80, 31], [18, 82, 41], [56, 78, 38], [100, 76, 20]];
function axis(z: number): [number, number] {
  for (let i = 1; i < AXIS.length; i++) if (z <= AXIS[i][0]) { const a = AXIS[i - 1], b = AXIS[i], t = clamp01((z - a[0]) / (b[0] - a[0])); return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  return [AXIS[AXIS.length - 1][1], AXIS[AXIS.length - 1][2]];
}

function coatAt(p: V, n: V, limb: number, fore: number): C4 {
  const [x, y, z] = p, ax = Math.abs(x), side = Math.sign(x) || 1;
  const [cy, hd] = axis(z), h = (y - cy) / hd;
  const head = ss(-70, -90, z);
  const edge = lerp(-0.45, -0.15, ss(-30, -65, z)) + lerp(0, -0.5, head);
  let pale = ss(edge + 0.12, edge - 0.14, h) * ss(88, 62, z);
  pale = Math.max(pale, ss(-0.1, -0.7, n[1]) * ss(40, 10, z) * (1 - limb) * ss(28, 12, ax));
  const inner = ss(-0.3, -0.9, n[0] * side - 0.4 * n[2]) * ss(34, 18, ax);
  const low = ss(50, 18, y);
  const outer = ss(0.4, 0.85, limb);
  pale = lerp(pale, inner * ss(12, 28, y) * clamp01(fore * 1.2) * (1 - low * 0.6), outer);
  let warm = 0.1 + 0.32 * blob(p, [0, 124, 10], [26, 22, 80]) + 0.25 * blob(p, [36, 78, 45], [12, 26, 30]);
  warm = Math.max(warm, 0.55 * (1 - ss(0.02, 0.45, Math.abs(h - edge - 0.1))) * (1 - head * 0.6) * (1 - outer * 0.8) * ss(70, 40, z));
  warm = Math.max(warm, limb * (0.15 + 0.5 * low * low + 0.55 * fore * ss(70, 40, y)));
  warm = Math.max(warm, 0.65 * blob(p, [0, 120, -112], [18, 15, 38]));
  warm = Math.max(warm, 0.45 * blob(p, [17, 99, -122], [9, 10, 12]));
  warm = Math.max(warm, 0.6 * blob(p, [8, 95, -134], [8, 6, 9]));
  const frost = 0.3 * blob(p, [0, 92, 90], [36, 30, 22]) + 0.22 * blob(p, [36, 70, 10], [10, 18, 30]) + 0.2 * blob(p, [20, 97, -98], [8, 10, 12]);
  const e = mmv(EYE);
  pale = Math.max(pale, 0.55 * blob(p, add(e, [-1, 0, 1.5]), [10, 10, 14]));
  pale = Math.max(pale, 0.5 * blob(p, [16, 114, -81], [8, 9, 7]));
  pale = Math.max(pale, 0.45 * blob(p, [5, 91, -138], [7, 4, 8]));
  const dark = 0.6 * blob(p, e, [8, 6.8, 8.5]) + 0.45 * blob(p, [0, 91, -139], [7, 1.8, 9]) + 0.2 * blob(p, [0, 102, -144], [5, 5, 5]);
  const speckle = 0.5 + 0.5 * Math.sin(ax * 0.21 + y * 0.13) * Math.sin(z * 0.17 + y * 0.3);
  return [clamp01(pale), clamp01(warm * (0.8 + 0.4 * speckle)), clamp01(dark), frost];
}

function body(b: Builder, F: Field, h: number, smooth: number) {
  const lo: V = [-60, -2, -160], hi: V = [60, 140, 112];
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1, ny = Math.ceil((hi[1] - lo[1]) / h) + 1, nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
  const G = new Float32Array(nx * ny * nz), id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    G[id(i, j, k)] = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1 ? 1 : F.d(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const cell = new Int32Array(nx * ny * nz).fill(-1), pts: V[] = [], tris: number[] = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const g = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) { g[c] = G[id(i + C[c][0], j + C[c][1], k + C[c][2])]; if (g[c] < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    const s: V = [0, 0, 0]; let n = 0;
    for (const [a, c] of E) if ((g[a] < 0) !== (g[c] < 0)) { const t = g[a] / (g[a] - g[c]); for (let q = 0; q < 3; q++) s[q] += lerp(C[a][q], C[c][q], t); n++; }
    cell[id(i, j, k)] = pts.length;
    pts.push([lo[0] + (i + s[0] / n) * h, lo[1] + (j + s[1] / n) * h, lo[2] + (k + s[2] / n) * h]);
  }
  const face = (a: number, c: number, d: number, e: number) => { if (a >= 0 && c >= 0 && d >= 0 && e >= 0) tris.push(a, c, d, a, d, e); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s0 = G[id(i, j, k)] < 0, here = cell[id(i, j, k)];
    if (s0 !== G[id(i + 1, j, k)] < 0) face(here, cell[id(i, j - 1, k)], cell[id(i, j - 1, k - 1)], cell[id(i, j, k - 1)]);
    if (s0 !== G[id(i, j + 1, k)] < 0) face(here, cell[id(i, j, k - 1)], cell[id(i - 1, j, k - 1)], cell[id(i - 1, j, k)]);
    if (s0 !== G[id(i, j, k + 1)] < 0) face(here, cell[id(i - 1, j, k)], cell[id(i - 1, j - 1, k)], cell[id(i, j - 1, k)]);
  }
  const nb: number[][] = pts.map(() => []);
  for (let t = 0; t < tris.length; t += 3) for (let q = 0; q < 3; q++) nb[tris[t + q]].push(tris[t + ((q + 1) % 3)], tris[t + ((q + 2) % 3)]);
  for (let it = 0; it < 3; it++) {
    const next = pts.map((p, i) => { const a: V = [0, 0, 0]; for (const q of nb[i]) { a[0] += pts[q][0]; a[1] += pts[q][1]; a[2] += pts[q][2]; } return nb[i].length ? lerpV(p, mul(a, 1 / nb[i].length), 0.5) : p; });
    next.forEach((p, i) => { const d = F.d(...p), n = F.n(p); pts[i] = madd(p, n, -Math.max(-h, Math.min(h, d))); });
  }
  const R = pts.map((p) => {
    const ds = F.adds.map((q) => q.f(...p)), dmin = Math.min(...ds), w = new Array(BONES).fill(0) as number[];
    const sp = spineWeights(p[2] + (p[1] - 85) * 0.35);
    F.adds.forEach((q, i) => {
      const a = Math.exp(-(ds[i] - dmin) / 5);
      if (a < 0.01) return;
      if (q.bone < 0) for (let c = 0; c <= B.head; c++) w[c] += a * sp[c] * 0.7;
      else if (q.bone === B.legL || q.bone === B.legR || q.bone === B.armL || q.bone === B.armR) {
        const fore = q.bone < B.legL, L = fore ? FORE : HIND, r0 = mmv(L[0]), r1 = mmv(L[1]);
        const ax = sub(r1, r0), u = dot(sub([Math.abs(p[0]), p[1], p[2]], r0), ax) / dot(ax, ax);
        const own = lerp(0.35, 1, ss(-0.4, 0.6, u)) * lerp(0.6, 1, ss(10, 30, Math.abs(p[0])));
        w[q.bone] += a * own;
        w[fore ? B.chest : B.pelvis] += a * (1 - own);
      } else w[q.bone] += a * (q.region === RG.jaw ? 1.4 : 1);
    });
    const s = w.reduce((a, c) => a + c, 0);
    return w.map((c) => c / s);
  });
  let W8 = R;
  for (let it = 0; it < smooth; it++) W8 = W8.map((w, i) => {
    if (!nb[i].length) return w;
    const a = w.map((c) => c * 0.4), f = 0.6 / nb[i].length;
    for (const q of nb[i]) for (let c = 0; c < BONES; c++) a[c] += W8[q][c] * f;
    return a;
  });
  const base = b.v.length;
  pts.forEach((p, i) => {
    const n = F.n(p, Math.max(0.6, h * 0.4)), raw = R[i];
    let limb = 0, fore = 0;
    for (let c = B.armL; c < B.food; c++) { limb += raw[c]; if (c < B.legL) fore += raw[c]; }
    const c = coatAt(p, n, limb, fore);
    let occ = 0;
    for (const [s, wt] of [[5, 0.4], [12, 0.35], [26, 0.25]]) occ += wt * clamp01((s - F.d(...madd(p, n, s))) / s);
    const ao = clamp01(1 - occ * 0.6) * (0.75 + 0.25 * ss(-1, 0.3, n[1]));
    b.vert(p, n, [c[0], c[1], c[2], ao], W8[i], K.fur, SOLID_UV, c[3]);
  });
  for (let t = 0; t < tris.length; t += 3) b.tri(base + tris[t], base + tris[t + 1], base + tris[t + 2]);
  return { tris: tris.length / 3 };
}

interface Ring { p: V; w: number; h: number; c: C4; wt: number[]; frost?: number; shade?: (n: V) => C4 }
function tube(b: Builder, rings: Ring[], seg: number, side: V, kind: number = K.fur, capA = true, capB = true) {
  const frames = rings.map((r, i) => {
    const t = norm(sub(rings[Math.min(rings.length - 1, i + 1)].p, rings[Math.max(0, i - 1)].p));
    const s = norm(madd(side, t, -dot(side, t)));
    return { t, s, u: cross(t, s) };
  });
  const base = b.v.length;
  b.grid(rings.length - 1, seg, true, (i, j) => {
    const r = rings[i], f = frames[i], a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const p = madd(madd(r.p, f.s, ca * r.w), f.u, sa * r.h);
    let n = norm(madd(mul(f.s, ca / Math.max(r.w, 0.3)), f.u, sa / Math.max(r.h, 0.3)));
    if (i === 0 && capA) n = norm(madd(n, f.t, -0.8));
    if (i === rings.length - 1 && capB) n = norm(madd(n, f.t, 0.8));
    return b.vert(p, n, r.shade ? r.shade(n) : r.c, r.wt, kind, SOLID_UV, r.frost ?? 0);
  });
  const cap = (i: number, s: number) => {
    const r = rings[i], f = frames[i], c = b.vert(madd(r.p, f.t, s * Math.min(r.w, r.h) * 0.6), mul(f.t, s), r.c, r.wt, kind, SOLID_UV, r.frost ?? 0);
    for (let j = 0; j < seg; j++) b.tri(c, base + i * seg + j, base + i * seg + ((j + 1) % seg));
  };
  if (capA) cap(0, -1);
  if (capB) cap(rings.length - 1, 1);
}

function ellipsoid(b: Builder, c: V, r: V, seg: number, rows: number, col: C4, w: number[], kind: number, axes: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
  b.grid(rows, seg, true, (i, j) => {
    const th = 0.02 + ((Math.PI - 0.04) * i) / rows, ph = (j / seg) * Math.PI * 2;
    const d: V = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    const tf = (q: V): V => add(add(mul(axes[0], q[0]), mul(axes[1], q[1])), mul(axes[2], q[2]));
    return b.vert(add(c, tf([d[0] * r[0], d[1] * r[1], d[2] * r[2]])), tf([d[0] / r[0], d[1] / r[1], d[2] / r[2]]), col, w, kind);
  });
}

const FOOT: C4 = [0.12, 0.7, 0.12, 0.9], CLAW: C4 = [0.035, 0.025, 0.02, 1];

function feet(b: Builder, lod: number) {
  const seg = [6, 5, 4][lod];
  const shod = (n: V): C4 => [FOOT[0] + 0.1 * ss(0, -1, n[1]), FOOT[1], FOOT[2] + 0.35 * ss(-0.2, -1, n[1]), 0.7 + 0.3 * ss(-1, 0.5, n[1])];
  for (const s of [-1, 1]) for (const fore of [true, false]) {
    const L = (fore ? FORE : HIND).map((p) => mx(mmv(p), s)), bone = fore ? (s < 0 ? B.armL : B.armR) : s < 0 ? B.legL : B.legR;
    const f = weights([[bone + 2, 1]]), mixW = (t: number) => weights([[bone + 2, t], [bone + 1, 1 - t]]);
    const [jx, jy, jz] = L[2], tip = L[3], toes = lod === 0 ? 4 : 0;
    const toeLen = fore ? 9 : 13, end = tip[2] + (toes ? toeLen - 2 : 0), fat = lod === 2 ? 1.3 : 1;
    const ring = (y: number, z: number, w: number, hh: number, wt = f): Ring => ({ p: [jx, y, z], w: w * fat, h: hh * fat, c: FOOT, wt, shade: shod });
    const rings = fore
      ? [ring(jy + 7, jz + 4, 4.2, 4.2, mixW(0.2)), ring(jy + 1, jz + 1, 5, 4.8, mixW(0.6)), ring(4.6, jz - 5, 5.6, 4), ring(3.4, end + 1, 6.2, 3), ring(3, end - 2, 4.5, 2.2)]
      : [ring(jy + 8, jz - 5, 4.8, 4.8, mixW(0.2)), ring(jy + 1, jz + 2, 6, 5.8, mixW(0.6)), ring(7, jz + 1, 6.2, 6, mixW(0.9)), ring(5.2, jz - 12, 6.4, 4.6), ring(4.2, end + 12, 7.2, 3.8), ring(3.4, end + 2, 8, 3), ring(3, end - 2, 6.5, 2.2)];
    tube(b, lod === 2 ? rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1) : rings, seg, [1, 0, 0]);
    for (let t = 0; t < toes; t++) {
      const u = (t / (toes - 1)) * 2 - 1, spread = fore ? 4.4 : 6.2, l = toeLen * (1 - 0.3 * u * u), r = fore ? 1.7 : 2.0;
      const r0: V = [jx + u * spread, 3, end + 3 - (1 - u * u) * 1], r1: V = [jx + u * (spread + 2.6), 2.6, end - l * 0.55], r2: V = [jx + u * (spread + 3.6), 1.8, end - l];
      tube(b, [{ p: r0, w: r * 1.15, h: r * 1.2, c: FOOT, wt: f }, { p: r1, w: r, h: r * 1.05, c: [0.2, 0.6, 0.2, 0.85], wt: f }, { p: r2, w: r * 0.75, h: r * 0.8, c: [0.2, 0.5, 0.3, 0.85], wt: f }], 4, [1, 0, 0], K.fur, false);
      const c1 = add(r2, [u * 0.4, 0.2, -r * 1.3]), c2 = add(r2, [u * 0.6, -1.4, -r * 2.6]);
      tube(b, [{ p: r2, w: r * 0.45, h: r * 0.6, c: CLAW, wt: f }, { p: c1, w: r * 0.35, h: r * 0.45, c: CLAW, wt: f }, { p: c2, w: 0.1, h: 0.1, c: CLAW, wt: f }], 4, [1, 0, 0], K.matte, false, false);
    }
  }
}

function face(b: Builder, lod: number) {
  const H = weights([[B.head, 1]]);
  for (const s of [-1, 1]) {
    const e = mx(mmv(EYE), s), look = norm([s * 0.85, 0.08, -0.5]);
    const u = norm(madd([0, 1, 0], look, -look[1])), f = cross(look, u);
    const r = EYE_R * 1000;
    ellipsoid(b, madd(e, look, -0.4), [r * 1.0, r * 0.92, r * 1.12], [10, 7, 6][lod], [7, 5, 4][lod], [0.012, 0.008, 0.006, 1], H, K.gloss, [look, u, f]);
    const root: V = [s * 13.5, 115, -89];
    const upE = norm([s * 0.32, 1, 0.18]), face0 = norm([s * 0.6, 0, -0.8]), sideE = norm(cross(upE, face0)), outE = norm(cross(sideE, upE));
    const rows = [6, 4, 3][lod], cols = [6, 4, 2][lod], EH = 23, EW = 10.5;
    const at = (i: number, j: number, back: number) => {
      const t = i / rows, a = (j / cols) * 2 - 1;
      const width = EW * (t < 0.4 ? lerp(0.85, 1, t / 0.4) : Math.sqrt(Math.max(0.03, 1 - ((t - 0.4) / 0.6) ** 2.2)));
      const cup = 4 * (1 - a * a) * (1 - t * 0.7);
      const thick = (back ? 1 : 0) * 4 * (1 - t * 0.6) * Math.sqrt(Math.max(0, 1 - a * a)) * (1 - ss(0.85, 1, t));
      return madd(madd(madd(root, upE, t * EH), sideE, a * width), outE, -cup - thick - t * t * 2);
    };
    const wAt = (t: number) => weights([[s < 0 ? B.earL : B.earR, ss(0.05, 0.45, t)], [B.head, 1 - ss(0.05, 0.45, t)]]);
    b.grid(rows, cols, false, (i, j) => {
      const t = i / rows, a = (j / cols) * 2 - 1;
      return b.vert(at(i, j, 0), norm(madd(madd(outE, sideE, -a * 0.4), upE, 0.6)), [0.25 + 0.15 * Math.abs(a), 0.75, 0.3 * (1 - Math.abs(a)) * (1 - t * 0.5), 0.95], wAt(t), K.fur, SOLID_UV, 0.35 * ss(0.6, 1, Math.abs(a)));
    });
    b.grid(rows, cols, false, (i, j) => {
      const t = i / rows, a = (j / cols) * 2 - 1;
      return b.vert(at(i, j, 1), norm(madd(mul(outE, -1), sideE, a * 0.9)), [0.4 * (1 - t) ** 2, 0.8, 0.1 + 0.25 * t, 0.95], wAt(t));
    });
  }
  const N0 = mmv(NOSE);
  ellipsoid(b, add(N0, [0, 1.5, 3]), [4, 3, 2.8], [8, 6, 4][lod], [5, 4, 3][lod], [0.09, 0.045, 0.04, 1], H, K.gloss);
  if (lod === 0) for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const r0: V = [s * 10.5, 93 + (i % 3) * 2.4, -135 + Math.floor(i / 3) * 3 + rr(0, 1.5)], L = rr(24, 38);
      const dir = norm([s, rr(-0.45, 0.3), rr(-0.25, 0.45)]);
      wisp(b, r0, dir, L, 0.28, [0, -0.12, 0.3], [0.06, 0.05, 0.045, 1], H);
    }
    for (let i = 0; i < 2; i++) wisp(b, [s * 13, 118, -116 + i * 2], norm([s * 0.7, 0.7, 0.3 * i - 0.1]), 16, 0.28, [0, -0.1, 0.4], [0.03, 0.025, 0.02, 1], H);
  }
}

function wisp(b: Builder, r0: V, dir: V, L: number, w: number, bend: V, c: C4, wt: number[]) {
  const side = norm(cross(dir, [0, 1, 0.3])), base = b.v.length, n = 3;
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = madd(madd(r0, dir, L * t), bend, L * t * t), hw = w * (1 - t * 0.85);
    b.vert(madd(p, side, -hw), [0, 1, 0], c, wt, K.matte); b.vert(madd(p, side, hw), [0, 1, 0], c, wt, K.matte);
    if (i) b.quad(base + i * 2 - 2, base + i * 2 - 1, base + i * 2 + 1, base + i * 2);
  }
}


const TR = mmv(TAIL_ROOT), TL = TAIL_LEN * 1000, TS = TAIL_SEG * 1000;
function tailW(z: number): number[] {
  const f = (z - TR[2]) / TS - 0.5;
  if (f < 0) { const t = ss(-1.1, 0, f); return weights([[B.pelvis, 1 - t], [B.tail, t]]); }
  const i = Math.min(TAIL - 1, Math.floor(f)), t = f - i;
  return i >= TAIL - 1 ? weights([[B.tail + i, 1]]) : weights([[B.tail + i, 1 - t], [B.tail + i + 1, t]]);
}
function plumeMm(t: number): [number, number] {
  const g = ss(0, 0.3, t), u = clamp01((t - 0.62) / 0.4), e = Math.sqrt(Math.max(0.05, 1 - u * u));
  const w = (13 + 34 * g) * e;
  return [w, w * 0.85];
}

function card(b: Builder, root: V, dir: V, across: V, L: number, Wd: number, segs: number, bend: V, cell: number,
  nAt: (p: V, t: number) => V, cAt: (t: number) => C4, fAt: (t: number) => number, wAt: (p: V, t: number) => number[]) {
  const base = b.v.length, flip = rnd() < 0.5;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, p = madd(madd(root, dir, L * t), bend, L * t * t), wt = wAt(p, t), c = cAt(t), fr = fAt(t);
    const hw = Wd * 0.5 * (i === 0 ? 0.7 : 1);
    for (const s of [-1, 1]) {
      const q = madd(p, across, s * hw), u = (s > 0) !== flip ? 1 : 0;
      b.vert(q, nAt(q, t), c, wt, K.card, cellUv(cell, u, t), fr);
    }
    if (i) b.quad(base + i * 2 - 2, base + i * 2 - 1, base + i * 2 + 1, base + i * 2);
  }
}

function tail(b: Builder, lod: number) {
  const core = [0.68, 0.8, 0.8][lod], n = [12, 8, 7][lod], rings: Ring[] = [];
  const dark = lod === 2 ? 0.1 : 0.2, ao = lod === 2 ? 1 : 0.85;
  rings.push({ p: add(TR, [0, 3, -22]), w: 14, h: 14, c: [0, 0.25, 0.05, 0.8], wt: tailW(TR[2] - 22), frost: 0.25 });
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 0.95, [w, h] = plumeMm(t), z = TR[2] + t * TL, g = ss(0, 0.25, t);
    const k = lerp(0.9, core, g);
    rings.push({ p: [0, TR[1], z], w: Math.max(2, w * k), h: Math.max(1.6, h * k), c: [0, lerp(0.25, 0.4, g), lerp(0.05, dark, g), lerp(0.85, ao, g)], wt: tailW(z), frost: lod === 2 ? 0.25 : lerp(0.25, 0, g) });
  }
  tube(b, rings, [10, 8, 6][lod], [1, 0, 0], K.fur, false, true);
  if (lod === 2) return;
  const count = lod === 0 ? 260 : 100, radial = (p: V): V => norm([p[0], (p[1] - TR[1]) * 1.2, (p[2] - (TR[2] + TL * 0.5)) * 0.1]);
  for (let i = 0; i < count; i++) {
    const t = Math.pow(rnd(), 0.9) * 0.93, [w, h] = plumeMm(t);
    const a = i * 2.39996 + rr(-0.3, 0.3), ca = Math.cos(a), sa = Math.sin(a);
    const z = TR[2] + t * TL - 6, depth = rr(0.2, 0.6);
    const root: V = [ca * w * depth, TR[1] + sa * h * depth, z];
    const outer = i % 3 !== 0, g = ss(0, 0.3, t);
    const L = (lod === 0 ? rr(36, 56) : rr(42, 60)) * lerp(0.55, 1, g);
    const reach = outer ? rr(0.95, 1.18) : rr(0.7, 0.95);
    const tipT = clamp01(t + (L * 0.7) / TL), [w2, h2] = plumeMm(Math.min(tipT, 0.92));
    const endK = 1 + 0.8 * ss(0.75, 1, tipT);
    const tip: V = [ca * w2 * reach * endK, TR[1] + sa * h2 * reach * endK, z + L * 0.8];
    const d = sub(tip, root), dl = len(d), dir = norm(d), roll = rr(-1.2, 1.2);
    const a0 = norm(cross(dir, [ca, sa, 0]));
    const across = norm(add(mul(a0, Math.cos(roll)), mul(norm(cross(dir, a0)), Math.sin(roll))));
    const Wd = (lod === 0 ? rr(22, 30) : rr(30, 40)) * lerp(0.7, 1, g);
    const cell = [CELLS.tail, CELLS.tail2, CELLS.tail3][i % 3];
    const fr = outer ? rr(0.85, 1) * ss(0.0, 0.25, t) : 0.4;
    card(b, root, dir, across, dl, Wd, 2, [0, 0, 0.1], cell,
      (p) => radial(p),
      (q) => [0, lerp(0.45, 0.25, q), (lod === 0 ? lerp(0.1, 0.4, ss(0.1, 0.6, q)) : 0.15) * lerp(0.3, 1, g), lerp(0.85, 1, q)],
      (q) => fr * ss(0.35, 0.95, q),
      (p) => tailW(p[2]));
  }
}

function coatCards(b: Builder, body0: { tris: number }, count: number, scale: number, segs: number) {
  const acc: number[] = []; let total = 0;
  for (let t = 0; t < body0.tris; t++) {
    const [p, q, r] = [0, 1, 2].map((k) => b.v[b.idx[t * 3 + k]].p);
    total += len(cross(sub(q, p), sub(r, p))) / 2; acc.push(total);
  }
  let made = 0;
  for (let tries = 0; made < count && tries < count * 4; tries++) {
    const pick = rnd() * total; let lo = 0, hi = acc.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (acc[m] < pick) lo = m + 1; else hi = m; }
    const V3s = [0, 1, 2].map((k) => b.v[b.idx[lo * 3 + k]]);
    let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const mix3 = (f: (q: Vert) => V): V => add(add(mul(f(V3s[0]), 1 - u - v), mul(f(V3s[1]), u)), mul(f(V3s[2]), v));
    const p = mix3((q) => q.p), n = norm(mix3((q) => q.n)), src = V3s[u > 0.5 ? 1 : v > 0.5 ? 2 : 0];
    const c = [0, 1, 2, 3].map((k) => V3s[0].c[k] * (1 - u - v) + V3s[1].c[k] * u + V3s[2].c[k] * v) as C4;
    const de = len(sub([Math.abs(p[0]), p[1], p[2]], mmv(EYE)));
    if (de < 11 || p[2] < -130 || p[1] < 14 || src.w[B.jaw] > 0.5) continue;
    let limb = 0; for (let k = B.armL; k < B.food; k++) limb += src.w[k];
    const head = src.w[B.head], lower = src.w[B.armL + 1] + src.w[B.armR + 1] + 0.6 * (src.w[B.legL + 1] + src.w[B.legR + 1]);
    if ((lower > 0.7 && rnd() < 0.5) || (n[1] < -0.5 && rnd() < 0.6) || (head > 0.5 && rnd() < 0.4)) continue;
    const flow: V = norm(add(add([0, -0.25, 1], [0, -1.6 * Math.max(lower, limb * ss(80, 40, p[1])), 0]), [0, -0.5 * head, 0]));
    let along = madd(flow, n, -dot(flow, n));
    if (len(along) < 0.2) along = madd([0, -1, 0.01], n, n[1]);
    along = norm(add(norm(along), [rr(-0.2, 0.2), rr(-0.2, 0.2), rr(-0.2, 0.2)]));
    const L = (lerp(11, 4.5, head) * lerp(1, 0.65, clamp01(lower))) * rr(0.8, 1.25) * scale * lerp(1, 1.25, ss(40, 90, p[2]));
    const lift = rr(0.22, 0.38);
    const dir = norm(add(along, mul(n, lift)));
    const across0 = norm(cross(n, along)), roll = rr(-0.45, 0.45), across = norm(add(mul(across0, Math.cos(roll)), mul(n, Math.sin(roll))));
    const j = rr(0.95, 1.04);
    card(b, madd(p, n, -1), dir, across, L, L * 1.05, segs, mul(n, -0.18), rnd() < 0.5 ? CELLS.clump : CELLS.clump2,
      () => n, (s) => [c[0], c[1], c[2], Math.min(1, c[3] * (0.96 + 0.06 * s) * j)], (s) => Math.min(1, src.frost + 0.12 * s), () => src.w);
    made++;
  }
}

function acorn(b: Builder, lod: number) {
  const c = mmv(FOOD_AT), w = weights([[B.food, 1]]), seg = [9, 7, 5][lod];
  const nut: C4 = [0.30, 0.13, 0.035, 1], cap: C4 = [0.16, 0.11, 0.06, 1];
  const R = (dz: number, r: number, col: C4): Ring => ({ p: add(c, [0, 0, dz]), w: r, h: r, c: col, wt: w });
  tube(b, [R(-13, 0.8, nut), R(-10, 4, nut), R(-5, 7, nut), R(0, 8, nut), R(5, 7.6, nut)], seg, [1, 0, 0], K.matte, false, true);
  tube(b, [R(1, 8.6, cap), R(3, 9.3, cap), R(7, 8.6, cap), R(10.5, 5.5, cap), R(12, 1.5, cap), R(15, 1.2, cap)], seg, [1, 0, 0], K.matte, true, true);
}

export function sculpt(lod: number): SquirrelMesh {
  seed = 11 + lod;
  const b = new Builder(), h = [5.2, 10, 16][lod];
  const F = new Field([3.5, 7, 11][lod]);
  const body0 = body(b, F, h, [6, 3, 1][lod]);
  feet(b, lod);
  face(b, lod);
  acorn(b, lod);
  if (lod < 2) coatCards(b, body0, lod === 0 ? 500 : 80, lod === 0 ? 1.3 : 1.7, 1);
  tail(b, lod);
  return b.out();
}
