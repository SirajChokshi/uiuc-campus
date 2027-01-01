import type { XZ } from '../../core/data.ts';
import type { Lamp } from './character.ts';
import { FIT_SPACING, fitting } from './looks/shell.ts';
import { clamp, rCenter, rd, rw, type Rect } from './geom.ts';
import { Mesher, rgb, shade, type Mat, type UV } from './mesher.ts';
import type { PRoom } from './plan.ts';
import { runsIn } from './sc-fill/runs.ts';

type V = [number, number, number];
export const BRASS = 0xb89248, BRONZE = 0x3e3226;

function fan(M: Mesher, m: Mat, c: number, mid: V, rim: V[], n: V, k = 1) {
  const b = M.buf(m), col = rgb(c), i0 = M.vert(b, mid[0], mid[1], mid[2], n[0], n[1], n[2], mid[0], mid[1] + mid[2], col, k);
  for (const p of rim) M.vert(b, p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[1] + p[2], col, k);
  for (let i = 0; i < rim.length; i++) {
    const j = (i + 1) % rim.length, p = rim[i], q = rim[j];
    const a: V = [p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]], e: V = [q[0] - mid[0], q[1] - mid[1], q[2] - mid[2]];
    const s = (a[1] * e[2] - a[2] * e[1]) * n[0] + (a[2] * e[0] - a[0] * e[2]) * n[1] + (a[0] * e[1] - a[1] * e[0]) * n[2];
    if (s >= 0) b.idx.push(i0, i0 + 1 + i, i0 + 1 + j); else b.idx.push(i0, i0 + 1 + j, i0 + 1 + i);
  }
}
const circle = (x: number, y: number, z: number, r: number, n: number, turn = 0): V[] => Array.from({ length: n }, (_, i) => { const a = turn + (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y, z + Math.sin(a) * r]; });
export const disc = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, r: number, n = 12) => fan(M, m, c, [x, y, z], circle(x, y, z, r, n), [0, -1, 0]);
function annulus(M: Mesher, m: Mat, c: number, x: number, y: number, z: number, r0: number, r1: number, n = 20, k = 1) {
  const A = circle(x, y, z, r0, n), B = circle(x, y, z, r1, n), b = M.buf(m), col = rgb(c);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, q = [A[i], B[i], B[j], A[j]].map((p) => M.vert(b, p[0], y, p[2], 0, -1, 0, p[0], p[2], col, k));
    b.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
}
function vault(M: Mesher, m: Mat, c: number, x: number, z: number, prof: [number, number][], n = 32, k0 = 1, k1 = 1) {
  const b = M.buf(m), col = rgb(c);
  for (let s = 0; s + 1 < prof.length; s++) {
    const [ra, ya] = prof[s], [rb, yb] = prof[s + 1], dr = rb - ra, dy = yb - ya, l = Math.hypot(dr, dy) || 1;
    for (let i = 0; i < n; i++) {
      const ids = [[i, 0], [i, 1], [i + 1, 1], [i + 1, 0]].map(([q, o]) => {
        const a = (q / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), r = o ? rb : ra, y = o ? yb : ya, t = (s + o) / (prof.length - 1);
        return M.vert(b, x + ca * r, y, z + sa * r, (ca * dy) / l, (-dr) / l, (sa * dy) / l, (a * rb), (s + o) * 1.5, col, k0 + (k1 - k0) * t);
      });
      b.idx.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    }
  }
}
function drum(M: Mesher, m: Mat, c: number, y: number, r0: number, h: number, r1: number, under?: number, n = 12) {
  M.cyl(m, c, 0, y, 0, r0, h, r1, n);
  if (under !== undefined) disc(M, 'glow', under, 0, y - 0.004, 0, r0 * 0.92, n);
}

export const SPACING: Record<Lamp, number> = { chandelier: 6, ring: 7.5, drum: 5, pendant: 3.6, track: 5, ...FIT_SPACING };

