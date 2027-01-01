
import type { Item } from '../furnish.ts';
import { branded, familyOf } from '../gen/brands.ts';
import { curated, eateryOf } from '../gen/dining.ts';
import { clamp } from '../geom.ts';
import type { Plan, PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { brandCook } from './diningscale-look.ts';
import type { Floor } from './pass.ts';
import { COOKS, quickCook, type Cook } from './tpl-fixtures-cuisine.ts';
import type { Laid as Setting } from './tpl-fixtures-draw.ts';
import { owned } from './tpl-fixtures.ts';
import { styleFor } from './tpl-fixtures-styles.ts';

interface Meal { cook: Cook; settings: Setting[] }
const meals = new WeakMap<Plan, Map<number, Meal>>();
export const mealsOf = (plan: Plan) => meals.get(plan);
export function keepMeals(plan: Plan) { const m = new Map<number, Meal>(); meals.set(plan, m); return m; }

const idOf = (it: Item) => (it.model ? it.model.split(/[|^+]/)[0].replace(/^furn_/, '') : '');
const CLUTTER = /^hd_clutter_(cafe_(condiments|latte|takeaway|pastry_board)|bar_(wine|pints|bottles)|kitchen_fruit)$/;
const EATS = /^(dining|cafe|restaurant|counter)$/;
const BARE = /^(hd_var_)?(com_table_(two_top|four_top|communal|bistro_round)|uiuc_intermezzo_table|uiuc_ike_dining_table|home_dining_table)(_[ab])?$/;
const MOST = 24;

export const quickMeal = (K: Cook): Cook => quickCook(K.serve === 'grill' ? COOKS.korean : K);

const local = (t: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] => {
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw), dx = x - t.x, dz = z - t.z;
  return [dx * c - dz * s, dx * s + dz * c];
};
const onTable = (t: { x: number; z: number; yaw: number; w: number; d: number }, o: Item) => {
  if (o.y < 0.5 || o.y > 1.3) return false;
  const [u, v] = local(t, o.x, o.z);
  return Math.abs(u) < t.w / 2 && Math.abs(v) < t.d / 2;
};

function cookIn(f: Floor, r: PRoom): Cook | undefined {
  const q = branded(r);
  if (q) {
    if (familyOf(q.brand) !== 'food') return undefined;
    const t = f.tenant(q.owner) ?? f.opts.tenant?.(q.owner), K = brandCook(q.brand, t?.subcategory ?? '', t?.name ?? '');
    return K && q.brand.p !== 'sit' ? quickMeal(K) : K;
  }
  const e = eateryOf(f.plan, r, f.opts), id = r.src.tenant ?? e?.owner, t = id ? f.tenant(id) ?? f.opts.tenant?.(id) : undefined;
  if (!e || !t) return undefined;
  const S = styleFor({ kind: r.kind === 'counter' ? 'restaurant' : r.kind, name: t.name, room: `${r.src.name ?? ''} ${r.src.kind} ${r.src.use ?? ''}`, host: (f.L.kind || f.use || '').toLowerCase(),
    area: r.area, seed: 0, business: true, category: t.category, sub: t.subcategory, layout: t.layout, about: t.flavor, sells: (t.offerings ?? []).join('. '), service: e.service });
  const K = S.cook;
  if (!K || K.id === 'hotpot') return undefined;
  return S.service === 'counter' || K.serve === 'grill' ? quickMeal(K) : K;
}

