
import { LEVEL, RISER, SILL, TREAD } from './walkin-dh.ts';
import { SMALL, shortSlope } from './walkin-dh-polish.ts';
import type { Quad } from './walkin-sill-fit.ts';

export interface Ask {
  inY: number; outY: number;
  s0: number; s1: number;
  front: number;
  outRun: number; inRun: number;
  sweep: number;
  side?: 'in' | 'out';
  landing?: number;
  prefer?: 'in' | 'out';
  sinkIn?: boolean; sinkOut?: boolean;
  head?: number;
  span?: boolean;
  ramp?: boolean;
}

export interface Tread { a0: number; a1: number; y: number }

export interface Layout {
  kind: 'steps' | 'sill' | 'ramp';
  side: 'in' | 'out';
  sunk: boolean;
  s0: number; s1: number;
  inY: number; outY: number;
  sillY: number;
  n: number; riser: number; tread: number; landing: number;
  treads: Tread[];
  a0: number; a1: number;
  through?: boolean;
  risers: { t: number; y: number }[];
  swing?: number;
  tight: boolean;
}

const CLEAR = 0.14;
export const STAND = 0.45;
const STEP_OFF = 0.36;
const GENTLE = 1 / 12, STEEP = 1 / 8, RAMP = 3;
export const HEADROOM = 1.9;
export const MOST = 1.6;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const risersFor = (rise: number) => Math.max(1, Math.ceil(Math.abs(rise) / RISER - 1e-6));

