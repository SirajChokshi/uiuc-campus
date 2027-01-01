import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { memberOf, type Body } from '../body.ts';
import type { Placement } from '../placement.ts';

type Search = NonNullable<Parameters<Body['findSpot']>[3]>;
type Accept = (x: number, y: number, z: number) => boolean;

const CLUTTER = /bench|chair|seat|table|picnic|lounge|hedge|shrub|bush|planter|pot|urn|bed|rack|bike|bin|dumpster|barrel|prop|fence|rail|gate|wall|post|pole|lamp|sign|bollard|hydrant|mailbox|cabinet|xfmr|utility|tree|statue|sculpture|fountain|monument|^art$|asset|construction|cage|canopy|shelter/;
const RAISED = 0.3;
const LEVEL_UP = 0.6, LEVEL_DOWN = 1.2;
const NEAR = 6;

export function soundFooting(ctx: Ctx, body: Body): Accept {
  const { physics } = ctx, world = ctx.services.world;
  return (x, y, z) => {
    const c = body.floorAt(x, y + 0.1, z, 0.2)?.collider;
    if (!c) return true;
    const parent = c.parent();
    if (memberOf(c, GROUP.vehicle | GROUP.resting) || (parent && !parent.isFixed())) return false;
    const g = world?.groundY(x, z, y) ?? ctx.geo.height(x, z);
    if (y - g > RAISED) {
      const kind = physics.tagOf(c)?.kind;
      return !(kind && CLUTTER.test(kind)) && !memberOf(c, GROUP.prop);
    }
    return world?.surfaceAt?.(x, z, y) !== 'water';
  };
}

export function clearSpot(ctx: Ctx, body: Body, where: Placement, x: number, y: number, z: number, o: Search, gentle: boolean): V3 | null {
  const sound = soundFooting(ctx, body);
  const also: Accept = o.accept ?? ((px, py, pz) => !where.enclosure(px, py, pz));
  const good: Accept = (px, py, pz) => sound(px, py, pz) && also(px, py, pz);
  const near = Math.min(o.max ?? 6, (o.min ?? 0) + NEAR);
  const pick = (s: Search) => {
    const p = where.findOpen(x, y, z, s);
    return p && !where.trapped(p.x, p.y, p.z) ? p : null;
  };
  if (gentle) {
    const p = pick({ ...o, max: near, up: Math.min(o.up ?? LEVEL_UP, LEVEL_UP), down: Math.min(o.down ?? LEVEL_DOWN, LEVEL_DOWN), accept: good });
    if (p) return p;
  }
  return pick({ ...o, max: near, accept: good }) ?? where.findOpen(x, y, z, o);
}
