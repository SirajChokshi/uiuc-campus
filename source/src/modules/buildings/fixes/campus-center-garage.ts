
import type { Building, XZ } from '../../../core/data.ts';
import type { SignSpot } from '../build.ts';
import { SURF, at, pt2, shade, type Cut, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { City, Detail, Mass, Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { PANE } from '../realism/facades.ts';
import { MODE, cloneStyle, type Style, type Win } from '../style.ts';
import { SKIN_T, UPPER, drawDecks, local, planDecks, type Decks } from './campus-center-decks.ts';

export const CAMPUS_CENTER = 'osm:way/507664136';
const MARK = 'campus_center_garage';
const COURT = 12.9, PODIUM = 16.4, DECK = 24.2;

export const isCampusGarage = (b: Building) => b.id === CAMPUS_CENTER && b.parts?.length === 3 && !!b.parts[1].facade?.features?.includes(MARK);

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });
const PRECAST = surf(0xd6c4a0, SURF.concrete), LIGHT = dim(PRECAST, 1.06), JOINT = dim(PRECAST, 0.72);
const STUCCO = surf(0xd4d1c8, SURF.stucco);
const INSIDE = surf(0x8a857c, SURF.concrete);
const DARK = surf(0x2c2e30, SURF.metal), LAMP = surf(0xfff0d8, SURF.lamp);

type Span = [number, number];
type Side = 'N' | 'W' | 'S' | 'court' | 'none';
const dirOf = (e: Edge) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');
function sideOf(e: Edge): Side {
  const d = dirOf(e), [x, z] = pt2(e, e.len / 2);
  if (d === 'N' && z < -430) return 'N';
  if (d === 'W' && x < -338) return 'W';
  if (d === 'S' && z > -383) return 'S';
  if (d === 'E' && x > -306) return 'none';
  return 'court';
}

interface Slot { s0: number; s1: number; y0: number; y1: number; level: number; rise?: number; drive?: boolean; piers?: number[] }
interface Cells { s0: number; y0: number; n: number; rows: number; bay: number; st: Style; shift: number }
interface Laid { side: Side; part: number; base: number; slots: Slot[]; cells: Cells[]; deck: Style; d: Detail }

const NB: Span[] = [[1.5, 18.6], [20.0, 32.3], [33.5, 37.7]];
const ENTRY: Span = [8.4, 15.4], EXIT: Span = [34.2, 37.8];
const GWIN: Span[] = [[17.9, 20.8], [25.4, 29.1]];
const COL0 = 1.2, COLN = 6, COLW = 6.3, PIER = 0.8, COL1 = COL0 + COLN * COLW;
const SB: Span[] = [[0.9, 18.6], [19.8, 37.5]];

function slots(side: Side): Slot[] {
  const out: Slot[] = [];
  const add = ([s0, s1]: Span, y0: number, y1: number, level: number, more: Partial<Slot> = {}) => out.push({ s0, s1, y0, y1, level, ...more });
  if (side === 'N') {
    NB.forEach((b, i) => {
      add(b, 4.85, 6.9, 1); add(b, 8.75, 10.3, 2);
      add(b, 13.75, 15.4, 3, i === 1 ? {} : { rise: i ? 0.9 : 1.1 });
    });
    add(ENTRY, 0, 3.0, 0, { drive: true }); add(EXIT, 0, 3.0, 0, { drive: true });
  } else if (side === 'W') {
    add([COL0 + PIER / 2, COL1 - PIER / 2], 10.4, 15.9, 2, { piers: Array.from({ length: COLN - 1 }, (_, i) => COL0 + (i + 1) * COLW) });
    add([COL1 + 0.4, 51.5], 10.1, 11.2, 2); add([COL1 + 0.4, 51.5], 14.6, 15.7, 3);
    add([10, 29], 5.4, 7.0, 1); add([30.2, 51.5], 5.4, 7.0, 1);
  } else if (side === 'S') for (const b of SB) {
    add(b, 1.3, 3.2, 0); add(b, 5.3, 7.0, 1); add(b, 9.5, 11.2, 2); add(b, 14.1, 15.6, 3);
  }
  return out;
}

