
import { inPolygon } from '../../../../core/geo.ts';
import { porchSpan } from '../../fixes/porch-fit.ts';
import { SURF, at, pt2, type MeshBuf, type Surf } from '../../mesh.ts';
import type { City, Door, Model } from '../../model.ts';
import type { Edge } from '../../poly.ts';

const STEP = 0.08;
const RISER = 0.17, TREAD = 0.32;
const SLACK = 0.06;
const MOST = 0.4;
const DECK = 0.12, LANDING = 0.06;
const LEAF = 2;
const PAVE = 0.04;
const CONCRETE: Surf = { c: 0xa8a49b, s: SURF.concrete };

type Ground = (s: number, o: number) => number;
type Landing = [number, number, number];

interface Footing {
  low: number;
  walk?: { s0: number; s1: number; depth: number; ground: Ground };
}
const footings = new WeakMap<Door, Footing>();

function range(g: Ground, s0: number, s1: number, o0: number, o1: number) {
  let lo = Infinity, hi = -Infinity;
  const n = Math.min(24, Math.max(2, Math.ceil((s1 - s0) / 1.5))), k = o1 > o0 ? 2 : 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) {
    const y = g(s0 + ((s1 - s0) * i) / n, k ? o0 + ((o1 - o0) * j) / k : o0);
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  return { lo, hi };
}

const runOf = (o: Door) => o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0];

function landingOf(o: Door): Landing | undefined {
  const a = o.s - o.w / 2, b = o.s + o.w / 2, K = o.cols;
  const wide = (w: number, d: number): Landing => [a - w, b + w, d];
  switch (o.kind) {
    case 'flush': return wide(0.4, 0.8);
    case 'stoop': return wide(0.4, Math.min(1.2, o.depth));
    case 'recess': return wide(o.wall.style.arch === 'house' ? 0.2 : 0.35, 1);
    case 'awning': return wide(0.4, 1);
    case 'surround': case 'arch': return wide(1, 1.2);
    case 'canopy': return wide(0.6, 1.2);
    case 'vestibule': return o.src.treatment === 'revolving' ? wide(0.6, Math.min(1.3, o.w / 2 + 0.2) * 2 + 0.3) : wide(0.5, Math.min(o.depth, 1.4) + 0.4);
    case 'porch': return wide(0.4, o.depth);
    case 'portico':
      if (K?.arc) return undefined;
      if (K) return [Math.min(K.at[0] - K.r - 0.1, a - 0.3) - 0.2, Math.max(K.at[K.at.length - 1] + K.r + 0.1, b + 0.3) + 0.2, o.depth + 0.2];
      return [o.s - o.span / 2 - 0.2, o.s + o.span / 2 + 0.2, o.depth + 0.2];
    case 'store': case 'garage': return undefined;
    default: { const never: never = o.kind; return never; }
  }
}

const headroom = (o: Door) => Math.min(MOST, Math.max(0, o.h - LEAF));

function reseat(o: Door, ground: number, sill: number) {
  const was = o.ground + o.rise, up = sill - was;
  o.h -= up;
  o.ground = ground; o.rise = Math.max(0, sill - ground);
  const K = o.cols;
  if (K && up) { K.h -= up; K.y0 = sill; }
}

function footOf(g: Ground, [a, b, d]: Landing, top: number, guess: number) {
  const mid = (a + b) / 2, w = Math.min(1.5, (b - a) / 2 - 0.1);
  let foot = guess;
  for (let i = 0; i < 3; i++) {
    const n = Math.max(1, Math.ceil((top - foot) / RISER)), end = d + (n - 1) * TREAD + 0.1;
    const { lo, hi } = range(g, mid - w, mid + w, end, end);
    foot = (lo + hi) / 2;
    if (!i && Math.abs(foot - guess) < SLACK) return guess;
  }
  return Math.min(guess + MOST, Math.max(guess - MOST, foot));
}

const sillOver = (lo: number, hi: number) => Math.max((lo + hi) / 2, Math.min(hi, lo + 0.1));

