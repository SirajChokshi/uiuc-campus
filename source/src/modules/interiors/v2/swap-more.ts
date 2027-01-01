import type { Item } from '../furnish.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { behind, gapTo } from './props-fit.ts';

export interface Tools {
  f: Floor; r: PRoom; items: Item[]; turn: number; about: string; young: boolean;
  id: (it: Item) => string;
  atop: (it: Item, id: string) => boolean;
  stand: (it: Item, id: string, kind: string, back?: boolean) => boolean;
  replace: (it: Item, id: string, kind: string) => boolean;
  lay: (it: Item, id: string, side?: number, turn?: number) => void;
  onTop: (it: Item) => Item[];
  picture: (it: Item) => boolean;
  tally: (k: string) => number;
  drop: (it: Item) => boolean;
  gone: (it: Item) => boolean;
}

const C = (s: string) => `hd_clutter_${s}`;
const FARM = /farm|barn|dairy|agronom|soybean|swine|beef|poultry|horticult|crop|feed|grain|seed|greenhouse|animal|livestock|equine|stable/i;
const HANDS = /maint|repair|supply|supplies|custod|janitor|plant|tool|equip|shed|bulk|warehouse|garage|grounds|receiving|loading|parts|bike|athletic|kitchen|food|pantry/i;
const CLERICAL = /file|files|record|archiv|office|admin|copy|print/i;
const SWEET = /ice cream|creamery|scoop|yogurt|yoghurt|gelato|frozen|custard|dessert|donut|doughnut|cookie|candy|boba|smoothie|juice/i;
const SPA = /spa\b|massage|salon|beauty|facial|wellness|esthet|aesthet/i;

const KIN: string[][] = [
  ['office_meeting', 'office_paperwork', 'study_textbook', 'office_binders'],
  ['kitchen_dishes', 'kitchen_prep', 'kitchen_pantry', 'shop_produce'],
  ['cafe_latte', 'cafe_takeaway', 'cafe_pastry_board'],
  ['bar_pints', 'bar_bottles'],
  ['study_laptop', 'dorm_headphones'],
];

const BARE: [RegExp, RegExp, string[]][] = [
  [/coffee_table|table_coffee/, /^(apartment|living|bedroom|dorm|lobby|lounge)$/, ['living_coffee_table', 'living_board_games', 'cafe_latte']],
  [/home_dining_table|table_two_top|bistro/, /^(apartment|living|dining_room)$/, ['kitchen_fruit', 'cafe_latte']],
  [/dresser/, /^(bedroom|apartment|dorm)$/, ['office_plant', 'study_book_stack']],
  [/table_two_top|table_four_top|bistro|table_communal/, /^cafe$/, ['cafe_latte', 'cafe_takeaway', 'cafe_pastry_board']],
  [/table_two_top|table_four_top|bistro/, /^restaurant$/, ['cafe_condiments', 'bar_wine']],
  [/desk_student|group_study/, /^classroom$/, ['study_textbook', 'study_book_stack', 'study_laptop']],
];

const has = (T: Tools, re: RegExp) => T.items.some((o) => re.test(T.id(o)));
const place = (T: Tools) => `${T.f.b.name ?? ''} ${T.about}`;

function hands(T: Tools) {
  const k = T.r.kind;
  if (k === 'kitchen_pro' || k === 'mechanical' || k === 'garage') return true;
  if (k !== 'workshop' && k !== 'storage') return false;
  if (CLERICAL.test(T.about) || has(T, /filing_cabinet|book_cart/)) return false;
  return k === 'workshop' || FARM.test(place(T)) || HANDS.test(T.about) || /^(industrial|gym|arena|stadium|parking|medical|dining|hotel)$/.test(T.f.use);
}

export function wholeRoom(T: Tools) {
  const k = T.r.kind;
  if (k === 'workshop' && !has(T, /workbench|tool_cabinet|animal_pen|grow_bench|prep_table|hay/) && !/barn|greenhouse|apparatus/.test(T.r.src.kind)) {
    const desk = T.items.find((o) => /desk_office|folding_table/.test(T.id(o)) && behind(T.r, o) < 0.4);
    if (desk && T.replace(desk, 'util_workbench', 'workbench')) {
      const cab = T.items.find((o) => /storage_cabinet/.test(T.id(o)));
      if (cab) T.replace(cab, 'util_tool_cabinet', 'custom');
    }
  }
  if (has(T, /massage_table/) && SPA.test(place(T))) {
    const tables = T.items.filter((o) => /massage_table/.test(T.id(o))), desks = T.items.filter((o) => /desk/.test(T.id(o)) && !/chair/.test(T.id(o)));
    for (const o of T.items) {
      if (!/desk_chair|chair_task/.test(T.id(o))) continue;
      if (tables.some((t) => gapTo(t, o.x, o.z) < 1.2) && !desks.some((d) => gapTo(d, o.x, o.z) < 0.8)) T.stand(o, 'hd_var_com_chair_bistro_a', 'chair', false);
    }
  }
}