type Group = [number, number, number];
function groups(e: Edge): Group[] {
  const side = sideOf(e), d = dirOf(e), L = e.len, z = pt2(e, L / 2)[1];
  if (side === 'N') return [[5.6, 4, 1.6], [14.6, 4, 1.6], [23.6, 4, 1.6], [31.6, 3, 1.6], [35.8, 1, 1.6]];
  if (side === 'W') return Array.from({ length: 8 }, (_, i): Group => [7.5 + i * 4.75, 2, 1.5]);
  if (side === 'S') return [[4.4, 4, 1.6], [12.7, 4, 1.6], [21.0, 4, 1.6]];
  if (side !== 'court') return [];
  if (d === 'S' && z > -390) return [[3.6, 3, 1.6], [9.4, 3, 1.6]];
  if (L > 20) return [4.5, 11.0, 17.5, 23.5].map((c): Group => [c, 2, 1.5]);
  if (d === 'N' || d === 'S') return [[2.4, 2, 1.5], [6.0, 2, 1.5]];
  return L < 4.5 ? [[L / 2, 1, 1.5]] : [];
}

const laid = new WeakMap<Wall, Laid>();
const masses = new WeakMap<Detail, Model>();
const decks = new WeakMap<Detail, Decks>();

function bare(st: Style, wall: Surf) {
  st.wall = wall; st.trim = wall; st.exact = true;
  st.win = { ...st.win, mode: MODE.none };
  st.pattern = 'none'; st.bays = undefined;
  st.ground = st.top = st.second = undefined;
  st.bands = false; st.cornice = 0; st.plinthH = 0; st.baseCourse = false; st.trimGiven = false;
  st.feat = new Set(['no_sign', 'no_clutter', 'no_cornice']);
  return st;
}

const ROOM_H = 60, CEILING = ROOM_H - 0.3;

