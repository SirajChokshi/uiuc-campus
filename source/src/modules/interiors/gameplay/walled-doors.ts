
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { insetsOf } from '../../../core/insets.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorInfo, InteriorsEntrance } from '../api.ts';
import { stepOf } from '../hero-site.ts';
import type { Exit, Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';

export type Solid = (x: number, y: number, z: number) => Building | null;
type Ground = (x: number, z: number) => number;

const FRONT: XZ[] = [[1.8, 0], [0.8, 0], [1.2, -1], [1.2, 1], [2.6, 0]];
const OPEN_KINDS = /^(canopy|roof|carport|shelter|gazebo|skybridge|underground)$/;
const HOMES = /^(residential|house|dorm|greek_house)$/;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function walledBy(b: Building, e: InteriorsEntrance, solid: Solid, ground: Ground): Building | null {
  if (!Number.isFinite(e.yaw) || doorY(e) !== undefined || e.kind === 'storefront') return null;
  const [fx, fz] = yawForward(e.yaw);
  let by: Building | null = null;
  for (const [d, s] of FRONT) {
    const x = e.at[0] + fx * d - fz * s, z = e.at[1] + fz * d + fx * s, o = solid(x, ground(x, z), z);
    if (!o || o.id === b.id || OPEN_KINDS.test(o.kind ?? '')) return null;
    by ??= o;
  }
  return by;
}

export class WalledDoors {
  private host: () => Ctx;
  private get ctx() { return this.host(); }
  private doors: (b: Building) => Entrance[];
  private usable: (b: Building, e: Entrance) => boolean;
  private skip: (b: Building) => boolean;
  private known = new WeakMap<Entrance, boolean>();
  private shut = new WeakMap<Plan, Set<Exit>>();

  constructor(ctx: () => Ctx, doors: (b: Building) => Entrance[], usable: (b: Building, e: Entrance) => boolean, skip: (b: Building) => boolean) {
    this.host = ctx; this.doors = doors; this.usable = usable; this.skip = skip;
  }

  private walled(b: Building, e: Entrance) {
    let w = this.known.get(e);
    if (w !== undefined) return w;
    const { ctx } = this, S = ctx.services, guard = spawnGuard(ctx);
    const ground = (x: number, z: number) => { const y = S.world?.groundY(x, z) ?? NaN; return Number.isFinite(y) ? y : ctx.geo.height(x, z); };
    w = !stepOf(e) && !!walledBy(b, e, (x, y, z) => guard.inside(x, y, z, true), ground);
    if (w) {
      const cuts = insetsOf(ctx), [fx, fz] = yawForward(e.yaw), x = e.at[0] + fx * 1.2, z = e.at[1] + fz * 1.2;
      if (cuts.doorway(e.at) || cuts.opened(x, ground(x, z) + 1, z)) w = false;
    }
    this.known.set(e, w);
    return w;
  }

  closed(b: Building, e: Entrance | undefined | null): boolean {
    if (!e?.at || !this.ctx.geo || HOMES.test(b.kind ?? '') || !this.walled(b, e) || !this.usable(b, e)) return false;
    const S = this.ctx.services;
    if (this.skip(b) || S.heroes?.get(b.id) || S.landmarks?.get(b.id)) return false;
    return this.doors(b).some((o) => gap(o.at, e.at) > 0.05 && !this.walled(b, o) && this.usable(b, o));
  }

  exits(b: Building, P: Plan, taken: (x: Exit) => boolean): Set<Exit> {
    const out = new Set<Exit>();
    this.shut.set(P, out);
    const dead = P.exits.filter((x) => !taken(x) && this.closed(b, x.out) && !(x.also ?? []).some((o) => !this.closed(b, o)));
    if (!dead.length) return out;
    const live = P.exits.filter((x) => !dead.includes(x) && !taken(x));
    if (!live.length) return out;
    const cell = (x: Exit) => P.nearest(x.spot[0], x.spot[1], 3, (k) => P.free(k));
    const reach = P.flood(live.map(cell).filter((k) => k >= 0));
    for (const x of dead) { const k = cell(x); if (k >= 0 && reach[k]) out.add(x); }
    return out;
  }

  withheld(P: Plan, x: Exit) { return !!this.shut.get(P)?.has(x); }

  unlist(P: Plan, info: FloorInfo) {
    const gone = this.shut.get(P), S = info.survey;
    if (!gone?.size || !S) return;
    const lands = [...gone].map((x) => P.frame.toWorld(...(x.land ?? x.spot)));
    S.ways = S.ways.filter((w) => w.kind !== 'exit' || !lands.some((p) => gap(p, w.land) < 0.01));
  }
}
