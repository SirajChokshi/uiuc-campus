import { SURF, shade, type P3, type Surf } from '../mesh.ts';
import { ALL, Brush, L, R, T, paint } from './mf-parts-core.ts';

export type DoorKind = 'panel' | 'glazed' | 'toplight' | 'french' | 'storefront' | 'steel';
export type Handle = 'knob' | 'lever' | 'grip' | 'pull' | 'bar' | 'none';
export type Lights = [number, number];

export interface Tier {
  h: number;
  cols?: number;
  glass?: boolean | Lights;
  flush?: boolean;
}

export type Glaze = (s0: number, s1: number, y0: number, y1: number, o: number, frame: number, lights?: Lights) => void;

export const BRASS = paint(0xb3924f, SURF.metal), NICKEL = paint(0xb4b7b8, SURF.metal), SADDLE = paint(0xa9acad), BRONZE = paint(0x4a4038, SURF.metal);
const GAP = paint(0x151515);

export interface LeafLook {
  kind: DoorKind; surf: Surf; tiers: Tier[];
  stile: number; top: number; bottom: number; rail: number;
  flat: boolean;
  handle: Handle; metal: Surf;
  kick: Surf | null;
  mid: number;
  closer: boolean;
}

export const isWood = (k: DoorKind) => k !== 'storefront' && k !== 'steel';
export const lightsOf = (g: boolean | Lights | undefined): Lights | null => (!g ? null : g === true ? [1, 1] : [Math.max(1, Math.round(g[0])), Math.max(1, Math.round(g[1]))]);

export function leafLook(kind: DoorKind, w: number): Omit<LeafLook, 'surf' | 'kick' | 'closer'> {
  const two = w > 0.72 ? 2 : 1;
  const wood = { kind, stile: Math.min(0.13, Math.max(0.1, w * 0.13)), top: 0.13, bottom: 0.25, rail: 0.12, flat: false, metal: BRASS, mid: 0 };
  switch (kind) {
    case 'panel': return { ...wood, rail: 0.14, handle: 'knob', tiers: [{ h: 0.16, cols: two }, { h: 0.5, cols: two }, { h: 0.34, cols: two }] };
    case 'glazed': return { ...wood, handle: 'lever', tiers: [{ h: 0.62, glass: [two, 3] }, { h: 0.38, cols: two }] };
    case 'toplight': return { ...wood, rail: 0.15, handle: 'pull', tiers: [{ h: 0.24, glass: [w > 0.7 ? 3 : 2, 1] }, { h: 0.76, cols: 1 }] };
    case 'french': return { ...wood, handle: 'lever', tiers: [{ h: 1, glass: [w > 0.75 ? 3 : 2, 5] }] };
    case 'storefront': return { kind, stile: 0.09, top: 0.1, bottom: 0.25, rail: 0.1, flat: true, handle: 'pull', metal: NICKEL, mid: 0, tiers: [{ h: 1, glass: true }] };
    case 'steel': return { kind, stile: 0.2, top: 0.2, bottom: 0.25, rail: 0.1, flat: true, handle: 'lever', metal: NICKEL, mid: 0, tiers: [] };
    default: { const never: never = kind; return never; }
  }
}

export class Joinery extends Brush {
  lean = true;
  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    if (this.lean && Math.abs(ny) > 0.3 && no > -0.2) {
      ny *= 0.35; no = Math.max(no, 0) + 0.9;
      const l = Math.hypot(ns, ny, no); ns /= l; ny /= l; no /= l;
    }
    const i = super.v(s, y, o, ns, ny, no, ao, u, w);
    if (i & 1) { const f = this.m.f, j = i * 10, x = f[j + 3], z = f[j + 5]; f[j + 3] = x - z * 0.004 + (Math.abs(f[j + 4]) > 0.4 ? 0.003 : 0); f[j + 5] = z + x * 0.004; }
    return i;
  }
}

export const lean = (b: Brush, on: boolean) => { if (b instanceof Joinery) b.lean = on; };

export function muntins(b: Brush, s0: number, s1: number, y0: number, y1: number, [c, r]: Lights, g: number, o: number, w = 0.03) {
  for (let i = 1; i < c; i++) b.post(s0 + ((s1 - s0) * i) / c, w, y0, y1, o, g, 0.95, !b.close);
  for (let j = 1; j < r; j++) b.rail(y0 + ((y1 - y0) * j) / r, w, s0, s1, o - 0.002, g, 0.95, !b.close);
}

export function bead(b: Brush, s0: number, s1: number, y0: number, y1: number, f: number, g: number, wood: boolean) {
  b.ring(s0, s1, y0, y1, f, wood ? 0.025 : 0.012, g, true, 0.9, 0.6, ALL, 0.8);
}

