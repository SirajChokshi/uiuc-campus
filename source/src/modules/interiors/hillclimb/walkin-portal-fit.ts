
import type { Rise } from './walkin-dh-open.ts';
import { refit } from './walkin-dh-open-foot.ts';
import { CLEAR, HUNG, PANE, Picture, SOLID, median, paint, type Soup } from './walkin-portal-scan.ts';

export interface Box { s0: number; s1: number; y0: number; y1: number }
export interface Hole extends Box { front: number; back: number; cut: number; glass: number; door: boolean;   mask?: Uint8Array }
export const MASK_W = 256, MASK_H = 96;

export interface Asked { width: number; height: number;   drawn?: { s: number; width: number; a: number }; windows: (Box & { a: number })[];
  led?: boolean;
  head?: Box & { a: number };
  rise?: Rise; sill?: number;
  facade?: Box & { a: number };
  roomy?: (a: number, s: number) => boolean;
  swung?: Box & { a: number; clear?: Box & { a0: number; a1: number } }; }

export interface Fitted {
  door: Hole;
  inner: number;
  way: Box;
  windows: Hole[];
  filled: number;
  seen: boolean;
  leaved: boolean;
  foot?: number; head?: number;   framed?: boolean;   meet?: number;
}

export const AHEAD = 2.2, BEHIND = 1.2;
const FLUSH = 0.3;
const CELL = 0.05;
const WIDEN = 0.8;

const opaque = (k: number) => k !== CLEAR && k !== HUNG;

function depths(p: Picture, b: Box, take: (c: number) => boolean = () => true) {
  const out: number[] = []; let n = 0;
  p.each(b.s0, b.s1, b.y0, b.y1, (c) => { n++; if (p.d[c] === p.d[c] && take(c)) out.push(p.d[c]); });
  return { out, n: Math.max(1, n), share: out.length / Math.max(1, n) };
}
const core = (b: Box, k = 0.6): Box => { const m = (b.s0 + b.s1) / 2, h = ((b.s1 - b.s0) / 2) * k; return { s0: m - h, s1: m + h, y0: b.y0 + 0.45, y1: Math.min(b.y1 - 0.25, b.y0 + 1.8) }; };

export function leavesBox(leaves: Soup | null, ask: Asked): (Box & { a: number; a0: number; a1: number }) | null {
  if (!leaves?.n) return null;
  const T = leaves.t;
  let s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity, a0 = Infinity, a1 = -Infinity;
  const mids: number[] = [];
  for (let t = 0; t < leaves.n; t++) {
    const o = t * 9;
    for (let k = 0; k < 9; k += 3) { a0 = Math.min(a0, T[o + k]); a1 = Math.max(a1, T[o + k]); s0 = Math.min(s0, T[o + k + 1]); s1 = Math.max(s1, T[o + k + 1]); y0 = Math.min(y0, T[o + k + 2]); y1 = Math.max(y1, T[o + k + 2]); }
    mids.push((T[o] + T[o + 3] + T[o + 6]) / 3);
  }
  const w = s1 - s0, mid = (s0 + s1) / 2, a = median(mids);
  if (w < 0.5 || w > Math.max(ask.width * 1.6, ask.width + 0.8) || Math.abs(mid) > 0.6 || y1 - y0 < 1.5 || Math.abs(a) > 1 || a1 - a0 > 0.8) return null;
  return { s0, s1, y0: Math.min(y0, 0.05), y1, a, a0, a1 };
}

function spread(p: Picture, mid: number, least: number, most: number, ok: (i: number) => boolean): [number, number] {
  const c = p.col(mid);
  const run = (dir: number) => {
    let i = c, miss = 0, last = c;
    for (i = c + dir; i >= 0 && i < p.w && Math.abs(p.sAt(i) - mid) <= most; i += dir) {
      if (ok(i)) { last = i; miss = 0; } else if (++miss > 3 && Math.abs(p.sAt(i) - mid) > least) break;
    }
    return Math.max(least, Math.abs(p.sAt(last) - mid) + p.cell / 2);
  };
  return [mid - run(-1), mid + run(1)];
}

export function fit(ask: Asked, out: Soup, inn: Soup, leaves: Soup | null, panes: Pane[] = []): Fitted { return run(fitting(ask, out, inn, leaves, panes)); }
function run<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

