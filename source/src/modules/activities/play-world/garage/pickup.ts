import type { Object3D } from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { around, clear, where } from '../../packs/garage/parking.ts';
import { questWorld, type Area, type Clearing, type QuestSet, type SetOpts } from '../index.ts';
import { AHEAD, clearCar, due, fateOf, homeOf, parked, keepCar, keepFolk, keepProp, letCarGo, spotKey, standing, type CarOpts } from './keep.ts';
import { deliver, greet } from './shop.ts';

export interface Ground {
  at: XZ;
  free?: Area;
  early?: boolean;
  roams?: boolean;
}

interface Job { kind: string; variant: string; place: { lane: XZ; center: XZ; curb: XZ; yaw: number }; car: { kind: VehicleKind; paint: string; riders?: number }; client: { name: string; whose: string } }

export const jobSet = (o: Job, g?: Ground): SetOpts => ({
  key: `garage:pickup:${spotKey(g?.at ?? o.place.lane)}`,
  area: { at: g?.at ?? o.place.lane, r: 30 },
  layout: `${o.kind}:${o.variant}:${o.car.kind}:${o.car.paint}:${o.client.name}`,
});
const loanSet = (at: XZ): SetOpts => ({ key: 'garage:loaner', area: { at, r: 20 }, layout: 'loaner' });

export function kerbside(h: PackHost, p: Job['place'], self: Vehicle | null = null) {
  const w = dist(p.center, p.curb) - 3.2, k = w > dist(p.center, p.lane) ? w / (w + 3.2) : 0;
  if (k) {
    const edge: XZ = [p.center[0] + (p.curb[0] - p.center[0]) * k, p.center[1] + (p.curb[1] - p.center[1]) * k];
    for (const d of [0, 7, -7, 14, -14]) {
      const q: XZ = [edge[0] - Math.sin(p.yaw) * d, edge[1] - Math.cos(p.yaw) * d];
      if (h.sites.onRoadway(q) && clear(h, q, p.yaw, self, 0.2)) return { at: q, yaw: p.yaw };
    }
  }
  return around(h, p.lane, p.yaw, self) ?? { at: p.lane, yaw: p.yaw };
}

const carOpts = (o: Job): SpawnOpts => ({ color: o.car.paint, driver: 'none', ...(o.car.riders ? { room: { riders: o.car.riders } } : {}) });
const kept = (o: Job, g?: Ground): CarOpts => ({ fate: 'auto', lock: `That’s ${o.client.whose} car`, slack: g?.roams ? 60 : 3 });

export function reserve(o: Job, h: PackHost, g?: Ground): QuestSet {
  const set = questWorld(h.ctx).take(jobSet(o, g));
  if (!g?.roams) set.clear({ parked: true }, g?.free ?? { at: g?.at ?? o.place.lane, r: 8 });
  return set;
}

export class Preview {
  private set: QuestSet; private h: PackHost; private o: Job; private g?: Ground; private wait = 0; private done = false;
  private client: { at: XZ; yaw: number; make: () => Actor | null } | null;
  constructor(h: PackHost, o: Job, g: Ground | undefined, client: Preview['client']) {
    this.h = h; this.o = o; this.g = g; this.client = client; this.set = reserve(o, h, g);
  }
  tick(dt: number) {
    if (this.done || (this.wait -= dt) > 0) return;
    this.wait = 0.5;
    const at = this.g?.at ?? this.o.place.lane, ctx = this.h.ctx;
    if (dist(this.h.here, at) > AHEAD) return;
    this.done = true;
    const c = this.client;
    if (c) keepFolk(ctx, this.set, 'client', c.at, c.yaw, c.make, { anim: 'wave', bye: { delay: 3 }, ahead: true, name: this.o.client.name });
    if (this.g?.early === false) return;
    const old = parked(ctx, this.set, 'car'), spot = old ? { at: where(old), yaw: old.yaw } : homeOf(this.set, 'car') ?? kerbside(this.h, this.o.place);
    const v = keepCar(ctx, this.set, 'car', this.o.car.kind, spot.at, spot.yaw, carOpts(this.o), { ...kept(this.o, this.g), ahead: true });
    if (v) ctx.services.vehicles.setLocked?.(v, true, { hidden: true });
  }
  claim() { this.done = true; }
  drop() { this.done = true; this.set.done(false); }
}

export class Scene {
  readonly set: QuestSet;
  private s: Session; private ctx: Ctx; private o: Job; private lot: Lot; private g?: Ground;
  private n = 0; private props = 0;
  private names = new Set<string>();
  private car: Vehicle | null = null;
  private waved = false;