export function panel(b: Brush, s0: number, s1: number, y0: number, y1: number, f: number, flat: boolean, surf: Surf) {
  const W = Math.min(s1 - s0, y1 - y0);
  if (W < 0.06) { b.front(s0, s1, y0, y1, f); return; }
  const d = Math.min(0.035, W * 0.12), lo = f - d;
  if (!b.close) {
    const k = Math.min(0.04, W * 0.18);
    b.ring(s0, s1, y0, y1, f, k, lo, true, 0.75, 0.5, ALL, 0.55);
    b.front(s0 + k, s1 - k, y0 + k, y1 - k, lo, 0.82, 0.7);
    return;
  }
  const c = 0.015, q = c + 0.015;
  b.ring(s0, s1, y0, y1, f, c, f - 0.01, true, 0.95, 0.85, ALL, 0.75);
  b.ring(s0 + c, s1 - c, y0 + c, y1 - c, f - 0.01, 0.015, lo, true, 0.7, 0.45, ALL, 0.7);
  const a = s0 + q, z = s1 - q, p = y0 + q, t = y1 - q;
  if (flat || W < 0.16) { b.front(a, z, p, t, lo, 0.8, 0.62); return; }
  const m = Math.min(0.03, W * 0.1), r = Math.min(0.07, W * 0.2), hi = f - 0.008;
  b.ring(a, z, p, t, lo, m, lo, true, 0.6, 0.7, ALL, 0.6);
  b.use(surf, 1.03);
  b.ring(a + m, z - m, p + m, t - m, lo, r, hi, false, 0.75, 1, ALL, 0.7);
  b.front(a + m + r, z - m - r, p + m + r, t - m - r, hi);
  b.use(surf);
}

function turned(b: Brush, s: number, y: number, prof: [number, number][], n = 10) {
  for (let i = 0; i < prof.length - 1; i++) {
    const [r0, o0] = prof[i], [r1, o1] = prof[i + 1], dr = r1 - r0, dO = o1 - o0, l = Math.hypot(dr, dO) || 1;
    const nr = dO / l, no = -dr / l, v0 = b.m.nv;
    for (let j = 0; j <= n; j++) {
      const a = (j / n) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), k = 0.85 + 0.15 * d;
      b.v(s + c * r0, y + d * r0, o0, c * nr, d * nr, no, k);
      b.v(s + c * r1, y + d * r1, o1, c * nr, d * nr, no, k);
    }
    for (let j = 0; j < n; j++) { const v = v0 + j * 2; b.m.q(v, v + 2, v + 3, v + 1); }
  }
}