export function* fitting(ask: Asked, out: Soup, inn: Soup, leaves: Soup | null, panes: Pane[] = []): Generator<void, Fitted> {
  const S = ask.swung, L = S ? { ...S, a0: S.a, a1: S.a } : leavesBox(leaves, ask);
  const inner = L ? L.a : 0;
  const way: Box = L ? { s0: L.s0, s1: L.s1, y0: S ? S.y0 : 0, y1: S ? S.y1 : Math.max(1.9, Math.min(L.y1, ask.height + 0.3)) } : { s0: -ask.width / 2, s1: ask.width / 2, y0: 0, y1: ask.height };
  let lo = way.s0 - 1.5, hi = way.s1 + 1.5, top = Math.max(3.2, way.y1 + 0.8);
  const reach = ask.led && ask.drawn ? Math.max(AHEAD, ask.drawn.a - inner + 0.6) : AHEAD, wide = ask.led ? 2.6 : 1.3;
  if (ask.drawn && ask.led) { lo = Math.min(lo, ask.drawn.s - ask.drawn.width / 2 - 0.5); hi = Math.max(hi, ask.drawn.s + ask.drawn.width / 2 + 0.5); }
  for (const w of ask.windows) { lo = Math.min(lo, w.s0 - 0.3); hi = Math.max(hi, w.s1 + 0.3); top = Math.max(top, Math.min(5, w.y1 + 0.3)); }
  for (const p of panes) if (!p.clear && Math.abs(p.s0) < 12 && Math.abs(p.s1) < 12) { lo = Math.min(lo, p.s0 - 0.05); hi = Math.max(hi, p.s1 + 0.05); top = Math.max(top, Math.min(5, p.y1 + 0.05)); }
  const pic = () => new Picture(lo, hi, -0.2, top, CELL);
  const mid = (way.s0 + way.s1) / 2, half = (way.s1 - way.s0) / 2;

  const wall = paint(pic(), inn, 1, inner - 0.45, inner + 0.6, opaque);
  yield;
  const wallBack = paint(pic(), inn, -1, inner - 0.45, inner + 0.6, opaque);
  const blocked = (c: number) => wall.d[c] === wall.d[c] || wallBack.d[c] === wallBack.d[c];
  const column = (p: Picture, i: number, y0: number, y1: number, f: (c: number) => boolean) => { let n = 0, m = 0; for (let j = p.row(y0); j <= p.row(y1); j++) { n++; if (f(j * p.w + i)) m++; } return m / n; };
  let filled = 0;
  { let n = 0, m = 0; wall.each(way.s0 + 0.12, way.s1 - 0.12, 0.4, way.y1 - 0.2, (c) => { n++; if (blocked(c)) m++; }); filled = n ? m / n : 0; }
  if (!L && filled < 0.5) {
    const [s0, s1] = spread(wall, mid, Math.min(0.4, half), half + 0.4, (i) => column(wall, i, 0.5, 1.8, blocked) < 0.4);
    if (s1 - s0 >= 0.7 && s1 - s0 < 2 * (half + 0.38)) { way.s0 = s0; way.s1 = s1; }
  }

  const front = paint(pic(), out, 1, inner - BEHIND, inner + reach, (k) => k !== HUNG);
  yield;
  const solid = paint(pic(), out, 1, inner - BEHIND, inner + reach, (k) => k === SOLID || k === PANE);
  const probe: Box = { ...way };
  if (ask.drawn && Math.abs(ask.drawn.s - mid) < wide && ask.drawn.width > 0.5 && (!ask.led || Math.abs(ask.drawn.s - mid) > 0.3 || !S)) { probe.s0 = ask.drawn.s - ask.drawn.width / 2; probe.s1 = ask.drawn.s + ask.drawn.width / 2; }
  const hit = depths(front, core(probe));
  const seen = hit.share > 0.3;
  let face = seen ? median(hit.out) : ask.drawn && ask.drawn.a > inner - BEHIND && ask.drawn.a < inner + reach ? ask.drawn.a : inner;
  if (!seen && !ask.drawn) {
    const side = [...depths(solid, { s0: way.s0 - 1, s1: way.s0 - 0.2, y0: 0.6, y1: 1.8 }).out, ...depths(solid, { s0: way.s1 + 0.2, s1: way.s1 + 1, y0: 0.6, y1: 1.8 }).out];
    if (side.length > 20) face = Math.min(median(side), inner + AHEAD);
  }
  const glazed = depths(front, core(probe), (c) => front.k[c] === CLEAR).share > 0.4;

  const box: Box = { ...way };
  const pane = seen && !glazed ? paneAt(out, (probe.s0 + probe.s1) / 2, face) : null;
  const own = seen && ask.facade && Math.abs(ask.facade.a - face) < 0.3 ? ask.facade : null;
  if (own) {
    box.s0 = own.s0; box.s1 = own.s1; box.y1 = Math.max(1.95, own.y1);
  } else if (pane && pane.s1 - pane.s0 > 0.6 && pane.s1 - pane.s0 < Math.max(ask.width, probe.s1 - probe.s0) + 0.5) {
    box.s0 = pane.s0; box.s1 = pane.s1; box.y1 = Math.max(1.95, Math.min(pane.y1, way.y1 + 0.5));
  } else if (seen) {
    const pm = (probe.s0 + probe.s1) / 2, ph = (probe.s1 - probe.s0) / 2;
    const near = (c: number) => front.d[c] === front.d[c] && Math.abs(front.d[c] - face) < 0.14 && (!glazed || front.k[c] === CLEAR);
    const [s0, s1] = spread(front, pm, Math.max(0.35, ph - 0.25), ph + 0.08, (i) => column(front, i, 0.5, 1.8, near) > 0.5);
    box.s0 = s0; box.s1 = s1;
    let j = front.row(1.7), last = j, miss = 0;
    for (; j < front.h && front.yAt(j) < way.y1 + 0.35; j++) {
      let n = 0, m = 0;
      for (let i = front.col(s0 + 0.15); i <= front.col(s1 - 0.15); i++) { n++; if (near(j * front.w + i)) m++; }
      if (m / n > 0.5) { last = j; miss = 0; } else if (++miss > 3 && front.yAt(j) > 1.95) break;
    }
    const head = front.yAt(last) + CELL / 2;
    box.y1 = Math.max(1.95, Math.min(head, way.y1 + 0.35));
    if (glazed && Math.abs(face - inner) < FLUSH) Object.assign(box, way);
  } else { box.s0 = probe.s0; box.s1 = probe.s1; }
  const proud = depths(solid, { s0: box.s0 + 0.05, s1: box.s1 - 0.05, y0: 0.3, y1: box.y1 - 0.05 }, (c) => solid.d[c] < face + 0.3).out;
  const lip = proud.length ? Math.max(face, median(proud, 0.98)) : face;

  const gap = face - inner;
  let edge = lip + 0.06;
  const flush = gap <= (pane || own ? 0.5 : FLUSH);
  if (S && !own) {
    const C = S.clear;
    if (flush) {
      const grow = glazed ? 0 : 0.1;
      box.s0 = Math.min(Math.max(box.s0, way.s0 - grow), way.s0); box.s1 = Math.max(Math.min(box.s1, way.s1 + grow), way.s1);
      box.y1 = Math.max(Math.min(box.y1, way.y1 + grow), way.y1);
      if (C && !seen) { box.s0 = Math.min(box.s0, C.s0); box.s1 = Math.max(box.s1, C.s1); box.y1 = Math.max(box.y1, C.y1); }
    }
    if (C && (!seen || C.a1 < lip + 0.5)) edge = Math.max(edge, Math.min(C.a1, Math.max(lip, inner) + 0.35));
  }
  const door: Hole = { ...box, y0: Math.min(0, way.y0) - 0.02, front: face, back: inner, cut: edge - face, glass: 0, door: true };
  if (flush) { door.front = inner; door.cut = Math.max(0.06, edge - inner); }
  if (ask.led && Math.abs((probe.s0 + probe.s1) / 2 - mid) > 0.3) {
    const shared = Math.min(probe.s1, way.s1) - Math.max(probe.s0, way.s0);
    if (shared > 0.4) { door.s0 = Math.max(Math.min(probe.s0, way.s0), way.s0 - WIDEN); door.s1 = Math.min(Math.max(probe.s1, way.s1), way.s1 + WIDEN); }
    else { door.s0 = way.s0; door.s1 = way.s1; door.y1 = way.y1; }
  }

  yield;
  const windows = ask.windows.length || panes.length ? yield* fitWindows(ask, out, inn, panes, door, pic, lo, hi) : [];
  const moved = ask.rise && refit(door, { face, lo: inner - BEHIND, hi: inner + reach, seen, head: ask.head, known: ask.sill, way, leaved: !!L, drawn: ask.drawn }, out, ask.rise);
  return { door, inner, way, windows, filled, seen, leaved: !!L, ...moved };
}