export function lay(q: Ask): Layout | null {
  const rise = q.inY - q.outY, h = Math.abs(rise);
  if (!(h > LEVEL) || h > MOST) return null;
  if (h <= SILL + 1e-6) return sill(q, h);
  const front = Math.max(0, q.front);
  if (rise < 0) {
    const run = (risersFor(h) - 1) * TREAD, low = q.head !== undefined && q.head - q.outY < HEADROOM;
    if (q.side !== 'in' && (q.side === 'out' || q.prefer === 'out' || low) && front >= run + 2 * CLEAR) return descend(q, h, front);
  }
  const natural: 'in' | 'out' = rise > 0 ? 'out' : 'in';
  const can = (k: 'in' | 'out') => k === natural || (k === 'in' ? !!q.sinkIn : !!q.sinkOut);
  const room = (k: 'in' | 'out') => (k === 'out' ? front + q.outRun : q.inRun);
  const n = risersFor(h), r = h / n;
  let tread = clamp(0.63 - 2 * r, 0.3, 0.36);
  const flight = (t: number) => (n - 1) * t;
  const need = flight(TREAD) + CLEAR + STAND;
  let side = q.side && can(q.side) ? q.side : q.prefer && can(q.prefer) ? q.prefer : natural;
  if (side !== q.side) {
    const alt = side === 'out' ? 'in' : 'out';
    if (room(side) < need && can(alt) && room(alt) >= need) side = alt;
  }
  const sunk = side !== natural, dir = side === 'out' ? 1 : -1;
  const avail = Math.max(0, room(side) - STAND);
  if (q.ramp && (!sunk || q.side === side) && h <= SMALL) {
    const s = shortSlope(h, avail, side === 'out' ? front : 0, q.landing ?? (q.span && side === 'out' && !sunk && front > 0.3 ? front + 0.05 : undefined));
    if (s) return slope(q, side, sunk, h, s.flat, s.run);
  } else if (q.ramp && (!sunk || q.side === side)) {
    const flat = q.landing !== undefined && Number.isFinite(q.landing) ? Math.max(0.05, q.landing) : 0.5;
    const run = Math.min(h / GENTLE, avail - flat, RAMP);
    if (run >= h / STEEP - 1e-6) return slope(q, side, sunk, h, flat, run);
  }
  let tight = false;
  if (flight(tread) + CLEAR > avail) tread = TREAD;
  if (flight(tread) + CLEAR > Math.max(0, room(side) - STAND * 0.5)) tight = true;

  const spare = avail - flight(tread), deep = q.sweep + 0.08;
  let landing: number, swing: number | undefined;
  const low = side === 'in' && !sunk && q.head !== undefined && q.head - q.outY < HEADROOM;
  if (q.landing !== undefined && Number.isFinite(q.landing)) {
    landing = Math.max(0.05, q.landing);
    if (q.sweep > 0 && !sunk && landing < q.sweep * 0.95) swing = -dir;
  } else if (low) { landing = CLEAR; if (q.sweep > 0) swing = 1; }
  else if (n === 1 && side === 'out' && !sunk) landing = clamp(spare, CLEAR, 0.4);
  else if (q.sweep <= 0) landing = clamp(spare, CLEAR, STEP_OFF);
  else if (spare >= deep) landing = deep;
  else if (sunk) landing = clamp(spare, CLEAR, STEP_OFF);
  else { landing = clamp(spare, CLEAR, n > 1 ? STEP_OFF : 0.22); swing = -dir; }
  if (q.landing === undefined && side === 'out' && front > landing && front <= 0.6 && spare >= front) landing = front;
  if (q.span && q.landing === undefined && side === 'out' && !sunk && front > 0.3 && front >= landing - 0.05 && spare >= front) landing = front + 0.05;

  const hi = Math.max(q.inY, q.outY), lo = Math.min(q.inY, q.outY);
  const at = (d: number) => dir * d;
  const span = (d0: number, d1: number, y: number): Tread => ({ a0: Math.min(at(d0), at(d1)), a1: Math.max(at(d0), at(d1)), y });
  const treads: Tread[] = [], edges: { t: number; near: number; far: number }[] = [];
  const near = sunk ? lo : hi, far = sunk ? hi : lo, step = sunk ? r : -r;
  for (let i = 0; i < n; i++) {
    const d0 = i ? landing + (i - 1) * tread : -0.06, d1 = landing + i * tread;
    treads.push(span(d0, d1, near + step * i));
    edges.push({ t: at(d1), near: near + step * i, far: i === n - 1 ? far : near + step * (i + 1) });
  }
  const risers = edges.map((e) => ({ t: e.t, y: dir > 0 ? e.near : e.far })).sort((p, o) => o.t - p.t);
  return {
    kind: 'steps', side, sunk, s0: q.s0, s1: q.s1, inY: q.inY, outY: q.outY, sillY: near, n, riser: r, tread, landing, treads,
    a0: Math.min(...treads.map((t) => t.a0)), a1: Math.max(...treads.map((t) => t.a1)), risers, ...(swing && { swing }), tight,
  };
}

function descend(q: Ask, h: number, front: number): Layout {
  const n = risersFor(h), r = h / n, tread = clamp((front - 2 * CLEAR) / Math.max(1, n - 1), TREAD, 0.34);
  const start = Math.max(CLEAR, Math.min(front - CLEAR - (n - 1) * tread, q.landing ?? 0.3));
  const treads: Tread[] = [], risers: { t: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a1 = start + i * tread;
    treads.push({ a0: i ? a1 - tread : -0.06, a1, y: q.inY + r * i });
    risers.unshift({ t: a1, y: q.inY + r * i });
  }
  return { kind: 'steps', side: 'out', sunk: true, s0: q.s0, s1: q.s1, inY: q.inY, outY: q.outY, sillY: q.inY, n, riser: r, tread, landing: start, through: true, treads, a0: -0.06, a1: start + (n - 1) * tread, risers, tight: false };
}

function sill(q: Ask, h: number): Layout {
  const side = q.inY > q.outY ? 'out' : 'in';
  const flat = q.landing !== undefined && Number.isFinite(q.landing) ? Math.max(0.04, q.landing) : side === 'out' ? clamp(q.front, 0.08, 0.6) : 0.08;
  return { ...slope(q, side, false, h, flat, clamp(h * 3, 0.16, 0.3)), kind: 'sill', risers: [{ t: (side === 'out' ? 1 : -1) * (flat + clamp(h * 3, 0.16, 0.3) / 2), y: q.inY }] };
}

