
import { catenary, type V } from '../../infra/kit.ts';
import type { Mesh } from '../../mesh.ts';
import { clamp, hash2, lerp, noise, smooth } from '../../util.ts';
import { FINISH, surface, type Channel, type Creek, type Finish, type Kit, type Segment, type V3, type XZ } from '../kit/index.ts';


type P2 = [number, number];
type RGB = [number, number, number];

const grey = (k: number): RGB => [k, k, k];
const mulc = (a: RGB, b: RGB | number): RGB => (typeof b === 'number' ? [a[0] * b, a[1] * b, a[2] * b] : [a[0] * b[0], a[1] * b[1], a[2] * b[2]]);
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const UP: V = [0, 1, 0], DOWN: V = [0, -1, 0];

class Edge {
  p: P2[]; s: number[]; n: P2[]; len: number; flip: number;
  constructor(p: P2[], toward: P2) {
    this.p = p; this.s = [0];
    for (let i = 1; i < p.length; i++) this.s.push(this.s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    this.len = this.s[p.length - 1];
    const d = p.slice(1).map((q, i): P2 => { const l = this.s[i + 1] - this.s[i] || 1; return [(q[0] - p[i][0]) / l, (q[1] - p[i][1]) / l]; });
    this.flip = -d[0][1] * (toward[0] - p[0][0]) + d[0][0] * (toward[1] - p[0][1]) >= 0 ? 1 : -1;
    this.n = p.map((_, i) => {
      const a = d[Math.max(0, i - 1)], b = d[Math.min(d.length - 1, i)];
      const nx = -(a[1] + b[1]) * this.flip, nz = (a[0] + b[0]) * this.flip, l = Math.hypot(nx, nz) || 1;
      const m = 1 / Math.max(0.6, ((nx / l) * -a[1] + (nz / l) * a[0]) * this.flip);
      return [(nx / l) * m, (nz / l) * m];
    });
  }
  seg(u: number) {
    let lo = 0, hi = this.p.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.s[m] <= u) lo = m; else hi = m - 1; }
    return lo;
  }
  at(u: number): [number, number, number, number] {
    const i = this.seg(u), t = (u - this.s[i]) / (this.s[i + 1] - this.s[i] || 1), a = this.p[i], b = this.p[i + 1], m = this.n[i], q = this.n[i + 1];
    const c = clamp(t, 0, 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, m[0] + (q[0] - m[0]) * c, m[1] + (q[1] - m[1]) * c];
  }
  P(u: number, o: number, y: number): V { const a = this.at(u); return [a[0] + a[2] * o, y, a[1] + a[3] * o]; }
  XZ(u: number, o: number): P2 { const a = this.at(u); return [a[0] + a[2] * o, a[1] + a[3] * o]; }
  N(u: number, k = 1): V { const a = this.at(u); return [a[2] * k, 0, a[3] * k]; }
  T(u: number, k = 1): V { const i = this.seg(u), l = this.s[i + 1] - this.s[i] || 1; return [((this.p[i + 1][0] - this.p[i][0]) / l) * k, 0, ((this.p[i + 1][1] - this.p[i][1]) / l) * k]; }
  cuts(a: number, b: number, step: number) {
    const n = Math.max(1, Math.ceil((b - a) / step - 1e-6)), out: number[] = [];
    for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
    for (const c of this.s) if (c > a + 0.1 && c < b - 0.1 && !out.some((v) => Math.abs(v - c) < 0.1)) out.push(c);
    return out.sort((x, y) => x - y);
  }
}

function tintAt(k: Kit, i: number, c: RGB) {
  const o = i * 4;
  k.col[o] = Math.min(255, k.c[0] * c[0]); k.col[o + 1] = Math.min(255, k.c[1] * c[1]); k.col[o + 2] = Math.min(255, k.c[2] * c[2]);
}

