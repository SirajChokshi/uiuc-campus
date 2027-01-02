import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import { craftDoor, hideGeneratedDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as P from '../realism/mf-parts.ts';
import { FIN as ROOF } from '../realism/roofwork-kit.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { MODE, SURF, TRIM, material, mixc, shade, pt2, type Door, type Edge, type Model, type Style, type Surf, type Win, type XZ } from './_api.ts';
import { LIFT, canopy as roof, column, downlight, yard } from './_nugent-hall-yard.ts';
import { Hall, Ink, dim, fitOf, hash, less, surf, win, type Rect, type Shape, type Side, type Span } from './_nugent-hall-kit.ts';

const BRICK_C = '#b0603a';
let BRICK = surf(0xb0603a, SURF.brick), BRICK_J = dim(BRICK, 0.72);
const STONE = surf(0xe6dcc8, SURF.dressed);
const STONE_J = surf(0xb3a891, SURF.dressed);
const ALU = surf(0xc9cdcf), ALU_D = surf(0x8d9396);
const FIN = surf(0x646c70), TRANSOM = surf(0x9aa2a6), VENT = surf(0xb0b7ba);
const PANEL = surf(0xaebbc2), PANEL_J = surf(0x5f686d);
const STEEL = surf(0xb4b8ba, SURF.metal);
const SPANDREL = surf(0xd3d8da);
const COPING = surf(0xc4c8ca);
const WHITE = surf(0xe8e6e0);
const DARK = surf(0x2c2f31, SURF.metal);
const LAMP = surf(0xfff0d8, SURF.lamp);
const LOUVER = surf(0x8f9497, SURF.louver);
const GLASS = 0x4f7478, UPPER = 0x5d8488, LOWER = 0x1f2c2e, CURTAIN = 0x4c7476, CLEAR = 0x4a6668;

const G = 3.8;
const FACE = 3.35;
const SILL = 0.76, TALL = 1.78, GSILL = 1.1;
const ONE_W = 1.2, ONE_H = 1.96;
const JAMB = 0.18, JD = 0.07, LINTEL = 0.36, LD = 0.12, COURSE = 0.17, CD = 0.12;
const TSILL = 0.5, TTALL = 2.05, PROUD = 0.07, BASE = 0.82;

type Kind = 'pair' | 'one';
interface Bays { k: Kind; at: number[]; top?: number;   over?: number }
interface Elev {
  bays: Bays[];
  slots?: Span[];
  stepped?: boolean;
  behind?: Span;
  exit?: number;
  lobby?: { wins: [number, number][];   banded?: boolean };
}

const seq = (a: number, step: number, n: number) => Array.from({ length: n }, (_, i) => a + i * step);
const pair = (...at: number[]): Bays => ({ k: 'pair', at });
const ones = (a: number, step: number, n: number): Bays => ({ k: 'one', at: seq(a, step, n) });
const N: Span = [0, -1], S: Span = [0, 1], E: Span = [1, 0], W: Span = [-1, 0];

const ELEVS: [number, Span, Span, Elev][] = [
  [0, S, [-813, 412.2], { bays: [pair(-822.75, -817.55), pair(-809.35, -804.15)], slots: [[-815.05, -811.85]],
    lobby: { wins: [[-816.75, 2.1], [-813.45, 3.0], [-809.75, 2.3], [-806.75, 2.3], [-803.75, 2.3]] } }],
  [0, S, [-832, 411.8], { bays: [pair(-836.2, -830.6)] }],
  [0, S, [-845, 409], { bays: [pair(-848.1, -842.5)] }],
  [0, N, [-845, 393.8], { bays: [ones(-854.9, 3.45, 7)],
    lobby: { banded: true, wins: seq(-854.9, 3.45, 7).map((x): [number, number] => [x, 2.6]) } }],
  [0, N, [-827, 394.8], { bays: [ones(-827.45, 3.84, 1)], lobby: { banded: true, wins: [[-827.4, 1.6]] } }],
  [0, N, [-813, 397], { bays: [ones(-822.8, 3.84, 6)],
    lobby: { banded: true, wins: seq(-815.6, 3.84, 4).map((x): [number, number] => [x, 2.8]) } }],
  [0, W, [-865, 407], { bays: [{ k: 'one', at: [405.5, 409.34], top: 2.4 }], lobby: { wins: [[404.75, 1.7]] } }],
  [3, W, [-865.4, 440], { bays: [ones(414.4, 3.6, 3), pair(429.2, 434.97, 440.73, 446.5), ones(455.1, 3.84, 2)], slots: [[423.3, 426.3], [449.6, 452.6]] }],
  [3, E, [-851, 440], { bays: [pair(415.2, 420.6), ones(425.6, 3.7, 3), ones(443.6, 3.84, 3), pair(456.6, 462.2)], slots: [[435.6, 440.0]] }],
  [2, S, [-760, 407.5], { bays: [ones(-786.6, 3.62, 14)], stepped: true }],
  [2, N, [-760, 393.4], { bays: [ones(-789.3, 3.84, 14)] }],
];

const plans = new WeakMap<Model, Hall>();

function bare(st: Style, wall: Surf, trim: Surf = STONE) {
  st.exact = true; st.wall = wall; st.trim = trim; st.trimGiven = true;
  st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined;
  st.ground = undefined; st.top = undefined; st.second = undefined;
  st.floors = Math.max(1, st.floors); st.bands = false; st.cornice = 0; st.plinthH = 0;
  st.feat.delete('lintel'); st.feat.add('no_sign'); st.feat.add('no_clutter');
}

export default site({
  id: 'osm:way/265726376',
  noPosters: true,
  arrange(city, m, reg) {
    BRICK = material('brick_wirecut', BRICK_C, BRICK); BRICK_J = dim(BRICK, 0.72);
    const H = new Hall(city, m, reg);
    build(H);
    H.settle();
    plans.set(m, H);
  },
  *draw(k) {
    const list = plans.get(k.model)?.draws.get(k.index);
    if (!list) return;
    const g = new Ink(k);
    for (let i = 0; i < list.length; i++) {
      list[i](g);
      if (i % 40 === 39) { k.m.style = 0; k.m.bay = 0; yield; }
    }
    k.m.style = 0; k.m.bay = 0;
  },
  collide(k) { for (const f of plans.get(k.model)?.solids.get(k.index) ?? []) f(k); },
  build(k) {
    const H = plans.get(k.raw.model);
    if (!H || k.raw.col) return;
    const walls = new Map(k.walls.map((w) => [w.raw, w]));
    for (const f of H.parts) f(k, (s) => walls.get(s.w));
    fittings(k);
  },
});

function build(H: Hall) {
  for (const o of H.m.doors ?? []) {
    if (o.kind === 'garage') { o.color = 0xd8d4c8; continue; }
    o.kind = 'store'; o.color = 0xc4c8ca;
    if (o.src.treatment === 'recessed') o.src = { ...o.src, treatment: 'flush' };
  }
  const storeys = new Map<number, [number, number]>();
  for (const p of [0, 2, 3]) {
    const st = H.m.detail![H.index(p)].style;
    storeys.set(p, [st.floors, st.floorH]);
  }
  for (const p of [0, 1, 2, 3, 4, 6, 8, 9, 10, 11]) {
    H.restyle(p, (st) => { bare(st, p === 1 ? STONE : p === 11 ? dim(SPANDREL, 0.9) : BRICK); if (p === 1) st.parapet = 0; });
    for (const f of H.walls(p)) { const fit = fitOf(f.w); fit.cuts = []; fit.panels = []; fit.bands = []; }
  }
  for (const p of [5, 7]) { H.restyle(p, (st) => bare(st, STONE)); H.walls(p); }
  for (const p of [13, 14, 15, 16]) H.walls(p);

  const done = new Set<Side>();
  for (const [p, [nx, nz], [x, z], el] of ELEVS) {
    const f = H.find(p, nx, nz, x, z), [n, fh] = storeys.get(p)!;
    elevation(f, n, fh, el);
    done.add(f);
  }
  for (const [x, z] of [[-795, 394.7], [-799, 397], [-800.6, 397]] as Span[]) {
    const f = H.find(x < -800 ? 0 : 2, 0, -1, x, z), [n, fh] = storeys.get(f.q.part)!;
    done.add(f);
    if (f.len > 1.5) slot(f, 0.05, f.len - 0.05, n, fh, true, 0.6); else f.coat(0, f.len, 0, f.crown, PANEL);
  }
  for (const f of H.sides) {
    const s = storeys.get(f.q.part);
    if (!s || done.has(f) || !f.shown) continue;
    const [n, fh] = s, lobby = f.q.part === 0 && ((f.e.a[1] < 398.5 && f.e.a[0] < -824) || f.e.a[0] < -864);
    elevation(f, n, fh, { bays: [], lobby: lobby ? { wins: [] } : undefined });
  }
  corner(H);
  for (const f of H.sides) if (f.q.part === 11 && f.shown) {
    const [n, fh] = storeys.get(0)!;
    for (const [a, b] of f.open(6)) { dropTrimBand(f.w, a, b); slot(f, a, b, n, fh, true, 0.5, f.top); }
  }
  towerSlots(H);
  towers(H);
  lounges(H);
  for (const f of H.sides) for (const o of f.doors) entrance(f, o);
  blankEnds(H);
  for (const p of [0, 2, 3, 8]) H.on(H.index(p), (g) => { if (!g.lod) calmCoping(g); }, true);
  yard(H);
}


const room = (kind: Kind, fh: number, sill: number) => win({
  w: kind === 'pair' ? 1.05 : ONE_W, h: kind === 'pair' ? TALL : ONE_H, sill, floorH: fh, cols: kind === 'pair' ? 1 : 2, rows: 1,
  trimBits: TRIM.surround | TRIM.sill | (kind === 'pair' ? TRIM.transom : TRIM.rail), trim: STONE.c, frame: kind === 'pair' ? 0xc4c8ca : 0x9aa1a5, frameW: kind === 'pair' ? 0.05 : 0.04, glass: kind === 'pair' ? GLASS : UPPER, recess: 0.13,
});
const SASH = { lower: LOWER, dim: 0.15 };

const TONES = [0.84, 0.89, 0.93, 0.97, 1.01, 1.05, 1.09].map((t, i) => surf(mixc(shade(STONE.c, t), [0xcfcac2, 0xe6cba4, 0xd9d3c6][i % 3], 0.3), SURF.dressed));
const toned = (a: number, b: number) => TONES[Math.floor(hash(a * 1.37 + 0.3, b * 2.11) * TONES.length)];

function streak(g: Ink, s: Surf, x: number, top: number, w: number, len: number, o: number, k = 0.62, drift = 0) {
  const P = g.P, y1 = g.y(top), ym = g.y(top - len * 0.45), y0 = g.y(top - len), m = g.k.m, h = w / 2, n = h * 0.6, xm = x + drift * 0.5;
  g.paint(s);
  const a = P.v(x - h, y1, o, 0, 0, 1), b = P.v(x + h, y1, o, 0, 0, 1), c = P.v(xm - n, ym, o, 0, 0, 1), d = P.v(xm + n, ym, o, 0, 0, 1), e = P.v(x + drift, y0, o, 0, 0, 1);
  g.paint(dim(s, 0.6 + 0.4 * k));
  const t = P.v(x, y1, o, 0, 0, 1, k);
  g.paint(dim(s, 0.85 + 0.15 * k));
  const u = P.v(xm, ym, o, 0, 0, 1, 0.5 + k / 2);
  m.tri(a, c, u); m.tri(a, u, t); m.tri(t, u, d); m.tri(t, d, b); m.tri(c, e, u); m.tri(u, e, d);
}

function runoff(g: Ink, a: number, b: number, top: number, key: number, most: number) {
  const r = hash(key * 1.91, top * 4.7);
  if (r < 0.25) return;
  const n = r < 0.5 ? 1 : r < 0.8 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const u = hash(key + i * 7.3, top), v = hash(top * 3.1 + i, key * 0.7), q = hash(i + key * 5.1, top + 9);
    const x = (n === 1 ? r < 0.37 : i === 0) ? a + 0.08 + 0.3 * u : i === 1 || n === 1 ? b - 0.08 - 0.35 * u : a + (b - a) * (0.3 + 0.4 * u);
    streak(g, BRICK, x, top, 0.14 + 0.26 * v, most * (0.4 + 0.6 * q), 0.006, 0.35 + 0.4 * hash(q, u), (u - 0.5) * 0.08);
  }
}

