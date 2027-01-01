import type { DoorOpts } from '../realism/mf-craft-doors.ts';
import { emit, entryFrame, tone, type Pen } from '../realism/mf-craft-entry2-core.ts';
import { flightOf, entrySteps, type StepsOpts } from '../realism/mf-craft-entry2-steps.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import { SURF as S, type MassSite, type P3, type Surf } from './_api.ts';
import { ALL, B, IRON, L, R, T, paint, porchLight, shed, shut, type Face, type Opening, type P2, type Plane, type Rect, type Work } from './_703-south-randolph-street-kit.ts';

export type { Pen };
export const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
export const CAST = paint(0xa3a097, S.dressed);
const DARK = paint(0x1b1c1d), GREY = paint(0x9a9d9e, S.metal);

export function pen(W: Work, F: Plane, f: (g: Pen) => void, i = 0, upto = 1) {
  W.on((k) => { if (k.lod <= upto) emit(entryFrame(k, F.e, F.base), undefined, f); }, i);
}
export function letter(W: Work, F: Plane, f: (on: Signs.Frame, k: MassSite) => void, i = 0) {
  W.on((k) => { if (k.lod === 0) f(Signs.frame(k, F.e, F.base), k); }, i);
}

export interface Home { W: Work; lap: Surf; trim: Surf; base: Surf; roof: Surf; sash: number; floor: number; door: number; upper?: CW.Grid }


const PITCH = 0.11, LIP = 0.022, ROOT = 0.014, SHADE = 0.5;

function board(g: Pen, look: Surf, row: number, a0: number, b0: number, a1: number, b1: number, y0: number, y1: number, dirt = 1, o = 0) {
  if (b0 - a0 < 0.01 || y1 - y0 < 0.008) return;
  g.wood(paint(tone(look, (0.975 + hash(row, 3.1) * 0.04) * dirt).c), 1);
  g.q([a0, y0, o + LIP], [b0, y0, o + LIP], [b1, y1 + 0.012, o + ROOT], [a1, y1 + 0.012, o + ROOT], [0, 0.16, 1], 1, SHADE);
}

export function laps(g: Pen, look: Surf, base: number, s0: number, s1: number, h0: number, h1: number, holes: Rect[] = [], foot = h0, o = 0) {
  const near = holes.filter((r) => r[1] > s0 && r[0] < s1 && r[3] > h0 && r[2] < h1).sort((p, q) => p[0] - q[0]);
  for (let row = Math.floor((h0 + base) / PITCH); row * PITCH - base < h1 - 0.005; row++) {
    const y0 = Math.max(h0, row * PITCH - base), y1 = Math.min(h1, (row + 1) * PITCH - base);
    if (y1 - y0 < 0.008) continue;
    const dirt = 1 - 0.13 * Math.max(0, 1 - (y0 - foot) / 0.5);
    const lay = (a: number, b: number, p = y0, q = y1) => board(g, look, row, a, b, a, b, p, q, dirt, o);
    let a = s0;
    for (const r of near) {
      if (r[3] <= y0 || r[2] >= y1) continue;
      const p = Math.max(a, r[0]), q = Math.min(s1, r[1]);
      if (q <= p) continue;
      lay(a, p);
      lay(p, q, y0, Math.min(y1, r[2])); lay(p, q, Math.max(y0, r[3]), y1);
      a = q;
    }
    lay(a, s1);
  }
}

export function gableLaps(g: Pen, look: Surf, base: number, c: number, hw: number, y: number, rise: number, o = 0) {
  const half = (h: number) => hw * Math.max(0, 1 - (h - y) / rise);
  for (let row = Math.floor((y + base) / PITCH); row * PITCH - base < y + rise - 0.03; row++) {
    const y0 = Math.max(y, row * PITCH - base), y1 = Math.min(y + rise - 0.01, (row + 1) * PITCH - base);
    board(g, look, row, c - half(y0), c + half(y0), c - half(y1), c + half(y1), y0, y1, 1, o);
  }
}

const bare = new WeakMap<Face, Rect[]>();
export const openings = (F: Face): Rect[] => [...(bare.get(F) ?? []), ...(F.w.fit?.cuts ?? []).filter((c) => !c.coat).map((c): Rect => [c.s0, c.s1, c.y0 - F.base, c.y1 - F.base])];


