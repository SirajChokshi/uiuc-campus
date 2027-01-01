import { CATALOG, type ItemDef } from '../catalog.ts';
import type { Floor } from './pass.ts';
import { GEAR, type Gear } from './tpl-e-gear.ts';

export interface Spec { id: string; kind: string; key: string; def: ItemDef; w: number; h: number; d: number; top: number; fix?: string }

const KIND: [RegExp, string][] = [
  [/^hd_clutter/, 'custom'], [/^(hd_art|hd_hall_framed)/, 'art'], [/whiteboard/, 'whiteboard'], [/range_commercial|home_stove/, 'stove'], [/prep_table/, 'prep_table'], [/home_(mini_)?fridge/, 'fridge'],
  [/fridge_display/, 'cooler'], [/kitchen_run|counter_run|kitchenette|back_counter/, 'kitchen_counter'], [/serving_line/, 'serving_counter'],
  [/storage_shelf/, 'shelf'], [/vending/, 'vending'], [/washer/, 'washer'], [/trash_bin|trash_can|wastebasket/, 'trash'],
  [/armchair|chair_lounge/, 'armchair'], [/sofa|loveseat|futon/, 'sofa'], [/desk_chair|chair_task/, 'office_chair'], [/chair/, 'chair'],
  [/stool/, 'stool'], [/coffee_table/, 'coffee_table'], [/rug/, 'rug'], [/floor_mat/, 'mat'], [/bed_(full|queen)/, 'bed'],
  [/nightstand/, 'nightstand'], [/dresser/, 'dresser'], [/wardrobe/, 'wardrobe'], [/bookshelf/, 'bookshelf'], [/home_desk$/, 'student_desk'], [/desk_office/, 'desk'], [/dorm_bed(_[ab])?$/, 'twin_bed'],
  [/floor_lamp/, 'lamp'], [/home_plant/, 'plant'], [/tv_on_stand/, 'tv'], [/tv_wall|wall_display/, 'wall_tv'], [/wall_mirror/, 'mirror'],
  [/wall_clock/, 'clock'], [/board$/, 'board'], [/lockers/, 'lockers'], [/bench/, 'bench'],
  [/two_top|bistro_round|table_round|miazas_table/, 'cafe_table'], [/table_high/, 'high_table'], [/four_top|communal|dining_table|group_study/, 'table'],
  [/laptop|monitor/, 'computer'], [/clothes|clothing_rack/, 'clothes_rack'], [/piano/, 'piano'], [/pool_table/, 'pool_table'], [/foosball/, 'foosball'], [/arcade/, 'arcade'], [/sink_cabinet/, 'sink'], [/utility_vanity/, 'vanity'], [/home_shower/, 'shower'], [/fireplace/, 'fireplace'],
];
const TOP: [RegExp, number][] = [
  [/prep_table|back_counter|folding_counter/, 0.9], [/kitchen_run|counter_run|cabinet_base|dishwasher/, 0.914], [/cubbies/, 0.91],
];

const memo = new WeakMap<Floor['exact'], Map<string, Spec | null>>();

export function spec(f: Floor, id: string): Spec | null {
  let m = memo.get(f.exact);
  if (!m) memo.set(f.exact, (m = new Map()));
  let s = m.get(id);
  if (s !== undefined) return s;
  const g = id.startsWith('gear_') ? GEAR[id.slice(5) as Gear] : undefined;
  if (g) { const [kind, size] = g, [w, h, d] = size; m.set(id, (s = { id, kind, key: '', fix: `tple:${id.slice(5)}`, def: { size }, w, h, d, top: h })); return s; }
  const k = KIND.find(([re]) => re.test(id))?.[1] ?? 'custom', kind = Object.hasOwn(CATALOG, k) ? k : 'custom';
  const c = f.exact(`furn_${id}`, kind) as (ReturnType<Floor['exact']> & { turn?: number }) | null;
  s = null;
  if (c && !c.turn) {
    const [w, h, d] = c.def.size, x = ((c as { e?: { extra?: unknown } }).e?.extra ?? {}) as { surface_height_m?: number; anchors?: { anchor_surface?: { position?: number[] } } };
    const rest = x.anchors?.anchor_surface?.position?.[1] ?? x.surface_height_m;
    s = { id, kind, key: c.key, def: c.def, w, h, d, top: TOP.find(([re]) => re.test(id))?.[1] ?? (typeof rest === 'number' && rest > 0.2 && rest <= h + 0.01 ? rest : h) };
  }
  m.set(id, s);
  return s;
}
