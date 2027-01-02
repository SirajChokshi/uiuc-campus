import { MODE, SURF, TRIM, at, cloneStyle, edgeAB, material, mixc, pt2, shade, type Edge, type MassSite, type Model, type P3, type Style, type Surf, type Wall, type XZ } from './_api.ts';
import type { Fit } from '../place.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import * as C from '../realism/mf-craft-ornament.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { JOINT, joints } from '../realism/brickwork-kit.ts';
import { arc } from '../realism/mf-parts-window.ts';
import { condenser, exhaust, hatch, mushroom, rtu, rtuFar } from '../realism/roofwork-gear.ts';
import { FIN, Frame, turnDeck } from '../realism/roofwork-kit.ts';
import { ALL, B, Face, L, R, T, dim, dripCols, noise, noise2, paint, soil, type Glass, type Hole, type Mottle, type Sec } from './_604-e-green-st-kit.ts';
import { archRing, block, crestPiece, keys, pendant, stud } from './_604-e-green-st-trim.ts';

const ID = 'osm:way/265508785';
const BROWN = paint(0xb07a56, SURF.brick2);
const RED = paint(0xa45a46, SURF.brick);
const BACK = paint(0x8a5a48, SURF.brick2);
const TERRA = paint(0xf5f1e9);
const CREAM = paint(0xf1ede5);
const WHITE = paint(0xe4e2dc);
const BRONZE = paint(0x3a3632);
const EMBLEM = paint(0x4a4644);
const ROD = paint(0xe2e1dc);
const FITTING = paint(0xb4b4b0);
const BRASS = paint(0xb08d4a, SURF.metal);
const LAMP = paint(0xffdcae, SURF.lamp);
const DECK = paint(0xc8c7c2, SURF.membrane);
const GREY = paint(0xa3a4a3, SURF.membrane);
const TAR = paint(0x4c4b4c, SURF.membrane);
const COPING = paint(0x8f8c86, SURF.concrete);
const CAPSTONE = paint(0xd8d4cc, SURF.dressed);

function dress() {
  Object.assign(BROWN, material('brick_blend', '#b07a56', { s: SURF.brick2, c: 0xb07a56 }));
}

const aged = (s: Surf, k: number): Surf => ({ c: soil(s.c, k), s: s.s });

const BASE = -0.3, FOOT = 4.4, DECKY = 7.9, LOW = -2.3;
const SILL = 5.15, HEAD = 7.2, BELT = 7.98, CORN = 8.42, CTOP = 8.92, PAR = 9.6;
const G = -0.17, THICK = -0.32;
const up = (y: number) => y - BASE;
const rel = (h: Hole, o = 0): P.Opening => ({ s0: h.s0, s1: h.s1, y0: up(h.y0), y1: up(h.y1), o });

const ONE: [number, number, Surf][] = [[1.4, 2.7, WHITE], [13.2, 14.5, BRONZE], [20.05, 21.35, BRONZE]];
const PAIR: [number, number] = [23.55, 25.65], MIDPAIR: [number, number] = [16.45, 18.55];
const BAYS: [number, number, Surf][] = [[3.55, 7.5, WHITE], [8.5, 12.4, BRONZE], [26.3, 28.8, WHITE]];
const TABLETS = [0.65, 8.0, 19.3, 23.05];
const PIERS = [15.7, 22.35];
const LEDGE: [number, number] = [15.6, 22.55];
const BAYO = 0.08;

const SEAM = 37.9;
const TURN = 39.7;
const SOF = 2.78, CAN = 3.5, DEEP = 1.56;
const WSILL = 5.1, WHEAD = 6.7, WCORN = 7.9, WTOP = 9.3, DADO = 0.76;
const WIDE = [2.3, 7.4, 27.6, 33.8], NARROW = [17.3, 19.5, 24.0, 37.2], SLIT = 30.6;
const ENTRY: [number, number] = [10.0, 14.6];
const NOOKS: [number, number][] = [[3.9, 5.6], [10.7, 13.9]];
const NOOKD = -0.9, ENTO = 0.08, DEEPG = -0.34;

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const hole = (s0: number, s1: number, y0: number, y1: number): Hole => ({ s0, s1, y0, y1 });
const bayHole = (a: number, b: number) => hole(a + 0.3, b - 0.3, SILL, HEAD);
const riseOf = (pair: boolean) => (pair ? 0.2 : 0.13);
const FLAT = HEAD + 0.1;
const unseen = (k: MassSite, y: number) => y > ((k as MassSite & { ceiling?: number }).ceiling ?? Infinity);

function restyle(st: Style, wall: Surf, deck: Surf, keepGround: boolean) {
  st.wall = { ...wall }; st.trim = { ...TERRA }; st.trimGiven = false;
  st.roof = { ...deck }; st.deck = { ...deck };
  st.cornice = 0; st.parapet = 0; st.bands = false; st.second = undefined; st.bays = undefined; st.top = undefined;
  st.exact = true; st.feat.delete('cornice'); st.feat.add('no_clutter');
  st.win = { ...st.win, mode: MODE.none };
  if (!keepGround) { st.ground = undefined; st.plinthH = 0; st.baseCourse = false; }
}


function lights(f: Face, h: Hole, n: number, frame: Surf, wall: Surf, face = 0, lit = 0.6, g = G, fw = 0.065): Glass {
  f.reveal(wall, h.s0, h.s1, h.y0, h.y1, face, g);
  const w = f.q ? f.flatGlass(h, face, frame, lit, fw) : f.glass(h.s0, h.s1, h.y0, h.y1, g, frame, lit, face);
  f.frame(w, h.s0, h.s1, h.y0, h.y1, fw);
  for (let i = 1; i < n; i++) f.post(w, h.s0 + ((h.s1 - h.s0) * i) / n, Math.max(0.09, fw), h.y0 + 0.05, h.y1 - 0.05);
  return w;
}

function sash(f: Face, w: Glass, a: number, b: number, y0: number, y1: number, t = 0.035) {
  if (f.hi) f.bar(w).frame(a, b, y0, y1, t, w.g + 0.028, w.g, 0.85, ALL, t, false);
}

function chicago(f: Face, h: Hole, frame: Surf, wall: Surf, face = 0, heavy = false, lit = 0.6, bar = 0.48) {
  const fw = heavy ? 0.09 : 0.065, pw = heavy ? 0.13 : 0.1;
  const w = lights(f, h, 1, frame, wall, face, lit, G, fw);
  const k = (h.s1 - h.s0) * (heavy ? 0.25 : 0.24), a = h.s0 + k, b = h.s1 - k;
  f.post(w, a, pw, h.y0 + 0.05, h.y1 - 0.05); f.post(w, b, pw, h.y0 + 0.05, h.y1 - 0.05);
  for (const [p, q] of [[h.s0 + fw, a - pw / 2], [b + pw / 2, h.s1 - fw]]) {
    if (!heavy) continue;
    f.rail(w, h.y0 + bar, 0.09, p - 0.02, q + 0.02);
    sash(f, w, p, q, h.y0 + bar + 0.045, h.y1 - fw, 0.045);
    sash(f, w, p, q, h.y0 + fw * 1.3, h.y0 + bar - 0.045, 0.035);
  }
  sash(f, w, a + pw / 2, b - pw / 2, h.y0 + fw * 1.3, h.y1 - fw, heavy ? 0.045 : 0.035);
  return w;
}

const craft = (f: Face) => C.onEdge(f.k, f.e, 0, TERRA, BROWN);

function keystone(f: Face, c: number, y0: number, y1: number, w: number, o0: number, o1: number) {
  const g = f.brush(TERRA);
  const pts: Sec[] = [[c - w * 0.36, y0], [c + w * 0.36, y0], [c + w / 2, y1], [c - w / 2, y1]];
  if (f.q) { g.poly(pts, o0 + 0.06); return; }
  g.slab(pts, o0, o1);
}

function sill(f: Face, a: number, b: number, y: number, root: number, d: number, h: number) {
  f.use(TERRA);
  if (f.q) f.p.front(a, b, y - h, y, root + 0.05); else f.run(a, b, [[root, y - h - 0.03], [root + d, y - h + 0.05], [root + d, y - 0.02], [G, y + 0.01]]);
}


function hung(f: Face, w: Glass, a: number, b: number, y0: number, y1: number, mid = (y0 + y1) / 2) {
  f.rail(w, mid, 0.065, a - 0.02, b + 0.02);
  if (!f.hi) return;
  f.bar(w).frame(a, b, mid + 0.03, y1, 0.04, w.g + 0.04, w.g, 0.9, L | R | T, 0.04, true);
  f.p.frame(a, b, y0, mid - 0.03, 0.04, w.g + 0.018, w.g, 0.82, L | R | B, 0.04, false);
}