function quad(k: Kit, p: V[], to: V, c?: RGB[] | RGB) {
  const ux = p[2][0] - p[0][0], uy = p[2][1] - p[0][1], uz = p[2][2] - p[0][2], vx = p[3][0] - p[1][0], vy = p[3][1] - p[1][1], vz = p[3][2] - p[1][2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = Math.hypot(nx, ny, nz);
  if (l < 1e-10) return;
  nx /= l; ny /= l; nz /= l;
  const flip = nx * to[0] + ny * to[1] + nz * to[2] < 0;
  if (flip) { nx = -nx; ny = -ny; nz = -nz; }
  const flat = Math.abs(ny) > 0.8, tl = Math.hypot(nx, nz) || 1;
  const tx = flat ? 1 : nz / tl, tz = flat ? 0 : -nx / tl;
  const sx = flat ? 0 : ny * tz, sy = flat ? 0 : nz * tx - nx * tz, sz = flat ? -1 : -ny * tx;
  const i0 = k.n;
  for (let i = 0; i < 4; i++) {
    const q = p[i];
    k.v(q[0], q[1], q[2], nx, ny, nz, q[0] * tx + q[2] * tz, q[0] * sx + q[1] * sy + q[2] * sz);
    if (c) tintAt(k, i0 + i, (typeof c[0] === 'number' ? c : c[i]) as RGB);
  }
  if (flip) k.idx.push(i0, i0 + 3, i0 + 2, i0, i0 + 2, i0 + 1); else k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

function strip(k: Kit, a: P2, b: P2, ys: number[], to: V, col: (j: number, side: number) => RGB, su = 1, sv = 1) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  if (l < 1e-6) return;
  let nx = -dz / l, nz = dx / l;
  if (nx * to[0] + nz * to[2] < 0) { nx = -nx; nz = -nz; }
  const i0 = k.n, m = ys.length;
  for (let s = 0; s < 2; s++) {
    const q = s ? b : a, u = (q[0] * nz - q[1] * nx) * su;
    for (let j = 0; j < m; j++) tintAt(k, k.v(q[0], ys[j], q[1], nx, 0, nz, u, ys[j] * sv), col(j, s));
  }
  const flip = -dz * nx + dx * nz < 0;
  for (let j = 0; j < m - 1; j++) {
    const i = i0 + j;
    if (flip) k.idx.push(i, i + m + 1, i + m, i, i + 1, i + m + 1); else k.idx.push(i, i + m, i + m + 1, i, i + m + 1, i + 1);
  }
}

function slab(k: Kit, r: Edge, u0: number, u1: number, o0: number, o1: number, y0: number, y1: number, skip = 'b', c?: RGB, c0?: RGB) {
  const um = (u0 + u1) / 2, A = r.XZ(u0, o1), B = r.XZ(u1, o1), C = r.XZ(u1, o0), D = r.XZ(u0, o0);
  const lo = (q: P2): V => [q[0], y0, q[1]], hi = (q: P2): V => [q[0], y1, q[1]];
  const side = c ? [c0 ?? c, c0 ?? c, c, c] : undefined;
  if (!skip.includes('f')) quad(k, [lo(A), lo(B), hi(B), hi(A)], r.N(um), side);
  if (!skip.includes('b')) quad(k, [lo(D), lo(C), hi(C), hi(D)], r.N(um, -1), side);
  if (!skip.includes('l')) quad(k, [lo(D), lo(A), hi(A), hi(D)], r.T(u0, -1), side);
  if (!skip.includes('r')) quad(k, [lo(B), lo(C), hi(C), hi(B)], r.T(u1), side);
  if (!skip.includes('t')) quad(k, [hi(A), hi(B), hi(C), hi(D)], UP, c);
  if (!skip.includes('d')) quad(k, [lo(A), lo(B), lo(C), lo(D)], DOWN, c ? mulc(c0 ?? c, 0.6) : grey(0.6));
}

function mould(k: Kit, r: Edge, us: number[], y: (u: number) => number, sec: number[][], col?: (u: number, j: number) => RGB, off?: (u: number) => number) {
  const F = us.map((u) => ({ a: r.at(u), y: y(u), o: off ? off(u) : 0 }));
  let around = 0;
  for (let j = 0; j < sec.length - 1; j++) {
    const [o0, h0, s0 = 1] = sec[j], [o1, h1, s1 = 1] = sec[j + 1], dO = o1 - o0, dH = h1 - h0, l = Math.hypot(dO, dH);
    if (l < 1e-6) continue;
    const no = dH / l, nh = -dO / l, i0 = k.n;
    F.forEach((f, i) => {
      const c = col ? col(us[i], j) : grey(1), [x, z, nx, nz] = f.a;
      tintAt(k, k.v(x + nx * (o0 + f.o), f.y + h0, z + nz * (o0 + f.o), nx * no, nh, nz * no, us[i], around), mulc(c, s0));
      tintAt(k, k.v(x + nx * (o1 + f.o), f.y + h1, z + nz * (o1 + f.o), nx * no, nh, nz * no, us[i], around + l), mulc(c, s1));
    });
    for (let i = 0; i < us.length - 1; i++) {
      const a = i0 + i * 2, p = k.pos, g = (v: number) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
      const A = g(a), B = g(a + 2), C = g(a + 1);
      const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const cx = e[1] * f[2] - e[2] * f[1], cy = e[2] * f[0] - e[0] * f[2], cz = e[0] * f[1] - e[1] * f[0];
      if (cx * F[i].a[2] * no + cy * nh + cz * F[i].a[3] * no >= 0) k.idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
      else k.idx.push(a, a + 3, a + 2, a, a + 1, a + 3);
    }
    around += l;
  }
}

function damp(h: number, u: number, seed: number): RGB {
  const tide = 0.35 + 0.35 * noise(u / 3.1, 0.5, seed) + 0.12 * noise(u / 0.7, 2.5, seed);
  const wet = 1 - smooth(tide * 0.35, tide, h);
  return mixc([1, 1, 1], [0.42, 0.44, 0.36], wet);
}

function face(k: Kit, r: Edge, u0: number, u1: number, o: number, y0: number, y1: number, step: number, col: (u: number, y: number) => RGB, rows?: number[]) {
  const us = r.cuts(u0, u1, step), n = Math.max(1, Math.ceil((y1 - y0) / step));
  const Y = rows ?? Array.from({ length: n + 1 }, (_, j) => y0 + ((y1 - y0) * j) / n);
  for (let i = 0; i < us.length - 1; i++) strip(k, r.XZ(us[i], o), r.XZ(us[i + 1], o), Y, r.N((us[i] + us[i + 1]) / 2), (j, s) => col(us[i + s], Y[j]));
}

function aged(u: number, y: number, water: number, top: number, seed: number): RGB {
  const m = 0.86 + 0.24 * noise(u / 2.2, y / 1.6, seed) + 0.1 * (noise(u / 0.6, y / 0.6, seed + 1) - 0.5);
  const run = smooth(0.55, 0.8, noise(u / 0.9, 4, seed + 2)) * (1 - smooth(0, 1.2 + noise(u / 1.7, 8, seed), top - y));
  const c = mulc(mixc([1, 1, 1], [0.72, 0.68, 0.62], run), m);
  return mulc(c, damp(y - water, u, seed + 3));
}

function barrel(k: Kit, r: Edge, u0: number, u1: number, o: number, bed: number, water: number, crown: number, depth: number, detail: boolean) {
  k.paint('concrete', 0xd8d4cc, 1, 0.6);
  const n = detail ? 5 : 2, lit = (t: number) => 0.55 * Math.pow(1 - t, 2.2) + 0.06;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, a = o - depth * t0, b = o - depth * t1, ca = grey(lit(t0)), cb = grey(lit(t1));
    const wa = mulc(ca, 0.6), wb = mulc(cb, 0.6), mid = water + 0.5;
    for (const [u, s] of [[u0, 1], [u1, -1]]) {
      quad(k, [r.P(u, a, bed), r.P(u, b, bed), r.P(u, b, mid), r.P(u, a, mid)], r.T(u, s), [wa, wb, cb, ca]);
      quad(k, [r.P(u, a, mid), r.P(u, b, mid), r.P(u, b, crown), r.P(u, a, crown)], r.T(u, s), [ca, cb, mulc(cb, 0.8), mulc(ca, 0.8)]);
    }
    quad(k, [r.P(u0, a, crown), r.P(u1, a, crown), r.P(u1, b, crown), r.P(u0, b, crown)], DOWN, [mulc(ca, 0.7), mulc(ca, 0.7), mulc(cb, 0.7), mulc(cb, 0.7)]);
    quad(k, [r.P(u0, a, bed), r.P(u1, a, bed), r.P(u1, b, bed), r.P(u0, b, bed)], UP, [wa, wa, wb, wb]);
  }
  k.paint('matte', 0x0c0c0b, 1, 0);
  const e = o - depth;
  quad(k, [r.P(u0, e, bed), r.P(u1, e, bed), r.P(u1, e, crown), r.P(u0, e, crown)], r.N((u0 + u1) / 2));
}

