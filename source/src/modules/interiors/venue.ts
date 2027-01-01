import type { BuildingMaterial, BuildingScope } from '../materials/api.ts';
import type { InteriorLayout, InteriorRoom } from './api.ts';
import { exactKind, type Kind } from './kinds.ts';
import type { PRoom } from './plan.ts';

export type Role = 'floor' | 'wall' | 'ceiling';
type Own = Pick<BuildingScope, 'own' | 'find'>;

const STUFF: [string, RegExp][] = [
  ['carpet', /carpet/], ['rubber', /rubber/], ['turf', /turf/], ['court', /sport_?floor|maple_sport/], ['glass', /glass|skylight|open_to/],
  ['exposed', /exposed/], ['ornate', /coffer|ornate|vault|dome|beam|tin_/], ['acoustic', /acoustic|ceiling_tile/], ['fabric', /fabric|padded|velvet|leather/],
  ['block', /block|cmu|cinder/], ['terrazzo', /terrazzo/], ['epoxy', /epoxy/], ['brick', /brick/], ['wood', /wood|plank|parquet|laminate|lvp|maple|oak|walnut|timber/],
  ['stone', /marble|travertine|stone|granite|slate/], ['concrete', /concrete/], ['vinyl', /vinyl|lino|vct/], ['tile', /tile|ceramic|porcelain|mosaic|quarry|terracotta/],
  ['wallpaper', /wallpaper/], ['plaster', /plaster|paint|drywall|stucco|stipple/], ['metal', /metal|steel/],
];
const CORE: Record<string, string> = { floor_carpet: 'carpet', floor_wood: 'wood', wood: 'wood', floor_tile: 'tile', floor_terrazzo: 'terrazzo', concrete: 'concrete', wall_paint: 'plaster', paint: 'plaster', stucco: 'plaster', ceiling_tile: 'acoustic', brick_red: 'brick', brick_brown: 'brick', brick_tan: 'brick', limestone: 'stone', sandstone: 'stone', granite: 'stone', fabric: 'fabric' };
const stuffOf = (s: string, role: Role): string | undefined => (Object.hasOwn(CORE, s) ? CORE[s] : role === 'wall' && /acoustic/.test(s) ? 'fabric' : STUFF.find(([, re]) => re.test(s))?.[0]);

const VAGUE = new Set(['dorm', 'apartment', 'apartment_unit', 'court', 'stage', 'counter', 'suite', 'other', 'pool', 'void']);
const roomOf = (tag: string) => (VAGUE.has(tag) ? undefined : exactKind(tag === 'hallway' ? 'corridor' : tag));

const BACK = new Set<Kind>(['storage', 'mechanical', 'workshop', 'garage', 'kitchen_pro', 'stairs', 'elevator', 'reserved']);

const HARD = new Set(['tile', 'vinyl', 'terrazzo', 'stone']);
const NICHE = ['shower', 'tub', 'backsplash', 'accent', 'wainscot'];

export interface Need {
  role: Role;
  kind: Kind;
  raw?: string;
  given: string;
  usual: string;
  styled?: boolean;
  vary?: number;
  room?: PRoom;
  plain?: string; recolour?: boolean;
}

export function venueSurface(scope: Own, n: Need): BuildingMaterial | undefined {
  if (!scope.own.length) return undefined;
  const fits = (m: BuildingMaterial) => !m.placement || m.placement === n.role;
  const named = n.given ? scope.find(n.given) : undefined;
  if (named) {
    const literal = (!Object.hasOwn(CORE, n.given) && named.name === n.given) || named.asset.toLowerCase() === n.given;
    if (literal || (named.indoor && fits(named))) return named;
  }
  if (n.styled) return undefined;

  const text = n.given || n.usual, want = stuffOf(text, n.role);
  if (!want) return undefined;
  const raw = (n.raw ?? n.kind).toLowerCase();
  const alike = (have: string | undefined) => have === want
    || (text === 'floor_tile' && have === 'vinyl') || (n.role === 'wall' && text === 'concrete' && have === 'block');
  const loose = n.role === 'floor' && (!n.given || n.given === 'floor_tile') && HARD.has(want);
  const mine: BuildingMaterial[] = [], niche: BuildingMaterial[] = [], any: BuildingMaterial[] = [];
  for (const m of scope.own) {
    if (!m.indoor || m.placement !== n.role) continue;
    const have = stuffOf(m.name.toLowerCase(), n.role) ?? m.tags.reduce<string | undefined>((s, t) => s ?? stuffOf(t, n.role), undefined) ?? CORE[m.key];
    const rooms = m.tags.map(roomOf).filter(Boolean);
    if (rooms.length) {
      if (raw === 'other' || !(rooms.includes(n.kind) || (raw.includes('lounge') && rooms.includes('lounge')))) continue;
      if (!alike(have) && !(loose && have && HARD.has(have))) continue;
      (NICHE.some((t) => m.tags.includes(t) && !raw.includes(t)) ? niche : mine).push(m);
    } else if (alike(have) && !BACK.has(n.kind)) any.push(m);
  }
  const list = mine.length ? mine : niche.length ? niche : any;
  return list[(n.vary ?? 0) % Math.max(1, list.length)];
}

export function usesVenue(list: readonly BuildingMaterial[], L: InteriorLayout): boolean {
  if (list.some((m) => m.indoor)) return true;
  if (!list.length) return false;
  const names = new Set(list.flatMap((m) => [m.name, m.asset.toLowerCase()]));
  const has = (s?: string) => typeof s === 'string' && names.has(s.toLowerCase());
  return Object.values(L.finishes ?? {}).some((f) => has(f?.floor) || has(f?.wall) || has(f?.ceiling))
    || L.floors.some((f) => f.rooms.some((r: InteriorRoom) => has(r.floorMaterial) || has(r.wallMaterial) || has(r.ceilingMaterial)));
}