export function more(T: Tools, it: Item, id: string): boolean {
  const k = T.r.kind;
  switch (id) {
    case 'com_mannequin':
      return (k === 'storage' || k === 'workshop') && (T.replace(it, 'hd_clutter_shop_stock_boxes', 'custom') || T.drop(it));
    case 'hd_clutter_office_boxes':
      return hands(T) && T.stand(it, C('shop_stock_boxes'), it.kind);
    case 'hd_clutter_office_paperwork': case 'hd_clutter_office_binders': case 'hd_clutter_office_meeting': case 'hd_clutter_office_plant':
      if (hands(T)) return T.drop(it);
      break;
    case 'home_cabinet_base':
      if (k !== 'clinic' || T.onTop(it).length) return false;
      return T.tally('case') === 0 && T.stand(it, 'hd_clinic_cart', 'cabinet', true);
    case 'home_cabinet_wall':
      return k === 'clinic' && ((T.tally('upper') === 0 && T.picture(it)) || T.drop(it));
    case 'com_pastry_case':
      return k === 'kitchen_pro' && SWEET.test(place(T)) && T.stand(it, 'com_chest_freezer', 'custom', true);
    case 'hd_clutter_kitchen_prep': case 'hd_clutter_shop_produce':
      if (k === 'kitchen_pro' && SWEET.test(place(T))) return T.atop(it, C(['kitchen_dishes', 'cafe_counter_cups', 'kitchen_fruit'][T.tally('sweet') % 3]));
      break;
    case 'hd_clutter_shop_stock_boxes':
      if (k === 'kitchen_pro' && it.y < 0.2 && T.tally('crates') > 0) return T.drop(it);
      return false;
    case 'acad_exhibit_panel':
      return T.tally('panel2') > 0 && (T.picture(it) || T.drop(it));
    case 'acad_bookshelf_office':
      return k === 'gallery' && !/librar|book|archiv|read/i.test(T.about) && !T.onTop(it).length && T.drop(it);
  }
  if (!id.startsWith('hd_clutter_') || it.y < 0.3 || k === 'shop') return false;
  const what = id.slice(11), kin = KIN.find((g) => g.includes(what));
  if (!kin) return false;
  const n = T.tally(what);
  if (n < 2 || n % 3 === 0) return false;
  const next = kin[(kin.indexOf(what) + (n % 3)) % kin.length];
  if (kin === KIN[2] && k !== 'cafe' && k !== 'kitchen') return false;
  if (kin === KIN[3] && k !== 'bar') return false;
  if (next === 'shop_produce' && k !== 'kitchen_pro') return false;
  if (next === 'kitchen_pantry' && k !== 'kitchen_pro' && k !== 'kitchen') return false;
  if (k === 'kitchen_pro' && /prep|produce/.test(next) && SWEET.test(place(T))) return false;
  return T.atop(it, C(next));
}

export function furnishBare(T: Tools) {
  const k = T.r.kind;
  if (T.young || (T.f.opts.density ?? 1) < 1) return;
  let laid = 0;
  for (const it of T.items) {
    if (laid >= 10) break;
    if (it.y > 0.1 || T.gone(it) || !it.model?.endsWith('|0.00|1')) continue;
    const id = T.id(it);
    if (id.startsWith('hd_chain') || id.startsWith('local_') || id === 'acad_table_coffee') continue;
    const rule = BARE.find(([m, rooms]) => m.test(id) && rooms.test(k));
    if (!rule || T.onTop(it).length) continue;
    const n = T.tally('bare'), school = k === 'classroom';
    if (school && (n + T.turn) % 3 !== 0) continue;
    if (/dresser/.test(id) && (n + T.turn) % 2) continue;
    const pick = rule[2][(T.turn + n) % rule[2].length];
    const off = it.w > 1.5 ? (n % 2 ? 0.4 : -0.4) : it.w > 1 ? ((T.turn % 3) - 1) * 0.15 : 0;
    T.lay(it, C(pick), off, (((T.turn >> 3) + n) % 5 - 2) * 0.08);
    laid++;
  }
}