function sampled(len: number, step: number, f: (u: number) => number, blur = 0) {
  const n = Math.max(1, Math.ceil(len / step));
  let v = Array.from({ length: n + 1 }, (_, i) => f((len * i) / n));
  for (let b = 0; b < blur; b++) v = v.map((x, i) => (v[Math.max(0, i - 1)] + 2 * x + v[Math.min(n, i + 1)]) / 4);
  return (u: number) => { const t = clamp(u / len, 0, 1) * n, i = Math.min(n - 1, Math.floor(t)); return v[i] + (v[i + 1] - v[i]) * (t - i); };
}

function sheet(m: Mesh, g: V[][], shade?: (i: number, j: number) => RGB) {
  const R = g.length, C = g[0].length, i0 = m.n, c0 = m.c;
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
    const a = g[Math.max(0, i - 1)][j], b = g[Math.min(R - 1, i + 1)][j], c = g[i][Math.max(0, j - 1)], d = g[i][Math.min(C - 1, j + 1)];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
    nx /= l; ny /= l; nz /= l;
    if (shade) { const s = shade(i, j); m.c = [Math.min(255, c0[0] * s[0]), Math.min(255, c0[1] * s[1]), Math.min(255, c0[2] * s[2])]; }
    const p = g[i][j];
    m.v(p[0], p[1], p[2], nx, ny, nz, p[0], p[2]);
  }
  m.c = c0;
  for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) { const a = i0 + i * C + j; m.up(a, a + C, a + C + 1); m.up(a, a + C + 1, a + 1); }
}

function soupOf(g: V[][]) {
  const pos: number[] = [], idx: number[] = [], C = g[0].length;
  for (const row of g) for (const p of row) pos.push(p[0], p[1], p[2]);
  for (let i = 0; i + 1 < g.length; i++) for (let j = 0; j + 1 < C; j++) { const a = i * C + j; idx.push(a, a + C, a + C + 1, a, a + C + 1, a + 1); }
  return { pos, idx };
}
const v3 = (p: V): V3 => [p[0], p[1], p[2]];

function rimOf(g: V[][]): P2[] {
  const C = g[0].length, out: V[] = [...g.map((r) => r[0]), ...g[g.length - 1].slice(1, C - 1), ...g.map((r) => r[C - 1]).reverse(), ...g[0].slice(1, C - 1).reverse()];
  return out.map((p): P2 => [p[0], p[2]]);
}

