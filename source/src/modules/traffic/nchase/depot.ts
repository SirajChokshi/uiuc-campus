import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent, Sim } from '../sim.ts';
import { Crew } from '../drive-firecrew/crew.ts';
import { Hose } from './hose.ts';
import { Responders } from './respond.ts';

interface Bound { a: Agent; own: boolean }

export function responders<C extends Bound>(ctx: Ctx, sim: Sim, cars: Map<Vehicle, C>, surface: (x: number, z: number, nearY?: number) => number,
  fit: (a: Agent, v: Vehicle) => void, bind: (a: Agent, v: Vehicle, own: boolean, was: { driver: Vehicle['driver']; kinematic: boolean }) => C, giveBack: (c: C) => void) {
  return new Responders(ctx, sim, {
    surface,
    visible: (x, z) => sim.host.visible(x, z),
    take(v, lane, s, speed) {
      const a = sim.adopt(v.kind, v.position.x, v.position.z, v.yaw, speed, lane, s);
      fit(a, v); a.y = v.position.y;
      bind(a, v, false, { driver: 'none', kinematic: true });
      return a;
    },
    park(v) { const c = cars.get(v); if (c) giveBack(c); },
    agent: (v) => cars.get(v)?.a,
    dismiss(v) { const c = cars.get(v); if (c) { c.own = true; v.owner = 'traffic'; } },
    hose: (to) => new Hose(ctx, to),
    outfit: new Crew(ctx, surface),
  });
}
