import type { XZ } from '../../../core/data.ts';
import { itemRect, type Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { GOODS, tradeIn, wareOf, type Goods, type Trade } from '../gen/wares.ts';
import { clamp, inset, rCenter } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { fitted, type Fitted } from './shops-draw.ts';
import { ahead, bit, dist, facing, HALF_TURN, neg, pos, Shop, side, type Bit } from './shops-floor.ts';

const cover = (r: PRoom, items: Item[]) => items.reduce((s, i) => s + (i.solid && i.y < 0.5 ? i.w * i.d : 0), 0) / r.area;
const TILL = /^(counter|reception)$/;
const GENERIC = /^(wall_shelf|gondola|display_table|shelf|display_case)$/;
const TOPUP: Partial<Record<Trade, number>> = { clothing: 0.1, thrift: 0.1, gifts: 0.1, gourmet: 0.1, yarn: 0.1, hats: 0.1, games: 0.1, beauty: 0.1, records: 0.1 };

function retrade(r: PRoom, usual: () => Laid): Laid {
  const src = r.src;
  r.src = { ...src, space: undefined };
  try { return usual(); } finally { r.src = src; }
}

export function stockRetail(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  const q = branded(r), sp = r.src.space;
  if (r.kind !== 'shop' || r.area < 15 || r.area > 800 || (q && q.role !== 'keep') || sp?.ceilingShape === 'open_air') return undefined;
  const t = r.src.tenant ? f.opts.tenant?.(r.src.tenant) : undefined, trade = tradeIn(r, f.opts);
  const text = `${t?.subcategory ?? ''} ${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
  const florist = trade === 'plants' && /florist|flower/.test(text) && !/houseplant/.test(text);
  const other = trade || t?.category !== 'store' ? undefined : /\bpets?\b|aquarium/.test(text) ? 'pets' : /book ?(store|shop)/.test(text) ? 'books' : undefined;
  if (!trade && !other) return undefined;
  if (!sp && !florist && !other && !(trade && TOPUP[trade])) return undefined;
  let was = usual(), changed = false;

  if (sp && trade && !was.items.some((i) => wareOf(i))) {
    const again = retrade(r, usual);
    if (again.items.filter((i) => wareOf(i)).length >= 2 && cover(r, was.items) < 0.12) { was = again; changed = true; }
  }
  const full = cover(r, was.items);
  if (!florist && !other && full >= (TOPUP[trade!] ?? 0)) return changed ? was : undefined;
  if (other === 'books' && full >= 0.1) return undefined;

  const swap = (i: Item, k: number): Fitted => (florist && wareOf(i) === 'flora' ? { ...i, src: 'shop_bloomwall', fix: fitted('bloomwall', r.i, 0x3a403c, 0x8a6a4a).fix, tint: k % 3 } : i);
  const mixed = /plant/.test(text);
  const gone = (i: Item) => (florist && wareOf(i) === 'island' && !(mixed && (i as Fitted).fix!.includes('~plants~'))) || (!!other && GENERIC.test(i.kind));
  const had = was.items.filter((i) => !gone(i)).map(swap);
  const freed = was.items.filter(gone);
  const S = new Shop(f, r, had);
  const body = had.map((i) => (i as Fitted).fix?.split('~')[2]).find(Boolean);
  S.c = body ? parseInt(body, 16) : 0x8a6444; S.c2 = 0x7a6a78;
  for (const i of had) if (TILL.test(i.kind) && i.solid) S.reserve(inset(itemRect(i), -1.2));
  if (!had.some((i) => TILL.test(i.kind)) && r.area > 30) S.counter(S.ware('till', trade ? GOODS[trade] : 'crafts'));

  const A = Math.min(r.area, 400), many = (per: number, lo: number, hi: number) => S.count(A / per, lo, hi);
  const vary = (it: Fitted, i: number): Fitted => ({ ...it, tint: i % 3 });
  const face: XZ = S.D > S.W ? side(S.inward) : S.inward, turned = face !== S.inward;
  const wall = (make: (i: number) => Fitted, most: number, glass = false) => {
    const n = S.along((i) => [bit(make(i))], make(0).w + 0.15, most, S.flanks(), { front: 0.9 });
    return glass && n < most ? n + S.along((i) => [bit(make(n + i))], make(0).w + 1.2, most - n, S.flanks(), { front: 0.9, glass: true, ok: (p) => dist(p, S.entry) > 4 }) : n;
  };
  const floor = (make: (i: number) => Bit[], du: number, dv: number, most: number, gap = 1.0) => {
    let n = S.grid(make, turned ? dv : du, turned ? du : dv, most, { f: face, gap });
    for (let k = 0; k < 6 && n < most * 0.6; k++) { if (!S.open(make(n), rCenter(r.inner), [face, side(face)], gap, 15)) break; n++; }
    return n;
  };
  const one = (it: Fitted) => [bit(it)];

  if (florist) {
    const stand = S.kit('blooms', undefined, 0xa88a60), table = S.kit('floral', [1.5, 0.85, 0.85], 0x6a7a60);
    for (const [i, it] of freed.entries()) S.put(one(vary(i % 2 ? table : stand, i)), pos(it), facing(it), 0.6) ?? S.put(one(vary(table, i)), pos(it), facing(it), 0.4);
    floor((i) => one(vary(i % 3 === 2 ? table : stand, i)), 3.2, 2.6, many(18, 2, 8));
    wall((i) => vary(S.kit('blooms', [1.6, 1.4, 0.9], 0xa88a60), i), many(40, 1, 3), true);
    const till = had.find((i) => TILL.test(i.kind));
    if (till) for (const s of [-1, 1]) S.open(one(vary(S.kit('blooms', [1.0, 1.4, 0.9], 0xa88a60), s + 1)), ahead(pos(till), facing(till), 0, s * (till.w / 2 + 1.9)), [facing(till)], 0.5, 2);
  } else if (other === 'pets') {
    wall(() => S.kit('tanks'), many(25, 3, 10), true);
    wall(() => S.ware('shelving', 'cartons'), many(80, 1, 3));
    floor((i) => one(vary(S.kit('pets'), i)), 3.8, 2.6, many(20, 2, 12));
  } else if (other === 'books') {
    floor((i) => one(vary(S.kit('books', [1.6, 1.4, 0.7]), i)), 3.0, 2.3, many(20, 1, 10), 0.9);
    wall((i) => vary(S.kit('bookwall'), i), many(12, 3, 14), true);
  } else {
    const goods: Goods = GOODS[trade!], shelf = S.ware('shelving', goods), isle = S.ware('island', goods);
    const need = Math.round(clamp(((TOPUP[trade!]! + 0.03 - full) * A) / 1.3, 2, 24) * (S.low ? 0.6 : 1));
    if (trade === 'clothing' || trade === 'thrift' || trade === 'hats') {
      const rack = S.kit('rack'), round = S.kit('rounder'), real = S.model('clothes_rack', 'furn_com_clothing_rack');
      if (trade === 'clothing' && r.area > 80) S.along(() => one(S.kit('fitting', undefined, 0xe4dcd0)), 1.32, 2, S.rears(), { front: 1.0 });
      wall((i) => (i % 2 ? vary(rack, i) : shelf), Math.ceil(need / 3), true);
      floor((i) => (i % 3 === 0 ? one(i < 9 ? real : vary(round, i)) : i % 3 === 1 ? [bit(vary(rack, i), 0, 0.4), bit(vary(rack, i + 1), 0, -0.4, HALF_TURN)] : one(vary(isle, i))), 3.0, 2.8, Math.ceil(need * 0.6));
      if (trade === 'clothing' && !had.some((i) => /mannequin/.test(i.src ?? ''))) S.open(one(S.modelOr('statue', 'furn_com_mannequin', 'form')), ahead(S.entry, S.inward, 2.5, 2), [neg(S.inward)], 0.6, 3);
    } else if (trade === 'records') {
      wall(() => S.ware('sleeves', goods), Math.ceil(need / 3));
      floor((i) => one(vary(S.ware('crates', goods), i)), 3.4, 2.6, Math.ceil(need / 2));
    } else {
      wall((i) => vary(shelf, i), Math.ceil(need / 3), true);
      floor((i) => one(vary(i % 3 === 2 && trade !== 'gourmet' ? S.ware('aisle', goods, [1.8, 1.4, 0.9]) : isle, i)), 3.1, 2.5, Math.ceil(need * 0.6));
    }
  }
  if (!S.items.length && !freed.length) return changed ? was : undefined;
  const npcs = was.npcs.filter((n) => n.role === 'sit' || S.clear({ x0: n.x - 0.25, x1: n.x + 0.25, z0: n.z - 0.25, z1: n.z + 0.25 }));
  return { items: [...had, ...S.items], npcs: [...npcs, ...S.npcs] };
}
