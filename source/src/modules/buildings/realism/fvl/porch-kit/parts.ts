import { SURF, type Surf } from '../../../mesh.ts';
import type { Finish } from './finish.ts';
import { NO_BOTTOM, NO_TOP, OPEN, type Lathe, type Pt } from './mesh.ts';

export type Column = 'tuscan' | 'turned' | 'boxed' | 'chamfered' | 'tapered' | 'plain';
export type Baluster = 'square' | 'turned' | 'slat' | 'banded' | 'wall';
export type Bracket = 'none' | 'scroll' | 'knee';

export const coat = (L: Lathe, f: Finish) => { L.paint(f.f, f.tag); L.along = true; return L; };
export const stone = (L: Lathe, s: Surf, ground = 0) => { L.paint(s, 0, ground); L.along = false; return L; };

export const CAPSTONE: Surf = { c: 0xb3ab9c, s: SURF.dressed };

const scale = (prof: readonly Pt[], r: number, y: number, k = 1): Pt[] => prof.map(([a, b, o]) => [a * r, y + b * k, o]);

const TUSCAN_BASE: Pt[] = [[1.18, 0, 0.75], [1.24, 0.1, 0.95], [1.18, 0.22, 1], [1.06, 0.27, 0.8], [1.06, 0.33, 0.9], [1, 0.4, 1]];
const TUSCAN_CAP: Pt[] = [[0.84, -0.62, 1], [0.9, -0.58, 0.9], [0.9, -0.5, 1], [0.84, -0.47, 0.8], [0.84, -0.3, 0.8], [0.9, -0.28, 0.85], [1.08, -0.14, 0.9], [1.14, 0, 0.8]];
const TUSCAN_BASE_LITE: Pt[] = [[1.2, 0, 0.8], [1.2, 0.2, 1], [1, 0.36, 1]];
const TUSCAN_CAP_LITE: Pt[] = [[0.84, -0.5, 0.9], [0.86, -0.28, 0.8], [1.12, 0, 0.85]];

const TURN_FOOT: Pt[] = [[0.95, 0, 0.7], [0.72, 0.05, 0.8], [0.7, 0.1, 0.85], [0.92, 0.13, 0.95], [0.92, 0.17, 1], [0.7, 0.2, 0.8], [0.68, 0.26, 0.85], [0.86, 0.36, 1], [0.92, 0.5, 1]];
const TURN_HEAD: Pt[] = [[0.66, -0.3, 1], [0.64, -0.22, 0.9], [0.86, -0.19, 0.95], [0.86, -0.15, 1], [0.64, -0.12, 0.75], [0.66, -0.06, 0.75], [0.95, 0, 0.7]];
const TURN_FOOT_LITE: Pt[] = [[0.9, 0, 0.75], [0.7, 0.12, 0.85], [0.92, 0.45, 1]];
const TURN_HEAD_LITE: Pt[] = [[0.66, -0.2, 0.9], [0.92, 0, 0.75]];