export function lamp(M: Mesher, kind: Lamp, H: number, glow: number, size: number, detail: boolean): number {
  const drop = clamp((H - 2.6) * 0.6, 0.35, 4.5), y = Math.max(2.35, H - drop - (kind === 'chandelier' ? 0.5 : 0.2)), warm = 0xffd8a0;
  const hang = (from: number) => M.box('metal', BRONZE, 0, from, 0, 0.025, H - from, 0.025, 'tb');
  switch (kind) {
    case 'chandelier': {
      const r = 0.42 * size, n = detail ? 8 : 5;
      hang(y + 0.5); M.ball('metal', BRASS, 0, y + 0.05, 0, 0.11, 0.14, 0.11, 8); drum(M, 'metal', BRASS, y + 0.1, 0.05, 0.45, 0.03, undefined, 6);
      for (const [rr, yy, cnt] of [[r, y, n], ...(H > 5 ? [[r * 0.6, y + 0.4, 5]] : [])]) for (let i = 0; i < cnt; i++) {
        const a = (i / cnt) * Math.PI * 2, e = (a + (Math.PI * 2) / cnt), px = Math.cos(a) * rr, pz = Math.sin(a) * rr;
        M.rod('metal', BRASS, [0, yy - 0.02, 0], [px, yy + 0.04, pz], 0.025);
        M.rod('metal', BRASS, [px, yy, pz], [Math.cos(e) * rr, yy, Math.sin(e) * rr], 0.02);
        M.cyl('glow', 0x6a5a44, px, yy + 0.04, pz, 0.018, 0.12, 0.018, 5); M.ball('glow', warm, px, yy + 0.2, pz, 0.035, 0.06, 0.035, 6);
      }
      return y;
    }
    case 'ring': {
      const r = clamp(0.75 * size, 0.5, 1.6), n = detail ? 28 : 16;
      M.cyl('metal', BRONZE, 0, y, 0, r, 0.14, r, n); vault(M, 'metal', BRONZE, 0, 0, [[r - 0.1, y + 0.14], [r - 0.1, y]], n);
      annulus(M, 'glow', glow, 0, y - 0.004, 0, r - 0.1, r, n);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; M.rod('metal', 0x222222, [Math.cos(a) * (r - 0.05), y + 0.1, Math.sin(a) * (r - 0.05)], H > 5 ? [0, Math.min(H, y + 1.8), 0] : [Math.cos(a) * (r - 0.05), H, Math.sin(a) * (r - 0.05)], 0.015); }
      if (H > 5) hang(y + 1.8);
      if (r > 1.1) { disc(M, 'glow', warm, 0, y + 0.5, 0, 0.5, 16); M.cyl('metal', BRASS, 0, y + 0.5, 0, 0.55, 0.1, 0.4, 16); }
      return y;
    }
    case 'drum': {
      const r = 0.34 * size, h = 0.34 * Math.min(size, 1.6);
      hang(y + h);
      drum(M, 'glow', 0x8c6c48, y, r, h, r, 0xd8b48a, 14);
      M.cyl('metal', BRONZE, 0, y - 0.002, 0, r + 0.012, 0.04, r + 0.012, 14); M.cyl('metal', BRONZE, 0, y + h - 0.03, 0, r + 0.012, 0.04, r, 14);
      annulus(M, 'metal', BRONZE, 0, y - 0.006, 0, r - 0.03, r + 0.012, 14);
      return y;
    }
    case 'pendant': {
      const yy = Math.max(2.25, Math.min(y, 2.7));
      hang(yy + 0.2); drum(M, 'metal', 0x2a2a2c, yy, 0.24, 0.22, 0.05, warm, 12); M.cyl('metal', BRASS, 0, yy, 0, 0.245, 0.025, 0.245, 12);
      return yy;
    }
    case 'track': {
      const yy = Math.max(2.6, H - 0.55), L = 2.6;
      M.box('metal', 0x1c1c1e, 0, yy, 0, L, 0.05, 0.06, 't');
      for (const s of [-1, 1]) M.box('metal', 0x1c1c1e, s, yy, 0, 0.02, H - yy, 0.02, 'tb');
      for (let i = 0; i < 4; i++) {
        const x = -L / 2 + 0.3 + (i * (L - 0.6)) / 3, s = i % 2 ? 0.08 : -0.08;
        M.rod('metal', 0x1c1c1e, [x, yy - 0.04, 0], [x, yy - 0.26, s], 0.11);
        disc(M, 'glow', warm, x, yy - 0.275, s * 1.05, 0.06, 6);
      }
      return yy;
    }
    case 'troffer': case 'recessed': case 'linear': case 'can': case 'strip': return fitting(M, kind, H, glow, size);
    default: { const never: never = kind; return never; }
  }
}

