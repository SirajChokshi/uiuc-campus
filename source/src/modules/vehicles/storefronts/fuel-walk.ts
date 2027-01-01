import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { searching, type Field, type Job } from '../../pedestrians/actors/grid.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { place, type Station } from '../../world/fuel/plan.ts';
import { onSide, SHOP_OUT, shellOf } from '../../world/storefronts/fuel-store.ts';
import { bbox, inPoly, segDist } from '../../world/util.ts';
import { deckOf, type Hose } from './fuel-hose.ts';
import { obstaclesOf, type Footprint } from './fuel-parking.ts';

export type Block = Footprint;
export interface Door { at: XZ; yaw: number; fx: number; fz: number }
type P = { x: number; z: number };
export interface Standing { readonly position: V3; yaw: number; speed: number; size?: { x: number; z: number } }

export const WAIT = { first: [8, 20], between: [40, 90], inside: [12, 25], retry: [15, 30] } as const;
export const WATCH = 60;
const PACE = 1.4, TRIES = 3, PATIENCE = 4, LONGEST = 110;
export const ROOM = 0.34;
const EASY = 0.75, CELL = 0.4, SNUG = 0.31;
const SLICE = 3;

const gap = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

export function doorOf(b: Building | undefined, resolved?: (b: Building) => Entrance[] | undefined): Door | null {
  if (!b) return null;
  const list = (resolved?.(b) ?? b.entrances ?? []).filter((e) => e?.at && e.kind !== 'garage' && e.door !== 'overhead' && (e as Entrance & { doorY?: number }).doorY === undefined);
  const e = list.find((q) => q.main) ?? list[0];
  if (!e) return null;
  const [fx, fz] = yawForward(e.yaw ?? 0);
  return { at: e.at, yaw: e.yaw ?? 0, fx, fz };
}

const block = (x: number, z: number, fx: number, fz: number, hw: number, hl: number): Block => ({ x, z, fx, fz, hw, hl });
function strip(a: XZ, b: XZ, hw: number): Block {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (l < 1e-3) return block(a[0], a[1], 0, 1, hw, hw);
  return block((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / l, (b[1] - a[1]) / l, hw, l / 2);
}
export const blockOf = (v: Standing): Block => { const [fx, fz] = yawForward(v.yaw); return block(v.position.x, v.position.z, fx, fz, (v.size?.x || 1.9) / 2, (v.size?.z || 4.5) / 2); };

export function offBlock(b: Block, x: number, z: number) {
  const rx = x - b.x, rz = z - b.z;
  return Math.hypot(Math.max(0, Math.abs(rx * b.fx + rz * b.fz) - b.hl), Math.max(0, Math.abs(rz * b.fx - rx * b.fz) - b.hw));
}

export function fixturesOf(s: Station): Block[] {
  const out = obstaclesOf(s).map((o) => o.f);
  for (const i of s.islands) for (const q of deckOf(i, s).solids) {
    if (q.kind === 'kerb') continue;
    const [x, z] = place(i, 0, q.c);
    out.push(block(x, z, Math.sin(i.yaw), Math.cos(i.yaw), q.hx, q.hz));
  }
  const st = shellOf(s);
  if (!st) return out;
  for (const q of st.sides) {
    const on = (c: number, hw: number, o0: number, o1: number) => { const [x, z] = onSide(q, c, (o0 + o1) / 2); out.push(block(x, z, q.nx, q.nz, hw, (o1 - o0) / 2)); };
    if (q.shop) on((q.shop.from + q.shop.to) / 2, (q.shop.to - q.shop.from) / 2, 0, SHOP_OUT);
    for (const p of q.pieces) {
      const o = q.shop && p.s > q.shop.from && p.s < q.shop.to ? SHOP_OUT : 0;
      if (p.kind === 'bollard') { const d = (p.o ?? 0.8) + o; on(p.s, 0.08, d - 0.08, d + 0.08); }
      else if (p.kind === 'condenser') on(p.s, 0.5, 0.2, 1.25);
      else if (p.kind === 'wood') on(p.s, (p.w ?? 2.2) / 2, o, o + 0.55);
    }
  }
  const y = st.yard;
  for (const r of y.runs ?? []) if (r.bed) for (let i = 1; i < r.line.length; i++) {
    const w = strip(r.line[i - 1], r.line[i], r.bed / 2);
    out.push({ ...w, x: w.x - w.fz * w.hw, z: w.z + w.fx * w.hw });
  }
  for (const [x, z] of y.shrubs?.at ?? []) out.push(block(x, z, 0, 1, y.shrubs!.r * 0.7, y.shrubs!.r * 0.7));
  for (const { at: [x, z] } of y.poles ?? []) out.push(block(x, z, 0, 1, 0.15, 0.15));
  return out;
}

export function hoseBlocks(h: Hose | null): Block[] {
  if (!h) return [];
  const out: Block[] = [], pts = [...h.path.filter((_, i) => i % 4 === 0), h.path[h.path.length - 1], h.filler];
  for (let i = 1; i < pts.length; i++) out.push(strip([pts[i - 1].x, pts[i - 1].z], [pts[i].x, pts[i].z], 0.03));
  return out;
}

export interface Lot {
  blocks: Block[];
  walls?: Building[];
  open?: (x: number, z: number, r: number) => boolean;
}

function clearance(lot: Lot, x: number, z: number, cap = EASY) {
  let d = cap;
  for (const b of lot.blocks) {
    const r = b.hw + b.hl + d;
    if (Math.abs(x - b.x) < r && Math.abs(z - b.z) < r) d = Math.min(d, offBlock(b, x, z));
  }
  for (const w of lot.walls ?? []) {
    const ring = w.polygon[0];
    if (inPoly(w.polygon, x, z)) return 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, segDist(x, z, ring[j], ring[i]));
  }
  return d;
}
const free = (lot: Lot, x: number, z: number, r = ROOM) => clearance(lot, x, z, r) >= r && (lot.open?.(x, z, Math.min(r, 0.3)) ?? true);