function freePosts(m: Model, o: Door, g: Ground, [pa, pb]: [number, number], lo: number) {
  const K = o.cols!, top = o.ground + o.rise, a = K.at[0], b = K.at[K.at.length - 1];
  const over = o.shade?.kind === 'canopy' ? o.shade
    : o.wall.fit?.balconies.find((k) => k.kind === 'balcony' && k.y > top + 2 && k.y < top + K.h + 0.8 && k.depth > K.out - 0.3 && k.s0 < a + 1 && k.s1 > b - 1);
  if (over) { K.under = true; K.h = over.y - K.y0; }
  K.door = undefined; o.cols = undefined;
  const doors = m.doors!.filter((p) => p.wall === o.wall);
  K.at = K.at.map((s) => { const p = doors.find((q) => Math.abs(q.s - s) < q.w / 2 + K.r + 0.1); return p ? p.s + (s < p.s ? -1 : 1) * (p.w / 2 + K.r + 0.2) : s; });
  o.kind = o.shade ? (o.shade.kind === 'awning' ? 'awning' : 'canopy') : 'flush';
  o.depth = o.shade ? o.shade.depth : 1.3; o.span = o.shade ? o.shade.s1 - o.shade.s0 : o.w + 1;
  footings.set(o, { low: lo - 0.3, walk: { s0: pa, s1: pb, depth: K.out + K.r + 0.1, ground: g } });
}

function fitPorch(m: Model, o: Door, g: Ground, L: Landing) {
  const run = runOf(o);
  if (!run) return;
  const span = porchSpan(o, run), top = o.ground + o.rise;
  const { lo, hi } = range(g, span[0], span[1], 0.2, o.depth);
  const level = o.rise < STEP;
  if (level && o.cols && o.src.treatment !== 'porch' && !o.cols.pediment) {
    freePosts(m, o, g, span, lo);
    fitLevel(o, g, landingOf(o)!);
    return;
  }
  let sill = top;
  if (top < hi + DECK - SLACK || level) sill = top + Math.min(headroom(o), Math.max(0, hi + DECK - top));
  let foot = footOf(g, L, sill, o.ground);
  if (sill === top && foot === o.ground && !level) return;
  foot = Math.min(foot, sill - (o.rise > 0.3 ? 0.31 : STEP + 0.01));
  reseat(o, foot, sill);
}

function fitFlight(o: Door, g: Ground, L: Landing) {
  const top = o.ground + o.rise;
  let sill = top;
  const { hi } = range(g, L[0], L[1], 0.2, L[2]);
  if (top < hi + SLACK / 2) sill = top + Math.min(headroom(o), hi + LANDING - top);
  let foot = footOf(g, L, sill, o.ground);
  if (sill === top && foot === o.ground) return;
  if (sill - foot < STEP) {
    if (o.kind !== 'portico' && o.kind !== 'vestibule' && !o.cols) {
      const door = range(g, o.s - o.w / 2, o.s + o.w / 2, 0.25, 0.25).hi;
      const y = Math.min(top + headroom(o), Math.max(top - 0.1, door));
      reseat(o, y, y);
      return;
    }
    foot = sill - STEP - 0.01;
  }
  reseat(o, foot, sill);
}

function fitLevel(o: Door, g: Ground, L: Landing) {
  const top = o.ground + o.rise;
  if (o.kind === 'vestibule' && o.src.entryBox) return;
  if (o.kind === 'vestibule') {
    const { lo, hi } = range(g, L[0], L[1], 0.2, L[2]);
    if (top - lo < SLACK && hi - top < SLACK) return;
    const sill = Math.max(top, Math.min(top + headroom(o), hi + LANDING));
    reseat(o, Math.min(footOf(g, L, sill, lo), sill - STEP - 0.01), sill);
    return;
  }
  if (o.cols || o.kind === 'portico') return;
  const { lo, hi } = range(g, o.s - o.w / 2, o.s + o.w / 2, 0.25, 0.25);
  if (hi - top < SLACK && top - lo < 0.08) return;
  const y = Math.min(top + headroom(o), Math.max(top - MOST, sillOver(lo, hi)));
  if (Math.abs(y - top) > 0.02) reseat(o, y, y);
}

