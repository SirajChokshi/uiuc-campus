
import type { Ctx } from '../../../core/types.ts';
import { off, refused, type Any, type Bag } from './seal.ts';

const MUTED = /^(police|takedown|pursuit|melee|brawl|fight|crime|theft|real):|^(ped:(hit|struck)|player:(attack|jump|traverse|board|punch|hit)|vehicle:(crash|breakin|carjack|horn|hop|weave|fall|alarm|enter)|traffic:handover|world:prop-broken|skate:trick)$/;

export function deaf<T>(ctx: Ctx, f: () => T, force?: () => Bag | undefined): T {
  if (!off()) return f();
  const ev = ctx.events as unknown as Bag, own = Object.hasOwn(ev, 'on'), on = ev.on as Any;
  ev.on = (name: string, fn: Any) => on.call(ev, name, MUTED.test(name) ? (e: Bag) => {
    if (name === 'vehicle:enter' && force?.()?.cars?.some((c: Bag) => c.v === e?.vehicle)) {
      const F = force()!, car = F.cars.find((c: Bag) => c.v === e.vehicle);
      F.dropCar(car, false);
      for (const o of F.cops) if (o.car === car) o.car = null;
    }
    if (!refused(`event ${name}`)) return fn(e);
  } : fn);
  try { return f(); } finally { if (own) ev.on = on; else delete ev.on; }
}
