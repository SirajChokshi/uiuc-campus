
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { GarageFloor, GarageStall } from '../../buildings/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../api.ts';
import type { Model } from '../model.ts';
import { held } from '../njobs/held.ts';
import { clearOfRails } from '../rails.ts';
import { crowds } from '../spacing.ts';
import { pickKind, type Pool, type Use } from '../uses.ts';
import type { Car } from '../vehicle.ts';
import { floors as mine } from './sight.ts';

export const MOST: Record<string, number> = { low: 6, medium: 9, high: 12, ultra: 16 };
const SHARE = 0.6;
const USE: Use = { fill: SHARE, vary: 0, mix: [['sedan', 42], ['suv', 28], ['hatchback', 25], ['sports', 5]], pool: 'private' };
const KINDS = USE.mix.map(([k]) => k);
const NEAR = 130, KEEP = 50;
const HEADROOM = 0.45;
const PER_FRAME = 2;

export interface GarageHost {
  parked: Map<string, Car>;
  taken: Set<string>;
  pending(k: VehicleKind): boolean;
  pick(k: VehicleKind, r: number, pool: Pool): Model;
  make(k: VehicleKind, x: number, z: number, yaw: number, o: SpawnOpts, rng: () => number, pool: Pool): Car;
  remove(v: Car): void;
  near(x: number, z: number, r: number): Vehicle[];
  kept(v: Car): boolean;
}

export interface Place { id: string; stall: GarageStall; kind: VehicleKind; back: boolean; slide: number; skew: number }
interface Visit { floor: GarageFloor; todo: Place[]; cars: Car[] }

export const inGarage = (v: { spot: string | null }) => !!v.spot && mine.has(v);

export function away(f: GarageFloor, x: number, z: number) {
  const a = x - f.at[0], c = z - f.at[1], o = a * f.dir[0] + c * f.dir[1], s = c * f.dir[0] - a * f.dir[1];
  let d = Math.hypot(Math.max(f.o0 - o, 0, o - f.o1), Math.max(f.s0 - s, 0, s - f.s1));
  for (const b of f.bays) d = Math.min(d, Math.hypot(b.at[0] - x, b.at[1] - z));
  return d;
}

export function choose(f: GarageFloor, most: number, rng: (name: string) => () => number): Place[] {
  const n = Math.min(most, Math.max(Math.min(2, f.stalls.length), Math.round(f.stalls.length * SHARE)));
  const left = f.stalls.map((stall) => {
    const id = `garage:${f.building}:${Math.round(stall.x * 10)},${Math.round(stall.z * 10)}`, r = rng(id);
    const far = Math.min(...f.bays.map((b) => Math.hypot(b.at[0] - stall.x, b.at[1] - stall.z)));
    const score = r() * 30 + far * 0.6;
    return { score, place: { id, stall, kind: pickKind(r(), USE), back: r() < 0.12, slide: r() * 2 - 1, skew: r() * 2 - 1 } as Place };
  });
  const out: Place[] = [];
  while (out.length < n && left.length) {
    let i = 0;
    for (let j = 1; j < left.length; j++) if (left[j].score < left[i].score) i = j;
    const { place } = left.splice(i, 1)[0];
    out.push(place);
    for (const o of left) {
      const d = Math.hypot(o.place.stall.x - place.stall.x, o.place.stall.z - place.stall.z);
      if (d < 3.2) o.score += 14; else if (d < 9) o.score += (9 - d) * 1.2;
    }
  }
  return out;
}

export function seat(p: Place, top: number, s: { w: number; l: number; h: number }) {
  const t = p.stall, dw = t.width - s.w, dl = t.length - s.l;
  if (dw < 0 || dl < 0 || t.y + s.h > top - HEADROOM) return null;
  const skew = p.skew * Math.min(0.025, (dw * 0.5) / s.l, (dl * 0.5) / s.w);
  const swing = Math.abs(skew), along = p.slide * Math.min(0.2, Math.max(0, dl - swing * s.w) / 2);
  const [fx, fz] = yawForward(t.yaw);
  return { x: t.x + fx * along, z: t.z + fz * along, yaw: t.yaw + (p.back ? Math.PI : 0) + skew };
}

