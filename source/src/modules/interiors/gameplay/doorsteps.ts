
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { insetsOf } from '../../../core/insets.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { stepOf } from '../hero-site.ts';
import { doorY, doorstepFor, setDoorstep } from '../threshold.ts';

interface Threshold { b: Building; e: Entrance; at: V3 }
type Judged = { reach?: { face?: readonly [number, number] } | false };

const settled = new WeakSet<Threshold>();
const turned = new WeakSet<() => void>();

function behindShop(ctx: Ctx, b: Building, p: XZ) {
  return !!ctx.services.signage?.forBuilding?.(b.id)?.some((f) => {
    if (f.mode !== 'full' && f.mode !== 'office') return false;
    const [fx, fz] = yawForward(f.yaw), dx = p[0] - f.center[0], dz = p[1] - f.center[1], out = dx * fx + dz * fz;
    return Math.abs(dx * fz - dz * fx) <= f.width / 2 && out > -0.5 && out < 1.5;
  });
}

const pinned = new WeakSet<Entrance>();
export function pinDoorstep(e: Entrance, s: { at: XZ; yaw: number }) { pinned.add(e); setDoorstep(e, s); }

export function learnDoorstep(ctx: Ctx, b: Building, e: Entrance, now = false): boolean {
  const B = ctx.services.buildings;
  if (pinned.has(e)) return true;
  if (!B?.movedDoorstep || doorY(e) !== undefined || stepOf(e) || (now && doorstepFor(e))) return true;
  const s = B.movedDoorstep(b.id, e, now);
  if (s === undefined) return false;
  const cuts = s && insetsOf(ctx);
  setDoorstep(e, s && cuts && !cuts.doorway(e.at) && !cuts.opened(s.at[0], ctx.geo.height(s.at[0], s.at[1]) + 1, s.at[1]) && !behindShop(ctx, b, e.at) && !behindShop(ctx, b, s.at) ? s : null);
  return true;
}

export function followDoors(ctx: Ctx, shown: ReadonlyMap<Threshold, () => void>, ground: (x: number, z: number) => number) {
  if (!ctx.services.buildings?.movedDoorstep) return;
  for (const [t, off] of shown) {
    if (turned.has(off)) continue;
    if (!settled.has(t)) {
      if (!learnDoorstep(ctx, t.b, t.e)) continue;
      settled.add(t);
    }
    turned.add(off);
    const s = doorstepFor(t.e);
    if (!s) continue;
    t.at.x = s.at[0]; t.at.z = s.at[1]; t.at.y = ground(s.at[0], s.at[1]);
    const i = ctx.interactions.at?.(t.at) as Judged | undefined;
    if (i?.reach) i.reach = { ...i.reach, face: yawForward(s.yaw) };
  }
}