function slope(q: Ask, side: 'in' | 'out', sunk: boolean, h: number, flat: number, run: number): Layout {
  const dir = side === 'out' ? 1 : -1, near = side === 'out' ? q.inY : q.outY;
  const a = dir * (flat + run), b = -dir * 0.06, m = Math.max(1, Math.ceil(h / 0.04));
  const risers: { t: number; y: number }[] = [];
  for (let i = 0; i < m; i++) {
    const k = (i + 0.5) / m, t = dir * (flat + run * k);
    const j = dir > 0 ? m - 1 - i : i;
    risers.push({ t, y: q.outY + ((q.inY - q.outY) * (j + 1)) / m });
  }
  risers.sort((p, o) => o.t - p.t);
  return {
    kind: 'ramp', side, sunk, s0: q.s0, s1: q.s1, inY: q.inY, outY: q.outY, sillY: near, n: 1, riser: h, tread: run, landing: flat,
    treads: [{ a0: Math.min(b, dir * flat), a1: Math.max(b, dir * flat), y: near }], a0: Math.min(a, b), a1: Math.max(a, b), risers, tight: false,
  };
}

export function surface(L: Layout, a: number): number {
  if (L.kind !== 'steps') {
    const dir = L.side === 'out' ? 1 : -1, far = L.side === 'out' ? L.outY : L.inY;
    return L.sillY + (far - L.sillY) * clamp((a * dir - L.landing) / L.tread, 0, 1);
  }
  let y = L.outY;
  for (const r of L.risers) { if (a > r.t) break; y = r.y; }
  return y;
}

export function footing(L: Layout, a: number): number {
  if (L.kind !== 'steps') return surface(L, a);
  let y = L.outY, was = L.outY;
  const half = Math.min(0.14, L.tread * 0.45);
  for (const r of L.risers) {
    const c = r.y > was ? r.t + half * 0.5 : r.t - half * 0.5;
    const k = clamp((c + half - a) / (2 * half), 0, 1);
    y += (r.y - was) * k * k * (3 - 2 * k);
    was = r.y;
  }
  return y;
}

export interface Face extends Quad { k: number[]; part: 'tread' | 'riser' | 'cheek' }

export interface Around {
  walled?: [boolean, boolean];
  base?: number;
  passage?: [number, number];
  meet?: number;
  mouth?: number;
  onTo?: number;
  cheeks?: boolean;
}

export const CHEEK = 0.16;

