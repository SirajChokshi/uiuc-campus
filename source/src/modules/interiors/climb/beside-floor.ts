import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { clamp, inPoly, rArea, rCenter, rd, rectOf, rPoly, rw, segDist, type Rect } from '../geom.ts';
import { KINDS, isCirculation, type Kind } from '../kinds.ts';
import { isBackstage, type Door, type Exit, type Plan, type PLink, type PRoom } from '../plan.ts';
import { spareLinks } from './beside-links.ts';
import { clashes } from '../fix/leave-ids.ts';
import { TWIN_REACH, answers, promise, type Want } from './beside-names.ts';
import { deadPassages, ownRooms } from './beside-own.ts';
import { bringBack } from './beside-back.ts';
import { markFitted as markBeside, overKept, type Fitted } from './beside-plan.ts';
import { givenUp } from './ownshops-held.ts';
import { EMPTY, SCRAP, Sheet, TAKEN, cover, square, type Seam } from './beside-sheet.ts';
import { tallFor, tallRects } from './tall-fit.ts';
import { FRONTS, SPARE_FRONTS, spareRooms, survives } from './beside-spare.ts';
import { WIDE, bands, clearances, search, snap } from './beside-ways.ts';
import { Widths } from './beside-width.ts';
import { keepsPiece, noteCutOff, restorePieces } from './beside-pieces.ts';
import { carryOn } from './staircore-ahead.ts';

export interface Hop { at: XZ; label: string; exact: boolean; climbs: boolean; id?: string;   twin?: boolean }
export interface Gate { e: Entrance;   behind: boolean;   at?: XZ; exit?: Exit;   borrow?: boolean }
export interface Around {
  L: InteriorLayout; i: number; b: Building; ents: Entrance[]; generated: boolean;
  held: Polygon[]; twins: Set<string>;
  copied?: Set<string>;
  left?: boolean;
  outlines?: Polygon[];
  beyond?: boolean;
  hops: Hop[]; gates: Gate[];
  crossings: XZ[];
  home: 'up' | 'down' | null;
  walks?: Walk[];
  cores?: { held: Polygon[]; doors: CoreWay[]; up: boolean; down: boolean };
  lifts?: XZ[];
  owned?: XZ[];
  loose?: boolean;
}
export interface CoreWay { id: string; at: XZ; n: XZ; width: number;   landing?: number;   stair?: string }
export interface Walk { well: XZ[]; land: XZ[]; stand: XZ; hall: string; height: number }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const core = (k: Kind) => k === 'stairs' || k === 'elevator';
const wet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const SERVICE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen']);
const GRAND = new Set<Kind>(['gym', 'theater', 'lecture', 'worship', 'ballroom', 'stands', 'garage']);
const COMMONS = new Set<Kind>(['library', 'lounge', 'gallery', 'dining']);
const SHUT_IN = new Set<Kind>(['bedroom', 'dorm', 'apartment', 'locker', 'garage', 'reserved', 'living', 'dining_room']);
const NO_WALK_IN = new Set<Kind>(['stands', 'theater', 'lecture', 'mailroom', 'lab', 'music', 'meeting']);
const owner = (r: InteriorRoom) => r.unit ?? r.tenant ?? '';
const sleeps = (k: Kind) => k === 'bedroom' || k === 'dorm';
const SWAPS = new Set<Kind>(['storage', 'kitchen', 'laundry', 'meeting', 'locker']);

interface Lot {
  r: InteriorRoom; kind: Kind; src: PRoom | null;
  share: number;
  changed: boolean;
  want: number;
  cells: number[]; area: number;
  made?: boolean;
  foot?: boolean;
  fused?: boolean;
  walk?: boolean;
}
interface Way { a: number; b: number; at: XZ; n: XZ; w: number; kind: 'door' | 'open'; h?: number }
interface Entry { at: XZ; lot: number; hop?: Hop; named?: boolean; gate?: Gate; exit?: Exit; link?: PLink; over?: boolean }

class Sets {
  up = new Map<number, number>();
  of(i: number): number { let r = i; while (this.up.has(r) && this.up.get(r) !== r) r = this.up.get(r)!; this.up.set(i, r); return r; }
  join(a: number, b: number) { const x = this.of(a), y = this.of(b); if (x !== y) this.up.set(x, y); }
}

export type Outcome = { done: true } | { done: false; why: string };

export class FloorFit {
  C: Around; f: InteriorFloor; A: Plan; S: Sheet;
  lots: Lot[] = [];
  ways: Way[] = [];
  entries: Entry[] = [];
  rects: Rect[];
  wants: Want[];
  ids: Set<string>;
  raw: Int32Array;
  wasRuns: Float32Array[] = [];
  widths: Widths;
  spared = new Set<number>();
  private own = new Set<number>();
  private guard = new Set<number>();
  private beforeLay: Int32Array | null = null;
  walks: { w: Walk; well: number[]; land: number[]; lot: number }[] = [];
  missed = new Map<Walk, string>();
  cored: { id: string; stand: XZ; lot: number }[] = [];
  bare = false;
  private held0 = new Set<number>();
  private rehoused = new Set<Hop>();
  private restored: [number, number][] = [];
  private coreCells = new Set<number>();
  private onward = new Set<number>();
  private caps: { d: CoreWay; lot: number; stand: XZ }[] = [];
  private coreLands: { d: CoreWay; cells: number[]; stand: XZ; lot: number }[] = [];

  constructor(C: Around, A: Plan) {
    this.C = C; this.A = A; this.f = C.L.floors[C.i];
    this.ids = new Set(this.f.rooms.map((r) => r.id));
    this.wants = C.hops.map((h) => promise(h.label, `${C.L.name ?? ''} ${C.b.name ?? ''}`));
    const over = tallFor(C);
    this.rects = this.align(C.held.slice(0, C.held.length - over.length).flatMap((p) => cover(A.frame.polyToLocal(p))));
    const shafts = (C.cores?.held ?? []).flatMap((p) => cover(A.frame.polyToLocal(p), 0.5)).map((r) => ({ x0: r.x0 - 0.12, z0: r.z0 - 0.12, x1: r.x1 + 0.12, z1: r.z1 + 0.12 }));
    const ways = (C.cores?.doors ?? []).filter((d) => !d.stair).map((d) => this.coreLand(d, shafts));
    const clear = ways.map(({ d, r, stand }) => {
      const at = this.local(d.at), h = d.width / 2 + 0.05;
      return Math.abs(at[0] - stand[0]) > Math.abs(at[1] - stand[1]) ? { ...r, z0: at[1] - h, z1: at[1] + h } : { ...r, x0: at[0] - h, x1: at[0] + h };
    });
    if (over.length) this.rects.push(...tallRects(over, (p) => A.frame.polyToLocal(p), C.walks ?? [], clear));
    this.rects = [...this.rects, ...shafts];
    const asked = (C.walks ?? []).map((w) => {
      const well = rectOf(w.well.map((q) => this.local(q))), land = rectOf(w.land.map((q) => this.local(q))), e = 0.12;
      const dx = land.x0 + land.x1 - well.x0 - well.x1, dz = land.z0 + land.z1 - well.z0 - well.z1, along = Math.abs(dx) > Math.abs(dz);
      if (along) { well.z0 -= e; well.z1 += e; land.z0 -= e; land.z1 += e; if (dx > 0) { well.x0 -= e; land.x0 = well.x1; } else { well.x1 += e; land.x1 = well.x0; } }
      else { well.x0 -= e; well.x1 += e; land.x0 -= e; land.x1 += e; if (dz > 0) { well.z0 -= e; land.z0 = well.z1; } else { well.z1 += e; land.z1 = well.z0; } }
      return { w, well, land };
    });
    const walls = [...asked.flatMap((q) => [...rPoly(q.well)[0], ...rPoly(q.land)[0]]), ...ways.flatMap((q) => rPoly(q.r)[0]), ...A.rooms.flatMap((r) => r.poly.flat())], more = this.rects.flatMap((r): XZ[] => [[r.x0, r.z0], [r.x1, r.z1]]);
    const S = (this.S = new Sheet(walls, more, clamp(Math.sqrt(rArea(A.bounds) / 25000), 0.6, 1.1)));
    for (const r of A.rooms.slice().sort((m, n) => n.area - m.area)) S.fill(r.poly, (k) => (S.was[k] = r.i));
    this.closeGaps();
    S.lab.set(S.was);
    for (let k = 0; k < S.n; k++) if (S.was[k] >= 0 && !A.rooms[S.was[k]].reached) S.lab[k] = TAKEN;
    for (const r of this.rects) S.each(r, (k) => { if (S.was[k] >= 0) S.lab[k] = TAKEN; });
    this.raw = S.lab.slice();
    this.widths = new Widths(S);
    const out = (k: number) => S.lab[k] >= 0;
    const D = clearances(S, out, 2);
    for (let k = 0; k < S.n; k++) if (out(k)) for (const e of [0, 2]) {
      if (D[e][k] + D[e + 1][k] > 1.3) continue;
      const end = (d: number) => { let m = k; while (S.lab[m] >= 0) m += S.N[d]; return S.lab[m]; };
      if (end(e) === TAKEN && end(e + 1) === TAKEN) S.lab[k] = TAKEN;
    }
    for (const r of shafts) S.each(r, (k) => { this.coreCells.add(k); S.lab[k] = TAKEN; this.raw[k] = TAKEN; });
    for (const q of ways) {
      const cells: number[] = [];
      S.each(q.r, (k) => {
        const i = S.i(k), j = S.j(k);
        if (i <= 0 || j <= 0 || i >= S.W - 1 || j >= S.H - 1 || this.coreCells.has(k) || this.held0.has(k) || this.rects.some((r) => S.cx(k) > r.x0 && S.cx(k) < r.x1 && S.cz(k) > r.z0 && S.cz(k) < r.z1)) return;
        cells.push(k); this.held0.add(k);
      });
      for (const k of cells) { S.lab[k] = TAKEN; this.raw[k] = TAKEN; }
      this.coreLands.push({ d: q.d, cells, stand: q.stand, lot: -1 });
    }
    if (asked.length) this.claim(asked);
  }

  coreLand(d: CoreWay, shafts: Rect[]) {
    const at = this.local(d.at), e = this.local([d.at[0] + d.n[0], d.at[1] + d.n[1]]), dx = e[0] - at[0], dz = e[1] - at[1];
    const n: XZ = Math.abs(dx) > Math.abs(dz) ? [Math.sign(dx), 0] : [0, Math.sign(dz)];
    const inShaft = (t: number) => shafts.some((r) => { const x = at[0] + n[0] * t, z = at[1] + n[1] * t; return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; });
    let s = 0;
    while (s < 1.5 && inShaft(s + 0.02)) s += 0.02;
    const on = (t: number) => this.A.roomAt(at[0] + n[0] * (s + t), at[1] + n[1] * (s + t)) >= 0;
    let reach = 0;
    while (reach < 6 && !on(reach + 0.1)) reach += 0.1;
    if (reach >= 6) reach = 0;
    const deep = Math.max(1.8, reach + 1.2), h = Math.max(0.9, d.width / 2 + 0.3);
    const p = (t: number, v: number): XZ => [at[0] + n[0] * t - n[1] * v, at[1] + n[1] * t + n[0] * v];
    return { d, r: rectOf([p(s, -h), p(s + deep, h)]), stand: p(s + 1, 0) };
  }

  openCaps() {
    const { S, A } = this;
    for (const d of this.C.cores?.doors ?? []) {
      if (!d.stair) continue;
      const src = A.rooms.findIndex((r) => r.src.id === d.stair);
      if (src < 0) continue;
      const at = this.local(d.at), b = this.local([d.at[0] + d.n[0], d.at[1] + d.n[1]]), dx = b[0] - at[0], dz = b[1] - at[1], h = d.width / 2 + 0.1;
      const way = rectOf([[at[0] - dz * h, at[1] + dx * h], [at[0] + dz * h, at[1] - dx * h], [at[0] + dx * 1.5 - dz * h, at[1] + dz * 1.5 + dx * h], [at[0] + dx * 1.5 + dz * h, at[1] + dz * 1.5 - dx * h]]);
      const own = this.live().filter((l) => this.lots[l].src?.i === src && this.lots[l].kind === 'stairs');
      let lot = own.sort((u, v) => this.lots[v].area - this.lots[u].area)[0];
      const cells = [...(lot === undefined ? [] : this.lots[lot].cells)];
      const free = (k: number) => S.lab[k] === SCRAP || (S.lab[k] === TAKEN && this.raw[k] >= 0 && !this.held0.has(k) && !this.coreCells.has(k) && !this.rects.some((r) => S.cx(k) > r.x0 && S.cx(k) < r.x1 && S.cz(k) > r.z0 && S.cz(k) < r.z1));
      for (let k = 0; k < S.n; k++) if (S.was[k] === src && free(k)) cells.push(k);
      if (S.sum(cells) < 5) continue;
      const r = A.rooms[src];
      if (lot === undefined) lot = this.lots.push({ r: r.src, kind: 'stairs', src: r, share: S.sum(cells) / r.area, changed: true, want: 0, cells: [], area: 0 }) - 1;
      this.lots[lot].foot = true;
      for (const k of cells) S.lab[k] = lot;
      S.each(way, (k) => { if (free(k) || (S.lab[k] >= 0 && this.hall(S.lab[k]) && !this.lots[S.lab[k]].walk) || (S.lab[k] === EMPTY && S.i(k) > 0 && S.j(k) > 0 && S.i(k) < S.W - 1 && S.j(k) < S.H - 1 && !this.rects.some((q) => S.cx(k) > q.x0 && S.cx(k) < q.x1 && S.cz(k) > q.z0 && S.cz(k) < q.z1))) S.lab[k] = lot; });
      this.lots[lot].changed = true;
      this.refresh();
      const stand = this.near(lot, [at[0] + dx, at[1] + dz]).k;
      this.caps.push({ d, lot, stand: S.pt(stand) });
    }
  }