function serveHere(f: Floor, r: PRoom, items: Item[], seed: number): Meal | undefined {
  if (!EATS.test(r.kind) || !r.reached || r.src.home || r.src.unit || Array.isArray(r.src.furniture) || r.look?.set || curated(f.plan, r)) return undefined;
  if (r.src.space && !r.src.space.derived) return undefined;
  const by = claimedBy(f.plan, r.i);
  if (by && by !== 'shops') return undefined;
  const tables = items.filter((t) => t.y < 0.1 && (t.kind === 'table' || t.kind === 'cafe_table') && t.h > 0.65 && t.h < 0.85 && Math.min(t.w, t.d) >= 0.6 && BARE.test(idOf(t)));
  if (!tables.length) return undefined;
  const cook = cookIn(f, r);
  if (!cook) return undefined;
  const seats = items.filter((o) => o.seat && o.y < 0.3 && /chair|bench|stool/.test(o.kind)), settings: Setting[] = [];
  const step = Math.max(1, tables.length / MOST);
  for (let k = 0; k < tables.length && settings.length < MOST; k += step) {
    const t = tables[Math.floor(k)], plates: [number, number][] = [], hx = t.w / 2 - 0.14, hz = t.d / 2 - 0.14, round = /round/.test(idOf(t));
    if (items.some((o) => onTable(t, o) && !CLUTTER.test(idOf(o)))) continue;
    for (const s of seats) {
      const [x, z] = local(t, s.x, s.z);
      if (Math.abs(x) > t.w / 2 + 0.5 || Math.abs(z) > t.d / 2 + 0.5) continue;
      if (tables.some((o) => o !== t && Math.hypot(o.x - s.x, o.z - s.z) < Math.hypot(x, z) - 0.2)) continue;
      const l = Math.hypot(x, z) || 1;
      const px = round ? (x / l) * hx : Math.abs(x) > t.w / 2 ? Math.sign(x) * hx : clamp(x, -hx, hx), pz = round ? (z / l) * hx : Math.abs(z) > t.d / 2 ? Math.sign(z) * hz : clamp(z, -hz, hz);
      const end = Math.abs(x) > t.w / 2 && Math.abs(z) <= t.d / 2;
      for (const o of s.kind === 'bench' && !round ? [-0.28, 0.28] : [0]) {
        const qx = end ? px : clamp(px + o, -hx, hx), qz = end ? clamp(pz + o, -hz, hz) : pz;
        if (!plates.some(([a, b]) => Math.hypot(a - qx, b - qz) < 0.3)) plates.push([qx, qz]);
      }
    }
    if (!plates.length) continue;
    const v = seed + settings.length;
    settings.push({ x: t.x, z: t.z, yaw: t.yaw, w: t.w, d: t.d, top: t.h, plates, candle: true, round, v, meal: (v * 7) % 6 !== 3 });
  }
  return settings.length ? { cook, settings } : undefined;
}

export function serveLater(f: Floor, r: PRoom, items: Item[]) {
  const m = meals.get(f.plan);
  if (!m || m.has(r.i) || !items.length || !EATS.test(r.kind) || owned(f.plan)?.has(r.i)) return;
  let seed = 11;
  for (const ch of `${f.b.id}|${r.src.id}`) seed = (seed * 31 + ch.charCodeAt(0)) % 100003;
  const meal = serveHere(f, r, items, seed);
  if (meal) m.set(r.i, meal);
}

function allowed(f: Floor, r: PRoom): string[] | undefined {
  const c = owned(f.plan)?.get(r.i);
  if (c) {
    if (c.S.service === 'home' || c.S.service === 'shared' || c.S.service === 'bar') return undefined;
    return c.S.top.map((m) => m.replace('hd_clutter_', ''));
  }
  const q = branded(r);
  if (q && familyOf(q.brand) === 'food') {
    if (cookIn(f, r)) return [];
    const food = q.brand.menu?.[1] ?? '';
    if (q.brand.p === 'coffee' || /donut|cookie/.test(food)) return ['cafe_latte', 'cafe_takeaway', 'cafe_pastry_board'];
    if (/^(tea|scoop)$/.test(q.brand.p) || /^(cup|cone|boba)$/.test(food)) return ['cafe_takeaway'];
    return q.brand.p === 'sit' ? undefined : ['cafe_condiments'];
  }
  const e = eateryOf(f.plan, r, f.opts);
  return e?.service === 'quick' ? ['cafe_condiments', 'cafe_takeaway'] : undefined;
}

export function clearTables(f: Floor, r: PRoom, items: Item[]): Map<Item, string | undefined> | undefined {
  if (!EATS.test(r.kind)) return undefined;
  const loose = items.filter((o) => o.y > 0.5 && o.y < 1.3 && CLUTTER.test(idOf(o)));
  if (!loose.length) return undefined;
  const c = owned(f.plan)?.get(r.i), meal = meals.get(f.plan)?.get(r.i);
  const K = meal?.cook ?? (c && c.S.service !== 'bar' ? c.S.cook : undefined), laid = meal?.settings ?? (K ? c!.laid : []);
  const ok = allowed(f, r);
  if (!K && !ok) return undefined;
  const keep = (K ? K.top ?? [] : []).map((m) => m.replace('hd_clutter_', ''));
  const tops = items.filter((t) => t.y < 0.1 && /table|booth/.test(t.kind) && !/prep|coffee/.test(idOf(t)));
  const out = new Map<Item, string | undefined>();
  loose.forEach((o, i) => {
    const what = CLUTTER.exec(idOf(o))![1];
    if (K && keep.includes(what)) return;
    if (laid.some((t) => onTable(t, o))) { out.set(o, undefined); return; }
    if (!tops.some((t) => onTable(t, o)) && !items.some((t) => t.seat && t.y < 0.1 && onTable(t, o))) return;
    if (K) { out.set(o, undefined); return; }
    if (!ok!.includes(what)) out.set(o, ok!.length ? `hd_clutter_${ok![i % ok!.length]}` : undefined);
  });
  return out.size ? out : undefined;
}
