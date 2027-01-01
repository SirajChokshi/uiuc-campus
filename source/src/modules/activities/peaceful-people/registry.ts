import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { ActivityInfo } from '../api.ts';
import type { Offence, Person, RealService } from '../play-real/api.ts';
import { shieldActor } from './actor.ts';
import { guardFights } from './fights.ts';
import { may, spares } from './rules.ts';

export function shieldPerson(ctx: Ctx, real: RealService, p: Person) {
  if (may('actor-hit')) return;
  guardFights(ctx, real);
  if (p.actor) shieldActor(p.actor);
}

export function refusedOffence(o: Omit<Offence, 'count' | 'activity' | 'at'> & { at?: V3 }, activity: () => ActivityInfo | null): Offence | null {
  if (!spares('offence')) return null;
  const q = o.at ?? (o.person ?? o.thing)?.position ?? { x: 0, y: 0, z: 0 };
  return { ...o, down: false, ko: false, count: 0, activity: activity(), at: { x: q.x, y: q.y, z: q.z } };
}