export function arrangeCampusGarage(city: City, m: Model) {
  const home = m.detail![2].style.win;
  const win = (o: Partial<Win>): Win => ({ ...home, mode: MODE.punched, group: 1, cols: 1, rows: 1, trimBits: 0, band: 0, lift: 0, uneven: 0, recess: 0.16, frameW: 0.06, ...o });
  m.masses.forEach((q, i) => {
    const d = m.detail![i], part = q.part, made = new Map<string, Style>();
    masses.set(d, m);
    const reg = (st: Style) => { const id = city.addStyle(st.win); d.ids.set(st, [id, 0, 0]); return st; };
    const style = (key: string, make: () => Style) => made.get(key) ?? made.set(key, reg(make())).get(key)!;
    const glazed = (key: string, wall: Surf, o: Partial<Win>) => style(key, () => { const st = bare(cloneStyle(d.style), wall); st.win = win({ trim: wall.c, base: q.grounded ? m.base : undefined, ...o }); return st; });
    bare(d.style, part === 2 ? STUCCO : PRECAST);
    d.ids.set(d.style, [0, 0, 0]); d.winId = 0;
    const edge = (k: Side) => (part === 1 ? d.walls.find((w) => sideOf(w.e) === k)?.e : undefined);
    const N = edge('N'), S = edge('S');
    const height = (x: number, z: number) => Math.max(city.groundY(x, z), city.geo.height(x, z));
    const K = N && S ? planDecks(N.a, N.b, S.b, S.a, m.base, height) : undefined;
    if (K) decks.set(d, K);
    for (const w of d.walls) {
      const side = sideOf(w.e), e = w.e;
      w.style = part === 1 && side === 'court' ? style('stucco', () => bare(cloneStyle(d.style), STUCCO)) : d.style;
      w.bays = undefined;
      const deck = part === 1 ? glazed('deck', PRECAST, { mode: MODE.parking, w: 60, h: 9, sill: ROOM_H - 9.5, floorH: ROOM_H, recess: 0.3, trimBits: PANE, frame: PRECAST.c, lit: 1 }) : d.style;
      const L: Laid = { side, part, base: m.base, slots: part === 1 ? slots(side) : [], cells: [], deck, d };
      const ground = (s: number, o: number) => height(...pt2(e, s, o)) - m.base;
      if (K && (side === 'N' || side === 'S' || side === 'W')) for (const h of L.slots) {
        const i = side === 'W' ? 1 : 0, p = local(K, pt2(e, h.s0))[i], q = local(K, pt2(e, h.s1))[i], a = Math.min(p, q), b = Math.max(p, q);
        if (h.drive) K.drives.push({ a, b, lip: [ground(h.s0, 0) + 0.02, ground(h.s1, 0) + 0.02] });
        if (h.piers) {
          K.levels[2].mouths.push({ face: side, a, b, y0: h.y0, y1: UPPER[1][1] });
          K.levels[3].mouths.push({ face: side, a, b, y0: UPPER[2][0], y1: h.y1 });
        } else K.levels[h.level].mouths.push({ face: side, a, b, y0: h.drive ? -1.5 : h.y0, y1: h.y1 });
      }
      let shift = w.i * 7;
      const row = (st: Style, c: number, n: number, bay: number, y0: number, rows = 1) => { L.cells.push({ s0: c - (n * bay) / 2, y0, n, rows, bay, st, shift }); shift += n; };
      if (part === 2) {
        const st = glazed('home', STUCCO, { w: 1.05, h: 2.15, sill: 0.9, floorH: 3.6, frame: 0xe6e2d8 });
        for (const [c, n, p] of groups(e)) row(st, c, n, p, PODIUM, 2);
      } else if (part === 1 && side === 'court' && dirOf(e) !== 'E') {
        const st = glazed('low', STUCCO, { w: 1.05, h: 2.0, sill: 0.9, floorH: 3.5, frame: 0xe6e2d8 });
        for (const c of dirOf(e) === 'S' ? [2.6, 9.1, 15.1] : [4.5, 11.0, 16.5]) row(st, c, 2, 1.5, COURT);
      } else if (part === 1 && side === 'N') for (const [a, b] of GWIN) {
        const st = glazed(`g${a}`, PRECAST, { w: b - a, h: 2.1, sill: 0.9, floorH: 3.6, cols: Math.round((b - a) / 1.3), frame: 0x34373a, glass: 0x3c474e, recess: 0.22 });
        row(st, (a + b) / 2, 1, b - a + 0.4, 0);
      }
      if (!L.slots.length && !L.cells.length) continue;
      const cuts: Cut[] = [
        ...L.slots.map((s) => ({ s0: s.s0, s1: s.s1, y0: s.drive ? -1e4 : m.base + s.y0, y1: m.base + s.y1 })),
        ...L.cells.map((k) => ({ s0: k.s0, s1: k.s0 + k.n * k.bay, y0: m.base + k.y0, y1: m.base + k.y0 + k.rows * k.st.win.floorH })),
      ];
      (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push(...cuts);
      laid.set(w, L);
    }
  });
}

class Pen {
  readonly m: MeshBuf; readonly e: Edge; readonly L: Laid; readonly lod: number; readonly fine: boolean; readonly gr: number;
  constructor(m: MeshBuf, e: Edge, L: Laid, lod: number, fine: boolean, gr: number) { this.m = m; this.e = e; this.L = L; this.lod = lod; this.fine = fine && lod === 0; this.gr = gr; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.L.base + y, o); }
  use(f: Surf) { this.m.paint(f, 0, this.gr); return this; }
  f(s0: number, s1: number, y0: number, y1: number, o = 0) { if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.m.wall(this.e, s0, s1, this.L.base + y0, this.L.base + y1, s0, y0, o); }
  quad(pts: P3[], ds: number, dy: number, dout: number) {
    const e = this.e;
    this.m.faceTo(pts.map(([s, y, o]) => this.p(s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  }
  front(pts: XZ[], o = 0) { this.quad(pts.map(([s, y]): P3 => [s, y, o]), 0, 0, 1); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.quad([[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], d, 0, 0); }
  lid(s0: number, s1: number, y: number, o0: number, o1: number, d: number) { this.quad([[s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1]], 0, d, 0); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.f(s0, s1, y0, y1, o1);
    if (this.lod && o1 - o0 < 0.1) return;
    this.side(s0, y0, y1, o0, o1, -1); this.side(s1, y0, y1, o0, o1, 1);
    if (!(skip & 2)) this.lid(s0, s1, y1, o0, o1, 1);
    if (!(skip & 1)) this.lid(s0, s1, y0, o0, o1, -1);
  }
  mould(s0: number, s1: number, prof: XZ[], x0: number, x1: number) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [a, ya] = prof[i], [c, yc] = prof[i + 1];
      this.quad([[s0 - a * x0, ya, a], [s1 + a * x1, ya, a], [s1 + c * x1, yc, c], [s0 - c * x0, yc, c]], 0, a - c, yc - ya);
      for (const [s, x, d] of [[s0, x0, -1], [s1, x1, 1]] as const) if (!x && yc - ya > 1e-3) this.quad([[s, ya, 0], [s, ya, a], [s, yc, c], [s, yc, 0]], d, 0, 0);
    }
  }
  view(s0: number, s1: number, y0: number, y1: number) {
    const u = 20 + (s0 % 40);
    this.m.paint(PRECAST, this.L.d.ids.get(this.L.deck)![0], 200).wall(this.e, s0, s1, this.L.base + y0, this.L.base + y1, u, CEILING - 0.1 - (y1 - y0));
  }
}

function arch(s0: number, s1: number, y: number, rise: number) {
  const hw = (s1 - s0) / 2, c = s0 + hw, R = (hw * hw + rise * rise) / (2 * rise), cy = y + rise - R;
  return (s: number) => cy + Math.sqrt(Math.max(0, R * R - (s - c) ** 2));
}

function slot(P: Pen, h: Slot) {
  const { s0, s1, y0, y1 } = h, w = s1 - s0, t = SKIN_T;
  const Y = h.rise ? arch(s0, s1, y1 - h.rise, h.rise) : undefined, head = y1 - (h.rise ?? 0);
  const n = P.lod ? 8 : 16, seg = (f: (a: number, c: number) => void) => { for (let i = 0; i < n; i++) f(s0 + (w * i) / n, s0 + (w * (i + 1)) / n); };
  if (Y) seg((a, c) => {
    P.use(PRECAST).front([[a, Y(a)], [c, Y(c)], [c, y1], [a, y1]]);
    if (P.lod < 2) P.use(dim(PRECAST, 0.8)).quad([[a, Y(a), 0], [c, Y(c), 0], [c, Y(c), -t], [a, Y(a), -t]], Y(a) - Y(c), a - c, 0);
  });
  if (P.lod === 2) {
    P.view(s0, s1, y0, y1);
    P.use(PRECAST); for (const s of h.piers ?? []) P.f(s - PIER / 2, s + PIER / 2, y0, y1, 0.1);
    return;
  }
  const foot = h.drive ? -1.5 : y0;
  P.use(dim(PRECAST, 0.92));
  P.side(s0, foot, head, -t, 0, 1); P.side(s1, foot, head, -t, 0, -1);
  if (!Y) P.use(dim(PRECAST, 0.8)).lid(s0, s1, y1, -t, 0, -1);
  if (!h.drive) P.use(PRECAST).lid(s0, s1, y0, -t, 0, 1);
  if (!h.piers) return;
  for (const s of h.piers) P.use(PRECAST).box(s - PIER / 2, s + PIER / 2, y0, y1, -0.8, 0, 3);
  P.use(INSIDE).box(s0, s1, UPPER[1][1], UPPER[2][0], -t, -0.3, 1);
  if (P.lod) return;
  P.use(DARK);
  for (const y of [y0 + 0.35, y0 + 0.7, y0 + 1.05, UPPER[2][0] + 0.4, UPPER[2][0] + 0.8]) P.box(s0, s1, y, y + 0.04, -0.25, -0.21);
}

function pier(P: Pen, s0: number, s1: number, y0: number, y1: number, d = 0.35) {
  P.use(PRECAST).box(s0, s1, y0, y1, 0, d, 3);
  if (P.fine) { P.use(JOINT); for (let y = y0 + 1.8; y < y1 - 0.5; y += 1.8) P.f(s0, s1, y, y + 0.03, d + 0.006); }
}
function panels(P: Pen, [s0, s1]: Span, y0: number, y1: number) {
  if (P.lod) return;
  const n = Math.max(1, Math.round((s1 - s0) / 8.5)), w = (s1 - s0) / n, k = Math.min(0.45, (y1 - y0) / 4);
  for (let i = 0; i < n; i++) {
    const a = s0 + i * w + 0.5, b = s0 + (i + 1) * w - 0.5;
    P.use(dim(PRECAST, 0.86)).f(a - 0.06, b + 0.06, y0 + k - 0.06, y1 - k + 0.06, 0.008);
    P.use(LIGHT).box(a, b, y0 + k, y1 - k, 0, 0.07);
  }
}

function garage(P: Pen) {
  const { side, slots: list } = P.L, L = P.e.len;
  for (const h of list) slot(P, h);
  if (P.lod === 2) return;
  if (side === 'N') {
    for (const [a, b] of [[0, NB[0][0]], [NB[0][1], NB[1][0]], [NB[1][1], NB[2][0]], [NB[2][1], L]]) pier(P, a, b, 4.6, 15.85);
    for (const b of NB) { panels(P, b, 6.9, 8.75); panels(P, b, 10.3, 13.75); }
    P.use(LIGHT).mould(0, L, [[0, 15.85], [0.42, 15.85], [0.42, 16.05], [0.55, 16.15], [0.55, PODIUM], [0, PODIUM + 0.1]], 0, 1);
    P.mould(0, L, P.lod ? [[0, 4.0], [0.5, 4.2], [0.5, 4.6], [0, 4.75]] : [[0, 3.95], [0.12, 3.95], [0.12, 4.15], [0.3, 4.25], [0.5, 4.35], [0.55, 4.4], [0.55, 4.62], [0, 4.75]], 0, 1);
    const gap: Span = [22.05, 24.15];
    let t = 0;
    P.use(dim(PRECAST, 0.92));
    for (const [a, b] of [ENTRY, gap, EXIT, [L, L]]) { P.box(t, a, -1, 0.6, 0, 0.05, 1); t = b; }
    P.use(LIGHT);
    for (const [a, b] of [ENTRY, EXIT]) { P.box(a - 0.4, a, -1, 3.0, 0, 0.15, 3); P.box(b, b + 0.4, -1, 3.0, 0, 0.15, 3); P.box(a - 0.4, b + 0.4, 3.0, 3.7, 0, 0.15); }
    for (const [a, b] of GWIN) P.box(a - 0.1, b + 0.1, 0.78, 0.9, 0, 0.1);
    P.use(surf(0xa8a49b, SURF.concrete)).box(GWIN[0][0], GWIN[1][1], -1, 0.04, 0, 1.3, 1);
    if (P.lod) return;
    for (const s of [4.5, 17, 31]) { P.use(DARK).box(s - 0.18, s + 0.18, 3.2, 3.55, 0, 0.22); P.use(LAMP).lid(s - 0.14, s + 0.14, 3.19, 0.03, 0.2, -1); }
    if (P.fine) {
      P.use(JOINT);
      for (let s = 3; s < L - 1; s += 3.2) if (![ENTRY, gap, EXIT, ...GWIN].some(([a, b]) => s > a - 0.7 && s < b + 0.7)) P.f(s, s + 0.03, 0.6, 3.95, 0.008);
    }
    return;
  }
  P.use(LIGHT).mould(0, L, [[0, 15.95], [0.2, 15.95], [0.2, PODIUM], [0, PODIUM + 0.05]], 1, side === 'W' ? 1 : 0);
  if (side === 'W') for (let i = 0; i <= COLN; i++) pier(P, COL0 + i * COLW - PIER / 2, COL0 + i * COLW + PIER / 2, 10.4, 15.95, 0.15);
  else {
    for (const [a, b] of [[0, SB[0][0]], [SB[0][1], SB[1][0]], [SB[1][1], L]]) pier(P, a, b, -1, 15.95, 0.2);
    for (const b of SB) { panels(P, b, 3.2, 5.3); panels(P, b, 7.0, 9.5); }
  }
  P.use(dim(PRECAST, 0.92)).box(0, L, -1, 0.7, 0, 0.05, 1);
}

export function fillCampusGarage(m: MeshBuf, w: Wall, lod: number, fine: boolean, gr: number) {
  const L = laid.get(w);
  if (!L) return;
  const cuts = m.cuts, e = w.e;
  m.cuts = null;
  for (const k of L.cells) {
    const { win } = k.st, y = L.base + k.y0;
    m.paint(k.st.wall, L.d.ids.get(k.st)![0], k.bay).wall(e, k.s0, k.s0 + k.n * k.bay, y, y + k.rows * win.floorH, k.shift * k.bay, 0);
  }
  const P = new Pen(m, e, L, lod, fine, gr);
  if (L.slots.length) garage(P);
  if (lod === 0) for (const k of L.cells) {
    const { win } = k.st;
    if (L.side === 'N' && L.part === 1) continue;
    const o = m.facade?.whole ? -0.12 : 0.02;
    P.use(surf(win.frame));
    for (let j = 0; j < k.rows; j++) for (let i = 0; i < k.n; i++) {
      const c = k.s0 + (i + 0.5) * k.bay, y = k.y0 + j * win.floorH + win.sill + 0.6;
      P.f(c - win.w / 2, c + win.w / 2, y - 0.04, y + 0.04, o);
    }
  }
  m.cuts = cuts;
}

const NW: XZ = [-341.8, -433.2], U: XZ = [38.5 / 38.503, -0.5 / 38.503], V: XZ = [0.6 / 52.403, 52.4 / 52.403];
const W = (u: number, v: number): XZ => [NW[0] + U[0] * u + V[0] * v, NW[1] + U[1] * u + V[1] * v];

export function dressCampusGarage(m: MeshBuf, q: Mass, d: Detail, lod: number, signs: SignSpot[]) {
  const model = masses.get(d);
  if (!model) return;
  const K = decks.get(d);
  if (K) drawDecks(m, K, lod, signs);
  const b = model.base;
  const slab = (f: Surf, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number) => { const [x, z] = W((u0 + u1) / 2, (v0 + v1) / 2); m.paint(f).box(x, b + y0, z, u1 - u0, y1 - y0, v1 - v0, U[0], U[1]); };
  const flat = (u0: number, u1: number, v0: number, v1: number) => m.faceTo([W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)].map(([x, z]): P3 => [x, b + COURT + 0.03, z]), 0, 1, 0);
  if (q.part === 0) {
    m.paint(surf(0xd8d6cc));
    for (let i = 0; i <= 8; i++) { const v = 17.2 + i * 2.65; flat(19.8, 25.0, v, v + 0.12); flat(32.8, 38.0, v, v + 0.12); }
    slab(PRECAST, 38.15, 38.45, 16.6, 21.8, COURT, COURT + 1.1); slab(PRECAST, 38.15, 38.45, 31.8, 39.15, COURT, COURT + 1.1);
  } else if (q.part === 1) {
    slab(STUCCO, 19.35, 19.6, 16.6, 19.4, PODIUM, PODIUM + 1.1); slab(STUCCO, 19.35, 19.6, 35.0, 39.15, PODIUM, PODIUM + 1.1);
    slab(PRECAST, 25.4, 38.4, 52.05, 52.35, PODIUM, PODIUM + 1.1);
    const e = d.walls.find((w) => sideOf(w.e) === 'N')?.e;
    if (!e || lod) return;
    const sign = (text: string, s: number, y: number, w: number, h: number, fg: number, bg: number, lit = false) => {
      m.paint(surf(bg)).relief(e, s - w / 2, s + w / 2, b + y - h / 2, b + y + h / 2, 0.17);
      signs.push({ text, p: at(e, s, b + y, 0.18), nx: e.nx, nz: e.nz, w, h, fg, bg, serif: false, lit });
    };
    sign('PARKING', (ENTRY[0] + ENTRY[1]) / 2, 3.35, 3, 0.45, 0x4a4338, LIGHT.c);
    sign('EXIT ONLY', (EXIT[0] + EXIT[1]) / 2, 3.35, 2.4, 0.4, 0x4a4338, LIGHT.c);
    sign('P', 0.8, 3.0, 0.9, 0.9, 0xffffff, 0x1f3f8f, true);
  } else for (const [u, v] of [[11.5, 9.3], [6.5, 46]]) {
    slab(surf(0x8d9092, SURF.metal), u - 1.3, u + 1.3, v - 0.8, v + 0.8, DECK, DECK + 0.25);
    slab(surf(0xb9bcbd, SURF.metal), u - 1.25, u + 1.25, v - 0.75, v + 0.75, DECK + 0.25, DECK + 1.4);
    slab(surf(0xc2c5c6, SURF.metal), u + 1.25, u + 7, v - 0.4, v + 0.4, DECK + 0.3, DECK + 0.9);
  }
}
