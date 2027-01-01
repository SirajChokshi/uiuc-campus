import { RAPIER } from '../../../core/physics.ts';
import { addSeatKeep, seatCost, seatDone, seatJob, seatSpend, type SeatKeep } from '../../../core/seat-keep.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { CELL, SeatFinder, Soup, Space, declaredSeats, gi, gj, gx, gz, hasSeats, key, under, type SeatCollider, type SeatFound } from './seat-colliders.js';
import { gapAt, intoGap, wayOut } from './seat-gaps.ts';
import { tooNarrow, walkView } from './seat-walk.js';
import { WAY_CELLS, openFloors, openSpots, openStairs, spotsOf, stairsOf, type SeatSpot, type SeatStair } from './seat-ways.js';

const OVER = 2, UNDER = 0.3;
const RIM = 4;
const BODY = 0.27, SLACK = 0.08, FOOT = 0.04;
const OFF = 4;
const NEAR = 8;

type Span = [number, number, number];
interface Box { c: { x: number; y: number; z: number }; s: { x: number; y: number; z: number }; yaw: number }
interface Solid { v: ArrayLike<number>; i: ArrayLike<number>; o?: number[] }
export interface SeatWay { at: [number, number, number]; what: string; id: number }

export class SeatCells implements SeatKeep {
  count: number;
  ways: SeatWay[] = [];
  private cells = new Map<number, Span[]>();
  private open = new Map<number, [number, number][]>();
  private area = new Set<number>();
  private o: readonly number[];
  private on: () => boolean;
  private S: Space;

  constructor(S: Space, found: SeatFound, origin: readonly number[], on: () => boolean = () => true) {
    this.S = S; this.o = origin; this.on = on; this.count = 0;
    for (const p of found.pieces) { const g = this.add(p); while (!g.next().done); }
  }

  *add(p: SeatCollider): Generator<void> {
    const S = this.S, rim = new Set<number>(), around = new Map<number, { i: number; j: number; d: number; y: number; hi: number }>();
    let n = 0;
    for (const c of p.cells.values()) { if (++n % 200 === 0) yield; if (!p.cells.has(key(c.i + 1, c.j)) || !p.cells.has(key(c.i - 1, c.j)) || !p.cells.has(key(c.i, c.j + 1)) || !p.cells.has(key(c.i, c.j - 1))) rim.add(key(c.i, c.j)); }
    const put = (i: number, j: number, lo: number, hi: number) => {
      const k = key(i, j), l = this.cells.get(k);
      if (l) l.push([lo, hi, p.id]); else this.cells.set(k, [[lo, hi, p.id]]);
      this.area.add(key(Math.floor(gx(i)), Math.floor(gz(j))));
    };
    for (const c of p.cells.values()) {
      if (++n % 4 === 0) yield;
      let hi = c.y + OVER;
      for (const [y, f] of S.column(gx(c.i), gz(c.j))) if (f && y > c.y + 0.5 && y < hi) { hi = y - 0.05; break; }
      const lo = p.kind === 'outline' ? (c.base ?? p.floor) - UNDER : p.desk || p.table ? p.floor - UNDER : Math.max(p.floor - UNDER, Math.min(c.y - 0.6, c.y - p.height + 0.15));
      put(c.i, c.j, lo, hi);
      if (!rim.has(key(c.i, c.j))) continue;
      for (let a = -RIM; a <= RIM; a++) for (let b = -RIM; b <= RIM; b++) {
        const d = Math.hypot(a, b) * CELL, k = key(c.i + a, c.j + b);
        if (!d || d > RIM * CELL || p.cells.has(k)) continue;
        const was = around.get(k);
        if (!was || d < was.d || (d === was.d && c.y < was.y)) around.set(k, { i: c.i + a, j: c.j + b, d, y: c.y, hi });
      }
    }
    for (const { i, j, d, y, hi } of around.values()) {
      if (++n % 8 === 0) yield;
      const beside = under(S, gx(i), gz(j), y + 0.5, 1);
      if (beside !== null && beside > y + 0.1) continue;
      const near = Math.min(BODY, Math.max(0, d - CELL)), rest = y - (BODY - Math.sqrt(BODY * BODY - near * near)) - SLACK;
      if (beside !== null && beside >= rest - 0.03) { if (d < 0.15) put(i, j, y - 0.45, hi); continue; }
      const low = Math.max(y - BODY - SLACK, beside === null ? -Infinity : beside + FOOT);
      put(i, j, Math.min(low, rest), hi);
    }
    this.count++;
  }