function elevation(f: Side, n: number, fh: number, el: Elev) {
  const up = G + n * fh;
  const slots = (el.slots ?? []).map(([a, b]) => f.span(a, b));
  const lobby: Span | undefined = el.lobby ? [0, f.len] : undefined, banded = !!el.lobby?.banded;
  f.coat(0, f.len, up, f.crown, STONE);
  const face = !banded && f.e.nz > 0.9 ? FACE : G;
  if (lobby && !banded) f.clad = PROUD;
  if (lobby) { f.coat(0, f.len, banded ? 3.1 : 0, face, STONE); if (banded) f.coat(0, f.len, 0, 0.5, STONE); }
  for (const [a, b] of slots) slot(f, a, b, n, fh, !lobby, lobby ? G : 0.5, f.crown - NOTCH, 0.1, ALU_D, true);
  if (el.behind) slots.push(f.span(...el.behind));

  const doorGaps = f.doors.map((o): Span => [o.s - o.w / 2 - 0.5, o.s + o.w / 2 + 0.5]);
  if (el.exit !== undefined) doorGaps.push([f.s(el.exit) - 1.0, f.s(el.exit) + 1.0]);
  const tops: Rect[] = [], drops: Span[] = [], grounds: Rect[] = [];

  for (const run of el.bays) {
    const cs = run.at.map((t) => f.s(t)).sort((a, b) => a - b);
    const X = room(run.k, fh, el.stepped ? SILL + 0.3 : SILL), X0 = room(run.k, G - 0.4, GSILL - 0.4);
    const w = X.w, H = X.h, off = 0.93;
    const lights = (c: number) => (run.k === 'pair' ? [c - off, c + off] : [c]);
    const half = (run.k === 'pair' ? off : 0) + w / 2;
    const step = cs.length > 1 ? cs[1] - cs[0] : 0;
    const bw = w + 0.3, per = run.k === 'pair' ? 2 : 1;
    const shed = el.stepped ? { drop: 0.12, over: 0.3, head: 0.3, reach: 1.1 } : { drop: COURSE, over: 0.3, head: LINTEL };
    const sash = run.k === 'one' ? SASH : undefined;
    const clear = (c: number): Span => [Math.max(0.05, ...slots.filter(([, q]) => q <= c).map(([, q]) => q + 0.25)), Math.min(f.len - 0.05, ...slots.filter(([p]) => p >= c).map(([p]) => p - 0.25))];
    const seed = f.i * 13 + f.w.i * 7;
    const lay = (list: number[], lo: number, rows: number, S: Shape) => list.flatMap((c) => seq(lo, S.floorH, rows).map((h) => ({ c, lo: h, at: lights(c).map((x) => f.window(x, h, S, BRICK, undefined, shed, sash)) })));
    const fit = cs.filter((c) => c - (per * bw) / 2 >= 0 && c + (per * bw) / 2 <= f.len && f.seen(c - half, c + half) < G + SILL - 0.2);
    const low = lobby ? [] : cs.filter((c) => c - (per * bw) / 2 >= 0 && c + (per * bw) / 2 <= f.len && f.seen(c - half, c + half) < 0.5 && f.ground(c - half, c + half) < GSILL - 0.3 && !doorGaps.some(([a, b]) => c + half + 0.3 > a && c - half - 0.3 < b));
    const upper = lay(fit, G + SILL, n, X), lower = lay(low, GSILL, 1, X0);

    const dress = (g: Ink, c: number, lo: number, d: number) => {
      const hi = lo + H, key = c + seed;
      if (el.stepped) { stepped(g, c, lo, d, key); return; }
      g.paint(STONE);
      if (g.lod > 1) { if (run.k === 'pair') g.flat(c - half - 0.3, c + half + 0.3, hi, hi + LINTEL, 0.08); return; }
      const [c0, c1] = clear(c), a = Math.max(c0, c - half - JAMB - 0.24), b = Math.min(c1, c + half + JAMB + 0.24);
      if (g.lod) {
        if (run.k === 'pair') for (const x of lights(c)) { g.flat(x - w / 2 - JAMB, x - w / 2, lo, hi, 0.045); g.flat(x + w / 2, x + w / 2 + JAMB, lo, hi, 0.045); }
        g.flat(a, b, hi, hi + LINTEL, 0.06);
        return;
      }
      const inner = g.fine || d >= 0 ? ALL : 0;
      for (const x of lights(c)) {
        const p = x - w / 2, q = x + w / 2, mid = lo + H / 2;
        if (g.fine) {
          g.paint(toned(key + x, lo)).soft(p - JAMB, p, lo, mid, JD, 0, L);
          g.paint(toned(key + x, mid)).soft(p - JAMB, p, mid, hi, JD, 0, L);
          g.paint(toned(key - x, lo + 1)).soft(q, q + JAMB, lo, mid, JD, 0, R);
          g.paint(toned(key - x, mid + 1)).soft(q, q + JAMB, mid, hi, JD, 0, R);
        } else {
          g.paint(toned(key, lo));
          g.soft(p - JAMB, p, lo, hi, JD, 0, L | (inner & R));
          g.soft(q, q + JAMB, lo, hi, JD, 0, R | (inner & L));
        }
        if (d < 0) g.paint(STONE).reveal(p, q, lo, hi, JD, d, 0.02, lo < G ? ALL : L | R | T, 0.7, 0.95, 0.84);
      }
      const tall = Math.min(LINTEL, up - 0.1 - hi), y0 = g.y(hi), y1 = g.y(hi + tall), sec: [number, number][] = [[0, y0], [LD, y0 + 0.03], [LD, y1 - 0.02], [0, y1]];
      const cuts = run.k === 'pair' ? [a, c, b] : [a, c - w / 2, c + w / 2, b];
      if (!g.fine) { g.paint(toned(key, hi)).mould(a, b, sec, false); return; }
      for (let i = 1; i < cuts.length; i++) g.paint(toned(key + i * 3, hi)).mould(cuts[i - 1], cuts[i], sec, false);
      g.P.quad([a, sec[0][1], 0, a, sec[1][1], LD, a, sec[2][1], LD, a, y1, 0], -1, 0, 0, 0.95);
      g.P.quad([b, sec[0][1], 0, b, sec[1][1], LD, b, sec[2][1], LD, b, y1, 0], 1, 0, 0, 0.95);
      g.paint(STONE_J);
      for (const x of cuts.slice(1, -1)) g.seamV(x, hi + 0.04, hi + tall - 0.03, LD);
      for (const x of lights(c)) for (const s of [x - w / 2 - JAMB / 2, x + w / 2 + JAMB / 2]) g.seamH(lo + H / 2, s - JAMB / 2 + 0.012, s + JAMB / 2 - 0.012, JD, 0.016);
      for (const x of [a + 0.1, b - 0.1]) { const r = hash(key + x, hi); if (r < 0.55) streak(g, BRICK, x, hi - 0.02, 0.12 + 0.2 * r, 0.4 + 1.4 * r, 0.006, 0.4 + 0.5 * r); }
    };
    f.draw((g) => {
      for (const { c, lo, at } of upper) dress(g, c, lo, at[0].depth);
      for (const { c, lo, at } of lower) {
        dress(g, c, lo, at[0].depth);
        if (g.lod < 2 && !el.stepped) g.paint(toned(c, 0)).course(c - half - JAMB - 0.08, c + half + JAMB + 0.08, GSILL - COURSE, GSILL + 0.03, CD);
      }
    });

    let tw = run.top ?? (run.k === 'pair' ? 2.25 : Math.min(3.05, (step || 3.84) - 0.75));
    let tcs = run.k === 'pair' ? cs.flatMap((c) => [c - 1.42, c + 1.42]) : run.over !== undefined ? [f.s(run.over)] : cs;
    const mid = cs[Math.floor(cs.length / 2)];
    const west = slots.filter(([, q]) => q <= mid).map(([, q]) => q + MARGIN), east = slots.filter(([p]) => p >= mid).map(([p]) => p - MARGIN);
    const lim0 = Math.max(0.3, ...west), lim1 = Math.min(f.len - 0.3, ...east);
    if ((west.length || east.length) && (tcs[0] - tw / 2 < lim0 || tcs[tcs.length - 1] + tw / 2 > lim1)) {
      const N = tcs.length, l0 = west.length ? lim0 : Math.max(0.6, tcs[0] - tw / 2), l1 = east.length ? lim1 : Math.min(f.len - 0.6, tcs[N - 1] + tw / 2);
      const gap = N > 1 ? Math.max(0.5, Math.min(0.7, (l1 - l0 - N * tw) / (N - 1))) : 0;
      tw = Math.min(tw, (l1 - l0 - (N - 1) * gap) / N);
      const pitch = N > 1 ? (l1 - l0 - tw) / (N - 1) : 0;
      tcs = seq(N > 1 ? l0 + tw / 2 : (l0 + l1) / 2, pitch, N);
    }
    const laid = tcs.filter((c) => c - tw / 2 >= 0.3 - 1e-6 && c + tw / 2 <= f.len - 0.3 + 1e-6);
    laid.forEach((c, i) => {
      topWin(f, c, tw, up, (i + seed) % 6 === 2 && laid.length > 1);
      tops.push({ s0: c - tw / 2, s1: c + tw / 2, h0: up + TSILL, h1: up + TSILL + TTALL });
    });
    const every = run.k === 'pair' ? 2 : 1, first = laid[0] - tw / 2, last = laid[laid.length - 1] + tw / 2;
    if (!laid.length) continue;
    drops.push([west.length && first - lim0 < 0.3 ? lim0 - MARGIN : first - 0.55, first]);
    for (let i = every; i < laid.length; i += every) { const d0 = laid[i - 1] + tw / 2; drops.push([d0, Math.min(laid[i] - tw / 2, d0 + 0.7)]); }
    drops.push([last, east.length && lim1 - last < 0.3 ? lim1 + MARGIN : last + 0.55]);
  }

  const lo0 = 0.5, hi0 = face === G ? 3.1 : face - 0.5;
  if (lobby && el.lobby) {
    const lo = lo0, tall = hi0 - lo0;
    for (const [t, w] of el.lobby.wins) {
      const c = f.s(t);
      if (c - w / 2 < 0.2 || c + w / 2 > f.len - 0.2 || (!serviceWall(f) && f.doors.some((o) => Math.abs(o.s - c) < o.w / 2 + w / 2 + 1.3))) continue;
      lobbyWin(f, c, w, lo, tall, banded ? BRICK : STONE, banded ? 0 : PROUD);
      grounds.push({ s0: c - w / 2, s1: c + w / 2, h0: lo, h1: lo + tall });
    }
  }

  const courses: number[] = el.stepped ? [] : seq(G + SILL, fh, n);
  f.draw((g) => {
    if (g.lod < 2) {
      g.paint(STONE);
      for (const h of courses) for (const [a, b] of f.open(h)) for (const [p, q] of less(a, b, slots)) {
        const [x0, x1] = f.wrap(p, q, CD);
        if (!g.fine) { g.course(x0, x1, h - COURSE, h + 0.03, CD); continue; }
        const xs = [x0, ...P.spaced(p, q, 1.5), x1];
        for (let i = 1; i < xs.length; i++) {
          g.paint(toned(xs[i] + f.w.i, h)).course(xs[i - 1], xs[i], h - COURSE, h + 0.03, CD, false);
          const r = hash(xs[i] * 0.7, h + f.i);
          const x = xs[i - 1] + 0.3 + 2 * r;
          if (r < 0.35 && x < xs[i] - 0.3) streak(g, BRICK, x, h - COURSE, 0.15 + 0.4 * r, 0.3 + 1.2 * r, 0.006, 0.55 + 0.6 * r);
        }
        g.paint(STONE_J); for (const s of xs.slice(1, -1)) g.seamV(s, h - COURSE + 0.035, h, CD, 0.016); g.paint(STONE);
      }
    }
    if (g.lod < 2) {
      const top = BASE;
      g.paint(STONE);
      for (const [a, b] of f.open(0.3)) for (const [p, q] of less(a, b, [...doorGaps.map(([x, y]): Span => [x + 0.35, y - 0.35]), ...(lobby ? [lobby] : [])])) {
        const [x0, x1] = f.wrap(p, q, 0.06);
        if (g.fine) g.mould(x0, x1, [[0.06, g.y(-1.2)], [0.06, g.y(top - 0.04)], [0, g.y(top)]], false);
        else g.soft(x0, x1, -1.2, top, 0.06, 0, L | R | T);
        if (g.fine) {
          for (const [s, dir] of [[x0, -1], [x1, 1]]) g.lean([s, g.y(-1.2), 0.06, s, g.y(top - 0.04), 0.06, s, g.y(top), 0, s, g.y(-1.2), 0], dir, 0);
          g.paint(STONE_J); for (let s = p + 1.2; s < q - 0.3; s += 1.5) g.seamV(s, -0.5, top - 0.04, 0.06); g.paint(STONE);
        }
      }
    }
    if (g.lod === 0) {
      g.paint(BRICK_J);
      if (g.fine && !el.stepped) for (let r = 1; r < n; r++) {
        const h = G + r * fh + SILL - 0.75;
        for (const [a, b] of f.open(h)) for (const [p, q] of less(a, b, slots)) g.seamH(h, p, q, 0, 0.05);
      }
      for (const [a, b] of f.open(up + 1)) for (const [p, q] of less(a, b, slots)) {
        const hi = f.crown - 0.25, o = 0.012;
        const mine = tops.filter((r) => r.s0 >= p && r.s1 <= q);
        g.paint(STONE);
        for (const [d0, d1] of drops) if (d0 >= p - 0.6 && d1 <= q + 0.6) {
          const u = d0 - p < 0.7 ? p : d0, v = q - d1 < 0.7 ? q : d1;
          g.flat(u, v, up - 0.42, up, o);
        }
        if (g.fine) {
          const h0 = up + TSILL, h1 = h0 + TTALL, gaps = mine.map((r): Span => [r.s0, r.s1]);
          for (const r of mine) {
            g.paint(toned(r.s0 + f.w.i, h0)).flat(r.s0, r.s1, up, h0, o);
            g.paint(toned(r.s1 + f.w.i, h1)).flat(r.s0, r.s1, h1, hi, o);
          }
          for (const [u, v] of less(p, q, gaps)) g.paint(toned(u + f.i, h0 + 1)).flat(u, v, h0, h1, o);
          g.paint(STONE_J);
          for (const [u, v] of less(p, q, gaps)) { g.seamH(h0, u, v, o); g.seamH(h1, u, v, o); if (!mine.length) g.seamH((h0 + h1) / 2, u, v, o); }
          if (mine.length) for (const r of mine) for (const s of [r.s0, r.s1]) { g.seamV(s, up, h0, o); g.seamV(s, h1, hi, o); }
          else for (let s = p + 1.2; s < q - 0.4; s += 1.2) g.seamV(s, up, hi, o);
        }
      }
      if (lobby) for (const [a, b] of f.open(1.5, lobby[0], lobby[1])) {
        const [x0, x1] = f.wrap(a, b, PROUD);
        const holes = [...grounds, ...f.doors.filter((o) => o.kind !== 'garage').map((o) => entryHole(f, o))];
        g.paint(STONE);
        if (banded) {
          for (const [u, v] of less(x0, x1, holes.filter((r) => r.h0 < 0).map((r): Span => [r.s0, r.s1]))) g.soft(u, v, -1.2, 0.5, PROUD, 0, L | R | T);
          g.soft(x0, x1, 3.1, G - 0.25, PROUD, 0, L | R | T | B);
          for (const r of grounds) g.soft(r.s0 - 0.45, r.s0, G - 0.25, G + 0.15, PROUD, 0, L | R | T);
          for (const r of grounds) g.course(r.s0 - 0.08, r.s1 + 0.08, 0.38, 0.505, PROUD + 0.06);
          if (g.fine) {
            g.paint(STONE_J);
            for (const r of grounds) for (const s of [r.s0, r.s1]) g.seamV(s, 3.1, G - 0.25, PROUD);
            for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) for (const s of P.spaced(u, v, 1.5)) g.seamV(s, -0.5, 0.5, PROUD);
          }
          continue;
        }
        const rows = [lo0, (lo0 + hi0) / 2, hi0];
        g.around(x0, x1, -1.2, face, holes, PROUD);
        g.lean([x0, g.y(face), PROUD, x1, g.y(face), PROUD, x1, g.y(face + 0.05), 0, x0, g.y(face + 0.05), 0], 0, 1, 1);
        if (a > 0.01) g.lean([x0, g.y(-1.2), PROUD, x0, g.y(face), PROUD, x0, g.y(face), 0, x0, g.y(-1.2), 0], -1, 0);
        if (b < f.len - 0.01) g.lean([x1, g.y(-1.2), PROUD, x1, g.y(face), PROUD, x1, g.y(face), 0, x1, g.y(-1.2), 0], 1, 0);
        for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) if (v - u > 0.45 && v - u < 1.2 && !serviceWall(f)) g.soft(u, v, face, face + 0.4, PROUD, 0, L | R | T);
        for (const o of f.doors) if (wide(o)) { const r = entryHole(f, o); g.soft(r.s0, r.s0 + 0.6, face, face + 0.4, PROUD, 0, L | R | T); }
        if (g.fine) {
          const piers = less(x0, x1, holes.map((r): Span => [r.s0, r.s1]));
          const joints = (u: number, v: number) => { const c = Math.floor((v - u) / 1.3); return Array.from({ length: c }, (_, i) => u + ((v - u) * (i + 1)) / (c + 1)); };
          weather(g, f, piers.flatMap(([u, v]) => { const xs = [u, ...joints(u, v), v]; return xs.slice(1).map((x, i): Span => [xs[i], x]); }), grounds, [-0.5, ...rows, face]);
          g.paint(STONE_J);
          for (const h of rows) for (const [u, v] of less(x0, x1, holes.filter((r) => r.h0 <= h + 0.01 && r.h1 >= h - 0.01).map((r): Span => [r.s0, r.s1]))) g.seamH(h, u, v, PROUD);
          for (const r of holes) for (const s of [r.s0, r.s1]) { g.seamV(s, r.h1, face, PROUD); if (r.h0 > 0) g.seamV(s, -0.5, r.h0, PROUD); }
          for (const [u, v] of piers) for (const s of joints(u, v)) g.seamV(s, -0.5, face, PROUD);
        }
      }
    } else if (g.lod === 1) {
      g.paint(STONE);
      for (const [d0, d1] of drops) for (const [u, v] of less(Math.max(0, d0), Math.min(f.len, d1), slots)) g.flat(u, v, up - 0.42, up, 0.04);
    }
  });
}