export function casing(g: Pen, r: Rect, look: Surf, w = 0.1, o = 0) {
  const [s0, s1, h0, h1] = r, a = s0 - w, z = s1 + w, d = o + 0.045;
  g.wood(look, 2);
  if (!g.hi) { g.frame(a, z, h0 - 0.08, h1 + w, w, o + 0.04, o, 1, ALL, 0.08, false); return; }
  g.frame(a, z, h0, h1 + w, w, d, o, 1, L | R | T, 0, false);
  g.ring(s0, s1, h0, h1, d, 0.012, o - 0.04, true, 0.85, 0.7, L | R | T);
  g.ring(a, z, h0, h1 + w, d, 0, o, false, 0.95, 0.8, L | R | T);
  g.wood(tone(look, 0.97), 1);
  if (g.close) {
    g.run(a - 0.025, z + 0.025, [[o - 0.04, h0 - 0.05], [o + 0.075, h0 - 0.05], [o + 0.075, h0 - 0.015], [o - 0.04, h0 + 0.012]]);
    g.wood(tone(look, 0.95), 1).box(a + 0.01, z - 0.01, h0 - 0.13, h0 - 0.05, o, o + 0.032, 0, L | R | B, 0.92);
  } else g.front(a - 0.02, z + 0.02, h0 - 0.08, h0, d + 0.01, 0.9);
}

const blindsFor = (F: Plane, c: number, y: number): CW.Light => {
  const r = hash(c * 1.7 + F.e.nx * 5 + F.e.nz * 9, y);
  return r < 0.45 ? { blinds: 0.2 + hash(y, c) * 0.4 } : {};
};

export function sashes(h: Home, F: Face, c: number, w: number, y: number, tall: number, n = 1, more: CW.WindowOpts = {}): Rect {
  const kind = more.kind ?? 'hung', rows = kind === 'hung' ? 2 : 1;
  const o: Opening = F.one(c, w, y, tall, { frame: h.sash, cols: n, rows, recess: 0.1, frameW: 0.05, lit: 0.45 }, F.wall, 0.04);
  const r: Rect = [o.s0, o.s1, o.h0, o.h1];
  const lights = Array.from({ length: n }, (_, j): CW.Light => ({ kind, upper: h.upper, ...blindsFor(F, c + j, y) }));
  const opts: CW.WindowOpts = { frame: h.sash, frameW: 0.05, mullion: 0.13, lit: 0.45, blindSurf: 0xb4afa4, lights, ...more };
  F.on((k) => { if (k.lod === 0) CW.refit(CW.on(k, F.w), { s0: r[0], s1: r[1], y0: r[2], y1: r[3] }, opts); });
  pen(h.W, F, (g) => casing(g, r, h.trim), F.i);
  return r;
}

export function setSash(h: Home, P: Plane, c: number, w: number, y: number, tall: number, more: CW.WindowOpts = {}): Rect {
  const r: Rect = [c - w / 2, c + w / 2, y, y + tall];
  const opts: CW.WindowOpts = { mount: 'open', depth: 0.1, kind: 'hung', frame: h.sash, frameW: 0.05, sill: false, reveal: h.trim, lit: 0.45, blindSurf: 0xb4afa4, lights: [{ kind: 'hung', upper: h.upper, ...blindsFor(P, c, y) }], ...more };
  h.W.on((k) => CW.window(CW.on(k, P.e), { s0: r[0], s1: r[1], y0: r[2], y1: r[3] }, opts));
  pen(h.W, P, (g) => casing(g, r, h.trim));
  return r;
}

export function sided(g: Pen, h: Home, base: number, s0: number, s1: number, h0: number, h1: number, r?: Rect) {
  if (g.hi) { laps(g, h.lap, base, s0, s1, h0, h1, r ? [r] : [], h0, -ROOT); return; }
  g.use(h.lap);
  if (!r || g.lod > 1) { g.front(s0, s1, h0, h1, 0); return; }
  g.front(s0, r[0], h0, h1, 0); g.front(r[1], s1, h0, h1, 0); g.front(r[0], r[1], h0, r[2], 0); g.front(r[0], r[1], r[3], h1, 0);
}


export interface Dress { ends?: [boolean, boolean]; frieze?: [number, number][]; always?: boolean; vents?: boolean; skip?: Rect[]; top?: number }