  *drop(p: SeatCollider): Generator<void> {
    let n = 0;
    const b = p.box;
    if (!b) return;
    for (let i = gi(b[0]) - RIM - 1; i <= gi(b[3]) + RIM + 1; i++) for (let j = gj(b[2]) - RIM - 1; j <= gj(b[5]) + RIM + 1; j++) {
      if (++n % 300 === 0) yield;
      const k = key(i, j), l = this.cells.get(k);
      if (!l) continue;
      const left = l.filter((s) => s[2] !== p.id);
      if (left.length) this.cells.set(k, left); else this.cells.delete(k);
    }
    this.count--;
  }

  carve(path: readonly number[][], what: string) {
    for (const [x, y, z] of path) {
      const i = gi(x), j = gj(z), id = this.cells.get(key(i, j))?.find(([lo, hi]) => y >= lo && y <= hi)?.[2];
      if (id !== undefined && !this.ways.some((w) => w.id === id)) this.ways.push({ at: [x, y, z], what, id });
      for (let a = -WAY_CELLS; a <= WAY_CELLS; a++) for (let b = -WAY_CELLS; b <= WAY_CELLS; b++) {
        if (Math.hypot(a, b) > WAY_CELLS) continue;
        const k = key(i + a, j + b), l = this.open.get(k);
        if (!l) this.open.set(k, [[y - 0.5, y + 0.6]]);
        else if (!l.some(([lo, hi]) => lo <= y - 0.4 && hi >= y + 0.5)) l.push([y - 0.5, y + 0.6]);
      }
    }
  }

  opened(x: number, y: number, z: number) {
    if (!this.open.size) return false;
    const l = this.open.get(key(gi(x - this.o[0]), gj(z - this.o[2])));
    if (!l) return false;
    const h = y - this.o[1];
    for (const [lo, hi] of l) if (h >= lo && h <= hi) return true;
    return false;
  }

  around(a: readonly number[], b: readonly number[]) {
    for (let i = Math.floor(Math.min(a[0], b[0])) - 4; i <= Math.max(a[0], b[0]) + 4; i++)
      for (let j = Math.floor(Math.min(a[2], b[2])) - 4; j <= Math.max(a[2], b[2]) + 4; j++) if (this.area.has(key(i, j))) return true;
    return false;
  }

  holds(x: number, y: number, z: number) {
    if (!this.on()) return false;
    const l = this.cells.get(key(gi(x - this.o[0]), gj(z - this.o[2])));
    if (!l) return false;
    const h = y - this.o[1];
    for (const [lo, hi] of l) if (h >= lo && h <= hi) return !this.opened(x, y, z);
    return false;
  }

  hangs(x: number, y: number, z: number) {
    const u = x - this.o[0], h = y - this.o[1], v = z - this.o[2];
    if (under(this.S, u, v, h + 0.15, 0.35) !== null) return false;
    for (let a = -RIM; a <= RIM; a++) for (let b = -RIM; b <= RIM; b++) if (this.holds(x + a * CELL, y + 0.1, z + b * CELL)) return true;
    return false;
  }

  spans(): [number, string][] {
    const out: [number, string][] = [];
    for (const [k, l] of this.cells) out.push([k, l.map(([lo, hi]) => `${lo.toFixed(3)} ${hi.toFixed(3)}`).sort().join(',') + '|' + (this.open.get(k) ?? []).map(([lo, hi]) => `${lo.toFixed(3)} ${hi.toFixed(3)}`).sort().join(',')]);
    return out.sort((a, b) => a[0] - b[0]);
  }

  off(x: number, y: number, z: number, holds = (a: number, b: number, c: number) => this.holds(a, b, c)) {
    for (let r = CELL; r <= OFF; r += CELL) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, ux = Math.cos(a), uz = Math.sin(a);
      if (holds(x + ux * r, y, z + uz * r)) continue;
      const px = x + ux * (r + 0.25), pz = z + uz * (r + 0.25);
      if (holds(px, y, pz) || under(this.S, px - this.o[0], pz - this.o[2], y - this.o[1] + 0.4, 2) === null) continue;
      if (this.S.walled(x - this.o[0], z - this.o[2], px - this.o[0], pz - this.o[2], y - this.o[1])) continue;
      return { x: ux, z: uz };
    }
    return null;
  }
}