function arched(f: Face, a: number, b: number, frame: Surf, pair = false, ac = pair) {
  const rise = riseOf(pair), n = f.q ? 4 : f.hi ? 10 : 6, c = (a + b) / 2, hw = (b - a) / 2, fw = 0.06;
  const curve = arc(a, b, HEAD, rise, n), ccw = [...curve].reverse();
  f.reveal(BROWN, a, b, SILL, HEAD, 0, G, L | R | B);
  const w = f.glass(a, b, SILL, HEAD, f.q ? 0.03 : G, frame, 0.65, f.q ? 0.2 : 0);
  f.frame(w, a, b, SILL, HEAD, fw);
  const head = f.q ? 0.05 : w.o - 0.012;
  f.use(dim(frame, frame === WHITE ? 0.93 : 1.6)).poly(ccw, head, 0.9);
  if (!f.q) {
    f.lid(a, b, HEAD, head, w.o, 1, 0.9);
    f.use(BROWN).loop(ccw, 0, ccw, head, true, 0.8, 0.6, false);
    const p = f.use(BROWN);
    p.grid = true; p.du = 0; p.dv = -f.k.mass.y0;
    for (let i = 0; i < n; i++) { const [s0, y0] = curve[i], [s1, y1] = curve[i + 1]; p.quad([s0, y0, 0, s1, y1, 0, s1, HEAD + rise, 0, s0, HEAD + rise, 0], 0, 0, 1); }
    p.grid = false;
  }
  const lo = SILL + fw * 1.3, hi = HEAD - fw;
  if (pair) {
    f.post(w, c, 0.14, SILL + 0.05, HEAD - 0.03);
    if (ac) {
      f.rail(w, HEAD - 0.5, 0.09, a + 0.05, c);
      f.use(WHITE).front(a + fw, c - 0.07, HEAD - 0.46, hi, w.g + 0.012, 0.9);
      sash(f, w, a + fw, c - 0.07, lo, HEAD - 0.54);
    } else hung(f, w, a + fw, c - 0.07, lo, hi);
    hung(f, w, c + 0.07, b - fw, lo, hi);
  } else hung(f, w, a + fw, b - fw, lo, hi);
  const on = craft(f);
  archRing(on, c, HEAD, hw, rise, BROWN);
  keys(on, c, HEAD, hw, rise);
  sill(f, a - 0.16, b + 0.16, SILL, 0, 0.11, 0.15);
}

function flatHead(f: Face, a: number, b: number, frame: Surf) {
  const w = lights(f, hole(a, b, SILL, FLAT), 1, frame, BROWN, 0, 0.65, G, 0.06);
  hung(f, w, a + 0.06, b - 0.06, SILL + 0.078, FLAT - 0.06);
  keys(craft(f), (a + b) / 2, FLAT - 0.04, (b - a) / 2, 0.08);
  sill(f, a - 0.16, b + 0.16, SILL, 0, 0.11, 0.15);
}

const SOFFIT = CORN + 0.16;
function southCornice(f: Face, a: number, b: number, o: number, left: boolean, right: boolean) {
  const y = SOFFIT;
  const sec = new P.Section(y - 0.1).to(o + 0.06, y - 0.04).up(0.04).out(0.3).up(0.13).add('ogee', 0.14, 0.12).up(0.05).close(0.03, o);
  f.use(TERRA); f.wrap(a, b, sec, left, right);
}

function modillions(f: Face, a: number, b: number) {
  const n = Math.max(1, Math.round((b - a) / 0.66)), on = craft(f);
  for (let i = 0; i < n; i++) block(on, a + ((i + 0.5) * (b - a)) / n, SOFFIT - 0.02, Math.min(0.44, ((b - a) / n) * 0.66), 0.13, 0.2);
}

function parapet(f: Face, a: number, b: number, top: number, o = 0, slots: number[] = [], hw = 0.065) {
  const hs = slots.map((x) => hole(x - hw, x + hw, CTOP + 0.16, top - 0.16)).sort((p, q) => p.s0 - q.s0);
  if (f.q) f.skin(BROWN, a, b, CTOP - 0.05, top, 0.85, 1, o);
  else if (!f.hi) {
    f.skin(BROWN, a, b, CTOP - 0.05, top, 1, 1, o);
    f.use(dim(BROWN, 0.72));
    for (const h of hs) f.p.front(h.s0, h.s1, h.y0, h.y1, o + 0.015, 0.95, 0.85);
  } else {
    f.pierced(BROWN, a, b, CTOP - 0.05, top, hs, o);
    const d = o - 0.035, p = f.use(dim(BROWN, 0.8));
    p.grid = true; p.du = 0; p.dv = -f.k.mass.y0;
    for (const h of hs) p.front(h.s0, h.s1, h.y0, h.y1, d, 1, 0.9);
    p.grid = false;
    f.use(dim(BROWN, 0.85));
    for (const h of hs) f.p.ring(h.s0, h.s1, h.y0, h.y1, o, 0, d, true, 0.9, 0.8);
  }
  f.use(dim(BACK, 0.9)); f.back(a, b, DECKY, top, THICK);
  f.side(a, CTOP - 0.1, top, THICK, o, -1); f.side(b, CTOP - 0.1, top, THICK, o, 1);
}
const slotsIn = (a: number, b: number, pitch = 0.4) => {
  const n = Math.floor((b - a) / pitch);
  return Array.from({ length: Math.max(0, n) }, (_, i) => (a + b) / 2 + (i - (n - 1) / 2) * pitch);
};

function post(f: Face, a: number, b: number, top: number, o: number) {
  f.use(BROWN); f.box(a, b, CTOP - 0.02, top, THICK + 0.02, o + 0.07, L | R);
  f.brush(CAPSTONE).cube(a - 0.04, b + 0.04, top, top + 0.1, THICK - 0.04, o + 0.11);
}

const CREST = PAR + 0.16;
function crest(f: Face, a: number, b: number) {
  const c = (a + b) / 2, o = 0.06, wide = b - a > 3, pw = wide ? 0.36 : 0.18;
  const crown = wide ? 0.56 : 0.4, hw = wide ? 0.94 : 0.66, peak = CREST + (wide ? 0.26 : 0.24);
  const flank = wide ? [0.74, 1.04, 1.34] : [0.5, 0.69, 0.88];
  parapet(f, a, b, CREST, o, flank.flatMap((d) => [c - d, c + d]), wide ? 0.065 : 0.05);
  const n = f.q ? 3 : f.hi ? 7 : 3, foot = CREST - 0.03, lift = peak - foot;
  const sweep: Sec[] = Array.from({ length: n + 1 }, (_, i) => {
    const t = ((i / n) * Math.PI) / 2;
    return [c - hw + (hw - crown) * Math.sin(t), foot + lift * (1 - Math.cos(t))];
  });
  const top: Sec[] = [...sweep, ...sweep.slice().reverse().map(([x, y]): Sec => [2 * c - x, y])];
  const pts: Sec[] = [...top, [c + hw, CREST - 0.1], [c - hw, CREST - 0.1]];
  const p = f.use(BROWN);
  p.grid = true; p.du = 0; p.dv = -f.k.mass.y0;
  for (let i = 0; i + 1 < top.length; i++) {
    const [x0, y0] = top[i], [x1, y1] = top[i + 1];
    if (y0 > CREST || y1 > CREST) p.quad([x0, CREST, o, x1, CREST, o, x1, Math.max(CREST, y1), o, x0, Math.max(CREST, y0), o], 0, 0, 1);
  }
  p.grid = false;
  f.brush(dim(BACK, 0.9)).sheet(pts, THICK - 0.005, -1, 0.8);
  const path: Sec[] = [[a, foot], ...top, [b, foot]];
  const sec: Sec[] = f.q ? [[0, o + 0.04], [0.1, o + 0.04], [0.1, THICK]] : f.hi ? [[0, o], [0, o + 0.045], [0.08, o + 0.045], [0.1, o + 0.025], [0.1, THICK - 0.04], [0, THICK - 0.04]] : [[0, o + 0.04], [0.1, o + 0.04], [0.1, THICK - 0.04], [0, THICK - 0.04]];
  f.brush(CAPSTONE).frameOn(path, sec, false, 1, true);
  post(f, a, a + pw, CREST + 0.14, o); post(f, b - pw, b, CREST + 0.14, o);
  crestPiece(craft(f), c, CTOP + 0.1, o + 0.1, wide ? 0.84 : 0.66);
}

const band = (o: number, y: number, d: number, h: number): Sec[] => [[o, y - d], [o + d, y + d * 0.6], [o + d, y + h], [o, y + h + 0.03]];