export function dress(h: Home, F: Face, o: Dress = {}) {
  const fl = h.floor - 0.1, ends = o.ends ?? [true, true], top = o.top ?? F.top, ceil = top - 0.2;
  F.coat(0, F.len, F.foot, fl, h.base);
  const holes = [...openings(F), ...(o.skip ?? [])];
  const runs = F.w.runs.map((r): [number, number, number] => [r.s0, r.s1, Math.max(fl, r.hide - F.base)]).filter((r) => r[2] < top - 0.05);
  const vents = o.vents === false ? [] : F.holes.filter((q) => q.h0 < h.floor + 2).map((q) => (q.s0 + q.s1) / 2);
  const clear = (y0: number, y1: number, a: number, z: number) => F.free(y0, y1, a, z);
  const table = runs.filter((r) => r[2] <= fl).flatMap((r) => clear(fl - 0.1, fl + 0.1, r[0], r[1]));
  pen(h.W, F, (g) => {
    if (g.hi && (g.close || o.always)) for (const [a, z, y] of runs) laps(g, h.lap, F.base, a, z, y, top, holes, fl + 0.1);
    g.wood(tone(h.trim, 0.94), 1);
    for (const [a, z] of table) g.box(a, z, fl - 0.05, fl + 0.1, 0, 0.045, 0.006, L | R | T | B);
    g.wood(h.trim, 2);
    if (ends[0]) g.box(-0.036, 0.11, fl + 0.1, ceil, 0, 0.036, 0.005, L | R);
    if (ends[1]) g.box(F.len - 0.11, F.len + 0.036, fl + 0.1, ceil, 0, 0.036, 0.005, L | R);
    g.wood(h.trim, 1);
    for (const [a, z] of o.frieze ?? [[0, F.len]]) g.box(a, z, top - 0.4, ceil, 0, 0.04, 0, B | L | R, 0.92);
    if (!g.hi) return;
    for (const m of vents) {
      const y = fl - 0.4;
      if (y < F.g(m) + 0.08) continue;
      g.wood(tone(h.trim, 0.9), 1).box(m - 0.38, m + 0.38, y - 0.04, y + 0.3, 0, 0.03, 0, L | R | T);
      g.use(paint(0x2c3236, S.glass)).front(m - 0.33, m + 0.33, y, y + 0.26, 0.036);
      if (g.close) { g.wood(tone(h.trim, 0.9), 2); for (const u of [-0.11, 0.11]) g.front(m + u - 0.015, m + u + 0.015, y, y + 0.26, 0.042); }
    }
  }, F.i);
}


export function steps(W: Work, F: Face, c: number, w: number, top: number, o: StepsOpts) {
  const land = o.landing ?? 1.1, probe = flightOf(c - w / 2, c + w / 2, top, F.g(c, land + 1), o);
  const opts: StepsOpts = { surf: CAST, riserSurf: tone(CAST, 0.93), sideSurf: tone(CAST, 0.9), nose: 0.025, noseH: 0.05, joints: 0, ...o, ground: o.ground ?? F.g(c, probe.foot) };
  const fl = flightOf(c - w / 2, c + w / 2, top, opts.ground!, opts);
  W.pieces.push([F.i, (k) => { entrySteps(entryFrame(k, F.e, F.base), fl.s0, fl.s1, top, opts); }]);
  return fl;
}

export function doorCase(g: Pen, r: Rect, look: Surf, w = 0.1) {
  const [a, z, y, top] = r;
  g.wood(look, 2);
  g.frame(a - w, z + w, y, top + w + 0.02, w, 0.045, 0, 1, L | R | T, 0, g.hi);
  if (g.hi) g.ring(a - w, z + w, y, top + w + 0.02, 0.045, 0, 0, false, 0.95, 0.8, L | R | T);
}

export function backDoor(h: Home, F: Face, c: number, leaf: DoorOpts = {}) {
  const { W, trim, floor: fl } = h, y = fl + 2.35;
  F.keep.push([c - 0.7, c + 0.7, -1, fl + 2.3]);
  bare.set(F, [...(bare.get(F) ?? []), [c - 0.55, c + 0.55, fl, fl + 2.15]]);
  shut(W, F, c, 0.9, fl, 2.05, { kind: 'glazed', color: h.door, frame: trim, casing: 'plain', casingColor: trim, ...leaf }, F.i);
  steps(W, F, c, 1.4, fl, { landing: 1.1, rails: { sides: 'right', kind: 'pipe' } });
  F.on((k, b) => { if (k.lod < 2) shed(b, F, c - 0.85, c + 0.85, 0.9, y + 0.2, y, h.roof, trim, k.lod, 0.1); });
  pen(W, F, (g) => {
    g.wood(trim, 3);
    for (const s of [c - 0.72, c + 0.72]) { g.bar([s, y - 0.5, 0.03], [s, y + 0.05, 0.75], 0.07); g.bar([s, y - 0.55, 0.05], [s, y + 0.2, 0.05], 0.08); }
    porchLight(g, c - 1.05, fl + 1.85, IRON, 0.01);
  }, F.i, 0);
}


