import type { Physics, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';

const HONOURED = /^(statue|sculpture|fountain|flagpole)$/;
const REACH = 25;

interface Known { ctx: Ctx; is: Map<string, boolean> }
const worlds = new WeakMap<Physics, Known>();

export function knowMonuments(ctx: Ctx) { worlds.set(ctx.physics, { ctx, is: new Map() }); }

export function monument(physics: Physics, c: RAPIER.Collider) {
  const t = physics.tagOf(c);
  if (t?.kind !== 'asset' || !t.id) return false;
  const w = worlds.get(physics);
  if (!w) return false;
  let is = w.is.get(t.id);
  if (is === undefined) {
    const p = c.translation(), found = w.ctx.services.world?.propsNear?.(p.x, p.z, REACH).find((q) => q.id === t.id);
    if (!found) return false;
    w.is.set(t.id, (is = HONOURED.test(found.kind)));
  }
  return is;
}
