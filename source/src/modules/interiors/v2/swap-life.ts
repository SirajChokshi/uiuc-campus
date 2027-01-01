import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import { HALF } from '../plan.ts';
import { beside, clash, within } from './props-fit.ts';
import { senseOf, tenantType } from './sense-type.ts';
import type { Tools } from './swap-more.ts';

export interface Hands extends Tools {
  size: (id: string, kind?: string) => number[] | undefined;
  put: (id: string, kind: string, at: Pick<Item, 'x' | 'y' | 'z' | 'yaw'>) => Item | undefined;
  carry: (it: Item, id: string, kind: string, top: number) => boolean;
}

const C = (s: string) => `hd_clutter_${s}`;
const FOOD = /^(restaurant|cafe|bar|dining_hall|grocery)$/;
const SWEET = /ice cream|creamery|yogurt|yoghurt|gelato|custard|dessert|donut|doughnut|boba|bubble tea|candy/i;
const COOKING = /food|culinary|cook|kitchen|nutrition|dietet|bak/i;

const TABLES: Record<string, string[]> = {
  office: ['office_meeting', 'office_paperwork', 'study_laptop'], open_office: ['study_laptop', 'office_meeting', 'office_paperwork'],
  meeting: ['office_meeting', 'study_laptop', 'cafe_latte'], library: ['study_textbook', 'study_book_stack', 'study_laptop'],
  lounge: ['living_board_games', 'cafe_latte', 'study_textbook'], kitchen: ['cafe_latte', 'kitchen_fruit', 'cafe_takeaway'],
  dining: ['cafe_condiments'], bar: ['bar_pints', 'bar_bottles'], ballroom: ['kitchen_fruit', 'cafe_pastry_board'],
  game_room: ['living_board_games', 'dorm_snacks'], classroom: ['study_textbook', 'study_laptop'],
};
const TABLE = /group_study|ike_dining_table|table_communal|table_four_top|table_two_top|bistro_round|table_high|home_dining_table|shebik_reading|folding_table|table_banquet/;

const typeIn = (T: Tools) => {
  const t = T.r.src.tenant ? T.f.tenant(T.r.src.tenant) : undefined;
  return (t && tenantType(t)) || senseOf(T.f).type;
};

export function misfit(T: Hands, it: Item, id: string): boolean {
  const k = T.r.kind, place = `${T.about} ${T.f.b.name ?? ''}`;
  switch (id) {
    case 'com_prep_table':
      if ((k !== 'lab' && k !== 'workshop' && k !== 'studio' && k !== 'clinic') || COOKING.test(place) || FOOD.test(typeIn(T))) return false;
      return T.carry(it, 'hd_var_acad_desk_office_a', 'desk', 0.745);
    case 'com_counter_service':
      if (!/^(lobby|office|open_office|workshop|garage|bank|clinic|library)$/.test(k) || FOOD.test(typeIn(T)) || /cafe|café|coffee|food|snack|concession/i.test(T.about)) return false;
      return T.replace(it, 'acad_reception_desk', 'reception');
    case 'com_salad_bar':
      return SWEET.test(place) && T.replace(it, 'com_chest_freezer', 'custom');
    case 'acad_chair_task': case 'hd_var_acad_chair_task_a': case 'hd_var_acad_chair_task_b':
      return (k === 'bedroom' || k === 'apartment') && T.stand(it, 'hd_var_home_desk_chair_a', 'office_chair', false);
    case 'com_stool_bar':
      if (k === 'workshop' || k === 'lab') return T.stand(it, 'acad_stool_lab', 'stool', false);
      return (k === 'apartment' || k === 'living') && T.stand(it, 'home_bar_stool', 'stool', false);
    case 'home_trash_can':
      return k === 'corridor' && T.drop(it);
  }
  return false;
}

function onWall(T: Hands, [w, h, d]: number[], y: number, near: Item, taken: Item[]) {
  const r = T.r;
  let best: { x: number; y: number; z: number; yaw: number } | undefined, bd = Infinity;
  if (y + h > r.h - 0.1) return undefined;
  for (const W of r.walls) {
    if (W.len < w + 0.3) continue;
    const sg = W.left === r.i ? 1 : -1, n: XZ = [-W.dz * sg, W.dx * sg], off = (W.left < 0 || W.right < 0 ? 0 : HALF) + d / 2 + 0.005, yaw = yawFromDir(n[0], n[1]);
    for (let t = w / 2 + 0.12; t <= W.len - w / 2 - 0.12; t += 0.2) {
      const x = W.a[0] + W.dx * t + n[0] * off, z = W.a[1] + W.dz * t + n[1] * off, dist = Math.hypot(x - near.x, z - near.z);
      if (dist >= bd) continue;
      if (W.cuts.some((c) => c.y0 < y + h && c.y1 > y && t + w / 2 > c.t0 - (c.kind === 'window' ? 0.12 : 0.8) && t - w / 2 < c.t1 + (c.kind === 'window' ? 0.12 : 0.8))) continue;
      if (r.doors.some((o) => Math.hypot(o.at[0] - x, o.at[1] - z) < o.w / 2 + 0.6)) continue;
      const box = { x, z, yaw, w, d };
      if (!inPoly(r.poly, x, z) || [-1, 1].some((s) => !inPoly(r.poly, ...beside(box, (s * w) / 2, d / 2 + 0.3)))) continue;
      const [px, pz] = beside(box, 0, 0.1), room = { x: px, z: pz, yaw, w: w + 0.15, d: d + 0.25 };
      if (taken.some((o) => o.y < y + h + 0.05 && o.y + o.h > 0.3 && o.h > 0.05 && clash(room, o, 0))) continue;
      best = { x, y, z, yaw }; bd = dist;
    }
  }
  return best;
}