  landCores() {
    const { S } = this;
    for (const q of this.coreLands) {
      if (!q.cells.length) continue;
      const id = this.newHall();
      Object.assign(this.lots[id], { made: false, foot: true, walk: true });
      for (const k of q.cells) S.lab[k] = id;
      q.lot = id;
    }
    this.refresh();
    for (const q of this.coreLands) {
      if (q.lot < 0) continue;
      const goal = (l: number) => l >= 0 && this.hall(l) && !this.lots[l].walk;
      if (S.seams((a, b) => (a === q.lot && goal(b)) || (b === q.lot && goal(a)), 0.5).some((s) => s.len >= 1.2)) continue;
      let bridge = false;
      const free = (k: number) => S.lab[k] === SCRAP || (bridge && S.lab[k] === EMPTY && S.i(k) > 0 && S.j(k) > 0 && S.i(k) < S.W - 1 && S.j(k) < S.H - 1 && Math.hypot(S.cx(k) - q.stand[0], S.cz(k) - q.stand[1]) < 6)
        || (S.lab[k] >= 0 && (S.lab[k] === q.lot || this.toll(S.lab[k]) < Infinity));
      const find = () => {
        const D = clearances(S, free, 4), from = q.cells.filter((k) => S.N.some((o) => S.lab[k + o] !== q.lot && free(k + o)));
        const cost = (k: number) => {
          const l = S.lab[k];
          if (l === q.lot) return 0.3;
          if (!free(k) || D[0][k] + D[1][k] < 1.3 || D[2][k] + D[3][k] < 1.3) return Infinity;
          return (l === EMPTY ? 6 : this.toll(l)) + (Math.min(D[0][k], D[1][k], D[2][k], D[3][k]) < 0.6 ? 3 : 0);
        };
        return { D, path: from.length ? search(S, from, { cost, goal: (k) => (goal(S.lab[k]) ? 0 : Infinity), limit: 150, turn: 3 }) : null };
      };
      let { D, path } = find();
      if (!path) { bridge = true; ({ D, path } = find()); }
      if (!path) { this.rejoin(q.lot, q.cells, free); continue; }
      const id = this.newHall(), take = (k: number) => { if (S.lab[k] !== q.lot && !goal(S.lab[k]) && free(k)) S.lab[k] = id; };
      for (const r of bands(S, path.cells, D, 1.8)) S.each(r, take);
      path.cells.forEach(take);
      this.refresh();
    }
  }

  joinCores() {
    for (const q of this.coreLands) if (q.lot >= 0) this.joinCore(q, q.cells);
  }
  joinCore(q: { cells: number[]; lot: number }, cells = this.lots[q.lot].cells) {
    const { S } = this, plain = (l: number) => { const l0 = this.lots[l]; return !!l0 && this.hall(l) && !l0.walk && !owner(l0.r); };
    const to = [...S.border(cells)].filter(([l, len]) => l >= 0 && plain(l) && len >= 1).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (to === undefined) return;
    for (const k of this.lots[q.lot].cells) S.lab[k] = to;
    for (const e of this.entries) if (e.lot === q.lot) e.lot = to;
    for (const w of this.ways) { if (w.a === q.lot) w.a = to; if (w.b === q.lot) w.b = to; }
    this.ways = this.ways.filter((w) => w.a !== w.b);
    Object.assign(this.lots[to], { changed: true, fused: true });
    q.lot = to;
    this.refresh();
  }