export function chords(poly: XZ[][], at: number, upright: boolean): [number, number][] {
  const i = upright ? 1 : 0, j = 1 - i, hits: number[] = [];
  for (const ring of poly) for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    if ((a[j] > at) !== (b[j] > at)) hits.push(a[i] + ((at - a[j]) / (b[j] - a[j])) * (b[i] - a[i]));
  }
  hits.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < hits.length; k += 2) if (hits[k + 1] - hits[k] > 0.3) out.push([hits[k], hits[k + 1]]);
  return out;
}
export const divide = (len: number, want: number) => { const n = Math.max(1, Math.round(len / want)); return { n, step: len / n }; };
function beams(M: Mesher, r: PRoom, m: Mat, c: number, y: number, w: number, h: number, want: number, upright: boolean, parts = 1, held?: 'one' | 'both') {
  const runs = held && runsIn(r);
  if (runs) {
    for (const q of runs.beams(r, want, upright, h, held === 'both')) {
      const mid = (q.a + q.b) / 2;
      if (q.upright) M.box(m, c, q.at, y, mid, w, h, q.b - q.a, 't'); else M.box(m, c, mid, y, q.at, q.b - q.a, h, w, 't');
    }
    return runs.beams(r, want, upright, h, held === 'both')[0]?.upright ?? upright;
  }
  const b = r.box, lo = upright ? b.x0 : b.z0, len = upright ? rw(b) : rd(b), n = divide(len, want).n * parts, step = len / n;
  for (let i = 1; i < n; i++) for (const [p, q] of chords(r.poly, lo + i * step, upright)) {
    const mid = (p + q) / 2, at = lo + i * step;
    if (upright) M.box(m, c, at, y, mid, w, h, q - p, 't'); else M.box(m, c, mid, y, at, q - p, h, w, 't');
  }
  return upright;
}

export const gridOf = (H: number) => clamp(H * 0.62, 3, 5.5);

export function coffers(M: Mesher, r: PRoom, c: number, trim: number) {
  const H = r.h, g = gridOf(H), dep = clamp(H * 0.07, 0.2, 0.6), w = dep * 1.1;
  for (const up of [true, false]) {
    beams(M, r, 'wall_paint', c, H - dep, w, dep, g, up, 1, 'both');
    beams(M, r, 'paint', trim, H - dep - 0.03, w * 0.3, 0.03, g, up, 1, 'both');
  }
}

export function joists(M: Mesher, r: PRoom, wood = 0x5a3c28) {
  const H = r.h, along = rw(r.box) >= rd(r.box), g = gridOf(H), dep = clamp(H * 0.06, 0.22, 0.7);
  const up = beams(M, r, 'wood', wood, H - dep, dep * 0.7, dep, g, along, 1, 'one');
  if (H > 5) beams(M, r, 'wood', shade(wood, 1.25), H - dep * 0.4, 0.14, dep * 0.4, 1.1, !up, 1, 'both');
}