function stepped(g: Ink, c: number, lo: number, d: number, key: number) {
  const ground = lo < G, a = c - ONE_W / 2, b = c + ONE_W / 2, hi = lo + ONE_H, n = 0.14, w = 0.27, neck = hi - 0.3, head = 0.28, lip = 0.12, apron = ground ? lo - lip - BASE : 0.2, o = 0.06;
  g.paint(STONE);
  if (g.lod > 1) return;
  if (g.lod) {
    g.flat(a - n, b + n, hi, hi + head, 0.05);
    g.flat(a - w, a, lo, neck, 0.05); g.flat(b, b + w, lo, neck, 0.05);
    g.flat(a - n, b + n, lo - lip - apron, lo, 0.05);
    return;
  }
  const t = (i: number) => g.paint(toned(key + i * 1.9, lo));
  const ends = g.fine ? L | R : 0;
  const under = T | (d < 0 ? 0 : B);
  if (g.fine) { t(0).soft(a - n, c, hi, hi + head, o, 0, L | under); t(7).soft(c, b + n, hi, hi + head, o, 0, R | under); }
  else t(0).soft(a - n, b + n, hi, hi + head, o, 0, ends | under);
  const inner = d < 0 ? 0 : ALL;
  g.soft(a - n, a, neck, hi, o, 0, L | (inner & R));
  g.soft(b, b + n, neck, hi, o, 0, R | (inner & L));
  const j = lo + (neck - lo) * 0.55;
  if (g.fine) {
    t(1).soft(a - w, a, lo, j, o, 0, L | (inner & R)); t(5).soft(a - w, a, j, neck, o, 0, L | T | (inner & R));
    t(2).soft(b, b + w, lo, j, o, 0, R | (inner & L)); t(6).soft(b, b + w, j, neck, o, 0, R | T | (inner & L));
  } else {
    t(1).soft(a - w, a, lo, neck, o, 0, L | T | (inner & R));
    t(2).soft(b, b + w, lo, neck, o, 0, R | T | (inner & L));
  }
  if (d < 0) g.paint(STONE).reveal(a, b, lo, hi, o, d, 0.02, L | R | T, 0.7, 0.95, 0.84);
  t(3).course(a - w - 0.04, b + w + 0.04, lo - lip, lo, 0.14, true, d < 0 ? d : 0);
  t(4).soft(a - n, b + n, lo - lip - apron, lo - lip, 0.04, 0, (g.fine ? L | R : 0) | B);
  if (!g.fine) return;
  g.paint(STONE_J);
  g.seamH(j, a - w + 0.01, a - 0.01, o, 0.016); g.seamH(j, b + 0.01, b + w - 0.01, o, 0.016);
  g.seamV(c, hi + 0.01, hi + head - 0.01, o, 0.016);
  if (!ground) runoff(g, a - w - 0.04, b + w + 0.04, lo - lip, key, 1.0);
  const r = hash(key * 0.37, lo * 3.3);
  if (r < 0.4) streak(g, STONE, r < 0.2 ? a - w + 0.12 : b + w - 0.12, neck - 0.02, 0.1 + 0.2 * r, 0.4 + 1.5 * r, o + 0.005, 0.55);
}

