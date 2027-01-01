import { knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts } from '../furnish.ts';
import type { PRoom } from '../plan.ts';

export type Seating = 'booths' | 'banquette' | 'communal' | 'high_tops' | 'lounge' | 'small_tables' | 'round_tables';
export interface Fittings { seating: Seating[]; booth?: number }
export type Counts = Map<string, { n: number; src: string }>;

const COUNTED: Record<string, Record<string, number>> = {
  'osm:relation/18243721#0.2': { display_table: 1 },
  'osm:relation/18243721#0.4': { tv: 3 },
  'osm:relation/19072544#0.4': { cooler_case: 3, tv: 2 },
  'osm:way/144003022#0.3': { cooler_case: 3, lounge_chair: 16, tv: 3 },
  'osm:way/245487838#0.3': { cooler_case: 3 },
  'osm:way/256998073#0.7': { dining_table: 5, tv: 2 },
  'osm:way/275572456#0.2': { tv: 3 },
  'osm:way/332100544#-1.3': { tv: 3, cooler_case: 1 },
  'osm:way/402050776#-1.4': { booth_seating: 4, lounge_chair: 8, coffee_table: 4 },
  'osm:way/402050784#0.2': { booth_seating: 3, jukebox: 1 },
  'osm:way/546416060#0.2': { cooler_case: 2, tv: 6 },
  'osm:way/556063144#0.2': { tv: 4 },
  'osm:way/585465882#0.2': { tv: 8, sofa: 1 },
  'osm:way/613546688#0.2': { arcade_cabinet: 1 },
  'osm:way/613802802#0.3': { booth_seating: 4 },
  'osm:way/614483586#0.3': { dining_table: 6, arcade_cabinet: 5, wall_display: 1 },
  'osm:way/650908956#0.3': { bench: 2, sofa: 1, coffee_table: 1 },
};

const SEATING: Record<string, Fittings> = {
  'a-plus-vip-lounge': { seating: ['banquette'], booth: 0xa8889a },
  'amys-place': { seating: ['small_tables', 'high_tops'] },
  'analog-wine-library': { seating: ['lounge', 'communal', 'small_tables'] },
  'anthem': { seating: ['banquette', 'small_tables', 'booths'], booth: 0x6e4c34 },
  'aspen-tap-house': { seating: ['round_tables'] },
  'barrelhouse-34': { seating: ['high_tops'] },
  'bunnys-tavern': { seating: ['booths', 'round_tables', 'high_tops'] },
  'chophouse-on-main': { seating: ['banquette', 'booths', 'high_tops'], booth: 0x6e4c34 },
  'collective-pour': { seating: ['communal'] },
  'fiesta-cafe': { seating: ['booths'] },
  'hounds-rest': { seating: ['booths'] },
  'ko-fusion': { seating: ['banquette'] },
  'kohinoor': { seating: ['booths'] },
  'ladro-enoteca': { seating: ['high_tops'] },
  'pour-bros-taproom': { seating: ['communal'] },
  'punch-bar-and-lounge': { seating: ['banquette', 'lounge', 'round_tables'], booth: 0xa4542e },
  'sangeat-indian-restaurant-and-bar': { seating: ['booths'] },
  'the-axe-bar': { seating: ['high_tops'] },
  'tumble-inn-tavern': { seating: ['high_tops'] },
};

const PLACES: Record<string, number> = { table: 4, cafe_table: 2, high_table: 3, round_table: 8 };
const SOFT: Record<string, number> = { sofa: 3, armchair: 1, bench: 2, booth: 4 };
const FLOOR: Record<string, number> = { table: 6, cafe_table: 4, high_table: 5, round_table: 12 };
const ASIDE = /private|party room|karaoke|staff|break ?room|back office/i;

export function countedIn(r: PRoom, o: FurnishOpts): [string, number][] {
  const own = Array.isArray(r.src.furnishings) ? r.src.furnishings.filter((f) => f?.item && Number(f.count) > 0).map((f): [string, number] => [vocab(f.item), Math.round(Number(f.count))]) : [];
  return [...Object.entries(COUNTED[`${o.building}#${r.src.id}`] ?? {}).map(([k, n]): [string, number] => [vocab(k), n]), ...own];
}

export function countsOf(list: [string, number][], area: number): Counts | undefined {
  const c: Counts = new Map();
  for (const [w, n] of list) {
    const k = knownKind(w);
    if (!k || n <= 0) continue;
    const had = c.get(k);
    if (had) had.n += n; else c.set(k, { n, src: w });
  }
  if (!c.size) return;
  let need = 0;
  for (const [k, q] of c) need += (FLOOR[k] ?? 0) * q.n;
  if (need > area * 1.6) for (const [k, q] of c) if (PLACES[k] || SOFT[k] || k === 'coffee_table' || q.n > 2) q.n = Math.max(1, Math.round((q.n * area) / need));
  return c;
}
export const countedSeats = (c: Counts) => [...c].reduce((s, [k, { n }]) => s + (PLACES[k] ?? SOFT[k] ?? 0) * n, 0);

export function seatingOf(r: PRoom, o: FurnishOpts): Fittings | undefined {
  const id = r.src.tenant && o.tenant?.(r.src.tenant)?.id;
  return !id || !Object.hasOwn(SEATING, id) || ASIDE.test(`${r.src.name ?? ''} ${r.src.use ?? ''}`) ? undefined : SEATING[id];
}