function boxMesh({ c, s, yaw }: Box) {
  const v = new Float32Array(24), i = new Uint32Array(36), co = Math.cos(yaw), si = Math.sin(yaw);
  for (let k = 0; k < 8; k++) {
    const x = (k & 1 ? 0.5 : -0.5) * s.x, y = (k & 2 ? 0.5 : -0.5) * s.y, z = (k & 4 ? 0.5 : -0.5) * s.z;
    v[k * 3] = c.x + co * x + si * z; v[k * 3 + 1] = c.y + y; v[k * 3 + 2] = c.z - si * x + co * z;
  }
  let b = 0;
  for (const q of [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]) { i.set([q[0], q[1], q[2], q[0], q[2], q[3]], b); b += 6; }
  return { v, i };
}

export class SeatSearch {
  K!: SeatFinder;
  cells!: SeatCells;
  S: Space;
  spots: SeatSpot[];
  stairs: SeatStair[];
  private todo: Generator<void>[] = [];
  private find: Generator<void> | null = null;
  private guard: Generator<void> | null = null;
  private walks = new Map<string, unknown>();
  private checked = -1;
  private dirty = false;
  private C: Soup | null;
  private o: readonly number[];
  private spec: HeroSpec;
  private lib: { entries: Map<string, unknown> } | null;
  private links: unknown[];
  private on?: () => boolean;
  private follows: boolean;
  private near: SeatSearch | null = null;
  private at: [number, number, number] | null = null;
  private began = false;
  private turn = 0;
  private was: { cells: SeatCells; pieces: SeatCollider[]; owner: SeatFinder['owner'] } | null = null;
  private first: SeatCollider[] = [];
  private shown: SeatCollider[] | null = null;
  private apart: ReturnType<Soup['walksApart']> | null = null;

  constructor(S: Space, spec: HeroSpec, lib: { entries: Map<string, unknown> } | null, origin: readonly number[], on?: () => boolean, links: unknown[] = [], follows = spec.id.startsWith('int_sc_')) {
    this.S = S; this.o = origin; this.spec = spec; this.lib = lib; this.links = links; this.on = on; this.follows = follows;
    this.C = S.C instanceof Soup ? S.C : null;
    this.spots = spotsOf(spec, links);
    this.stairs = stairsOf(spec);
    this.begin();
    const holds = (x: number, y: number, z: number) => this.holds(x, y, z);
    this.view = {
      holds: (x, y, z) => (on ? on() : true) && holds(x - origin[0], y - origin[1], z - origin[2]),
      off: (x, y, z) => this.cells.off(x - origin[0], y - origin[1], z - origin[2], holds),
      hangs: (x, y, z) => this.cells.hangs(x - origin[0], y - origin[1], z - origin[2]) || !!this.near?.cells.hangs(x - origin[0], y - origin[1], z - origin[2]),
    };
    const off = this.view.off;
    const owner = (i: number, j: number, y: number) => this.K.owner(i, j, y) ?? this.was?.owner(i, j, y) ?? this.near?.K.owner(i, j, y);
    const around = (u: number, h: number, v: number) => {
      const a: [number, number, number] = [u, h, v];
      return this.cells.around(a, a) || !!this.was?.cells.around(a, a) || !!this.near?.cells.around(a, a);
    };
    Object.assign(this.view, {
      off: (x: number, y: number, z: number) => intoGap(this.S, owner, x - origin[0], y - origin[1], z - origin[2]) ?? off(x, y, z),
      gap: (x: number, y: number, z: number) => {
        if (on && !on()) return null;
        const u = x - origin[0], h = y - origin[1], v = z - origin[2], S = this.S;
        if (!around(u, h, v) || owner(gi(u), gj(v), h + 0.8)) return null;
        const f = under(S, u, v, h + 0.1, 1.6);
        if (f === null || S.column(u, v).some(([t]) => t > f + 0.42 && t < f + 1.6)) return null;
        const g = gapAt(S, owner, u, v, f);
        return g && { ...g, x: g.x + origin[0], z: g.z + origin[2], tight: tooNarrow(g.width) };
      },
      way: (x: number, y: number, z: number) => {
        if (on && !on()) return null;
        const u = x - origin[0], h = y - origin[1], v = z - origin[2], S = this.S;
        if (!around(u, h, v)) return null;
        const w = wayOut(S, owner, u, under(S, u, v, h + 0.1, 1.6) ?? h, v, (a, b, c) => !holds(a, b + 0.02, c));
        return w && { over: w.over, path: w.path.map(([a, b, c]): [number, number, number] => [a + origin[0], b + origin[1], c + origin[2]]) };
      },
      floor: (x: number, y: number, z: number) => {
        if (on && !on()) return null;
        const u = x - origin[0], h = y - origin[1], v = z - origin[2];
        if (!around(u, h, v) || owner(gi(u), gj(v), h + 0.8)) return null;
        const f = under(this.S, u, v, h + 0.42, 1.9);
        return f === null || holds(u, f + 0.02, v) ? null : f + origin[1];
      },
    } satisfies Partial<SeatKeep>);
  }
  view: SeatKeep;
  seats!: unknown[];