function weather(g: Ink, f: Side, cols: Span[], wins: Rect[], rows: number[]) {
  const o = PROUD + 0.004, seed = f.i * 17 + f.w.i;
  const tone = (a: number, b: number, h0: number, h1: number) => {
    const k = hash(a * 3.1 + seed, h0);
    const t = 0.92 + 0.1 * k;
    g.paint(dim(STONE, t)).flat(a, b, h0, h1, o, h0 < 0 ? 0.72 : 0.94 + 0.06 * hash(h0, a), 1);
  };
  for (const [a, b] of cols) for (let j = 1; j < rows.length; j++) tone(a, b, rows[j - 1], rows[j]);
  for (const w of wins) {
    tone(w.s0, w.s1, rows[0], w.h0);
    tone(w.s0, w.s1, w.h1, rows[rows.length - 1]);
  }
}

function topWin(f: Side, c: number, w: number, up: number, ajar: boolean) {
  const a = c - w / 2, b = c + w / 2, lo = up + TSILL, hi = lo + TTALL;
  const cols = w > 2.6 ? 3 : w > 1.7 ? 2 : 1, cw = w / cols, k = hash(c, f.i * 31 + f.w.i);
  const at = f.window(c, lo, win({ w, h: TTALL, sill: TSILL, floorH: TSILL + TTALL + 0.08, cols, rows: 3, frame: 0xb4babd, frameW: 0.055, glass: GLASS, recess: 0.16, trim: STONE.c }), STONE);
  const vent = Math.floor(k * cols), mid = lo + TTALL / 3;
  f.draw((g) => {
    if (g.lod) return;
    const d = at.depth, o = d + 0.03, t = 0.03;
    if (d >= 0) return;
    g.paint(STONE).reveal(a, b, lo, hi, 0, d, 0.02, ALL, 0.6, 0.95, 0.86);
    const u = a + vent * cw + 0.07, v = a + (vent + 1) * cw - 0.07, y0 = g.y(lo + 0.08), y1 = g.y(mid - t);
    if (ajar) {
      const back = d + 0.03, out = 0.08 + 0.1 * ((k * 7) % 1), e = 0.045, lean = (y: number) => out + ((back - out) * (y - y0)) / (y1 - y0);
      const bit = (p: number, q: number, p0: number, p1: number, s = 0) => g.P.quad([p, p0, lean(p0) + s, q, p0, lean(p0) + s, q, p1, lean(p1) + s, p, p1, lean(p1) + s], 0, 0.5, 1, 1);
      g.paint(surf(0x7d98a2, SURF.glass)); bit(u, v, y0, y1);
      g.paint(ALU); bit(u, v, y0, y0 + e, 0.015); bit(u, v, y1 - e, y1, 0.015); bit(u, u + e, y0 + e, y1 - e, 0.015); bit(v - e, v, y0 + e, y1 - e, 0.015);
      g.paint(DARK).P.quad([u, y0, back, v, y0, back, v, y0, out, u, y0, out], 0, -1, 0, 0.8);
      if (g.fine) for (const [s, dir] of [[u, -1], [v, 1]]) g.P.quad([s, y0, back, s, y0, out, s, y1, back, s, y1, back], dir, 0, 0, 0.8);
    } else if (g.fine) g.paint(ALU).rim(u, v, lo + 0.08, mid - t, 0.045, o - 0.015);
  });
}

function lobbyWin(f: Side, c: number, w: number, lo: number, tall: number, wall: Surf, face = 0) {
  const cols = Math.max(1, Math.round(w / 1.2)), a = c - w / 2, b = a + w, hi = lo + tall, cw = w / cols;
  const S = f.glass(a, b, lo, hi, cols, CLEAR);
  f.hole(a, b, lo, hi);
  f.draw((g) => {
    const d = g.lod ? 0 : -0.1;
    g.glass(S, a, b, lo, hi, g.lod && serviceWall(f) ? 0.06 : d);
    if (g.lod > 1) return;
    const o = d + 0.03, e = 0.09, t = 0.035;
    if (g.lod) { g.paint(ALU).flat(a, b, lo + 0.765, lo + 0.835, serviceWall(f) ? 0.09 : o); return; }
    g.paint(wall).reveal(a, b, lo, hi, face, d, 0.03, ALL, 0.7, 0.95, 0.84);
    g.paint(ALU).rim(a, b, lo, hi, e, o);
    for (let i = 1; i < cols; i++) g.bar(a + i * cw - t, a + i * cw + t, lo + e, hi - e, o, d);
    if (!g.fine) { g.flat(a + e, b - e, lo + 0.8 - t, lo + 0.8 + t, o - 0.012); return; }
    for (let i = 0; i < cols; i++) g.bar(a + i * cw + (i ? t : e), a + (i + 1) * cw - (i < cols - 1 ? t : e), lo + 0.8 - t, lo + 0.8 + t, o, d);
  });
}


const NOTCH = 0.11, MARGIN = 0.6;