function greatBay(f: Face, a: number, b: number, frame: Surf) {
  const h = bayHole(a, b), o = BAYO, wide = b - a > 3, on = craft(f);
  f.use(TERRA);
  f.p.front(a, h.s0, SILL, HEAD, o); f.p.front(h.s1, b, SILL, HEAD, o); f.p.front(a, b, HEAD, HEAD + 0.2, o, 1, 0.95);
  f.runoff(TERRA, a, b, HEAD + 0.2, BELT, o, 0.3);
  f.runoff(TERRA, a, b, BELT, SOFFIT, o, 0.3);
  f.use(TERRA); f.side(a, SILL, SOFFIT, 0, o, -1); f.side(b, SILL, SOFFIT, 0, o, 1);
  if (wide) chicago(f, h, frame, TERRA, o, true, 0.7, frame === WHITE ? 0.48 : 1.15);
  else { const w = lights(f, h, 1, frame, TERRA, o, 0.6, G, 0.08); hung(f, w, h.s0 + 0.08, h.s1 - 0.08, SILL + 0.1, HEAD - 0.08); }
  const studs = wide ? 4 : 2;
  for (let i = 0; i < studs; i++) stud(on, a + 0.35 + ((b - a - 0.7) * i) / (studs - 1), HEAD + 0.1, o);
  f.use(TERRA);
  f.run(a - 0.04, b + 0.04, [[o, HEAD + 0.17], [o + 0.07, HEAD + 0.22], [o + 0.07, HEAD + 0.29], [o, HEAD + 0.32]]);
  f.run(a - 0.03, b + 0.03, band(o, BELT, 0.06, 0.12));
  f.run(a - 0.1, b + 0.1, [[G, SILL - 0.17], [0, SILL - 0.17], [o + 0.14, SILL - 0.11], [o + 0.14, SILL - 0.02], [G, SILL + 0.005]], [[0, SILL - 0.17], [o + 0.14, SILL - 0.11], [o + 0.14, SILL], [o, SILL + 0.005]]);
  const n = wide ? 4 : 2;
  for (let i = 0; i < n; i++) block(on, a + 0.25 + ((b - a - 0.5) * i) / (n - 1), SILL - 0.14, 0.34, 0.17, 0.17);
  southCornice(f, a - 0.04, b + 0.04, 0.12, false, false);
  crest(f, a, b);
}

function pier(f: Face, c: number) {
  const g = f.brush(TERRA);
  g.box(c - 0.25, c + 0.25, 6.4, 7.0, 0, 0.06);
  f.use(TERRA); f.run(c - 0.31, c + 0.31, [[0, 6.96], [0.1, 7.04], [0.13, 7.08], [0.13, 7.16], [0, 7.18]]);
  const field = hole(c - 0.26, c + 0.26, 7.32, CORN - 0.2);
  f.around(TERRA, c - 0.38, c + 0.38, 7.16, SOFFIT, f.q ? [] : [field], 0.1);
  f.use(TERRA); f.side(c - 0.38, 7.16, SOFFIT, 0, 0.1, -1); f.side(c + 0.38, 7.16, SOFFIT, 0, 0.1, 1);
  if (!f.q) f.sunk(TERRA, field.s0, field.s1, field.y0, field.y1, 0.1, 0.03, 0.04);
  f.use(TERRA);
  f.run(c - 0.44, c + 0.44, [[0, CORN - 0.08], [0.16, CORN], [0.16, CORN + 0.06], [0.54, CORN + 0.18], [0.54, CORN + 0.34], [0.62, CORN + 0.44], [0.62, CORN + 0.52], [0, CORN + 0.55]]);
  const top = PAR + 0.16, cap = hole(c - 0.25, c + 0.25, CTOP + 0.16, top - 0.12);
  f.around(TERRA, c - 0.38, c + 0.38, CTOP, top, f.q ? [] : [cap], 0.1);
  f.use(TERRA); f.side(c - 0.38, CTOP, top, THICK - 0.02, 0.1, -1); f.side(c + 0.38, CTOP, top, THICK - 0.02, 0.1, 1); f.back(c - 0.38, c + 0.38, PAR - 0.1, top, THICK - 0.02);
  f.brush(TERRA).cube(c - 0.44, c + 0.44, top, top + 0.1, THICK - 0.06, 0.16);
  if (f.q) return;
  f.sunk(TERRA, cap.s0, cap.s1, cap.y0, cap.y1, 0.1, 0.03, 0.04);
  const y = (cap.y0 + cap.y1) / 2;
  const shield = (k: number): Sec[] => [[-0.08, -0.1], [0.08, -0.1], [0.1, -0.02], [0.07, 0.07], [0, 0.11], [-0.07, 0.07], [-0.1, -0.02]].map(([u, v]) => [c + u * k, y + v * k]);
  f.brush(EMBLEM).sheet(shield(1), 0.085, 1, 1);
  f.brush(TERRA).sheet(shield(0.5), 0.095, 1, 0.9);
}

function southMottle(): Mottle {
  const hs: [number, number][] = [...ONE.map(([a, b]): [number, number] => [a, b]), PAIR, MIDPAIR, ...BAYS.map(([a, b]): [number, number] => [a, b])];
  const runoff = (x: number, y: number) => {
    const below = SILL - 0.1 - y;
    if (below < -0.1 || below > 0.8) return 0;
    for (const [a, b] of hs) if (x > a - 0.25 && x < b + 0.25) return 0.5 * (1 - Math.max(0, below) / 0.8) * (0.4 + 0.6 * noise(x * 2.2, a));
    return 0;
  };
  return {
    of: BROWN, step: 0.85,
    tone: (x, y) => 0.12 * noise2(x * 0.5, y * 0.8, 31) + 0.15 * Math.max(0, (y - BELT) / 0.6),
    tint: (x, y) => mixc(shade(BROWN.c, 0.93 + 0.14 * noise2(x * 0.35, y * 0.6, 17)), 0x5a4034, runoff(x, y) * 0.6),
  };
}

function south(f: Face) {
  if (unseen(f.k, FOOT - 0.2)) return;
  const len = f.e.len, on = craft(f);
  const holes = [...ONE.map(([a, b], i) => hole(a, b, SILL, i ? HEAD + riseOf(false) : FLAT)), ...[PAIR, MIDPAIR].map(([a, b]) => hole(a, b, SILL, HEAD + riseOf(true))), ...BAYS.map(([a, b]) => hole(a, b, SILL, SOFFIT))];
  f.around(BROWN, 0, len, FOOT, SOFFIT, f.q ? [] : holes);
  ONE.forEach(([a, b, fr], i) => (i ? arched(f, a, b, fr) : flatHead(f, a, b, fr)));
  arched(f, PAIR[0], PAIR[1], WHITE, true);
  arched(f, MIDPAIR[0], MIDPAIR[1], BRONZE, true, false);
  for (const c of TABLETS) pendant(on, c, BELT - 0.14);
  for (const c of PIERS) pier(f, c);
  f.use(TERRA);
  f.run(LEDGE[0], LEDGE[1], new P.Section(4.48).out(0.14).up(0.28).add('cyma', 0.08, 0.06).up(0.08).close(0.04));
  southCornice(f, 0, len, 0, true, false);
  let x = 0;
  const stretch = (a: number, b: number) => {
    f.use(TERRA); f.run(a, b, band(0, BELT, 0.05, 0.12), undefined, false);
    const lo = a === 0 ? 0.6 : a;
    const piers = PIERS.filter((c) => c > a && c < b);
    if (piers.length) {
      const ends = [lo + 0.25, ...piers.flatMap((c) => [c - 0.6, c + 0.6]), b - 0.25], slots: number[] = [];
      for (let i = 0; i < ends.length; i += 2) slots.push(...slotsIn(ends[i], ends[i + 1]));
      parapet(f, a, b, PAR, 0, slots);
      const runs = [a + 0.1, ...piers.flatMap((c) => [c - 0.5, c + 0.5]), b - 0.1];
      for (let i = 0; i < runs.length; i += 2) modillions(f, runs[i], runs[i + 1]);
    } else { parapet(f, a, b, PAR, 0, slotsIn(lo + 0.2, b - 0.2)); modillions(f, a + 0.08, b - 0.08); }
  };
  for (const [a, b, fr] of BAYS) { stretch(x, a); greatBay(f, a, b, fr); x = b; }
  stretch(x, len);
  post(f, 0, 0.6, PAR + 0.14, 0);
}


const wideHole = (c: number) => hole(c - 1.1, c + 1.1, WSILL, WHEAD);
const narrowHole = (c: number) => hole(c - 0.55, c + 0.55, WSILL, WHEAD);
const slitHole = hole(SLIT - 0.25, SLIT + 0.25, WSILL + 0.2, WHEAD - 0.05);
const ESILL = WSILL - 0.1, EHEAD = WHEAD - 0.2;
const entryHoles = [hole(10.95, 12.15, ESILL, EHEAD), hole(12.45, 13.65, ESILL, EHEAD)];
const lowHole = (a: number, b: number) => hole(a, b, DADO + 0.1, SOF - 0.1);
const lowHoles = [lowHole(14.8, 15.8), lowHole(16.5, 18.9), ...[27.6, 30.7, 33.8].map((c) => lowHole(c - 0.8, c + 0.8))];
const upperWest = () => [...WIDE.map(wideHole), ...NARROW.map(narrowHole), slitHole];

function hood(f: Face, h: Hole, o = 0) {
  const a = h.s0 - 0.1, b = h.s1 + 0.1, y = h.y1, g = f.brush(TERRA);
  if (f.q) f.use(TERRA).front(a, b, y, y + 0.34, o + 0.04);
  else {
    g.box(a, b, y, y + 0.24, o, o + 0.05, 0, L | R | B);
    if (f.hi) f.use(aged(TERRA, 0.8)).front(a + 0.08, b - 0.08, y + 0.1, y + 0.17, o + 0.054, 0.85, 0.7);
    f.use(TERRA);
    f.run(a - 0.04, b + 0.04, [[o, y + 0.15], [o + 0.12, y + 0.27], [o + 0.12, y + 0.34], [o, y + 0.36]]);
  }
  keystone(f, (a + b) / 2, y + 0.03, y + 0.4, 0.28, o, o + 0.15);
  sill(f, h.s0 - 0.12, h.s1 + 0.12, h.y0, o, 0.11, 0.17);
}