function lineFree(lot: Lot, ax: number, az: number, bx: number, bz: number, r: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.25));
  for (let i = 1; i < n; i++) if (!free(lot, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, r)) return false;
  return true;
}

function nearby(lot: Lot, a: P, b: P, m: number): Lot {
  const x0 = Math.min(a.x, b.x) - m, x1 = Math.max(a.x, b.x) + m, z0 = Math.min(a.z, b.z) - m, z1 = Math.max(a.z, b.z) + m;
  return {
    open: lot.open,
    blocks: lot.blocks.filter((q) => { const r = q.hw + q.hl + 1; return q.x > x0 - r && q.x < x1 + r && q.z > z0 - r && q.z < z1 + r; }),
    walls: (lot.walls ?? []).filter((w) => { const q = bbox(w.polygon[0]); return q.maxX > x0 - 1 && q.minX < x1 + 1 && q.maxZ > z0 - 1 && q.minZ < z1 + 1; }),
  };
}

function outlets(lot: Lot, p: P, toward: P): P[] {
  if (free(lot, p.x, p.z, EASY * 0.8)) return [p];
  const out: P[] = [];
  for (let k = 0; k < 48; k++) {
    const dx = Math.cos((k / 48) * Math.PI * 2), dz = Math.sin((k / 48) * Math.PI * 2);
    for (let d = 0.25; d <= 6; d += 0.25) {
      const x = p.x + dx * d, z = p.z + dz * d;
      if (!free(lot, x, z, SNUG)) break;
      if (d >= 0.75 && free(lot, x, z, EASY * 0.8)) { out.push({ x, z }); break; }
    }
  }
  const cost = (q: P) => gap(p, q) + gap(q, toward);
  if (!out.length) return [p];
  out.sort((m, n) => cost(m) - cost(n));
  const [first] = out, other = out.find((q) => (q.x - p.x) * (first.x - p.x) + (q.z - p.z) * (first.z - p.z) < 0);
  return other ? [first, other] : [first];
}

export function* wayAcross(all: Lot, a: P, b: P): Job<number[] | null> {
  const m = 10, lot = nearby(all, a, b, m), from = { x: a.x, z: a.z }, to = { x: b.x, z: b.z };
  if (lineFree(lot, from.x, from.z, to.x, to.z, EASY * 0.8)) return [from.x, from.z, to.x, to.z];
  const field: Field = {
    cost: (x, z) => {
      const d = clearance(lot, x, z);
      if (d < ROOM || (lot.open && !lot.open(x, z, 0.3))) return 0;
      return d < EASY ? 1 + (EASY - d) * 4 : 1;
    },
    clear: (px, pz, qx, qz) => lineFree(lot, px, pz, qx, qz, ROOM + 0.08),
  };
  const starts = outlets(lot, from, to), ends = outlets(lot, to, from);
  let best: number[] | null = null, least = LONGEST;
  for (let k = 0; k < Math.max(starts.length, ends.length); k++) {
    const start = starts[k] ?? starts[0], end = ends[k] ?? ends[0];
    yield;
    const way = yield* searching(field, start.x, start.z, end.x, end.z, { cell: CELL, margin: m, limit: 5000, weight: 1.2 });
    if (!way) continue;
    const whole = [...(start === from ? [] : [from.x, from.z]), ...way, ...(end === to ? [] : [to.x, to.z])], l = lengthOf(whole);
    if (l < least) { best = whole; least = l; }
  }
  return best;
}

