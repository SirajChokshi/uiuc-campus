import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { isCarRoad } from '../sites.ts';
import type { Stage } from '../packs/story/stage.ts';
import { partAllowed } from './gate.ts';

export const mayAdopt = (v: Vehicle) => partAllowed('drive:adopt-car') || !/^(vehicles|traffic|transit|police|parked|parking)$/.test(v.owner ?? 'vehicles');

const asked = new WeakMap<object, number>();

export function relend(st: Stage) {
  const t = st.s.elapsed ?? 0, last = asked.get(st);
  if (last !== undefined && t - last < 1) return;
  asked.set(st, t);
  const me = st.here, h = st.ctx.geo?.nearestRoad?.(me[0], me[1], 120, isCarRoad);
  const lane: XZ = h ? [h.x - h.dz * (h.road.oneway ? 0 : Math.min(3, h.road.width / 4)), h.z + h.dx * (h.road.oneway ? 0 : Math.min(3, h.road.width / 4))] : me;
  const dx = h?.dx ?? 0, dz = h?.dz ?? -1;
  const v = st.lend({ name: '', lane, yaw: yawFromDir(dx, dz), center: h ? [h.x, h.z] : me, dx, dz, width: h?.road.width ?? 8, oneway: !!h?.road.oneway, curb: lane });
  if (v) st.s.hud.toast('Gerald is back. Hop in!', 3);
}