export function faces(L: Layout, o: Around = {}): Face[] {
  const out: Face[] = [];
  const quad = (part: Face['part'], n: number[], p: number[][], k: number[] = [1, 1, 1, 1]) => out.push({ part, n, p, k });
  const across = (part: Face['part'], a: number, dir: number, s0: number, s1: number, y0: number, y1: number, k0 = 0.62, k1 = 0.82) => {
    if (y1 - y0 > 1e-3) quad(part, [0, 0, dir], [[s0, y0, a], [s1, y0, a], [s1, y1, a], [s0, y1, a]], [k0, k0, k1, k1]);
  };
  const along = (part: Face['part'], s: number, dir: number, a0: number, a1: number, y0: number, t0: number, t1 = t0, k0 = 0.6, k1 = 0.78) => {
    if (Math.max(t0, t1) - y0 > 1e-3 && a1 - a0 > 1e-3) quad(part, [dir, 0, 0], [[s, y0, a0], [s, y0, a1], [s, t1, a1], [s, t0, a0]], [k0, k0, k1, k1]);
  };
  const over = (part: Face['part'], s0: number, s1: number, a0: number, y0: number, a1: number, y1: number, k0 = 1, k1 = 1) => {
    if (a1 < a0) { [a0, a1] = [a1, a0]; [y0, y1] = [y1, y0]; [k0, k1] = [k1, k0]; }
    if (a1 - a0 > 1e-3) quad(part, [0, 1, 0], [[s0, y0, a0], [s1, y0, a0], [s1, y1, a1], [s0, y1, a1]], [k0, k0, k1, k1]);
  };
  const hi = Math.max(L.inY, L.outY), lo = Math.min(L.inY, L.outY), base = Math.min(lo, o.base ?? lo) - 0.08;
  const dir = L.side === 'out' ? 1 : -1, { s0, s1 } = L;
  const walled = o.walled ?? [false, false];
  const sides: [number, number, boolean][] = [[s0, -1, walled[0]], [s1, 1, walled[1]]];
  const seg = (d0: number, d1: number): [number, number] => [Math.min(d0, d1), Math.max(d0, d1)];

  if (L.kind !== 'steps') {
    const b = -dir * 0.06, m = dir * L.landing, e = dir * (L.landing + L.tread), [u, v] = seg(b, m), [w, x] = seg(m, e);
    const ramp = L.kind === 'ramp';
    if (L.sunk) {
      const y = lo, z = hi + 0.004;
      over('tread', s0, s1, b, y, m, y, 0.92, 0.92);
      over('tread', s0, s1, m, y, e, z, 0.92, 1);
      for (const [s, k] of sides) { along('cheek', s, -k, u, v, y, hi + 0.01); along('cheek', s, -k, w, x, y, hi + 0.01); }
      return out;
    }
    const y = hi + 0.002;
    over('tread', s0, s1, b, y, m, y);
    if (o.passage && dir > 0 && o.passage[1] > e) over('tread', s0, s1, e, lo - 0.004, o.passage[1] + 0.05, lo - 0.004, 0.9, 0.95);
    over('tread', s0, s1, m, y, e, lo - 0.004, ramp ? 1 : 0.95, ramp ? 0.95 : 0.85);
    for (const [s, k, wall] of sides) {
      if (ramp && wall) continue;
      along('riser', s, k, u, v, base, y); along('riser', s, k, w, x, base, dir > 0 ? y : lo, dir > 0 ? lo : y);
      if (!ramp || L.riser <= SMALL) continue;
      const c = s + k * 0.1, [c0, c1] = seg(s, c), up = 0.08;
      const edge = (p: number, yp: number, q: number, yq: number) => {
        const [i0, i1] = seg(p, q), yi = p <= q ? yp : yq, yj = p <= q ? yq : yp;
        over('cheek', c0, c1, i0, yi + up, i1, yj + up);
        along('cheek', c, k, i0, i1, base, yi + up, yj + up);
        along('cheek', s, -k, i0, i1, Math.min(yi, yj) - 0.01, yi + up, yj + up);
      };
      edge(b, y, m, y); edge(m, y, e, lo);
      across('cheek', e, dir, c0, c1, base, lo + up);
    }
    return out;
  }

  const NOSE = 0.018;
  if (o.meet && dir < 0) {
    const m = Math.min(o.mouth ?? s1, s1), y = L.sillY, e = L.a1 + o.meet;
    over('tread', -m, m, L.a1, y, e, y, 0.95, 0.95);
    along('cheek', -m, 1, L.a1, e, y, Math.max(y, hi) + 0.01);
    along('cheek', m, -1, L.a1, e, y, Math.max(y, hi) + 0.01);
  }
  const step = (back: number, edge: number, y: number, below: number, first: boolean) => {
    const d = Math.sign(edge - back), len = Math.abs(edge - back), lip = edge - d * NOSE;
    const crease = first ? 0 : Math.min(0.12, len * 0.4);
    if (crease) over('tread', s0, s1, back, y, back + d * crease, y, 0.72, 1);
    over('tread', s0, s1, back + d * crease, y, lip, y);
    over('tread', s0, s1, lip, y, edge, y - NOSE, 1.12, 1.12);
    across('riser', edge, d, s0, s1, below, y - NOSE);
  };

  if (!L.sunk) {
    L.treads.forEach((t, i) => {
      const back = dir > 0 ? t.a0 : t.a1, edge = dir > 0 ? t.a1 : t.a0, next = L.treads[i + 1];
      step(back, edge, t.y, next ? next.y : base, i === 0);
    });
    if (o.passage && dir > 0 && o.passage[1] > L.a1) over('tread', s0, s1, L.a1, lo, o.passage[1] + 0.05, lo, 0.8, 0.95);
    const cheeks = (o.cheeks ?? true) && L.n >= 2;
    const end = dir > 0 ? L.a1 : L.a0, start = dir > 0 ? L.a0 : L.a1;
    const from = o.passage ? (dir > 0 ? Math.max(start, Math.min(end, o.passage[1])) : Math.min(start, Math.max(end, o.passage[0]))) : start;
    for (const [s, k, wall] of sides) {
      const flank = (a0: number, a1: number) => {
        for (const t of L.treads) { const u = Math.max(a0, t.a0), v = Math.min(a1, t.a1); if (v > u) along('riser', s, k, u, v, base, t.y); }
      };
      const [p0, p1] = seg(start, from), [c0, c1] = seg(from, end);
      if (!wall) flank(p0, p1);
      if (wall) continue;
      if (!cheeks || c1 - c0 < 0.3) { flank(c0, c1); continue; }
      const e = s + k * CHEEK, [u0, u1] = seg(s, e), top = hi + 0.07;
      const knee = dir > 0 ? clamp(L.treads[0].a1, c0, c1) : clamp(L.treads[0].a0, c0, c1);
      const foot = lo + Math.max(L.riser + 0.07, 0.24), tip = end + dir * 0.04;
      const run = (a: number, ya: number, b: number, yb: number) => {
        const [m, z] = seg(a, b), ym = a <= b ? ya : yb, yz = a <= b ? yb : ya;
        over('cheek', u0, u1, m, ym, z, yz);
        along('cheek', e, k, m, z, base, ym, yz);
        along('cheek', s, -k, m, z, base, ym, yz, 0.6, 0.85);
      };
      run(from, top, knee, top);
      run(knee, top, tip, foot);
      across('cheek', tip, dir, u0, u1, base, foot);
      across('cheek', from, -dir, u0, u1, base, top);
    }
    return out;
  }

  L.treads.forEach((t, i) => {
    const back = dir > 0 ? t.a1 : t.a0, edge = dir > 0 ? t.a0 : t.a1;
    if (i === 0) {
      over('tread', s0, s1, t.a0, t.y, t.a1, t.y, 0.9, 0.9);
    } else step(back, edge, t.y, L.treads[i - 1].y, false);
    for (const [s, k] of sides) along('cheek', s, -k, t.a0, t.a1, t.y, hi + 0.01, hi + 0.01, 0.55, 0.85);
  });
  const end = dir > 0 ? L.a1 : L.a0, last = L.treads[L.treads.length - 1];
  if (o.mouth !== undefined && !L.through) {
    const at = dir > 0 ? L.a0 : L.a1, m = o.mouth;
    if (s0 < -m) across('cheek', at, dir, s0, -m, lo, hi + 0.01);
    if (s1 > m) across('cheek', at, dir, m, s1, lo, hi + 0.01);
  }
  const top = o.onTo !== undefined && dir > 0 ? Math.max(end + 0.12, o.onTo) : end + dir * 0.12;
  step(top, end, hi + 0.004, last.y, true);
  for (const [s, k, wall] of sides) {
    if (wall) continue;
    const e = s + k * 0.1, [u0, u1] = seg(s, e), y = hi + 0.03;
    over('cheek', u0, u1, L.a0, y, L.a1, y);
    along('cheek', e, k, L.a0, L.a1, hi - 0.02, y);
    along('cheek', s, -k, L.a0, L.a1, hi, y);
  }
  return out;
}
