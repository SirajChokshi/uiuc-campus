import type { RiderCast } from '../cabby-core/parts.ts';
import type { PackHost } from '../packs.ts';
import { calmCast } from './index.ts';
import { shielded } from './safe.ts';

export function calmParty<C extends new (host: PackHost, cast: RiderCast, ...rest: never[]) => object>(Party: C): C {
  return new Proxy(Party, {
    construct(T, [host, cast, ...rest]: [PackHost, RiderCast, ...never[]], to) {
      return shielded(host.ctx, () => Reflect.construct(T, [host, cast?.rider && cast.lines ? calmCast(cast) : cast, ...rest], to));
    },
  });
}