export const lengthOf = (w: number[]) => { let l = 0; for (let i = 2; i < w.length; i += 2) l += Math.hypot(w[i] - w[i - 2], w[i + 1] - w[i - 1]); return l; };

export function stepOf(door: Door, lot: Lot): P | null {
  for (const r of [ROOM, SNUG]) for (const d of [1.3, 1.6, 1.1, 2, 2.5]) for (const s of [0, 0.4, -0.4, 0.8, -0.8]) {
    const x = door.at[0] + door.fx * d - door.fz * s, z = door.at[1] + door.fz * d + door.fx * s;
    if (free(lot, x, z, r)) return { x, z };
  }
  return null;
}

function crossed(w: number[], from: P, cars: Block[], ahead = 6) {
  let best = 2, least = Infinity, t0 = 0;
  for (let i = 2; i < w.length; i += 2) {
    const dx = w[i] - w[i - 2], dz = w[i + 1] - w[i - 1], t = Math.min(1, Math.max(0, ((from.x - w[i - 2]) * dx + (from.z - w[i - 1]) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(from.x - w[i - 2] - dx * t, from.z - w[i - 1] - dz * t);
    if (d < least) { least = d; best = i; t0 = t; }
  }
  let left = ahead;
  for (let i = best; i < w.length && left > 0; i += 2) {
    const dx = w[i] - w[i - 2], dz = w[i + 1] - w[i - 1], l = Math.hypot(dx, dz) || 1e-6, s0 = i === best ? t0 * l : 0;
    for (let s = s0; s <= l && left > 0; s += 0.4, left -= 0.4) {
      const x = w[i - 2] + (dx * s) / l, z = w[i - 1] + (dz * s) / l;
      for (const c of cars) if (offBlock(c, x, z) < 0.2) return true;
    }
  }
  return false;
}


export type Phase = 'plan' | 'walk' | 'enter' | 'inside' | 'held';
export type Outcome = 'home' | 'lost';

export interface Shopper { a: Actor; errand?: Errand }

export class Errand {
  phase: Phase = 'plan';
  back = false;
  inside = false;
  way: number[] | null = null;
  visited = false;
  home: P;
  private a: Actor; private door: Door; private lot: () => Lot; private cars: () => Block[]; private stay: number;
  private goal: P; private job: Job<number[] | null> | null = null;
  private t = 0; private tries = 0; private waits = 0; private turn = 0; private result: boolean | null = null; private look = 0;

  constructor(a: Actor, home: P, door: Door, goal: P, lot: () => Lot, cars: () => Block[], stay: number) {
    this.a = a; this.home = { x: home.x, z: home.z }; this.door = door; this.goal = goal; this.lot = lot; this.cars = cars; this.stay = stay;
    this.plan();
  }

  private get target() { return this.back ? this.home : this.goal; }
  private plan() { this.phase = 'plan'; this.way = null; this.job = wayAcross(this.lot(), this.a.position, this.target); }
  private await(p: Promise<boolean>) {
    const k = ++this.turn;
    this.result = null;
    void p.then((ok) => { if (k === this.turn) this.result = ok; });
  }
  private go(way: number[]) {
    this.phase = 'walk'; this.way = way; this.inside = false; this.look = 1; this.t = lengthOf(way) / PACE * 2 + 10;
    this.await(this.a.walkAlong!(way, { speed: PACE, within: 0.15 }));
  }
  private turnBack() { this.back = true; this.tries = 0; this.plan(); }

  update(dt: number): Outcome | null {
    this.t -= dt;
    switch (this.phase) {
      case 'plan': {
        for (let i = 0; i < SLICE; i++) {
          const r = this.job!.next();
          if (!r.done) continue;
          this.job = null;
          if (r.value) { this.go(r.value); return null; }
          return this.stuck(true);
        }
        return null;
      }
      case 'walk': {
        if (this.result === true && gap(this.a.position, this.target) < 1.2) {
          if (this.back) return 'home';
          this.phase = 'enter'; this.t = 6;
          this.await(this.a.goIn!(this.door));
          return null;
        }
        if (this.result !== null || this.t <= 0) return this.stuck(false);
        if ((this.look -= dt) <= 0) {
          this.look = 0.75;
          if (crossed(this.way!, this.a.position, this.cars())) return this.stuck(false);
        }
        return null;
      }
      case 'enter':
        if (this.result === true) { this.inside = this.visited = true; this.phase = 'inside'; this.t = this.stay; }
        else if (this.result === false || this.t <= 0) { this.halt(); this.turnBack(); }
        return null;
      case 'inside':
      case 'held':
        if (this.t <= 0) { if (this.phase === 'inside') this.turnBack(); else this.plan(); }
        return null;
      default: { const never: never = this.phase; void never; return null; }
    }
  }

  get unmoved() { return !this.back && !this.inside && gap(this.a.position, this.home) < 0.6; }

  private halt() { this.turn++; this.result = null; if (!this.inside) this.a.stop(); }

  private stuck(none: boolean): Outcome | null {
    this.halt();
    if (!none && ++this.tries < TRIES) { this.plan(); return null; }
    if (!this.back) {
      if (gap(this.a.position, this.home) < 0.6) return 'home';
      this.turnBack();
      return null;
    }
    if (gap(this.a.position, this.home) < 1.2) return 'home';
    if (++this.waits > PATIENCE) return 'lost';
    this.tries = 0; this.phase = 'held'; this.t = 4;
    if (!this.inside) { this.a.play('idle'); this.a.face(this.home); }
    return null;
  }

}

export class Errands<C extends Shopper> {
  private ctx: Ctx; private rng: () => number;
  private sites = new Map<Station, { next: number; door?: Door | null; fixed?: Block[]; walls?: Building[]; who?: C }>();
  private now = 0;

  constructor(ctx: Ctx, rng: () => number) { this.ctx = ctx; this.rng = rng; }
  private span([lo, hi]: readonly [number, number]) { return lo + this.rng() * (hi - lo); }

  tick(dt: number) { this.now += dt; }

  due(s: Station) {
    const q = this.sites.get(s);
    if (q) return !q.who && this.now >= q.next;
    this.sites.set(s, { next: this.now + this.span(WAIT.first) });
    return false;
  }

  offer(s: Station, idle: C[], homeOf: (c: C) => P, others: (c: C) => Block[]) {
    const q = this.sites.get(s);
    if (!q || q.who || this.now < q.next) return;
    const able = idle.filter((c) => c.a.walkAlong && c.a.goIn);
    if (!able.length) return;
    q.next = this.now + this.span(WAIT.retry);
    if (q.door === undefined) {
      const S = this.ctx.services, [x, z] = s.islands[0].at;
      const near = s.store ? this.ctx.geo?.buildingsNear?.(x, z, 120) ?? [] : [];
      q.door = doorOf(near.find((b) => b.id === s.store), (b) => S.buildings?.entrances?.(b));
      if (q.door) {
        q.fixed = fixturesOf(s);
        q.walls = near.filter((b) => b.id !== s.canopy && !/canopy|^roof$/i.test(b.kind ?? '') && b.polygon?.[0]?.length > 2);
      }
    }
    if (!q.door) { q.next = Infinity; return; }
    const c = able[Math.floor(this.rng() * able.length) % able.length], site = q, home = homeOf(c);
    const cars = () => {
      const [x, z] = site.door!.at, r = Math.hypot(x - home.x, z - home.z) / 2 + 15;
      return (this.ctx.services.vehicles?.near?.((x + home.x) / 2, (z + home.z) / 2, r) ?? []).filter((v) => Math.abs(v.speed) < 1).map(blockOf);
    };
    const lot = (): Lot => ({ blocks: [...site.fixed!, ...others(c), ...cars()], walls: site.walls, open: c.a.open && ((x, z, r) => c.a.open!(x, z, r)) });
    const goal = stepOf(q.door, lot());
    if (!goal) return;
    q.who = c; c.errand = new Errand(c.a, home, q.door, goal, lot, cars, this.span(WAIT.inside));
  }

  end(c: C, done = true) {
    for (const q of this.sites.values()) if (q.who === c) { q.who = c.errand = undefined; q.next = this.now + this.span(done ? WAIT.between : WAIT.retry); }
  }
}