export function trusses(M: Mesher, r: PRoom, c: number) {
  const H = r.h, along = rw(r.box) >= rd(r.box), b = r.box;
  if (Math.min(rw(r.inner), rd(r.inner)) < 5) return;
  const lo = along ? b.x0 : b.z0, { n, step } = divide(along ? rw(b) : rd(b), 6), dep = clamp(H * 0.1, 0.35, 1.4);
  const P = (at: number, t: number, y: number): V => (along ? [at, y, t] : [t, y, at]);
  for (let i = H > 5 ? 0.5 : 1; i < n; i++) for (const [p, q] of chords(r.poly, lo + i * step, along)) {
    const at = lo + i * step, top = H - 0.06, bot = H - dep;
    M.rod('metal', c, P(at, p, top), P(at, q, top), 0.1); M.rod('metal', c, P(at, p, bot), P(at, q, bot), 0.1);
    const k = Math.max(2, Math.round((q - p) / (dep * 1.3))), s = (q - p) / k;
    for (let e = 0; e < k; e++) M.rod('metal', c, P(at, p + e * s, e % 2 ? top : bot), P(at, p + (e + 1) * s, e % 2 ? bot : top), 0.04);
  }
  if (Math.min(rw(b), rd(b)) > 8 && r.area > 100) {
    const i = r.inner, [cx, cz] = rCenter(i), y = H - dep - 0.3;
    M.rod('metal', 0xa0a4a8, along ? [i.x0, y, cz + 2] : [cx + 2, y, i.z0], along ? [i.x1, y, cz + 2] : [cx + 2, y, i.z1], 0.4);
  }
}

const SKYBAY = 5.4;
export function skylight(M: Mesher, r: PRoom) {
  const H = r.h, along = rw(r.box) >= rd(r.box), frame = 0xe8e6e0;
  beams(M, r, 'paint', frame, H - 0.45, 0.28, 0.45, SKYBAY, along);
  beams(M, r, 'paint', frame, H - 0.25, 0.16, 0.25, SKYBAY, !along);
  if (r.area < 3000) beams(M, r, 'paint', 0xc8ccd0, H - 0.08, 0.05, 0.08, SKYBAY, along, 3);
}

export function dome(M: Mesher, r: PRoom, c: number): { x: number; z: number; R: number; y: number } | null {
  const [x, z] = rCenter(r.inner), R = Math.min(rw(r.inner), rd(r.inner)) / 2 - 0.3;
  if (R < 3) return null;
  const rise = Math.min(R * 0.5, r.h * 0.3), top = r.h - 0.2, y = top - rise, N = 40;
  const at = (t: number): [number, number] => { const a = t * Math.PI * 0.42; return [Math.sin(a) / Math.sin(Math.PI * 0.42) * R, top - ((1 - Math.cos(a)) / (1 - Math.cos(Math.PI * 0.42))) * rise]; };
  const rings = [0.12, 0.3, 0.48, 0.66, 0.83, 1];
  vault(M, 'wall_paint', c, x, z, rings.map(at), N, 1.15, 0.85);
  disc(M, 'glow', 0xe8dcc0, x, at(0.12)[1], z, at(0.12)[0] + 0.02, 24);
  for (const t of rings) { const [ra, ya] = at(t), [rb, yb] = at(Math.min(1, t + 0.02)); vault(M, 'paint', 0xc09a58, x, z, [[ra - 0.03, ya - 0.06], [rb - 0.03, yb - 0.06]], N); }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    for (let s = 0; s + 1 < rings.length; s++) {
      const q = (t: number): V => { const [rr, yy] = at(t); return [x + Math.cos(a) * (rr - 0.04), yy - 0.06, z + Math.sin(a) * (rr - 0.04)]; };
      M.rod('paint', 0xc8a460, q(rings[s]), q(rings[s + 1]), 0.12);
    }
  }
  vault(M, 'paint', shade(c, 0.9), x, z, [[R, y], [R, y - 0.5]], N);
  annulus(M, 'paint', 0xc09a58, x, y - 0.5, z, R, R + 0.4, N);
  const b: Rect = r.inner, buf = M.buf('wall_paint'), col = rgb(shade(c, 0.92)), S = 64, yy = y - 0.5;
  const edge = (a: number): V => { const ca = Math.cos(a), sa = Math.sin(a), k = Math.min(rw(b) / 2 / Math.abs(ca || 1e-6), rd(b) / 2 / Math.abs(sa || 1e-6)); return [x + ca * k, yy, z + sa * k]; };
  for (let i = 0; i < S; i++) {
    const a0 = (i / S) * Math.PI * 2, a1 = ((i + 1) / S) * Math.PI * 2;
    const ps: V[] = [[x + Math.cos(a0) * (R + 0.3), yy, z + Math.sin(a0) * (R + 0.3)], edge(a0), edge(a1), [x + Math.cos(a1) * (R + 0.3), yy, z + Math.sin(a1) * (R + 0.3)]];
    const q = ps.map((p, j) => M.vert(buf, p[0], p[1], p[2], 0, -1, 0, p[0], p[2], col, j === 1 || j === 2 ? 0.75 : 1));
    buf.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  }
  if (r.area > rw(b) * rd(b) * 1.03) {
    const up: V = [0, r.h - yy, 0];
    M.quad('wall_paint', c, [b.x0, yy, b.z1], [rw(b), 0, 0], up); M.quad('wall_paint', c, [b.x1, yy, b.z0], [-rw(b), 0, 0], up);
    M.quad('wall_paint', c, [b.x1, yy, b.z1], [0, 0, -rd(b)], up); M.quad('wall_paint', c, [b.x0, yy, b.z0], [0, 0, rd(b)], up);
  }
  return { x, z, R, y };
}