export class GarageParking {
  private ctx: Ctx;
  private host: GarageHost;
  private fleet: { remove(v: Vehicle): void };
  private visits = new Map<GarageFloor, Visit>();
  private wait = 0;
  private x = NaN; private z = NaN;
  private most: number;
  private reach: number;

  constructor(ctx: Ctx, fleet: { remove(v: Vehicle): void }, host: GarageHost, radius: number) {
    this.ctx = ctx; this.fleet = fleet; this.host = host;
    this.most = MOST[ctx.config.quality] ?? MOST.high;
    this.reach = Math.max(NEAR, Math.min(radius, 160));
  }

  count() {
    let n = 0;
    for (const v of this.visits.values()) for (const c of v.cars) if (c.alive && inGarage(c)) n++;
    return n;
  }

  update(dt: number) {
    const S = this.ctx.services, p = S.player?.position;
    if (!p || !S.buildings?.garageFloors) return;
    const jumped = !(Math.hypot(p.x - this.x, p.z - this.z) < 40);
    if (jumped || (this.wait -= dt) <= 0) { this.wait = 0.5; this.x = p.x; this.z = p.z; this.look(p.x, p.z); }
    if (!this.visits.size) return;
    let budget = jumped ? Infinity : PER_FRAME;
    for (const v of this.visits.values()) {
      if (!v.todo.length) continue;
      const now = jumped || away(v.floor, p.x, p.z) < this.reach - 30;
      while (v.todo.length && (now || budget-- > 0)) this.fill(v, v.todo.pop()!);
    }
  }

  private look(x: number, z: number) {
    const floors = this.ctx.services.buildings.garageFloors!(x, z, this.reach + KEEP);
    for (const [f, v] of this.visits) {
      if (floors.includes(f) && away(f, x, z) <= this.reach + KEEP) continue;
      for (const c of v.cars) {
        if (!c.alive || !inGarage(c)) continue;
        if (this.host.kept(c)) mine.delete(c); else this.host.remove(c);
      }
      this.visits.delete(f);
    }
    for (const f of floors) {
      if (this.visits.has(f) || away(f, x, z) > this.reach) continue;
      this.visits.set(f, { floor: f, todo: choose(f, this.most, (n) => this.ctx.rng(n)).reverse(), cars: [] });
    }
  }

  private fill(v: Visit, p: Place) {
    const H = this.host, t = p.stall;
    const had = H.parked.get(p.id);
    if (had) { mine.set(had, v.floor); v.cars.push(had); return; }
    if (H.taken.has(p.id) || held(this.fleet, { x: t.x, z: t.z, yaw: t.yaw, kind: p.kind })) return;
    const r = this.ctx.rng(`car:${p.id}`), rails = this.ctx.services.world?.railClearance;
    for (const kind of [p.kind, ...KINDS.filter((k) => k !== p.kind)]) {
      if (H.pending(kind)) continue;
      for (let i = 0; i < 6; i++) {
        const dice = r(), m = H.pick(kind, dice, 'private'), at = m.trailer ? null : seat(p, v.floor.top, m.spec);
        if (!at) continue;
        if (!clearOfRails(rails, at.x, at.z, at.yaw, m.spec.w, m.spec.l, t.y)) return;
        let first = true;
        const c = H.make(kind, at.x, at.z, at.yaw, { y: t.y }, () => { if (first) { first = false; return dice; } return r(); }, 'private');
        if (crowds(c, H.near(at.x, at.z, 8)) || this.ctx.services.transit?.blocks?.(c)) { H.remove(c); return; }
        c.spot = p.id; mine.set(c, v.floor); H.parked.set(p.id, c); v.cars.push(c);
        return;
      }
    }
  }
}