  constructor(s: Session, o: Job, lot: Lot, g?: Ground) {
    this.s = s; this.ctx = s.ctx; this.o = o; this.lot = lot; this.g = g;
    this.set = reserve(o, s, g);
  }

  due(p: XZ = this.g?.at ?? this.o.place.lane, must = 90) {
    if (standing(this.ctx, this.set, 'car', undefined, kept(this.o, this.g))) return true;
    const d = dist(this.s.here, p);
    return d < AHEAD && due(this.ctx, p, must);
  }

  left(at?: XZ) {
    if (this.g?.roams) return standing(this.ctx, this.set, 'car', at, kept(this.o, this.g));
    const v = parked(this.ctx, this.set, 'car');
    return v && (!at || dist(where(v), at) < 45) ? v : null;
  }

  private spawn(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts) { return () => this.s.spawn(kind, at, yaw, o); }

  spawnCar(spot: { at: XZ; yaw: number } | undefined, o: SpawnOpts = {}) {
    const old = this.left(spot?.at), c = this.o.car;
    const at = old ? { at: where(old), yaw: old.yaw } : spot ?? homeOf(this.set, 'car') ?? kerbside(this.s, this.o.place);
    const opts = { ...carOpts(this.o), ...o };
    return (this.car = keepCar(this.ctx, this.set, 'car', c.kind, at.at, at.yaw, opts, { ...kept(this.o, this.g), make: this.spawn(c.kind, at.at, at.yaw, opts) }));
  }

  lend(find: () => { at: XZ; yaw: number } | null) {
    const w = questWorld(this.ctx), had = w.find('garage:loaner');
    let v = had ? standing(this.ctx, had, 'car') : null;
    if (v && dist(where(v), this.s.here) > 160) v = null;
    const spot = v ? { at: where(v), yaw: v.yaw } : find();
    if (!spot) return null;
    const set = w.take(loanSet(spot.at));
    if (!v) clearCar(this.ctx, set, 'car');
    const opts: SpawnOpts = { color: '#16818a', driver: 'none' };
    return keepCar(this.ctx, set, 'car', 'sedan', spot.at, spot.yaw, opts, { fate: 'auto', make: this.spawn('sedan', spot.at, spot.yaw, opts) });
  }

  vehicle(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts = {}, id = `v${this.n++}`) {
    const opts: SpawnOpts = { driver: 'none', enterable: false, ...o };
    const v = keepCar(this.ctx, this.set, id, kind, at, yaw, opts, { fate: opts.driver === 'ai' ? 'go' : 'auto', make: this.spawn(kind, at, yaw, opts) });
    return v;
  }
  other(id: string, at: XZ) { const v = parked(this.ctx, this.set, id); return v && dist(where(v), at) < 6 ? v : null; }

  drop(v: Vehicle | null) {
    if (!v || v === this.car) return;
    letCarGo(v, v.driver === 'ai' ? 'go' : undefined);
  }
  fate(v: Vehicle | null, f: CarOpts['fate']) { fateOf(v, f); }

  clear(c: Clearing, area: Area) { this.set.clear(c, area); }

  person(at: XZ, yaw: number, make: () => Actor | null, o: { id?: string; name?: string; anim?: Anim } = {}) {
    let id = o.id ?? (o.name ? `p:${o.name}` : `p@${spotKey(at)}`);
    if (this.names.has(id)) id = `${id}#${this.names.size}`;
    this.names.add(id);
    return keepFolk(this.ctx, this.set, id, at, yaw, make, { anim: o.anim, bye: { delay: 1.5, linger: o.id === 'client' ? 12 : 8 }, name: o.name });
  }

  prop(ids: readonly string[], at: XZ, yaw: number, what: string): Object3D | null {
    return keepProp(this.ctx, this.set, `prop${this.props++}`, ids, at, yaw, { what, name: `pickup-${what}`, y: this.s.ground(at).y });
  }

  near() {
    if (this.waved || dist(this.s.here, this.lot.at) > 40) return;
    this.waved = true;
    greet(this.ctx, this.lot);
  }

  end(won: boolean) {
    const v = this.car;
    if (!v || !this.ctx.services.vehicles.all.includes(v)) return;
    if (won) { deliver(this.ctx, this.lot, v, this.o.client.whose); greet(this.ctx, this.lot, 'cheer'); }
    else if (v.driver === 'ai') fateOf(v, 'go');
  }
}