export function column(L: Lathe, kind: Column, y0: number, y1: number, r: number, fine: boolean): number {
  const H = y1 - y0, sides = fine ? 12 : 8;
  if (L.far) {
    if (kind === 'tuscan') L.turn(0, 0, [[r * 1.1, y0, 0.8], [r * 0.88, y1, 0.9]], 6);
    else L.stack(0, 0, [[r, y0, 0.8], [kind === 'tapered' ? r * 0.66 : r, y1, 0.9]]);
    return r;
  }
  switch (kind) {
    case 'tuscan': {
      const k = Math.min(r, 0.16), plinth = Math.max(0.07, k * 0.6), abacus = Math.max(0.05, k * 0.45), w = r * 1.22;
      L.stack(0, 0, [[w, y0, 0.7], [w, y0 + plinth - 0.012, 1], [w - 0.012, y0 + plinth, 1]], 0, NO_BOTTOM);
      const b = y0 + plinth, t = y1 - abacus;
      const foot = scale(fine ? TUSCAN_BASE : TUSCAN_BASE_LITE, r, b, k), head = scale(fine ? TUSCAN_CAP : TUSCAN_CAP_LITE, r, t, k);
      const lo = foot[foot.length - 1][1], hi = head[0][1];
      L.turn(0, 0, [...foot, [r, lo + (hi - lo) * 0.3, 1], [r * 0.94, lo + (hi - lo) * 0.7, 1], ...head], sides);
      L.stack(0, 0, [[w - 0.01, t, 0.85], [w, t + 0.01, 0.95], [w, y1, 0.85]], 0, NO_TOP);
      return r;
    }
    case 'turned': {
      const w = r, foot = Math.min(1.0, H * 0.42), head = Math.min(0.5, H * 0.2), k = Math.min(1, (H - foot - head) / 1.1);
      L.stack(0, 0, [[w * 1.12, y0, 0.7], [w * 1.12, y0 + 0.16, 1], [w, y0 + 0.18, 0.9], [w, y0 + foot - 0.03, 1], [w * 0.82, y0 + foot, 0.9]], fine ? 0.012 : 0, NO_BOTTOM);
      L.turn(0, 0, [...scale(fine ? TURN_FOOT : TURN_FOOT_LITE, r, y0 + foot, k), ...scale(fine ? TURN_HEAD : TURN_HEAD_LITE, r, y1 - head, k)], fine ? 10 : 6);
      L.stack(0, 0, [[w * 0.82, y1 - head, 0.85], [w, y1 - head + 0.03, 1], [w, y1 - 0.1, 0.85], [w * 1.15, y1 - 0.07, 0.9], [w * 1.15, y1, 0.85]], fine ? 0.012 : 0, NO_TOP);
      return w;
    }
    case 'boxed': {
      const base = Math.min(0.24, H * 0.1), c = fine ? 0.01 : 0;
      L.stack(0, 0, [[r + 0.022, y0, 0.7], [r + 0.022, y0 + base, 1], [r, y0 + base + 0.03, 0.9], [r, y1 - 0.2, 0.95], [r + 0.012, y1 - 0.19, 0.9], [r + 0.012, y1 - 0.16, 1], [r, y1 - 0.15, 0.8], [r, y1 - 0.1, 0.8], [r + 0.03, y1 - 0.05, 0.9], [r + 0.03, y1, 0.85]], c);
      if (fine && r >= 0.09) panels(L, r, y0 + base + 0.16, y1 - 0.32);
      return r;
    }
    case 'chamfered': {
      const foot = Math.min(1.02, H * 0.42), head = Math.min(0.5, H * 0.2), c = r * 0.32;
      L.stack(0, 0, [[r + 0.015, y0, 0.7], [r + 0.015, y0 + 0.14, 1], [r, y0 + 0.16, 0.9], [r, y0 + foot, 1]], 0, NO_BOTTOM);
      L.stack(0, 0, [[r, y0 + foot, 1], [r, y1 - head, 0.95]], c);
      for (const [y, d] of [[y0 + foot, 1], [y1 - head, -1]]) for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const a = L.v(i * r, y, j * (r - c), i * 0.6, d * 0.5, j * 0.6, 0.95), b = L.v(i * (r - c), y, j * r, i * 0.6, d * 0.5, j * 0.6, 0.95);
        const p = L.v(i * r, y, j * r, i * 0.6, d * 0.5, j * 0.6, 0.95), q = L.v(i * (r - c / 2), y + d * c * 1.6, j * (r - c / 2), i * 0.6, d * 0.5, j * 0.6, 1);
        L.tri(a, p, q); L.tri(p, b, q);
      }
      L.stack(0, 0, [[r, y1 - head, 1], [r, y1 - 0.09, 0.85], [r + 0.02, y1 - 0.07, 0.9], [r + 0.02, y1, 0.85]], 0, NO_TOP);
      return r;
    }
    case 'tapered': {
      const top = r * 0.66, c = fine ? 0.012 : 0;
      L.stack(0, 0, [[r + 0.02, y0, 0.7], [r + 0.02, y0 + 0.1, 1], [r, y0 + 0.12, 0.9], [top, y1 - 0.12, 0.9], [top + 0.025, y1 - 0.1, 0.9], [top + 0.025, y1, 0.85]], c);
      return r;
    }
    case 'plain': {
      L.stack(0, 0, [[r + 0.015, y0, 0.7], [r + 0.015, y0 + 0.18, 1], [r, y0 + 0.2, 0.9], [r, y1 - 0.08, 0.9], [r + 0.015, y1 - 0.07, 0.9], [r + 0.015, y1, 0.85]], fine ? 0.01 : 0);
      return r;
    }
    default: { const never: never = kind; return never; }
  }
}

