import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import type { Brand } from '../gen/brands.ts';
import type { Fixture } from '../gen/brands-fixtures.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, inPoly, inRect, overlaps } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';

export const BARE = 'bare';

export const whatOf = (it: Fixture) => (it.fix && !it.model && it.fix.includes('@') ? it.fix.split('@')[0] : '');

export function model(f: Floor, r: PRoom, id: string, kind = 'custom'): Fixture | null {
  const m = f.exact(`furn_${id}`, kind);
  if (!m) return null;
  const [w, h, d] = m.def.size;
  return { kind, src: `furn_${id}`, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3, seat: m.def.seat, tint: 0, room: r.i, model: m.key };
}
export function beside(host: Item, x: number, z: number): XZ {
  const c = Math.cos(host.yaw), s = Math.sin(host.yaw);
  return [host.x + x * c + z * s, host.z - x * s + z * c];
}
const put = (f: Floor, p: Fixture, host: Item, x: number, z: number, y = 0, turn = 0): Fixture => {
  const [px, pz] = beside(host, x, z);
  if (p.model) hold(f.plan, host.room, p.model);
  return { ...p, x: px, z: pz, y, yaw: host.yaw + turn, solid: y < 0.3 && p.solid, seat: y < 0.3 ? p.seat : undefined };
};

const C = (s: string) => `hd_clutter_${s}`;

function goodsOf(b: Brand): string[] {
  const food = b.menu?.[1] ?? '';
  if (/smoothie|juice/.test(b.id)) return [C('cafe_counter_cups'), C('kitchen_fruit')];
  if (b.p === 'tea' || food === 'boba') return [C('cafe_counter_cups'), C('kitchen_fruit')];
  if (b.p === 'coffee' || food === 'cup') return [C('cafe_counter_cups'), C('cafe_pastry_board'), C('cafe_takeaway')];
  if (/donut|cookie|cone/.test(food) || b.m === 'cookie' || b.p === 'scoop') return [C('cafe_pastry_board'), C('cafe_counter_cups')];
  return [C('cafe_condiments'), C('cafe_counter_cups')];
}

const riding = (all: Item[], it: Item) => all.filter((o) => o !== it && o.y > 0.3 && o.y < it.h + 0.2 && !o.solid && inRect(foot(it), o.x, o.z));

export function equip(f: Floor, r: PRoom, b: Brand, items: Fixture[], cuisine = false): Fixture[] {
  const reg = model(f, r, 'com_register_pos');
  if (!reg) return items;
  const till: Fixture = { ...reg, w: reg.w * 0.85, h: reg.h * 0.85, d: reg.d * 0.85 };
  const out: Fixture[] = [], gone = new Set<Item>();
  const coffee = b.p === 'coffee' && !b.has.has('robot');

  const drinks = b.p === 'tea' || b.menu?.[1] === 'boba';
  for (const was of items) {
    const it: Fixture = drinks && whatOf(was) === 'vitrine' ? { ...was, kind: 'counter', h: 1, fix: `counter@${b.id}` } : was;
    const what = whatOf(it);
    if (what === 'counter') {
      for (const o of riding(items, was)) gone.add(o);
      out.push({ ...it, fix: `${it.fix}@${BARE}` });
      const top = it.h, used: [number, number][] = [];
      const set = (p: Fixture | null, x: number, z = 0, turn = 0) => {
        if (!p || p.d > it.d + 0.02) return false;
        const at = clamp(x, -it.w / 2 + p.w / 2 + 0.08, it.w / 2 - p.w / 2 - 0.08), a = at - p.w / 2, e = at + p.w / 2;
        if (a < -it.w / 2 || used.some(([u, v]) => u < e + 0.12 && v > a - 0.12)) return false;
        used.push([a, e]);
        out.push(put(f, p, it, at, clamp(z, -it.d / 2 + p.d / 2, it.d / 2 - p.d / 2), top, turn));
        return true;
      };
      if (coffee) {
        set(model(f, r, 'com_espresso_machine'), -it.w * 0.25, 0.04, Math.PI);
        set(till, it.w * 0.22, 0.05, Math.PI);
      } else if (it === was) {
        const n = clamp(Math.floor(it.w / 2.2), 1, 2);
        for (let i = 0; i < n; i++) set(till, ((i + 0.5) / n - 0.5) * it.w - (n === 1 ? it.w * 0.15 : 0), 0.05, Math.PI);
      }
      const goods = (cuisine ? [C('cafe_counter_cups'), C('kitchen_dishes')] : goodsOf(b)).map((id) => model(f, r, id)).filter((p): p is Fixture => !!p);
      let k = 0;
      for (let x = it.w / 2 - 0.35; x > -it.w / 2 + 0.3 && k < Math.min(3, Math.ceil(it.w / 1.6)); x -= 0.2) if (goods.length && set(goods[k % goods.length], x, -0.05)) { k++; x -= 0.7; }
    } else if (what === 'line') {
      out.push({ ...it, fix: `${it.fix}@${BARE}` });
      const regs = Math.min(1.2, it.w * 0.25);
      out.push(put(f, till, it, -it.w / 2 + Math.max(regs / 2, till.w / 2 + 0.03), 0.05, 0.92, Math.PI));
    } else if (what === 'hood') {
      const back = model(f, r, 'hd_dining_back_counter', 'kitchen_counter');
      if (!back) { out.push(it); continue; }
      for (const o of riding(items, it)) gone.add(o);
      const n = Math.max(1, Math.round(it.w / back.w)), w = clamp(it.w / n, back.w * 0.8, back.w * 1.2), d = clamp(it.d, back.d * 0.9, back.d);
      const h = Math.min(back.h, clamp(r.h - 1.1, 1.7, 2.05) - 0.1);
      for (let i = 0; i < n; i++) out.push(put(f, { ...back, w, h, d }, it, (i - (n - 1) / 2) * w, (it.d - d) / 2));
    } else if ((what === 'vitrine' || what === 'station') && !riding(items, it).length) {
      const p = what === 'vitrine' ? model(f, r, 'com_pastry_case', 'display_case') : model(f, r, 'com_coffee_bar', 'counter');
      const now = p && put(f, { ...p, w: clamp(it.w, p.w * 0.9, p.w * 1.1) }, it, 0, what === 'station' ? (it.d - p.d) / 2 : 0);
      const [fx, fz] = yawForward(it.yaw);
      if (now && inPoly(r.poly, now.x + fx * now.d / 2, now.z + fz * now.d / 2) && !items.some((o) => o !== it && o.solid && overlaps(foot(o), foot(now)) && !overlaps(foot(o), foot(it)))) out.push(now);
      else out.push(it);
    } else out.push(it);
  }
  return gone.size ? out.filter((o) => !gone.has(o)) : out;
}