export class Face {
  M: Mesher; z: number; sg: number;
  constructor(M: Mesher, z: number, sg: number) { this.M = M; this.z = z; this.sg = sg; }
  flat(m: Mat, c: number, a: number, b: number, y0: number, y1: number, off = 0.01, k0 = 1, k1 = k0, uv?: UV) {
    if (y1 - y0 < 0.005 || b - a < 0.005) return;
    const s = this.sg;
    this.M.quad(m, c, [s > 0 ? a : b, y0, this.z + s * off], [s * (b - a), 0, 0], [0, y1 - y0, 0], uv, k0, k1);
  }
  bar(m: Mat, c: number, a: number, b: number, y: number, h: number, d: number, off = 0) {
    this.M.box(m, c, (a + b) / 2, y, this.z + this.sg * (off + d / 2), b - a, h, d, y < 0.01 ? 'b' : '');
  }
  run(m: Mat, c: number, a: number, b: number, y: number, h: number, d: number) {
    if (b - a < 0.01) return;
    this.flat(m, c, a, b, y, y + h, d);
    const s = this.sg * d, far = this.sg > 0 ? this.z : this.z + s;
    this.M.quad(m, shade(c, 0.72), [a, y, far], [b - a, 0, 0], [0, 0, d]);
    this.M.quad(m, c, [a, y + h, far + d], [b - a, 0, 0], [0, 0, -d]);
  }
  private pt(t: number, y: number, off: number): V { return [t, y, this.z + this.sg * off]; }
  round(m: Mat, c: number, t: number, y: number, r: number, off: number, half = false, n = 16) {
    const span = half ? Math.PI : Math.PI * 2, cnt = half ? n + 1 : n;
    fan(this.M, m, c, this.pt(t, y, off), Array.from({ length: cnt }, (_, i) => { const a = (i / n) * span; return this.pt(t + Math.cos(a) * r, y + Math.sin(a) * r, off); }), [0, 0, this.sg]);
  }
  at(t: number, y: number, off: number) { return this.pt(t, y, off); }
}

export function panelling(F: Face, a: number, b: number, c: number, h = 1.05) {
  F.flat('wood', c, a, b, 0, h, 0.006, 0.75, 1);
  F.run('wood', shade(c, 0.85), a, b, h, 0.06, 0.035);
  F.run('wood', shade(c, 0.75), a, b, 0, 0.16, 0.02);
  if (b - a < 0.9) return;
  const { n, step } = divide(b - a, 1.1);
  for (let i = 0; i < n; i++) {
    const p = a + i * step + 0.12, q = a + (i + 1) * step - 0.12;
    F.flat('wood', shade(c, 0.8), p, q, 0.28, h - 0.12, 0.009); F.flat('wood', shade(c, 1.12), p + 0.06, q - 0.06, 0.34, h - 0.18, 0.012);
  }
}