  private begin() {
    const S = this.S;
    this.cells = new SeatCells(S, { pieces: [], tiers: [] }, [0, 0, 0]);
    this.walks = new Map(); this.guard = null; this.checked = -1; this.dirty = false; this.began = false;
    this.K = new SeatFinder(S, this.spec, this.lib, (this.seats = declaredSeats(this.spec)), (p) => { this.todo.push(this.close(p)); }, (p) => { this.todo.push(this.cells.drop(p)); });
    S.needed = (p, f) => this.spots.some(({ at }) => Math.abs(at[1] - f) < 1 && p.cells.has(key(gi(at[0]), gj(at[2]))));
    this.find = this.K.run();
  }

  private holds(x: number, y: number, z: number) {
    if (this.cells.holds(x, y, z)) return true;
    if (!this.was && !this.near) return false;
    if (this.cells.opened(x, y, z)) return false;
    return !!this.was?.cells.holds(x, y, z) || !!this.near?.cells.holds(x, y, z);
  }

  get found(): SeatCollider[] {
    if (this.was) return this.was.pieces;
    if (this.near) return this.near.K.pieces;
    if (!this.first.length) return this.K.pieces;
    if (!this.shown) {
      const lead = new Set<SeatCollider>();
      for (const p of this.first) {
        const c = p.cells.values().next().value, o = c && this.K.owner(c.i, c.j, c.y);
        if (o) lead.add(this.K.pieces[o.id]);
      }
      this.shown = [...lead, ...this.K.pieces.filter((p) => !lead.has(p))];
    }
    return this.shown;
  }
  get count() { return this.was ? this.was.cells.count : this.near ? Math.max(this.near.cells.count, this.cells.count) : this.cells.count; }
  get ways() { return this.was ? this.was.cells.ways : this.cells.ways; }

  pending(x: number, y: number, z: number, reach: number) {
    return this.K.pending(x, y, z, reach) && (!this.near || this.near.K.pending(x, y, z, reach));
  }

  private *close(p: SeatCollider) {
    yield* this.cells.add(p);
    const b = p.box!;
    yield* openSpots(this.S, this.K, this.cells, this.spots.filter(({ at }) => at[0] > b[0] - 0.5 && at[0] < b[3] + 0.5 && at[2] > b[2] - 0.5 && at[2] < b[5] + 0.5));
    this.dirty = true;
  }

  look(x: number, y: number, z: number) {
    if (this.follows) { this.K.look(x - this.o[0], y - this.o[1], z - this.o[2]); return; }
    this.at = [x, y, z];
    if (!this.busy) return;
    this.follow();
  }

  private follow() {
    if (!this.at) return;
    if (!this.near) {
      const n = new SeatSearch(new Space(this.S.C, this.S.W), this.spec, this.lib, this.o, this.on, this.links, true);
      n.K.reach = NEAR;
      n.beside = true;
      this.near = n;
    }
    this.near.look(...this.at);
  }
  private beside = false;

