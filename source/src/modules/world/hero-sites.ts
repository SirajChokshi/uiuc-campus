import type { AssetEntry } from '../../core/assets.ts';
import type { Entrance, XZ } from '../../core/data.ts';
import type { HeroSpec } from '../heroes/api.ts';
import { blocksDoor } from './clearance.ts';
import type { Grounds, Treatment } from './grounds.ts';
import type { Item } from './props.ts';

const AROUND: Record<string, { surface: string; polygon: XZ[] }[]> = {
  hero_watsons_neil: [{ surface: 'asphalt', polygon: [[-1457.7, -1146.6], [-1404.7, -1146.9], [-1404.8, -1139.6], [-1457.7, -1139]] }],
  hero_black_dog: [
    { surface: 'concrete', polygon: [[-1130.4, -1132.2], [-1111.4, -1191.3], [-1107.1, -1189.9], [-1125.8, -1130.8]] },
    { surface: 'concrete', polygon: [[-1120.1, -1128.9], [-1101.4, -1188], [-1094.9, -1185.9], [-1113.6, -1126.9]] },
    { surface: 'asphalt', polygon: [[-1111.9, -1191.2], [-1106.3, -1209], [-1097.9, -1212.1], [-1091.4, -1196.4], [-1092, -1194.3], [-1093, -1194.6], [-1095.7, -1186]] },
    { surface: 'asphalt', polygon: [[-1144.4, -1127.2], [-1137.9, -1149.7], [-1148.6, -1153.3], [-1147.4, -1157], [-1144.6, -1161], [-1131.2, -1156.7], [-1127.9, -1154], [-1137.1, -1124.9]] },
    { surface: 'asphalt', polygon: [[-1132, -1156.9], [-1127.5, -1155.4], [-1110.2, -1209.9], [-1119.6, -1213.1], [-1125.7, -1194.2], [-1120.4, -1192.5], [-1125.1, -1179.3]] },
  ],
};

const CURB_LAMPS = new Set([
  'champaign-lamp:-1213.5_-1131.4',
  'champaign-lamp:-1399.1_-1140.4',
  'champaign-lamp:-947.9_-309.4',
]);

type Grade = { kind?: unknown; build?: unknown; surface?: unknown; polygon?: unknown };
const pair = (v: unknown): v is XZ => Array.isArray(v) && Number.isFinite(v[0]) && Number.isFinite(v[1]);

export function heroGrounds(heroes: AssetEntry[], known: (building: string) => boolean): Grounds[] {
  const out: Grounds[] = [];
  for (const e of heroes) {
    const h = e.extra?.hero as (HeroSpec & { ground?: Grade | Grade[] }) | undefined;
    if (!h || !Array.isArray(h.origin) || h.origin.length < 3 || ![h.buildings ?? []].flat().some(known)) continue;
    const [ox, , oz] = h.origin;
    const asked = [h.ground ?? []].flat().flatMap((g): Treatment[] => {
      if (g?.kind !== 'grade' || (g.build ?? 'engine') !== 'engine' || typeof g.surface !== 'string' || !Array.isArray(g.polygon)) return [];
      return [{ surface: g.surface, border: 0, polygon: g.polygon.filter(pair).map(([x, z]): XZ => [ox + x, oz + z]) }];
    });
    const kept = (AROUND[e.id] ?? []).map((t): Treatment => ({ ...t, border: 0 }));
    if (kept.length || asked.length) out.push({ id: e.id, at: [ox, oz], ground: [...kept, ...asked] });
  }
  return out;
}

export function clearsDoor(it: Item, e: Entrance) {
  if (CURB_LAMPS.has(it.src?.id ?? it.id)) return Math.hypot(it.x - e.at[0], it.z - e.at[1]) < 1.5;
  return blocksDoor(it, e);
}
