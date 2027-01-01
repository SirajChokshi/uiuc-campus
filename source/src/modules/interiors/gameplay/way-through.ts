import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { throughDoor, type Way } from '../../player/gameplay/passthrough.ts';
import { walkingOn } from '../fix/stairs-crossing.ts';
import type { HeroExit } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';

interface Owner {
  inside: unknown;
  shown: Map<{ e: Entrance; at: V3 }, unknown>;
  live: { plan: Plan } | null;
  hero: { spec: { exits: HeroExit[] } } | null;
}

export const strideThrough = <T>(ctx: Ctx, owner: object, fn: () => Promise<T>, sound?: string) => throughDoor(ctx, fn, sound, () => wayThrough(ctx, owner as Owner));

function wayThrough(ctx: Ctx, o: Owner): Way | null {
  if (walkingOn()) return null;
  const p = ctx.services.player.position, I = ctx.interactions;
  const used = I.active.find((q) => ctx.input.pressed(q.action)) ?? I.active.find((q) => q.action === 'interact');
  const at = used?.item.at, spot = (typeof at === 'function' ? at() : at) ?? p;
  let best: Way | null = null, low = 6;
  const offer = (x: number, z: number, yaw: number, off = Math.hypot(x - spot.x, z - spot.z)) => { if (off < low) { low = off; best = { x, z, yaw }; } };
  if (!o.inside) {
    for (const { e, at: a } of o.shown.keys()) {
      const [fx, fz] = yawForward(e.yaw);
      offer(a.x - fx * 0.5, a.z - fz * 0.5, e.yaw + Math.PI, a === at ? -1 : Math.hypot(a.x - spot.x, a.z - spot.z));
    }
  } else if (o.hero) {
    for (const x of o.hero.spec.exits) if (Math.abs(x.at.y - p.y) < 2.5) {
      const dx = x.at.at[0] - x.inside.at[0], dz = x.at.at[1] - x.inside.at[1];
      offer(x.at.at[0], x.at.at[1], Math.hypot(dx, dz) > 0.3 ? yawFromDir(dx, dz) : x.at.yaw);
    }
  } else if (o.live) {
    const F = o.live.plan.frame;
    for (const { door } of o.live.plan.exits) {
      const [x, z]: XZ = F.toWorld(door.at[0], door.at[1]);
      offer(x, z, yawFromDir(-door.n[0], -door.n[1]) + F.angle);
    }
  }
  return best;
}