  arrive(solids: readonly Solid[], first: boolean) {
    const C = this.C;
    if (!C) return;
    const self = this;
    if (!this.follows && !first && this.began) this.restart();
    const g = (function* () {
      const boxes: number[][] = [];
      for (const s of solids) {
        const b = yield* C.add(s.v, s.i, s.o ?? self.o);
        if (b[0] > b[3]) continue;
        const l = boxes.at(-1);
        if (l && b[0] < l[3] + 1 && b[3] > l[0] - 1 && b[1] < l[4] + 1 && b[4] > l[1] - 1 && b[2] < l[5] + 1 && b[5] > l[2] - 1) {
          for (let k = 0; k < 3; k++) { l[k] = Math.min(l[k], b[k]); l[k + 3] = Math.max(l[k + 3], b[k + 3]); }
        } else boxes.push(b);
      }
      if (first) { if (self.near) { self.near.S.clear(); } return; }
      if (!self.follows) {
        self.S.clear(); self.S.release();
        for (const b of boxes) self.near?.later(b);
        self.follow();
        return;
      }
      self.walks = new Map(); self.guard = null; self.checked = -1;
      for (const b of boxes) yield* self.K.arrived(b);
      self.find = self.K.run();
      self.dirty = true;
    })();
    this.adding.add(g);
    this.todo.push(g);
  }

  private later(b: number[]) {
    const self = this;
    this.todo.push((function* () {
      self.walks = new Map(); self.guard = null; self.checked = -1; self.apart = null;
      yield* self.K.arrived(b);
      self.find = self.K.run();
      self.dirty = true;
    })());
  }

  private restart() {
    if (!this.was) this.was = { cells: this.cells, pieces: this.K.pieces, owner: this.K.owner };
    this.todo = this.todo.filter((g) => this.adding.has(g));
    this.S = new Space(this.S.C, this.S.W);
    this.shown = null;
    this.begin();
  }
  private adding = new WeakSet<Generator<void>>();

  private settle() {
    if (this.was) {
      const sign = (p: SeatCollider) => `${p.kind} ${p.cells.size} ${p.floor} ${p.top} ${p.box} ${p.furniture ?? ''}`;
      const old = new Map(this.was.pieces.map((p) => [sign(p), p]));
      this.K.pieces = this.K.pieces.map((p) => {
        const q = old.get(sign(p));
        if (!q || ![...p.cells].every(([k, c]) => q.cells.get(k)?.y === c.y)) return p;
        old.delete(sign(p));
        for (const k of Object.keys(q)) if (!(k in p)) delete (q as unknown as Record<string, unknown>)[k];
        return Object.assign(q, p);
      });
      for (const q of old.values()) q.gone = true;
      this.was = null;
    }
    if (this.near) {
      if (!this.first.length) this.first = this.near.K.pieces.slice(0, 20);
      this.near = null;
    }
    this.shown = null;
  }

  get busy() { return this.todo.length > 0 || !!this.find || !!this.guard || this.dirty; }

  private *protect() {
    this.dirty = false;
    this.checked = this.K.pieces.length;
    if (this.C && !this.find) this.S.clear();
    const walks = this.C ? (this.beside ? (this.apart ??= this.C.walksApart()) : this.C.walks()) : walkView(this.S.C);
    const { S, K } = this;
    walks.rows = (x, y, z) => {
      const g = gapAt(S, K.owner, x, z, y);
      return !!g && tooNarrow(g.width);
    };
    yield* openStairs(walks, this.cells, this.stairs, this.walks);
    if (this.C && !this.find) this.S.release();
    if (!this.find || (this.beside && this.K.far)) { yield* openFloors(this.S, this.K, this.cells, this.spots); if (this.C && !this.find) this.S.release(); }
  }

  step() {
    if (this.todo.length) {
      if (this.todo[0].next().done) this.todo.shift();
      return true;
    }
    if (this.beside && this.K.far && !this.guard) {
      if (!this.dirty) return false;
      this.guard = this.protect();
      return true;
    }
    if (this.near && ++this.turn % 8 !== 0 && this.near.step()) return true;
    if (this.guard) {
      if (this.guard.next().done) this.guard = null;
      return true;
    }
    if (this.find) {
      this.began = true;
      if (this.follows && this.dirty && this.checked < 0 && this.K.at && this.K.job && this.K.away(this.K.job) > NEAR) { this.guard = this.protect(); return true; }
      if (this.find.next().done) { this.find = null; if (this.K.alive) this.dirty = true; }
      return true;
    }
    if (this.dirty) { this.guard = this.protect(); return true; }
    if (this.near || this.was) this.settle();
    return false;
  }
}