  carryCores() {
    const { S } = this, held = new Set<number>(), links = [...(this.f.links ?? []), ...(this.C.L.floors[this.C.i - 1]?.links ?? [])].map((l) => this.local(l.at));
    for (const r of this.rects) S.each(r, (k) => { held.add(k); });
    const spots = this.entries.filter((e) => e.lot >= 0 && !this.hall(e.lot)).map((e) => e.at);
    let grew = false;
    for (const q of this.coreLands) {
      if (q.lot < 0 || !q.cells.length) continue;
      const at = this.local(q.d.at), b = this.local([q.d.at[0] + q.d.n[0], q.d.at[1] + q.d.n[1]]), dx = b[0] - at[0], dz = b[1] - at[1];
      const e = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 0 : 1) : dz > 0 ? 2 : 3;
      const changed = carryOn({
        S, ways: this.ways,
        hall: (l) => this.hall(l),
        gives: (l) => this.hall(l) ? !this.lots[l].walk && !owner(this.lots[l].r) : this.toll(l) < Infinity && this.admits(l),
        spare: (k) => (S.lab[k] === TAKEN || S.lab[k] === SCRAP) && S.was[k] >= 0 && this.raw[k] >= 0 && !held.has(k) && !this.coreCells.has(k),
        pinned: (k) => this.held0.has(k) || this.coreCells.has(k) || [...links, ...spots].some((p) => gap(p, S.pt(k)) < 1.2),
        cells: (l) => this.lots[l].cells,
        least: (l) => [this.lots[l].want ? 8 : 9, 2.2],
        side: (p, n, sg) => this.side(p, n, sg),
        door: (s, near) => this.door(s, near),
        refresh: () => this.refresh(),
      }, { at, e, width: q.d.width, landing: q.d.landing ?? 2, lot: q.lot, cells: q.cells });
      for (const l of changed) {
        const lot = this.lots[l];
        lot.changed = true;
        if (l !== q.lot && lot.src) lot.share = Math.min(lot.share, lot.area / Math.max(lot.src.area, 1e-6));
      }
      if (changed.size) { this.lots[q.lot].fused = true; grew = true; this.onward.add(q.lot); }
    }
    if (!grew) return;
    for (const q of this.coreLands) if (q.lot >= 0 && this.lots[q.lot].walk) this.joinCore(q);
  }

  claim(asked: { w: Walk; well: Rect; land: Rect }[]) {
    const { S } = this, authored = new Set<number>();
    for (let k = 0; k < S.n; k++) if (S.lab[k] === TAKEN) authored.add(k);
    for (const r of this.rects) S.each(r, (k) => { authored.add(k); });
    const inside = (k: number) => { const i = S.i(k), j = S.j(k); return i > 0 && j > 0 && i < S.W - 1 && j < S.H - 1; };
    for (const { w, well, land } of asked) {
      const W: number[] = [], L: number[] = [];
      S.each(well, (k) => { if (inside(k)) W.push(k); });
      S.each(land, (k) => { if (inside(k) && !W.includes(k)) L.push(k); });
      const open = (ks: number[]) => S.sum(ks.filter((k) => !authored.has(k) && !this.held0.has(k)));
      const floored = S.sum(L.filter((k) => S.was[k] >= 0));
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      const shut = (ks: number[]) => {
        const n = new Map<number, number>();
        for (const k of ks) if (authored.has(k) && S.was[k] >= 0 && !this.A.rooms[S.was[k]].reached) n.set(S.was[k], (n.get(S.was[k]) ?? 0) + S.size[k]);
        const r = [...n].sort((a, b) => b[1] - a[1])[0];
        return r ? `, ${this.A.rooms[r[0]].src.id} is out of reach` : '';
      };
      const ow = open(W) / rArea(well), ol = open(L) / rArea(land), fl = floored / rArea(land);
      const no = ow < 0.8 ? `only ${pct(ow)} of the well is clear of authored or closed rooms${shut(W)}` : ol < 0.8 ? `only ${pct(ol)} of the landing is clear of authored or closed rooms${shut(L)}` : fl < 0.5 ? `only ${pct(fl)} of the landing lies on generated rooms` : '';
      if (no) { this.missed.set(w, `claim: ${no}`); continue; }
      const ws = W.filter((k) => !authored.has(k) && !this.held0.has(k)), ls = L.filter((k) => !authored.has(k) && !this.held0.has(k));
      const mid = this.local(w.stand), m = S.at(mid[0], mid[1]);
      if (!ls.includes(m) || !ls.some((k) => S.N.some((o) => ws.includes(k + o)))) { this.missed.set(w, 'claim: the middle of the landing is taken or cut off from the well'); continue; }
      for (const k of [...ws, ...ls]) { S.lab[k] = TAKEN; this.held0.add(k); this.raw[k] = TAKEN; }
      this.walks.push({ w, well: ws, land: ls, lot: -1 });
    }
  }

  landWalks() {
    const { S } = this;
    for (const q of this.walks) {
      const id = this.newHall(), lot = this.lots[id];
      Object.assign(lot, { made: false, foot: true, walk: true });
      lot.r = { ...lot.r, id: (q.w.hall = this.uid(q.w.hall)), name: 'Stair landing' };
      for (const k of q.land) S.lab[k] = id;
      q.lot = id;
    }
    this.refresh();
    for (const q of this.walks) {
      const goal = (l: number) => l >= 0 && this.hall(l) && !this.lots[l].walk;
      if (S.seams((a, b) => (a === q.lot && goal(b)) || (b === q.lot && goal(a)), 0.5).some((s) => s.len >= 1.2)) continue;
      const free = (k: number) => S.lab[k] === SCRAP || (S.lab[k] >= 0 && (S.lab[k] === q.lot || this.toll(S.lab[k]) < Infinity));
      const D = clearances(S, free, 4), from = q.land.filter((k) => S.N.some((o) => S.lab[k + o] !== q.lot && free(k + o)));
      const cost = (k: number) => {
        const l = S.lab[k];
        if (l === q.lot) return 0.3;
        if (!free(k) || (D[0][k] + D[1][k] < 1.3) || (D[2][k] + D[3][k] < 1.3)) return Infinity;
        return this.toll(l) + (Math.min(D[0][k], D[1][k], D[2][k], D[3][k]) < 0.6 ? 3 : 0);
      };
      const path = from.length ? search(S, from, { cost, goal: (k) => (goal(S.lab[k]) ? 0 : Infinity), limit: 80, turn: 3 }) : null;
      if (!path) { this.rejoin(q.lot, q.land, free); continue; }
      const id = this.newHall(), take = (k: number) => { if (S.lab[k] !== q.lot && !goal(S.lab[k]) && free(k)) S.lab[k] = id; };
      for (const r of bands(S, path.cells, D, 1.8)) S.each(r, take);
      path.cells.forEach(take);
      this.refresh();
    }
  }

  replaced(l: number) { return this.walks.some((q) => this.S.sum(q.well.filter((k) => this.S.was[k] === l)) >= 0.5); }

  byLanding(k: number) { return this.S.N.some((o) => this.held0.has(k + o) && (this.walks.some((q) => q.land.includes(k + o)) || this.coreLands.some((q) => q.cells.includes(k + o)))); }

  rejoin(lot: number, land: number[], free: (k: number) => boolean) {
    const { S } = this, P = this.parts(false), main = P.area.indexOf(Math.max(...P.area));
    if (P.of.get(lot) === main) return;
    const goal = (l: number) => l >= 0 && P.of.get(l) === main && this.admits(l) && !core(this.lots[l].kind) && !wet(this.lots[l].kind);
    const open = (k: number) => free(k) || goal(S.lab[k]);
    const D = clearances(S, open, 4);
    const cost = (k: number) => {
      if (S.lab[k] === lot || goal(S.lab[k])) return 0.3;
      const a = D[0][k] + D[1][k], b = D[2][k] + D[3][k];
      if (!free(k) || Math.max(a, b) < 1.1 || Math.min(a, b) < 0.8) return Infinity;
      return 1 + this.toll(S.lab[k]) + (Math.min(a, b) < 1.2 ? 2 : 0);
    };
    const path = search(S, land.filter((k) => S.N.some((o) => S.lab[k + o] !== lot && open(k + o))), { cost, goal: (k) => (goal(S.lab[k]) ? 0 : Infinity), limit: 80, turn: 3 });
    if (!path) return;
    const id = this.newHall(), take = (k: number) => { if (S.lab[k] !== lot && !goal(S.lab[k]) && free(k)) S.lab[k] = id; };
    for (const r of bands(S, path.cells, D, 1.8)) S.each(r, take);
    path.cells.forEach(take);
    this.refresh();
  }

  local(p: XZ) { return this.A.frame.toLocal(p[0], p[1]); }
  world(p: XZ) { return this.A.frame.toWorld(p[0], p[1]); }
  uid(s: string) { let id = s, n = 1; while (this.ids.has(id)) id = `${s}-${++n}`; this.ids.add(id); return id; }

  align(rects: Rect[]): Rect[] {
    const walls: { c: number; lo: number; hi: number }[][] = [[], []];
    for (const w of this.A.walls) {
      if (Math.abs(w.dx) < 0.01) walls[0].push({ c: w.a[0], lo: Math.min(w.a[1], w.b[1]), hi: Math.max(w.a[1], w.b[1]) });
      else if (Math.abs(w.dz) < 0.01) walls[1].push({ c: w.a[1], lo: Math.min(w.a[0], w.b[0]), hi: Math.max(w.a[0], w.b[0]) });
    }
    const moved = [new Map<number, number>(), new Map<number, number>()];
    const key = (v: number) => Math.round(v * 20);
    for (const ax of [0, 1]) {
      const seen = new Map<number, { v: number; lo: number; hi: number; sg: number }>();
      for (const r of rects) for (const sg of [-1, 1]) {
        const v = ax ? (sg < 0 ? r.z0 : r.z1) : sg < 0 ? r.x0 : r.x1, lo = ax ? r.x0 : r.z0, hi = ax ? r.x1 : r.z1, o = seen.get(key(v));
        if (o) { o.lo = Math.min(o.lo, lo); o.hi = Math.max(o.hi, hi); if (o.sg !== sg) o.sg = 0; } else seen.set(key(v), { v, lo, hi, sg });
      }
      for (const [k, o] of seen) {
        const tally = new Map<number, number>();
        for (const w of walls[ax]) {
          const d = w.c - o.v, outward = d * o.sg;
          if (o.sg ? outward < -0.35 || outward > 0.9 : Math.abs(d) > 0.4) continue;
          const len = Math.min(w.hi, o.hi) - Math.max(w.lo, o.lo);
          if (len > 0.3) tally.set(w.c, (tally.get(w.c) ?? 0) + len);
        }
        let best = o.v, bs = 0;
        for (const [c, len] of tally) { const s = Math.min(len, 12) / (0.3 + Math.abs(c - o.v)); if (len >= Math.min(1.5, (o.hi - o.lo) * 0.5) && s > bs) { bs = s; best = c; } }
        moved[ax].set(k, best);
      }
    }
    const X = (v: number) => moved[0].get(key(v)) ?? v, Z = (v: number) => moved[1].get(key(v)) ?? v;
    return rects.map((r) => ({ x0: X(r.x0), x1: X(r.x1), z0: Z(r.z0), z1: Z(r.z1) })).filter((r) => rw(r) > 0.1 && rd(r) > 0.1);
  }

  closeGaps() {
    const S = this.S;
    if (!this.A.walls.some((w) => w.gap)) return;
    const fill: [number, number][] = [];
    for (let k = 0; k < S.n; k++) if (S.was[k] < 0) for (const e of [0, 2]) {
      const look = (d: number) => { let m = k, s = 0; while (S.was[m] < 0 && s < 0.9 && m > S.W && m < S.n - S.W) { s += S.along(m, e); m += S.N[d]; } return { m, s }; };
      const a = look(e), b = look(e + 1);
      if (S.was[a.m] >= 0 && S.was[b.m] >= 0 && a.s + b.s - S.along(k, e) < 0.9) { fill.push([k, S.was[a.s < b.s ? a.m : b.m]]); break; }
    }
    for (const [k, l] of fill) S.was[k] = l;
  }

  wantOf(r: PRoom) { return this.wants.reduce((m, w) => Math.max(m, answers(w, r.src, r.kind)), 0); }

  promised(live: number[], out: Map<number, InteriorRoom>) {
    return [...new Set([
      ...this.entries.flatMap((e) => (e.hop && (e.named || e.hop.exact) && !this.common(e.lot) && out.has(e.lot) ? [out.get(e.lot)!.id] : [])),
      ...live.flatMap((l) => (out.has(l) && this.wants.some((w) => w.nums.length && answers(w, this.lots[l].r, this.lots[l].kind) === 2) ? [out.get(l)!.id] : [])),
    ])];
  }
  hall(l: number) { const q = this.lots[l]; return !!q && isCirculation(q.kind) && !q.r.unit; }
  common(l: number) { const q = this.lots[l]; return this.hall(l) || (!!q && COMMONS.has(q.kind) && !owner(q.r) && q.area >= 80); }

  cut() {
    const { S, A } = this, lost = new Float64Array(A.rooms.length), all = new Float64Array(A.rooms.length);
    for (let k = 0; k < S.n; k++) if (S.was[k] >= 0) { all[S.was[k]] += S.size[k]; if (S.lab[k] === TAKEN) lost[S.was[k]] += S.size[k]; }
    this.square(lost, all);
    const thin: number[] = [], now = S.runs(), was = (this.wasRuns = S.runs(S.was));
    const spare = (r: PRoom) => !!this.C.left && !this.C.twins.has(r.src.id);
    const leasts = A.rooms.map((r, l) => (isCirculation(r.kind) ? Math.min(1.5, 0.9 * Math.min(rw(r.inner), rd(r.inner))) : core(r.kind) || spare(r) ? 1.6 : lost[l] >= 0.5 ? this.widths.need(l, 2.3) : 2.3));
    for (let k = 0; k < S.n; k++) {
      const l = S.lab[k];
      if (l < 0 || lost[l] < 0.5) continue;
      const least = leasts[l];
      for (let e = 0; e < 2; e++) {
        const w = now[e][k];
        if (w < least && was[e][k] > w + 0.2) { thin.push(k); break; }
      }
    }
    for (const k of thin) S.lab[k] = SCRAP;
    const arms = new Uint8Array(S.n), armed: number[] = [], left = thin.length ? S.runs() : now;
    const roomy = A.rooms.map((r, l) => lost[l] >= 0.5 && !isCirculation(r.kind) && !core(r.kind));
    for (let k = 0; k < S.n; k++) { const l = S.lab[k]; if (l >= 0 && roomy[l] && (left[0][k] < 1.8 || left[1][k] < 1.8)) { arms[k] = 1; armed.push(k); } }
    for (const g of armed.length ? S.groups((k) => (arms[k] ? S.lab[k] : -1), undefined, armed).list : []) {
      const B = S.border(g.cells, (k) => (arms[k] ? S.lab[k] : S.lab[k] === g.l ? 1e6 : S.lab[k]));
      const neck = B.get(1e6) ?? 0, cutBy = (B.get(TAKEN) ?? 0) + (B.get(SCRAP) ?? 0);
      if (neck > 0 && neck < 2.2 && cutBy > 1 && g.area > neck * 1.5) for (const k of g.cells) S.lab[k] = SCRAP;
    }

    const G = S.groups((k) => S.lab[k]);
    const bySrc = new Map<number, typeof G.list>();
    for (const g of G.list) (bySrc.get(g.l) ?? bySrc.set(g.l, []).get(g.l)!).push(g);
    const next = S.lab.slice();
    for (const [l, list] of bySrc) {
      const r = A.rooms[l], want = this.wantOf(r), changed = lost[l] >= 0.5 || list.length > 1;
      list.sort((m, n) => n.area - m.area);
      const lit = this.litFirst(r, list, want ? 8 : 10);
      let lead = true;
      for (const g of list) {
        const share = g.area / all[l];
        let room: InteriorRoom | null = r.src, kind = r.kind;
        if (this.C.left && this.C.twins.has(r.src.id) && !core(kind) && kind !== 'corridor') room = null;
        else if (changed) {
          const narrowest = Math.min(1.4, 0.85 * Math.min(rw(r.inner), rd(r.inner)));
          const twin = this.C.twins.has(r.src.id), thick = g.area >= 2.5 ? S.widest(g.cells) : 0;
          const fits = (wide: number) => thick >= this.widths.need(l, wide);
          if (isCirculation(kind)) { if (g.area < 5 || (thick < narrowest && !this.walkable(g.cells, g.area))) room = null; }
          else if (core(kind)) { if (kind === 'elevator' && lead && this.keptLift(r) && g.area >= 2.5 && thick >= 1.4) room = r.src; else if (share < 0.7 || thick < 1.8 || g.area < 5 || (kind === 'stairs' && this.replaced(l))) room = null; }
          else if (kind === 'reserved') room = null;
          else if (spare(r) && !GRAND.has(kind) && r.src.kind !== 'stage' && r.src.kind !== 'pool') { if (g.area < 5 || thick < 1.6) room = null; }
          else {
            const least = want ? 8 : wet(kind) || SERVICE.has(kind) ? 6 : 10, narrow = want || wet(kind) || SERVICE.has(kind) ? 1.9 : 2.5;
            if (g.area < least || (!fits(narrow) && g.area < 60)) room = null;
            else if (!want && twin && share < 0.5 && (g.area < 80 || thick < 5)) room = null;
            else if (!want && share < 0.3 && g.area < 30) room = null;
            else if (!want && (GRAND.has(kind) || r.src.kind === 'stage' || r.src.kind === 'pool') && share < 0.5) {
              if (g.area < 25 || g.area > 150 || !fits(3.5) || kind === 'stands' || kind === 'garage' || r.src.kind === 'stage' || r.src.kind === 'pool') room = null;
              else { kind = 'lounge'; room = this.plain(r, kind); }
            }
          }
          if (room && !lead) {
            if (isCirculation(kind)) room = { ...room, id: this.uid(`${r.src.id}-b`) };
            else if (g.area < 14 || !fits(2.8) || core(kind)) room = null;
            else { kind = SERVICE.has(kind) || wet(kind) || owner(r.src) ? (g.area < 20 ? 'storage' : 'lounge') : g.area < 45 ? (r.src.name ? 'meeting' : kind) : r.src.name ? 'lounge' : kind; if (sleeps(kind) && lit && !lit.has(g)) kind = 'storage'; room = { ...this.plain(r, kind, true), id: this.uid(`${r.src.id}-b`) }; }
          }
        }
        if (!room) { for (const k of g.cells) next[k] = SCRAP; continue; }
        const id = this.lots.push({ r: room, kind, src: r, share, changed, want: lead ? want : 0, cells: g.cells, area: g.area }) - 1;
        lead = false;
        for (const k of g.cells) next[k] = id;
      }
    }
    S.lab = next;
    for (const g of this.C.gates) if (g.at) this.footing(g);
    this.openCaps();
    if (this.coreLands.length) this.landCores();
    if (this.walks.length) this.landWalks();
    this.rehouse();
    this.keepDoors();
  }

  private panes: Set<number> | null = null;
  pane(k: number) {
    if (!this.panes) {
      this.panes = new Set();
      for (const d of this.A.windows) {
        if (d.b >= 0) continue;
        const o = this.S.at(d.at[0] - d.n[0] * 0.5, d.at[1] - d.n[1] * 0.5);
        if (o >= 0 && (this.S.was[o] >= 0 || this.coreCells.has(o))) continue;
        for (const t of [0.3, 0.5, 0.8]) {
          const m = this.S.at(d.at[0] + d.n[0] * t, d.at[1] + d.n[1] * t);
          if (m >= 0 && this.S.was[m] === d.a) { this.panes.add(m); break; }
        }
      }
    }
    return this.panes.has(k);
  }

  litFirst<T extends { cells: number[]; area: number }>(r: PRoom, list: T[], least: number) {
    if (!this.walks.length || !(sleeps(r.kind) || r.kind === 'apartment') || !r.windows.some((d) => d.b < 0)) return null;
    const lit = new Set(list.filter((g) => g.cells.some((k) => this.pane(k))));
    if (list.length < 2 || lit.has(list[0])) return lit;
    const i = list.findIndex((g) => { if (!lit.has(g) || g.area < least) return false; const q = this.S.inner(g.cells); return Math.min(rw(q), rd(q)) >= 2.5; });
    if (i > 0) list.unshift(...list.splice(i, 1));
    return lit;
  }

  relight() {
    if (!this.walks.length) return;
    const S = this.S, lit = (l: number) => this.lots[l].cells.some((k) => this.pane(k));
    const held = new Set(this.entries.filter((e) => e.named).map((e) => e.lot));
    for (const l of this.live()) {
      const q = this.lots[l];
      if (!sleeps(q.kind) || !q.changed || !q.src?.windows.some((d) => d.b < 0) || lit(l) || q.want || held.has(l)) continue;
      const c = rCenter(S.box(q.cells));
      const to = this.live().filter((m) => {
        const o = this.lots[m];
        if (m === l || !SWAPS.has(o.kind) || o.want || held.has(m) || owner(o.r) !== owner(q.r) || o.area < 8 || o.area > Math.max(20, q.area * 1.5) || !lit(m)) return false;
        const k = S.inner(o.cells);
        return Math.min(rw(k), rd(k)) >= 2.3;
      }).sort((m, n) => this.near(m, c).d - this.near(n, c).d)[0];
      if (to === undefined) continue;
      const o = this.lots[to], strip = (x: InteriorRoom): InteriorRoom => ({ ...x, furniture: undefined });
      [q.r, o.r, q.kind, o.kind] = [strip(o.r), strip(q.r), o.kind, q.kind];
      q.changed = o.changed = true;
    }
  }

  rehouse() {
    const { S, A, C } = this, host = `${C.L.name ?? ''} ${C.b.name ?? ''}`;
    this.wants.forEach((W, n) => {
      const h = C.hops[n];
      if (h.twin || h.climbs || W.way || W.core) return;
      if (this.lots.some((q) => q.cells.length && answers(W, q.r, q.kind) === 2)) return;
      const lost = A.rooms.find((r) => answers(W, r.src, r.kind) === 2 && !C.twins.has(r.src.id) && !C.copied?.has(r.src.id) && !isCirculation(r.kind) && !core(r.kind) && r.area < 120);
      if (!lost) return;
      const at = this.local(h.at), near = this.live().filter((l) => (this.admits(l) || this.lots[l].kind === lost.kind) && !this.lots[l].walk).map((l) => ({ l, ...this.near(l, at) })).sort((m, q) => m.d - q.d)[0];
      if (!near || near.d > 4) return;
      const under = h.exact ? S.at(at[0], at[1]) : -1;
      if (under >= 0 && S.lab[under] >= 0 && S.lab[under] !== near.l) return;
      const l0 = near.l, q = this.lots[l0], size = Math.min(lost.area, 30);
      if (this.hall(near.l) || core(q.kind) || q.area < size * 2 || this.toll(near.l) === Infinity || q.src?.faces || owner(q.r)) return;
      if (!clashes(h.label, q.r.name) && q.kind !== lost.kind && !q.want) return;
      const c = S.pt(near.k), side = Math.sqrt(size), box = S.box(q.cells);
      const snap = (v: number, lo: number, hi: number) => { const t = clamp(v - side / 2, lo, Math.max(lo, hi - side)); return t - lo < 2.5 ? lo : hi - t - side < 2.5 ? Math.max(lo, hi - side) : t; };
      const x0 = snap(c[0], box.x0, box.x1), z0 = snap(c[1], box.z0, box.z1);
      let cells: number[] = [];
      S.each({ x0, z0, x1: x0 + side, z1: z0 + side }, (k) => { if (S.lab[k] === l0) cells.push(k); });
      if (h.exact) cells = this.around(near.k, l0, x0, z0, side, n);
      if (S.sum(cells) < 7) return;
      if (h.exact && near.d > 0.5) this.rehoused.add(h);
      const id = this.lots.push({ r: { ...lost.src, id: this.uid(`${lost.src.id}-r`), furniture: undefined }, kind: lost.kind, src: lost, share: 1, changed: true, want: 2, cells, area: S.sum(cells) }) - 1;
      for (const k of cells) S.lab[k] = id;
      if (h.exact) this.restored.push([id, l0]);
      q.changed = true;
      this.refresh();
    });
  }

  around(k: number, l: number, x0: number, z0: number, side: number, n: number) {
    const { S } = this, c = S.pt(k), others = this.C.hops.filter((h, m) => m !== n && h.exact).map((h) => this.local(h.at));
    let best: number[] = [], bs = -1;
    for (const w of [side, side * 0.8, side * 0.65]) {
      const tries: [number, number][] = w === side ? [[x0, z0]] : [];
      for (const u of [0.5, 0.2, 0.8]) for (const v of [0.5, 0.2, 0.8]) tries.push([c[0] - w * u, c[1] - w * v]);
      for (const [x, z] of tries) {
        const inside = (m: number) => S.lab[m] === l && S.cx(m) >= x && S.cx(m) <= x + w && S.cz(m) >= z && S.cz(m) <= z + w;
        const cells = S.groups((m) => (inside(m) ? 0 : -1), undefined, [k]).list[0]?.cells ?? [], set = new Set(cells);
        if (!set.has(k) || others.some((p) => cells.some((m) => gap(S.pt(m), p) < 1.5))) continue;
        if (![0, 1, 2, 3].every((e) => { for (let m = k; S.lab[m] === l; m += S.N[e]) { if (!set.has(m)) return false; if (gap(S.pt(m), c) > 0.8) return true; } return true; })) continue;
        const rest = this.lots[l].cells.filter((m) => !set.has(m));
        if (S.groups((m) => (S.lab[m] === l && !set.has(m) ? 0 : -1), undefined, rest).list.filter((g) => g.area > 1).length !== 1) continue;
        if (x === x0 && z === z0) return cells;
        const a = S.sum(cells);
        if (a > bs) { bs = a; best = cells; }
      }
      if (bs >= 7) return best;
    }
    return best;
  }

  walkable(cells: number[], area: number) {
    const S = this.S;
    let good = 0;
    for (const k of cells) {
      const w = Math.min(S.run(k, 0, 2), S.run(k, 2, 2));
      if (w >= 1.2 || (w >= 0.9 && w >= Math.min(S.run(k, 0, 2, S.was), S.run(k, 2, 2, S.was)) - 0.1)) good += S.size[k];
    }
    return area >= 8 && good >= area * 0.7;
  }

  square(lost: Float64Array, all: Float64Array) {
    const S = this.S, cells = new Map<number, number[]>();
    for (let k = 0; k < S.n; k++) { const l = S.was[k]; if (l >= 0 && lost[l] >= 0.5 && lost[l] < all[l] - 8) (cells.get(l) ?? cells.set(l, []).get(l)!).push(k); }
    for (const [l, ks] of cells) {
      const r = this.A.rooms[l];
      if (isCirculation(r.kind) || (this.C.left && !this.C.twins.has(r.src.id))) continue;
      const off = ks.filter((k) => S.lab[k] === TAKEN), on = ks.filter((k) => S.lab[k] === l);
      if (!off.length || !on.length) continue;
      const T = S.box(off), R = S.box(ks), left = all[l] - lost[l], most = Math.min(left * 0.15, 4 + lost[l] * 0.25);
      const within = (q: Rect, k: number) => S.cx(k) > q.x0 && S.cx(k) < q.x1 && S.cz(k) > q.z0 && S.cz(k) < q.z1;
      const tries: Rect[] = [{ ...R, x1: T.x1 }, { ...R, x0: T.x0 }, { ...R, z1: T.z1 }, { ...R, z0: T.z0 }, T];
      let best: number[] | null = null;
      for (const q of tries) {
        const extra = on.filter((k) => within(q, k)), a = S.sum(extra);
        if (a <= most && (!best || a < S.sum(best)) && !(this.walks.length && (sleeps(r.kind) || r.kind === 'apartment') && extra.some((k) => this.pane(k)) && !on.some((k) => this.pane(k) && !within(q, k)))) best = extra;
        if (best && q !== T) break;
      }
      if (best?.some((k) => this.held0.has(k) || this.byLanding(k) || this.C.gates.some((g) => g.at && gap(g.at, S.pt(k)) < 4))) continue;
      if (best) for (const k of best) { S.lab[k] = TAKEN; lost[l] += S.size[k]; }
    }
  }

  footing(g: Gate) {
    const S = this.S, at = g.at!, k = S.at(at[0], at[1]), door = this.local(g.e.at);
    if (k < 0) return;
    if (g.borrow) return this.vestibule(g, k);
    if (S.lab[k] >= 0 && this.admits(S.lab[k])) return;
    const around = (c: XZ, h: number): Rect => ({ x0: c[0] - h, z0: c[1] - h, x1: c[0] + h, z1: c[1] + h });
    let other = false;
    S.each(around(door, 6), (m) => { const l = S.lab[m]; if (!other && l >= 0 && this.admits(l) && this.lots[l].area >= 10 && !NO_WALK_IN.has(this.lots[l].kind) && gap(S.pt(m), door) < 6 && S.deep(m, 0, 1) >= 1 && S.deep(m, 1, 1) >= 1 && S.deep(m, 2, 1) >= 1 && S.deep(m, 3, 1) >= 1) other = true; });
    if (other) return;
    S.each(around(at, 4.5), (m) => { if (S.lab[m] === TAKEN && this.raw[m] >= 0) S.lab[m] = SCRAP; });
    const spare = (m: number) => { const l = S.lab[m]; return l === SCRAP || (l >= 0 && !this.admits(l) && SERVICE.has(this.lots[l].kind)); };
    let from = k;
    if (S.lab[k] !== SCRAP) { let bd = 3; from = -1; S.each(around(at, 3), (m) => { const d = gap(S.pt(m), at); if (spare(m) && d < bd) { bd = d; from = m; } }); }
    if (from < 0) return;
    const c = S.pt(from);
    const grab = (h: number, ok: (m: number) => boolean) => S.groups((m) => (ok(m) && Math.abs(S.cx(m) - c[0]) < h && Math.abs(S.cz(m) - c[1]) < h ? 0 : -1), (l) => l === 0, [from]).list[0]?.cells ?? [];
    let cells = grab(4.5, (m) => S.lab[m] === SCRAP);
    if (S.sum(cells) < 12) cells = grab(3, spare);
    if (S.sum(cells) >= 9) this.hallOver(cells);
  }
  hallOver(cells: number[]) {
    const id = this.newHall();
    for (const m of cells) this.S.lab[m] = id;
    Object.assign(this.lots[id], { made: false, foot: true });
    this.refresh();
  }
  vestibule(g: Gate, k: number) {
    const S = this.S, at = g.at!, l = S.lab[k];
    if (l >= 0 && this.admits(l) && this.lots[l].area >= 10 && (g.exit || !NO_WALK_IN.has(this.lots[l].kind))) return;
    const d = g.exit?.door;
    let box: Rect = { x0: at[0] - 2, z0: at[1] - 2, x1: at[0] + 2, z1: at[1] + 2 };
    if (d && gap(d.at, at) < 5) {
      const pts: XZ[] = [[at[0] - 1.6, at[1] - 1.6], [at[0] + 1.6, at[1] + 1.6], [d.at[0] + d.n[1] * 2, d.at[1] + d.n[0] * 2], [d.at[0] - d.n[1] * 2, d.at[1] - d.n[0] * 2]];
      box = rectOf(pts);
      if (Math.abs(d.n[0]) > 0.9) { if (d.n[0] > 0) box.x0 = d.at[0]; else box.x1 = d.at[0]; }
      if (Math.abs(d.n[1]) > 0.9) { if (d.n[1] > 0) box.z0 = d.at[1]; else box.z1 = d.at[1]; }
    }
    const inside = (m: number) => S.was[m] >= 0 && !this.held0.has(m) && Math.abs(S.cx(m) - (box.x0 + box.x1) / 2) <= rw(box) / 2 && Math.abs(S.cz(m) - (box.z0 + box.z1) / 2) <= rd(box) / 2;
    const cells = S.groups((m) => (inside(m) ? 0 : -1), (v) => v === 0, [k]).list[0]?.cells ?? [];
    if (S.sum(cells) >= 6) this.hallOver(cells);
  }

  plain(r: PRoom, kind: Kind, keepLook = false): InteriorRoom {
    const o: InteriorRoom = { id: r.src.id, kind, polygon: r.src.polygon };
    if (this.C.generated) o.name = KINDS[kind].label;
    if (keepLook && kind === r.kind) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (r.src[key]) o[key] = r.src[key];
    return o;
  }

  refresh() {
    for (const q of this.lots) { q.cells = []; q.area = 0; }
    const { lab, size, n } = this.S, L = this.lots;
    for (let k = 0; k < n; k++) { const l = lab[k]; if (l >= 0) { const q = L[l]; q.cells.push(k); q.area += size[k]; } }
  }
  live() { return this.lots.map((_, i) => i).filter((i) => this.lots[i].cells.length > 0); }

  side(at: XZ, n: XZ, sg: number, reach = 0.5) {
    for (const d of [0.3, reach, Math.max(reach, 1)]) { const k = this.S.at(at[0] + n[0] * d * sg, at[1] + n[1] * d * sg); if (k < 0) break; const l = this.S.lab[k]; if (l >= 0) return l; if (l === TAKEN && d >= reach) break; }
    return -1;
  }
  keepDoors() {
    const R = this.A.rooms;
    for (const d of this.A.doors) {
      if (d.b < 0) continue;
      const a = this.side(d.at, d.n, 1, 0.5 + d.gap), b = this.side(d.at, d.n, -1, 0.5 + d.gap);
      if (a < 0 || b < 0 || a === b || this.lots[a].src !== R[d.a] || this.lots[b].src !== R[d.b]) continue;
      const h = Math.min(d.w / 2, 0.6) - 0.1;
      if ([-h, h].some((s) => { const p: XZ = [d.at[0] - d.n[1] * s, d.at[1] + d.n[0] * s]; return this.side(p, d.n, 1, 0.5 + d.gap) !== a || this.side(p, d.n, -1, 0.5 + d.gap) !== b; }) && d.kind !== 'open') continue;
      this.ways.push({ a, b, at: d.at, n: d.n, w: d.w, kind: d.kind === 'open' ? 'open' : 'door', h: d.h });
    }
  }

   
  parts(scrap: boolean) {
    const S = this.S, G = S.groups((k) => (S.lab[k] >= 0 || (scrap && S.lab[k] === SCRAP) ? 0 : -1));
    const of = new Map<number, number>(), lots: number[][] = G.list.map(() => []), area = G.list.map(() => 0);
    this.lots.forEach((q, l) => { if (q.cells.length) { const g = G.id[q.cells[0]]; of.set(l, g); lots[g].push(l); area[g] += q.area; } });
    return { G, of, lots, area };
  }
  near(l: number, p: XZ) {
    let best = -1, bd = Infinity;
    const { X, Z } = this.S, [x, z] = p;
    for (const k of this.lots[l].cells) { const u = X[k] - x, v = Z[k] - z, d = u * u + v * v; if (d < bd) { bd = d; best = k; } }
    return { k: best, d: Math.sqrt(bd) };
  }
  worth(ls: number[]) { return ls.reduce((s, l) => { const q = this.lots[l]; return s + (core(q.kind) || SERVICE.has(q.kind) || wet(q.kind) ? 0 : this.hall(l) ? q.area * 0.3 : q.area) + (q.want ? 60 : 0) + (q.r.tenant ? 40 : 0); }, 0); }

  keptLift(r: PRoom) { return r.kind === 'elevator' && !!this.C.lifts?.some((at) => { const p = this.local(at); return inPoly(r.poly, p[0], p[1]); }); }
  linkLot(l: PLink) {
    const k = this.S.at(l.at[0], l.at[1]);
    if (k >= 0 && this.S.lab[k] >= 0) return this.S.lab[k];
    const s = this.S.at(l.spot[0], l.spot[1]);
    return s >= 0 && this.S.lab[s] >= 0 && gap(l.at, l.spot) < 4 ? this.S.lab[s] : -1;
  }

  choose(): boolean {
    const { C, A } = this, P = this.parts(false), served = new Set<number>();
    const take = (e: Entry) => { this.entries.push(e); served.add(P.of.get(e.lot)!); };
    const live = this.live();
    if (!live.length) return false;

    for (const q of this.walks) take({ at: this.local(q.w.stand), lot: q.lot });
    for (const q of this.coreLands) if (q.lot >= 0) take({ at: q.stand, lot: q.lot });
    for (const q of this.caps) take({ at: q.stand, lot: q.lot });
    for (const g of C.gates) {
      if (g.behind) {
        if (!g.at) continue;
        const k = this.S.at(g.at[0], g.at[1]), door = this.local(g.e.at);
        let lot = k >= 0 ? this.S.lab[k] : -1, at = g.at, x = g.exit;
        if (lot < 0 || !this.admits(lot)) {
          const c = live.filter((l) => this.admits(l) && this.lots[l].area >= 9).map((l) => ({ l, ...this.near(l, door) })).filter((q) => q.d < 8).sort((m, n) => m.d - n.d)[0];
          lot = c?.l ?? -1; x = undefined;
          if (c) at = this.S.pt(c.k);
        }
        if (lot >= 0) take({ at, lot, gate: g, exit: x });
        continue;
      }
      const at = this.local(g.e.at), x = this.exitFor(g.e);
      let lot = x ? this.side(x.door.at, x.door.n, 1) : -1;
      if (lot >= 0) { take({ at: [x!.door.at[0] + x!.door.n[0] * 1.5, x!.door.at[1] + x!.door.n[1] * 1.5], lot, gate: g, exit: x }); continue; }
      {
        const c = live.filter((l) => !core(this.lots[l].kind) && !wet(this.lots[l].kind)).map((l) => ({ l, ...this.near(l, at) })).sort((m, n) => m.d + (this.hall(m.l) ? -4 : 0) - n.d - (this.hall(n.l) ? -4 : 0))[0];
        if (c) take({ at: this.S.pt(c.k), lot: c.l, gate: g });
      }
    }
    if (C.left) {
      const open = live.filter((l) => !core(this.lots[l].kind) && !this.lots[l].walk && this.lots[l].kind !== 'reserved');
      C.hops.forEach((h, n) => {
        const at = this.local(h.at), label = h.label.toLowerCase();
        const score = (l: number, dist: number) => dist - (answers(this.wants[n], this.lots[l].r, this.lots[l].kind) || label.includes(KINDS[this.lots[l].kind].label.toLowerCase()) ? 6 : 0);
        const q = open.map((l) => ({ l, ...this.near(l, at) })).sort((m, v) => score(m.l, m.d) - score(v.l, v.d))[0];
        if (q) { take({ at: this.S.pt(q.k), lot: q.l, hop: h, named: true }); this.spared.add(q.l); }
      });
    }
    C.hops.forEach((h, n) => {
      if (C.left && this.entries.some((e) => e.hop === h)) return;
      const at = this.local(h.at), W = this.wants[n];
      let best: { l: number; k: number; s: number; hit: number } | undefined;
      const byPlace = h.exact || !!h.twin || !live.some((l) => answers(W, this.lots[l].r, this.lots[l].kind) === 2 && this.near(l, at).d <= 45);
      for (const l of live) {
        const q = this.lots[l], g = P.of.get(l)!, { k, d } = this.near(l, at);
        if (q.walk) continue;
        const said = answers(W, q.r, q.kind), hit = h.exact ? (d < (this.rehoused.has(h) ? 5 : 1) ? said : 0) : byPlace ? (d < TWIN_REACH ? said : 0) : said;
        if (d > (hit === 2 && !h.exact ? 45 : 28)) continue;
        const size = this.worth(P.lots[g]);
        if (size < 12 && !hit && !served.has(g)) continue;
        const lean = (hit === 2 ? (h.exact ? -10 : h.twin ? -8 : -40) : hit ? -4 : this.hall(l) ? 0 : core(q.kind) ? (h.climbs || W.core ? -2 : 12) : isBackstage(q.kind) ? 12 : h.exact ? 1 : 5) + (!h.exact && clashes(h.label, q.r.name) ? 30 : 0);
        const s = d + lean - Math.min(h.exact ? 1 : 8, Math.sqrt(size) / 3) - (served.has(g) ? 2 : 0);
        if (!best || s < best.s) best = { l, k, s, hit };
      }
      if (best && !h.exact && !h.twin && best.hit < 2 && !h.climbs) {
        const g = this.largerPart(P, at, P.of.get(best.l)!, served);
        if (g >= 0) {
          const q = P.lots[g].filter((l) => !this.lots[l].walk).map((l) => {
            const { k, d } = this.near(l, at), said = answers(W, this.lots[l].r, this.lots[l].kind);
            return { l, k, hit: said, s: d + (said ? -4 : this.hall(l) ? 0 : core(this.lots[l].kind) ? 12 : isBackstage(this.lots[l].kind) ? 12 : 5) + (clashes(h.label, this.lots[l].r.name) ? 30 : 0) };
          }).sort((m, n) => m.s - n.s)[0];
          if (q) best = q;
        }
      }
      if (best) take({ at: this.S.pt(best.k), lot: best.l, hop: h, named: (best.hit === 2 || h.exact) && gap(this.S.pt(best.k), at) < 8 });
    });
    for (const c of C.crossings) {
      const at = this.local(c), q = live.map((l) => ({ l, ...this.near(l, at) })).sort((m, n) => m.d - n.d)[0];
      if (q && q.d < 15) take({ at: this.S.pt(q.k), lot: q.l });
    }
    const order = P.lots.map((_, g) => g).sort((m, n) => this.worth(P.lots[n]) - this.worth(P.lots[m]));
    const few = !C.hops.length;
    for (const g of order) {
      if (served.has(g)) continue;
      const rooms = P.lots[g].reduce((t, l) => t + (this.hall(l) || core(this.lots[l].kind) || SERVICE.has(this.lots[l].kind) || wet(this.lots[l].kind) ? 0 : this.lots[l].area), 0);
      if (rooms < (few ? 40 : 200)) continue;
      const l = A.links.find((q) => (!C.home || q[C.home]) && P.of.get(this.linkLot(q)) === g);
      if (l) { take({ at: l.spot, lot: this.linkLot(l), link: l }); continue; }
      const far = C.home === 'up' ? 'down' : 'up';
      const over = C.home && C.beyond ? A.links.find((q) => q.kind === 'elevator' && q[far] && overKept(this.f, this.world(q.at)) && P.of.get(this.linkLot(q)) === g && this.lots[this.linkLot(q)]?.kind === 'elevator') : undefined;
      if (over) { take({ at: over.spot, lot: this.linkLot(over), link: over, over: true }); continue; }
      const lost = few && !served.size ? A.links.find((q) => (!C.home || q[C.home]) && P.lots[g].some((m) => this.near(m, q.at).d < 12)) : undefined;
      if (lost) { const c = P.lots[g].map((m) => ({ m, ...this.near(m, lost.at) })).sort((u, v) => u.d - v.d)[0]; take({ at: this.S.pt(c.k), lot: c.m, link: lost }); }
    }
    for (const q of [...this.walks, ...this.coreLands.filter((c) => c.lot >= 0)]) {
      const g = P.of.get(q.lot)!;
      if (this.worth(P.lots[g]) < 40 && order[0] !== g) this.bridge([q.lot], (l) => P.of.get(l) === order[0]);
    }
    if (!served.size) {
      if (C.hops.length && !C.gates.length) {
        const h = C.hops[0], at = this.local(h.at), g = order[0];
        if (this.worth(P.lots[g]) >= 15) { const q = P.lots[g].map((l) => ({ l, ...this.near(l, at) })).sort((m, n) => m.d - n.d)[0]; take({ at: this.S.pt(q.k), lot: q.l, hop: h }); }
      } else if (!C.hops.length && !C.gates.length && this.worth(P.lots[order[0]]) >= 60) {
        const l = P.lots[order[0]].slice().sort((m, n) => +this.hall(n) - +this.hall(m) || this.lots[n].area - this.lots[m].area)[0];
        take({ at: rCenter(this.S.inner(this.lots[l].cells)), lot: l });
      }
    }
    if (!served.size) return false;
    for (const g of order) {
      if (served.has(g) || (!C.left && this.worth(P.lots[g]) < 40)) continue;
      if (this.bridge(P.lots[g], (l) => served.has(P.of.get(l)!))) { served.add(g); }
    }
    for (const at of C.lifts ?? []) {
      const l = A.links.find((q) => q.kind === 'elevator' && gap(this.world(q.at), at) < 2.5), lot = l ? this.linkLot(l) : -1;
      if (!l || lot < 0 || served.has(P.of.get(lot)!)) continue;
      const g = P.of.get(lot)!;
      if (this.bridge(P.lots[g], (q) => served.has(P.of.get(q)!))) { served.add(g); continue; }
      if (P.lots[g].some((q) => this.hall(q)) && P.area[g] >= 8) take({ at: l.spot, lot, link: l });
    }
    noteCutOff(this, P, served);
    this.lots.forEach((q, l) => { if (q.cells.length && !served.has(P.of.get(l)!)) { for (const k of q.cells) this.S.lab[k] = TAKEN; q.cells = []; q.area = 0; } });
    this.ways = this.ways.filter((w) => this.lots[w.a].cells.length && this.lots[w.b].cells.length);
    return true;
  }

  largerPart(P: ReturnType<FloorFit['parts']>, at: XZ, g: number, served: Set<number>) {
    const rooms = (n: number) => P.lots[n].filter((l) => !core(this.lots[l].kind) && this.lots[l].kind !== 'reserved');
    const off = (n: number) => Math.min(...rooms(n).map((l) => this.near(l, at).d));
    const had = rooms(g).length, near = off(g);
    let best = -1, most = had;
    P.lots.forEach((_, n) => {
      if (n === g || served.has(n) || !P.lots[n].length) return;
      const count = rooms(n).length;
      if (count <= most || count < had * 1.5 || P.area[n] <= P.area[g] || off(n) > Math.min(near, 3)) return;
      if (this.A.links.some((l) => (!this.C.home || l[this.C.home]) && P.of.get(this.linkLot(l)) === n) && rooms(n).reduce((t, l) => t + (this.hall(l) || SERVICE.has(this.lots[l].kind) || wet(this.lots[l].kind) ? 0 : this.lots[l].area), 0) >= 200) return;
      best = n; most = count;
    });
    return best;
  }

  admits(l: number) { const q = this.lots[l]; return !isBackstage(q.kind) && !SHUT_IN.has(q.kind) && q.r.kind !== 'stage'; }
  exitFor(e: Entrance): Exit | undefined {
    const off = (x: Exit) => Math.min(...[x.out, ...(x.also ?? [])].map((d) => gap(d.at, e.at)));
    return this.A.exits.reduce<Exit | undefined>((m, x) => (!m || off(x) < off(m) ? x : m), undefined);
  }

  newHall(): number {
    const like = this.A.rooms.filter((r) => r.kind === 'corridor' && !r.src.unit && !r.src.tenant).sort((m, n) => n.area - m.area)[0] ?? this.A.rooms.filter((r) => isCirculation(r.kind) && !r.src.unit).sort((m, n) => n.area - m.area)[0];
    const r: InteriorRoom = { id: this.uid('passage'), kind: 'corridor', polygon: [] };
    if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like.src[key]) r[key] = like.src[key];
    return this.lots.push({ r, kind: 'corridor', src: null, share: 1, changed: true, want: 0, cells: [], area: 0, made: true }) - 1;
  }

  bridge(ls: number[], goal: (l: number) => boolean) {
    const S = this.S, mine = new Set(ls), from: number[] = [];
    for (const l of ls) for (const k of this.lots[l].cells) for (const o of S.N) if (S.lab[k + o] === SCRAP) from.push(k + o);
    if (!from.length) return false;
    const D = clearances(S, (k) => S.lab[k] === SCRAP || S.lab[k] >= 0, 4);
    const path = search(S, from, { cost: (k) => (S.lab[k] === SCRAP && D[0][k] + D[1][k] >= 1.6 && D[2][k] + D[3][k] >= 1.6 ? 1 : Infinity), goal: (k) => (S.N.some((o) => S.lab[k + o] >= 0 && !mine.has(S.lab[k + o]) && goal(S.lab[k + o])) ? 0 : Infinity), limit: 60, turn: 4 });
    if (!path) return false;
    const id = this.newHall();
    for (const r of path.cells.length > 1 ? bands(S, path.cells, D) : [S.rect(path.cells[0])]) S.each(r, (k) => { if (S.lab[k] === SCRAP) S.lab[k] = id; });
    for (const k of path.cells) S.lab[k] = id;
    this.refresh();
    return true;
  }

   
  toll(l: number) {
    if (l === SCRAP) return 0.6;
    if (l < 0) return Infinity;
    const q = this.lots[l];
    if (q.walk) return Infinity;
    if (this.hall(l)) return 0.3;
    if (this.common(l)) return 0.8;
    if (core(q.kind) || wet(q.kind) || q.r.unit || q.r.kind === 'stage' || q.src?.faces || this.spared.has(l)) return Infinity;
    return 3 + (q.want === 2 ? 4 : q.want ? 1.5 : 0) + (q.r.tenant ? 3 : 0) + (GRAND.has(q.kind) ? 4 : 0) + (q.area < 25 ? 3 : 0) + (SERVICE.has(q.kind) ? 1 : 0);
  }

  settled(): Set<number> {
    const ok = new Set<number>(), todo: number[] = [];
    const adj = new Map<number, number[]>();
    const tie = (a: number, b: number) => (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    for (const w of this.ways) { tie(w.a, w.b); tie(w.b, w.a); }
    for (const l of this.live()) if (this.common(l)) { ok.add(l); todo.push(l); }
    for (const l of todo) for (const m of adj.get(l) ?? []) if (!ok.has(m)) {
      const q = this.lots[m];
      if (!this.common(l) && this.hadHall(q)) continue;
      ok.add(m); todo.push(m);
    }
    return ok;
  }
  hadHall(q: Lot) { return !!q.src && q.src.doors.some((d) => { const o = this.A.rooms[d.a === q.src!.i ? d.b : d.a]; return !!o && isCirculation(o.kind); }); }

  passages() {
    this.joinHalls();
    for (const e of this.entries) {
      const q = this.lots[e.lot];
      if (e.hop && !this.common(e.lot) && q.area < 250 && answers(promise(e.hop.label, `${this.C.L.name ?? ''} ${this.C.b.name ?? ''}`), q.r, q.kind) === 2 && (!e.hop.twin || e.named)) this.spared.add(e.lot);
    }
    if (this.C.left) return;
    const P = this.parts(true), all = this.S.seams(() => true);
    if (!this.C.loose) {
      const room = (l: number) => !this.common(l) && !core(this.lots[l].kind) && !this.lots[l].walk && this.lots[l].kind !== 'reserved';
      const rides = this.A.links.filter((l) => l.up || l.down).map((l) => this.linkLot(l)).filter((l) => l >= 0 && core(this.lots[l].kind));
      const ways = [...this.entries.map((e) => ({ lot: e.lot, leave: !!e.hop && !e.hop.climbs })), ...rides.map((lot) => ({ lot, leave: false }))];
      this.own = ownRooms(ways, [...this.ways, ...this.S.seams(() => true, 0).filter((q) => q.len >= 1)], room);
      for (const l of this.own) if (this.guard.has(l)) this.spared.add(l);
      this.beforeLay = this.S.lab.slice();
    }
    P.lots.forEach((ls, g) => {
      if (ls.length < 2) return;
      const mine = this.entries.filter((e) => P.of.get(e.lot) === g);
      this.lay(ls, mine, (k) => P.G.id[k] === g, P.G.list[g].cells, all.filter((s) => P.of.get(s.a) === g && P.of.get(s.b) === g));
    });
    this.refresh();
    if (this.guard.size) this.bridgeOwn(P);
  }

  layKeeping() {
    const { S } = this, lab = S.lab.slice(), lots = this.lots.map((q) => ({ ...q, cells: q.cells.slice() })), ways = this.ways.slice(), ids = new Set(this.ids);
    this.reroute();
    for (;;) {
      const lost = [...this.own].filter((l) => !this.guard.has(l) && (!this.lots[l].cells.length || this.lots[l].area < lots[l].area * 0.5));
      if (!lost.length) return;
      S.lab.set(lab);
      this.lots = lots.map((q) => ({ ...q, cells: q.cells.slice() }));
      this.ways = ways.slice();
      this.ids = new Set(ids);
      this.spared.clear();
      for (const l of lost) this.guard.add(l);
      this.reroute();
    }
  }

  bridgeOwn(was: ReturnType<FloorFit['parts']>) {
    const P = this.parts(false), served = new Set(this.entries.map((e) => P.of.get(e.lot)).filter((g) => g !== undefined));
    const groups = new Set([...this.guard].map((l) => was.of.get(l)));
    for (const [g, ls] of P.lots.entries()) {
      if (served.has(g) || !ls.length || !groups.has(was.of.get(ls[0]))) continue;
      if (this.bridge(ls, (l) => served.has(P.of.get(l)!))) served.add(g);
    }
  }
  joinHalls() {
    for (const s of this.S.seams((a, b) => this.hall(a) && this.hall(b), 0.8)) if (s.len >= 1.2 && !this.ways.some((w) => (w.a === s.a && w.b === s.b) || (w.a === s.b && w.b === s.a))) this.ways.push(this.door(s));
  }
  door(s: Seam, near?: XZ): Way {
    const A = this.lots[s.a], B = this.lots[s.b], both = this.hall(s.a) && this.hall(s.b);
    const inner = this.hall(s.a) ? B : A, def = KINDS[inner.kind];
    const open = both || (!!def.open && (this.hall(s.a) || this.hall(s.b)));
    const w = both ? s.len : Math.min(s.len - 0.2, open ? clamp(s.len * 0.5, 1.6, 4) : Math.max(1.3, def.door ?? 1.3));
    const m = both ? s.len / 2 : Math.min(s.len / 2, w / 2 + 0.4);
    const t = clamp(near ? segDist(near[0], near[1], s.p, s.q).t * s.len : s.len / 2, m, s.len - m);
    return { a: s.a, b: s.b, at: [s.p[0] + ((s.q[0] - s.p[0]) * t) / s.len, s.p[1] + ((s.q[1] - s.p[1]) * t) / s.len], n: s.n, w, kind: open ? 'open' : 'door' };
  }

  private sparing = false;
  private arounds: ReadonlySet<number> = new Set();
  private cutBy = new Set<number>();

  reroute() {
    const { S } = this;
    const rooms = this.live().filter((l) => !this.common(l) && !this.lots[l].walk && !this.lots[l].foot);
    const before = new Map(rooms.map((l) => [l, this.lots[l].area]));
    const save = () => ({
      lab: S.lab.slice(), lots: this.lots.map((q) => ({ ...q, cells: q.cells.slice() })), ways: this.ways.map((w) => ({ ...w })), entries: this.entries.map((e) => ({ ...e })),
      ids: new Set(this.ids), spared: new Set(this.spared),
    });
    const load = (s: ReturnType<typeof save>) => {
      S.lab.set(s.lab);
      this.lots = s.lots.map((q) => ({ ...q, cells: q.cells.slice() })); this.ways = s.ways.map((w) => ({ ...w })); this.entries = s.entries.map((e) => ({ ...e }));
      this.ids = new Set(s.ids); this.spared = new Set(s.spared);
    };
    spareRooms({
      rooms, save, load, cut: (l) => this.cutBy.has(l) && !this.lots[l].cells.length,
      lay: (spare, around) => { this.sparing = spare; this.arounds = around; this.passages(); this.cutBy = new Set(rooms.filter((l) => this.lots[l].area < before.get(l)! - 0.5 || this.touched(l))); this.mend(); this.sparing = false; this.arounds = new Set(); },
      kept: () => {
        const now = save();
        this.tidy(); this.refresh(); this.fuse();
        const U = this.connect(), reached = new Set(this.entries.filter((e) => this.lots[e.lot]?.cells.length).map((e) => U.of(e.lot)));
        const kept = new Set(rooms.filter((l) => this.lots[l].cells.length && reached.has(U.of(l))));
        load(now);
        return kept;
      },
      nets: () => S.groups((k) => (S.lab[k] >= 0 && this.common(S.lab[k]) ? 0 : -1)).list.filter((g) => g.area > 2).length,
    });
  }

  taken(cells: readonly number[]) {
    const { S } = this, was = cells.map((k) => S.lab[k]), out = new Set<number>();
    for (const k of cells) if (S.lab[k] >= 0 && !this.common(S.lab[k])) S.lab[k] = SCRAP;
    for (const l of new Set(was)) {
      if (l < 0 || this.common(l) || this.lots[l].walk) continue;
      const q = this.lots[l], r = q.src ? Math.min(rw(q.src.inner), rd(q.src.inner)) : 9;
      if (!survives(S, l, q.cells, r, !!q.want)) out.add(l);
    }
    cells.forEach((k, i) => { S.lab[k] = was[i]; });
    return out;
  }

  yields(l: number) { return this.toll(l) < Infinity; }

  lay(ls: number[], mine: Entry[], inside: (k: number) => boolean, ground: number[], beside: Seam[]) {
    const S = this.S, set = new Set(ls), ok = this.settled(), sides = new Set<number>();
    for (const s of beside) if (s.len >= 1.6) { if (this.common(s.b)) sides.add(s.a); if (this.common(s.a)) sides.add(s.b); }
    const hallSide = (l: number) => sides.has(l);
    const needy = new Set(ls.filter((l) => !ok.has(l) && !hallSide(l) && !this.guard.has(l)));
    const H = new Sets();
    for (const w of this.ways) if (this.common(w.a) && this.common(w.b)) H.join(w.a, w.b);
    for (const s of beside) if (s.len >= 1.6 && this.common(s.a) && this.common(s.b)) H.join(s.a, s.b);
    const nets = new Map<number, number[]>();
    for (const l of ls) if (this.common(l)) (nets.get(H.of(l)) ?? nets.set(H.of(l), []).get(H.of(l))!).push(l);
    const host = `${this.C.L.name ?? ''} ${this.C.b.name ?? ''}`;
    const arrivals = mine.filter((e) => !e.link && set.has(e.lot));
    const named = (e: Entry) => !!e.hop && (!e.hop.twin || !!e.named) && answers(promise(e.hop.label, host), this.lots[e.lot].r, this.lots[e.lot].kind) === 2;
    const stray = arrivals.filter((e) => !this.common(e.lot) && !named(e) && !hallSide(e.lot) && !this.guard.has(e.lot));
    if (needy.size < 2 && nets.size < 2 && !(stray.length && (needy.size || nets.size) && ls.length > 2)) return;

    const id = this.newHall();
    const way = new Uint8Array(this.lots.length), price = new Float64Array(this.lots.length);
    const rate = () => { for (const l of ls) { way[l] = this.common(l) ? 1 : 0; price[l] = this.arounds.has(l) ? Infinity : this.toll(l); } };
    way[id] = 1; rate();
    const isWay = (l: number) => l >= 0 && way[l] === 1;
    const toll = (l: number) => (l >= 0 ? price[l] : l === SCRAP ? 0.6 : Infinity);
    const taken: number[] = [];
    const take = (k: number) => {
      const l = S.lab[k];
      if (inside(k) && !isWay(l) && toll(l) < Infinity) { S.lab[k] = id; taken.push(k); this.lots[id].cells.push(k); this.lots[id].area += S.size[k]; if (l >= 0) dirty.add(l); }
    };
    const dirty = new Set<number>();
    const settle = () => {
      for (const l of dirty) { const q = this.lots[l]; q.cells = q.cells.filter((k) => S.lab[k] === l); q.area = S.sum(q.cells); }
      dirty.clear(); rate();
    };

    for (const c of this.fronts(inside, needy, stray, isWay, S.box(ground), toll)) {
      const fresh = [...c.serves].filter((l) => needy.has(l));
      if (fresh.length + (c.joins ? 1 : 0) + (c.lands ? 1 : 0) < 2 || (!fresh.length && !c.lands)) continue;
      if (this.sparing && this.taken(c.cells.filter((k) => inside(k) && !isWay(S.lab[k]) && toll(S.lab[k]) < Infinity)).size) continue;
      for (const k of c.cells) take(k);
      for (const l of fresh) needy.delete(l);
    }
    settle();

    const free = (k: number) => isWay(S.lab[k]) || toll(S.lab[k]) < Infinity;
    const D = clearances(S, free, 6, ground);
    const cost = (k: number) => {
      if (!inside(k)) return Infinity;
      const l = S.lab[k];
      if (isWay(l)) return 0.25;
      const c = toll(l);
      if (c === Infinity) return c;
      const x = D[0][k] + D[1][k], z = D[2][k] + D[3][k];
      if (x < 1.7 || z < 1.7) return Infinity;
      const edge = Math.min(D[0][k], D[1][k], D[2][k], D[3][k]);
      return c + (edge < 0.8 && Math.min(x, z) > WIDE + 1.2 ? 8 : 0) + Math.max(0, Math.min(edge, 4) - 1.3) * 0.6;
    };
    const cross = (k: number, m: number) => { const a = S.lab[k], b = S.lab[m]; return a !== b && a >= 0 && b >= 0 && !isWay(a) && !isWay(b) ? 2 : 0; };
    const carve = (cells: number[]) => {
      let i = 0;
      while (i < cells.length) {
        while (i < cells.length && isWay(S.lab[cells[i]])) i++;
        let j = i;
        while (j < cells.length && !isWay(S.lab[cells[j]])) j++;
        const run = cells.slice(Math.max(0, i - 1), Math.min(cells.length, j + 1));
        if (j > i && run.length > 1) { for (const r of bands(S, run, D)) S.each(r, take); for (const k of run) take(k); }
        i = j;
      }
      settle();
    };
    const old = ls.filter((l) => way[l]).flatMap((l) => this.lots[l].cells);
    const networks = () => {
      const G = S.groups((k) => (inside(k) && isWay(S.lab[k]) ? 0 : -1), undefined, old.concat(taken));
      return G.list.sort((m, n) => n.area - m.area);
    };
    const spotIn = (e: Entry) => {
      let s0 = -1, bs = Infinity;
      S.each({ x0: e.at[0] - 4, z0: e.at[1] - 4, x1: e.at[0] + 4, z1: e.at[1] + 4 }, (c) => { const v = cost(c) * 1.5 + gap(S.pt(c), e.at); if (v < bs) { bs = v; s0 = c; } });
      return s0;
    };
    const dist = (cells: number[], p: XZ) => { let d = Infinity; for (let i = 0; i < cells.length; i += 2) { const u = S.X[cells[i]] - p[0], v = S.Z[cells[i]] - p[1]; d = Math.min(d, u * u + v * v); } return Math.sqrt(d); };
    let N = networks();
    for (const e of stray) {
      if (N.some((n) => dist(n.cells, e.at) < 7)) continue;
      const s0 = spotIn(e);
      if (s0 < 0) continue;
      const goal = N.length ? (k: number) => (isWay(S.lab[k]) ? 0 : Infinity) : null;
      if (!goal) continue;
      const p = search(S, [s0], { cost, cross, goal, limit: 110, turn: 10 });
      if (p) { carve(p.cells); N = networks(); }
    }
    for (let n = 0; n < 6 && N.length > 1; n++) {
      const main = new Uint8Array(S.n);
      for (const k of N[0].cells) main[k] = 1;
      const p = search(S, N.slice(1).flatMap((q) => q.cells), { cost, cross, goal: (k) => (main[k] ? 0 : Infinity), limit: 130, turn: 10 });
      if (!p) break;
      const before = N.length;
      carve(p.cells); N = networks();
      if (N.length >= before) break;
    }
    const served = (l: number) => {
      let len = 0;
      for (const k of this.lots[l].cells) { for (let e = 0; e < 4; e++) if (isWay(S.lab[k + S.N[e]])) len += S.across(k, e); if (len >= 1.8) return true; }
      return false;
    };
    const left = new Set([...needy].filter((l) => this.lots[l].cells.length && !served(l) && (this.hadHall(this.lots[l]) || !this.ways.some((w) => w.a === l || w.b === l))));
    if (left.size >= 2 || (left.size === 1 && N.length && this.lots[[...left][0]].want)) {
      let starts = N.flatMap((q) => q.cells);
      if (!starts.length) {
        const e = stray[0] ?? arrivals[0] ?? mine[0], s0 = e ? spotIn(e) : -1;
        if (s0 >= 0) starts = [s0];
      }
      const reach = new Uint8Array(S.n);
      for (let n = 0; n < 8 && left.size && starts.length; n++) {
        if (n) reach.fill(0);
        for (const l of left) for (const k of this.lots[l].cells) {
          if (this.lots[l].area > 35) {
            let lo = 9;
            for (let e = 0; e < 4 && lo >= 1.2; e++) lo = Math.min(lo, S.deep(k, e, 2.6));
            if (lo >= 1.2 && lo < 2.6) reach[k] = 1;
          }
          for (let e = 0; e < 4; e++) {
            if (S.lab[k + S.N[e]] === l) continue;
            let m = k + S.N[e], d = 0;
            while (d < 1.6 && inside(m) && S.lab[m] !== l) { if (d > 0.6) reach[m] = 1; d += S.along(m, e); m += S.N[e]; }
          }
        }
        const p = search(S, starts, { cost, cross, goal: (k) => (reach[k] && !isWay(S.lab[k]) ? 0 : Infinity), limit: 70, turn: 10 });
        if (!p) break;
        carve(p.cells);
        const end = S.pt(p.cells[p.cells.length - 1]);
        for (const l of [...left]) if (!this.lots[l].cells.length || served(l) || this.near(l, end).d < 2.2) left.delete(l);
        starts = old.concat(taken);
      }
    }
  }

  fronts(inside: (k: number) => boolean, needy: Set<number>, stray: Entry[], isWay: (l: number) => boolean, within: Rect, toll: (l: number) => number) {
    const S = this.S, out: { cells: number[]; serves: Set<number>; joins: boolean; lands: boolean; score: number }[] = [];
    for (let e = 0; e < 4; e++) {
      const ax = e < 2 ? 0 : 1, sg = e & 1 ? 1 : -1;
      const A = ax ? S.zs : S.xs, B = ax ? S.xs : S.zs, V = ax ? S.W : S.H, U = ax ? S.H : S.W;
      const K = (u: number, v: number) => (ax ? u * S.W + v : v * S.W + u);
      const face = (u: number) => (sg > 0 ? A[u] : A[u + 1]);
      const cols: number[][] = [];
      const k0 = S.at(within.x0 + 1e-3, within.z0 + 1e-3), k1 = S.at(within.x1 - 1e-3, within.z1 - 1e-3);
      const [ua, ub, va, vb] = ax ? [S.j(k0), S.j(k1), S.i(k0), S.i(k1)] : [S.i(k0), S.i(k1), S.j(k0), S.j(k1)];
      for (let v = 0; v < V; v++) {
        const c: number[] = [];
        if (v >= va && v <= vb) for (let u = ua; u <= ub; u++) { const k = K(u, v); if (S.lab[k + S.N[e]] === TAKEN && inside(k)) c.push(u); }
        cols.push(c);
      }
      const used = new Set<number>();
      for (let v0 = 0; v0 < V; v0++) for (const u0 of cols[v0]) {
        if (used.has(K(u0, v0))) continue;
        const run: [number, number][] = [[v0, u0]];
        used.add(K(u0, v0));
        let last = u0, lo = face(u0), hi = lo;
        for (let v = v0 + 1; v < V && B[v] - B[run[run.length - 1][0] + 1] < 1.5; v++) {
          const u = cols[v].filter((q) => !used.has(K(q, v)) && Math.max(hi, face(q)) - Math.min(lo, face(q)) <= 1.0).sort((m, n) => Math.abs(m - last) - Math.abs(n - last))[0];
          if (u === undefined) continue;
          used.add(K(u, v)); run.push([v, u]); last = u; lo = Math.min(lo, face(u)); hi = Math.max(hi, face(u));
        }
        if (B[run[run.length - 1][0] + 1] - B[v0] < 6) continue;
        const deep = sg > 0 ? hi : lo;
        for (const wide of this.sparing ? SPARE_FRONTS : FRONTS) {
          const inner = snap(A, deep + sg * wide);
          type Col = { v: number; cells: number[]; back: number };
          const good: (Col | null)[] = run.map(([v, u]) => {
            const cells: number[] = [];
            let q = u, d = 0;
            const mid = (t: number) => (A[t] + A[t + 1]) / 2;
            while (q > 0 && q < U - 1 && (inner - mid(q)) * sg > 0) {
              const k = K(q, v), l = S.lab[k];
              if (!inside(k) || !(isWay(l) || toll(l) < Infinity)) return null;
              cells.push(k); q += sg;
            }
            const back = S.lab[K(q, v)];
            while (q > 0 && q < U - 1 && inside(K(q, v)) && d < 6) { d += A[q + 1] - A[q]; q += sg; }
            const l0 = S.lab[K(u, v)];
            if (!isWay(l0) && l0 !== SCRAP && d < (wide < 2 ? 2.6 : 3) && !(back >= 0 && isWay(back))) return null;
            return { v, cells, back };
          });
          let made = false;
          for (let i = 0; i < good.length;) {
            if (!good[i]) { i++; continue; }
            let j = i;
            while (j + 1 < good.length && good[j + 1] && B[good[j + 1]!.v] - B[good[j]!.v + 1] < 0.6) j++;
            let seg = good.slice(i, j + 1) as Col[];
            i = j + 1;
            const useful = seg.map((c) => { const ls = [c.back, ...c.cells.map((k) => S.lab[k])]; const p = S.pt(c.cells[0] ?? K(0, c.v)); return ls.some((l) => needy.has(l) || isWay(l)) || stray.some((q) => gap(q.at, p) < 3); });
            const first = useful.indexOf(true), lastU = useful.lastIndexOf(true);
            if (first < 0) continue;
            const endAt = (n: number, d: number) => { const l = seg[n].back; let m = n; while (seg[m + d] && seg[m + d].back === l && Math.abs(B[seg[m].v] - B[seg[n].v]) < 3) m += d; return m; };
            const s0 = first === 0 ? 0 : endAt(first, -1), s1 = lastU === seg.length - 1 ? lastU : endAt(lastU, 1);
            seg = seg.slice(B[seg[s0].v] - B[seg[0].v] < 2.5 ? 0 : s0, B[seg[seg.length - 1].v] - B[seg[s1].v] < 2.5 ? seg.length : s1 + 1);
            const len = B[seg[seg.length - 1].v + 1] - B[seg[0].v];
            if (len < 5) continue;
            const cells = seg.flatMap((c) => c.cells), inBand = new Set(cells), touch = new Map<number, number>();
            for (const k of cells) for (let d = 0; d < 4; d++) { const m = k + S.N[d]; if (!inBand.has(m) && S.lab[m] >= 0 && inside(m)) touch.set(S.lab[m], (touch.get(S.lab[m]) ?? 0) + S.across(k, d)); }
            const serves = new Set([...touch].filter(([l, t]) => t >= 1.6 && needy.has(l)).map(([l]) => l));
            const joins = [...touch].some(([l, t]) => t >= 1.4 && isWay(l));
            const box = S.box(cells), lands = stray.some((q) => Math.hypot(Math.max(box.x0 - q.at[0], 0, q.at[0] - box.x1), Math.max(box.z0 - q.at[1], 0, q.at[1] - box.z1)) < 4);
            let price = 0;
            for (const k of cells) if (!isWay(S.lab[k])) price += S.size[k] * toll(S.lab[k]);
            const gain = serves.size + (joins ? 1 : 0) + (lands ? 1 : 0);
            if (gain < 2 || price > gain * 90 + 60) continue;
            if (this.sparing && this.taken(cells.filter((k) => !isWay(S.lab[k]))).size) continue;
            out.push({ cells, serves, joins, lands, score: gain * 100 - price });
            made = true;
          }
          if (made) break;
        }
      }
    }
    return out.sort((m, n) => n.score - m.score);
  }

  mend() {
    const S = this.S;
    const grow: [number, number][] = [];
    if (this.lots.some((q) => q.made && q.cells.length)) {
      const now = S.runs(), lab = S.lab, made = this.lots.map((q) => !!q.made);
      const least = this.lots.map((q, l) => (q.made || core(q.kind) ? 0 : this.hall(l) ? 1.2 : 1.8));
      const end = (k: number, o: number) => { const l = lab[k]; let m = k; while (lab[m] === l) m += o; return lab[m] >= 0 && made[lab[m]] ? lab[m] : -1; };
      for (let k = 0; k < S.n; k++) {
        const l = lab[k];
        if (l < 0 && l !== SCRAP) continue;
        const most = l < 0 ? 1.8 : least[l];
        for (let e = 0; e < 2; e++) {
          if (l >= 0 && (this.lots[l].walk || this.guard.has(l))) break;
          const w = now[e][k];
          if (w >= most || (l >= 0 && this.wasRuns[e][k] <= w + 0.3)) continue;
          const o = S.N[e * 2];
          let hit = end(k, o);
          if (hit < 0) hit = end(k, -o);
          if (hit >= 0) { grow.push([k, hit]); break; }
        }
      }
    }
    for (const [k, m] of grow) S.lab[k] = m;
    const G = S.groups((k) => S.lab[k]), by = new Map<number, typeof G.list>();
    for (const g of G.list) (by.get(g.l) ?? by.set(g.l, []).get(g.l)!).push(g);
    for (const [l, list] of by) {
      const q = this.lots[l];
      const total = list.reduce((s, g) => s + g.area, 0);
      if (!q.made && Math.abs(total - q.area) < 0.01 && list.length === 1 && !this.touched(l)) continue;
      list.sort((m, n) => n.area - m.area);
      const lit = q.src && !q.made && q.kind === q.src.kind ? this.litFirst(q.src, list, q.want ? 7 : 9) : null;
      list.forEach((g, n) => {
        if (q.made) { if (n) { const id = this.newHall(); for (const k of g.cells) S.lab[k] = id; } return; }
        q.changed = true;
        const hall = isCirculation(q.kind), wide = hall ? 1.3 : q.want && !n ? 1.8 : 2.3, thick = g.area >= 2.5 ? S.widest(g.cells) : 0;
        const was = q.src ? Math.min(rw(q.src.inner), rd(q.src.inner)) : 9;
        const need = Math.min(wide, was * 0.85, q.src && !hall && !core(q.kind) ? this.widths.need(q.src.i, wide) : wide);
        const kept = (!!this.C.left && !n && !hall && g.area >= 5 && thick >= 1.5) || (!n && !hall && keepsPiece(this, q.src, q.kind, g.area, thick, g.cells));
        const small = !kept && !q.foot && !(!n && this.guard.has(l)) && !(!n && q.src && this.keptLift(q.src) && g.area >= 2.5 && thick >= 1.4) && (g.area < (hall ? 4 : q.want && !n ? 7 : 9) || (thick < need && !(hall && this.walkable(g.cells, g.area))));
        if (small) { for (const k of g.cells) S.lab[k] = SCRAP; return; }
        if (n) {
          if (!hall && g.area < 14) { for (const k of g.cells) S.lab[k] = SCRAP; return; }
          const as: Kind = hall ? q.kind : q.r.name || owner(q.r) ? (g.area < 45 ? 'meeting' : 'lounge') : q.kind, kind: Kind = sleeps(as) && lit && !lit.has(g) ? 'storage' : as;
          const room = hall ? { ...q.r, id: this.uid(`${q.r.id}-b`) } : { ...this.plain(q.src!, kind, true), id: this.uid(`${q.r.id}-b`) };
          const id = this.lots.push({ r: room, kind, src: q.src, share: q.share, changed: true, want: 0, cells: g.cells, area: g.area }) - 1;
          for (const k of g.cells) S.lab[k] = id;
        }
      });
    }
    this.refresh();
  }
  touched(l: number) { return this.lots[l].cells.some((k) => this.S.N.some((o) => { const m = this.S.lab[k + o]; return m >= 0 && this.lots[m].made; })); }

  tidy() {
    const S = this.S;
    for (const g of S.groups((k) => S.lab[k], (l) => l === SCRAP).list) {
      let to = TAKEN, bs = 0;
      const B = S.border(g.cells), rim = [...B.values()].reduce((s, v) => s + v, 0);
      for (const [m, len] of B) {
        if (m < 0) continue;
        const q = this.lots[m];
        if (q.walk || core(q.kind) || wet(q.kind) || q.r.unit || q.r.kind === 'stage' || (q.src && !square(q.src.poly))) continue;
        const from = this.A.rooms[S.was[g.cells[0]]];
        if (from && owner(from.src) !== owner(q.r) && owner(q.r)) continue;
        if (len < rim * 0.3 || g.area > Math.max(12, q.area * 0.5)) continue;
        const a = S.box(q.cells), b = S.box([...q.cells, ...g.cells]);
        const fill0 = q.area / rArea(a), fill1 = (q.area + g.area) / rArea(b);
        if (fill1 < fill0 - 0.04 && !(this.hall(m) && g.area / len < 1.2)) continue;
        const s = len + (this.hall(m) ? 2 : 0);
        if (s > bs) { bs = s; to = m; }
      }
      for (const k of g.cells) S.lab[k] = to;
      if (to >= 0) { this.lots[to].changed = true; this.lots[to].cells.push(...g.cells); this.lots[to].area += g.area; }
    }
  }

  fuse() {
    const S = this.S, plainHall = (l: number) => { const q = this.lots[l]; return !!q && q.kind === 'corridor' && !owner(q.r) && (!q.src || square(q.src.poly)); };
    for (const l of this.live()) {
      const q = this.lots[l];
      if (!(q.made || q.foot) || q.walk || !plainHall(l)) continue;
      const [to] = [...S.border(q.cells)].filter(([m, len]) => m >= 0 && plainHall(m) && len >= 1 && !this.lots[m].made && !this.lots[m].foot).sort((m, n) => n[1] - m[1])[0] ?? [];
      if (to === undefined) continue;
      for (const k of q.cells) S.lab[k] = to;
      Object.assign(this.lots[to], { changed: true, cells: [...this.lots[to].cells, ...q.cells], area: this.lots[to].area + q.area, fused: true });
      q.cells = []; q.area = 0;
      for (const e of this.entries) if (e.lot === l) e.lot = to;
    }
    const thin: number[] = [];
    for (const l of this.live()) {
      const q = this.lots[l];
      if (!q.changed || !this.hall(l) || q.foot) continue;
      for (const k of q.cells) if (S.run(k, 0, 0.85) < 0.85 || S.run(k, 2, 0.85) < 0.85) thin.push(k);
    }
    if (!thin.length) return;
    for (const k of thin) S.lab[k] = TAKEN;
    const G = S.groups((k) => S.lab[k]), n = new Map<number, number>();
    for (const g of G.list) n.set(g.l, (n.get(g.l) ?? 0) + 1);
    for (const l of this.live()) if (n.get(l) !== 1) for (const k of this.lots[l].cells) S.lab[k] = l;
    this.refresh();
  }

  connect() {
    const S = this.S;
    this.ways = this.ways.flatMap((w) => {
      const a = this.side(w.at, w.n, 1, 0.8), b = this.side(w.at, w.n, -1, 0.8);
      return a >= 0 && b >= 0 && a !== b ? [{ ...w, a, b }] : [];
    });
    this.joinHalls();
    const seams = S.seams(() => true, 0.8).filter((s) => s.len >= 1.3);
    for (const [a, b] of this.restored) if (this.lots[a].cells.length && this.lots[b].cells.length && !this.ways.some((w) => w.a === a || w.b === a)) {
      const s = seams.find((q) => (q.a === a && q.b === b) || (q.a === b && q.b === a));
      if (s) this.ways.push(this.door(s));
    }
    const U = new Sets();
    for (const w of this.ways) U.join(w.a, w.b);
    const score = (s: Seam) => {
      const A = this.lots[s.a], B = this.lots[s.b];
      let v = Math.min(s.len, 6) * 0.5;
      if (this.hall(s.a) || this.hall(s.b)) v += 30; else if (this.common(s.a) || this.common(s.b)) v += 20;
      if (owner(A.r) && owner(A.r) === owner(B.r)) v += 35; else if (owner(A.r) && owner(B.r)) v -= 25;
      for (const q of [A, B]) { if (wet(q.kind) || q.kind === 'elevator') v -= 20; else if (SERVICE.has(q.kind) || q.kind === 'stairs') v -= 8; else if (SHUT_IN.has(q.kind)) v -= 6; }
      if (s.len < 1.6) v -= 10;
      return v;
    };
    const ranked = seams.slice().sort((m, n) => score(n) - score(m));
    const old = (s: Seam) => { const A = this.lots[s.a].src, B = this.lots[s.b].src; return A && B ? A.doors.find((d) => (d.a === A.i && d.b === B.i) || (d.a === B.i && d.b === A.i))?.at : undefined; };
    for (const s of ranked) if (U.of(s.a) !== U.of(s.b)) { this.ways.push(this.door(s, old(s))); U.join(s.a, s.b); }
    for (const s of ranked) {
      const [h, r] = this.hall(s.a) ? [s.a, s.b] : [s.b, s.a];
      if (!(this.lots[h].made || this.lots[h].fused) || this.hall(r) || s.len < 1.8 || !this.hadHall(this.lots[r])) continue;
      if (this.lots[h].fused) { const sg = h === s.a ? 0.3 : -0.3, k = S.at((s.p[0] + s.q[0]) / 2 + s.n[0] * sg, (s.p[1] + s.q[1]) / 2 + s.n[1] * sg); if (k < 0 || S.was[k] === this.lots[h].src?.i) continue; }
      if (this.ways.some((w) => (w.a === r && this.hall(w.b)) || (w.b === r && this.hall(w.a)))) continue;
      this.ways.push(this.door(s));
    }
    for (const s of S.seams((a, b) => U.of(a) !== U.of(b), 0).sort((m, n) => n.len - m.len)) if (s.len >= 1 && U.of(s.a) !== U.of(s.b)) { this.ways.push(this.door(s)); U.join(s.a, s.b); }
    return U;
  }

  prunePassages(U: Sets) {
    const { S, A, C } = this, live = this.live(), passage = (l: number) => !!this.lots[l].made;
    const rides = new Set(A.links.filter((l) => l.up || l.down).map((l) => this.linkLot(l)));
    for (const at of C.lifts ?? []) { const k = S.at(...this.local(at)); if (k >= 0) rides.add(S.lab[k]); }
    const held = new Set(this.entries.filter((e) => !e.hop || e.hop.climbs).map((e) => e.lot));
    const doors = (l: number) => this.entries.filter((e) => e.lot === l).length;
    const dead = deadPassages(live, this.ways, passage, (l) => this.hall(l), doors, (l) => rides.has(l) || held.has(l) || !!this.lots[l].walk || !!this.lots[l].foot || (!passage(l) && this.hall(l) && this.lots[l].area >= 40));
    if (!dead.size) return;
    const rest = live.filter((l) => !dead.has(l) && !this.lots[l].walk);
    if (!rest.some((l) => !this.hall(l))) return;
    const back = new Set<number>(), gone = [...dead].flatMap((l) => this.lots[l].cells);
    for (const l of dead) {
      const q = this.lots[l];
      for (const k of q.cells) {
        const was = this.beforeLay?.[k] ?? -1;
        S.lab[k] = was >= 0 && !dead.has(was) && this.lots[was].cells.length && !passage(was) && !this.lots[was].walk ? was : TAKEN;
        if (S.lab[k] >= 0) back.add(was);
      }
      q.cells = []; q.area = 0;
    }
    if (back.size) for (const g of S.groups((k) => (back.has(S.lab[k]) ? S.lab[k] : -1)).list) {
      const q = this.lots[g.l];
      if (!g.cells.some((k) => q.cells.includes(k))) for (const k of g.cells) S.lab[k] = TAKEN;
      else if (g.cells.length > q.cells.length) q.changed = true;
    }
    this.refresh();
    this.ways = this.ways.filter((w) => !dead.has(w.a) && !dead.has(w.b));
    const served = new Set(this.entries.filter((e) => !dead.has(e.lot)).map((e) => U.of(e.lot)));
    for (const e of this.entries) {
      if (!dead.has(e.lot)) continue;
      const q = rest.filter((l) => this.admits(l) && !core(this.lots[l].kind)).map((l) => ({ l, d: this.near(l, e.at).d })).sort((m, n) => m.d - n.d)[0];
      if (q) served.add(U.of(q.l));
    }
    if (this.beforeLay) bringBack(this, gone, this.beforeLay, (l) => served.has(U.of(l)), (a, b) => { U.join(a, b); served.add(U.of(a)); });
    const now = this.live().filter((l) => !this.lots[l].walk), rooms = now.filter((l) => this.admits(l) && !core(this.lots[l].kind)), pool = rooms.length ? rooms : now;
    for (const e of this.entries) {
      if (!dead.has(e.lot)) continue;
      const q = pool.map((l) => ({ l, ...this.near(l, e.at) })).sort((m, n) => m.d - n.d)[0];
      Object.assign(e, { lot: q.l, at: S.pt(q.k), named: false });
      if (e.hop) this.rehoused.add(e.hop);
    }
  }

  run(): Outcome {
    const { S, A, C, f } = this;
    let lost = 0;
    for (let k = 0; k < S.n; k++) if (S.lab[k] === TAKEN) lost += S.size[k];
    if (lost < 4 && !this.walks.length && !this.coreLands.length) return { done: false, why: 'clear' };
    this.cut();
    this.bare = !!this.C.hops.length && !this.lots.some((q, l) => q.cells.length && !q.foot && !q.walk && !this.hall(l) && this.admits(l));
    if (!this.choose()) return { done: false, why: 'empty' };
    this.layKeeping();
    restorePieces(this);
    this.tidy();
    this.refresh();
    this.fuse();
    this.relight();
    for (const e of this.entries) {
      if (this.lots[e.lot].walk) continue;
      if (e.hop && this.guard.has(e.lot) && this.lots[e.lot].cells.length) { e.at = S.pt(this.near(e.lot, e.at).k); continue; }
      const live = this.live().filter((l) => !this.lots[l].walk), lean = (l: number) => (e.named && l === e.lot ? 4 : this.hall(l) ? 1.5 : 0);
      const q = live.map((l) => ({ l, ...this.near(l, e.at) })).sort((m, n) => m.d - lean(m.l) - n.d + lean(n.l))[0];
      if (q && q.l !== e.lot) e.named = false;
      if (q) { e.lot = q.l; e.at = S.pt(q.k); }
    }
    const U = this.connect();
    if (!this.C.loose) this.prunePassages(U);
    const kept = new Set(this.entries.map((e) => U.of(e.lot)));
    for (const l of this.live()) if (!kept.has(U.of(l))) { for (const k of this.lots[l].cells) S.lab[k] = TAKEN; this.lots[l].cells = []; }
    this.ways = this.ways.filter((w) => this.lots[w.a].cells.length && this.lots[w.b].cells.length);
    let live = this.live();
    if (!live.length || live.reduce((s, l) => s + this.lots[l].area, 0) < (C.left ? 5 : 20)) return { done: false, why: 'empty' };
    if (this.coreLands.length) {
      for (const q of this.coreLands) if (q.lot >= 0 && !live.some((l) => l !== q.lot && U.of(l) === U.of(q.lot))) { for (const k of this.lots[q.lot].cells) S.lab[k] = TAKEN; this.lots[q.lot].cells = []; q.lot = -1; }
      this.joinCores();
      this.carryCores();
      live = live.filter((l) => this.lots[l].cells.length);
      this.cored = this.coreLands.filter((q) => q.lot >= 0).map((q) => {
        const k = S.at(q.stand[0], q.stand[1]);
        return { id: q.d.id, stand: this.world(q.cells.includes(k) ? q.stand : S.pt(q.cells[Math.floor(q.cells.length / 2)])), lot: q.lot };
      });
    }
    for (const q of this.caps) if (live.includes(q.lot)) this.cored.push({ id: q.d.id, stand: this.world(q.stand), lot: q.lot });
    for (const q of this.walks) {
      if (this.lots[q.lot].cells.length && live.some((l) => l !== q.lot && U.of(l) === U.of(q.lot))) { for (const k of q.well) S.lab[k] = q.lot; this.lots[q.lot].cells.push(...q.well); }
      else { q.lot = -1; this.missed.set(q.w, 'fit: the landing is cut off from the rest of the floor'); }
    }
    this.walks = this.walks.filter((q) => q.lot >= 0);
    if (C.walks?.length && !this.walks.length) return { done: false, why: 'walk' };

    const shapes = S.outlines(S.lab, (l) => this.lots[l].changed);
    const rooms: InteriorRoom[] = f.rooms.filter((r) => r.kind === 'void');
    const out = new Map<number, InteriorRoom>();
    for (const l of live) {
      const q = this.lots[l];
      let poly: Polygon | undefined = q.r.polygon;
      if (q.changed) {
        poly = shapes.get(l)?.[0];
        if (q.src && !square(q.src.poly) && q.cells.every((k) => S.was[k] === q.src!.i)) poly = S.clip(q.src.poly, q.cells) ?? poly;
        if (!poly) continue;
        poly = A.frame.polyToWorld(poly);
      }
      const r: InteriorRoom = q.changed || q.r !== q.src?.src ? { ...q.r, polygon: poly } : q.r;
      if (q.changed && r.furniture) r.furniture = r.furniture.filter((o) => inPoly(r.polygon, o.at[0], o.at[1]));
      if (q.changed && r.capacity && q.share < 0.9) r.capacity = Math.max(1, Math.round(r.capacity * Math.min(1, q.area / (q.src?.area ?? q.area))));
      out.set(l, r); rooms.push(r);
    }
    const ang = A.frame.angle;
    const openings: InteriorOpening[] = [];
    for (const w of this.ways) {
      const a = out.get(w.a), b = out.get(w.b);
      if (!a || !b) continue;
      openings.push({ at: this.world(w.at), yaw: yawFromDir(w.n[0], w.n[1]) + ang, width: w.w, kind: w.kind, between: [a.id, b.id], ...(w.h && w.kind === 'open' ? { height: w.h } : {}) });
    }
    const exits: XZ[] = [];
    const onOuter = (d: Door) => { const l = this.side(d.at, d.n, 1), k = S.at(d.at[0] - d.n[0] * 0.5, d.at[1] - d.n[1] * 0.5); return l >= 0 && !this.coreCells.has(k) && !this.lots[l].walk && out.has(l) && (k < 0 || S.lab[k] === EMPTY) ? l : -1; };
    for (const x of A.exits) {
      const l = onOuter(x.door);
      if (l < 0) continue;
      const src = f.openings.find((o) => o.kind === 'exit' && gap(this.local(o.at), x.door.at) < 1.5);
      const at = this.world(x.door.at);
      openings.push(src && C.home ? src : { at, yaw: yawFromDir(x.door.n[0], x.door.n[1]) + ang, width: x.door.w, kind: 'exit' });
      exits.push(at);
    }
    for (const e of this.entries) if (e.gate && !e.exit && !e.gate.behind) {
      const at = this.local(e.gate.e.at);
      const s = this.outerSeam(e.lot, at);
      if (s) { const w = this.world(s.at); openings.push({ at: w, yaw: yawFromDir(s.n[0], s.n[1]) + ang, width: 1.6, kind: 'exit' }); exits.push(w); }
    }
    if (C.home) for (const o of f.openings) if (o.kind === 'exit' && !openings.includes(o) && this.entries.some((e) => e.gate && gap(e.gate.e.at, o.at) < 8)) { openings.push(o); exits.push(o.at); }
    for (const o of f.openings) if (o.kind === 'window') { const d = A.windows.find((w) => gap(w.at, this.local(o.at)) < 1); if (d && onOuter(d) >= 0) openings.push(o); }

    const size = new Map<number, number>();
    for (const l of live) size.set(U.of(l), (size.get(U.of(l)) ?? 0) + this.lots[l].area);
    const starts: XZ[] = [];
    for (const g of [...size.keys()].sort((m, n) => size.get(n)! - size.get(m)!)) {
      const l = live.filter((q) => U.of(q) === g && out.has(q)).sort((m, n) => +!!this.lots[m].walk - +!!this.lots[n].walk || +this.hall(n) - +this.hall(m) || this.lots[n].area - this.lots[m].area)[0];
      const w = this.walks.find((q) => q.lot === l);
      if (l !== undefined) starts.push(w ? w.w.stand : this.world(rCenter(S.inner(this.lots[l].cells))));
    }
    const gone = S.outlines(Int32Array.from(S.lab, (l) => (l === TAKEN ? 0 : -1))).get(0) ?? [];
    const borrowed = C.gates.some((g) => g.borrow), held = [...gone, ...(borrowed ? [] : this.rects.map(rPoly))].map((p) => A.frame.polyToWorld(p));

    const below = C.L.floors[C.i - 1];
    const lifts: { from: XZ; to: XZ }[] = [];
    for (const at of C.lifts ?? []) {
      if (lifts.some((q) => gap(q.from, at) < 2.5)) continue;
      const p = this.local(at), k = S.at(p[0], p[1]), l = k >= 0 ? S.lab[k] : -1;
      if (out.has(l) && this.lots[l].kind === 'elevator') continue;
      const l0 = A.links.find((q) => q.kind === 'elevator' && gap(q.at, p) < 2.5);
      if (l0 && out.has(S.lab[S.at(l0.spot[0], l0.spot[1])] ?? -1) && gap(l0.at, l0.spot) < 4 && !this.held0.has(k) && (out.has(l) || k < 0 || S.lab[k] < 0) && this.lots[S.lab[S.at(l0.spot[0], l0.spot[1])]].kind === 'elevator') continue;
      if (l0 && !this.held0.has(k) && out.has(l) && this.hall(l)) continue;
      let best = -1, bd = 5;
      for (const m of live) {
        if (!out.has(m) || !this.hall(m) || this.lots[m].walk) continue;
        for (const c of this.lots[m].cells) {
          const d = gap(S.pt(c), p);
          if (d >= bd || lifts.some((q) => gap(this.local(q.to), S.pt(c)) < 2.5) || [0, 1, 2, 3].some((e) => S.deep(c, e, 1) < 0.5)) continue;
          bd = d; best = c;
        }
      }
      if (best >= 0) lifts.push({ from: at, to: this.world(S.pt(best)) });
    }
    const stands = (at: XZ) => { const p = this.local(at), k = S.at(p[0], p[1]); if (this.held0.has(k)) return false; if (k >= 0 && out.has(S.lab[k])) return true; const l = A.links.find((q) => gap(q.at, p) < 2.5); return !!l && gap(l.at, l.spot) < 4 && out.has(S.lab[S.at(l.spot[0], l.spot[1])] ?? -1); };
    const inCore = (l: { at: XZ }) => this.coreCells.has(S.at(...this.local(l.at)));
    const prune = (links: InteriorFloor['links'], joined = false) => {
      if (!links?.length) return links;
      const rest = links.filter((l) => l?.at && stands(l.at));
      if (C.cores) {
        const moved = links.filter((l) => l?.at && !rest.includes(l) && (l.kind === 'elevator' || inCore(l))).flatMap((l) => {
          const p = this.local(l.at), near = live.filter((q) => out.has(q) && this.hall(q)).map((q) => this.near(q, p)).sort((m, n) => m.d - n.d)[0];
          return near && ((l.kind === 'elevator' && !C.owned?.some((q) => gap(q, l.at) < 2.5)) || near.d < (l.kind === 'elevator' ? 5 : 15)) ? [{ ...l, at: this.world(S.pt(near.k)) }] : [];
        });
        if (joined || rest.length || moved.length) return [...rest, ...moved];
      }
      if (rest.length) return rest;
      const main = live.filter((l) => out.has(l)).sort((m, n) => +this.hall(n) - +this.hall(m));
      const pick = links.filter((l) => l?.at && !this.held0.has(S.at(...this.local(l.at)))).map((l) => ({ l, d: Math.min(...main.slice(0, 6).map((q) => this.near(q, this.local(l.at)).d)) + (l.kind === 'elevator' ? 3 : 0) })).sort((m, n) => m.d - n.d)[0];
      return pick ? [pick.l] : links;
    };
    f.rooms = rooms; f.openings = openings;
    const above = C.L.floors[C.i + 1];
    const spared: XZ[] = [];
    const thin = (links: NonNullable<InteriorFloor['links']>, next: InteriorFloor, homeward: boolean, joined = false) => {
      const p = prune(links, joined)!;
      if (!homeward || p === links) return p;
      const all = spareLinks(next, C.cores ? [...p, ...links.filter((l) => !p.includes(l) && l.kind !== 'elevator' && !inCore(l))] : links, p);
      for (const l of all) if (!p.includes(l)) spared.push(l.at);
      return all;
    };
    const thinLift = (links: NonNullable<InteriorFloor['links']>, next: InteriorFloor, homeward: boolean, joined = false) => {
      const k = thin(links, next, homeward, joined);
      return lifts.length ? k.filter((l) => l.kind !== 'elevator' || links.includes(l) || !lifts.some((q) => gap(q.from, l.at) < 5)) : k;
    };
    if (above && f.links) f.links = thinLift(f.links, above, C.home !== 'up', C.cores?.up);
    if (below?.links) below.links = thinLift(below.links, below, C.home !== 'down', C.cores?.down);
    const onward = [...this.onward].flatMap((l) => (out.has(l) && this.lots[l].cells.length ? [out.get(l)!.id] : []));
    const over = this.entries.flatMap((e) => {
      if (!e.over || !e.link) return [];
      const part = U.of(e.lot);
      if (this.entries.some((q) => !q.over && U.of(q.lot) === part)) return [];
      return [{ at: this.world(e.link.at), rooms: live.filter((l) => U.of(l) === part && out.has(l)).map((l) => out.get(l)!.id) }];
    });
    const promised = this.promised(live, out);
    const markFitted = (g: InteriorFloor, m: Fitted) => markBeside(g, { ...m, ...(over.length ? { over } : {}), ...(C.outlines?.length ? { outlines: C.outlines } : {}), ...(onward.length ? { onward } : {}), ...(promised.length ? { promised } : {}) });
    const landings = [...this.entries.filter((e) => e.hop || (e.gate && !e.exit)).map((e) => this.world(e.at)), ...this.cored.map((c) => c.stand)];
    const arrivals = this.entries.filter((e) => e.hop).map((e) => ({ ...(e.hop!.id && { id: e.hop!.id }), from: e.hop!.at, to: this.world(e.at), named: !!e.named, ...(e.hop!.exact && { exact: true }), ...(this.rehoused.has(e.hop!) ? { rehoused: true } : {}) }));
    for (const h of C.hops) if (!h.exact && !arrivals.some((a) => (h.id ? a.id === h.id : a.from === h.at))) {
      const at = this.local(h.at), q = live.filter((l) => out.has(l) && (!isBackstage(this.lots[l].kind) || (C.left && !core(this.lots[l].kind)))).map((l) => this.near(l, at)).sort((m, n) => m.d - n.d)[0];
      if (q) arrivals.push({ ...(h.id && { id: h.id }), from: h.at, to: this.world(S.pt(q.k)), named: false });
    }
    const windows = A.windows.map((d) => this.world(d.at));
    markFitted(f, { held, ...(borrowed && { authored: C.held }), starts, exits, landings, arrivals, windows, shell: C.b.polygon, ...(C.home && (C.home === 'up' ? above : below) && (!C.generated || givenUp(f)?.floor.length) ? { home: C.home } : {}), ...(spared.length ? { spared } : {}), ...(lifts.length ? { lifts } : {}) });
    return { done: true };
  }

  outerSeam(l: number, at: XZ): { at: XZ; n: XZ } | null {
    const S = this.S, keep = S.lab;
    S.lab = Int32Array.from(keep, (v) => (v === l ? 0 : v === EMPTY ? 1 : -1));
    const list = S.seams(() => true, 0).filter((s) => s.len >= 1.8);
    S.lab = keep;
    let best: { at: XZ; n: XZ } | null = null, bd = Infinity;
    for (const s of list) {
      const t = clamp(segDist(at[0], at[1], s.p, s.q).t * s.len, 0.9, s.len - 0.9), p: XZ = [s.p[0] + ((s.q[0] - s.p[0]) * t) / s.len, s.p[1] + ((s.q[1] - s.p[1]) * t) / s.len];
      if (gap(p, at) < bd) { bd = gap(p, at); best = { at: p, n: s.a === 0 ? s.n : [-s.n[0], -s.n[1]] }; }
    }
    return best;
  }
}

