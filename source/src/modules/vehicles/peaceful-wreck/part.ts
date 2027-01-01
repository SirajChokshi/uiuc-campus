import type { Interaction } from '../../../core/interactions.ts';
import { extendBlock } from '../../../core/peaceful-vehicles.ts';
import type { Ctx } from '../../../core/types.ts';
import { neglect, rekindle } from '../../traffic/nchase/scene.ts';
import type { Vehicle } from '../api.ts';
import { driveKey } from '../keys-drive/hints.ts';
import { peace, type PeacePart } from '../peaceful-own/seam.ts';
import type { Car } from '../vehicle.ts';
import { finishing, wreckCost } from './cost.ts';

type Any = any;
const RECOVER = 'Recover car', CALL = 'Call your car';
const FIRE = ['fire', 'burn', 'burning', 'flame', 'wreck', 'explosion', 'smoke'];

let blocked = false, relabel = () => {};

const part: PeacePart = {
  name: 'wreck',
  init(ctx: Ctx, fleet: unknown) {
    const F = fleet as Any, own = peace.own;
    if (!own) return;
    if (!blocked) { blocked = true; extendBlock({ causes: FIRE }); }
    const is = (v: Vehicle | null | undefined) => own.is(v);
    const burning = () => !!own.car && own.car.health <= 0;
    const seated = () => burning() && is(F.current) && ctx.services.player?.mode === 'drive';

    F.durable.harsh = (v: Car) => is(v) && !F.life.lives?.get?.(v)?.rules;
    F.durable.harshCost = wreckCost;
    F.durable.finish = finishing;

    const recover = own.recover.bind(own);
    own.recover = () => {
      const v = own.car;
      if (!v || v.health > 0) return recover();
      if (recover()) return true;
      const S = ctx.services;
      if ((own as Any).moving || v.driver === 'ai' || v.kinematic || S.interiors?.inside || S.homes?.current) return false;
      F.repair(v, 100);
      return true;
    };

    const tell = F.tellDisabled.bind(F);
    F.tellDisabled = (v: Car, now = false) => {
      if (!is(v) || v.health > 0) { tell(v, now); return; }
      if (now) F.lastWarn = -9;
      F.warn(`Your car is wrecked. Press ${driveKey('interact')} to recover it.`);
    };

    const items = (ctx.interactions as unknown as { items?: Iterable<Interaction> }).items ?? [];
    const calls = [...items].filter((i) => i.label === CALL);
    const main = calls.find((i) => i.action === 'vehicle');
    for (const i of calls) {
      const run = i.run, enabled = i.enabled;
      i.run = () => { if (burning()) own.recover(); else run(); };
      if (i !== main) i.enabled = () => (!enabled || enabled()) && !(burning() && ctx.interactions.active.some((q) => q.item === main));
    }
    relabel = () => {
      const label = burning() ? RECOVER : CALL;
      for (const i of calls) i.label = label;
    };
    relabel();

    ctx.events.on('vehicle:wrecked', (e) => { if (is(e.vehicle)) relabel(); });
    ctx.events.on('vehicle:repaired', (e) => {
      if (!is(e.vehicle) || e.health <= 0) return;
      F.durable.forget();
      rekindle(e.vehicle);
      neglect(e.vehicle);
      relabel();
    });

    ctx.interactions.add({ action: 'interact', at: null, reach: false, priority: 1, label: RECOVER, theft: false, enabled: seated, run: () => { own.recover(); } });
  },
  update() { relabel(); },
};
export default part;