const WFRIEZE = 0.12, WPITCH = 0.43, WBACK = -0.36;
const WSEC: Sec[] = [[0, 0], [0.08, 0], [0.08, 0.15], [0.105, 0.18], [0.105, 0.25], [WFRIEZE, 0.29], [WFRIEZE, 0.82],
  [0.29, 0.87], [0.29, 0.93], [0.325, 0.96], [0.325, 1.02], [0.29, 1.04], [0.29, 1.28], [0.375, 1.33], [0.375, 1.4], [WBACK, 1.4]];
const WSEC_MID: Sec[] = [[0, 0], [0.1, 0], [WFRIEZE, 0.29], [WFRIEZE, 0.82], [0.31, 0.88], [0.31, 1.29], [0.36, 1.33], [0.36, 1.4], [WBACK, 1.4]];

function westCornice(f: Face, a: number, b: number, o: number) {
  const S = (f.hi ? WSEC : WSEC_MID).map(([d, h]): Sec => [d > 0 ? o + d : d, WCORN + h]);
  const blocks = P.spaced(a + 0.05, b - 0.05, WPITCH), pitch = blocks[1] - blocks[0];
  const style = f.q ? 0 : joints(JOINT.stone, pitch * 4), n = f.q ? 1 : Math.max(1, Math.round((b - a) / (f.hi ? 2.2 : 8)));
  f.use(TERRA);
  f.cornice(Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), S, 2.5 * pitch - blocks[0], (i) => {
    const [d0, y0] = S[i], [d1, y1] = S[i + 1], h = y0 - WCORN;
    if (d1 > d0 + (y1 - y0)) return [0.72, 0.88, 0.3, 0];
    if (d1 < d0 - (y1 - y0)) return [1, 1, 0.15, 0];
    if (y1 - y0 > 0.4) return [0.9, 0.8, 0.35, style];
    return h > 1.03 && h < 1.2 ? [0.92, 0.86, 0.1, style] : [0.92, 1, 0.05, style];
  }, (x) => (f.q ? 0 : 0.18 * noise(x * 0.4, 51)));
  f.use(dim(BACK, 0.9)); f.back(a, b, DECKY, WTOP, WBACK);
  const y0 = WCORN + 0.45, y1 = WCORN + 0.85, r = o + WFRIEZE, out = r + 0.15;
  if (f.q) { f.teeth(TERRA, a, b, y0, y1, r + 0.06, blocks[0] - pitch / 2, joints(JOINT.dentil, pitch)); return; }
  blocks.forEach((c, i) => {
    f.use(f.hi ? aged(TERRA, 0.12 * noise(i * 1.3, a)) : TERRA);
    f.p.block(c - 0.11, c + 0.11, y0, y1, r, out, 0, 1, L | R, 0.7);
    f.under(c - 0.11, c + 0.11, y0, r, out);
  });
}

function entryBay(f: Face) {
  const [a, b] = ENTRY, o = ENTO, c = (a + b) / 2, l = a + 0.6, r = b - 0.6;
  const apron = hole(l + 0.4, r - 0.4, CAN + 0.75, ESILL - 0.32);
  f.around(TERRA, a, b, SOF, WCORN + 0.05, f.q ? [] : [...entryHoles, apron], o);
  f.use(TERRA); f.side(a, SOF, WCORN, 0, o, -1); f.side(b, SOF, WCORN, 0, o, 1);
  if (!f.q) f.sunk(TERRA, apron.s0, apron.s1, apron.y0, apron.y1, o, 0.05, 0.08);
  for (const h of entryHoles) {
    const w = lights(f, h, 2, WHITE, TERRA, o, 0.7, G, 0.07);
    const m = (h.s0 + h.s1) / 2;
    hung(f, w, h.s0 + 0.07, m - 0.045, h.y0 + 0.09, h.y1 - 0.07);
    hung(f, w, m + 0.045, h.s1 - 0.07, h.y0 + 0.09, h.y1 - 0.07);
  }
  f.use(TERRA);
  f.box(c - 0.1, c + 0.1, ESILL, EHEAD, o, o + 0.07, L | R);
  f.run(l + 0.2, r - 0.2, [[o, ESILL - 0.22], [o + 0.12, ESILL - 0.12], [o + 0.12, ESILL - 0.02], [G, ESILL + 0.01]]);
  const slots = P.spaced(l + 0.15, r - 0.15, 0.62).map((x) => hole(x - 0.2, x + 0.2, EHEAD + 0.1, EHEAD + 0.2));
  const lo = o + 0.08;
  f.pierced(TERRA, l, r, EHEAD, EHEAD + 0.3, f.q ? [] : slots, lo);
  if (f.q) { f.use(aged(TERRA, 1)); for (const h of slots) f.p.front(h.s0, h.s1, h.y0, h.y1, lo + 0.01); }
  else {
    f.lid(l, r, EHEAD, o, lo, -1, 0.75);
    for (const h of slots) f.sunk(dim(TERRA, 0.72), h.s0, h.s1, h.y0, h.y1, lo, 0.05, 0.02);
  }
  f.use(TERRA); f.run(l, r, [[lo, EHEAD + 0.26], [lo + 0.07, EHEAD + 0.33], [lo + 0.07, EHEAD + 0.4], [o, EHEAD + 0.43]], undefined, false);
  f.runoff(TERRA, l, r, EHEAD + 0.43, WCORN - 0.26, o + 0.02, 0.25);
  f.use(TERRA); f.run(l, r, [[o, WCORN - 0.32], [o + 0.08, WCORN - 0.26], [o + 0.08, WCORN - 0.2], [o, WCORN - 0.18]], undefined, false);
  if (f.hi) {
    f.use(aged(TERRA, 0.6)).front(l, r, WCORN - 0.18, WCORN, o + 0.01, 0.85, 0.75);
    f.use(TERRA);
    for (const x of P.spaced(l + 0.05, r - 0.05, 0.2)) f.box(x - 0.055, x + 0.055, WCORN - 0.16, WCORN, o, o + 0.1, L | R | B);
  } else if (!f.q) f.teeth(TERRA, l, r, WCORN - 0.16, WCORN, o + 0.06, l, joints(JOINT.dentil, 0.2));
  for (const x of [a, b - 0.6]) {
    const slot = hole(x + 0.16, x + 0.44, CAN + 0.35, WCORN - 0.62);
    f.around(TERRA, x, x + 0.6, SOF + 0.1, WCORN - 0.4, f.q ? [] : [slot], o + 0.12);
    f.use(TERRA); f.side(x, SOF + 0.1, WCORN - 0.4, o, o + 0.12, -1); f.side(x + 0.6, SOF + 0.1, WCORN - 0.4, o, o + 0.12, 1);
    if (!f.q) f.sunk(TERRA, slot.s0, slot.s1, slot.y0, slot.y1, o + 0.12, 0.05, 0.06);
    f.use(TERRA);
    f.run(x - 0.03, x + 0.63, [[0, WCORN - 0.5], [o + 0.16, WCORN - 0.44], [o + 0.16, WCORN - 0.38], [o + 0.26, WCORN - 0.26], [o + 0.26, WCORN + 0.02], [0, WCORN + 0.05]]);
  }
}

const ROOFING = paint(0x3b3a3a, SURF.membrane);
const ANCHOR = 4.74;

function westMottle(): Mottle {
  const hs = upperWest(), rods = [...NORTH_RODS, ...SOUTH_RODS];
  const runoff = (x: number, y: number) => {
    let k = 0;
    if (y > CAN - 0.3 && y < WSILL + 0.3) {
      for (const h of hs) {
        const below = h.y0 - 0.12 - y;
        if (below < -0.15 || below > 1.5 || x < h.s0 - 0.3 || x > h.s1 + 0.3) continue;
        k = Math.max(k, 0.4 * (1 - Math.max(0, below) / 1.5) * (0.4 + 0.6 * noise(x * 2.5, h.s0)));
      }
      if (y < ANCHOR) for (const c of rods) if (Math.abs(x - c) < 0.35) k = Math.max(k, 0.3 * (1 - Math.abs(x - c) / 0.35));
    }
    return k;
  };
  return {
    of: RED, step: 1.1,
    tone: (x, y) => 0.18 * noise2(x * 0.45, y * 0.7, 3) + 0.18 * Math.max(0, (y - (WCORN - 0.8)) / 0.8) * (0.5 + noise(x * 1.8, 4)),
    tint: (x, y) => mixc(mixc(shade(RED.c, 0.92 + 0.18 * noise2(x * 0.3, y * 0.5, 21)), 0x8a6a5c, 0.25 * noise2(x * 0.8, y, 13)), 0x4a342c, runoff(x, y)),
  };
}

