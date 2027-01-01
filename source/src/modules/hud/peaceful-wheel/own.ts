import { MY_CAR, RECOVER } from '../../../core/keys/keys-text/slices.ts';
import type { Context } from '../../../core/keys/scheme.ts';
import type { Slice } from '../../../core/keys/wheel.ts';
import { fromMetres } from '../move-guide/units.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';

interface OwnCar { readonly car: Vehicle | null; call(): boolean; recover(): boolean; is?(v: Vehicle | null | undefined): boolean }

export const CALL_ICON = 'M5 17v2m14-2v2M3.5 17v-4l2-1 2-4h9l2 4 2 1v4zM7 14h1m8 0h1M9.5 5a3.5 3.5 0 015 0M8 3a6 6 0 018 0';
export const RECOVER_ICON = 'M14.5 6.5a4 4 0 015-4l-2.5 2.5.5 2 2 .5 2.5-2.5a4 4 0 01-5 5L8 20.5a2 2 0 01-3-3l8.5-8.5';

export const ownCar = (ctx: Ctx): OwnCar | null => {
  const o = (ctx.services.vehicles as { own?: OwnCar | null } | undefined)?.own;
  return o && typeof o.call === 'function' && typeof o.recover === 'function' ? o : null;
};

export function ownSlices(ctx: Ctx, c: Context): Slice[] {
  const own = ownCar(ctx), S = ctx.services, P = S.player;
  if (!own || !P || c === 'game' || c === 'ride') return [];
  const v = own.car, mine = !!v && (own.is ? own.is(P.vehicle) : P.vehicle === v);
  const indoors = !!S.interiors?.inside || !!S.homes?.current;
  const busy = !!S.activities?.active && !(S.activities as { enRoute?: boolean }).enRoute;
  const st = v ? S.vehicles?.status?.(v) : undefined;
  const broken = !!v && (v.health <= 0 || (!!st && (!st.drivable || st.flipped)));
  const dented = !!v && v.health < 99;
  const gap = v ? Math.round(Math.hypot(v.position.x - P.position.x, v.position.y - P.position.y, v.position.z - P.position.z)) : 0;
  const toast = (t: string) => S.hud?.toast(t, 2.5);

  const recover: Slice = {
    id: 'own-recover', label: 'Recover car', short: RECOVER, icon: RECOVER_ICON, color: broken || dented ? '#ff8a3d' : '#f2b48a',
    detail: broken ? 'Repair your car and set it down' : dented ? 'Repair your car' : 'Set your car down on clear ground',
    order: 16, rough: false, theft: false,
    off: indoors ? 'Step outside first' : c === 'drive' && !mine ? 'Get out first' : undefined,
    run: () => {
      if (!ownCar(ctx)?.recover()) toast('Can’t recover your car right now');
    },
  };
  if (mine) return [{ ...recover, order: 75 }];
  const call: Slice = {
    id: 'own-car', label: 'Call your car', short: MY_CAR, icon: CALL_ICON, color: '#ff7a3d',
    detail: !v ? 'Bring your car over' : (own as { waits?(): boolean }).waits?.() ? `Show the way · ${fromMetres(gap)} away` : gap < 35 ? 'Your car is nearby' : `Bring your car over · ${gap} m away`,
    order: 15, rough: false, theft: false,
    off: indoors ? 'Step outside first' : c === 'drive' ? 'Get out first' : busy ? 'Finish or abandon the current activity first' : undefined,
    run: () => {
      ownCar(ctx)?.call();
    },
  };
  if (c === 'drive') return [];
  if (v && v.health <= 0) return [recover];
  return v ? [call, recover] : [call];
}