export function* seatCells(spec: HeroSpec, solids: readonly Solid[], boxes: readonly Box[], lib: { entries: Map<string, unknown> } | null, on?: () => boolean): Generator<void, SeatKeep & { count: number; ways: SeatWay[] }> {
  const s = new SeatSearch(new Space(new Soup()), spec, lib, spec.origin, on);
  s.arrive([...solids, ...boxes.map(boxMesh)], true);
  while (s.step()) yield;
  return { ...s.view, count: s.cells.count, ways: s.cells.ways };
}

function solidOf(c: RAPIER.Collider): { solid: Solid; mark: string } | null {
  if (typeof c.shapeType !== 'function' || c.isValid?.() === false) return null;
  const t = c.translation(), q = c.rotation();
  if (c.shapeType() === RAPIER.ShapeType.Cuboid) {
    const h = c.halfExtents();
    if (!h) return null;
    const yaw = 2 * Math.atan2(q.y, q.w);
    return { solid: boxMesh({ c: t, s: { x: h.x * 2, y: h.y * 2, z: h.z * 2 }, yaw }), mark: `b ${[t.x, t.y, t.z, h.x, h.y, h.z, yaw].map((v) => v.toFixed(3)).join(' ')}` };
  }
  if (c.shapeType() !== RAPIER.ShapeType.TriMesh) return null;
  const v = c.vertices(), i = c.indices();
  if (!i || !v.length || !i.length) return null;
  let sum = 0;
  for (let k = 0; k < 32; k++) sum += v[Math.floor((k * v.length) / 32)] * (k + 1);
  const mark = `m ${v.length} ${i.length} ${sum.toFixed(2)} ${t.x.toFixed(3)} ${t.y.toFixed(3)} ${t.z.toFixed(3)}`;
  return { solid: { v, i, o: [t.x, t.y, t.z] }, mark };
}

interface Known { search: SeatSearch; marks: Set<string>; fresh: boolean }
const known = new WeakMap<object, Known>();
const shown = new WeakMap<object, Set<Visit>>();
const G = globalThis as { __seatKeeps?: Map<string, unknown>; __seatKeep?: unknown; __seatCost?: unknown };
const lastShown = () => [...(G.__seatKeeps?.values() ?? [])].at(-1);
const NO_COLS: readonly RAPIER.Collider[] = [];
const never = () => false;
const nothing = () => {};

class Seen {
  id: string;
  private visit: Visit;
  constructor(id: string, visit: Visit) { this.id = id; this.visit = visit; }
  get count() { return this.visit.had?.search.count ?? -1; }
  get busy() { return this.visit.busy; }
  get ways() { return this.visit.had?.search.ways ?? []; }
  get found() { return this.visit.had?.search.found ?? []; }
  get cost() { return seatCost; }
  holds = (x: number, y: number, z: number) => this.visit.holds(x, y, z);
  hurry = (p?: { x: number; y: number; z: number }) => this.visit.hurry(p);
}

class Visit implements SeatKeep {
  had: Known | undefined;
  private live = true;
  private n = 0;
  private failed = false;
  private at: { x: number; y: number; z: number } | null = null;
  private add: { mark: string; solid: Solid }[] = [];
  private id: object | null;
  private spec: HeroSpec;
  private cols: readonly RAPIER.Collider[];
  private lib: { entries: Map<string, unknown> } | null;
  private on: () => boolean;
  private drop: () => void = nothing;
  private seen: Seen;

  constructor(world: object, id: object, spec: HeroSpec, cols: readonly RAPIER.Collider[], lib: { entries: Map<string, unknown> } | null, on: () => boolean) {
    this.id = id; this.spec = spec; this.cols = cols; this.lib = lib; this.on = on;
    this.had = known.get(id);
    this.drop = addSeatKeep(world, this);
    this.seen = new Seen(spec.id, this);
    (G.__seatKeeps ??= new Map()).set(spec.id, this.seen);
    G.__seatCost = seatCost;
    Object.defineProperty(G, '__seatKeep', { configurable: true, get: lastShown });
    const visits = shown.get(id) ?? new Set<Visit>();
    shown.set(id, visits.add(this));
    seatJob(this.job);
  }