function lay(c: Creek, g: V[][], f: Finish, o: { shade?: (i: number, j: number) => RGB; trees?: boolean; lip?: Finish | false; key?: string; edge?: Finish } = {}) {
  const s = soupOf(g), C = g[0].length;
  const at = c.reshape({ ring: rimOf(g), pos: s.pos, idx: s.idx, finish: null, edge: o.edge ?? null, trees: o.trees ?? true, key: o.key ?? f.ground ?? 'concrete' });
  const per = 8;
  for (let i0 = 0; i0 < g.length - 1; i0 += per) {
    const part = g.slice(i0, i0 + per + 1), m = part[part.length >> 1][C >> 1];
    c.draw(m[0], m[1], (k) => {
      const mesh = surface(k, f, m[0], m[2]);
      const pick = k.lod && part.length > 3 ? part.map((_, i) => i).filter((i) => i % 3 === 0 || i === part.length - 1) : part.map((_, i) => i);
      const cols = k.lod && C > 3 ? [0, C >> 1, C - 1] : part[0].map((_, j) => j);
      sheet(mesh, pick.map((i) => cols.map((j) => part[i][j])), o.shade && ((i, j) => o.shade!(i0 + pick[i], cols[j])));
      if (o.lip !== false && !k.lod) {
        const edge = o.lip ? surface(k, o.lip, m[0], m[2]) : mesh;
        const lip = pick.map((i): V[] => {
          const a = part[i][C - 2], b = part[i][C - 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l;
          const p = (d: number, up: number): V => { const x = b[0] + dx * d, z = b[2] + dz * d; return [x, c.grade(x, z) + up, z]; };
          return [b, p(0.3, 0.025), p(0.6, -0.06)];
        });
        sheet(edge, lip);
      }
    });
  }
  return at;
}

function steps(c: Creek, r: Edge, u: number, dir: number, top: number, bed: number, back = 0.5, wide = 1.05) {
  const n = Math.ceil((top - bed) / 0.2), rise = (top - bed) / n, tread = 0.32, land = 1.6;
  const len = land + n * tread, at = (d: number) => u + dir * d;
  const P = (d: number, off: number, y: number) => r.P(at(d), off, y);
  const h = (d: number) => clamp(top - ((d - land + tread / 2) / tread) * rise, bed, top);
  const g: V[][] = [0, land - tread / 2, len - tread / 2, len].map((d) => [P(d, -back, h(d)), P(d, wide, h(d))]);
  const s = soupOf(g);
  c.reshape({ ring: rimOf(g), pos: s.pos, idx: s.idx, finish: null, edge: null, trees: false, key: 'concrete' });
  const m = P(len / 2, wide, 0), lo = bed - 0.3;
  c.draw(m[0], m[2], (k) => {
    const K = k.mid.paint('concrete', 0xd8d2c6, 0.95, 0.6), to = r.N(u), fwd = r.T(u, dir), aft = r.T(u, -dir);
    const col = (d: number, y: number) => aged(at(d), y, bed + 0.3, top, 57);
    const side = (d0: number, d1: number, y0: number, y1: number) => quad(K, [P(d0, wide, lo), P(d1, wide, lo), P(d1, wide, y1), P(d0, wide, y0)], to, [col(d0, lo), col(d1, lo), col(d1, y1), col(d0, y0)]);
    quad(K, [P(0, -back, lo), P(0, wide, lo), P(0, wide, top), P(0, -back, top)], aft, [col(0, lo), col(0, lo), col(0, top), col(0, top)]);
    quad(K, [P(0, -back, top), P(land, -back, top), P(land, wide, top), P(0, wide, top)], UP, grey(0.95));
    side(0, land, top, top);
    if (k.lod) {
      quad(K, [P(land, -back, top), P(len, -back, bed), P(len, wide, bed), P(land, wide, top)], UP, grey(0.85));
      side(land, len, top, bed);
      return;
    }
    for (let i = 0; i < n; i++) {
      const d = land + i * tread, y = top - i * rise, yb = i === n - 1 ? lo : y - rise, tone = 0.88 + 0.18 * hash2(i, 7, 5);
      quad(K, [P(d, -back, yb), P(d, wide, yb), P(d, wide, y), P(d, -back, y)], fwd, [mulc(col(d, yb), 0.65), mulc(col(d, yb), 0.65), mulc(col(d, y), 0.85), mulc(col(d, y), 0.85)]);
      if (i === n - 1) break;
      quad(K, [P(d, -back, yb), P(d + tread, -back, yb), P(d + tread, wide, yb), P(d, wide, yb)], UP, mulc(col(d, yb), tone));
      side(d, d + tread, yb, yb);
    }
  });
  return { a: Math.min(u, at(len)), b: Math.max(u, at(len)) };
}
function stair(c: Creek, r: Edge, u: number, dir: number, top: number, water: number, rail = 0x8a8e8c) {
  const bed = water - 0.3, n = Math.ceil((top - bed) / 0.2), rise = (top - bed) / n, tread = 0.32, land = 1.6, o1 = 1.05;
  const len = land + n * tread, at = (d: number) => u + dir * d;
  const P = (d: number, off: number, y: number) => r.P(at(d), off, y);
  const h = (d: number) => (d <= land - tread / 2 ? top : Math.max(bed, top - ((d - land + tread / 2) / tread) * rise));
  const g: V[][] = [0, land - tread / 2, len - tread / 2, len].map((d) => [P(d, -0.3, h(d)), P(d, o1, h(d))]);
  const s = soupOf(g);
  c.reshape({ ring: rimOf(g), pos: s.pos, idx: s.idx, finish: null, edge: null, trees: false, key: 'concrete' });
  const m = P(len / 2, o1, 0);
  c.draw(m[0], m[2], (k) => {
    const K = k.mid.paint('rail_iron', 0xffffff, 1.3, 0);
    const box = (d0: number, d1: number, a: number, b: number, y0: number, y1: number, skip: string, col?: RGB) => slab(K, r, Math.min(at(d0), at(d1)), Math.max(at(d0), at(d1)), a, b, y0, y1, skip, col);
    box(0, land, -0.25, o1, top - 0.06, top, 'b');
    for (const o of [0.14, o1 - 0.03]) K.strut(P(land - 0.1, o, top - 0.12), P(len, o, bed - 0.12), 0.05, 0.24);
    if (k.lod) return;
    for (let i = 1; i < n; i++) {
      const d = land + (i - 1) * tread, y = top - i * rise;
      box(d, d + tread + 0.02, 0.14, o1 - 0.03, y - 0.04, y, 'bf', grey(0.85 + 0.3 * hash2(i, 7, 5)));
    }
    for (const d of [0.15, land - 0.1, land + (len - land) * 0.45]) K.strut(P(d, o1 - 0.06, bed - 0.1), P(d, o1 - 0.06, h(d) - 0.05), 0.08);
    K.paint('painted', rail, 0.7, 0.4);
    const ro = o1 - 0.04, end = len - 2.5 * tread;
    K.pipe([P(0.1, ro, top + 0.92), P(land - tread / 2, ro, top + 0.92), P(end, ro, h(end) + 0.92)], 0.024, 6, true);
    K.pipe([P(0.1, ro, top + 0.48), P(land - tread / 2, ro, top + 0.48), P(end, ro, h(end) + 0.48)], 0.016, 4);
    for (const d of [0.1, land - tread / 2, (land + end) / 2, end]) K.pipe([P(d, ro, h(d) - 0.15), P(d, ro, h(d) + 0.92)], 0.024, 5);
  });
  return { b: at(land), end: at(len) };
}



interface Wall {
  r: Edge; top: (u: number) => number; water: (u: number) => number; seed: number; pitch: number;
  waler: number; tint: number; wear: number;
}

const PILE = 1.1, PILE_D = 0.2, CAP_H = 0.13, CAP_BACK = -PILE_D - 0.07;
const SAGE = 0x8fa48c, IRON = 'rail_iron';

const PROFILE: number[][] = [[0, 1, 1], [0.3, 1, 1], [0.5, 0, 0.62], [0.8, 0, 0.62], [1, 1, 1]];

function pileColour(w: Wall, u: number, y: number, ao: number): RGB {
  const h = y - w.water(u), d = w.top(u) - y, H = h + d;
  const tone = 0.75 + 0.5 * noise(u / 1.3, 1.7, w.seed) + 0.35 * (noise(u / 5, y / 1.2, w.seed + 1) - 0.5);
  const hue = noise(u / 2.3, y / 2, w.seed + 2);
  let c: RGB = mulc(mixc([1.45, 1.08, 0.72], [0.95, 1.05, 0.98], hue), tone * ao);
  c = mulc(c, 0.6 + 0.4 * smooth(0.1, 0.35, d));
  c = mulc(c, 0.7 + 0.3 * smooth(0, 0.6, Math.abs(d - w.waler)));
  const silt = 1 - smooth(H * 0.15, H * (0.45 + 0.15 * noise(u / 4, 3, w.seed + 3)), h);
  c = mixc(c, mulc([1.0, 1.2, 1.2], ao * 0.95), silt * 0.5);
  return mulc(c, damp(h * (H < 1.5 ? 1.8 : 1), u, w.seed + 4));
}

function piles(k: Kit, w: Wall, i0: number, i1: number, detail: boolean) {
  k.paint(IRON, 0xffffff, 1.35, 0);
  const r = w.r, pitch = w.pitch;
  for (let i = i0; i < i1; i++) {
    const u0 = i * pitch, um = u0 + pitch / 2, top = w.top(um), wl = w.water(um), under = top - CAP_H + 0.03, wy = top - w.waler;
    const ys = detail ? [wl - 0.3, wl + 0.1, wl + (wy - wl) * 0.45, wy, under] : [wl - 0.35, wl + Math.min(0.5, (top - wl) * 0.3), under];
    const to = r.N(um);
    for (let j = 0; j < 4; j++) {
      const [f0, d0, s0] = PROFILE[j], [f1, d1, s1] = PROFILE[j + 1];
      const ua = u0 + f0 * pitch, ub = u0 + f1 * pitch, own = 0.9 + 0.2 * hash2(i, j, w.seed);
      strip(k, r.XZ(ua, (d0 - 1) * PILE_D), r.XZ(ub, (d1 - 1) * PILE_D), ys, to, (q, s) => mulc(pileColour(w, s ? ub : ua, ys[q], s ? s1 : s0), own), 1.4, 0.45);
    }
  }
}

function knuckles(k: Kit, w: Wall, i0: number, i1: number) {
  k.paint(IRON, 0xffffff, 1.35, 0);
  for (let i = i0; i < i1; i++) for (const [f, d, s] of [[0.15, 1, 1], [0.65, 0, 0.62]]) {
    const u = (i + f) * w.pitch, o = (d - 1) * PILE_D, wl = w.water(u), top = w.top(u) - CAP_H;
    slab(k, w.r, u - 0.02, u + 0.02, o - 0.005, o + 0.025, wl - 0.1, top, 'btd', pileColour(w, u, (wl + top) / 2, s * 0.8), pileColour(w, u, wl + 0.1, s * 0.8));
  }
}

function capSection(detail: boolean): number[][] {
  const f = 0.05, b = CAP_BACK;
  return detail
    ? [[-PILE_D, -CAP_H, 0.5], [f - 0.015, -CAP_H, 0.6], [f, -CAP_H + 0.015, 0.85], [f, -0.015, 1], [f - 0.015, 0, 1.05], [b + 0.015, 0, 1.05], [b, -0.015, 0.95], [b, -0.35, 0.7]]
    : [[-PILE_D, -CAP_H, 0.6], [f, -CAP_H, 0.8], [f, 0, 1], [b, 0, 1], [b, -0.35, 0.7]];
}

function cap(k: Kit, w: Wall, a: number, b: number, detail: boolean) {
  k.paint('painted', w.tint, 1, w.wear);
  mould(k, w.r, w.r.cuts(a, b, detail ? 4.5 : 8), w.top, capSection(detail), (u) => grey(0.85 + 0.3 * noise(u / 2.5, 7, w.seed)));
}

function capDetail(k: Kit, w: Wall, a: number, b: number, i0: number, i1: number) {
  k.paint(IRON, 0xffffff, 1.2, 0);
  for (let u = Math.ceil((a - 3) / 6.1) * 6.1 + 3; u < b; u += 6.1) {
    if (u < 0.5 || u > w.r.len - 0.5) continue;
    const y = w.top(u);
    slab(k, w.r, u - 0.012, u + 0.012, CAP_BACK + 0.01, 0.056, y - CAP_H, y + 0.004, 'bd', grey(0.6));
  }
  for (let i = i0; i < i1; i++) {
    const u = (i + 0.15) * w.pitch, y = w.top(u) - CAP_H / 2;
    slab(k, w.r, u - 0.02, u + 0.02, 0.045, 0.07, y - 0.02, y + 0.02, 'b', grey(1.1));
  }
}

const CH_D = 0.1, CH_H = 0.1, CH_GAP = 0.05;
function channel(y: number, detail: boolean): number[][] {
  const h = CH_H / 2, t = 0.022;
  return detail
    ? [[-0.01, y - h, 0.45], [CH_D, y - h, 0.6], [CH_D, y - h + t, 1.1], [0.05, y - h + t * 1.5, 0.65], [CH_D, y + h - t, 0.7], [CH_D, y + h, 1.1], [-0.01, y + h, 0.9]]
    : [[-0.01, y - h, 0.5], [CH_D, y - h, 0.8], [CH_D, y + h, 1], [-0.01, y + h, 0.9]];
}

function waler(k: Kit, w: Wall, a: number, b: number, detail: boolean) {
  k.paint(IRON, 0xffe6c8, 1.5, 0);
  const us = w.r.cuts(a, b, 7), off = CH_GAP / 2 + CH_H / 2, y = (u: number) => w.top(u) - w.waler;
  for (const s of [-1, 1]) mould(k, w.r, us, y, channel(s * off, detail), (u) => grey(0.85 + 0.3 * noise(u / 3, s, w.seed + 9)));
  k.paint(IRON, 0xffffff, 0.6, 0);
  mould(k, w.r, us, y, [[0.004, -CH_GAP / 2], [0.004, CH_GAP / 2]]);
}

function anchors(k: Kit, w: Wall, i0: number, i1: number, detail: boolean) {
  const r = w.r, H = CH_GAP / 2 + CH_H;
  for (let i = i0; i < i1; i++) {
    if (i % 2 === 0) continue;
    const u = (i + 0.15) * w.pitch, y = w.top(u) - w.waler;
    k.paint(IRON, 0xffe0d0, 1.6, 0);
    slab(k, r, u - 0.09, u + 0.09, CH_D, CH_D + 0.025, y - H + 0.03, y + H - 0.03, 'b');
    if (!detail) continue;
    k.paint(IRON, 0xffe0d0, 1.4, 0);
    const p1 = r.P(u, CH_D + 0.07, y);
    k.pipe([r.P(u, CH_D + 0.02, y), p1], 0.045, 6, true);
    k.pipe([p1, r.P(u, CH_D + 0.12, y)], 0.02, 5, true);
  }
}


const POST_H = 0.95, POST_R = 0.04, POST_O = -0.12;

function post(k: Kit, p: V) {
  k.paint('painted', SAGE, 1, 0.35);
  k.frame(p[0], p[1], p[2], 0);
  const i0 = k.n;
  k.lathe(0, 0, 0, [[POST_R, -0.01], [POST_R, POST_H - 0.02], [0, POST_H + 0.015]], 6);
  for (let i = i0; i < k.n; i++) tintAt(k, i, grey(0.7 + 0.3 * smooth(0, 0.4, k.pos[i * 3 + 1] - p[1])));
  k.frame(0, 0, 0, 0);
}

function postCap(k: Kit, p: V) {
  k.paint('painted', SAGE, 0.95, 0.35);
  k.frame(p[0], p[1], p[2], 0);
  k.lathe(0, 0, 0, [[0.075, -0.01], [0.075, 0.012], [0.045, 0.03], [POST_R + 0.002, 0.06]], 10);
  k.lathe(0, 0, 0, [[POST_R, POST_H - 0.06], [0.048, POST_H - 0.05], [0.048, POST_H - 0.02], [0.03, POST_H + 0.015], [0, POST_H + 0.025]], 10);
  k.frame(0, 0, 0, 0);
}

function chain(k: Kit, a: V, b: V, sag: number, links: boolean) {
  k.paint(IRON, 0xffe0c8, 1.5, 0);
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (!links) { k.pipe(catenary(a, b, sag, 5), 0.009, 3); return; }
  const n = Math.max(4, Math.round((span * 1.03) / 0.09)), pts = catenary(a, b, sag, n);
  const sx = -(b[2] - a[2]) / span, sz = (b[0] - a[0]) / span;
  const side = [sx, 0, sz];
  for (let i = 0; i < n; i++) {
    const A = pts[i], B = pts[i + 1], d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], l = Math.hypot(d[0], d[1], d[2]);
    const t = d.map((v) => v / l), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
    const up = [t[1] * sz, t[2] * sx - t[0] * sz, -t[1] * sx];
    const W = i % 2 ? side : up, N = i % 2 ? up : side, hl = l * 0.6, hw = 0.024, th = 0.011;
    const at = (e: number, f: number, g: number): V => [0, 1, 2].map((c) => m[c] + t[c] * e + W[c] * f + N[c] * g);
    const c = grey((i % 2 ? 0.75 : 1.1) + 0.2 * hash2(i, Math.round(a[0] * 10), 5));
    const ring = [[1, 0], [-0.6, 1], [-0.6, -1]], j0 = k.n;
    const A0 = ring.map(([f, g]) => at(-hl, f * hw * 0.75, g * th)), B0 = ring.map(([f, g]) => at(hl, f * hw * 0.75, g * th));
    for (let q = 0; q < 3; q++) {
      const w = (q + 1) % 3, f = ring[q][0] + ring[w][0], g = ring[q][1] + ring[w][1];
      quad(k, [A0[q], B0[q], B0[w], A0[w]], [0, 1, 2].map((z) => W[z] * f + N[z] * g));
    }
    for (let v = j0; v < k.n; v++) tintAt(k, v, c);
  }
}