function panels(L: Lathe, r: number, y0: number, y1: number) {
  if (y1 - y0 < 0.6) return;
  const a = r - 0.035, b = a - 0.016, d = 0.006;
  for (let i = 0; i < 4; i++) {
    const c = [1, 0, -1, 0][i], s = [0, 1, 0, -1][i];
    const P = (u: number, y: number, w: number) => [c * u - s * w, y, s * u + c * w];
    const F = (p: number[], q: number[], t: number[], v: number[], nu: number, ny: number, nw: number, k0: number, k1: number) => L.quad([...P(p[0], p[1], p[2]), ...P(q[0], q[1], q[2]), ...P(t[0], t[1], t[2]), ...P(v[0], v[1], v[2])], c * nu - s * nw, ny, s * nu + c * nw, k0, k1);
    const o = r + d, g = r + 0.002;
    F([-b, y0 + 0.016, g], [b, y0 + 0.016, g], [b, y1 - 0.016, g], [-b, y1 - 0.016, g], 0, 0, 1, 0.86, 0.86);
    F([-a, y1, o], [a, y1, o], [b, y1 - 0.016, g], [-b, y1 - 0.016, g], 0, -0.8, 0.6, 0.8, 0.6);
    F([-a, y0, o], [a, y0, o], [b, y0 + 0.016, g], [-b, y0 + 0.016, g], 0, 0.8, 0.6, 1, 0.9);
    F([-a, y0, o], [-a, y1, o], [-b, y1 - 0.016, g], [-b, y0 + 0.016, g], 0.8, 0, 0.6, 0.9, 0.75);
    F([a, y0, o], [a, y1, o], [b, y1 - 0.016, g], [b, y0 + 0.016, g], -0.8, 0, 0.6, 0.9, 0.75);
  }
}

export function pier(L: Lathe, y0: number, y1: number, r: number, wall: Surf) {
  const t = 0.09;
  if (L.far) { stone(L, wall).stack(0, 0, [[r, y0, 0.8], [r, y1 - t, 0.9]]); stone(L, CAPSTONE).stack(0, 0, [[r + 0.03, y1 - t, 0.9], [r + 0.03, y1, 1]], 0, NO_BOTTOM); return; }
  stone(L, wall).stack(0, 0, [[r, y0, 0.7], [r, y0 + 0.25, 1], [r, y1 - t - 0.12, 1], [r, y1 - t, 0.7]]);
  stone(L, CAPSTONE).stack(0, 0, [[r + 0.03, y1 - t, 0.9], [r + 0.03, y1 - 0.03, 1], [r + 0.01, y1, 1]], 0, 0);
}