function tieRod(f: Face, c: number, A: P3, Z: P3) {
  if (f.q) { f.use(ROD); for (const k of [-1, 1]) f.p.quad([c, A[1], A[2], c, Z[1], Z[2], c, Z[1] + 0.07, Z[2], c, A[1] + 0.07, A[2]], k, 0, 0); return; }
  const g = f.brush(ROD);
  g.tube([A, Z], f.hi ? 0.019 : 0.024, f.hi ? 5 : 3, false);
  if (!f.hi) { f.use(FITTING).front(c - 0.08, c + 0.08, Z[1] - 0.1, Z[1] + 0.1, 0.03); return; }
  const at = (t: number): P3 => [c, A[1] + (Z[1] - A[1]) * t, A[2] + (Z[2] - A[2]) * t];
  g.use(ROD, 0.92).tube([at(0.22), at(0.36)], 0.027, 5, false);
  f.use(FITTING);
  f.box(c - 0.08, c + 0.08, Z[1] - 0.1, Z[1] + 0.1, 0, 0.03, L | R | B);
  f.box(c - 0.015, c + 0.015, Z[1] - 0.05, Z[1] + 0.05, 0.03, Z[2] + 0.03, L | R | B);
  f.box(c - 0.06, c + 0.06, CAN - 0.07, A[1], A[2] - 0.07, A[2] + 0.07);
}

function downlight(f: Face, c: number, y: number, o: number) {
  const n = f.hi ? 8 : 5, t = (Math.PI * 2) / n;
  const ring = (r: number): P3[] => Array.from({ length: n }, (_, i): P3 => [c + r * Math.cos(i * t), y - 0.012 - (r < 0.1 ? 0.006 : 0), o + r * Math.sin(i * t)]);
  if (f.hi) f.brush(dim(CREAM, 0.8)).face(ring(0.13), [0, -1, 0]);
  f.brush(LAMP).face(ring(0.09), [0, -1, 0]);
}

const NORTH_RODS = [1.6, 4.7, 7.8], SOUTH_RODS = Array.from({ length: 8 }, (_, i) => 16.4 + i * 3.1);

const wear = (k: number, tone = 1) => mixc(shade(CREAM.c, tone), 0x8a7f6c, Math.min(1, Math.max(0, k)) * 0.62);
const drift = (x: number, seed: number) => 0.6 * noise(x * 0.35, seed) + 0.4 * noise(x * 1.3, seed + 5);
function canopy(f: Face, a: number, b: number, rods: number[]) {
  const d = DEEP, y = SOF, t = CAN, r = d - 0.07, lo = y + 0.18, hi = t - 0.16, deck = t - 0.06;
  f.use(CREAM);
  if (f.q) f.run(a, b, [[0, y], [d, y], [d, t], [d - 0.13, t], [d - 0.13, deck]], undefined, false);
  else {
    const dirt = (x: number) => 0.15 + 0.7 * drift(x, 41), step = f.hi ? 3.8 : 12;
    f.lid(a, b, y, 0, f.hi ? d - 0.03 : d, -1, 0.85);
    f.wornRun(a, b, f.hi ? [[d - 0.03, y], [d, y + 0.04], [d, lo - 0.06], [r, lo]] : [[d, y], [d, lo - 0.06], [r, lo]], step, dirt, false);
    f.wornRun(a, b, f.hi ? [[r, hi], [d, hi + 0.06], [d, t], [d - 0.13, t], [d - 0.13, deck]] : [[r, hi], [d, hi + 0.06], [d, t], [d - 0.13, deck]], step, dirt, false);
  }
  f.use(CREAM);
  for (const [x, k] of [[a, -1], [b, 1]]) { f.side(x, y, deck, 0, r, k, 0.92); f.side(x, y, t, r, d, k, 0.92); f.side(x, deck, t, d - 0.13, r, k, 0.92); }
  f.use(ROOFING); f.lid(a, b, deck, 0, d - 0.13);
  const n = Math.max(1, Math.round((b - a) / 1.9)), step = (b - a) / n;
  for (let i = 0; i <= n; i++) {
    const x = Math.min(b - 0.07, Math.max(a + 0.07, a + i * step));
    if (!f.q) {
      f.use(paint(wear(0.1 + 0.35 * drift(x, 41))));
      if (f.hi) f.p.ring(x - 0.12, x + 0.12, lo - 0.06, hi + 0.06, r, 0.05, d - 0.005, false, 0.75, 1, L | R);
      f.box(x - 0.07, x + 0.07, lo - 0.06, hi + 0.06, r, d - 0.005, f.hi ? 0 : L | R);
    }
    if (i === n) break;
    if (f.q) { f.use(aged(CREAM, 0.2)).front(x + 0.1, x + step - 0.1, lo, hi, d + 0.015); continue; }
    const own = 0.1 + 0.35 * noise(i * 1.7 + a, 7), tone = 0.95 + 0.07 * noise(i * 2.3 + a, 9);
    f.drips(SURF.plain, dripCols(a + i * step + 0.07, a + (i + 1) * step - 0.07, 2, 13, 0.14, !f.hi), f.hi ? [0, 0.45, 1] : [0, 1], () => lo, () => hi, r,
      (_u, _v, h, drip) => [wear(own + 0.25 * h + 0.8 * drip * h, tone), 0.97 - 0.15 * h]);
  }
  for (const c of rods) {
    tieRod(f, c, [c, t + 0.02, d - 0.24], [c, ANCHOR, 0.08]);
    if (!f.q) downlight(f, c, y, 0.75);
  }
}

function gable(f: Face) {
  const a = ENTRY[0] + 0.3, b = ENTRY[1] - 0.3, c = (a + b) / 2, d = DEEP + 0.04, th = 0.56, y0 = SOF, peak = SOF + 0.95;
  const slope = (peak - y0) / (c - a);
  for (const [x, k] of [[a, -1], [b, 1]]) {
    f.use(CREAM); f.p.poly([[x, y0 + 0.1], [c, peak + 0.1], [c, peak + th], [x, y0 + th]], d - 0.05);
    const tuck = x + k * 0.06;
    f.p.quad([tuck, y0, 0, tuck, y0, d - 0.02, x, y0, d - 0.02, x, y0, 0], 0, -1, 0, 0.8);
    f.p.quad([x, y0, 0, x, y0, d - 0.02, c, peak, d - 0.02, c, peak, 0], -k * slope, -1, 0, 0.8);
    f.use(ROOFING); f.p.quad([x, y0 + th, 0, x, y0 + th, d - 0.05, c, peak + th, d - 0.05, c, peak + th, 0], k * slope, 1, 0);
  }
  const path = (h: number): Sec[] => [[a, y0 + h], [c, peak + h], [b, y0 + h]];
  const g = f.brush(CREAM);
  g.frameOn(path(0), [[0, d - 0.02], [0.1, d - 0.02], [0.15, d - 0.05]]);
  g.frameOn(path(th - 0.16), [[0, d - 0.05], [0.06, d], [0.16, d], [0.16, d - 0.2]]);
  if (!f.q) f.brush(aged(CREAM, 0.18)).frameOn(path(0.18), [[0, d - 0.04], [0.18, d - 0.04]]);
  const foot = SOF + 0.12, half = (peak - foot) / slope;
  f.brush(CREAM).slab([[c - half - 0.1, foot], [c + half + 0.1, foot], [c, peak + 0.05]], 0, ENTO + 0.14);
}

const nookDoor = (a: number, b: number, ground: number) => {
  const c = (a + b) / 2, w = Math.min(1.15, (b - a) / 2 - 0.22), g = ground + 0.04;
  return hole(c - w, c + w, g, g + 2.85);
};

function windowBay(f: Face, a: number, b: number) {
  const c = (a + b) / 2, g = f.k.groundY(...pt2(f.e, c, 0.3)) + 0.04, back = -0.6, splay = 0.4, y0 = DADO + 0.1, y1 = SOF - 0.1;
  f.use(CREAM); f.lid(a, b, SOF, back, ENTO, -1, 0.7);
  f.side(a, g, SOF, 0, f.q ? 0.01 : 0.14, 1, 0.85); f.side(b, g, SOF, 0, f.q ? 0.01 : 0.14, -1, 0.85);
  f.use(paint(0xa29e96, SURF.concrete)); f.lid(a, b, g, back, 0.02, 1, 0.75);
  f.p.front(a, b, LOW, g, 0.02, 0.8);
  const P2s: [number, number][] = [[a, 0], [a + splay, back], [b - splay, back], [b, 0]];
  for (let i = 0; i < 3; i++) {
    const w = new Face(f.k, edgeAB(pt2(f.e, ...P2s[i]), pt2(f.e, ...P2s[i + 1])), 60 + i), L1 = w.e.len;
    const h = hole(0.1, L1 - 0.1, y0, y1);
    w.use(CREAM);
    w.p.front(0, L1, g, y0, 0, 0.8, 0.9); w.p.front(0, L1, y1, SOF, 0, 0.8);
    w.p.front(0, h.s0, y0, y1, 0, 0.85); w.p.front(h.s1, L1, y0, y1, 0, 0.85);
    if (!f.q) {
      w.box(0, L1, DADO - 0.04, DADO + 0.08, 0, 0.05, T | B);
      w.reveal(CREAM, h.s0, h.s1, h.y0, h.y1, 0, -0.08);
    }
    glazed(w, h, 1, -0.08, 0.07, BAY_CLEAR[i]);
  }
}

