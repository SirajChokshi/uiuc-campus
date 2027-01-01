import type { Entrance } from '../../core/data.ts';
import { isPlanter } from './planters.ts';
import type { Barrier, Item } from './props.ts';

const SCENIC = new Set(['statue', 'sculpture', 'fountain', 'jet', 'asset']);
const WIDE: Record<string, number> = { bike_rack: 1.8, bench: 1, dumpster: 1, picnic: 1, bike_shelter: 4, notice_board: 1.5, cafe_table: 1.3, building_sign: 0.8, kiosk: 0.6, transit_kiosk: 0.8, cabinet: 0.7 };
const LAMPY = new Set(['lamp', 'street_sign', 'speed_sign', 'ped_sign', 'oneway_sign']);
const TRAFFIC = new Set(['stop_sign', 'yield_sign']);
export const half = (it: Item) => WIDE[it.kind] ?? 0.3;

export function blocksDoor(it: Item, e: Entrance) {
  const dx = it.x - e.at[0], dz = it.z - e.at[1], h = half(it);
  if (Math.abs(dx) > 25 || Math.abs(dz) > 25 || TRAFFIC.has(it.kind)) return false;
  const k = !it.inferred || LAMPY.has(it.kind) ? 0.5 : 1;
  const reach = (e.main ? 14 : 8) * k + h, wide = (e.main ? 5 : 3) * k + h;
  const fx = -Math.sin(e.yaw ?? 0), fz = -Math.cos(e.yaw ?? 0), f = dx * fx + dz * fz, s = Math.abs(dz * fx - dx * fz);
  return f > -2 && f < reach && s < wide;
}

export function wallBlocksDoor(b: Barrier, x: number, y: number, z: number, e: Entrance) {
  return isPlanter(b) ? Math.hypot(x - e.at[0], z - e.at[1]) < 1.5 : blocksDoor({ id: b.id, kind: 'bollard', x, y, z, yaw: 0, inferred: true }, e);
}

export interface OpenSite { at: [number, number]; radius: number }
export function inSite(it: Item, sites: readonly OpenSite[]) {
  if (!it.inferred && !SCENIC.has(it.kind)) return false;
  return sites.some((l) => Math.hypot(it.x - l.at[0], it.z - l.at[1]) < l.radius * (it.inferred ? 0.9 : 1));
}