const HANDRAIL: Pt[] = [[-0.03, -0.1, 0.8], [0.03, -0.1, 0.8], [0.03, -0.055, 0.8], [0.055, -0.045, 0.95], [0.058, -0.02, 1], [0.04, 0, 1], [-0.04, 0, 1], [-0.058, -0.02, 1], [-0.055, -0.045, 0.95], [-0.03, -0.055, 0.8]];
const HANDRAIL_LITE: Pt[] = [[-0.045, -0.1, 0.8], [0.045, -0.1, 0.8], [0.05, 0, 1], [-0.05, 0, 1]];
const FLATRAIL: Pt[] = [[-0.025, -0.12, 0.8], [0.025, -0.12, 0.8], [0.025, -0.04, 0.7], [0.07, -0.04, 0.9], [0.07, -0.008, 1], [0.062, 0, 1], [-0.062, 0, 1], [-0.07, -0.008, 1], [-0.07, -0.04, 0.9], [-0.025, -0.04, 0.7]];
const FOOTRAIL: Pt[] = [[-0.03, -0.04, 0.85], [0.03, -0.04, 0.85], [0.03, 0.02, 1], [0.018, 0.035, 1], [-0.018, 0.035, 1], [-0.03, 0.02, 1]];
const FOOTRAIL_LITE: Pt[] = [[-0.03, -0.04, 0.85], [0.03, -0.04, 0.85], [0.03, 0.03, 1], [-0.03, 0.03, 1]];
const SPINDLE: Pt[] = [[0.024, 0, 0.8], [0.024, 0.14, 1], [0.016, 0.2, 0.85], [0.028, 0.36, 1], [0.015, 0.74, 0.95], [0.024, 0.88, 0.85], [0.024, 1, 0.7]];

const lift = (sec: readonly Pt[], y: number): Pt[] => sec.map(([w, h, a]) => [w, h + y, a]);

const PITCH: Record<Baluster, number> = { square: 0.16, turned: 0.16, slat: 0.17, banded: 0.16, wall: 1 };

export function card(L: Lathe, u0: number, u1: number, y0: number, y1: number, a0 = 0.9, a1 = a0) {
  L.quad([u0, y0, 0, u1, y0, 0, u1, y1, 0, u0, y1, 0], 0, 0, 1, a0, a1);
  L.quad([u1, y0, 0, u0, y0, 0, u0, y1, 0, u1, y1, 0], 0, 0, -1, a0, a1);
}

const WALLCAP: Pt[] = [[-0.12, -0.07, 0.85], [0.12, -0.07, 0.85], [0.12, 0, 1], [-0.12, 0, 1]];

export function balustrade(L: Lathe, kind: Baluster, len: number, y: number, fine: boolean, fill?: Surf) {
  const top = y + 0.94, low = y + 0.14;
  if (kind === 'wall' && fill) {
    const f = { c: L.m.col, s: L.m.surf }, tag = L.m.style, h = y + 0.78;
    stone(L, fill).box(-0.02, len + 0.02, y, h - 0.06, -0.09, 0.09, OPEN, 0.75, 0.8);
    stone(L, CAPSTONE).run(-0.02, len + 0.02, lift(WALLCAP, h), true, true);
    coat(L, { f, tag });
    return;
  }
  const flat = kind === 'slat' || kind === 'banded';
  if (L.far) {
    card(L, 0, len, top - 0.1, top, 0.9, 1); card(L, 0, len, low - 0.04, low + 0.03);
    const n = Math.max(1, Math.round(len / (PITCH[kind] * 2.6))), h = kind === 'slat' ? 0.08 : 0.065;
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) * len) / n; card(L, u - h, u + h, low + 0.03, top - 0.1, 0.95, 0.8); }
    return;
  }
  L.run(0, len, lift(fine ? (flat ? FLATRAIL : HANDRAIL) : HANDRAIL_LITE, top), true, false);
  L.run(0, len, lift(fine ? FOOTRAIL : FOOTRAIL_LITE, low), true, false);
  const y0 = low + 0.03, y1 = top - (flat && fine ? 0.12 : 0.1);
  if (kind === 'banded') L.run(0, len, lift(FOOTRAIL_LITE.map(([w, h, a]): Pt => [w * 0.8, h * 0.5, a]), y1 - 0.16), true, false);
  const n = Math.max(1, Math.round(len / (PITCH[kind] * (fine ? 1 : 1.3))));
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5) * len) / n;
    L.shift = (i * 0.618) % 1;
    if (kind === 'turned' && fine) L.turn(u, 0, SPINDLE.map(([r, t, a]): Pt => [r, y0 + (y1 - y0) * t, a]), 5, 0.3);
    else if (kind === 'slat') L.box(u - 0.038, u + 0.038, y0, y1, -0.016, 0.016, OPEN, 0.95, 0.8);
    else { const h = fine ? 0.024 : 0.03; L.box(u - h, u + h, y0, y1, -h, h, OPEN, 0.95, 0.8); }
  }
  L.shift = 0;
}