function paneAt(out: Soup, s: number, a: number): Box | null {
  const T = out.t;
  let b: Box | null = null;
  for (let t = 0; t < out.n; t++) {
    if (out.kind[t] !== PANE || Math.abs(T[t * 9] - a) > 0.05) continue;
    const o = t * 9, q = { s0: Math.min(T[o + 1], T[o + 4], T[o + 7]), s1: Math.max(T[o + 1], T[o + 4], T[o + 7]), y0: Math.min(T[o + 2], T[o + 5], T[o + 8]), y1: Math.max(T[o + 2], T[o + 5], T[o + 8]) };
    if (q.y0 > 1.2 || q.y1 < 1.2 || q.s0 > s + 0.2 || q.s1 < s - 0.2) continue;
    b = b ? { s0: Math.min(b.s0, q.s0), s1: Math.max(b.s1, q.s1), y0: Math.min(b.y0, q.y0), y1: Math.max(b.y1, q.y1) } : q;
  }
  return b;
}

export interface Pane extends Box { a: number; clear: boolean; bars: number;   must?: boolean }

export function panesOf(soup: Soup, barsOf: (t: number) => number = () => 1, must: (t: number) => boolean = () => false): Pane[] {
  const T = soup.t, out: (Pane & { area: number })[] = [];
  for (let t = 0; t < soup.n; t++) {
    const k = soup.kind[t];
    if ((k !== CLEAR && k !== PANE) || soup.face[t] === -1) continue;
    const o = t * 9, a0 = Math.min(T[o], T[o + 3], T[o + 6]), a1 = Math.max(T[o], T[o + 3], T[o + 6]);
    if (a1 - a0 > 0.08) continue;
    const s0 = Math.min(T[o + 1], T[o + 4], T[o + 7]), s1 = Math.max(T[o + 1], T[o + 4], T[o + 7]), y0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), y1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
    const area = Math.abs((T[o + 4] - T[o + 1]) * (T[o + 8] - T[o + 2]) - (T[o + 7] - T[o + 1]) * (T[o + 5] - T[o + 2])) / 2;
    if (area < 1e-4) continue;
    const clear = k === CLEAR, a = (a0 + a1) / 2;
    const same = out.find((p) => p.clear === clear && Math.abs(p.a - a) < (clear ? 0.08 : 0.03) && (clear
      ? s0 < p.s1 + 0.2 && s1 > p.s0 - 0.2 && y0 < p.y1 + 0.2 && y1 > p.y0 - 0.2
      : Math.abs(s0 - p.s0) < 0.01 && Math.abs(s1 - p.s1) < 0.01 && Math.abs(y0 - p.y0) < 0.01 && Math.abs(y1 - p.y1) < 0.01));
    if (same) { same.s0 = Math.min(same.s0, s0); same.s1 = Math.max(same.s1, s1); same.y0 = Math.min(same.y0, y0); same.y1 = Math.max(same.y1, y1); same.area += area; }
    else out.push({ s0, s1, y0, y1, a, clear, bars: clear ? 0 : barsOf(t), area, ...(must(t) && { must: true }) });
  }
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const p = out[i], q = out[j];
    if (!p.clear || !q.clear || Math.abs(p.a - q.a) > 0.08 || q.s0 > p.s1 + 0.2 || q.s1 < p.s0 - 0.2 || q.y0 > p.y1 + 0.2 || q.y1 < p.y0 - 0.2) continue;
    p.s0 = Math.min(p.s0, q.s0); p.s1 = Math.max(p.s1, q.s1); p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1); p.area += q.area;
    out.splice(j, 1); j = i;
  }
  return out.filter((p) => (p.clear || p.area > 0.9 * (p.s1 - p.s0) * (p.y1 - p.y0)) && p.s1 - p.s0 > 0.3 && p.y1 - p.y0 > 0.3);
}

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.s1, b.s1) - Math.max(a.s0, b.s0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const areaOf = (b: Box) => Math.max(0, b.s1 - b.s0) * Math.max(0, b.y1 - b.y0);

export function without(b: Box, cut: Box): Box[] {
  if (overlap(b, cut) <= 0) return [b];
  const out: Box[] = [];
  if (cut.s0 > b.s0) out.push({ ...b, s1: cut.s0 });
  if (cut.s1 < b.s1) out.push({ ...b, s0: cut.s1 });
  if (cut.y1 < b.y1) out.push({ s0: Math.max(b.s0, cut.s0), s1: Math.min(b.s1, cut.s1), y0: cut.y1, y1: b.y1 });
  return out;
}

export function* fitFront(ask: Asked, out: Soup, inn: Soup, panes: Pane[]): Generator<void, Hole[]> {
  let lo = 0, hi = 0, top = 3.2;
  for (const w of [...ask.windows, ...panes.filter((p) => !p.clear)]) { lo = Math.min(lo, w.s0 - 0.3); hi = Math.max(hi, w.s1 + 0.3); top = Math.max(top, Math.min(5, w.y1 + 0.3)); }
  const none: Hole = { s0: 0, s1: 0, y0: -9, y1: -9, front: 0, back: 0, cut: 0, glass: 0, door: true };
  return yield* fitWindows(ask, out, inn, panes, none, () => new Picture(lo, hi, -0.2, top, CELL), lo, hi);
}

interface Part extends Box { a: number; clear: boolean; bars: number }

function* fitWindows(ask: Asked, out: Soup, inn: Soup, panes: Pane[], door: Hole, pic: () => Picture, lo: number, hi: number): Generator<void, Hole[]> {
  const cache = new Map<number, { behind: Picture; block: Picture }>();
  const at = (a: number) => {
    const key = Math.round(a * 5);
    let c = cache.get(key);
    if (!c) cache.set(key, (c = {
      behind: paint(pic(), out, 1, a - 1.5, a - 0.04, (k) => k === SOLID),
      block: paint(pic(), inn, 1, Math.max(Math.min(a, door.back), a - 0.5) - 0.6, a + 1.5, opaque),
    }));
    return c;
  };
  const around: Box = { s0: door.s0 - 0.02, s1: door.s1 + 0.02, y0: -1, y1: door.y1 + 0.02 };
  const roomy = (b: Box, a: number) => {
    if (!ask.roomy) return 1;
    let n = 0;
    for (let i = 0; i < 5; i++) if (ask.roomy(Math.min(a, door.back) - 1.2, b.s0 + ((b.s1 - b.s0) * (i + 0.5)) / 5)) n++;
    return n / 5;
  };
  const parts: Part[] = [];
  for (const p of panes) {
    if (p.s1 < lo || p.s0 > hi) continue;
    if (!cache.has(Math.round(p.a * 5))) yield;
    if (p.a - door.back > 0.6 && !p.must && ((!p.clear && door.front > door.back) || !ask.windows.some((w) => Math.abs(w.a - p.a) < 0.5))) continue;
    if (p.clear) {
      for (const w of ask.windows) {
        if (Math.abs(w.a - p.a) > 1.6) continue;
        const q = { s0: Math.max(p.s0, w.s0 - 0.15, lo), s1: Math.min(p.s1, w.s1 + 0.15, hi), y0: Math.max(p.y0, w.y0 - 0.15, 0.05), y1: Math.min(p.y1, w.y1 + 0.15) };
        if (areaOf(q) < 0.3) continue;
        for (const b of without(q, around)) {
          if (b.s1 - b.s0 < 0.25 || b.y1 - b.y0 < 0.25 || roomy(b, p.a) < 0.6) continue;
          const C = at(p.a), t = trim(C.block, b, (c) => !(C.block.d[c] === C.block.d[c]));
          if (!t || depths(C.block, t).share > 0.4) continue;
          if (parts.some((f) => overlap(f, t) > 0.5 * Math.min(areaOf(f), areaOf(t)))) continue;
          parts.push({ ...t, a: p.a, clear: true, bars: 0 });
        }
      }
    } else {
      if (p.s0 < lo - 0.01 || p.s1 > hi + 0.01 || overlap(p, around) > 0) continue;
      if (roomy(p, p.a) < (p.must ? 0.4 : 0.6)) continue;
      const backed = ask.windows.reduce((s, w) => s + (Math.abs(w.a - p.a) < 2 ? overlap(p, { s0: w.s0 - 0.3, s1: w.s1 + 0.3, y0: w.y0 - 0.4, y1: w.y1 + 0.4 }) : 0), 0);
      const shut = depths(at(p.a).block, p).share;
      if (p.must ? shut > 0.8 : backed > areaOf(p) * 0.4 ? shut > 0.45 : shut > 0.15) continue;
      parts.push({ s0: p.s0, s1: p.s1, y0: p.y0, y1: p.y1, a: p.a, clear: false, bars: p.bars });
    }
  }
  const groups: Part[][] = [];
  for (const p of parts) {
    const g = groups.find((q) => q[0].clear === p.clear && Math.abs(q[0].a - p.a) < (p.clear ? 0.08 : 0.02) && (p.clear || Math.max(...q.map((o) => o.s1), p.s1) - Math.min(...q.map((o) => o.s0), p.s0) < 10));
    if (g) g.push(p); else groups.push([p]);
  }
  yield;
  const found: Hole[] = groups.map((g) => {
    const b = { s0: Math.min(...g.map((p) => p.s0)), s1: Math.max(...g.map((p) => p.s1)), y0: Math.min(...g.map((p) => p.y0)), y1: Math.max(...g.map((p) => p.y1)) };
    const a = g[0].a, clear = g[0].clear;
    let cut = 0.012;
    if (clear) {
      const C = at(a), back = g.flatMap((p) => depths(C.behind, p).out), n = g.reduce((s, p) => s + depths(C.behind, p).n, 0);
      cut = back.length > n / 2 ? -Math.max(0.05, Math.min(0.1, a - median(back, 0.9) - 0.03)) : -0.1;
    }
    const h: Hole = { ...b, front: a, back: a, cut, glass: clear ? 0 : 1, door: false };
    if (!clear || g.length > 1) h.mask = outline(b, g);
    return h;
  });
  const mid = (door.s0 + door.s1) / 2, off = (h: Hole) => Math.max(h.s0 - mid, mid - h.s1, 0);
  return found.sort((x, y) => off(x) - off(y));
}

function outline(b: Box, parts: readonly (Box & { clear: boolean; bars: number })[]): Uint8Array {
  const m = new Uint8Array(MASK_W * MASK_H), cw = (b.s1 - b.s0) / MASK_W, ch = (b.y1 - b.y0) / MASK_H;
  for (const p of parts) {
    const e = p.clear ? 0 : 0.035, n = Math.max(1, p.bars), w = (p.s1 - p.s0) / n;
    const i0 = Math.max(0, Math.floor((p.s0 - b.s0) / cw)), i1 = Math.min(MASK_W - 1, Math.ceil((p.s1 - b.s0) / cw));
    const j0 = Math.max(0, Math.floor((p.y0 - b.y0) / ch)), j1 = Math.min(MASK_H - 1, Math.ceil((p.y1 - b.y0) / ch));
    for (let j = j0; j <= j1; j++) {
      const y = b.y0 + (j + 0.5) * ch;
      if (y < p.y0 + e || y > p.y1 - e) continue;
      for (let i = i0; i <= i1; i++) {
        const x = b.s0 + (i + 0.5) * cw - p.s0, k = Math.min(n - 1, Math.floor(x / w)), u = x - k * w;
        if (x >= 0 && u >= e && u <= w - e) m[j * MASK_W + i] = 255;
      }
    }
  }
  return m;
}

function trim(p: Picture, b: Box, free: (c: number) => boolean): Box | null {
  let i0 = p.col(b.s0), i1 = p.col(b.s1), j0 = p.row(b.y0), j1 = p.row(b.y1);
  const col = (i: number) => { let m = 0; for (let j = j0; j <= j1; j++) if (free(j * p.w + i)) m++; return m / (j1 - j0 + 1); };
  const row = (j: number) => { let m = 0; for (let i = i0; i <= i1; i++) if (free(j * p.w + i)) m++; return m / (i1 - i0 + 1); };
  for (let k = 0; k < 400 && i1 - i0 > 4 && j1 - j0 > 4; k++) {
    const e = [col(i0), col(i1), row(j0), row(j1)], w = Math.min(...e);
    if (w >= 0.4) break;
    const q = e.indexOf(w);
    if (q === 0) i0++; else if (q === 1) i1--; else if (q === 2) j0++; else j1--;
  }
  if (i1 - i0 <= 4 || j1 - j0 <= 4) return null;
  const h = p.cell / 2;
  return { s0: i0 === p.col(b.s0) ? b.s0 : p.sAt(i0) - h, s1: i1 === p.col(b.s1) ? b.s1 : p.sAt(i1) + h, y0: j0 === p.row(b.y0) ? b.y0 : p.yAt(j0) - h, y1: j1 === p.row(b.y1) ? b.y1 : p.yAt(j1) + h };
}