function uncap(g: Ink, a: number, b: number) {
  const m = g.k.m, F = m.f, C = m.c, f = g.f, e = f.e, top = g.y(f.crown), wall = f.d.style.wall;
  const on = (v: number) => {
    const i = v * 10, dx = F[i] - e.a[0], dz = F[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    return F[i + 1] > top - 0.14 && F[i + 1] < top + 0.01 && s > a - 1 && s < b + 1 && o < 0.01 && o > -0.32;
  };
  for (let t = 0; t < m.ni; t += 3) {
    const v = m.idx[t], j = v * 4;
    if (C[j + 3] !== wall.s || F[v * 10 + 9]) continue;
    if (on(v) && on(m.idx[t + 1]) && on(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = v;
  }
}

function slot(f: Side, a: number, b: number, n: number, fh: number, ground: boolean, from: number, to = f.crown - 0.35, back = 0.08, cheek: Surf = ALU_D, through = false) {
  const W = b - a;
  if (W < 0.5) { f.coat(a, b, 0, f.crown, PANEL); return; }
  const cols = W > 2.6 ? 3 : W > 1.9 ? 2 : 1, sp = 0.52, head = through ? 0.42 : 0.2;
  const share = cols === 1 ? [0, 1] : cols === 2 ? [0, 0.55, 1] : [0, 2 / 7, 5 / 7, 1], vent = cols === 3 ? 1 : 0;
  const ceil = to - head;
  const rows = Math.min(n + 1, Math.floor((to - G) / fh + 0.15));
  const floors: Span[] = seq(G, fh, rows).map((h): Span => [h, Math.min(ceil, h + fh)]);
  const end = floors.length ? floors[floors.length - 1][1] : G;
  if (ceil - end > 1.6) floors.push([end, ceil]);
  else if (floors.length && (through || ceil - end < 0.5)) floors[floors.length - 1][1] = ceil;
  const top = floors.length ? floors[floors.length - 1][1] : G;
  if (ground) floors.unshift([Math.max(0, from - sp), G]);
  const lo = floors.length ? Math.max(from, floors[0][0]) : from;
  const sheets = floors.map(([h0, h1]) => f.glass(a, b, h0 + sp, h1, cols, CURTAIN, true));
  const roof = through ? f.crown : to;
  f.coat(a, b, from > G || (!ground && from >= G) ? from : 0, roof, PANEL);
  f.hole(a, b, lo, roof);
  if (through) dropTrimBand(f.w, a, b);
  const cuts = share.map((u) => a + u * W);
  f.draw((g) => {
    const d = g.lod ? 0 : -back, notch = through && g.lod < 2, lid = notch ? to : roof;
    if (notch) {
      uncap(g, a, b);
      const y0 = g.y(to), lip = g.y(f.crown + 0.03);
      g.paint(PANEL).P.quad([a, y0, d, b, y0, d, b, y0, -0.32, a, y0, -0.32], 0, 1, 0);
      g.P.quad([a, y0 - 0.05, -0.32, b, y0 - 0.05, -0.32, b, y0, -0.32, a, y0, -0.32], 0, 0, -1, 0.9);
      g.paint(STONE);
      for (const [s, dir] of [[a, 1], [b, -1]]) {
        g.lean([s, y0, 0.06, s, lip, 0.06, s, lip - 0.03, -0.36, s, y0, -0.36], dir, 0, 0.95, 0.9);
      }
    }
    if (d) {
      g.paint(cheek).reveal(a, b, lo, lid, 0, d, 0.02, L | R, 0.6, 0.95, 0.9);
      g.reveal(a, b, lo, lid, 0, d, 0, B);
      if (!notch) g.paint(cheek === ALU_D ? PANEL : cheek).P.quad([a, g.y(to), 0, b, g.y(to), 0, b - 0.02, g.y(to - 0.02), d, a + 0.02, g.y(to - 0.02), d], 0, -1, 0, 0.9);
    }
    const band = (h0: number, h1: number, open = false) => {
      if (h1 - h0 < 0.02) return;
      if (g.lod || h1 - h0 < 0.25) { g.paint(PANEL).flat(a, b, h0, h1, d); return; }
      const e = 0.04, t = open ? h1 : h1 - e;
      g.paint(PANEL_J).flat(a, b, h0, h0 + e, d); if (!open) g.flat(a, b, t, h1, d);
      g.paint(PANEL).flat(a, b, h0 + e, t, d);
    };
    floors.forEach(([h0, h1], i) => {
      g.glass(sheets[i], a, b, h0 + sp, h1, d);
      band(Math.max(lo, h0), h0 + sp);
    });
    band(Math.max(lo, top), lid, notch);
    if (g.lod > 1) return;
    const t = g.lod ? 0.035 : 0.03, o = d + 0.04;
    for (const [h0, h1] of floors) {
      const y0 = h0 + sp;
      g.paint(FIN);
      for (const s of cuts.slice(1, -1)) g.bar(s - t, s + t, y0, h1, o, d);
      if (y0 < lo || h1 - y0 < 1.4) continue;
      const v0 = y0 + 0.45, v1 = y0 + 0.92;
      g.paint(TRANSOM);
      for (const v of [v0, v1]) g.bar(a, b, v - 0.028, v + 0.028, o - 0.02, d);
      const p = cols === 1 ? a + W * 0.25 : cuts[vent] + t, q = cols === 1 ? a + W * 0.75 : cuts[vent + 1] - t;
      if (g.lod) continue;
      g.paint(VENT).rim(p, q, v0 + 0.028, v1 - 0.028, 0.05, o - 0.03);
    }
    if (g.lod) return;
    if (ground) g.paint(STONE).soft(a, b, -1.2, lo, 0.06, 0, L | R | T);
  });
}

function pier(f: Side, a: number, b: number, h0: number, h1: number, up: number, d: number) {
  f.draw((g) => {
    const m = g.k.m;
    m.paint(BRICK).ebox(f.e, a, b, g.y(h0), g.y(up), -0.05, d, up < h1 ? 3 : 1);
    if (up < h1) m.paint(STONE).ebox(f.e, a, b, g.y(up), g.y(h1), -0.05, d, 1);
  });
}

function towerSlots(H: Hall) {
  const fh = 3.125, up = G + 3 * fh;
  const west = H.find(9, 0, 1, -799, 412.1);
  dropTrimBand(west.w);
  slot(west, 0.15, west.len - 0.2, 3, fh, false, 4.2, west.top, 0.3, BRICK);
  west.coat(0, 0.15, up, west.top, STONE);
  pier(west, -0.2, 0.15, 4.2, west.top, up, 0.15);
  pier(west, west.len - 0.2, west.len, 4.2, west.top, west.top, 0.15);
  const right = H.find(10, 0, 1, -790.8, 410), fh2 = 3.1;
  dropTrimBand(right.w);
  slot(right, 0, right.len, 2, fh2, false, 4.2, right.top, 0.3, BRICK);
}

function corner(H: Hall) {
  const fh = 3.125, up = G + 3 * fh, BOX = 7.0, OUT = 0.3;
  const north = H.find(8, 0, -1, -861, 393.6), west = H.find(8, -1, 0, -865.8, 398);
  const [n0, n1] = north.span(-865.8, -865.8 + BOX), [w0, w1] = west.span(393.6, 393.6 + BOX);
  elevation(north, 3, fh, { bays: [{ k: 'one', at: [-857.65], top: 1.5 }], behind: [-865.8, -865.8 + BOX] });
  elevation(west, 3, fh, { bays: [{ k: 'one', at: [402.05], top: 1.9 }], behind: [393.6, 393.6 + BOX], exit: EXIT_AT });
  for (const f of H.sides) if (f.q.part === 8 && f !== north && f !== west) f.coat(0, f.len, up, f.crown, STONE);

  const crown = G + 4 * fh + 0.5;
  for (const [f, a, b, left] of [[north, n0, n1, false], [west, w0, w1, true]] as [Side, number, number, boolean][]) {
    const sp = 0.55, cols = 4, bw = (b - a + OUT) / cols;
    const s0 = left ? a - OUT : a, s1 = left ? b : b + OUT;
    const sheets = seq(G, fh, 4).map((h) => ({ h, S: f.glass(s0, s1, h + sp, h + fh, cols, CURTAIN, true) }));
    f.draw((g) => {
      const e = f.e, y0 = g.y(G), m = g.k.m;
      for (const { h, S } of sheets) g.glass(S, s0, s1, h + sp, h + fh, OUT);
      g.paint(SPANDREL);
      for (let r = 0; r < 4; r++) g.flat(s0, s1, G + r * fh, G + r * fh + sp, OUT);
      g.flat(s0, s1, G + 4 * fh, crown, OUT);
      const edge = left ? s1 : s0, dir = left ? 1 : -1, yc = g.y(crown);
      g.P.quad([edge, y0, 0, edge, y0, OUT, edge, yc, OUT, edge, yc, 0], dir, 0, 0, 0.85);
      if (!g.lod) for (let r = 0; r < 4; r++) {
        const lo = g.y(G + r * fh + sp), hi = g.y(G + (r + 1) * fh), x = edge + dir * 0.012;
        g.paint(surf(CURTAIN, SURF.glass)).P.quad([x, lo, 0.05, x, lo, OUT - 0.05, x, hi, OUT - 0.05, x, hi, 0.05], dir, 0, 0);
      }
      g.paint(SPANDREL).P.quad([s0, y0, 0, s1, y0, 0, s1, y0, OUT, s0, y0, OUT], 0, -1, 0, 0.7);
      g.paint(COPING);
      g.P.quad([s0, yc, -0.4, s1, yc, -0.4, s1, yc, OUT, s0, yc, OUT], 0, 1, 0);
      if (g.lod) return;
      const cuts = seq(s0, bw, cols + 1).map((s) => Math.min(s1 - 0.045, Math.max(s0 + 0.045, s)));
      g.paint(ALU);
      for (let r = 0; r < 4; r++) {
        const v = G + r * fh + sp, t = (fh - sp) / 3;
        for (const s of cuts) g.soft(s - 0.045, s + 0.045, v, v + 3 * t, OUT + 0.1, OUT, L | R);
        if (!g.fine) { for (let i = 1; i < 3; i++) g.flat(s0, s1, v + i * t - 0.035, v + i * t + 0.035, OUT + 0.07); continue; }
        for (let j = 0; j < cols; j++) {
          const p = cuts[j] + 0.045, q = cuts[j + 1] - 0.045;
          for (let i = 1; i < 3; i++) g.soft(p, q, v + i * t - 0.035, v + i * t + 0.035, OUT + 0.07, OUT, T | B);
          if (g.fine && hash(j + r * 7, f.w.i) < 0.35) g.P.frame(p, q, g.y(v), g.y(v + t - 0.035), 0.05, OUT + 0.04, OUT, 1, ALL, 0.05, false);
        }
      }
      if (g.fine) for (const s of [s0 + bw, s1 - bw]) { const [x, z] = f.xz(s, OUT / 2); m.paint(LAMP).box(x, y0 - 0.025, z, 0.3, 0.025, 0.12, e.tx, e.tz, 2); }
    });
  }
  const pn = H.find(1, 0, -1, -861, 393.6), pw = H.find(1, -1, 0, -865.8, 398);
  for (const [f, list] of [[pn, [[-862.3, 5.4], [-857.9, 2.2]]], [pw, [[397.1, 5.4]]]] as [Side, [number, number][]][]) {
    const holes: Rect[] = [];
    for (const [t, w] of list) {
      const c = f.s(t);
      lobbyWin(f, c, w, 0.5, 2.6, STONE, PROUD);
      holes.push({ s0: c - w / 2, s1: c + w / 2, h0: 0.5, h1: 3.1 });
    }
    if (f === pw) holes.push(corridorExit(f));
    f.draw((g) => {
      if (g.lod) return;
      const [x0, x1] = f.wrap(0, f.len, PROUD);
      g.paint(STONE).around(x0, x1, -1.2, G, holes, PROUD);
      if (!g.fine) return;
      g.paint(STONE_J);
      for (const h of [0.5, 1.8, 3.1]) for (const [u, v] of less(x0, x1, holes.map((r): Span => [r.s0, r.s1]))) g.seamH(h, u, v, PROUD);
      for (const r of holes) for (const s of [r.s0, r.s1]) { g.seamV(s, 3.1, G, PROUD); g.seamV(s, -0.5, 0.5, PROUD); }
    });
  }
}


function louver(f: Side, c: number, w: number, h0: number, h1: number, twin = false) {
  const a = c - w / 2, b = c + w / 2, n = twin ? 2 : 1, cw = w / n;
  f.part((W) => { for (let i = 0; i < n; i++) P.vent(W, a + (i + 0.5) * cw, (h0 + h1) / 2, { width: cw, h: h1 - h0, surf: LOUVER }); });
  f.draw((g) => {
    if (g.lod) return;
    g.paint(ALU_D);
    g.soft(a - 0.08, a, h0 - 0.08, h1 + 0.08, 0.09); g.soft(b, b + 0.08, h0 - 0.08, h1 + 0.08, 0.09);
    g.soft(a, b, h1, h1 + 0.08, 0.09, 0, T | B); g.soft(a, b, h0 - 0.08, h0, 0.09, 0, T | B);
    if (twin) g.soft(c - 0.05, c + 0.05, h0, h1, 0.08, 0.01, L | R);
  });
}

function towers(H: Hall) {
  for (const f of H.sides) {
    const p = f.q.part;
    if (p === 4 && f.e.nx < -0.9) { louver(f, f.s(403.2), 1.3, 18.6, 20.0); louver(f, f.s(409.6), 1.7, 18.6, 20.0); }
    if (p === 6 && f.e.nx > 0.9) {
      louver(f, f.s(400.4), 2.3, 15.9, 18.0, true);
      f.part((W) => P.sconce(W, f.s(405.6), 16.25, { kind: 'box', size: 1.2 }));
    }
    if (p === 4 || p === 6) f.draw((g) => {
      if (g.lod > 1) return;
      if (g.fine) {
        g.paint(BRICK_J);
        for (let h = G + 3.15; h < f.top - 1; h += 3.15) for (const [a, b] of f.open(h)) g.seamH(h, a, b, 0, 0.05);
        if (f.len > 5) for (const s of [0.9, f.len - 0.9]) { const lo = Math.max(f.foot, f.seen(s - 0.1, s + 0.1)); if (lo < f.top - 1) g.seamV(s, lo, f.top - 0.2, 0, 0.05); }
      }
      const drop = (s: number) => g.paint(STONE).soft(s - 0.3, s + 0.3, f.top - 0.6, f.top - 0.2, 0.13, 0, L | R | B);
      if (p === 4 && f.e.nz > 0.9) { drop(f.len * 0.3); drop(f.len * 0.7); }
      if (p === 6 && f.e.nx > 0.9) {
        drop(f.s(401.5)); drop(f.s(406.5));
        if (!g.lod) {
          const c = f.s(405.6);
          g.paint(surf(0x8a8580)).block(c - 0.5, c + 0.5, 13.7, 15.8, 0.04);
          g.paint(DARK).P.frame(c - 0.56, c + 0.56, g.y(13.7), g.y(15.86), 0.06, 0.07, 0, 1, L | R | T);
          g.paint(STONE).block(c - 0.7, c + 0.7, 13.55, 13.7, 0.3);
          if (g.fine) { g.paint(STEEL).block(c + 0.3, c + 0.42, 14.68, 14.72, 0.1, ALL, 0.04); g.paint(ALU_D).flat(c - 0.45, c + 0.45, 13.72, 13.95, 0.046); }
        }
      }
      if (p === 6 && f.e.nz < -0.9) drop(f.len / 2);
    });
    if (p === 5 || p === 7) {
      f.coat(0, f.len, f.top - 0.12, f.top, COPING);
      f.draw((g) => {
        if (g.lod > 1) return;
        const o = 0.03, lo = f.foot - 0.2, y = g.y(lo), e = f.len;
        g.paint(STONE).flat(-o, e + o, lo, f.top - 0.14, o);
        g.lean([-o, y, o, e + o, y, o, e - 0.12, y - 0.12, -0.12, 0.12, y - 0.12, -0.12], 0, -1, 0.9);
        g.paint(COPING).flat(-o, e + o, f.top - 0.14, f.top + 0.02, o);
        g.P.quad([-o, g.y(f.top + 0.02), o, e + o, g.y(f.top + 0.02), o, e - 0.3, g.y(f.top + 0.02), -0.3, 0.3, g.y(f.top + 0.02), -0.3], 0, 1, 0);
        if (!g.fine) return;
        g.paint(STONE_J); const c = Math.round(f.len / 1.5); for (let i = 1; i < c; i++) g.seamV((f.len * i) / c, lo, f.top - 0.14, o);
      });
    }
  }
}

const ENAMEL = ROOF.enamel;
function calmCoping(g: Ink) {
  const m = g.k.m, F = m.f, C = m.c, par = g.k.detail.style.parapet, top = g.k.mass.y1 + par, low = top - Math.min(0.2, par * 0.5);
  const quad = (t: number) => {
    const v = m.idx[t];
    if (F[v * 10 + 9] !== ENAMEL || m.idx[t + 1] !== v + 1 || m.idx[t + 2] !== v + 2 || m.idx[t + 5] !== v + 3) return null;
    const vs = [v, v + 1, v + 2, v + 3], ys = vs.map((i) => F[i * 10 + 1]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return y0 > low - 0.05 && y1 < top + 0.005 ? { t, vs, y0, y1, ny: F[v * 10 + 4] } : null;
  };
  for (let t = 0; t + 5 < m.ni; t += 3) {
    const under = quad(t);
    if (!under || under.ny > -0.9 || Math.abs(under.y0 - low) > 0.005) continue;
    let u = t + 6, face = quad(u);
    while (face && u <= t + 30 && !(Math.abs(face.ny) < 0.1 && Math.abs(face.y1 - top) < 0.005)) face = quad((u += 6));
    if (!face || u > t + 30) continue;
    for (let s = t + 6; s < u; s += 3) m.idx[s + 1] = m.idx[s + 2] = m.idx[s];
    const foot = face.vs.filter((i) => F[i * 10 + 1] < top - 0.005), head = face.vs.find((i) => F[i * 10 + 1] >= top - 0.005)!;
    const nx = F[head * 10 + 3], nz = F[head * 10 + 5];
    const out = (i: number) => F[i * 10] * nx + F[i * 10 + 2] * nz;
    const lip = [...under.vs].sort((a, b) => out(b) - out(a)).slice(0, 2);
    const near = (i: number) => foot.reduce((p, q) => (Math.hypot(F[q * 10] - F[i * 10], F[q * 10 + 2] - F[i * 10 + 2]) < Math.hypot(F[p * 10] - F[i * 10], F[p * 10 + 2] - F[i * 10 + 2]) ? q : p));
    const edge = low + 0.02;
    for (const i of foot) F[i * 10 + 1] = edge;
    for (const i of under.vs) {
      const j = i * 10;
      if (lip.includes(i)) { const q = near(i) * 10; F[j] = F[q]; F[j + 1] = edge; F[j + 2] = F[q + 2]; } else F[j + 1] = edge - 0.05;
      F[j + 3] = nx * 0.96; F[j + 4] = -0.28; F[j + 5] = nz * 0.96;
    }
    for (const i of [...foot, ...under.vs]) for (let c = 0; c < 3; c++) C[i * 4 + c] = C[head * 4 + c] * (i >= face.vs[0] ? 1 : 0.94);
    t = u + 3;
  }
}

function blankEnds(H: Hall) {
  const f = H.find(3, 0, 1, -855, 465.6), up = G + 2 * 3.2;
  f.part((W) => {
    P.vent(W, 2.0, 2.4, { width: 1.2, h: 0.9, surf: LOUVER });
    P.conduit(W, [[6.6, 0.5], [6.6, 1.5], [6.0, 1.5]]);
  });
  f.draw((g) => {
    if (g.lod > 1) return;
    g.paint(BRICK_J);
    for (const s of [1.1, f.len - 1.1]) g.seamV(s, BASE, up, 0, 0.06);
    g.paint(STONE);
    for (const s of [1.1, f.len - 1.1]) g.flat(s - 0.3, s + 0.3, up - 0.42, up, g.lod ? 0.04 : 0.012);
    if (g.lod) return;
    g.paint(STEEL).block(5.6, 6.0, 1.25, 1.75, 0.14);
  });
  const t = H.find(3, 0, 1, -861, 468.25);
  t.draw((g) => {
    if (g.lod > 1) return;
    g.paint(BRICK_J);
    for (const s of [0.6, t.len - 0.6]) g.seamV(s, BASE, up, 0, 0.06);
  });
}

function fittings(k: SiteKit) {
  const fan = (x: number, z: number, y: number) => P.roofVent(k, x, z, { y, h: 0.55 });
  for (const x of [-838, -826, -814, -806]) fan(x, 404, 16.3);
  for (const z of [422, 434, 446, 458]) fan(-858, z, 13.4);
  for (const x of [-782, -770, -758, -746]) fan(x, 400.5, 13.1);
  for (const [x, z, y] of [[-820, 401, 16.3], [-832, 407, 16.3], [-855, 428, 13.4], [-861, 452, 13.4], [-776, 403, 13.1], [-752, 398, 13.1]]) k.box(ALU_D, x, z, y - 0.05, y + 0.3, 0.9, 0.9);
}


const MULLION = surf(0x3b3a38), LOUNGE = 0x7f9a9c;

function lounges(H: Hall) {
  for (const p of [12, 13, 15]) {
    H.restyle(p, (st) => { bare(st, MULLION); st.parapet = 0; });
    if (p === 12) continue;
    for (const f of H.sides) {
      if (f.q.part !== p) continue;
      const fit = fitOf(f.w); fit.cuts = []; fit.panels = []; fit.bands = [];
      if (!f.shown || f.len < 2) continue;
      const lo = 0.5, hi = 3.5, rooms = Math.max(1, Math.round(f.len / 4.4)), rw = f.len / rooms, per = 3;
      const S = f.glass(0, f.len, lo, hi, rooms * per, LOUNGE, true);
      f.hole(0, f.len, lo, hi + 0.14);
      f.draw((g) => {
        const d = g.lod ? 0 : -0.12;
        g.glass(S, 0, f.len, lo, hi, d);
        if (g.lod > 1) { g.paint(MULLION).flat(0, f.len, hi, hi + 0.14, 0); return; }
        const [a, b] = f.wrap(0, f.len, 0.12);
        g.paint(STONE).block(a, b, -1, lo, 0.12, L | R);
        if (!g.lod) g.P.quad([a, g.y(lo), 0.12, b, g.y(lo), 0.12, b, g.y(lo), d, a, g.y(lo), d], 0, 1, 0);
        g.paint(MULLION);
        g.soft(0, f.len, lo, lo + 0.1, d + 0.06, d, T); g.soft(0, f.len, hi - 0.14, hi + 0.14, d + 0.06, d, B);
        for (let i = 0; i <= rooms * per; i++) {
          const s = Math.min(f.len - 0.06, Math.max(0.06, (i * rw) / per)), main = i % per === 0;
          if (g.lod && !main) continue;
          g.post(s, main ? 0.12 : 0.07, lo, hi, d + (main ? 0.12 : 0.09), d);
        }
        if (g.fine) { g.paint(STONE_J); for (let i = 1; i < rooms * per; i++) g.seamV((i * rw) / per, -0.4, lo, 0.12); }
      });
    }
  }
  const B = H.base, y0 = B + 3.62, y1 = B + 4.4;
  const roofs: [number, XZ[], XZ[], XZ][] = [
    [14, [[-841.6, 419.1], [-824.1, 419.1], [-824.1, 412.2], [-825.9, 412.2], [-825.9, 411.7], [-839.2, 411.7], [-839.2, 408.8], [-841.6, 408.8]],
      [...seq(-840, 3.6, 5).map((x): XZ => [x, 418.4]), [-824.9, 415.5], [-840.6, 415.5]], [-827.6, 417.9]],
    [16, [[-803.6, 418.7], [-784.4, 418.7], [-784.4, 407.6], [-788.9, 407.6], [-788.9, 409.9], [-798.1, 409.9], [-798.1, 412], [-803.6, 412]],
      [...seq(-802, 3.4, 6).map((x): XZ => [x, 418.0]), [-786.4, 415.6], [-786.4, 411.4], [-802.7, 414.5]], [-790.2, 417.6]],
  ];
  for (const [p, ring, lights, [lx, lz]] of roofs) {
    const open = (e: Edge) => { const [x, z] = pt2(e, e.len / 2, 0.3); return !H.m.masses.some((q) => q.y1 > y1 && inside(q.poly[0], x, z)); };
    H.on(H.index(p), ({ k }) => {
      roof(k, ring, y0, y1, open, lights);
      k.castLight([lx, B + 3.0, lz], { color: 0xffdcb0, intensity: 4, range: 18 });
    });
  }
  for (const c of H.m.columns ?? []) {
    c.surf = WHITE;
    H.on(c.mass, (g) => { if (g.lod < 2) for (const s of c.at) { const [x, z] = pt2(c.wall.e, s, c.out); column(g.k.m, x, z, c.y0 - 0.6, y0, g.lod, c.r + 0.02, g.fine); } });
  }
}


const wide = (o: Door) => o.w > 1.5 && o.kind !== 'garage';
const FW = 0.06, SIDE = 0.54, FRAME = FW * 2 + SIDE;
const grand = (f: Side, o: Door) => wide(o) && o.main && f.clad > 0;
const leafH = (f: Side, o: Door) => (grand(f, o) ? 2.75 : o.h);
const serviceWall = (f: Side) => f.doors.some((q) => q.kind === 'garage');
const service = (f: Side, o: Door) => o.kind !== 'garage' && !wide(o) && serviceWall(f);
const PAIR = 1.8, PAIR_H = 2.4, pairAt = (f: Side) => f.s(407.2);

const EXIT_AT = 401.5;
function corridorExit(f: Side): Rect {
  const c = f.s(EXIT_AT), w = 1.0, y = Math.min(0, f.H.city.groundY(...f.xz(c, 0.5)) - f.H.base), head = y + 2.3;
  const r: Rect = { s0: c - w / 2 - FW, s1: c + w / 2 + FW, h0: -1.2, h1: head + FW };
  f.hole(r.s0, r.s1, y - 0.4, r.h1);
  f.draw((g) => {
    const d = g.lod ? 0 : -0.1;
    if (d) g.paint(STONE).reveal(r.s0, r.s1, y - 0.4, r.h1, PROUD, d, 0.02, L | R | T, 0.7, 0.95, 0.85);
    g.paint(ALU_D).flat(r.s0, r.s1, y - 0.4, d ? y : r.h1, d ? d - 0.01 : 0);
    const v0 = g.k.m.nv, i0 = g.k.m.ni;
    craftDoor(g.k, { e: f.e, s0: c - w / 2, s1: c + w / 2, y0: y, y1: head }, { kind: 'storefront', leaves: 1, color: 0x6f767a, frame: 0x8d9396, frameW: FW, depth: 0.08, stile: 0.085, bottom: 0.24, mid: 1.0, o: d, keep: true });
    if (!g.lod) ease(g, v0, i0, d, 0.5);
    g.k.m.style = 0; g.k.m.bay = 0;
    g.on(f);
  });
  return r;
}
const stairLeaf = (f: Side, o: Door) => f.q.part === 0 && f.e.nx > 0.9 && !wide(o);
function entryHole(f: Side, o: Door): Rect {
  if (service(f, o)) { const c = pairAt(f), y = o.ground + o.rise - f.H.base; return { s0: c - PAIR / 2 - FW, s1: c + PAIR / 2 + FW, h0: -1.2, h1: y + PAIR_H + FW }; }
  const y = o.ground + o.rise - f.H.base, half = o.w / 2 + (o.kind === 'garage' ? 0 : wide(o) ? FRAME : FW);
  return { s0: o.s - half, s1: o.s + half, h0: -1.2, h1: y + leafH(f, o) + (o.kind === 'garage' ? 0 : FW) };
}

function sconce(g: Ink, s: number, h: number, o: number) {
  g.paint(ALU_D).soft(s - 0.08, s + 0.08, h - 0.34, h + 0.34, o + 0.03, o);
  g.paint(LAMP).block(s - 0.055, s + 0.055, h - 0.27, h + 0.27, o + 0.11, L | R, o + 0.03, 0.015);
  g.paint(STEEL);
  for (const v of [h - 0.32, h + 0.27]) g.block(s - 0.07, s + 0.07, v, v + 0.05, o + 0.13, ALL, o + 0.03, 0.008);
}

function dropSlab(g: Ink, o: Door) {
  const m = g.k.m, e = o.wall.e, y = o.ground + o.rise, F = m.f;
  const on = (v: number) => {
    const i = v * 10, dx = F[i] - e.a[0], dz = F[i + 2] - e.a[1], d = dx * e.nx + dz * e.nz;
    return d > -0.02 && d < 0.62 && F[i + 1] > y - 1.02 && F[i + 1] < y + 0.08 && Math.abs(dx * e.tx + dz * e.tz - o.s) < o.w / 2 + 0.32;
  };
  for (let t = 0; t < m.ni; t += 3) {
    const v = m.idx[t];
    if (m.c[v * 4 + 3] === SURF.concrete && on(v) && on(m.idx[t + 1]) && on(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = v;
  }
}

function dropOverhead(g: Ink, o: Door) {
  const m = g.k.m, e = o.wall.e, y = o.ground + o.rise, F = m.f;
  const on = (v: number) => {
    const i = v * 10, dx = F[i] - e.a[0], dz = F[i + 2] - e.a[1], d = dx * e.nx + dz * e.nz;
    return d > -0.01 && d < 0.2 && F[i + 1] > y - 0.01 && F[i + 1] < y + o.h + 0.16 && Math.abs(dx * e.tx + dz * e.tz - o.s) < o.w / 2 + 0.13;
  };
  for (let t = 0; t < m.ni; t += 3) {
    const v = m.idx[t], i = v * 10;
    if (m.idx[t + 1] === v || F[i + 1] < y - 0.01 || F[i + 1] > y + o.h + 0.16 || !on(v) || !on(m.idx[t + 1]) || !on(m.idx[t + 2])) continue;
    const w = m.idx[t + 1] * 10, u = m.idx[t + 2] * 10, out = (j: number) => (F[j] - e.a[0]) * e.nx + (F[j + 2] - e.a[1]) * e.nz;
    if (Math.max(out(i), out(w), out(u)) > 0.05) m.idx[t + 1] = m.idx[t + 2] = v;
  }
}

function ease(g: Ink, from: number, i0: number, seat: number, press: number) {
  const m = g.k.m, F = m.f, C = m.c, e = g.f.e;
  for (let t = i0; t < m.ni; t += 3) {
    const v = m.idx[t], j = v * 4;
    if (C[j] === 0x15 && C[j + 1] === 0x15 && C[j + 2] === 0x15) m.idx[t + 1] = m.idx[t + 2] = v;
  }
  for (let v = from; v < m.nv; v++) {
    const i = v * 10;
    if (press < 1) {
      const d = (F[i] - e.a[0]) * e.nx + (F[i + 2] - e.a[1]) * e.nz - seat, back = Math.min(d, 0.1) * (1 - press) + Math.max(0, d - 0.1) * 0.5;
      F[i] -= e.nx * back; F[i + 2] -= e.nz * back;
    }
    if (F[i + 9]) continue;
    const nx = F[i + 3], ny = F[i + 4], nz = F[i + 5], l = Math.hypot(nx, ny, nz);
    if (l < 1e-3 || (nx * e.nx + nz * e.nz) / l > 0.9) continue;
    const x = (nx / l) * 0.4 + e.nx, y = (ny / l) * 0.4, z = (nz / l) * 0.4 + e.nz, s = Math.max(l, 0.95) / Math.hypot(x, y, z);
    F[i + 3] = x * s; F[i + 4] = y * s; F[i + 5] = z * s;
  }
}

function entrance(f: Side, o: Door) {
  const y = o.ground + o.rise - f.H.base, a = o.s - o.w / 2, b = o.s + o.w / 2, head = y + o.h;
  if (o.kind === 'garage') {
    f.draw((g) => {
      dropOverhead(g, o);
      if (g.lod) g.paint(STONE).flat(Math.max(0, a - 0.15), Math.min(f.len, b + 0.15), y - 0.4, head + 0.15, 0.03);
    });
    return;
  }
  const R0 = entryHole(f, o);
  if (service(f, o)) {
    const c = pairAt(f), clad = f.clad;
    f.hole(R0.s0, R0.s1, y - 0.4, R0.h1);
    f.part((W) => { for (const t of [406.0, 409.5]) P.sconce(W, f.s(t), 3.35, { kind: 'box', size: 1.1, o: clad, over: true }); });
    f.draw((g) => {
      hideGeneratedDoor(g.k, o);
      if (g.lod) g.paint(STONE).flat(Math.max(0, a - 0.15), Math.min(f.len, b + 0.15), y - 0.4, head + 0.15, 0.03);
      if (!g.lod) dropSlab(g, o);
      const d = g.lod ? 0 : -0.05;
      if (d) {
        g.paint(STONE).reveal(R0.s0, R0.s1, y - 0.4, R0.h1, clad, d, 0.02, L | R | T, 0.7, 0.95, 0.85);
        g.paint(ALU_D).flat(R0.s0, R0.s1, y - 0.4, R0.h1, d - 0.01);
      } else g.paint(surf(0xd8d4c8)).flat(R0.s0, R0.s1, y - 0.4, R0.h1, 0.05);
      const v0 = g.k.m.nv, i0 = g.k.m.ni;
      craftDoor(g.k, o, { kind: 'steel', leaves: 2, width: PAIR, height: PAIR_H, at: c, flat: true, color: 0xc9c5ba, frame: 0x8f8c84, frameW: FW, depth: 0.06, o: g.lod ? 0.05 : d, keep: true });
      if (!g.lod) ease(g, v0, i0, d, 0.5);
      g.k.m.style = 0; g.k.m.bay = 0;
      g.on(f);
    });
    return;
  }
  const side = wide(o) && R0.s0 > 0.1 && R0.s1 < f.len - 0.1;
  const hood = side && f.e.nz < -0.9;
  if (hood) canopy(f, o);
  const edge = side ? FRAME : FW, clad = f.clad, reach = side ? FRAME : FW, top = R0.h1;
  const right = b + edge + 0.4 < f.len - 0.2, r = right ? b + edge + 0.4 : a - edge - 0.4;
  const lamps = (side ? [a - edge - 0.4, b + edge + 0.4] : [r]).filter((s) => s > 0.15 && s < f.len - 0.15);
  if (side && o.main) f.part((W: KitWall) => P.intercom(W, r, y + 1.08, { buttons: 4, o: clad, surf: STEEL }));
  const back = clad ? 0.16 : 0, tuck = 0.025;
  if (back) f.hole(a - reach, b + reach, y - 0.4, top);
  const look: DoorOpts = { kind: 'storefront', color: 0xb9bec0, frame: 0xaeb3b6, frameW: FW, depth: 0.1, height: leafH(f, o), stile: 0.085, bottom: 0.24, mid: 1.0, sidelights: side ? SIDE : 0, base: 0.1, ...(stairLeaf(f, o) ? { leaves: 1, latch: 'left' as const } : {}) };
  f.draw((g) => {
    const sunk = g.lod ? 0 : back;
    hideGeneratedDoor(g.k, o);
    if (!g.lod) dropSlab(g, o);
    if (back && !sunk) g.paint(ALU_D).flat(a - reach, b + reach, y - 0.4, top, 0);
    if (sunk) {
      g.paint(STONE).reveal(a - reach, b + reach, y - 0.4, top, clad, -sunk, tuck, L | R | T, 0.7, 0.95, 0.85);
      g.paint(dim(STONE, 0.75)).P.quad([a - reach, g.y(y), clad, b + reach, g.y(y), clad, b + reach, g.y(y), -sunk, a - reach, g.y(y), -sunk], 0, 1, 0, 0.9, 0.8);
      g.paint(ALU_D).flat(a - reach, b + reach, y - 0.4, y, -sunk);
    } else if (!g.lod) g.paint(ALU_D).soft(a - reach, b + reach, y - 0.4, y, 0.1, 0, L | R);
    const v0 = g.k.m.nv, i0 = g.k.m.ni;
    craftDoor(g.k, o, { ...look, o: -sunk, keep: true });
    if (!g.lod) ease(g, v0, i0, -sunk, o.main || hood ? 1 : 0.4);
    g.k.m.style = 0; g.k.m.bay = 0;
    g.on(f);
    if (g.lod) return;
    if (!side && !clad) { g.paint(STONE); g.course(Math.max(0, a - 0.3), Math.min(f.len, b + 0.3), top, top + 0.33, 0.16); }
    for (const s of lamps) sconce(g, s, y + 2.0, clad);
    if (g.fine && r > 0.15) {
      g.paint(DARK).block(r - 0.06, r + 0.06, y + 1.3, y + 1.48, clad + 0.04, ALL, clad, 0.008);
      g.paint(surf(0x3a6a50, SURF.lamp)).flat(r - 0.025, r + 0.025, y + 1.42, y + 1.44, clad + 0.046);
    }
    if (o.main && side) {
      const s = b + 0.12, out = 0.75, [x, z] = f.xz(s, out), base = g.k.groundY(x, z) - f.H.base + LIFT;
      g.paint(STEEL).solid(s - 0.06, s + 0.06, base - 0.2, base + 1.1, out - 0.06, out + 0.06);
      g.paint(DARK).block(s - 0.05, s + 0.05, base + 0.9, base + 1.05, out + 0.075, ALL, out + 0.06);
      if (!g.fine) return;
      g.paint(ALU_D).solid(s - 0.09, s + 0.09, base - 0.1, base + 0.02, out - 0.09, out + 0.09);
      g.paint(surf(0x2f5f9e)).boss(s, base + 0.975, 0.04, out + 0.075, out + 0.085);
    }
  });
}

function inside(ring: readonly (readonly [number, number])[], x: number, z: number) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}

function hoodOf(f: Side, o: Door) {
  const a = o.s - 3.2, b = o.s + 3.2, ws = f.d.walls;
  const wrap = b > f.len && !f.out1 ? ws[(f.w.i + 1) % ws.length].e.len : 0;
  return { a, b, wrap, d: wrap ? wrap + 1.5 : 2.6, h: 3.15, posts: [o.s - 2.6, o.s + 2.6] };
}
function canopy(f: Side, o: Door) {
  const { a, b, wrap, d, h, posts } = hoodOf(f, o);
  const slab = (g: Ink, s: Surf, grow: number, h0: number, h1: number) => {
    const m = g.k.m.paint(s), end = wrap ? f.len : b + grow;
    m.ebox(f.e, a - grow, end, g.y(h0), g.y(h1), 0, d + grow, 0);
    if (wrap) m.ebox(f.e, end, b + grow, g.y(h0), g.y(h1), wrap, d + grow, 0);
  };
  f.draw((g) => {
    if (g.lod > 1) return;
    const m = g.k.m;
    slab(g, WHITE, 0, h, h + 0.4);
    slab(g, COPING, 0.04, h + 0.4, h + 0.48);
    for (const s of posts) {
      const [x, z] = f.xz(s, d - 0.4);
      const seg = g.lod ? 6 : g.fine ? 20 : 10;
      m.paint(WHITE).cyl(x, g.y(-0.8), z, 0.16, 0.16, h + 0.8, seg, false);
      if (g.lod) continue;
      m.paint(STONE).cyl(x, g.y(-0.8), z, 0.21, 0.21, 1.0, seg);
      if (g.fine) m.paint(dim(WHITE, 0.85)).cyl(x, g.y(h - 0.08), z, 0.18, 0.18, 0.08, seg, false);
    }
    if (g.lod) return;
    if (!g.fine) return;
    g.paint(dim(WHITE, 0.72));
    for (const s of P.spaced(a, b, 1.6)) g.seamV(s, h + 0.06, h + 0.4, d, 0.018);
    for (const s of [o.s - 1.4, o.s + 1.4]) { const [x, z] = f.xz(s, 1.2); downlight(m, x, g.y(h), z); }
  });
  f.H.solid(f.i, (k) => {
    for (const s of posts) { const [x, z] = f.xz(s, d - 0.4); k.m.box(x, f.H.base - 0.8, z, 0.3, h + 0.8, 0.3, 1, 0); }
  });
}
