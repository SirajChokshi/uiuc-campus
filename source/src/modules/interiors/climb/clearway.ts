

import type { XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { CATALOG } from '../catalog.ts';
import { itemRect, type Item, type Npc, type Stair } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { arrival, onward } from '../gen/stairs.ts';
import { clamp, inPoly, inset, overlaps, segDist, type Rect } from '../geom.ts';
import { HALF, groundFloor, type Door, type Exit, type PLink, type Plan, type PRoom } from '../plan.ts';
import { groupsOf, isHost } from '../variety/mix.ts';
import { staggered } from './clearway-align.ts';
import { holdStand, keepPrompt } from './clearway-stand.ts';
import { BODY, FAR, Buckets, Walk, boxOf, flightBox, gapTo, itemBoxes, meet, shift, turned, wallBoxes, type Box } from './clearway-grid.ts';

export type FaultKind = 'door' | 'arrival' | 'cutoff' | 'pocket';
export interface Fault { kind: FaultKind; room: number; at: XZ; what: string }
export interface Cleared { faults: Fault[]; moved: number; dropped: number; shifted: number }

type Piece = Item & { fix?: string; vehicle?: unknown };
interface Solid { b: Box; it: Item }
interface Fixed { b: Box }

const FIXED = /^(pillar|column|stage|pool_basin|hot_tub|dasher_boards|ring_fence|backstop|sport_net|cage_tunnel|climbing_wall|engine_truck|parked_car|bowling_pair|hoop|partition|altar|torah_cabinet|minbar_steps|goalposts|curtain|bleachers|serve_station|fireplace)$/;
const FIXED_NAME = /animal_stall|fence|corral|(^|_)pen$|cage|stair|ramp|railing|column|pillar|arch(way)?$|booth_wall|tier/;
const FIXED_FIX = /^(cove|post|coat|strip)#|^bar:(arch|tiles|post|beam|grid|riser):/;
const DEAR = /^(reception|counter|serving_counter|bar_counter|back_bar|instructor|lectern|bed|twin_bed|kitchen_counter|stove|fridge|toilet|stall|shower|bathtub|vanity|sink|fume_hood|hospital_bed|exam_table|piano|pool_table|statue|aquarium|washer)$/;
const CHEAP = /^(plant|trash|crates|nightstand|armchair|coffee_table|chair|stool|office_chair|signboard|lamp|easel)$/;
const SOFT = /^(chair|office_chair|stool|trash|lamp|signboard|easel|fountain)$/;
const SOFT_NAME = /chair|stool|lamp|bin|trash|plant|stand|microphone|tripod|rack/;
const ENCLOSING = new Set<string>(['stands', 'reserved', 'garage']);
const ENCLOSED = /^(barn_floor|ice_rink|stage|apparatus_bay|bowling_alley|swimming_pool|pool)$/;
const DESKS = /desk|^(table|cafe_table|round_table|conference_table|reading_table|high_table)$/;
const SERVING = /^(counter|serving_counter|bar_counter|back_bar|reception)$|serv/;
const DOMESTIC = new Set<string>(['apartment', 'bedroom', 'dorm', 'living', 'kitchen', 'bathroom', 'dining_room']);
const RANKED = new Set<string>(['lecture', 'theater', 'worship']);

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const off = (d: Door, n: XZ, s: number, o = 0): XZ => [d.at[0] + n[0] * s - n[1] * o, d.at[1] + n[1] * s + n[0] * o];
const nameOf = (it: Item) => (it.kind === 'custom' ? it.src ?? it.kind : it.kind);
const foot = (it: Item) => turned(it.x, it.z, it.yaw, it.w, it.d);
const family = (k: string) => (/^(bed|twin_bed)$/.test(k) ? 'bed' : /^(toilet|stall)$/.test(k) ? 'toilet' : /^(reception|counter|serving_counter|bar_counter)$/.test(k) ? 'counter' : k);

function handsOff(P: Plan, r: PRoom | undefined) {
  if (!r) return true;
  const s = r.src as PRoom['src'] & { curated?: unknown };
  return !!s.home || !!s.curated || !!(s.space as { curated?: unknown } | undefined)?.curated || !!(P.floor as { curated?: unknown }).curated
    || r.kind === 'reserved' || r.kind === 'stands' || s.kind === 'stage';
}
const encloses = (r: PRoom) => ENCLOSING.has(r.kind) || ENCLOSED.test(String(r.src.furnishingSet || r.src.kind));

function soft(it: Piece) {
  if (it.solid || it.y > 1.2 || it.y + it.h < 0.45 || Math.max(it.w, it.d) > 1.6 || Math.min(it.w, it.d) < 0.25) return false;
  if (it.fix || CATALOG[it.kind]?.hang) return false;
  if (SOFT.test(it.kind)) return it.y < 0.2 || it.kind === 'fountain';
  return it.kind === 'custom' && !!it.model && it.y < 0.2 && SOFT_NAME.test(it.src ?? '');
}

interface Spot { at: XZ; kind: 'exit' | 'link' | 'keep'; exit?: Exit; link?: PLink }
type Way = { items: Item[]; cells: XZ[] };

class Floor {
  P: Plan; G: Walk; stairs: Stair[]; keep: XZ[]; npcs: Npc[];
  walls: Box[]; fixed = new Buckets<Fixed>(); things = new Buckets<Solid>(); softs = new Buckets<Solid>();
  base: Uint8Array; now: Uint8Array;
  empty!: Uint8Array; got!: Uint8Array;
  seeds: number[] = [];
  byRoom: Item[][];
  gone = new Set<Item>();
  was = new Map<Item, XZ>();
  facing = new Map<Item, number>();
  copies = new Map<string, number>();
  held: XZ[] = [];
  out: Cleared = { faults: [], moved: 0, dropped: 0, shifted: 0 };
  cautious: boolean;
  spots: Spot[] = [];
  brought = new Map<PLink, XZ>();
  again = false;
  undo: (() => void)[] = [];

  constructor(P: Plan, stairs: Stair[], keep: XZ[], npcs: Npc[], cautious: boolean) {
    this.P = P; this.stairs = stairs; this.keep = keep; this.npcs = npcs; this.cautious = cautious;
    this.G = new Walk(P);
    this.walls = wallBoxes(P);
    this.base = this.G.blank(); this.now = this.base;
    this.byRoom = P.rooms.map(() => []);
    for (const it of P.items) {
      this.byRoom[it.room]?.push(it);
      this.place(it);
      if (it.solid) { const k = `${it.room}|${family(nameOf(it))}`; this.copies.set(k, (this.copies.get(k) ?? 0) + 1); }
    }
    this.lay();
  }

  place(it: Item) {
    for (const b of itemBoxes(it)) this.things.add({ b, it });
    if (soft(it)) this.softs.add({ b: foot(it), it });
  }
  lift(it: Item) {
    for (const B of [this.things, this.softs]) for (const s of B.near(it.x, it.z, it.w + it.d + 1)) if (s.it === it) B.remove(s);
  }

  lay() {
    const G = this.G;
    this.fixed = new Buckets<Fixed>();
    this.base = G.blank();
    for (const b of [...this.walls, ...this.stairs.map(flightBox)]) { this.fixed.add({ b }); G.mark(this.base, b); }
    this.relay();
  }
  relay() {
    const G = this.G;
    this.split = null;
    this.now = this.base.slice();
    for (const it of this.P.items) if (!this.gone.has(it)) for (const b of itemBoxes(it)) G.mark(this.now, b);
    this.trace();
  }
  refresh(b: Box) {
    this.split = null;
    const G = this.G, r = FAR + 0.05, cells: number[] = [];
    const i0 = Math.max(0, Math.floor((b.x - b.ex - r - G.x0) / G.cell)), i1 = Math.min(G.w - 1, Math.floor((b.x + b.ex + r - G.x0) / G.cell));
    const j0 = Math.max(0, Math.floor((b.z - b.ez - r - G.z0) / G.cell)), j1 = Math.min(G.h - 1, Math.floor((b.z + b.ez + r - G.z0) / G.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells.push(j * G.w + i);
    const near = this.things.near(b.x, b.z, b.ex + 2 * r, b.ez + 2 * r);
    for (const q of cells) {
      let v = this.base[q];
      if (v) { const x = G.cx(q), z = G.cz(q); for (const s of near) { const d = Math.floor(gapTo(s.b, x, z) * 100); if (d < v) v = d; } }
      this.now[q] = v;
    }
  }

  ways(): XZ[] { return [...this.P.exits.map((e) => e.spot), ...this.P.links.map((l) => l.spot), ...this.keep]; }

  trace() {
    const { P, G } = this, starts = P.starts().filter((k) => k >= 0);
    this.empty = new Uint8Array(G.n); this.got = new Uint8Array(G.n); this.seeds = [];
    const ways = this.ways();
    for (const k of starts) {
      const [x, z] = P.pt(k), room = P.cellRoom[k];
      const s = G.near(x, z, 3, (q) => G.fits(this.base, q) && G.room[q] === room);
      if (s < 0 || this.empty[s]) continue;
      const part = starts.length > 1 ? G.flood(this.base, [s]) : G.flood(this.base, [s], G.need, this.empty);
      if (part !== this.empty) for (let q = 0; q < G.n; q++) if (part[q]) this.empty[q] = 1;
      let seed = -1, bd = Infinity;
      for (const w of ways) {
        const d = Math.hypot(w[0] - x, w[1] - z);
        if (d >= bd) continue;
        const q = G.near(w[0], w[1], 1.5, (c) => !!part[c] && G.fits(this.now, c));
        if (q >= 0) { bd = d; seed = q; }
      }
      if (seed < 0) seed = G.near(x, z, 8, (c) => !!part[c] && G.fits(this.now, c));
      if (seed >= 0) { this.seeds.push(seed); G.flood(this.now, [seed], G.need, this.got); }
    }
  }
  retrace() { this.got = this.G.flood(this.now, this.seeds); }

  movable(it: Piece) {
    const r = this.P.rooms[it.room];
    if (handsOff(this.P, r) || it.vehicle || it.parts || FIXED.test(it.kind) || FIXED_NAME.test(it.src ?? '') || (it.fix && FIXED_FIX.test(it.fix))) return false;
    if (it.kind === 'custom' && !it.model && !it.fix) return false;
    if (r.src.space?.features?.length && !r.src.space.derived && it.kind === 'custom' && !it.model) return false;
    if (Math.max(it.w, it.d) > 6 || it.w * it.d > 10) return false;
    const c = (branded(r) as { counter?: { x: number; z: number } } | undefined)?.counter;
    return !(c && it.solid && gapTo(foot(it), c.x, c.z) < 0.3);
  }
  sole(it: Item) { return DEAR.test(it.kind) && (this.copies.get(`${it.room}|${family(nameOf(it))}`) ?? 0) <= 1; }
  cost(it: Item) {
    const r = this.P.rooms[it.room];
    let k = DEAR.test(it.kind) ? (this.sole(it) ? 12 : 4) : CHEAP.test(it.kind) ? 1 : 2.5;
    if (Array.isArray(r.src.furniture) || RANKED.has(r.kind)) k *= 2;
    return k * (4 + Math.min(12, it.w * it.d * 2));
  }

  riders(it: Item): Item[] {
    const b = foot(it);
    return this.byRoom[it.room].filter((o) => o !== it && !this.gone.has(o) && !o.solid && o.y > 0.15 && o.y <= it.y + it.h + 0.2 && o.y + o.h < this.P.rooms[it.room].h - 0.05
      && (CATALOG[o.kind]?.y === undefined || o.kind === 'computer') && !CATALOG[o.kind]?.hang && gapTo(b, o.x, o.z) < 0.05);
  }
  seats(it: Item): Item[] {
    if (!it.solid || !isHost(it)) return [];
    const g = groupsOf(this.byRoom[it.room].filter((o) => !this.gone.has(o) && Math.abs(o.x - it.x) < 6 && Math.abs(o.z - it.z) < 6)).find((q) => q.host === it);
    return g ? g.items.filter((o) => o !== it && !o.solid && o.y < 0.1 && o.h > 0.3 && /chair|stool/.test(nameOf(o))) : [];
  }

  private carry(list: Item[], dx: number, dz: number) {
    for (const o of list) {
      if (!this.was.has(o)) this.was.set(o, [o.x, o.z]);
      this.lift(o);
      for (const n of this.npcs) if (n.role === 'sit' && n.x === o.x && n.z === o.z) { n.x += dx; n.z += dz; }
      o.x += dx; o.z += dz;
      this.place(o);
    }
  }
  drop(it: Item) {
    const boxes = itemBoxes(it);
    for (const o of [it, ...(it.solid ? [...this.riders(it), ...this.seats(it)] : [])]) { this.lift(o); this.gone.add(o); }
    for (const b of boxes) this.refresh(b);
    this.out.dropped++;
  }

  backed(it: Item) {
    const fx = -Math.sin(it.yaw), fz = -Math.cos(it.yaw);
    return this.fixed.gap(it.x - (fx * it.d) / 2, it.z - (fz * it.d) / 2, 0.4) < 0.3;
  }

  overWindow(it: Item, dx: number, dz: number) {
    const x = it.x + dx, z = it.z + dz;
    return this.P.rooms[it.room].walls.some((w) => {
      const t = (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz, o = Math.abs((z - w.a[1]) * w.dx - (x - w.a[0]) * w.dz);
      return o < it.d / 2 + 0.5 && w.cuts.some((c) => c.y0 < it.y + it.h && c.t0 < t + it.w / 2 && c.t1 > t - it.w / 2);
    });
  }

  roomFor(group: Item[], dx: number, dz: number, clear: (b: Box) => boolean, loose = false) {
    const lead = group[0], r = this.P.rooms[lead.room], mine = new Set(group);
    for (const o of group) {
      if (o.y > 0.2 && o !== lead) continue;
      const b = shift(foot(o), dx, dz);
      if (!clear(b)) return false;
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]]) {
        const x = b.x + (b.ux * u * b.hx - b.uz * v * b.hz) * 0.95, z = b.z + (b.uz * u * b.hx + b.ux * v * b.hz) * 0.95;
        if (!inPoly(r.poly, x, z)) return false;
      }
      if (this.fixed.near(b.x, b.z, b.ex, b.ez).some((f) => meet(f.b, b, -0.04))) return false;
      if (this.things.near(b.x, b.z, b.ex + 0.1, b.ez + 0.1).some((s) => !mine.has(s.it) && meet(s.b, b, 0.05))) return false;
      if (this.softs.near(b.x, b.z, b.ex, b.ez).some((s) => !mine.has(s.it) && meet(s.b, b, 0))) return false;
      for (const q of this.byRoom[r.i]) if (!q.solid && q.h > 0.3 && q.y < o.y + o.h && o.y < q.y + q.h && Math.abs(q.x - b.x) < 8 && Math.abs(q.z - b.z) < 8 && !mine.has(q) && !this.gone.has(q) && meet(foot(q), b, -0.05)) return false;
      if (o.solid && o.y + o.h > 1) for (const q of this.byRoom[r.i]) if (!q.solid && q.y > 0.5 && q.y < o.y + o.h - 0.05 && Math.abs(q.x - b.x) < 6 && Math.abs(q.z - b.z) < 6 && !mine.has(q) && !this.gone.has(q) && meet(foot(q), b, 0.1)) return false;
      for (const d of r.doors) {
        const n = into(d, r.i), c = off(d, n, (d.gap + 1.2) / 2);
        if (loose ? meet(b, boxOf(...off(d, n, (d.gap + 0.8) / 2), -n[1], n[0], Math.min(d.w, 1.6), d.gap + 0.8)) : meet(b, boxOf(c[0], c[1], -n[1], n[0], Math.min(d.w, 3) + 0.3, d.gap + 1.2))) return false;
      }
      if (this.spots.some((s) => gapTo(b, s.at[0], s.at[1]) < 0.9) || this.P.links.some((l) => gapTo(b, l.spot[0], l.spot[1]) < 0.8)) return false;
      if (!loose && this.held.some((p) => gapTo(b, p[0], p[1]) < 0.5)) return false;
      if (this.npcs.some((n) => n.role !== 'sit' && gapTo(b, n.x, n.z) < 0.3)) return false;
    }
    return true;
  }

  keepsWay(it: Item, dx: number, dz: number) {
    const G = this.G, old = itemBoxes(it), next = old.map((b) => shift(b, dx, dz)), b = foot(it), R = Math.max(b.ex, b.ez) + Math.hypot(dx, dz) + 2.5;
    const inside = (q: number) => Math.abs(G.cx(q) - it.x) < R && Math.abs(G.cz(q) - it.z) < R;
    const others = this.things.near(it.x, it.z, R + 0.5).filter((s) => s.it !== it);
    const val = (q: number, list: Box[]) => {
      let v = this.base[q];
      const x = G.cx(q), z = G.cz(q);
      for (const s of others) { if (v < G.need + 3) return false; v = Math.min(v, Math.floor(gapTo(s.b, x, z) * 100)); }
      for (const s of list) v = Math.min(v, Math.floor(gapTo(s, x, z) * 100));
      return v >= G.need + 3;
    };
    const F = this.now, saved: [number, number][] = [], rim: number[] = [];
    G.each(boxOf(it.x, it.z, 1, 0, 2 * R, 2 * R), 0, (q) => {
      if (G.room[q] < 0 || !inside(q)) return;
      saved.push([q, F[q]]);
      if (this.got[q] && Math.max(Math.abs(G.cx(q) - it.x), Math.abs(G.cz(q) - it.z)) > R - G.cell * 1.5) rim.push(q);
    });
    const start = rim.find((q) => val(q, old) && val(q, next));
    if (start === undefined) return false;
    const run = (list: Box[]) => {
      for (const [q] of saved) F[q] = val(q, list) ? 100 : 0;
      return G.around(F, [start], 1e6, inside);
    };
    const a = run(old), c = run(next);
    for (const [q, v] of saved) F[q] = v;
    for (const q of a.keys()) if (!c.has(q) && next.every((s) => gapTo(s, G.cx(q), G.cz(q)) > BODY + 0.1)) return false;
    return true;
  }

  nook(it: Item, clear: (b: Box) => boolean): XZ | null {
    const b = foot(it), r = Math.min(b.hx, b.hz), lamp = /lamp/.test(nameOf(it)), tries: [number, number, number][] = [], flights = this.stairs.map(flightBox);
    for (let dx = -3; dx <= 3.01; dx += 0.15) for (let dz = -3; dz <= 3.01; dz += 0.15) {
      const d = Math.hypot(dx, dz);
      if (d < 0.15 || d > 3) continue;
      const x = it.x + dx, z = it.z + dz, wall = this.fixed.gap(x, z, r + 0.3) - r;
      if (wall < 0) continue;
      const side = this.things.gap(x, z, r + 0.4) - r;
      if (side < 0.08) continue;
      if (wall < 0.2 || side < 0.3) tries.push([d + (wall < 0.2 ? 0 : 0.4), dx, dz]);
    }
    tries.sort((m, n) => m[0] - n[0]);
    for (const [, dx, dz] of tries.slice(0, 150)) {
      if (flights.some((f) => gapTo(f, it.x + dx, it.z + dz) < r + 0.4) || (lamp && this.overWindow(it, dx, dz))) continue;
      if (this.roomFor([it], dx, dz, clear)) return [dx, dz];
    }
    return null;
  }

  give(it: Item, clear: (b: Box) => boolean, mustGo: boolean, far = false) {
    if (this.gone.has(it) || this.was.has(it)) return true;
    if (!this.movable(it)) return false;
    const sole = this.sole(it), r = this.P.rooms[it.room], given = Array.isArray(r.src.furniture);
    if (given && !mustGo) return false;
    const group = [it, ...(it.solid ? [...this.riders(it), ...this.seats(it)] : [])];
    const c = Math.cos(it.yaw), s = Math.sin(it.yaw), back = this.backed(it);
    const tied = !it.solid && ((it.y >= 0.2 && !back) || (it.y < 0.2 && /chair|stool/.test(nameOf(it)) && this.things.near(it.x, it.z, 1).some((t) => isHost(t.it) && gapTo(t.b, it.x, it.z) < 0.9)));
    const dirs: XZ[] = back ? [[c, -s], [-c, s]] : [[c, -s], [-c, s], [s, c], [-s, -c], [0.7071 * (c + s), 0.7071 * (c - s)], [0.7071 * (c - s), -0.7071 * (c + s)], [-0.7071 * (c + s), -0.7071 * (c - s)], [-0.7071 * (c - s), 0.7071 * (c + s)]];
    const most = sole ? 3 : 1.6;
    let tries = 0;
    if (!this.cautious && !given && !tied && !it.solid && it.y < 0.2 && /trash|lamp|bin/.test(nameOf(it))) {
      const to = this.nook(it, clear);
      if (to) { this.carry(group, to[0], to[1]); this.out.moved++; return true; }
    } else if (!this.cautious && !given && !tied) {
      for (let m = 0.2; m <= most && tries < 5; m += 0.2) for (const [ux, uz] of dirs) {
        const dx = ux * m, dz = uz * m;
        if (back && this.fixed.gap(it.x + dx + (s * it.d) / 2, it.z + dz + (c * it.d) / 2, 0.4) >= 0.3) continue;
        if (back && it.y + it.h > 0.9 && this.overWindow(it, dx, dz)) continue;
        if (!this.roomFor(group, dx, dz, clear)) continue;
        if (it.solid) { tries++; if (!this.keepsWay(it, dx, dz)) continue; }
        const old = itemBoxes(it);
        this.carry(group, dx, dz);
        for (const b of [...old, ...itemBoxes(it)]) this.refresh(b);
        this.out.moved++;
        return true;
      }
    }
    if (far && it.solid && !CHEAP.test(it.kind) && !this.cautious && !given) {
      const G = this.G, had = this.reachedIn(r), way = this.held.filter((p) => this.roomOf(p) === r.i);
      const open = () => this.reachedIn(r) >= had && way.every((p) => G.fits(this.now, G.idx(p[0], p[1])));
      if (this.reseat(it, r, open)) return true;
    }
    if (sole && !mustGo) return false;
    this.drop(it);
    return true;
  }

  findSpots() {
    const P = this.P;
    this.spots = [];
    for (const e of P.exits) {
      this.spots.push({ at: e.land ?? e.spot, kind: 'exit', exit: e });
      if (e.land) this.spots.push({ at: e.spot, kind: 'keep' });
    }
    for (const l of P.links) this.spots.push({ at: arrival(P, l).at, kind: 'link', link: l });
    for (const k of this.keep) this.spots.push({ at: k, kind: 'keep' });
  }
  roomOf(p: XZ) { const q = this.G.idx(p[0], p[1]); return q < 0 ? -1 : this.G.room[q]; }

  wedged(p: XZ) {
    const G = this.G, room = this.roomOf(p);
    return room >= 0 && this.clearAt(p) < BODY - 0.03 && G.near(p[0], p[1], 0.6, (q) => G.room[q] === room && this.now[q] >= BODY * 100) < 0;
  }
  clearAt(p: XZ) { return Math.min(this.fixed.gap(p[0], p[1], 1), this.things.gap(p[0], p[1], 1)); }

  arrivals() {
    for (const s of this.spots) {
      const [x, z] = s.at;
      const hits = [...new Set([...this.things.near(x, z, BODY).filter((t) => gapTo(t.b, x, z) < BODY), ...this.softs.near(x, z, 0.3).filter((t) => gapTo(t.b, x, z) < 0.2)].map((t) => t.it))];
      if (!hits.length) continue;
      this.out.faults.push({ kind: 'arrival', room: this.roomOf(s.at), at: s.at, what: `${s.kind} arrival in ${hits.map(nameOf).join(', ')}` });
      for (const it of hits) this.give(it, (b) => gapTo(b, x, z) >= 0.7, s.kind === 'exit' && it.solid);
      this.retrace();
    }
  }

   
  parts() { return (this.split ??= this.divide()); }
  private split: { comp: Int32Array; size: number[] } | null = null;
  private divide() {
    const G = this.G, need = Math.max(G.need, 27), comp = new Int32Array(G.n).fill(-1), size: number[] = [], Q = new Int32Array(G.n), F = this.now, W = G.w;
    for (let s0 = 0; s0 < G.n; s0++) {
      if (comp[s0] >= 0 || G.room[s0] < 0 || F[s0] < need) continue;
      const id = size.length;
      let t = 0;
      comp[s0] = id; Q[t++] = s0;
      for (let h = 0; h < t; h++) {
        const a = Q[h];
        let b = a + 1; if (comp[b] === -1 && F[b] >= need && G.room[b] >= 0) { comp[b] = id; Q[t++] = b; }
        b = a - 1; if (comp[b] === -1 && F[b] >= need && G.room[b] >= 0) { comp[b] = id; Q[t++] = b; }
        b = a + W; if (comp[b] === -1 && F[b] >= need && G.room[b] >= 0) { comp[b] = id; Q[t++] = b; }
        b = a - W; if (comp[b] === -1 && F[b] >= need && G.room[b] >= 0) { comp[b] = id; Q[t++] = b; }
      }
      size.push(t * G.area);
    }
    return { comp, size };
  }

  sees(a: XZ, b: XZ) {
    const L = dist(a, b);
    for (let s = 0.2; s < L - 0.2; s += 0.2) if (this.fixed.gap(a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L, 0.1) <= 0) return false;
    return true;
  }

  align(a: XZ, well: XZ, homes: XZ[]): boolean {
    const { P, G } = this;
    for (const go of staggered(P, well, 5)) {
      const done = go();
      if (done.doors.some((d) => handsOff(P, P.rooms[d.a]) || handsOff(P, P.rooms[d.b]))) { done.undo(); continue; }
      const zones = done.doors.map((d) => boxOf(d.at[0], d.at[1], -d.n[1], d.n[0], d.w, 1.6));
      const hit = [...new Set(zones.flatMap((z) => [...this.things.near(z.x, z.z, z.ex, z.ez), ...this.softs.near(z.x, z.z, z.ex, z.ez)].filter((t) => meet(t.b, z)).map((t) => t.it)))];
      const old = this.walls;
      this.walls = wallBoxes(P);
      this.lay();
      const { comp } = this.parts(), of = (p: XZ) => { const q = G.near(p[0], p[1], 0.8, (m) => comp[m] >= 0); return q < 0 ? -1 : comp[q]; };
      const c = of(a);
      if (!hit.length && c >= 0 && homes.some((h) => of(h) === c)) {
        for (const d of done.doors) for (let s = -0.8; s <= 0.8; s += G.cell / 2) for (const o of [-0.2, 0, 0.2]) {
          const k = P.grid.idx(...off(d, d.n, s, o));
          if (k >= 0 && P.cellRoom[k] >= 0 && P.block[k] === 1) { P.block[k] = 0; P.lanes.add(k); }
        }
        P.reach = P.flood(P.starts());
        this.undo.push(done.undo);
        this.out.faults.push({ kind: 'arrival', room: this.roomOf(a), at: a, what: 'link arrival with no way back' });
        this.out.shifted++;
        return true;
      }
      done.undo();
      this.walls = old;
      this.lay();
    }
    return false;
  }

  landings(home: 'up' | 'down' | null, mend = false) {
    const { P, G } = this, out = new Map<PLink, XZ>();
    const wedged = this.cautious || mend ? [] : P.exits.filter((e) => this.wedged(e.land ?? e.spot));
    if ((!home || !P.links.length) && !wedged.length) return out;
    const { comp, size } = this.parts();
    const total = size.reduce((m, n) => m + n, 0), roomy = (c: number) => c >= 0 && size[c] >= Math.min(4, total * 0.5);
    const at = (p: XZ, max = 0.6) => { const q = G.near(p[0], p[1], max, (c) => comp[c] >= 0); return q < 0 ? -1 : comp[q]; };
    const lands = (p: XZ) => {
      const here = G.idx(p[0], p[1]);
      if (here >= 0 && comp[here] >= 0) return comp[here];
      let best = -1;
      G.each(boxOf(p[0], p[1], 1, 0, 0.02, 0.02), 0.5, (q, d) => { const c = comp[q]; if (d < 0.5 && c >= 0 && (best < 0 || size[c] > size[best]) && this.sees(p, G.pt(q))) best = c; });
      return best >= 0 ? best : at(p);
    };
    const usable = (p: XZ, r: number, own = false) => {
      const got = new Set<number>(), here = own ? at(p) : -1, room = this.roomOf(p);
      G.each(boxOf(p[0], p[1], 1, 0, 2 * r, 2 * r), 0, (q) => {
        const c = comp[q];
        if (c < 0 || got.has(c)) return;
        const e = G.pt(q);
        if (here >= 0 && c !== here && (G.room[q] !== room || dist(e, p) > 1)) return;
        if (dist(e, p) <= r && this.sees(e, p)) got.add(c);
      });
      return got;
    };
    const ways = new Set<number>();
    for (const e of P.exits) { for (const c of usable(e.spot, 1.2)) ways.add(c); if (e.land) for (const c of usable(e.land, 1.2)) ways.add(c); }
    const leads = (l: PLink) => (home ? l[home] : false);
    const uses = new Map(P.links.map((l) => [l, usable(l.spot, 1.4, true)]));
    for (const l of P.links) if (leads(l)) for (const c of uses.get(l)!) ways.add(c);
    const safe = (c: number) => roomy(c) && (!ways.size || ways.has(c));

    const pick = (from: XZ, ok: (c: number) => boolean, most: number, jump = 1.5): XZ | null => {
      const s0 = G.near(from[0], from[1], jump, (q) => ok(comp[q]));
      if (s0 < 0) return null;
      const seen = G.around(this.now, [s0], most, (q) => comp[q] === comp[s0]);
      for (const want of [50, 40, 33]) {
        let best: XZ | null = null, bs = Infinity;
        for (const [q, steps] of seen) {
          if (this.now[q] < want) continue;
          const p = G.pt(q), k = P.grid.idx(p[0], p[1]);
          if (k < 0 || !P.reach[k] || P.roomAt(p[0], p[1]) < 0 || this.softs.gap(p[0], p[1], 0.4) < 0.35) continue;
          const r = P.rooms[G.room[q]];
          if (handsOff(P, r) && r.i !== this.roomOf(from)) continue;
          const score = steps * G.cell + (r.kind === 'stairs' || r.kind === 'elevator' ? 3 : 0) + (/restroom|bathroom|storage|mechanical/.test(r.kind) ? 2 : 0) + (r.doors.some((d) => d.kind !== 'open' && dist(d.at, p) < 0.8) ? 1 : 0);
          if (score < bs) { bs = score; best = p; }
        }
        if (best) return best;
      }
      return null;
    };

    for (const l of home ? P.links : []) {
      const a = arrival(P, l).at, c = lands(a), mine = uses.get(l)!;
      const stranded = ways.size > 0 && c >= 0 && !ways.has(c);
      if (mend) {
        if (stranded && this.align(a, l.spot, [...ways].map((m) => G.pt(comp.indexOf(m))))) this.again = true;
        if (this.again) return out;
        continue;
      }
      if (home && stranded && size[c] >= 12) {
        const to = pick(a, (m) => m === c, 4);
        if (to) {
          l[home] = true;
          const dead = [...mine].every((m) => size[m] < size[c]);
          if (dead && this.stairs.some((f) => f.link.room === l.room)) this.brought.set(l, to); else keepPrompt(l);
          ways.add(c);
          out.set(l, to);
          this.out.faults.push({ kind: 'arrival', room: this.roomOf(a), at: a, what: 'link arrival with no way back' });
          continue;
        }
      }
      if (!stranded) continue;
      const to = pick(l.spot, safe, 8) ?? pick(a, safe, 8) ?? pick(a, safe, 4, 8);
      if (!to) continue;
      out.set(l, to);
      this.out.faults.push({ kind: 'arrival', room: this.roomOf(a), at: a, what: 'link arrival with no way back' });
    }
    for (const e of wedged) {
      const a = e.land ?? e.spot, room = this.roomOf(a);
      const q = G.near(a[0], a[1], 3, (m) => G.room[m] === room && roomy(comp[m]) && this.now[m] >= 38 && !!P.reach[P.grid.idx(G.cx(m), G.cz(m))]);
      if (q < 0) continue;
      if (e.land) e.land = G.pt(q); else e.spot = G.pt(q);
      this.out.shifted++;
      this.out.faults.push({ kind: 'arrival', room, at: a, what: 'exit arrival wedged between walls' });
    }
    return out;
  }

   
  through(F: Uint8Array, d: Door, i: number) {
    const G = this.G, n = into(d, i), hw = d.w / 2, from: number[] = [], s0 = d.b < 0 ? 0.4 : 0;
    for (let o = -hw + 0.2; o <= hw - 0.19; o += G.cell / 2) for (const s of [s0, s0 + G.cell]) {
      const q = G.idx(...off(d, n, s, o));
      if (G.fits(F, q)) from.push(q);
    }
    if (!from.length) return false;
    const deep = this.depth(d);
    const local = (q: number): [number, number] => { const x = G.cx(q) - d.at[0], z = G.cz(q) - d.at[1]; return [x * n[0] + z * n[1], z * n[0] - x * n[1]]; };
    const seen = G.around(F, from, deep + 3, (q) => { const [s, o] = local(q); return s > -0.15 && s < deep + 0.5 && Math.abs(o) < hw + 1.6; });
    for (const q of seen.keys()) if (this.beyond(d, n, q)) return true;
    return false;
  }
  straight(d: Door, n: XZ) {
    for (let s = d.b < 0 ? 0.4 : 0; s <= this.depth(d) + this.G.cell; s += this.G.cell / 2) {
      const q = this.G.idx(...off(d, n, s));
      if (!this.G.fits(this.now, q) || this.now[q] < BODY * 100) return false;
    }
    return true;
  }
  depth(d: Door) { return d.gap + (d.b < 0 ? 1 : 0.75); }
  beyond(d: Door, n: XZ, q: number) {
    const x = this.G.cx(q) - d.at[0], z = this.G.cz(q) - d.at[1], s = x * n[0] + z * n[1], o = z * n[0] - x * n[1];
    return s >= this.depth(d) || (Math.abs(o) >= d.w / 2 + 0.6 && s > 0.3);
  }

  doors() {
    const P = this.P, G = this.G;
    for (const d of P.doors) {
      if (d.kind === 'window' || d.w > 4 || !P.rooms[d.a]?.reached || d === P.rooms[d.a].faces?.door) continue;
      for (const i of d.b < 0 ? [d.a] : [d.a, d.b]) {
        const r = P.rooms[i];
        if (!r?.reached || encloses(r) || handsOff(P, r)) continue;
        const n = into(d, i), len = this.depth(d) + 0.3, c = off(d, n, len / 2), zone = boxOf(c[0], c[1], -n[1], n[0], Math.min(d.w, 2.4), len);
        const near = this.things.near(c[0], c[1], zone.ex + BODY, zone.ez + BODY);
        if (near.some((t) => meet(t.b, zone, BODY)) && !this.straight(d, n) && !this.through(this.now, d, i) && this.through(this.base, d, i)) {
          const start = G.near(...off(d, n, d.b < 0 ? 0.5 : 0.1), 0.8, (q) => G.fits(this.base, q));
          const way = start < 0 ? null : this.path([start], (q) => this.beyond(d, n, q), { x0: d.at[0] - 5, x1: d.at[0] + 5, z0: d.at[1] - 5, z1: d.at[1] + 5 });
          if (way?.items.length) {
            this.out.faults.push({ kind: 'door', room: i, at: d.at, what: `${way.items.map(nameOf).join(', ')} in a doorway` });
            this.open(way, d.b < 0);
          }
        }
        if (d.kind === 'open' && d.w > 2.5) continue;
        const m = off(d, n, (d.gap + 0.7) / 2), core = boxOf(m[0], m[1], -n[1], n[0], Math.max(0.4, Math.min(d.w, 2) - 0.6), d.gap + 0.7);
        for (const t of this.softs.near(core.x, core.z, core.ex, core.ez)) {
          if (t.it.room !== i || !meet(t.b, core, -0.05) || !this.movable(t.it) || Array.isArray(r.src.furniture)) continue;
          this.out.faults.push({ kind: 'door', room: i, at: d.at, what: `${nameOf(t.it)} in a doorway` });
          this.give(t.it, (b) => !meet(b, zone, 0.1), false);
        }
      }
    }
  }

   
  path(from: number[], goal: (q: number) => boolean, box?: Rect): Way | null {
    const G = this.G, need = Math.round((BODY + 0.08) * 100), weight = new Map<number, number>(), owner = new Map<number, Item[]>();
    const list: Solid[] = box ? this.things.near((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2, (box.x1 - box.x0) / 2 + 0.5, (box.z1 - box.z0) / 2 + 0.5)
      : this.P.items.flatMap((it) => (it.solid && !this.gone.has(it) ? itemBoxes(it).map((b) => ({ b, it })) : []));
    for (const { b, it } of list) {
      const c = this.movable(it) ? Math.max(1, Math.round(this.cost(it) * G.cell * 2)) : Infinity;
      G.each(b, need / 100, (q, d) => {
        if (d * 100 >= need || G.room[q] < 0) return;
        weight.set(q, (weight.get(q) ?? 0) + c);
        const l = owner.get(q);
        if (!l) owner.set(q, [it]); else if (!l.includes(it)) l.push(it);
      });
    }
    const cost = new Float64Array(G.n).fill(Infinity), prev = new Int32Array(G.n).fill(-1), levels: number[][] = [[]];
    for (const q of from) { cost[q] = 0; levels[0].push(q); }
    for (let c = 0; c < levels.length; c++) {
      const L = levels[c];
      if (!L) continue;
      for (let h = 0; h < L.length; h++) {
        const q = L[h];
        if (cost[q] !== c) continue;
        if (goal(q)) {
          const items = new Set<Item>(), cells: XZ[] = [];
          for (let m = q, k = 0; m >= 0; m = prev[m], k++) {
            for (const it of owner.get(m) ?? []) items.add(it);
            if (k % 2 === 0) cells.push(G.pt(m));
          }
          return { items: [...items], cells };
        }
        for (let d = 0; d < 4; d++) {
          const m = d === 0 ? q + 1 : d === 1 ? q - 1 : d === 2 ? q + G.w : q - G.w;
          if (!G.fits(this.base, m)) continue;
          if (box) { const x = G.cx(m), z = G.cz(m); if (x < box.x0 || x > box.x1 || z < box.z0 || z > box.z1) continue; }
          const w = (weight.get(m) ?? 0) + (this.base[m] < BODY * 100 ? 1 : 0), next = c + w;
          if (w === Infinity || next >= cost[m]) continue;
          cost[m] = next; prev[m] = q;
          (levels[next] ??= []).push(m);
        }
      }
      L.length = 0;
    }
    return null;
  }

  open(way: Way, mustGo: boolean) {
    const before = this.held.length;
    this.held.push(...way.cells);
    for (const it of way.items) if (!mustGo && (this.sole(it) || Array.isArray(this.P.rooms[it.room].src.furniture)) && !this.give(it, () => true, false, true)) {
      this.held.length = before;
      this.retrace();
      return false;
    }
    for (const it of way.items) this.give(it, () => true, true, true);
    this.retrace();
    return true;
  }

  largest(cells: number[]): number[] {
    const left = new Set(cells), W = this.G.w;
    let best: number[] = [];
    for (const s of cells) {
      if (!left.delete(s)) continue;
      const q = [s];
      for (let h = 0; h < q.length; h++) for (const m of [q[h] + 1, q[h] - 1, q[h] + W, q[h] - W]) if (left.delete(m)) q.push(m);
      if (q.length > best.length) best = q;
    }
    return best;
  }

  routes() {
    const { P, G } = this, N = P.rooms.length, A = G.area, stuck = new Set<number>();
    for (let pass = 0; pass < 12; pass++) {
      const empty = new Int32Array(N), free = new Int32Array(N), got = new Int32Array(N);
      for (let q = 0; q < G.n; q++) {
        if (!this.empty[q]) continue;
        const i = G.room[q];
        empty[i]++;
        if (this.now[q] >= G.need) free[i]++;
        if (this.got[q]) got[i]++;
      }
      let did = false;
      for (const r of P.rooms) {
        const i = r.i;
        if (!r.reached || stuck.has(i) || empty[i] * A < 0.5 || r.kind === 'reserved') continue;
        const cut = got[i] === 0;
        const sliver = !cut && !encloses(r) && r.kind !== 'stairs' && got[i] * A < 3 && got[i] < free[i] * 0.3 && (free[i] - got[i]) * A > 4;
        if (!cut && !sliver) continue;
        const from: number[] = [];
        const b = r.box;
        G.each(boxOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1, 0, b.x1 - b.x0, b.z1 - b.z0), 0, (q) => {
          if (G.room[q] === i && this.empty[q] && !this.got[q] && (free[i] === 0 || this.now[q] >= G.need)) from.push(q);
        });
        const src = cut ? from : this.largest(from);
        const way = src.length ? this.path(src, (q) => !!this.got[q]) : null;
        if (!this.out.faults.some((f) => f.kind === 'cutoff' && f.room === i)) this.out.faults.push({ kind: 'cutoff', room: i, at: r.spot, what: `${r.kind} cut off${way ? ' by ' + way.items.map(nameOf).join(', ') : ''}` });
        if (!way?.items.length || (!cut && way.items.length > 4)) { stuck.add(i); continue; }
        const before = this.out.moved + this.out.dropped;
        if (!this.open(way, cut) || this.out.moved + this.out.dropped === before) { stuck.add(i); continue; }
        did = true;
        break;
      }
      if (did) continue;
      for (const w of [...P.exits.map((e) => e.land ?? e.spot), ...P.exits.map((e) => e.spot), ...P.links.map((l) => l.spot)]) {
        const key = -1 - G.idx(w[0], w[1]);
        if (stuck.has(key)) continue;
        const s = G.near(w[0], w[1], 1, (q) => !!this.empty[q]);
        if (s < 0 || G.near(w[0], w[1], 1, (q) => !!this.got[q]) >= 0) continue;
        stuck.add(key);
        const way = this.path([s], (q) => !!this.got[q]);
        this.out.faults.push({ kind: 'cutoff', room: G.room[s], at: w, what: `way in cut off${way ? ' by ' + way.items.map(nameOf).join(', ') : ''}` });
        if (way?.items.length && way.items.some((it) => !this.was.has(it))) { this.open(way, true); did = true; break; }
      }
      if (!did) break;
    }
  }

   
  shutIn(r: PRoom) {
    const G = this.G, b = r.box, out: number[] = [];
    G.each(boxOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1, 0, b.x1 - b.x0, b.z1 - b.z0), 0, (q) => {
      if (G.room[q] === r.i && this.empty[q] && !this.got[q] && this.now[q] >= G.need) out.push(q);
    });
    return out;
  }
  reachedIn(r: PRoom) {
    const G = this.G, b = r.box;
    let n = 0;
    G.each(boxOf((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2, 1, 0, b.x1 - b.x0, b.z1 - b.z0), 0, (q) => { if (G.room[q] === r.i && this.got[q]) n++; });
    return n;
  }

  pockets() {
    const { P, G } = this, A = G.area, free = new Int32Array(P.rooms.length), got = new Int32Array(P.rooms.length);
    for (let q = 0; q < G.n; q++) if (this.empty[q] && this.now[q] >= G.need) { free[G.room[q]]++; if (this.got[q]) got[G.room[q]]++; }
    for (const r of P.rooms) {
      const i = r.i, lost = free[i] - got[i];
      if (!got[i] || lost * A < 4.5 || lost < free[i] * 0.3) continue;
      if (!r.reached || encloses(r) || handsOff(P, r) || RANKED.has(r.kind) || r.kind === 'stairs' || r.kind === 'elevator' || Array.isArray(r.src.furniture)) continue;
      const shut = this.shutIn(r), pocket = this.largest(shut), size = shut.length * A;
      if (size < 5 || pocket.length * A < 3 || pocket.length < free[i] * 0.2) continue;
      const way = this.path(pocket, (q) => !!this.got[q], inset(r.box, -4));
      if (!way?.items.length || way.items.length > 4) continue;
      if (size < 25 && !DOMESTIC.has(r.kind) && way.items.some((it) => SERVING.test(nameOf(it)) || (it.kind === 'custom' && /counter|bar|reception/.test(it.src ?? '')))) continue;
      const goal = pocket[pocket.length >> 1];
      this.out.faults.push({ kind: 'pocket', room: i, at: G.pt(goal), what: `${r.kind} floor shut off by ${way.items.map(nameOf).join(', ')}` });
      const had = this.reachedIn(r), enough = () => this.reachedIn(r) - had >= Math.max(pocket.length * 0.5, shut.length * 0.4);
      const pinch = way.items[0], near = [...new Set(this.things.near(pinch.x, pinch.z, 2.5).map((t) => t.it))]
        .filter((it) => it.room === i && !way.items.includes(it) && this.movable(it) && way.cells.some((c) => gapTo(foot(it), c[0], c[1]) < 0.6))
        .sort((m, n) => this.cost(m) - this.cost(n));
      const order = [...way.items, ...near.slice(0, 2)].filter((it) => it.room === i && !this.was.has(it) && !this.gone.has(it));
      let done = false;
      for (const it of order) if ((done = this.reseat(it, r, enough))) break;
      if (done) continue;
      const only = (it: Item) => [DESKS, /sofa/].some((re) => re.test(it.kind) && !this.byRoom[i].some((o) => o !== it && o.solid && re.test(o.kind) && !this.gone.has(o) && !way.items.includes(o)));
      const spare = order.filter((it) => !DEAR.test(it.kind) && !only(it)).sort((m, n) => this.cost(m) - this.cost(n));
      const without = (list: Item[], f: () => boolean) => {
        const old = list.flatMap(itemBoxes);
        for (const it of list) this.lift(it);
        for (const b of old) this.refresh(b);
        this.retrace();
        const ok = f();
        if (ok) for (const it of list) this.drop(it);
        else { for (const it of list) this.place(it); for (const b of old) this.refresh(b); this.retrace(); }
        return ok;
      };
      for (const it of spare) if ((done = without([it], enough))) break;
      if (done || !spare.length) continue;
      const rest = order.filter((it) => !spare.includes(it));
      outer: for (const it of spare.slice(0, 2)) for (const o of rest.slice(0, 2)) if ((done = without([it], () => this.reseat(o, r, enough)))) break outer;
      if (done || spare.length < 2) continue;
      const some = spare.slice(0, 2);
      if (!without(some, enough) && rest[0]) without(some, () => this.reseat(rest[0], r, enough));
    }
  }

  private pose(group: Item[], from: [number, number, number][], x: number, z: number, turn: number) {
    const c = Math.cos(turn), s = Math.sin(turn), [ox, oz] = from[0];
    group.forEach((o, k) => {
      const [px, pz, yaw] = from[k], u = px - ox, v = pz - oz;
      o.x = x + u * c + v * s; o.z = z - u * s + v * c; o.yaw = yaw + turn;
    });
  }

  reseat(it: Item, r: PRoom, enough: () => boolean) {
    if (this.cautious || /^(toilet|stall|shower|urinal|vanity|sink)$/.test(it.kind)) return false;
    const group = [it, ...this.riders(it), ...this.seats(it)], from = group.map((o) => [o.x, o.z, o.yaw] as [number, number, number]);
    const [x0, z0, yaw0] = from[0], back = this.backed(it), old = itemBoxes(it);
    const cands: { x: number; z: number; turn: number; cost: number }[] = [];
    const add = (x: number, z: number, turn: number, cost: number) => { const d = Math.hypot(x - x0, z - z0); if (d <= 7) cands.push({ x, z, turn, cost: cost + d + (turn ? 1 : 0) }); };
    const c = Math.cos(yaw0), s = Math.sin(yaw0);
    for (let u = -2; u <= 2.01; u += 0.25) for (let v = -2; v <= 2.01; v += 0.25) {
      if ((Math.abs(u) < 0.1 && Math.abs(v) < 0.1) || (back && Math.abs(v) > 0.1)) continue;
      add(x0 + u * c + v * s, z0 - u * s + v * c, 0, 0);
    }
    const bed = /bed/.test(it.kind);
    for (const w of r.walls) {
      if (w.len < Math.min(it.w, it.d)) continue;
      const sg = w.left === r.i ? 1 : -1, o = w.left < 0 || w.right < 0 ? 0.04 : HALF + 0.04, nx = -w.dz * sg, nz = w.dx * sg;
      const face = Math.atan2(-nx, -nz);
      for (const k of bed ? [0, 1, -1] : back || it.h > 1.1 ? [0] : [0, 1]) {
        const yaw = face + (k * Math.PI) / 2, wide = k ? it.d : it.w, deep = k ? it.w : it.d;
        if (w.len < wide) continue;
        let turn = yaw - yaw0; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        if (Math.abs(turn) < 0.01) turn = 0;
        const n = Math.max(0, Math.ceil((w.len - wide) / 0.5));
        for (let j = 0; j <= n; j++) {
          const t = wide / 2 + 0.1 + (n ? ((w.len - wide - 0.2) * j) / n : (w.len - wide) / 2 - 0.1), d = o + deep / 2;
          add(w.a[0] + w.dx * t + nx * d, w.a[1] + w.dz * t + nz * d, turn, 0.5);
        }
      }
    }
    cands.sort((m, n) => m.cost - n.cost);
    const sitters = this.npcs.map((n) => [n, group.findIndex((o) => n.role === 'sit' && n.x === o.x && n.z === o.z)] as const).filter(([, k]) => k >= 0);
    for (const o of group) this.lift(o);
    for (const b of old) this.refresh(b);
    let found = false;
    const tried: typeof cands = [];
    for (const q of cands) {
      if (tried.length >= 30) break;
      if (tried.some((o) => Math.abs(o.turn - q.turn) < 0.1 && Math.hypot(o.x - q.x, o.z - q.z) < 0.45)) continue;
      this.pose(group, from, q.x, q.z, q.turn);
      if (!this.roomFor(group, 0, 0, () => true, true)) continue;
      if (back && it.y + it.h > 0.9 && !bed && this.overWindow(it, 0, 0)) continue;
      tried.push(q);
      const now = itemBoxes(it).map((b) => boxOf(b.x, b.z, b.ux, b.uz, 2 * b.hx + 0.12, 2 * b.hz + 0.12));
      for (const b of now) this.things.add({ b, it });
      for (const b of now) this.refresh(b);
      this.retrace();
      if (enough()) { found = true; break; }
      this.lift(it);
      for (const b of now) this.refresh(b);
    }
    if (!found) {
      this.pose(group, from, x0, z0, 0);
      for (const o of group) this.place(o);
      for (const b of old) this.refresh(b);
      this.retrace();
      return false;
    }
    const wide = itemBoxes(it).map((b) => boxOf(b.x, b.z, b.ux, b.uz, 2 * b.hx + 0.12, 2 * b.hz + 0.12));
    this.lift(it);
    group.forEach((o, k) => { this.was.set(o, [from[k][0], from[k][1]]); this.facing.set(o, from[k][2]); this.place(o); });
    for (const b of wide) this.refresh(b);
    this.retrace();
    for (const [n, k] of sitters) { n.x = group[k].x; n.z = group[k].z; n.yaw += group[k].yaw - from[k][2]; }
    this.out.moved++;
    return true;
  }
}

function restamp(P: Plan, touched: Rect[]) {
  const near = P.items.filter((it) => it.solid).map((it) => inset(itemRect(it), -0.3)).filter((q) => touched.some((t) => overlaps(q, t)));
  const mark = (q: Rect, a: number, b: number) => P.grid.forRect(q, (k) => { if (P.block[k] === a && P.cellRoom[k] >= 0 && !P.lanes.has(k)) P.block[k] = b; });
  for (const t of touched) mark(t, 2, 0);
  for (const q of near) mark(q, 0, 2);
}

function builtSpot(P: Plan, stairs: Stair[], l: PLink): { spot: XZ; n: XZ } | null {
  const r = P.rooms[l.room];
  if (!r || r.kind === 'elevator' || stairs.some((s) => s.link.room === l.room)) return null;
  const face = (p: XZ, need: number) => {
    let best: { x: number; z: number; n: XZ; d: number } | null = null;
    for (const w of r.walls) {
      if (w.len < need) continue;
      const q = segDist(p[0], p[1], w.a, w.b), t = clamp(q.t * w.len, need / 2, w.len - need / 2);
      if (w.cuts.some((c) => c.t0 < t + need / 2 && c.t1 > t - need / 2) || (best && q.d >= best.d)) continue;
      const sg = w.left === r.i ? 1 : -1, o = w.left < 0 || w.right < 0 ? 0 : HALF;
      best = { x: w.a[0] + w.dx * t - w.dz * sg * o, z: w.a[1] + w.dz * t + w.dx * sg * o, n: [-w.dz * sg, w.dx * sg], d: q.d };
    }
    return best;
  };
  const f = face(l.at, 2) ?? face(l.spot, 1.4), s = f && P.spotNear(f.x + f.n[0], f.z + f.n[1], r.i, 3);
  return f && s ? { spot: s, n: f.n } : null;
}

function run(P: Plan, stairs: Stair[], keep: XZ[], npcs: Npc[], cautious: boolean, home: 'up' | 'down' | null, undo: (() => void)[]): Cleared {
  const F = new Floor(P, stairs, keep, npcs, cautious);
  F.undo = undo;
  const planned = P.links.map((l) => ({ spot: l.spot, n: l.n }));
  const asBuilt = () => P.links.forEach((l, i) => { Object.assign(l, planned[i]); Object.assign(l, builtSpot(P, stairs, l)); });
  asBuilt();
  F.findSpots();
  F.routes();
  F.pockets();
  F.doors();
  F.arrivals();
  const touched: Rect[] = [];
  for (const it of P.items) {
    if (!it.solid) continue;
    const was = F.was.get(it);
    if (was) touched.push(inset(itemRect({ ...it, x: was[0], z: was[1], yaw: F.facing.get(it) ?? it.yaw }), -0.3));
    if (was || F.gone.has(it)) touched.push(inset(itemRect(it), -0.3));
  }
  if (F.gone.size || F.was.size) {
    P.items = P.items.filter((it) => !F.gone.has(it));
    if (touched.length) {
      const was = P.reach;
      restamp(P, touched);
      P.reach = P.flood(P.starts());
      const lost = () => { for (let k = 0; k < was.length; k++) if (was[k] && !P.reach[k] && !P.block[k]) return true; return false; };
      if (lost()) {
        const again: Rect[] = [];
        for (const it of F.was.keys()) if (it.solid && !F.gone.has(it) && !F.facing.has(it)) { again.push(inset(itemRect(it), -0.3)); F.drop(it); F.out.moved--; }
        if (again.length) {
          P.items = P.items.filter((it) => !F.gone.has(it));
          restamp(P, again);
          P.reach = P.flood(P.starts());
          F.retrace();
        }
      }
      for (const r of P.rooms) if (r.reached && !P.reach[P.grid.idx(r.spot[0], r.spot[1])]) r.spot = P.spotNear(r.spot[0], r.spot[1], r.i, 20) ?? r.spot;
      asBuilt();
    }
    for (const it of F.gone) for (let k = npcs.length - 1; k >= 0; k--) if (npcs[k].role === 'sit' && npcs[k].x === it.x && npcs[k].z === it.z) npcs.splice(k, 1);
  }
  if (home && !cautious && P.links.some((l) => staggered(P, l.spot, 5).length)) for (let n = 0; n < 3; n++) { F.again = false; F.landings(home, true); if (!F.again) break; }
  const safe = F.landings(home);
  P.links.forEach((l, i) => {
    const held = safe.get(l), brought = F.brought.get(l);
    if (brought) planned[i].spot = brought;
    if (held) {
      F.out.shifted++;
      holdStand(l, [planned[i].spot, l.spot], held, onward(P, held, arrival(P, l).yaw));
    }
    Object.assign(l, planned[i]);
  });
  return F.out;
}

export function clearWay(P: Plan, stairs: Stair[], keep: XZ[], npcs: Npc[], cautious = false, home: 'up' | 'down' | null = null): Cleared | null {
  if (P.root < 0 || !P.rooms.length) return null;
  const items = P.items, at = items.map((it) => [it.x, it.z, it.yaw]), people = npcs.map((n) => [n, n.x, n.z, n.yaw] as const);
  const block = P.block.slice(), reach = P.reach, spots = P.rooms.map((r) => r.spot);
  const exits = P.exits.map((e) => [e.spot, e.land] as const), links = P.links.map((l) => [l.spot, l.n, l.up, l.down] as const);
  const lanes = P.lanes.size, undo: (() => void)[] = [];
  try { return run(P, stairs, keep, npcs, cautious, home, undo); }
  catch (err) {
    console.warn('[interiors] could not clear the way', err);
    for (const u of undo.reverse()) u();
    if (P.lanes.size > lanes) for (const k of [...P.lanes].slice(lanes)) P.lanes.delete(k);
    items.forEach((it, i) => { [it.x, it.z, it.yaw] = at[i]; });
    P.items = items; P.block.set(block); P.reach = reach;
    P.rooms.forEach((r, i) => (r.spot = spots[i]));
    P.exits.forEach((e, i) => { e.spot = exits[i][0]; if (exits[i][1]) e.land = exits[i][1]; });
    P.links.forEach((l, i) => { [l.spot, l.n, l.up, l.down] = links[i]; keepPrompt(l, false); });
    npcs.length = 0;
    for (const [n, x, z, yaw] of people) { n.x = x; n.z = z; n.yaw = yaw; npcs.push(n); }
    return null;
  }
}

export function clearStaged(P: Plan, stairs: Stair[], ways: { spot: XZ; exit?: Exit }[], npcs: Npc[], homes: number, beside: boolean, L?: InteriorLayout) {
  if (homes) return;
  const street = L ? L.floors.indexOf(groundFloor(L)) : -1;
  clearWay(P, stairs, ways.filter((w) => !w.exit).map((w) => w.spot), npcs, beside, street < 0 || street === P.index ? null : P.index < street ? 'up' : 'down');
}
