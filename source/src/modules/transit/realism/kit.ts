import * as THREE from 'three/webgpu';

export type V3 = [number, number, number];
export type V2 = [number, number];

export const PAINT = 0, METAL = 1, PERF = 2, HOLES = 3, WOOD = 4, MATTE = 5, LAMP = 6;

export interface Surf { c: string; r: number; m: number; k: number }
export const surf = (c: string, r = 0.45, m = 0, k = PAINT): Surf => ({ c, r, m, k });

export type Lod = 0 | 1 | 2;

const lin = new Map<string, V3>();
function linear(c: string): V3 {
  let v = lin.get(c);
  if (!v) { const t = new THREE.Color(c); lin.set(c, (v = [t.r, t.g, t.b])); }
  return v;
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export interface Shape { pos: Float32Array; nor: Float32Array; uv: Float32Array; col: Uint8Array; surf: Uint8Array; extra: Uint8Array; idx: Uint32Array }

const fixed = (k: number) => k === HOLES;

export const HEIGHT = 4;

export class Kit {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; srf: number[] = []; ext: number[] = []; idx: number[] = [];
  lod: Lod;
  occlude: ((x: number, y: number, z: number, ny: number) => number) | null = null;
  dirt = 1;
  private c: V3 = [1, 1, 1]; private r = 0.5; private m = 0; private k = 0;
  private M = new THREE.Matrix4(); private stack: THREE.Matrix4[] = [];
  private shift = 0;
  private shade = 1;
  private wear = 0;

  constructor(lod: Lod = 0) { this.lod = lod; }

  get near() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  get count() { return this.pos.length / 3; }

  use(s: Surf, shade = 1) { this.c = linear(s.c); this.r = s.r; this.m = s.m; this.k = s.k; this.shade = shade; return this; }
  seg(n: number) { return this.lod === 0 ? n : this.lod === 1 ? Math.max(6, Math.round(n / 2.5)) : Math.max(4, Math.round(n / 5)); }

  at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0) {
    this.stack.push(this.M.clone());
    this.M.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
    f();
    this.M = this.stack.pop()!;
  }
  vary(n: number) { this.shift = (n * 0.618) % 1 * 7; return this; }
  jitter(n: number, a = 0.08) { this.shade = 1 + (((n * 0.754877) % 1) - 0.5) * 2 * a; this.vary(n); return this; }

  vert(p: V3, n: V3, u: number, v: number) {
    const e = this.M.elements;
    const x = e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], y = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], z = e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14];
    const nx = e[0] * n[0] + e[4] * n[1] + e[8] * n[2], ny = e[1] * n[0] + e[5] * n[1] + e[9] * n[2], nz = e[2] * n[0] + e[6] * n[1] + e[10] * n[2];
    const sh0 = fixed(this.k) ? 0 : this.shift;
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u + sh0, v + sh0 * 0.37);
    const sh = (this.occlude ? this.occlude(x, y, z, ny) : 1), q = (t: number) => Math.round(Math.min(1, Math.max(0, t)) * 255);
    this.col.push(q(Math.sqrt(this.c[0] * this.shade)), q(Math.sqrt(this.c[1] * this.shade)), q(Math.sqrt(this.c[2] * this.shade)), q(sh));
    this.srf.push(q(this.r), q(this.m), this.k * 16, q(this.wear));
    this.ext.push(q((y + 0.5) / HEIGHT), q(this.dirt / 2), 0, 0);
    return this.count - 1;
  }

  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }
  face4(a: number, b: number, c: number, d: number) {
    const P = this.pos, N = this.nor;
    const g = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    const f = cross(sub(g(c), g(a)), sub(g(d), g(b)));
    const n: V3 = [N[a * 3] + N[c * 3], N[a * 3 + 1] + N[c * 3 + 1], N[a * 3 + 2] + N[c * 3 + 2]];
    if (dot(f, n) >= 0) this.idx.push(a, b, c, a, c, d); else this.idx.push(a, c, b, a, d, c);
  }
  grid(rows: V3[][], nors: V3[][], uvs?: V2[][]) {
    const base = this.count, R = rows.length, C = rows[0].length;
    let vv = 0;
    for (let i = 0; i < R; i++) {
      if (i) vv += Math.hypot(...sub(rows[i][0], rows[i - 1][0]));
      let uu = 0;
      for (let j = 0; j < C; j++) {
        if (j) uu += Math.hypot(...sub(rows[i][j], rows[i][j - 1]));
        const t = uvs?.[i][j];
        this.vert(rows[i][j], nors[i][j], t ? t[0] : uu, t ? t[1] : vv);
      }
    }
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) { const a = base + i * C + j; this.face4(a, a + 1, a + C + 1, a + C); }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, bev = 0.006, cut = '') {
    const H: V3 = [w / 2, h / 2, d / 2], C: V3 = [x, y, z], small = Math.min(w, h, d), long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    let r = this.lod === 2 ? 0 : Math.min(bev, small * 0.3);
    if (this.lod === 1 && (small < 0.07 || r < 0.008)) r = 0;
    const steps = (a: number) => (this.lod === 0 && this.occlude && H[a] > 0.6 ? [0] : []);
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      if (cut && cut.includes((s < 0 ? '-' : '+') + 'xyz'[a])) continue;
      let b = (a + 1) % 3, c = (a + 2) % 3;
      if (c === long || (b !== long && H[c] > H[b])) [b, c] = [c, b];
      const list = (k: number): [number, number][] => [...(r ? [[-1, -1] as [number, number]] : []), [-1, 0], ...steps(k).map((q) => [q, 0] as [number, number]), [1, 0], ...(r ? [[1, 1] as [number, number]] : [])];
      const B = list(b), Cc = list(c), base = this.count;
      for (const [ic, oc] of Cc) for (const [ib, ob] of B) {
        const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
        n[a] = s; n[b] = ob; n[c] = oc;
        const nn = norm(n);
        p[a] = s * (H[a] - r); p[b] = ib * (H[b] - r); p[c] = ic * (H[c] - r);
        for (let q = 0; q < 3; q++) p[q] += nn[q] * r;
        this.wear = ob || oc ? 1 : 0;
        this.vert([C[0] + p[0], C[1] + p[1], C[2] + p[2]], nn, p[b], p[c]);
      }
      const W = B.length;
      for (let i = 0; i < Cc.length - 1; i++) for (let j = 0; j < W - 1; j++) { const q = base + i * W + j; this.face4(q, q + 1, q + W + 1, q + W); }
    }
    this.wear = 0;
  }

  span(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bev = 0.006, cut = '') {
    this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), bev, cut);
  }

  lathe(x: number, y: number, z: number, prof: V2[], n = 16, worn = false) {
    const N = this.seg(n), segN: V2[] = [];
    for (let i = 0; i < prof.length - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; segN.push([dy / l, -dr / l]); }
    const ring = (p: V2, nn: V2, v: number) => {
      const base = this.count;
      for (let k = 0; k <= N; k++) {
        const t = (k / N) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        this.vert([x + c * p[0], y + p[1], z + s * p[0]], [c * nn[0], nn[1], s * nn[0]], v, (k / N) * Math.PI * 2 * Math.max(p[0], 0.02));
      }
      return base;
    };
    const smooth = (i: number, own: V2): V2 => {
      if (i <= 0 || i >= segN.length) return own;
      const a = segN[i - 1], b = segN[i];
      if (a[0] * b[0] + a[1] * b[1] < 0.64) return own;
      const m: V2 = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(m[0], m[1]) || 1;
      return [m[0] / l, m[1] / l];
    };
    let v = 0, prev = -1;
    for (let i = 0; i < segN.length; i++) {
      this.wear = worn && Math.max(prof[i][0], prof[i + 1][0]) > 0.1 ? 0.5 : 0;
      const kinked = i > 0 && segN[i - 1][0] * segN[i][0] + segN[i - 1][1] * segN[i][1] < 0.64;
      const a = prev >= 0 && !kinked ? prev : ring(prof[i], smooth(i, segN[i]), v);
      v += Math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1]);
      prev = ring(prof[i + 1], smooth(i + 1, segN[i]), v);
      for (let k = 0; k < N; k++) this.face4(a + k, a + k + 1, prev + k + 1, prev + k);
    }
    this.wear = 0;
  }

  cyl(x: number, y0: number, z: number, r: number, h: number, n = 16, top = true, r1 = r) {
    const bev = this.near && top ? Math.min(0.006, r * 0.2) : 0;
    const p: V2[] = [[r, 0]];
    if (bev) p.push([r1, h - bev], [r1 - bev, h], [0, h]); else { p.push([r1, h]); if (top) p.push([0, h]); }
    this.lathe(x, y0, z, p, n);
  }

  bolt(x: number, y: number, z: number, axis: 'x' | 'y' | 'z', s = 1, r = 0.012) {
    if (!this.near) return;
    const rx = axis === 'z' ? (s * Math.PI) / 2 : axis === 'y' && s < 0 ? Math.PI : 0, rz = axis === 'x' ? (-s * Math.PI) / 2 : 0;
    this.at(x, y, z, () => this.lathe(0, -0.002, 0, [[r, 0], [r * 0.8, r * 0.6], [0, r * 0.9]], 6), 0, rx, rz);
  }

  sweep(path: V3[], sec: V2[], side: V3, opts: { closed?: boolean; caps?: boolean } = {}) {
    const closed = opts.closed ?? true, L = path.length;
    let area = 0;
    for (let i = 0; i < sec.length; i++) { const a = sec[i], b = sec[(i + 1) % sec.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const S = closed && area < 0 ? [...sec].reverse() : sec;
    const E = closed ? S.length : S.length - 1, en: V2[] = [];
    for (let i = 0; i < E; i++) { const a = S[i], b = S[(i + 1) % S.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; en.push([dy / l, -dx / l]); }
    const frames = path.map((_, i) => {
      const t = norm(sub(path[Math.min(L - 1, i + 1)], path[Math.max(0, i - 1)]));
      const X = norm(add(side, t, -dot(side, t))), Y = cross(t, X);
      return { t, X, Y };
    });
    const P = (i: number, q: V2): V3 => { const f = frames[i]; return add(add(path[i], f.X, q[0]), f.Y, q[1]); };
    const Nn = (i: number, q: V2): V3 => { const f = frames[i]; return norm(add(add([0, 0, 0], f.X, q[0]), f.Y, q[1])); };
    const blend = (j: number, own: V2): V2 => {
      const a = closed ? en[(j - 1 + E) % E] : en[j - 1], b = closed ? en[j % E] : en[j];
      if (!a || !b || a[0] * b[0] + a[1] * b[1] < 0.6) return own;
      const m: V2 = [a[0] + b[0], a[1] + b[1]], l = Math.hypot(m[0], m[1]) || 1;
      return [m[0] / l, m[1] / l];
    };
    const along = [0];
    for (let i = 1; i < L; i++) along.push(along[i - 1] + Math.hypot(...sub(path[i], path[i - 1])));
    let around = 0;
    for (let e = 0; e < E; e++) {
      const qa = S[e], qb = S[(e + 1) % S.length], w = Math.hypot(qb[0] - qa[0], qb[1] - qa[1]);
      const na = blend(e, en[e]), nb = blend(e + 1, en[e]), base = this.count;
      for (let i = 0; i < L; i++) { this.vert(P(i, qa), Nn(i, na), along[i], around); this.vert(P(i, qb), Nn(i, nb), along[i], around + w); }
      for (let i = 0; i < L - 1; i++) this.face4(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
      around += w;
    }
    if (closed && opts.caps !== false) for (const [i, s] of [[0, -1], [L - 1, 1]]) this.poly(S.map((q) => P(i, q)), add([0, 0, 0], frames[i].t, s), S);
  }

  tube(path: V3[], r: number, n = 10, side: V3 = [1, 0, 0], caps = true) {
    const t = norm(sub(path[path.length - 1], path[0]));
    if (Math.abs(dot(t, side)) > 0.9) side = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1];
    const N = this.seg(n), rows: V3[][] = [], nors: V3[][] = [], uv: V2[][] = [];
    let along = 0;
    path.forEach((p, i) => {
      if (i) along += Math.hypot(...sub(p, path[i - 1]));
      const T = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])), X = norm(add(side, T, -dot(side, T))), Y = cross(T, X);
      const R: V3[] = [], Q: V3[] = [], U: V2[] = [];
      for (let k = 0; k <= N; k++) { const a = (k / N) * 6.2832, nn = add(add([0, 0, 0], X, Math.cos(a)), Y, Math.sin(a)); R.push(add(p, nn, r)); Q.push(nn); U.push([along, a * r]); }
      rows.push(R); nors.push(Q); uv.push(U);
    });
    this.grid(rows, nors, uv);
    if (caps && !this.far) for (const i of [0, path.length - 1]) {
      const T = i ? norm(sub(path[i], path[i - 1])) : norm(sub(path[0], path[1]));
      this.poly(rows[i].slice(0, N), T);
    }
  }

  poly(pts: V3[], n: V3, flat?: V2[]) {
    const X = norm(Math.abs(n[1]) < 0.9 ? cross([0, 1, 0], n) : cross(n, [0, 0, 1])), Y = cross(n, X);
    const F = flat ?? pts.map((p) => [dot(p, X), dot(p, Y)] as V2);
    const base = this.count;
    pts.forEach((p) => this.vert(p, n, dot(p, X), dot(p, Y)));
    const tris = pts.length <= 4 && !flat ? (pts.length === 3 ? [[0, 1, 2]] : [[0, 1, 2], [0, 2, 3]]) : THREE.ShapeUtils.triangulateShape(F.map((q) => new THREE.Vector2(q[0], q[1])), []);
    for (const [a, b, c] of tris) {
      if (dot(cross(sub(pts[b], pts[a]), sub(pts[c], pts[a])), n) >= 0) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b);
    }
  }

  plate(out: V2[], z0: number, z1: number, front = true, back = true) {
    if (back) this.poly(out.map((q) => [q[0], q[1], z0]), [0, 0, -1], out);
    if (front) this.poly(out.map((q) => [q[0], q[1], z1]), [0, 0, 1], out);
    this.sweep([[0, 0, z0], [0, 0, z1]], out, [1, 0, 0], { caps: false });
  }

  shape(): Shape {
    return { pos: Float32Array.from(this.pos), nor: Float32Array.from(this.nor), uv: Float32Array.from(this.uv), col: Uint8Array.from(this.col), surf: Uint8Array.from(this.srf), extra: Uint8Array.from(this.ext), idx: Uint32Array.from(this.idx) };
  }
}

