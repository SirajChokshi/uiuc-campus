
import { noteTreads } from '../ncol4/treads.ts';
import { SURF, at, pt2, shade, type City, type Door, type Edge, type MassSite, type Model, type Surf } from './_api.ts';

const FLOOR = 0.66;
const DEEP = 1.6, HALF = 1.0;
const RUN = 8.6, GRADE = 1 / 12;
const RISER = 0.175, TREAD = 0.32, RAIL = 0.95, BAR = 0.05;

const CONCRETE: Surf = { c: 0xa9a59c, s: SURF.concrete };
const RISER_FACE: Surf = { c: shade(CONCRETE.c, 0.9), s: SURF.concrete };
const PALE: Surf = { c: 0xc9cbc8, s: SURF.metal };
const IRON: Surf = { c: 0x26282a, s: SURF.metal };

interface Way { e: Edge; mass: number; s0: number; s1: number; s2: number; top: number; foot: number; g: number; n: number; r: number }
const ways = new WeakMap<Model, Way>();

export function seatRamp(city: City, m: Model) {
  const o = m.doors?.find((d) => d.ramp && d.wall.e.nx > 0.9);
  if (!o) return;
  const e = o.wall.e, top = m.base + FLOOR, ground = (s: number, out: number) => city.groundY(...pt2(e, s, out));
  const s0 = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1)?.s0 ?? o.s - HALF, s1 = o.s + HALF;
  const most = Math.min(RUN, e.len - 0.4 - s1), under = (s: number) => Math.min(ground(s, 0.2), ground(s, DEEP)) - 0.01;
  let run = Math.min(most, (top - under(s1)) / GRADE);
  for (let i = 0; i < 4; i++) run = Math.min(most, (top - under(s1 + run)) / GRADE);
  const s2 = s1 + run, foot = Math.min(top - 0.05, under(s2));
  let g = ground(o.s, DEEP + 0.8), n = Math.max(1, Math.ceil((top - g) / RISER));
  g = Math.min(top - 0.1, ground(o.s, DEEP + (n - 1) * TREAD + 0.1));
  n = Math.max(1, Math.ceil((top - g) / RISER));
  ways.set(m, { e, mass: o.mass, s0, s1, s2, top, foot, g, n, r: (top - g) / n });
  o.rise = top - o.ground; o.kind = 'stoop'; o.depth = 0.05;
  (m.terraces ??= []).push({ at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top });
}

export function rampWay(k: MassSite) {
  const W = ways.get(k.model);
  if (!W || W.mass !== k.index) return;
  const { e, s0, s1, s2, top, foot, g, n, r } = W, m = k.m;
  const end = DEEP + (n - 1) * TREAD, toe = DEEP + n * TREAD, low = Math.min(foot, g) - 0.8;
  const P = (s: number, y: number, out: number) => at(e, s, y, out);
  const face = (pts: number[][], ds: number, dy: number, dO: number) => m.faceTo(pts.map(([s, y, o]) => P(s, y, o)), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  const deck = (a: number, b: number, o0: number, o1: number, ya: number, yb = ya) => face([[a, ya, o0], [b, yb, o0], [b, yb, o1], [a, ya, o1]], 0, 1, 0);
  const front = (a: number, b: number, out: number, ya: number, yb = ya, base = low) => face([[a, base, out], [b, base, out], [b, yb, out], [a, ya, out]], 0, 0, 1);
  const flank = (s: number, dir: number, o0: number, o1: number, y0: number, y1 = y0) => face([[s, low, o0], [s, low, o1], [s, y1, o1], [s, y0, o0]], dir, 0, 0);
  const slope = (o0: number, o1: number, y0: number, y1: number) => face([[s0, y0, o0], [s1, y0, o0], [s1, y1, o1], [s0, y1, o1]], 0, 1, 0);
  const y = (s: number) => top + ((foot - top) * (s - s1)) / (s2 - s1);
  const edge = DEEP - 0.08, stop = s2 - 0.3;

  m.paint(CONCRETE);
  deck(s0, s1, 0, DEEP, top);
  deck(s1, s2, 0, DEEP, top, foot);
  front(s1, s2, DEEP, top, foot);
  if (k.col) {
    slope(DEEP, toe, top, g);
    noteTreads(m, e, s0, s1, g, top - g, DEEP, n, TREAD);
    flank(s1, 1, DEEP, toe, top, g);
    face([[s1, top, edge], [stop, y(stop), edge], [stop, y(stop) + RAIL, edge], [s1, top + RAIL, edge]], 0, 0, 1);
    return;
  }
  if (k.lod) {
    slope(DEEP, end, top, g + r / 2); front(s0, s1, end, g + r / 2); flank(s1, 1, DEEP, end, top, g + r / 2);
    return;
  }
  for (let i = 0; i < n; i++) {
    const o0 = i ? DEEP + (i - 1) * TREAD : DEEP, o1 = DEEP + i * TREAD, h = top - i * r;
    m.paint(CONCRETE);
    if (i) { slope(o0, o1, h, h); flank(s1, 1, o0, o1, h); }
    m.paint(RISER_FACE); front(s0, s1, o1, h, h, i === n - 1 ? low : h - r);
  }
  const bar = (a: number[], b: number[], w = BAR) => m.beam(P(a[0], a[1], a[2]), P(b[0], b[1], b[2]), w);
  m.paint(PALE);
  const a = s1 + 0.05;
  bar([a, y(a) + RAIL, edge], [stop, y(stop) + RAIL, edge], 0.07);
  bar([a, y(a) + 0.12, edge], [stop, y(stop) + 0.12, edge]);
  const bays = Math.max(1, Math.round((stop - a) / 1.8));
  for (let i = 0; i <= bays; i++) { const s = a + ((stop - a) * i) / bays; bar([s, y(s), edge], [s, y(s) + RAIL, edge], 0.08); }
  if (k.fine) {
    const count = Math.floor((stop - a) / 0.2);
    for (let i = 0; i < count; i++) {
      const s = a + ((stop - a) * (i + 0.5)) / count, q = [[s - 0.025, y(s) + 0.12, edge], [s + 0.025, y(s) + 0.12, edge], [s + 0.025, y(s) + RAIL, edge], [s - 0.025, y(s) + RAIL, edge]];
      face(q, 0, 0, 1); face(q, 0, 0, -1);
    }
    bar([a, y(a) + RAIL, 0.22], [stop, y(stop) + RAIL, 0.22]);
    for (let i = 0; i <= bays; i++) { const s = a + ((stop - a) * i) / bays; bar([s, y(s) + RAIL - 0.06, 0.08], [s, y(s) + RAIL - 0.06, 0.22], 0.03); }
  }
  if (n < 3) return;
  m.paint(IRON);
  const s = s1 - 0.08, o0 = DEEP + 0.1, o1 = end - 0.1, hi = top + 0.9, lo = g + r + 0.9;
  bar([s, top - r, o0], [s, hi, o0]); bar([s, g + r, o1], [s, lo, o1]); bar([s, hi, o0], [s, lo, o1]);
}
