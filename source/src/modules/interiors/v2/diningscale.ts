
import type { Item, Npc } from '../furnish.ts';
import { branded, familyOf } from '../gen/brands.ts';
import type { Fixture } from '../gen/brands-fixtures.ts';
import type { Dressed } from '../gen/brands-layout.ts';
import { curated, serviceOf } from '../gen/dining.ts';
import { rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { ownerOf } from './claimed.ts';
import { equip } from './diningscale-counter.ts';
import { baysFor, BLOCK, drawDivision } from './diningscale-divide.ts';
import { allDivisions, brandCook, brandJoinery, divisionsOf, keepDivisions, startReseating } from './diningscale-look.ts';
import { coverOf, reseat } from './diningscale-seat.ts';
import { keepQuiet } from './diningscale-signs.ts';
import { keepMeals, mealsOf, quickMeal, serveLater } from './tableware.ts';
import { owned } from './tpl-fixtures.ts';
import { serveTable } from './tpl-fixtures-food.ts';
import { STYLES, styleFor } from './tpl-fixtures-styles.ts';
import type { Floor, Laid, Pass } from './pass.ts';

const hash = (s: string) => { let h = 11; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100003; return h; };

function seatable(f: Floor, r: PRoom, q: Dressed) {
  if (r.area < 40 || r.area > 700 || Math.min(rw(r.inner), rd(r.inner)) < 3.2 || curated(f.plan, r)) return false;
  if (q.role === 'serve') return r.area >= 60 && !/servery|concession/.test(r.src.kind);
  return (q.role === 'whole' || q.role === 'dine') && /^(cafe|restaurant|dining|counter)$/.test(r.kind);
}

function tenantOf(f: Floor, r: PRoom) {
  if (!/^(dining|cafe|restaurant|bar)$/.test(r.kind) || /dining_hall|food_court|cafeteria|canteen/.test(r.src.kind)) return undefined;
  const id = r.src.tenant ?? r.src.space?.tenant, t = id ? f.tenant(id) ?? f.opts.tenant?.(id) : undefined;
  return t && /^(restaurant|fast_food|cafe|dessert|bar)$/.test(t.category) && (t.category === 'bar' || serviceOf(t, r.kind)) ? t : undefined;
}

function furnish(f: Floor, laid: Laid): Laid {
  const plan = f.plan, mine = startReseating(plan), served = keepMeals(plan);
  const quiet = new Set<number>();
  for (const r of plan.rooms) {
    const c = owned(plan)?.get(r.i), q = branded(r);
    if (tenantOf(f, r) || (q && /food|bar/.test(familyOf(q.brand)) && /^(dining|cafe|restaurant|bar)$/.test(r.kind)) || (c && !/^(canteen|residents|chapter2?|home2?|hotel)$/.test(c.S.id))) quiet.add(r.i);
  }
  keepQuiet(plan, quiet);
  const by = new Map<number, Fixture[]>(), who = new Map<number, Npc[]>();
  for (const it of laid.items) { const l = by.get(it.room); if (l) l.push(it); else by.set(it.room, [it]); }
  for (const n of laid.npcs) { const l = who.get(n.room); if (l) l.push(n); else who.set(n.room, [n]); }
  const items = new Map<number, Item[]>(), npcs = new Map<number, Npc[]>(), extra: Item[] = [];

  for (const r of plan.rooms) {
    if (!r.reached) continue;
    if (ownerOf(plan, r.i)) { for (const d of divisionsOf(plan, r.i) ?? []) extra.push(...d.blocks); continue; }
    keepDivisions(plan, r.i, []);
    const q = branded(r) as Dressed | undefined;
    if (!q || familyOf(q.brand) !== 'food' || r.src.home || Array.isArray(r.src.furniture) || r.faces) continue;
    const had = by.get(r.i) ?? [];
    const t = f.tenant(q.owner) ?? f.opts.tenant?.(q.owner), found = brandCook(q.brand, t?.subcategory ?? '', t?.name ?? ''), cook = found && q.brand.p !== 'sit' ? quickMeal(found) : found;
    let now = equip(f, r, q.brand, had, !!cook && cook.id !== 'boba');
    if (seatable(f, r, q)) {
      const long = baysFor(r, plan) > 1;
      if (long || coverOf(r, had) < 0.2) {
        const got = reseat(f, r, q, now, who.get(r.i) ?? [], brandJoinery(q.brand, cook), hash(`${f.b.id}|${r.src.id}`), long, cook);
        if (got && cook) served.set(r.i, { cook, settings: got.settings });
        if (got) { now = got.items; npcs.set(r.i, got.npcs); keepDivisions(plan, r.i, got.divisions); mine.add(r.i); }
      }
    }
    if (now !== had) items.set(r.i, now);
  }
  if (!shared('swap')) for (const r of plan.rooms) serveLater(f, r, items.get(r.i) ?? by.get(r.i) ?? []);
  if (!items.size && !extra.length) return laid;
  return {
    ...laid,
    items: [...laid.items.filter((i) => !items.has(i.room)), ...[...items.values()].flat(), ...extra],
    npcs: [...laid.npcs.filter((n) => !npcs.has(n.room)), ...[...npcs.values()].flat()],
  };
}

export const pass: Pass = {
  everywhere: true,
  furnish,
  finish(f, r, fin, finishFor) {
    if (fin.ceil !== 'tile' || r.kind === 'bar' || ownerOf(f.plan, r.i) || branded(r) || r.src.space || r.look?.set || r.look?.classic || curated(f.plan, r)) return;
    const t = tenantOf(f, r);
    if (!t) return;
    const S = styleFor({ kind: r.kind, name: t.name, room: `${r.src.name ?? ''} ${r.src.kind}`, host: (f.L.kind || f.use || '').toLowerCase(), area: r.area, seed: hash(t.name), business: true, category: t.category, sub: t.subcategory, layout: t.layout, service: serviceOf(t, r.kind) ?? undefined });
    if (S === STYLES.canteen) return;
    const look = { ...S.look, signage: false };
    return { ...finishFor(r, look), look, wainscot: look.wainscot || undefined };
  },
  draw(f, { M, plan, low, atlas }) {
    const served = mealsOf(plan);
    if (served?.size && !low) {
      const here = plan.items.filter((i) => served.has(i.room) && (i.kind === 'table' || i.kind === 'cafe_table'));
      for (const [room, { cook, settings }] of served) for (const t of settings) {
        const it = here.find((i) => i.room === room && Math.abs(i.w - t.w) < 0.01 && Math.hypot(i.x - t.x, i.z - t.z) < 0.4);
        if (!it) continue;
        M.place(it.x, 0, it.z, it.yaw);
        serveTable(M, atlas, t, cook, true);
      }
      M.place();
    }
    const list = allDivisions(plan);
    if (!list.length) return;
    const here = new Set(plan.items.filter((i) => i.src === BLOCK));
    for (const d of list) {
      if (!d.blocks.every((b) => here.has(b))) continue;
      drawDivision(M, d, plan.rooms[d.room].h, !low && list.length < 12);
    }
  },
};