export function section(w: number, h: number, c = 0, ox = 0, oy = 0): V2[] {
  const a = w / 2, b = h / 2;
  const p: V2[] = c > 0 ? [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]] : [[-a, -b], [a, -b], [a, b], [-a, b]];
  return p.map(([x, y]) => [x + ox, y + oy]);
}

export function bend(pts: V3[], r: number, n = 5): V3[] {
  const out: V3[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const A = sub(pts[i - 1], pts[i]), B = sub(pts[i + 1], pts[i]), k = Math.min(r, Math.hypot(...A) / 2, Math.hypot(...B) / 2);
    const p = add(pts[i], norm(A), k), q = add(pts[i], norm(B), k);
    for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; out.push([0, 1, 2].map((c) => u * u * p[c] + 2 * u * t * pts[i][c] + t * t * q[c]) as V3); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function rounded(w: number, h: number, r: number, n = 4): V2[] {
  if (n < 1 || r <= 0) return section(w, h);
  const out: V2[] = [];
  for (let c = 0; c < 4; c++) {
    const cx = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), cy = (c < 2 ? 1 : -1) * (h / 2 - r);
    for (let i = 0; i <= n; i++) { const t = ((c + i / n) * Math.PI) / 2; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); }
  }
  return out;
}

export class Batch {
  private list: { s: Shape; x: number; y: number; z: number; c: number; sn: number; seed: number; gx: number; gz: number }[] = [];
  private nv = 0; private ni = 0;
  get empty() { return !this.ni; }
  put(s: Shape, x: number, y: number, z: number, dx: number, dz: number, seed = 0, gx = 0, gz = 0) {
    this.list.push({ s, x, y, z, c: dx, sn: dz, seed, gx, gz }); this.nv += s.pos.length / 3; this.ni += s.idx.length;
  }
  build() {
    const nv = this.nv, P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2);
    const C = new Uint8Array(nv * 4), S = new Uint8Array(nv * 4), E = new Uint8Array(nv * 4), I = new Uint32Array(this.ni);
    let o = 0, oi = 0;
    for (const { s, x, y, z, c, sn, seed, gx, gz } of this.list) {
      const p = s.pos, n = s.nor, m = p.length / 3, su = seed * 13.7, sv = seed * 5.3, e8 = Math.round((seed % 1) * 255);
      for (let i = 0; i < m; i++) {
        const a = i * 3, b = (o + i) * 3;
        P[b] = x + p[a] * c - p[a + 2] * sn; P[b + 1] = y + p[a + 1] + gx * p[a] + gz * p[a + 2]; P[b + 2] = z + p[a] * sn + p[a + 2] * c;
        const mx = n[a] - gx * n[a + 1], mz = n[a + 2] - gz * n[a + 1], l = 1 / Math.sqrt(mx * mx + n[a + 1] * n[a + 1] + mz * mz || 1);
        N[b] = (mx * c - mz * sn) * l; N[b + 1] = n[a + 1] * l; N[b + 2] = (mx * sn + mz * c) * l;
        { const f = fixed(s.surf[i * 4 + 2] / 16) ? 0 : 1; U[(o + i) * 2] = s.uv[i * 2] + su * f; U[(o + i) * 2 + 1] = s.uv[i * 2 + 1] + sv * f; }
      }
      C.set(s.col, o * 4); S.set(s.surf, o * 4); E.set(s.extra, o * 4);
      for (let i = 0; i < m; i++) E[(o + i) * 4 + 3] = e8;
      for (let i = 0; i < s.idx.length; i++) I[oi + i] = s.idx[i] + o;
      o += m; oi += s.idx.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true));
    g.setAttribute('pbr', new THREE.BufferAttribute(S, 4, true));
    g.setAttribute('site4', new THREE.BufferAttribute(E, 4, true));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingSphere();
    return g;
  }
}