function fence(c: Creek, posts: V[], solid: boolean) {
  if (posts.length < 2) return;
  if (solid) c.wall(posts.map(v3), POST_H, 0.15, 'railing');
  for (let i = 0; i < posts.length; i += 4) {
    const part = posts.slice(i, Math.min(posts.length, i + 5));
    c.draw(part[0][0], part[0][2], (o) => {
      if (o.lod) return;
      const fine = o.near ? o.fine(part[0][0], part[0][2]) : null;
      part.forEach((p, j) => {
        if (j < part.length - 1 || i + j === posts.length - 1) { post(o.mid, p); if (fine) postCap(fine, p); }
        if (!j) return;
        const q = part[j - 1], a = [q[0], q[1] + POST_H - 0.1, q[2]], b = [p[0], p[1] + POST_H - 0.1, p[2]];
        const sag = Math.min(0.42, Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.1);
        chain(o.mid, a, b, sag, false);
        if (fine) chain(fine, a, b, sag, true);
      });
    });
  }
}

const ZN = -430.3, ZS = -424.7;
const mid = (x: number): P2 => [x, (ZN + ZS) / 2];
const north = (x: number, d = 0): P2 => [x, ZN - d];
const south = (x: number, d = 0): P2 => [x, ZS + d];

const WEST = 289.6, EAST = 346.0, WEST_BACK = 2.1, EAST_BACK = 1.0;
const L0 = -5.35, L1 = -5.4, DEPTH = 0.3;
const levelAt = (x: number) => lerp(L0, L1, clamp((x - WEST) / (EAST - WEST), 0, 1));
const JAMB = 0.3, WING = 0.6;
const CONC = 0xe4e0d8;