export const woody = (c: number) => (c >> 16) - (c & 255) > 40 && ((c >> 16) & 255) < 0xa0;

export function cornice(F: Face, a: number, b: number, H: number, c: number, ceil: number) {
  const s = clamp(H / 4, 0.8, 2.6), m: Mat = woody(c) ? 'wood' : 'paint';
  F.run('paint', shade(ceil, 0.98), a, b, H - 0.12 * s, 0.12 * s, 0.26 * s);
  F.run(m, c, a, b, H - 0.2 * s, 0.08 * s, 0.16 * s);
  F.run('paint', shade(ceil, 0.9), a, b, H - 0.46 * s, 0.26 * s, 0.07 * s);
  F.run(m, c, a, b, H - 0.54 * s, 0.08 * s, 0.11 * s);
  return 0.54 * s;
}

export function pilaster(F: Face, t: number, top: number, H: number, c: number) {
  const w = clamp(H * 0.1, 0.36, 0.9), d = w * 0.22, m: Mat = woody(c) ? 'wood' : 'paint';
  F.bar(m, c, t - w / 2, t + w / 2, 0, top, d);
  F.bar(m, shade(c, 0.85), t - w * 0.6, t + w * 0.6, 0, w * 0.8, d + 0.04);
  F.bar(m, shade(c, 1.08), t - w * 0.62, t + w * 0.62, top - w * 0.3, w * 0.3, d + 0.07);
  F.bar('paint', 0xc09a58, t - w * 0.53, t + w * 0.53, top - w * 0.55, w * 0.12, d + 0.025);
  for (const o of [-0.22, 0, 0.22]) F.flat(m, shade(c, 0.82), t + o * w - w * 0.05, t + o * w + w * 0.05, w, top - w * 0.7, d + 0.003);
  return d;
}

export function sconce(F: Face, t: number, y: number, off: number) {
  const [x, , z] = F.at(t, y, off + 0.16);
  F.bar('metal', BRASS, t - 0.06, t + 0.06, y - 0.2, 0.32, 0.03, off);
  F.M.rod('metal', BRASS, F.at(t, y - 0.06, off), F.at(t, y - 0.02, off + 0.16), 0.03);
  F.M.cyl('glow', 0xffd49a, x, y - 0.04, z, 0.1, 0.2, 0.06, 8); disc(F.M, 'glow', 0xffe0b0, x, y - 0.043, z, 0.1, 8);
}

export function bay(F: Face, t: number, y0: number, w: number, h: number, c: number, pane: number, door: boolean) {
  const r = w / 2, spring = y0 + h - r, fr = 0.12;
  const hw = r + fr;
  F.flat('paint', shade(c, 0.92), t - hw, t + hw, y0, spring, 0.012);
  F.round('paint', shade(c, 0.92), t, spring, hw, 0.012, true);
  F.flat('gloss', pane, t - r + 0.04, t + r - 0.04, y0 + (door ? 0.3 : 0.05), spring, 0.02, 0.7, 1.4);
  F.round('gloss', pane, t, spring, r - 0.04, 0.02, true);
  F.bar('paint', c, t - 0.04, t + 0.04, y0, h, 0.05);
  F.bar('paint', c, t - r, t + r, spring - 0.04, 0.08, 0.05);
  for (let y = y0 + 0.75; y < spring - 0.3; y += 0.55) F.flat('paint', c, t - r, t + r, y, y + 0.035, 0.028);
  for (const o of [-0.5, 0.5]) F.flat('paint', c, t + o * r - 0.018, t + o * r + 0.018, y0 + (door ? 0.3 : 0), spring, 0.026);
  for (const a of [0.6, 2.54]) F.M.rod('paint', c, F.at(t, spring, 0.03), F.at(t + Math.cos(a) * r, spring + Math.sin(a) * r, 0.03), 0.03);
  F.bar('paint', c, t - 0.1, t + 0.1, y0 + h - 0.06, 0.26, 0.08);
  if (!door) F.bar('stone', 0xd8ccb4, t - hw - 0.05, t + hw + 0.05, y0 - 0.1, 0.12, 0.1);
}