function fitGarage(o: Door, g: Ground) {
  const top = o.ground + o.rise, { lo, hi } = range(g, o.s - o.w / 2, o.s + o.w / 2, 0.2, 0.2);
  if (hi - top < SLACK && top - lo < SLACK) return;
  const y = hi - top < SLACK ? top : Math.min(top + headroom(o), hi);
  if (y > top) reseat(o, y, y);
  if (y - lo > 0.02 && (o.leaf === 'overhead' || o.leaf === 'open')) footings.set(o, { low: lo - 0.3 });
}

export function footing(buf: MeshBuf, o: Door, e: Edge, y: number, off: number, far: boolean) {
  const F = footings.get(o);
  if (!F) return;
  const { low, walk } = F;
  if (walk) {
    const g = walk.ground;
    const n = Math.min(far ? 4 : 16, Math.max(1, Math.ceil((walk.s1 - walk.s0) / 2))), S = (i: number) => walk.s0 + ((walk.s1 - walk.s0) * i) / n, d = walk.depth;
    buf.paint(CONCRETE);
    let a0 = g(S(0), 0) + PAVE, a1 = g(S(0), d) + PAVE;
    buf.faceTo([at(e, S(0), low, 0), at(e, S(0), a0, 0), at(e, S(0), a1, d), at(e, S(0), low, d)], -e.tx, 0, -e.tz);
    for (let i = 1; i <= n; i++) {
      const s = S(i - 1), t = S(i), b0 = g(t, 0) + PAVE, b1 = g(t, d) + PAVE;
      buf.faceTo([at(e, s, a0, 0), at(e, t, b0, 0), at(e, t, b1, d), at(e, s, a1, d)], 0, 1, 0);
      buf.wall(e, s, t, low, a1, s, 0, d, b1, low);
      a0 = b0; a1 = b1;
    }
    buf.faceTo([at(e, S(n), low, 0), at(e, S(n), a0, 0), at(e, S(n), a1, d), at(e, S(n), low, d)], e.tx, 0, e.tz);
    return;
  }
  if (low >= y) return;
  const a = o.s - o.w / 2, b = o.s + o.w / 2, open = o.leaf === 'open', w = open ? 0.2 : 0.12, d = off + (open ? 0.15 : 0.05);
  buf.paint(open ? { c: 0x151515, s: SURF.plain } : { c: o.color, s: SURF.siding }).wall(e, a, b, low, y, 0, low - y, off);
  buf.paint(open ? { c: 0x2e3033, s: SURF.metal } : o.wall.style.trim).ebox(e, a - w, a, low, y, 0, d, 3);
  buf.ebox(e, b, b + w, low, y, 0, d, 3);
}

export function fitEntrances(city: City, m: Model) {
  if (!m.doors?.length || m.terraces?.length) return;
  for (const o of m.doors) {
    if (o.seat || o.ramp || o.kind === 'store' || o.cols?.arc) continue;
    const e = o.wall.e, before = pt2(e, o.s, 1);
    if (m.masses.some((q, i) => q.grounded && (q.kind === 'porch' || m.detail?.[i]?.style.arch === 'canopy') && inPolygon(q.poly, ...before))) continue;
    if (m.detail?.[o.mass]?.hollows?.length) continue;
    const g: Ground = (s, d) => city.groundY(...pt2(e, s, d));
    if (o.kind === 'garage') { fitGarage(o, g); continue; }
    const L = landingOf(o);
    if (!L) continue;
    if (o.kind === 'porch') fitPorch(m, o, g, L);
    else if (o.rise >= STEP) fitFlight(o, g, L);
    else fitLevel(o, g, L);
  }
}