function drawWall(c: Creek, w: Wall) {
  const n = Math.round(w.r.len / w.pitch), per = 12;
  for (let i0 = 0; i0 < n; i0 += per) {
    const i1 = Math.min(n, i0 + per), a = i0 * w.pitch, b = i1 === n ? w.r.len : i1 * w.pitch, m = w.r.XZ((a + b) / 2, 0);
    c.draw(m[0], m[1], (o) => {
      if (o.lod) {
        o.big.paint(IRON, 0xffffff, 1.1, 0);
        mould(o.big, w.r, w.r.cuts(a, b, 8), w.top, [[-0.1, -4, 0.7], [-0.1, -CAP_H, 1]]);
        cap(o.big, w, a, b, false);
        return;
      }
      const low = o.quality === 'low';
      piles(o.big, w, i0, i1, !low);
      cap(o.big, w, a, b, !low);
      waler(o.mid, w, a, b, !low);
      if (!o.near) anchors(o.mid, w, i0, i1, false);
      if (o.near) {
        const f = o.fine(m[0], m[1]);
        knuckles(f, w, i0, i1);
        capDetail(f, w, a, b, i0, i1);
        anchors(f, w, i0, i1, true);
      }
    });
  }
}

interface Head {
  r: Edge;
  water: number; crown: number; top: number; depth: number; seed: number;
  T: number;
}

