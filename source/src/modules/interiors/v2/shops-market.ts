import type { XZ } from '../../../core/data.ts';
import { itemRect, type Item } from '../furnish.ts';
import { branded, type Brand } from '../gen/brands.ts';
import { FIX, fixSrc } from '../gen/brands-fixtures.ts';
import { clamp, inset, rCenter } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { fitted, type Fitted, type Kit } from './shops-draw.ts';
import { ahead, bit, dist, facing, pos, Shop, side } from './shops-floor.ts';

const fixOf = (i: Fitted) => (i.fix?.includes('@') ? i.fix.split('@')[0] : '');
const shelf = (i: Fitted) => i.kind === 'gondola' || i.kind === 'wall_shelf';

function own(what: string, b: Brand, room: number, w?: number, h?: number): Fitted {
  const d = FIX[what];
  return { kind: d.k, x: 0, z: 0, y: 0, yaw: 0, w: w ?? d.s[0], h: h ?? d.s[1], d: d.s[2], solid: !d.ghost, tint: 0, room, fix: fixSrc(what, b) };
}

type Dept = 'health' | 'beauty' | 'snacks';
const deptOf = (sign: string): Dept => (/beauty|cosmetic/i.test(sign) ? 'beauty' : /snack|food|grocery|candy/i.test(sign) ? 'snacks' : 'health');

function restock(i: Fitted, dept: Dept, b: Brand, k: number): Fitted {
  if (dept === 'snacks') return i;
  const two = i.kind === 'gondola', what: Kit = dept === 'beauty' ? (two ? 'care' : 'carewall') : two ? 'meds' : 'medwall';
  return { ...i, model: undefined, src: `shop_${what}`, fix: fitted(what, i.room, b.c[0], b.c[1]).fix, tint: k % 3 };
}

function pharmacy(f: Floor, r: PRoom, b: Brand, role: string, was: Laid): Laid | undefined {
  const items = was.items as Fitted[];
  if (!items.some(shelf) || /checkout/.test(r.src.kind)) return undefined;
  const signs = b.signs ?? ['Pharmacy'], hung = items.filter((i) => fixOf(i) === 'over');
  const back = r.kind !== 'shop' || role === 'serve' || /pharm/i.test(r.src.kind);
  const depts: { d: Dept; t: number }[] = [];
  signs.forEach((s, t) => { const d = deptOf(s); if (!/drink/i.test(s) && !depts.some((q) => q.d === d)) depts.push({ d, t }); });
  const health = signs.findIndex((s) => /health|wellness/i.test(s));
  if (!depts.length) depts.push({ d: 'health', t: 0 });
  for (const q of depts) if (q.d === 'health' && health >= 0) q.t = health;
  const n: XZ = hung[0] ? facing(hung[0]) : [0, 1], across = (i: Item) => i.x * n[1] - i.z * n[0];
  const us = items.filter(shelf).map(across), lo = Math.min(...us), span = Math.max(1, Math.max(...us) - lo);
  const bands = depts.flatMap((q) => (q.d === 'health' ? [q, q] : [q]));
  const at = (i: Item) => bands[clamp(Math.floor(((across(i) - lo) / span) * bands.length), 0, bands.length - 1)];
  const kept: Fitted[] = [];
  const out = items.flatMap((i, k): Fitted[] => {
    if (back) return [shelf(i) ? restock(i, 'health', b, k) : i];
    if (fixOf(i) === 'over') {
      const q = at(i), was = signs[i.tint % signs.length];
      if (kept.some((o) => at(o) === q && dist(pos(o), pos(i)) < 10)) return [];
      kept.push(i);
      return [deptOf(was) === q.d && !/drink/i.test(was) ? i : { ...i, tint: q.t }];
    }
    if (!shelf(i)) return [i];
    return [restock(i, hung.length ? at(i).d : k % 4 === 3 && depts.length > 1 ? 'beauty' : 'health', b, k)];
  });
  return { items: out, npcs: was.npcs };
}

const cover = (r: PRoom, items: Item[]) => items.reduce((s, i) => s + (i.solid && i.y < 0.5 ? i.w * i.d : 0), 0) / r.area;

function convenience(f: Floor, r: PRoom, b: Brand | undefined, was: Laid): Laid | undefined {
  const full = cover(r, was.items);
  if (full >= 0.15) return undefined;
  const S = new Shop(f, r, was.items), had = was.items as Fitted[];
  for (const i of had) if (i.solid && (/counter|cabinet/.test(i.kind) || fixOf(i) === 'soda')) S.reserve(inset(itemRect(i), -1.5));
  const G = had.find((i) => i.kind === 'gondola' && i.w > 2.5), C = had.find((i) => i.kind === 'cooler' && fixOf(i) !== 'soda');
  const run: Fitted = G ? { ...G, tint: 0 } : b ? own('gondola', b, r.i, 3, 1.6) : S.model('gondola', 'furn_com_shelf_gondola_run');
  const short: Fitted = b ? own('gondola', b, r.i, 1.8, 1.5) : S.model('gondola', 'furn_com_shelf_gondola');
  const cold: Fitted = C ? { ...C } : S.model('cooler', 'furn_com_fridge_display');
  const face: XZ = G ? facing(G) : side(S.inward);
  let added = 0;
  const goal = Math.min((0.18 - full) * r.area, 60);
  const took = (g: Fitted[] | null) => { if (g) added += g[0].w * g[0].d; return !!g; };

  const rows = had.filter((i) => i.kind === 'gondola' && i.w > 2.5);
  for (const g of rows) for (const k of [1, -1, 2, -2, 3, -3]) {
    if (added < goal && dist(ahead(pos(g), facing(g), k * 2.6), S.entry) > 3) took(S.put([bit(run)], ahead(pos(g), facing(g), k * 2.6), facing(g), 1.3));
  }
  for (const g of rows) for (const k of [1, -1]) if (added < goal) {
    const p = ahead(pos(g), facing(g), 0, k * (g.w + 1.6));
    if (dist(p, S.entry) > 3.5) took(S.put([bit(run)], p, facing(g), 1.3));
  }
  const most = clamp(Math.round(r.area / 60), 1, 4);
  S.along(() => [bit(cold)], cold.w + 0.05, most, S.rears(), { front: 1.2, each: took, ok: (p) => dist(p, S.entry) > 5 });
  for (let i = 0; i < 8 && added < goal; i++) {
    const c = rCenter(r.inner);
    if (!took(S.open([bit(run)], c, [face, side(face)], 1.3, 20)) && !took(S.open([bit(short)], c, [face, side(face)], 1.2, 20))) break;
  }
  if (added < 3) return undefined;
  return { items: [...had, ...S.items], npcs: was.npcs.filter((n) => S.clear({ x0: n.x - 0.25, x1: n.x + 0.25, z0: n.z - 0.25, z1: n.z + 0.25 })) };
}

export function stockMarket(f: Floor, r: PRoom, usual: () => Laid): Laid | undefined {
  if (r.src.space && !r.src.space.derived) return undefined;
  const q = branded(r), b = q && q.role !== 'keep' ? q.brand : undefined;
  if (b?.p === 'pharmacy') { const was = usual(); return pharmacy(f, r, b, q!.role, was) ?? was; }
  if (r.kind !== 'shop' || r.area < 40 || r.area > 400) return undefined;
  const t = r.src.tenant ? f.opts.tenant?.(r.src.tenant) : undefined;
  if (b ? b.p !== 'quick' || q!.role !== 'whole' : t?.category !== 'convenience' || /liquor/i.test(t.subcategory ?? '')) return undefined;
  const was = usual();
  return convenience(f, r, b, was) ?? was;
}