function nook(f: Face, a: number, b: number) {
  const c = (a + b) / 2, [x, z] = pt2(f.e, c, 0.3), door = nookDoor(a, b, f.k.groundY(x, z)), g = door.y0, back = NOOKD;
  craftDoor(f.k, { e: f.e, base: 0, ...door }, { kind: 'glazed', color: 0x3b2a21, frame: 0x2f2621, metal: BRASS, leaves: 2, inside: true, lights: [1, 2], handle: 'pull', kick: 0x8a7a5c, closer: true, transom: { h: 0.5, lights: 4 }, casing: 'moulded', casingColor: CREAM, casingW: 0.1, o: back });
  f.use(CREAM); f.p.ring(a, b, g, SOF, f.q ? 0 : 0.14, 0, back, true, 0.9, 0.65, L | R, 0.8);
  f.lid(a, b, SOF, back, ENTO, -1, 0.7);
  f.use(paint(0xa29e96, SURF.concrete)); f.lid(a, b, g, back, 0.02, 1, 0.75);
  f.p.front(a, b, LOW, g, 0.02, 0.8);
  f.use(CREAM).front(a, b, g, SOF, back, 0.95, 0.85);
  if (f.q) return;
  f.use(CREAM);
  for (const [s, k] of [[a, 1], [b, -1]]) {
    const [p, q] = k > 0 ? [s, s + 0.05] : [s - 0.05, s];
    f.box(p, q, DADO - 0.04, DADO + 0.08, back, 0, (k > 0 ? R : L) | T | B);
    f.use(paint(wear(0.5))); f.side(s + k * 0.006, g, g + 0.2, back, 0.14, k);
    f.use(CREAM);
  }
  const mat = Math.min(0.8, (b - a) / 2 - 0.2);
  f.use(paint(0x34322f)); f.box(c - mat, c + mat, g, g + 0.015, back + 0.08, -0.12);
  downlight(f, c, SOF, -0.4);
}

function dado(f: Face, a: number, b: number) {
  f.use(CREAM);
  if (f.q) { f.run(a, b, [[0.04, LOW], [0.04, DADO + 0.1], [G, DADO + 0.1]]); return; }
  const cap: Sec[] = f.hi
    ? [[0.04, DADO - 0.14], [0.065, DADO - 0.12], [0.065, DADO - 0.08], [0.08, DADO - 0.04], [0.12, DADO - 0.01], [0.12, DADO + 0.07], [0.1, DADO + 0.09], [DEEPG, DADO + 0.1]]
    : [[0.04, DADO - 0.14], [0.07, DADO - 0.1], [0.12, DADO - 0.01], [0.12, DADO + 0.08], [DEEPG, DADO + 0.1]];
  f.wornRun(a, b, cap, f.hi ? 1.8 : 12, (x) => 0.15 + 0.7 * drift(x, 23));
  const [x0, z0] = pt2(f.e, a, 0.3), [x1, z1] = pt2(f.e, b, 0.3), g0 = f.k.groundY(x0, z0), g1 = f.k.groundY(x1, z1);
  const gy = (x: number) => g0 + ((g1 - g0) * (x - a)) / (b - a), lip = (x: number) => gy(x) + 0.22;
  const top = DADO - 0.14, foot = Math.min(g0, g1) - 0.1, n = Math.max(1, Math.round((b - a) / (f.hi ? 0.9 : 8)));
  f.use(paint(wear(0.8))).front(a, b, LOW, foot, 0.08);
  f.field(SURF.plain, a, b, () => foot, lip, 0.08, n, 1, (x, _y, t) => [wear((t ? 0.4 : 0.9) + 0.45 * drift(x, 3)), t ? 1 : 0.85]);
  f.use(paint(wear(0.45)));
  f.p.quad([a, lip(a), 0.08, b, lip(b), 0.08, b, lip(b) + 0.05, 0.04, a, lip(a) + 0.05, 0.04], 0, 0.7, 0.7, 1, 0.85);
  const m = Math.max(1, Math.round((b - a) / 1.8)), w = Math.round((b - a) / m / 0.002) * 0.002, low = (x: number) => lip(x) + 0.05;
  const joint = m > 1 ? joints(JOINT.stone, w) : 0;
  for (let i = 0; i < m; i++) {
    const p = a + i * w, q = i < m - 1 ? a + (i + 1) * w : b;
    const own = 0.05 + 0.3 * noise(i * 1.9 + a, 19), tone = 0.96 + 0.05 * noise(i * 2.9 + a, 29);
    f.drips(SURF.plain, dripCols(p, q, 2, 11, 0.13, !f.hi), f.hi ? [0, 0.3, 0.7, 1] : [0, 1], low, () => top, 0.04, (x, _y, t, drip) => {
      const splash = Math.max(0, 1 - t * 3) * (0.35 + 0.4 * drift(x, 3)), rain = t * t;
      return [wear(own + splash + 0.15 * rain + 0.85 * drip * rain, tone), t === 0 || t === 1 ? 0.9 : 1];
    }, joint, a);
  }
}

function groundPier(f: Face, a: number, b: number, capital: boolean) {
  const l = a > 0 ? a - 0.03 : 0, r = b === SEAM ? b : b + 0.03, g = f.k.groundY(...pt2(f.e, (a + b) / 2, 0.3));
  f.use(CREAM);
  if (f.q) f.blk(a, b, LOW, SOF, 0, 0.14, 0.012, L | R);
  else {
    if (!NOOKS.some(([, q]) => q === a)) f.side(a, LOW, SOF, 0, 0.14, -1);
    if (!NOOKS.some(([p]) => p === b)) f.side(b, LOW, SOF, 0, 0.14, 1);
    f.p.front(a, b, SOF - 0.24, SOF, 0.14);
  }
  f.box(l, r, DADO - 0.05, DADO + 0.1, 0, 0.19);
  if (f.q) return;
  f.use(paint(wear(0.5))); f.run(l, r, [[0, LOW], [0.17, LOW], [0.17, g + 0.18], [0.14, g + 0.22], [0, g + 0.22]]);
  f.use(CREAM);
  if (capital) f.run(l, r, [[0, SOF - 0.26], [0.14, SOF - 0.26], [0.165, SOF - 0.22], [0.165, SOF - 0.18], [0.19, SOF - 0.14], [0.19, SOF], [0, SOF]]);
  f.field(SURF.plain, a, b, () => DADO + 0.1, () => SOF - 0.24, 0.14, 1, 2, (x, _y, t) => [wear(t > 0.75 ? 0.5 + 0.3 * drift(x, 5) : t < 0.25 ? 0.3 : 0.08), 1]);
  f.levelJoint(a, b, g + 0.2, DADO - 0.05, 0.14, (g + 0.2 + DADO) / 2, wear(0.6), wear(0.2), joints(JOINT.stone, 4), 4);
}

const PANE_TALL = 1.58;
const CLEAR = [1, 8, 7, 9, 11], BAY_CLEAR = [5, 10, 6];
const SASH = paint(0xf6f5f1), SEAL = paint(0x24262a);

function glazed(f: Face, h: Hole, n: number, g: number, fw: number, cell: number) {
  if (f.q) {
    const w = f.flatGlass(h, 0, SASH, 0.6, fw, PANE_TALL, cell), st = (h.s1 - h.s0 - 2 * fw) / n;
    f.use(SASH);
    for (let i = 1; i < n; i++) f.p.front(h.s0 + fw + st * i - 0.05, h.s0 + fw + st * i + 0.05, h.y1 - fw - PANE_TALL, h.y1 - fw, w.o - 0.005);
    return;
  }
  const head = fw, foot = Math.max(fw * 1.3, h.y1 - h.y0 - head - PANE_TALL), o = g + 0.06, pw = 0.1, seal = 0.018;
  const a = h.s0 + fw, b = h.s1 - fw, lo = h.y0 + foot, hi = h.y1 - head, st = (b - a) / n;
  f.glass(a, b, lo, hi, g, SASH, 0.6, 0, undefined, cell);
  const p = f.use(SASH);
  p.frame(h.s0, h.s1, h.y0, h.y1, fw, o, g, 1, ALL, foot, true);
  for (let i = 1; i < n; i++) p.post(a + st * i, pw, lo, hi, o - 0.006, g, 1);
  f.use(SEAL);
  for (let j = 0; j < n; j++) f.p.frame(a + st * j + (j ? pw / 2 : 0), a + st * (j + 1) - (j < n - 1 ? pw / 2 : 0), lo, hi, seal, g + 0.015, g, 1, ALL, seal, false);
}

function casements(f: Face, h: Hole, n: number, cell: number) {
  if (!f.q) f.use(RED).ring(h.s0, h.s1, h.y0, h.y1, 0, 0, G, true, 1, 0.85, L | R | T, 0.9);
  glazed(f, h, n, G, 0.1, cell);
}

