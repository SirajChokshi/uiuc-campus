import type { XZ } from '../../../../core/data.ts';

type Tags = Record<string, string>;

const NS: Tags = { usage: 'branch', operator: 'Norfolk Southern Railway', maxspeed: '10 mph', 'railway:traffic_mode': 'freight' };
const CN: Tags = { usage: 'main', operator: 'Canadian National Railway', maxspeed: '79 mph', 'railway:ctc': 'yes', 'railway:rail': 'continuous' };
const VIP: Tags = { service: 'siding', operator: 'Canadian National Railway' };
const SPUR: Tags = { railway: 'disused', service: 'spur', operator: 'Canadian National Railway' };

const WAYS: [Tags, number[]][] = [
  [NS, [5336964, 737691332, 737691333, 737699691]],
  [CN, [117852386, 117852387, 117852392, 117852393, 117852396, 166665533, 220544779, 220544780, 220544781, 220544782, 220544783, 220544784, 237755392, 237755393, 1092763247, 1092763250, 1134107520, 1134107522, 1134107524, 1134107526, 1134107528]],
  [VIP, [5340790, 1092763248, 1092763249]],
  [SPUR, [1124346091]],
];
const byWay = new Map<string, Tags>(WAYS.flatMap(([t, ids]) => ids.map((i) => [`osm:way/${i}`, t] as [string, Tags])));
const byName: Record<string, Tags> = { 'CN Champaign Subdivision': CN, 'Mansfield Branch': NS, 'Champaign VIP Track': VIP, 'Seymour Spur': SPUR };

export function knownTags(id: string, name: string | undefined): Tags | undefined {
  return byWay.get(id.split('#')[0]) ?? (id.startsWith('osm:way/') && name ? byName[name] : undefined);
}
export interface Guard { lights: boolean; gate: boolean; bell: boolean }
const g = (code: number): Guard => ({ lights: !!(code & 1), gate: !!(code & 2), bell: !!(code & 4) });
const CROSSINGS: [number, number, number][] = [
  [-560.8, -1436.5, 5], [-418.6, -1387.5, 1], [-473.1, -1405.9, 1], [-1046.8, -1604.6, 5], [-669, -1474.1, 0], [5.9, -1240.5, 0],
  [1550.5, -831, 5], [835.7, -940.5, 1], [976.5, -904.9, 1], [267.1, -1149.9, 1], [-136.4, -1290.1, 1], [677.8, -991.1, 7], [666.1, -995.2, 7],
];
export function knownGuard(x: number, z: number): Guard | undefined {
  const c = CROSSINGS.find((q) => Math.hypot(q[0] - x, q[1] - z) < 4);
  return c && g(c[2]);
}

export const MILES: { line: string; at: XZ; mile: number; up: XZ }[] = [
  { line: 'CN Champaign Subdivision', at: [-1593.1, 2394.2], mile: 130, up: [-1700, 3400] },
  { line: 'Mansfield Branch', at: [-950.6, -1571.9], mile: 31.9, up: [-2624.6, -2252.2] },
];
export const SIGNALS: XZ[] = [[-1532.8, 1759], [-950.6, -1571.9]];
export const HAND: XZ[] = [[-1390, 620.1]];
export const surveyed = (name: string | undefined) => !!name && name in byName;