  get busy() { return this.live && !this.failed && (!this.had || this.n < this.cols.length || this.had.search.busy); }

  private job = () => {
    if (!this.live || this.failed) return false;
    const { spec, cols, at } = this, o = spec.origin;
    try {
      if (!this.had) {
        const search = new SeatSearch(new Space(new Soup()), spec, this.lib, o);
        search.look(at ? at.x : spec.spawn.at[0], at ? at.y : spec.spawn.y, at ? at.z : spec.spawn.at[1]);
        known.set(this.id!, (this.had = { search, marks: new Set(), fresh: true }));
        return true;
      }
      if (this.n < cols.length) {
        for (let k = 0; k < 8 && this.n < cols.length; k++) {
          const s = solidOf(cols[this.n++]);
          if (!s || this.had.marks.has(s.mark)) continue;
          this.had.marks.add(s.mark);
          const d = s.solid.o;
          this.add.push({ mark: s.mark, solid: d ? { v: s.solid.v, i: s.solid.i, o: [o[0] - d[0], o[1] - d[1], o[2] - d[2]] } : s.solid });
        }
        if (this.n >= cols.length) {
          if (this.add.length) this.had.search.arrive(this.add.sort((a, b) => (a.mark < b.mark ? -1 : a.mark > b.mark ? 1 : 0)).map((a) => a.solid), this.had.fresh);
          this.add = [];
          this.had.fresh = false;
        }
        return true;
      }
      return this.had.search.step();
    } catch (e) { this.failed = true; console.warn('[interiors] seat colliders', e); return false; }
  };

  private follow() { if (this.live && this.n < this.cols.length) seatJob(this.job); }
  holds(x: number, y: number, z: number) { this.follow(); return !!this.had && this.on() && this.had.search.view.holds(x, y, z); }
  hurry(p?: { x: number; y: number; z: number }) {
    if (!this.on() || !this.live) return;
    if (p) { this.at = { x: p.x, y: p.y, z: p.z }; this.had?.search.look(p.x, p.y, p.z); }
    this.follow();
    if (!this.had || this.n < this.cols.length || this.had.search.busy) { seatJob(this.job); seatSpend(this.job); }
  }
  pending(x: number, y: number, z: number) {
    const o = this.spec.origin;
    return !!this.had && this.on() && this.had.search.pending(x - o[0], y - o[1], z - o[2], 0.4);
  }
  off(x: number, y: number, z: number) { return this.had?.search.view.off(x, y, z) ?? null; }
  hangs(x: number, y: number, z: number) { return !!this.had && this.on() && !!this.had.search.view.hangs?.(x, y, z); }
  gap(x: number, y: number, z: number) { return this.on() ? this.had?.search.view.gap?.(x, y, z) ?? null : null; }
  way(x: number, y: number, z: number) { return this.on() ? this.had?.search.view.way?.(x, y, z) ?? null : null; }
  floor(x: number, y: number, z: number) { return this.on() ? this.had?.search.view.floor?.(x, y, z) ?? null : null; }

  end = () => {
    if (!this.live) return;
    this.live = false;
    for (const a of this.add) this.had?.marks.delete(a.mark);
    if (G.__seatKeeps?.get(this.spec.id) === this.seen) G.__seatKeeps.delete(this.spec.id);
    if (this.id) shown.get(this.id)?.delete(this);
    seatDone(this.job);
    this.drop();
    this.drop = nothing; this.on = never; this.add = []; this.cols = NO_COLS;
    this.id = null; this.had = undefined; this.lib = null;
  };
}

export function keepOffSeats(world: object, id: object, spec: HeroSpec, cols: readonly RAPIER.Collider[], lib: { entries: Map<string, unknown> } | null, on: () => boolean): () => void {
  return hasSeats(spec) ? new Visit(world, id, spec, cols, lib, on).end : nothing;
}

export function forgetSeats(id: object) {
  for (const v of [...(shown.get(id) ?? [])]) v.end();
  shown.delete(id);
  known.delete(id);
}