function west(f: Face) {
  const len = f.e.len;
  const cuts = NOOKS.map(([a, b]) => hole(a, b, LOW, SOF));
  f.around(RED, 0, SEAM, DADO, SOF, f.q ? cuts : lowHoles.concat(cuts));
  let x = 0;
  NOOKS.forEach(([a, b], i) => { dado(f, x, a); (i ? nook : windowBay)(f, a, b); x = b; });
  dado(f, x, SEAM);
  lowHoles.forEach((h, i) => casements(f, h, i === 1 ? 4 : 2, CLEAR[i]));
  for (const [a, b] of [[0, 0.5], [3.4, 3.9], [5.6, 6.1], [SEAM - 0.5, SEAM]]) groundPier(f, a, b, true);
  groundPier(f, ENTRY[0], NOOKS[1][0], false); groundPier(f, NOOKS[1][1], ENTRY[1], false);
  if (f.hi) Signs.plaque(Signs.frame(f.k, f.e, 0), 'JSM', 2.3, DADO + 0.7, { kind: 'number', face: 'bold', w: 0.34, h: 0.26 });
  f.use(CREAM); f.run(ENTRY[0] - 0.03, ENTRY[1] + 0.03, [[0, SOF - 0.14], [ENTO + 0.14, SOF - 0.14], [ENTO + 0.16, SOF - 0.1], [ENTO + 0.16, SOF + 0.04], [ENTO + 0.2, SOF + 0.09], [ENTO + 0.2, SOF + 0.14], [0, SOF + 0.16]]);
  f.skin(CREAM, SEAM, len, LOW, FOOT, 1, 1, 0.01);
  canopy(f, 0, ENTRY[0] + 0.3, NORTH_RODS); gable(f); canopy(f, ENTRY[1] - 0.3, SEAM, SOUTH_RODS);

  f.around(RED, 0, TURN, CAN - 0.2, WCORN + 0.05, [...(f.q ? [] : upperWest()), hole(ENTRY[0], ENTRY[1], CAN - 0.3, WCORN + 0.1)]);
  for (const c of WIDE) { const h = wideHole(c); chicago(f, h, WHITE, RED); hood(f, h); }
  for (const c of NARROW) {
    const h = narrowHole(c), w = lights(f, h, 2, WHITE, RED);
    sash(f, w, h.s0 + 0.065, c - 0.045, h.y0 + 0.085, h.y1 - 0.065); sash(f, w, c + 0.045, h.s1 - 0.065, h.y0 + 0.085, h.y1 - 0.065);
    hood(f, h);
  }
  lights(f, slitHole, 1, WHITE, RED); hood(f, slitHole);
  entryBay(f);
  westCornice(f, 0, ENTRY[0], 0); westCornice(f, ENTRY[0] - 0.08, ENTRY[1] + 0.08, 0.16); westCornice(f, ENTRY[1], TURN, 0);

  f.skin(BROWN, TURN, len, FOOT, SOFFIT);
  parapet(f, TURN, len, PAR, 0, slotsIn(TURN + 0.15, len - 0.5));
  southCornice(f, TURN, len, 0, false, true);
  modillions(f, TURN + 0.05, len - 0.05);
  f.use(TERRA); f.wrap(TURN, len, band(0, BELT, 0.05, 0.12), false, true);
}


function farPane(k: MassSite, e: Edge, h: Hole, wall: Surf, frame: Surf, n: number, cols: number) {
  const w = Math.round((h.s1 - h.s0) * 10) / 10, ht = Math.round((h.y1 - h.y0) * 10) / 10, bw = w + 0.4;
  const id = k.kit.id(`g604f|${w}|${ht}|${cols}|${frame.c}`, {
    mode: MODE.punched, floorH: 4.4, w, h: ht, sill: 0.9, recess: 0.15, cols, rows: 1, trim: TERRA.c, trimBits: TRIM.sill,
    frame: frame.c, frameW: 0.08, seed: 604, lit: 0.6, room: k.detail.style.win.room, band: 0, glass: k.detail.style.win.glass, group: 1, shutter: 0, accent: 0, lift: 0, base: k.model.base,
  });
  const c = (h.s0 + h.s1) / 2;
  k.m.paint(wall, id, bw).wall(e, c - w / 2, c + w / 2, h.y0, h.y0 + ht, n * bw + 0.2, 0.9, 0.08);
}

function far(k: MassSite, S: Edge, W: Edge) {
  const m = k.m, flat = (s: Surf, e: Edge, a: number, b: number, y0: number, y1: number, o = 0) => m.paint(s).wall(e, a, b, y0, y1, a, y0, o);
  flat(BROWN, S, 0, S.len, FOOT, PAR);
  flat(TERRA, S, 0, S.len, SOFFIT, CTOP, 0.36);
  for (const [a, b, fr] of BAYS) { flat(TERRA, S, a, b, SILL - 0.15, CORN, 0.04); flat(BROWN, S, a, b, PAR, PAR + 0.3); farPane(k, S, bayHole(a, b), TERRA, fr, 3, 3); }
  ONE.forEach(([a, b, fr], i) => farPane(k, S, hole(a, b, SILL, HEAD), BROWN, fr, 5 + i, 1));
  farPane(k, S, hole(PAIR[0], PAIR[1], SILL, HEAD), BROWN, WHITE, 11, 2);
  farPane(k, S, hole(MIDPAIR[0], MIDPAIR[1], SILL, HEAD), BROWN, BRONZE, 8, 2);
  flat(RED, W, 0, TURN, DADO, WCORN);
  flat(CREAM, W, 0, TURN, LOW, DADO + 0.1, 0.03);
  flat(BROWN, W, TURN, W.len, FOOT, PAR); flat(CREAM, W, TURN, W.len, LOW, FOOT);
  flat(TERRA, W, 0, TURN, WCORN, WTOP, 0.15);
  flat(TERRA, W, ENTRY[0], ENTRY[1], CAN, WCORN, 0.04);
  m.paint(CREAM).ebox(W, 0, SEAM, SOF, CAN, 0, DEEP);
  [...WIDE.map(wideHole), ...NARROW.map(narrowHole), ...entryHoles].forEach((h, i) => farPane(k, W, h, RED, WHITE, 13 + i, 2));
}


function backParapet(f: Face, top: number, wall: Surf, a = 0, b = f.e.len) {
  const y = f.k.mass.y1;
  f.skin(wall, a, b, y, top);
  f.use(dim(wall, 0.85)); f.back(a, b, y, top, -0.28);
  f.use(COPING); f.run(a, b, [[0, top - 0.04], [0.04, top - 0.04], [0.04, top + 0.06], [-0.32, top + 0.06], [-0.32, top - 0.04]], undefined, false);
}

function dropGravelStop(f: Face, y: number) {
  const { m, e } = f, v = m.f, idx = m.idx, [ax, az] = e.a;
  const on = (i: number) => {
    const j = i * 10, dx = v[j] - ax, dz = v[j + 2] - az, o = dx * e.nx + dz * e.nz, s = dx * e.tx + dz * e.tz, h = v[j + 1] - y;
    return h > -0.2 && h < 0.1 && o > -0.12 && o < 0.08 && s > -0.1 && s < e.len + 0.1;
  };
  for (let t = Math.max(0, m.ni - 300000); t < m.ni; t += 3) {
    const h = v[idx[t] * 10 + 1] - y;
    if (h > -0.2 && h < 0.1 && on(idx[t]) && on(idx[t + 1]) && on(idx[t + 2])) idx[t + 1] = idx[t + 2] = idx[t];
  }
}

function backHoles(e: Edge): Hole[] {
  const fromEast = (d: number) => (e.a[0] > e.b[0] ? d : e.len - d);
  const at = e.len > 15 ? [[3, 1.8], [8.5, 2.6], [12, 0.9], [17, 1.8], [21.5, 1.8]] : [[fromEast(5), 0.9], [fromEast(1.5), 1.8]];
  const hs = at.map(([c, w]) => hole(c - w / 2, c + w / 2, 5.3, 6.8));
  if (e.len > 15) return hs;
  const low = fromEast(6.2);
  return [hole(low - 0.33, low + 0.33, 4.9, 6.05), ...hs];
}

function backWall(f: Face) {
  const hs = backHoles(f.e);
  f.around(BACK, 0, f.e.len, 4.0, DECKY, f.q ? [] : hs);
  for (const h of hs) {
    lights(f, h, Math.max(1, Math.round((h.s1 - h.s0) / 0.9)), WHITE, BACK, 0, 0.5);
    if (!f.hi) continue;
    f.use(dim(BACK, 0.92)); f.box(h.s0 - 0.06, h.s1 + 0.06, h.y0 - 0.1, h.y0, 0, 0.05);
    f.box(h.s0 - 0.05, h.s1 + 0.05, h.y1, h.y1 + 0.22, 0, 0.02, L | R | B);
  }
  backParapet(f, DECKY + 0.6, BACK);
}

function rear(f: Face) {
  dropGravelStop(f, f.k.mass.y1);
  f.skin(BACK, 0, f.e.len, LOW, 4.1);
  backParapet(f, 4.7, BACK);
}

function patch(k: MassSite, s: Surf, pts: XZ[], lift = 0.02) {
  k.m.paint(s, k.fine ? FIN.deck : 0).faceTo(pts.map(([x, z]): P3 => [x, k.mass.y1 + lift, z]), 0, 1, 0);
  k.m.style = 0;
}

function partyWall(k: MassSite, x0: number, z0: number, x1: number, z1: number, h = 0.45) {
  const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (k.lod > 0) { k.m.paint(COPING).box(cx, DECKY, cz, len, h + 0.07, 0.34, ux, uz, 1); return; }
  k.m.paint(BACK).box(cx, DECKY, cz, len, h, 0.3, ux, uz, 3);
  k.m.paint(COPING).box(cx, DECKY + h, cz, len + 0.04, 0.07, 0.38, ux, uz, 1);
}