function mount(T: Hands, id: string, kind: string, y: number, near: Item, taken: Item[]) {
  const s = T.size(id, kind), at = s && onWall(T, s, y, near, taken);
  const it = at && T.put(id, kind, at);
  if (it) taken.push(it);
  return it;
}

function set(T: Hands, host: Item, id: string, top: number, side: number, fwd = 0, turn = 0) {
  const s = T.size(id);
  if (!s) return false;
  const [w, , d] = s, [x, z] = beside(host, side, fwd), y = host.y + top;
  if (Math.abs(side) + w / 2 > host.w / 2 + 0.01 || Math.abs(fwd) + d / 2 > host.d / 2 + 0.01) return false;
  const box = { x, z, yaw: host.yaw, w, d };
  if (T.items.some((o) => o !== host && !T.gone(o) && Math.abs(o.y - y) < 0.25 && clash(box, o, 0.04))) return false;
  return !!T.put(id, 'custom', { x, y, z, yaw: host.yaw + turn });
}

export function enliven(T: Hands) {
  const k = T.r.kind, r = T.r;
  if (T.young || (T.f.opts.density ?? 1) < 1 || (r.src.space && !r.src.space.derived)) return;
  const live = T.items.filter((o) => !T.gone(o));
  const turn = (T.turn + r.i * 7) >>> 0;

  if (k === 'bathroom') {
    const wet = live.find((o) => /bathtub|shower/.test(T.id(o))) ?? live.find((o) => /vanity|sink/.test(T.id(o)));
    if (wet && !live.some((o) => /towel/.test(T.id(o)))) mount(T, 'home_towel_rack', 'custom', 0.75, wet, live.slice());
    return;
  }
  let laid = 0;
  for (const it of live) {
    if (laid >= 8) break;
    if (it.y > 0.1 || !it.model?.endsWith('|0.00|1')) continue;
    const id = T.id(it), n = laid + turn, jitter = ((n % 5) - 2) * 0.07;
    if (/desk_office/.test(id) && /^(office|open_office|clinic|lobby)$/.test(k)) {
      const on = T.onTop(it), screen = on.find((o) => /monitor/.test(T.id(o)));
      if (on.length > 1 || (k === 'open_office' && T.tally('desk') % 2)) continue;
      const what = C(['office_paperwork', 'office_binders', 'office_meeting'][n % 3]), s = T.size(what);
      if (!s) continue;
      const dir = n % 2 ? 1 : -1, edge = it.w / 2 - s[0] / 2 - 0.03;
      if (screen) {
        const [u, v] = within(it, screen.x, screen.z), want = dir * Math.min(u * dir, edge - s[0] / 2 - screen.w / 2 + 0.03);
        if (Math.abs(want) + screen.w / 2 > it.w / 2) continue;
        [screen.x, screen.z] = beside(it, want, v);
      }
      if (set(T, it, what, 0.745 * (it.h / 0.78), dir * edge, 0.02, jitter)) laid++;
    } else if (id === 'acad_filing_cabinet_lateral' && /^(office|open_office)$/.test(k)) {
      if (T.tally('files') === 0 && turn % 3 !== 0 && !T.onTop(it).length && set(T, it, C(turn % 2 ? 'office_plant' : 'office_binders'), it.h, 0.1, 0, jitter)) laid++;
    } else if (id === 'home_nightstand' && /^(bedroom|apartment)$/.test(k)) {
      if (T.tally('night') === 0 && turn % 2 && !T.onTop(it).length && set(T, it, 'home_table_lamp', it.h, 0)) laid++;
    } else if (TABLE.test(id) && TABLES[k] && !id.includes('chain') && it.h < 1.15) {
      const i = T.tally('table');
      if (T.onTop(it).length || (i + turn) % 3 === 2 || (k === 'classroom' && /group_study/.test(id))) continue;
      const list = TABLES[k], what = C(list[(i + turn) % list.length]), top = it.h > 0.8 && it.h < 1 ? 0.76 : it.h;
      const side = it.w > 1.4 ? ((i % 2 ? 1 : -1) * it.w) / 5 : 0;
      if (set(T, it, what, top, side, 0, jitter)) laid++;
      if (it.w > 2.2) set(T, it, C(list[(i + turn + 1) % list.length]), top, -side, 0, -jitter);
    }
  }
}