export function handle(b: Brush, kind: Handle, s: number, floor: number, f: number, inward: number, metal: Surf, span = 0.7) {
  if (kind === 'none' || !b.hi) return;
  const y = floor + 1.0;
  b.use(metal);
  if (!b.close) {
    switch (kind) {
      case 'knob': b.block(s - 0.03, s + 0.03, y - 0.03, y + 0.03, f, f + 0.06, 0, 1, ALL, 0.7); return;
      case 'lever': { const e = s + inward * 0.12; b.block(Math.min(s, e) - 0.012, Math.max(s, e) + 0.012, y - 0.014, y + 0.014, f, f + 0.06, 0, 1, ALL, 0.7); return; }
      case 'grip': b.block(s - 0.016, s + 0.016, y - 0.13, y + 0.13, f, f + 0.06, 0, 1, ALL, 0.7); return;
      case 'pull': b.block(s - 0.017, s + 0.017, y - 0.17, y + 0.17, f, f + 0.07, 0, 1, ALL, 0.7); return;
      case 'bar': { const e = s + inward * span; b.block(Math.min(s, e), Math.max(s, e), y - 0.02, y + 0.02, f, f + 0.07, 0, 1, ALL, 0.7); return; }
      default: { const never: never = kind; return never; }
    }
  }
  const key = (ky: number, o: number) => { b.use(GAP).front(s - 0.004, s + 0.004, ky - 0.012, ky + 0.012, o + 0.002); b.use(metal); };
  switch (kind) {
    case 'knob':
      turned(b, s, y, [[0.04, f], [0.036, f + 0.01], [0.013, f + 0.016], [0.013, f + 0.04], [0.03, f + 0.052], [0.033, f + 0.066], [0.024, f + 0.08], [0, f + 0.084]]);
      turned(b, s, y + 0.15, [[0.034, f], [0.028, f + 0.014], [0, f + 0.016]]);
      key(y + 0.15, f + 0.016);
      return;
    case 'lever':
      turned(b, s, y, [[0.036, f], [0.032, f + 0.012], [0, f + 0.013]]);
      b.tube([[s, y, f + 0.01], [s, y, f + 0.062], [s + inward * 0.015, y, f + 0.07], [s + inward * 0.13, y, f + 0.07], [s + inward * 0.14, y, f + 0.045]], 0.012, 6);
      turned(b, s, y + 0.14, [[0.03, f], [0.026, f + 0.012], [0, f + 0.014]], 8);
      key(y + 0.14, f + 0.014);
      return;
    case 'grip':
      b.block(s - 0.036, s + 0.036, y - 0.2, y + 0.26, f, f + 0.01, 0.006, 1, ALL, 0.8);
      b.tube([[s, y - 0.15, f + 0.01], [s, y - 0.13, f + 0.055], [s, y - 0.1, f + 0.07], [s, y + 0.08, f + 0.07], [s, y + 0.11, f + 0.055], [s, y + 0.13, f + 0.01]], 0.014, 6, false);
      turned(b, s, y + 0.2, [[0.026, f + 0.01], [0.022, f + 0.024], [0, f + 0.026]], 8);
      key(y + 0.2, f + 0.026);
      return;
    case 'pull': {
      const o = f + 0.075;
      for (const d of [-0.14, 0.14]) {
        turned(b, s, y + d, [[0.024, f], [0.022, f + 0.008], [0, f + 0.009]], 8);
        b.tube([[s, y + d, f], [s, y + d, o]], 0.012, 6, false);
      }
      b.tube([[s, y - 0.22, o], [s, y + 0.22, o]], 0.018, 8);
      return;
    }
    case 'bar': {
      const e = s + inward * span, o = f + 0.075;
      for (const x of [s, e]) b.tube([[x, y, f], [x, y, o]], 0.014, 6, false);
      b.tube([[s - inward * 0.02, y, o], [e + inward * 0.02, y, o]], 0.018, 8);
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

function tiersOf(L0: LeafLook, y0: number, y1: number): [number, number][] {
  const n = L0.tiers.length, total = L0.tiers.reduce((t, r) => t + r.h, 0) || 1;
  const free = Math.max(0.1, y1 - y0 - L0.top - L0.bottom - L0.rail * (n - 1));
  let y = y1 - L0.top;
  return L0.tiers.map((r) => { const hi = y, lo = y - (free * r.h) / total; y = lo - L0.rail; return [lo, hi]; });
}

export function leaf(b: Brush, glaze: Glaze, K: LeafLook, s0: number, s1: number, y0: number, y1: number, f: number, g: number, latch: number, floor = y0) {
  const W = s1 - s0, wood = isWood(K.kind), st = Math.min(K.stile, W * 0.3), rows = tiersOf(K, y0, y1);
  const hs = latch > 0 ? s1 - Math.max(0.06, st * 0.55) : s0 + Math.max(0.06, st * 0.55);
  b.use(K.surf);

  if (K.kind === 'steel' && !K.tiers.length) {
    b.front(s0, s1, y0, y1, f, 0.9, 1);
    if (K.kick) { b.use(K.kick); if (b.hi) b.block(s0 + 0.04, s1 - 0.04, y0 + 0.02, y0 + K.bottom, f, f + 0.006, 0.003, 1, ALL, 0.9); else b.front(s0 + 0.04, s1 - 0.04, y0 + 0.02, y0 + K.bottom, f + 0.01); }
  } else if (!b.hi) {
    const only = K.tiers.length === 1 && lightsOf(K.tiers[0].glass);
    if (only) {
      glaze(s0 + st, s1 - st, rows[0][0], rows[0][1], f, K.surf.c, only);
      b.use(K.surf).ring(s0, s1, y0, y1, f, st, f, true, 1, 1, ALL, 1, rows[0][0] - y0, y1 - rows[0][1]);
    } else {
      b.front(s0, s1, y0, y1, f);
      K.tiers.forEach((t, i) => {
        const [lo, hi] = rows[i], gl = lightsOf(t.glass);
        if (gl) glaze(s0 + st, s1 - st, lo, hi, f + 0.012, K.surf.c, gl);
        else if (!t.flush) b.paint(shade(K.surf.c, 0.86), K.surf.s).front(s0 + st, s1 - st, lo, hi, f + 0.01);
      });
      b.use(K.surf);
    }
    if (K.mid > 0) b.front(s0 + st, s1 - st, floor + K.mid - 0.05, floor + K.mid + 0.05, f + 0.015);
    if (K.kick) b.use(K.kick).front(s0 + 0.04, s1 - 0.04, y0 + 0.02, y0 + K.bottom - 0.03, f + 0.01);
    return;
  } else {
    b.front(s0, s0 + st, y0, y1, f, 0.92, 1);
    b.front(s1 - st, s1, y0, y1, f, 0.92, 1);
    const a = s0 + st, z = s1 - st;
    b.front(a, z, rows[0][1], y1, f);
    b.front(a, z, y0, rows[rows.length - 1][0], f, 0.9, 0.97);
    const mun = Math.min(st, 0.11);
    K.tiers.forEach((t, i) => {
      const [lo, hi] = rows[i], c = Math.max(1, Math.round(t.cols ?? 1)), cw = (z - a - mun * (c - 1)) / c, gl = lightsOf(t.glass);
      if (i) b.front(a, z, hi, rows[i - 1][0], f);
      for (let j = 0; j < c; j++) {
        const p = a + j * (cw + mun), q = p + cw;
        if (j) b.front(p - mun, p, lo, hi, f);
        if (t.flush) { b.front(p, q, lo, hi, f); continue; }
        if (!gl) { panel(b, p, q, lo, hi, f, K.flat, K.surf); continue; }
        glaze(p, q, lo, hi, g, K.surf.c);
        b.use(K.surf);
        bead(b, p, q, lo, hi, f, g, wood);
        muntins(b, p, q, lo, hi, gl, g, g + (f - g) * 0.55, wood ? 0.03 : 0.04);
      }
    });
    if (K.mid > 0) b.rail(floor + K.mid, 0.1, a, z, f - 0.004, g);
    if (K.kick) b.use(K.kick).block(s0 + 0.04, s1 - 0.04, y0 + 0.02, y0 + Math.max(0.12, K.bottom - 0.03), f, f + 0.006, 0.003, 1, ALL, 0.9);
  }
  if (!b.hi) return;

  const inward = -latch;
  lean(b, false); handle(b, K.handle, hs, floor, f, inward, K.metal, W - 2 * Math.max(0.06, st * 0.55)); lean(b, true);
  if (!b.close) return;
  const hinge = latch > 0 ? s0 : s1;
  if (K.kind !== 'storefront') {
    b.use(K.metal, 0.85);
    for (const h of [0.28, (y1 - y0) * 0.52, y1 - y0 - 0.22]) b.cyl(hinge, f + 0.004, y0 + h - 0.06, y0 + h + 0.06, 0.011, 6);
  } else {
    const [lo, hi] = rows[0];
    if (rows.length === 1) b.use(GAP).ring(s0 + st - 0.012, s1 - st + 0.012, lo - 0.012, hi + 0.012, f + 0.003, 0.012, f + 0.003, true);
  }
  if (K.closer) {
    const x0 = hinge + latch * 0.12, x1 = hinge + latch * 0.44, cy = y1 - 0.06;
    b.use(K.metal, 0.8).block(Math.min(x0, x1), Math.max(x0, x1), cy - 0.035, cy + 0.035, f, f + 0.06, 0.008, 1, ALL, 0.8);
    const arm: P3[] = [[x0 + latch * 0.08, cy + 0.04, f + 0.035], [x0 + latch * 0.3, cy + 0.045, f + 0.16], [x0 + latch * 0.42, cy + 0.1, f + 0.08]];
    b.bar(arm[0], arm[1], 0.025, 0.012); b.bar(arm[1], arm[2], 0.025, 0.012);
  }
}

export function meeting(b: Brush, K: LeafLook, s: number, y0: number, y1: number, f: number) {
  if (isWood(K.kind) && b.hi) b.use(K.surf, 0.96).block(s - 0.022, s + 0.022, y0, y1, f, f + 0.018, 0.006, 1, L | R, 0.6);
  else b.use(GAP).front(s - 0.008, s + 0.008, y0, y1, f + 0.004);
}

export function threshold(b: Brush, s0: number, s1: number, y: number, o0: number, o1: number, surf: Surf) {
  b.use(surf);
  lean(b, false); saddle(b, s0, s1, y, o0, o1); lean(b, true);
}
function saddle(b: Brush, s0: number, s1: number, y: number, o0: number, o1: number) {
  if (!b.hi) { b.block(s0, s1, y - 0.05, y + 0.025, o0, o1, 0, 1, T, 0.9); return; }
  const h = 0.035, lip = o1 - 0.06;
  b.quad([s0, y + h, o1 - 0.05, s1, y + h, lip, s1, y + h, o0, s0, y + h, o0], 0, 1, 0, 1, 0.75);
  b.quad([s0, y, o1, s1, y, o1, s1, y + h, lip, s0, y + h, lip], 0, 1, 0.6, 0.9, 1);
  b.front(s0, s1, y - 0.08, y, o1, 0.7, 0.85);
  for (const [s, d] of [[s0, -1], [s1, 1]]) b.face([[s, y - 0.08, o0], [s, y - 0.08, o1], [s, y, o1], [s, y + h, lip], [s, y + h, o0]], [d, 0, 0], 0.85);
}