function plant(k: MassSite, list: [number, number, number, number, number, number][], deck: Surf) {
  const near = k.lod === 0 && k.fine;
  list.forEach(([x, z, sx, h, sz, t], i) => {
    const f = new Frame(k.m, x, k.mass.y1, z, 1, 0).at(0, 0, 0, t);
    f.lite = true;
    if (near) rtu(f, sx, h, sz, deck, 0, 0.13 + i * 0.21, 0xb0aea6);
    else if (k.lod < 2 || i < 2) rtuFar(f, sx, h, sz, 0.13 + i * 0.21, 0xb0aea6, k.lod === 1 ? 0.01 : 0);
  });
}

function roof(k: MassSite) {
  if (unseen(k, DECKY - 0.5)) return;
  const v0 = k.m.nv, o = k.detail.roof.box, near = k.lod === 0 && k.fine;
  const F = (x: number, z: number, t = 0) => { const f = new Frame(k.m, x, DECKY, z, 1, 0).at(0, 0, 0, t); f.lite = true; return f; };
  patch(k, TAR, [[-262.7, -339.8], [-262.6, -360.9], [-256, -360.92], [-256, -339.8]]);
  patch(k, TAR, [[-256, -355.3], [-256, -360.92], [-253.2, -360.95], [-253.2, -355.3]]);
  patch(k, GREY, [[-253.2, -320.4], [-253.2, -339.8], [-246, -339.8], [-246, -320.4]]);
  if (k.lod < 2) {
    partyWall(k, -246, -320.4, -246, -360.9);
    partyWall(k, -238.6, -320.4, -238.6, -337.7);
    partyWall(k, -262.7, -339.8, -246, -339.8, 0.35);
    partyWall(k, -253.2, -320.4, -253.2, -339.8, 0.3);
  }
  plant(k, [[-243.4, -336.5, 2.0, 1.2, 1.4, 1], [-244.2, -332, 2.0, 1.1, 1.4, 0]], DECK);
  if (k.lod < 2) {
    [[-259.9, -356.4], [-258.1, -356.6], [-255.8, -356.8], [-254, -356.8], [-257.1, -338.6], [-255.2, -338.6]].forEach(([x, z], i) => {
      if (near && k.close !== false) condenser(F(x, z, 2), 0.9, 0.2 + i * 0.13); else F(x, z).paint(0xa9aaa4).blk(0, 0, 0, 0.9, 0.9, 0.9);
    });
  }
  if (near && k.close !== false) {
    exhaust(F(-244.6, -344.2), 0.45, 1.0);
    for (const [x, z] of [[-258.5, -330.4], [-252.4, -331.6], [-248.5, -331.1], [-252.4, -323.8], [-246.9, -322.2], [-235.8, -335], [-244.4, -352]]) mushroom(F(x, z), 0.35);
    hatch(F(-241.5, -328.3), GREY);
  }
  turnDeck(k.m, v0, o.ux, o.uz);
}


function trimSouth(w: KitWall) {
  P.acUnit(w, rel(hole(PAIR[0], (PAIR[0] + PAIR[1]) / 2, HEAD - 0.47, HEAD)), { width: 0.58, h: 0.35, d: 0.3, o: G, over: true, surf: paint(0xdcdad3) });
  let x = 0;
  const cope = (a: number, b: number, y: number) => P.coping(w, { s0: a, s1: b, y: up(y + 0.02), h: 0.1, lip: 0.04, thick: 0.32, o: 0, surf: CAPSTONE, over: true });
  for (const [a, b] of BAYS) { cope(x, a, PAR); x = b; }
  cope(x, w.length, PAR);
}

function trimWest(w: KitWall) {
  P.coping(w, { s0: TURN, s1: w.length, y: up(PAR + 0.02), h: 0.1, lip: 0.04, thick: 0.32, surf: CAPSTONE });
}

function trimBack(k: SiteKit) {
  for (const w of k.walls) {
    if (w.mass !== 0 || !w.raw.runs.some((r) => r.own)) continue;
    const hs = backHoles(w.raw.e), h = hs[hs.length - 1];
    if (w.length <= 15) {
      const c = (h.s0 + h.s1) / 2, west = w.raw.e.a[0] > w.raw.e.b[0] ? { ...h, s0: c } : { ...h, s1: c };
      P.acUnit(w, rel(west), { o: -0.1, d: 0.45 });
      P.acUnit(w, rel(hs[1]), { o: -0.1, d: 0.45 });
      continue;
    }
    P.acUnit(w, rel(h), { o: -0.1, d: 0.45 });
    P.downspout(w, 14.5, { y0: up(4.1), y1: up(DECKY + 0.3), hopper: true, surf: paint(0x8d8a84, SURF.metal) });
    if (!k.close) continue;
    P.vent(w, 19.3, up(6.4), { kind: 'hood' }); P.conduit(w, [[5.8, up(4.1)], [5.8, up(7.3)], [7, up(7.3)]]);
  }
}


function walls(list: Wall[]) {
  const S = list.find((w) => !w.ring && w.e.nz > 0.95 && w.e.len > 25), W = list.find((w) => !w.ring && w.e.nx < -0.95 && w.e.len > 35);
  return S && W ? { S, W } : undefined;
}
const all = (w: Wall, y0: number, y1 = 20) => fitOf(w).cuts.push({ s0: -1, s1: w.e.len + 1, y0, y1 });

export default site({
  id: ID,
  arrange(_city, model: Model, reg) {
    const [d, wing] = model.detail!;
    const F = d && walls(d.walls);
    if (!F) return;
    dress();
    const main = cloneStyle(d.style); restyle(main, BROWN, DECK, true);
    const side = cloneStyle(F.W.style); restyle(side, RED, DECK, false);
    const back = cloneStyle(d.style); restyle(back, BACK, DECK, false);
    d.style = main; for (const s of [main, side, back]) reg(d, s);
    for (const w of d.walls) {
      w.bays = undefined;
      if (w === F.S) { w.style = main; fitOf(w).crests = []; all(w, FOOT); }
      else if (w === F.W) { w.style = side; fitOf(w).shades = []; all(w, -1e4); }
      else { w.style = back; if (w.runs.some((r) => r.own)) all(w, -1e4); }
    }
    d.elements = [];
    if (wing) {
      const st = cloneStyle(wing.style); restyle(st, BACK, TAR, false);
      wing.style = st; reg(wing, st); wing.elements = [];
      for (const w of wing.walls) { w.style = st; w.bays = undefined; if (w.e.nz < -0.95) all(w, -1e4); }
    }
  },
  *draw(k) {
    const F = k.model.detail?.[0] && walls(k.model.detail[0].walls);
    if (!F || k.index > 1) return;
    dress();
    const facade = k.m.facade;
    k.m.facade = null;
    try {
      if (k.index === 1) {
        const w = k.detail.walls.find((q) => q.e.nz < -0.95);
        if (k.lod < 2) k.m.paint(TAR).cap(k.mass.poly, k.mass.y1 - 0.05, true);
        if (w && k.lod < 2) rear(new Face(k, w.e, 40));
        else if (w) k.m.paint(BACK).wall(w.e, 0, w.e.len, LOW, 4.6, 0, 0);
        plant(k, [[-238, -347, 2.2, 1.2, 1.6, 1]], TAR);
        return;
      }
      if (k.lod > 1) {
        far(k, F.S.e, F.W.e);
        for (const w of k.detail.walls) if (w.runs.some((r) => r.own)) k.m.paint(BACK).wall(w.e, 0, w.e.len, 4.1, DECKY, 0, 0);
        roof(k);
        return;
      }
      const fs = new Face(k, F.S.e, 1), fw = new Face(k, F.W.e, 12);
      fs.worn = fw.worn = TERRA.s;
      fs.mottle = southMottle();
      fw.mottle = westMottle();
      south(fs);
      yield;
      west(fw);
      k.castLight(at(F.W.e, (ENTRY[0] + ENTRY[1]) / 2, SOF - 0.9, 1.0), { color: 0xffd6a0, intensity: 1.8, range: 9 });
      k.castLight(at(F.S.e, 10.8, 2.2, 0.8), { intensity: 0.8, range: 8 });
      yield;
      for (const w of k.detail.walls) {
        if (w === F.S || w === F.W) continue;
        const f = new Face(k, w.e, 30 + w.i);
        if (w.runs.some((r) => r.own)) backWall(f); else backParapet(f, DECKY + 0.6, BACK);
      }
      roof(k);
    } finally { k.m.facade = facade; k.m.style = 0; k.m.bay = 0; }
  },
  build(k) {
    const F = walls(k.raw.detail.walls);
    if (!F || k.raw.col) return;
    dress();
    const facade = k.raw.m.facade;
    k.raw.m.facade = null;
    try {
      for (const w of k.walls) { if (w.raw === F.S) trimSouth(w); else if (w.raw === F.W) trimWest(w); }
      trimBack(k);
    } finally { k.raw.m.facade = facade; }
  },
});