export function surround(F: Face, a: number, b: number, y0: number, y1: number, c: number, grand: boolean, room: number) {
  const m: Mat = woody(c) ? 'wood' : 'paint', w = grand ? 0.16 : 0.1;
  F.bar(m, c, a - w, a + 0.01, y0, y1 - y0, 0.04); F.bar(m, c, b - 0.01, b + w, y0, y1 - y0, 0.04);
  F.bar(m, c, a - w, b + w, y1 - 0.01, grand ? 0.22 : w, 0.045);
  if (grand && room > 0.35) F.bar(m, shade(c, 1.08), a - w - 0.08, b + w + 0.08, y1 + 0.21, 0.08, 0.11);
}

export function drapes(F: Face, a: number, b: number, top: number, c: number) {
  const w = clamp((b - a) * 0.32, 0.45, 0.8);
  for (const p of [a - w * 0.7, b - w * 0.3]) for (let i = 0; i < 5; i++) F.bar('fabric', shade(c, i % 2 ? 0.8 : 1.05), p + (i * w) / 5, p + ((i + 1) * w) / 5, 0.05, top - 0.05, i % 2 ? 0.12 : 0.17);
  F.bar('fabric', shade(c, 0.9), a - w * 0.75, b + w * 0.75, top - 0.25, 0.38, 0.22);
  F.bar('fabric', 0xb09050, a - w * 0.75, b + w * 0.75, top - 0.27, 0.04, 0.23);
}

export function leads(F: Face, a: number, b: number, y0: number, y1: number, off: number, seed: number) {
  const w = b - a, t = (a + b) / 2, y = y0 + (y1 - y0) * 0.68, r = Math.min(w * 0.36, 0.7);
  const pal = [[0x1c3c90, 0x901c20, 0xb07a18], [0x902020, 0x1e5a3a, 0xb08a20], [0x1e5a48, 0x28408a, 0xa86018]][seed % 3];
  F.round('glow', pal[0], t, y, r, off, false, 20); F.round('glow', 0x6a5a40, t, y, r * 0.78, off + 0.01, false, 20);
  F.round('glow', pal[1], t, y, r * 0.64, off + 0.02, false, 8);
  F.flat('glow', pal[2], t - r * 0.2, t + r * 0.2, y - r * 0.4, y + r * 0.4, off + 0.025); F.flat('glow', pal[2], t - r * 0.4, t + r * 0.4, y - 0.06 + r * 0.1, y + r * 0.22, off + 0.026);
  for (let x = a + w / 6; x < b - 0.05; x += w / 6) F.flat('paint', 0x2a2420, x - 0.012, x + 0.012, y0, y1, off + 0.03);
  for (let q = y0 + 0.4; q < y1 - 0.1; q += 0.4) F.flat('paint', 0x2a2420, a, b, q - 0.012, q + 0.012, off + 0.031);
  F.flat('glow', pal[2], a, b, y1 - 0.2, y1 - 0.08, off + 0.01); F.flat('glow', pal[0], a, b, y0 + 0.08, y0 + 0.2, off + 0.01);
}

export function hangingBanner(M: Mesher, uv: UV, top: number, w: number, ceil: number) {
  const h = w / 0.6, y = top - h;
  M.rod('metal', BRASS, [-w / 2 - 0.1, top, 0], [w / 2 + 0.1, top, 0], 0.05);
  for (const s of [-0.4, 0.4]) M.box('metal', 0x222222, s * w, top, 0, 0.015, ceil - top, 0.015, 'tb');
  M.quad('sign', 0xffffff, [-w / 2, y, 0.01], [w, 0, 0], [0, h, 0], uv);
  M.quad('sign', 0xffffff, [w / 2, y, -0.01], [-w, 0, 0], [0, h, 0], uv);
}