export function postbox(g: Pen, s: number, h: number, w = 0.34, t = 0.24, d = 0.08) {
  const a = s - w / 2, z = s + w / 2, y0 = h - t / 2, y1 = h + t / 2, body = paint(0x2a2b2d, S.metal);
  g.use(body).cheek([[0.015, y0], [d, y0], [d, y1 - 0.04], [0.015, y1]], a, z, 1, true);
  g.use(paint(0x3d3f42, S.metal)).cheek([[0.01, y1 - 0.005], [d + 0.02, y1 - 0.07], [d + 0.02, y1 - 0.05], [0.01, y1 + 0.02]], a - 0.012, z + 0.012, 1, true);
  g.use(DARK).front(a + 0.04, z - 0.04, y1 - 0.105, y1 - 0.08, d + 0.004);
  g.use(paint(0xd9d6cc)).front(s - 0.07, s + 0.07, y0 + 0.04, y0 + 0.085, d + 0.004);
  if (g.close) g.use(paint(0xa8a8a4, S.metal)).front(s - 0.012, s + 0.012, y1 - 0.135, y1 - 0.115, d + 0.005);
}

export function service(g: Pen, s: number, ground: number, n: number, head: number) {
  const p = 0.32, a = s - (n * p) / 2, z = s + (n * p) / 2, y0 = ground + 1.1, y1 = y0 + 0.5;
  g.use(GREY);
  g.box(a, z, y0, y1, 0, 0.14, 0.01);
  g.box(a + 0.05, z - 0.05, y0 - 0.45, y0 - 0.12, 0, 0.12, 0.01);
  g.tube([[s, y1, 0.07], [s, head, 0.07]], 0.03, 6, false);
  g.tube([[s, y0 - 0.12, 0.07], [s, y0, 0.07]], 0.03, 6, false);
  g.tube([[s, y0 - 0.45, 0.07], [s, ground - 0.2, 0.07]], 0.035, 6, false);
  g.cheek([[0.03, head - 0.08], [0.18, head - 0.1], [0.16, head], [0.06, head + 0.06], [0.03, head + 0.04]], s - 0.06, s + 0.06, 1, true);
  if (g.close) for (let y = y1 + 0.6; y < head - 0.2; y += 1.1) g.box(s - 0.05, s + 0.05, y, y + 0.03, 0, 0.11, 0);
  for (let i = 0; i < n; i++) g.use(paint(0x8d9aa0, S.glass)).disc(a + (i + 0.5) * p, y0 + 0.25, 0.14, 0.25, 0.09, 10);
}

export function gasMeter(g: Pen, s: number, ground: number) {
  const y = ground + 0.45;
  g.use(paint(0x8e9190, S.metal)).cube(s - 0.14, s + 0.14, y, y + 0.3, 0.1, 0.3, 0.02);
  g.use(paint(0x6d6f6e, S.metal));
  g.tube([[s - 0.08, ground - 0.2, 0.2], [s - 0.08, y + 0.4, 0.2], [s - 0.08, y + 0.3, 0.2]], 0.02, 5, false);
  g.tube([[s + 0.08, y + 0.3, 0.2], [s + 0.08, y + 0.42, 0.2], [s + 0.08, y + 0.42, 0]], 0.02, 5, false);
  if (g.close) g.use(paint(0xd8d6cc)).front(s - 0.08, s + 0.08, y + 0.18, y + 0.25, 0.304);
}

export function vent(g: Pen, s: number, h: number) {
  g.use(paint(0xd6d3ca)).cheek([[0.01, h - 0.08], [0.1, h - 0.08], [0.01, h + 0.1]], s - 0.09, s + 0.09, 1, true);
}

export function trough(g: Pen, s0: number, s1: number, h: number, out: number, look: Surf) {
  g.use(look);
  if (!g.hi) { g.front(s0, s1, h - 0.12, h, out + 0.1); return; }
  const sec: P2[] = [[out, h - 0.12], [out + 0.08, h - 0.12], [out + 0.12, h - 0.04], [out + 0.12, h], [out, h]];
  g.cheek(sec, s0, s1, 1, true);
}
