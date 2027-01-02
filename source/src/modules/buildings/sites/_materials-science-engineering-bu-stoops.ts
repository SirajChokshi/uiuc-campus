
import { noteTreads } from '../ncol4/treads.ts';
import { SURF, at, pt2, shade, type City, type Door, type Edge, type MassSite, type Model, type Surf } from './_api.ts';

const FLOOR = 0.66, OPENING = 3.4;
const BAY = 0.5, LAND = BAY + 1.1;
const RISER = 0.165, TREAD = 0.32;
const CHEEK = 0.25, LIP = 0.1;
const RAIL = 0.9, BAR = 0.05;
const DOOR = 0.12, LOW = 0.45;

const CONCRETE: Surf = { c: 0xa9a59c, s: SURF.concrete };
const RISER_FACE: Surf = { c: shade(CONCRETE.c, 0.9), s: SURF.concrete };
const IRON: Surf = { c: 0x26282a, s: SURF.metal };

interface Stoop { e: Edge; a: number; b: number; top: number; foot: number; n: number; r: number; railed: boolean }
const stoops = new WeakMap<Door, Stoop>();

export function seatStoop(city: City, m: Model, o: Door, hw: number) {
  const e = o.wall.e, top = m.base + FLOOR, a = o.s - hw, b = o.s + hw;
  const ground = (out: number) => (city.groundY(...pt2(e, a, out)) + city.groundY(...pt2(e, o.s, out)) + city.groundY(...pt2(e, b, out))) / 3;
  let foot = ground(LAND), n = 1;
  for (let i = 0; i < 3; i++) {
    n = Math.max(1, Math.ceil((top - foot) / RISER - 1e-6));
    foot = ground(LAND + (n - 1) * TREAD + 0.1);
  }
  foot = Math.min(foot, top - 0.1);
  n = Math.max(1, Math.ceil((top - foot) / RISER - 1e-6));
  stoops.set(o, { e, a, b, top, foot, n, r: (top - foot) / n, railed: n >= 4 });
  o.rise = top - o.ground; o.kind = 'stoop'; o.depth = 0.05; o.ramp = false;
  (m.terraces ??= []).push({ at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 1.5, hd: 1.5, top });
}

export const stoopHead = (m: Model, o: Door) => o.ground + o.rise - m.base + OPENING;