export function newel(L: Lathe, kind: Column, y: number, fine: boolean) {
  const r = 0.065, t = y + 1.04;
  if (kind === 'turned' && fine) {
    L.stack(0, 0, [[r + 0.012, y, 0.7], [r + 0.012, y + 0.12, 1], [r, y + 0.14, 0.9], [r, t - 0.06, 1], [r + 0.02, t - 0.04, 0.95], [r + 0.02, t - 0.01, 1], [r, t, 1]], 0, NO_BOTTOM);
    L.turn(0, 0, [[0.035, t, 0.8], [0.025, t + 0.025, 0.85], [0.048, t + 0.06, 1], [0.045, t + 0.1, 1], [0.02, t + 0.13, 1], [0.001, t + 0.135, 1]], 8);
    return;
  }
  L.stack(0, 0, fine ? [[r + 0.012, y, 0.7], [r + 0.012, y + 0.12, 1], [r, y + 0.14, 0.9], [r, t - 0.06, 1], [r + 0.022, t - 0.045, 0.95], [r + 0.022, t - 0.015, 1], [r * 0.6, t + 0.015, 1]] : [[r, y, 0.75], [r, t, 1]], 0, NO_BOTTOM);
}


export function bracket(L: Lathe, kind: Bracket, y: number, len: number, fine: boolean) {
  if (kind === 'none' || (L.far && kind === 'scroll')) return;
  if (kind === 'knee') {
    const w = 0.06;
    L.band([[-0.01, y - len - w, 0.8], [len + w, y + 0.01, 0.8]], [[-0.01, y - len + w, 0.8], [len - w, y + 0.01, 0.8]], 0.09, 0.95);
    return;
  }
  const n = fine ? 6 : 3, A: Pt[] = [], B: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const g = (i / n) * Math.PI / 2, c = Math.cos(g), s = Math.sin(g);
    A.push([len - len * c, y - len + len * s, 0.95]);
    const k = len * 0.72;
    B.push([len - k * c, y - len + k * s, 1]);
  }
  L.band(A, B, 0.05, 0.95);
  L.box(-0.01, len, y - 0.045, y, -0.02, 0.02, NO_TOP, 0.8, 0.75);
  if (fine) {
    const m = len * (1 - 0.85 * Math.SQRT1_2), w = 0.018;
    L.band([[0, y - 0.03 - w, 0.75], [m - w, y - m - w, 0.9]], [[0.03 + w, y, 0.75], [m + w, y - m + w, 0.9]], 0.03, 0.9);
  }
}

export function spandrel(L: Lathe, kind: 'arch' | 'frieze', len: number, y: number, h: number, fine: boolean) {
  if (kind === 'frieze') {
    const low = y - h;
    if (L.far) { card(L, 0, len, low, low + 0.1); return; }
    L.box(0, len, low, low + 0.06, -0.03, 0.03, 0, 0.9, 1);
    const n = Math.max(2, Math.round(len / (fine ? 0.16 : 0.22)));
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) * len) / n; L.box(u - 0.022, u + 0.022, low + 0.06, y, -0.022, 0.022, OPEN, 0.9, 0.7); }
    return;
  }
  const n = fine ? 10 : 6, A: Pt[] = [], B: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = Math.cos(t * Math.PI), sag = h * (1 - Math.sqrt(Math.max(0, 1 - c * c)));
    A.push([t * len, y + 0.01, 0.8]);
    B.push([t * len, y - 0.08 - sag, 1]);
  }
  L.band(A, B, 0.08, 1);
}