function headwall(c: Creek, h: Head) {
  const { r, water, crown, top, depth, T } = h, len = r.len, u0 = WING + JAMB, u1 = len - WING - JAMB, m = r.XZ(len / 2, 0);
  const floor = water - DEPTH - 0.05;
  c.wall([v3(r.P(0, -T / 2, floor)), v3(r.P(len, -T / 2, floor))], top - floor, T);
  const col = (u: number, y: number) => aged(u, y, water, top, h.seed);
  c.draw(m[0], m[1], (o) => {
    const k = o.big, fine = !o.lod && o.quality !== 'low', step = fine ? 0.7 : 4;
    k.paint('concrete', CONC, 1, 0.4);
    const rows = (a: number, b: number) => (fine ? [a, ...[water, water + 0.3, water + 0.7, water + 1.3, water + 2].filter((y) => y > a + 0.1 && y < b - 0.1), b] : [a, b]);
    face(k, r, 0, u0, 0, floor, crown, step, col, rows(floor, crown));
    face(k, r, u1, len, 0, floor, crown, step, col, rows(floor, crown));
    const joint = crown + Math.min(0.2, (top - crown) * 0.3);
    if (fine) {
      face(k, r, 0, len, -0.05, crown, joint, step, (u, y) => mulc(col(u, y), 0.8), [crown, joint]);
      quad(k, [r.P(0, 0, crown), r.P(u0, 0, crown), r.P(u0, -0.05, crown), r.P(0, -0.05, crown)], UP, grey(0.8));
      quad(k, [r.P(u1, 0, crown), r.P(len, 0, crown), r.P(len, -0.05, crown), r.P(u1, -0.05, crown)], UP, grey(0.8));
      quad(k, [r.P(0, 0, joint), r.P(len, 0, joint), r.P(len, -0.05, joint), r.P(0, -0.05, joint)], DOWN, grey(0.5));
      quad(k, [r.P(u0, -0.05, crown), r.P(u1, -0.05, crown), r.P(u1, -0.1, crown - 0.05), r.P(u0, -0.1, crown - 0.05)], [r.N(1)[0], -1, r.N(1)[2]], grey(0.7));
    }
    const y0 = fine ? joint : crown;
    face(k, r, 0, len, 0, y0, top - 0.03, step, col, fine ? [y0, (y0 + top) / 2, top - 0.03] : [y0, top - 0.03]);
    mould(k, r, [0, len], () => top, [[0, -0.03, 1], [-0.03, 0, 1.05], [-T + 0.03, 0, 1.05], [-T, -0.03, 1], [-T, -1.6, 0.75]]);
    for (const [u, d] of [[0, -1], [len, 1]]) {
      quad(k, [r.P(u, 0, floor), r.P(u, -T, floor), r.P(u, -T, top - 0.03), r.P(u, 0, top - 0.03)], r.T(u, d), grey(0.85));
      quad(k, [r.P(u, 0, top - 0.03), r.P(u, -T, top - 0.03), r.P(u, -T + 0.03, top), r.P(u, -0.03, top)], r.T(u, d), grey(0.85));
    }
    barrel(k, r, u0, u1, fine ? -0.1 : 0, floor, water, fine ? crown - 0.05 : crown, depth - 0.1, fine);
    if (fine) for (const [u, s] of [[u0, 1], [u1, -1]]) { k.paint('concrete', 0xd8d4cc, 1, 0.6); quad(k, [r.P(u, 0, floor), r.P(u, -0.1, floor), r.P(u, -0.1, crown), r.P(u, 0, crown)], r.T(u, s), grey(0.6)); }
    if (o.near) {
      const f = o.fine(m[0], m[1]);
      f.paint('concrete', 0x6a665e, 0.7, 0.5);
      for (let u = 0.6; u < len - 0.4; u += 1.2) for (let y = joint + 0.25; y < top - 0.15; y += 0.6) slab(f, r, u - 0.016, u + 0.016, -0.01, 0.004, y - 0.016, y + 0.016, 'btdlr');
    }
  });
}

type Sprout = Parameters<Creek['copies']>[0][number];

function weeds(c: Creek, w: Wall, lush: number, onWaler: boolean, skip: (u: number) => boolean = () => false) {
  const R = c.rng(`weeds${w.seed}`), list: Sprout[] = [];
  for (let u = 0.8 + R(); u < w.r.len - 0.8; u += (0.6 + R() * 1.1) / lush) {
    if (skip(u) || noise(u / 7, 1, w.seed + 20) < 0.28) continue;
    const p = w.r.P(u, CAP_BACK - 0.3 - R() * 0.6, 0), pick = R();
    const kind = pick < 0.25 ? 'fern' : 'fountain';
    list.push({ kind, x: p[0], y: c.ground(p[0], p[2]) - 0.04, z: p[2], scale: kind === 'fountain' ? 0.38 + R() * 0.28 : 0.45 + R() * 0.35 });
  }
  if (onWaler) for (let u = 3 + R() * 4; u < w.r.len - 2; u += 3 + R() * 6) {
    if (skip(u)) continue;
    const p = w.r.P(u, 0.03, w.top(u) - w.waler + CH_GAP / 2 + CH_H - 0.03);
    list.push({ kind: R() < 0.6 ? 'fern' : 'fountain', x: p[0], y: p[1], z: p[2], scale: 0.28 + R() * 0.15 });
  }
  c.copies(list);
}

function makeWall(a: P2, b: P2, toward: P2, seed: number, top: (r: Edge) => (u: number) => number): Wall {
  const r = new Edge([a, b], toward), wl = sampled(r.len, 4, (u) => levelAt(r.XZ(u, 0)[0]));
  return { r, water: wl, top: top(r), seed, pitch: r.len / Math.round(r.len / PILE), waler: 0.85, tint: seed % 2 ? 0x9c9884 : SAGE, wear: seed % 2 ? 0.4 : 0.18 };
}

