import { outside, union } from '../carve.ts';
import type { Access } from '../fixes/galleries.ts';
import { at, pt2, type MeshBuf, type P3 } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import type { Balcony } from '../place.ts';
import type { Edge } from '../poly.ts';

type Deck = Extract<Access, { kind: 'gallery' }>;
type Stair = Extract<Access, { kind: 'stair' }>;
interface Row { w: { e: Edge }; s0: number; s1: number; decks: Balcony[]; stairs: Stair[] }

const UP = 0.06, DOWN = 0.14, RAIL = 1.04, INSET = 0.06;

const reached = new WeakSet<Access>();

export function openWalkways(m: Model, rows: Row[]) {
  for (const k of rows) for (const c of m.columns ?? []) if (c.under && c.wall === k.w && c.at.every((s) => s >= k.s0 - 1 && s <= k.s1 + 1)) c.at = besideLandings(k, m.doors!, c.at, c.r, c.y0 + c.h);
  const open: { e: Edge; b: Balcony }[] = [];
  for (const k of rows) for (const t of k.stairs) for (const b of k.decks) if (t.levels.slice(1).includes(b.y)) { reached.add(b.access!); open.push({ e: k.w.e, b }); }
  for (let i = 0; i < open.length; i++) {
    const { e, b } = open[i], a = b.access as Deck;
    for (const k of rows) for (const o of k.decks) {
      const c = o.access as Deck, f = k.w.e;
      if (reached.has(c) || Math.abs(o.y - b.y) > 0.05 || Math.abs(o.depth - b.depth) > 0.05 || f.tx * e.tx + f.tz * e.tz < 0.99) continue;
      const near = (s: number, u: number) => { const p = pt2(e, s), q = pt2(f, u); return Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.35; };
      if ((!a.ends[1] && !c.ends[0] && near(b.s1, o.s0)) || (!a.ends[0] && !c.ends[1] && near(b.s0, o.s1))) { reached.add(c); open.push({ e: f, b: o }); }
    }
  }
}

function besideLandings(k: Row, doors: Door[], spots: number[], r: number, top: number): number[] {
  const gaps = union(k.decks.filter((b) => top > b.y + 0.3).flatMap((b) => (b.access as Deck).gaps));
  if (!gaps.length) return spots;
  const pad = r + 0.05, inGap = (s: number) => gaps.find(([a, b]) => s > a - pad && s < b + pad);
  const ok = (s: number) => !doors.some((o) => o.wall === k.w && Math.abs(o.s - s) < o.w / 2 + r + 0.15);
  const within = (s: number) => Math.max(k.s0 + r, Math.min(k.s1 - r, s));
  return spots.map((s) => {
    const g = inGap(s);
    if (!g) return s;
    const to = [g[0] - pad - 0.01, g[1] + pad + 0.01].map(within).filter(ok).sort((p, q) => Math.abs(p - s) - Math.abs(q - s));
    return to.find((p) => !inGap(p)) ?? to.sort((p, q) => Math.abs(q - (g[0] + g[1]) / 2) - Math.abs(p - (g[0] + g[1]) / 2))[0] ?? s;
  }).sort((p, q) => p - q);
}

const ordered = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
const slab = (c: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number) => { const [a, b] = ordered(s0, s1); c.ebox(e, a, b, y - DOWN, y + UP, o0, o1); };

function guard(c: MeshBuf, e: Edge, sa: number, oa: number, sb: number, ob: number, ya: number, yb = ya, under = 0.1) {
  if (Math.hypot(sb - sa, ob - oa) < 0.2) return;
  const p = pt2(e, sa, oa), q = pt2(e, sb, ob);
  c.faceTo([at(e, sa, ya - under, oa), at(e, sb, yb - under, ob), at(e, sb, yb + RAIL, ob), at(e, sa, ya + RAIL, oa)], q[1] - p[1], 0, p[0] - q[0]);
}

function deck(c: MeshBuf, e: Edge, b: Balcony, a: Deck) {
  if (!reached.has(a)) return;
  const { s0, s1, y, depth } = b, top = y + UP, o = depth - INSET;
  slab(c, e, s0, s1, y, 0, depth);
  if (b.rail !== 'none') {
    for (const [p, q] of outside(s0, s1, union(a.gaps))) if (q - p > 0.3) guard(c, e, p, o, q, o, top);
    if (a.ends[0]) guard(c, e, s0 + INSET, 0, s0 + INSET, o, top);
    if (a.ends[1]) guard(c, e, s1 - INSET, 0, s1 - INSET, o, top);
  }
  if (a.roof) {
    const R = a.roof, yo = R.y - R.drop;
    c.faceTo([at(e, R.s0, R.y, 0), at(e, R.s1, R.y, 0), at(e, R.s1, yo, R.out), at(e, R.s0, yo, R.out)], 0, -1, 0);
  }
}

function stair(c: MeshBuf, e: Edge, b: Balcony, t: Stair) {
  const { o0, o1, run, dir, levels } = t, S = (u: number) => t.foot + dir * u, railed = b.rail !== 'none';
  const landing = (u0: number, u1: number, end: number, y: number) => {
    if (!railed) return;
    guard(c, e, S(u0), o1 - INSET, S(u1), o1 - INSET, y);
    guard(c, e, S(end), o0, S(end), o1 - INSET, y);
  };
  for (let i = 0; i < levels.length - 1; i++) {
    const y0 = levels[i] + (i ? UP : 0), y1 = levels[i + 1] + UP;
    if (i) {
      const ramp: P3[] = [at(e, S(0), y0, o0), at(e, S(run), y1, o0), at(e, S(run), y1, o1), at(e, S(0), y0, o1)];
      c.faceTo(ramp, -e.tx * dir, 1, -e.tz * dir);
      if (t.head) slab(c, e, S(run), S(run + t.head), levels[i + 1], o0, o1);
      slab(c, e, S(-t.tail), S(0), levels[i], o0, o1);
      landing(-t.tail, 0, 0.05 - t.tail, y0);
    }
    if (t.head) landing(run, run + t.head, run + t.head - 0.05, y1);
    for (const o of [o0 + INSET, o1 - INSET]) guard(c, e, S(0), o, S(run), o, y0, y1, i ? 0.25 : 0.1);
  }
}

export function walkway(c: MeshBuf, e: Edge, b: Balcony) {
  const a = b.access!;
  switch (a.kind) {
    case 'gallery': deck(c, e, b, a); return;
    case 'stair': stair(c, e, b, a); return;
    default: { const never: never = a; return never; }
  }
}
