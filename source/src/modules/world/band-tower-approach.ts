
import { BAND_TOWER } from '../../core/band-tower-id.ts';
import type { XZ } from '../../core/data.ts';
import type { Item } from './props.ts';

export { BAND_TOWER };
export type Area4 = [number, number, number, number];
export const TOWER: Area4 = [-1046.5, 420.8, -1041.1, 426.3];
export const STAIR_FOOT: Area4 = [-1046, 418.5, -1043.5, 421.5];
export const APPROACH: Area4[] = [[-1044.8, 393.2, -1042.8, 398.5], [-1046, 397, -1044.8, 418.5]];

export interface PinnedProp { building: string; id: string; at: XZ; to: XZ; yaw?: number; height?: number; tags?: Record<string, string>; pinned: true }

const pole = (id: string, at: XZ, to: XZ): PinnedProp => ({ building: BAND_TOWER, id, at, to, height: 10.2, tags: { asset: 'prop_gl_flood_small' }, pinned: true });
const bench = (id: string, at: XZ, to: XZ): PinnedProp => ({ building: BAND_TOWER, id, at, to, yaw: -Math.PI / 2, pinned: true });

export const BAND_TOWER_PROPS: PinnedProp[] = [
  pole('osm:node/8355841417', [-1046.1, 418.8], [-1043.8, 417]),
  pole('osm:node/8355833516', [-1046.4, 410.2], [-1044, 408.5]),
  pole('osm:node/8355833515', [-1046.4, 401.4], [-1044, 400]),
  bench('osm:node/5417549132', [-1044.3, 404.4], [-1044, 403]),
  bench('osm:node/5417549133', [-1043.4, 404.3], [-1044, 405.5]),
  bench('osm:node/5417549134', [-1044.2, 412.9], [-1043.9, 411.5]),
  bench('osm:node/5417549135', [-1043.4, 413], [-1043.9, 414]),
];
const PINS = new Map(BAND_TOWER_PROPS.map((p) => [p.id, p]));

export function pinOf(it: Pick<Item, 'id' | 'src'>): PinnedProp | undefined {
  const p = PINS.get(it.id), at = it.src?.at;
  return p && at && at[0] === p.to[0] && at[1] === p.to[1] ? p : undefined;
}

export function extentOf(it: Item, yaw = it.yaw): XZ {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  const [u, v] = it.kind === 'bench' ? [0.95, 0.45] : it.kind === 'bike_rack' ? [2.3, 0.9] : it.kind === 'bike_shelter' ? [4, 2.3] : it.kind === 'cafe_table' || it.kind === 'picnic' ? [1.3, 1.3] : /dumpster|notice_board|cabinet|building_sign|transit_kiosk/.test(it.kind) ? [1.2, 0.7] : [0.5, 0.5];
  return [c * u + s * v, s * u + c * v];
}
const meets = ([a, b, c, d]: Area4, x: number, z: number, ex: number, ez: number) => x + ex > a && x - ex < c && z + ez > b && z - ez < d;
const HEAD = 1.6;

export function blocksBandTower(it: Item, x = it.x, z = it.z, yaw = it.yaw): boolean {
  if (it.kind === 'manhole' || x < -1052 || x > -1035 || z < 388 || z > 432) return false;
  const [ex, ez] = extentOf(it, yaw), head = /lamp$|floodlight|pole$/.test(it.kind) ? HEAD : 0;
  return meets(TOWER, x, z, Math.max(ex, head), Math.max(ez, head)) || meets(STAIR_FOOT, x, z, ex, ez) || APPROACH.some((a) => meets(a, x, z, ex, ez));
}