function lowered(c: Creek) {
  const run = c.run, grade = (x: number, z: number) => c.grade(x, z);
  run.ownEnd(0, { collide: false }); run.ownEnd(1, { collide: false });
  const C = mid(315);
  const g = (w: (x: number, d?: number) => P2, x: number, d: number) => grade(...w(x, d));
  const crest = (side: (x: number, d?: number) => P2, lift: (x: number) => number) => (r: Edge) =>
    sampled(r.len, 4, (u) => { const x = r.XZ(u, 0)[0]; return Math.max(g(side, x, 0.5), lift(x)) + 0.08; }, 6);
  const N = makeWall(north(WEST), north(EAST), C, 11, crest(north, (x) => grade(x, -436) - 0.05));
  const S = makeWall(south(WEST), south(EAST), C, 12, crest(south, (x) => g(south, x, 2.5) - 0.15));

  const verge = (w: Wall, reach: (x: number) => number) => {
    const us = [-2.6, -1.3, ...w.r.cuts(0, w.r.len, 3), w.r.len + 0.7, w.r.len + 1.4];
    const grid = us.map((u) => {
      const t = w.top(u) - 0.06, x = w.r.XZ(u, 0)[0], R = reach(x), out = u < 0 ? -u / 2.6 : u > w.r.len ? (u - w.r.len) / 1.4 : 0;
      return [0, 0.25, 0.5, 0.75, 1].map((q) => {
        const p = w.r.P(u, CAP_BACK + 0.03 - R * q, 0), old = grade(p[0], p[2]);
        p[1] = q === 1 || out > 0.99 ? old : lerp(lerp(t, old, q * q * (3 - 2 * q) * 0.5 + q * 0.5), old, out);
        return p;
      });
    });
    lay(c, grid, FINISH.grass);
  };
  verge(N, (x) => Math.min(5.5, north(x)[1] + 435.6));
  verge(S, () => 3);

  const X0 = WEST - WEST_BACK - 0.05, X1 = EAST + EAST_BACK + 0.05;
  c.reshape({ ring: [north(X0, 0.25), north(X1, 0.25), south(X1, 0.25), south(X0, 0.25)], y: (x) => levelAt(x) - DEPTH, cell: 8, finish: { layer: 'earth', k: 0.7 }, edge: null, trees: false, key: 'water' });
  drawWall(c, N); drawWall(c, S);

  const head = (x: number, dir: number, depth: number, seed: number, rise: number, T: number): Head => {
    const n = north(x, WING), s = south(x, WING), r = new Edge([n, s], [x + dir, n[1] + 3]);
    const u = dir > 0 ? 0 : N.r.len, topN = N.top(u), topS = S.top(u);
    return { r, water: levelAt(x), crown: Math.min(topN, topS) - 0.5, top: Math.max(topN, topS) + rise, depth, seed, T };
  };
  const west = head(WEST, 1, WEST_BACK, 31, 0.3, 0.45), east = head(EAST, -1, EAST_BACK, 32, 0.6, 347.4 - EAST);
  headwall(c, west); headwall(c, east);

  const lid: V[][] = [0, 1, 2, 3, 4].map((i) => [-0.4, -1.5, -WEST_BACK - 0.15].map((o) => { const p = west.r.P(lerp(WING - 0.3, west.r.len - WING + 0.3, i / 4), o, 0); p[1] = grade(p[0], p[2]); return p; }));
  c.platform(rimOf(lid), (x, z) => grade(x, z));
  c.draw(WEST - 1, C[1], (o) => sheet(surface(o, FINISH.grass, WEST, C[1]), lid));

  const st = stair(c, N.r, 0, 1, N.top(0.5), levelAt(WEST + 3), SAGE);

  const posts = (w: Wall, a: number, b: number) => {
    const n = Math.max(1, Math.round((b - a) / 4.2));
    return Array.from({ length: n + 1 }, (_, i) => { const u = lerp(a, b, i / n); return w.r.P(u, POST_O, w.top(u)); });
  };
  const over = [0.25, 0.5, 0.75].map((q) => west.r.P(lerp(WING + 0.12, west.r.len - WING - 0.12, q), -0.22, west.top));
  fence(c, [...posts(N, st.b, N.r.len - 0.4)], true);
  const corner = (u: number) => west.r.P(u, -0.22, west.top);
  fence(c, [corner(WING + 0.12), ...over, corner(west.r.len - WING - 0.12), ...posts(S, 2.2, S.r.len - 0.4)], true);

  weeds(c, N, 1.3, true, (u) => u < st.end + 0.5);
  weeds(c, S, 0.9, false);
  c.trees((t) => {
    if (t.x < X0 - 1 || t.x > X1 + 1) return;
    const zn = north(t.x)[1], zs = south(t.x)[1];
    if (t.z > zn - 1.2 && t.z < zs + 1.4) t.move(t.x, t.z < (zn + zs) / 2 ? zn - 2.4 : zs + 3);
  });
}

const ring = (x0: number, x1: number, d: number): XZ[] => [south(x0, d), south(x1, d), north(x1, d), north(x0, d)];

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false, exits: false, guards: false,
  banks: [{ side: 'both', mode: 'lowered', profile: { edge: 'sheet', shift: -1.2, run: 0.15 } }],
  water: {
    depth: DEPTH, speed: 0.15,
    channel: (): Partial<Channel> => {
      const a = WEST - WEST_BACK + 0.1, b = EAST + EAST_BACK - 0.1;
      return {
        replaces: [[285.5, -421.5], [347, -421.5], [347, -431.5], [285.5, -431.5]],
        outline: [ring(a, b, 0)],
        course: [a, WEST, 317, EAST, b].map((x) => ({ at: mid(x), level: levelAt(x), depth: 0.5, speed: 0.15, rough: 0.15 })),
        kind: 'canal', edge: 'sheet', extend: 0.22,
        covers: [{ outline: ring(a, WEST, 0), under: L0 + 2.6, top: L0 + 3.3 }, { outline: ring(EAST, b, 0), under: L1 + 2.8, top: L1 + 4 }],
      };
    },
  },
  build(c) { if (c.mode === 'lowered') lowered(c); },
};