export function stoop(k: MassSite, o: Door) {
  const S = stoops.get(o);
  if (!S) return;
  const { e, a, b, top, foot, n, r, railed } = S, m = k.m;
  const end = LAND + (n - 1) * TREAD, toe = LAND + n * TREAD, low = foot - 1;
  const P = (s: number, y: number, out: number) => at(e, s, y, out);
  const deck = (s0: number, s1: number, o0: number, o1: number, y0: number, y1 = y0) => m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
  const front = (s0: number, s1: number, out: number, y0: number, y1: number) => m.faceTo([P(s0, y0, out), P(s1, y0, out), P(s1, y1, out), P(s0, y1, out)], e.nx, 0, e.nz);
  const flank = (s: number, dir: number, o0: number, o1: number, y0: number, y1 = y0, base0 = low, base1 = base0) =>
    m.faceTo([P(s, base0, o0), P(s, base1, o1), P(s, y1, o1), P(s, y0, o0)], e.tx * dir, 0, e.tz * dir);
  const nose = (out: number) => top - (Math.max(0, out - LAND) / TREAD) * r;
  const cheeks: [number, number, number][] = railed ? [[a - CHEEK, a, -1], [b, b + CHEEK, 1]] : [];
  const rails = railed ? [a + 0.1, b - 0.1] : [];
  const head = LAND - 0.3, tail = end - 0.12, tailY = nose(tail) + RAIL;

  if (k.col) {
    deck(a, b, 0, LAND, top);
    deck(a, b, LAND, toe, top, foot);
    noteTreads(m, e, a, b, foot, top - foot, LAND, n, TREAD);
    for (const [s, dir] of [[a, -1], [b, 1]]) {
      if (railed) continue;
      flank(s, dir, 0, LAND, top, top, foot - 0.5); flank(s, dir, LAND, toe, top, foot, foot - 0.5);
    }
    for (const [s0, s1, dir] of cheeks) {
      const outer = dir < 0 ? s0 : s1;
      flank(outer, dir, BAY, LAND, top + LIP, top + LIP, foot - 0.5); flank(outer, dir, LAND, end, top + LIP, nose(end) + LIP, foot - 0.5);
      front(s0, s1, end, foot - 0.5, nose(end) + LIP);
    }
    for (const s of rails) {
      flank(s, s < o.s ? 1 : -1, 0, LAND, top + RAIL, top + RAIL, top);
      flank(s, s < o.s ? 1 : -1, LAND, tail, top + RAIL, tailY, top, nose(tail));
    }
    return;
  }

  if (k.lod >= 2 || (k.lod && railed)) {
    m.paint(CONCRETE);
    const s0 = railed ? a - CHEEK : a, s1 = railed ? b + CHEEK : b;
    deck(s0, s1, BAY, LAND, top); deck(s0, s1, LAND, end, top, foot + r / 2); front(s0, s1, end, low, foot + r / 2);
    for (const [s, dir] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, low, BAY), P(s, low, end), P(s, foot + r / 2, end), P(s, top, LAND), P(s, top, BAY)], e.tx * dir, 0, e.tz * dir);
    return;
  }
  for (let i = 0; i < n; i++) {
    const o0 = i ? LAND + (i - 1) * TREAD : BAY, o1 = LAND + i * TREAD, y = top - i * r, last = i === n - 1;
    m.paint(CONCRETE); deck(a, b, o0, o1, y);
    if (!railed) { flank(a, -1, o0, o1, y); flank(b, 1, o0, o1, y); }
    m.paint(RISER_FACE); front(a, b, o1, last ? low : y - r, y);
  }
  m.paint(CONCRETE);
  for (const [s0, s1, dir] of cheeks) {
    const outer = dir < 0 ? s0 : s1, inner = dir < 0 ? s1 : s0, hi = top + LIP, lo = nose(end) + LIP;
    deck(s0, s1, BAY, LAND, hi); deck(s0, s1, LAND, end, hi, lo);
    flank(outer, dir, BAY, LAND, hi); flank(outer, dir, LAND, end, hi, lo);
    flank(inner, -dir, BAY, LAND, hi, hi, top); flank(inner, -dir, LAND, end, hi, lo, top - r, nose(end) - r);
    front(s0, s1, end, low, lo);
  }
  if (k.lod || !railed) return;

  m.paint(IRON);
  const bar = (s: number, o0: number, y0: number, o1: number, y1: number) => m.beam(P(s, y0, o0), P(s, y1, o1), BAR);
  const tread = (i: number) => LAND + (i - 0.5) * TREAD, mid = Math.round((n - 1) / 2);
  for (const s of rails) {
    bar(s, DOOR + BAR / 2, top, DOOR + BAR / 2, top + RAIL);
    bar(s, head, top, head, top + RAIL);
    bar(s, DOOR, top + RAIL, LAND, top + RAIL);
    bar(s, DOOR, top + LOW, head, top + LOW);
    bar(s, LAND, top + RAIL, tail, tailY);
    bar(s, tread(n - 1), foot + r, tread(n - 1), nose(tread(n - 1)) + RAIL);
    if (!k.fine) continue;
    bar(s, tread(mid), top - mid * r, tread(mid), nose(tread(mid)) + RAIL);
    const back = tail + 0.25;
    bar(s, tail, tailY, back, tailY);
    bar(s, back, tailY + BAR / 2, back, tailY - 0.3);
    bar(s, back, tailY - 0.3, tread(n - 1), tailY - 0.3);
  }
}
