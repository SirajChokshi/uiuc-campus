
import { isCirculation, type Kind } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

export interface AroundKit {
  of: string[];
  empty: string;
  live: Door[];
  fixed: Set<Door>;
  shut(d: Door): boolean;
  open(w: Wall): Door | null;
}

const CORE = new Set<Kind>(['stairs', 'elevator', 'reserved', 'garage']);
const HOMELY = new Set<Kind>(['living', 'bedroom', 'bathroom', 'apartment', 'dorm', 'dining_room']);
const SERVICE = new Set<Kind>(['storage', 'mechanical', 'kitchen_pro', 'kitchen', 'restroom', 'locker']);
const TRADE = new Set<Kind>(['shop', 'counter', 'cafe', 'restaurant', 'dining', 'bar', 'salon', 'bank']);
const HOSTED = 4;

const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);

export function partAround(p: Plan, k: AroundKit): [number, number][] {
  const { of, empty } = k, R = (i: number): PRoom => p.rooms[i];
  const inner = (i: number) => R(i).doors.filter((d) => d.b >= 0);
  const held = (i: number) => !!of[i] && of[i] !== empty;
  const between = (i: number) => !held(i) && !isCirculation(R(i).kind) && !CORE.has(R(i).kind) && !R(i).src.unit && !HOMELY.has(R(i).kind);
  const size = new Map<string, number>();
  for (const r of p.rooms) if (held(r.i)) size.set(of[r.i], (size.get(of[r.i]) ?? 0) + r.area);
  const parted: [number, number][] = [];
  const close = (d: Door) => { if (k.fixed.has(d) || !k.shut(d)) return false; parted.push([d.a, d.b]); return true; };
  const walls = (a: number, ok: (c: number) => boolean) => p.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.len >= 1.5 && ((w.left === a && ok(w.right)) || (w.right === a && ok(w.left)))).sort((m, n) => n.len - m.len);
  const reach = (from: number[], ok: (i: number) => boolean = () => true) => {
    const s = new Set(from);
    for (const i of s) for (const d of inner(i)) if (ok(across(d, i))) s.add(across(d, i));
    return s;
  };
  const served = (without: Door[] = []) => {
    const s = new Set(k.live.map((d) => d.a));
    for (const i of s) for (const d of inner(i)) if (!without.includes(d)) s.add(across(d, i));
    return s;
  };
  const spare = (d: Door) => served([d]).size === served().size;
  const own = (i: number) => reach([i], (o) => of[o] === of[i]);

  for (const r of p.rooms) {
    if (!held(r.i) || !inner(r.i).length || !inner(r.i).every((d) => of[across(d, r.i)] === empty)) continue;
    const mine = new Set(k.live.filter((d) => of[d.a] === of[r.i]).flatMap((d) => [...own(d.a)]));
    if (mine.has(r.i) || !mine.size) continue;
    const w = walls(r.i, (c) => mine.has(c) && !SERVICE.has(R(c).kind)).sort((m, n) => +isCirculation(R(n.left === r.i ? n.right : n.left).kind) - +isCirculation(R(m.left === r.i ? m.right : m.left).kind));
    if (!w.some((q) => k.open(q))) continue;
    for (const d of inner(r.i)) if (of[across(d, r.i)] === empty && spare(d)) close(d);
  }

  const seen = new Set<number>();
  for (const r of p.rooms) {
    if (!between(r.i) || seen.has(r.i)) continue;
    const G = reach([r.i], between);
    for (const i of G) seen.add(i);
    const edge = [...G].flatMap((i) => inner(i).filter((d) => !G.has(across(d, i))).map((d) => ({ d, i, o: across(d, i) })));
    const tenants = [...new Set(edge.filter((e) => held(e.o)).map((e) => of[e.o]))];
    if (tenants.length < 2 || !p.rooms.some((q) => tenants.includes(of[q.i]) && TRADE.has(q.kind))) continue;
    const areas = tenants.map((t) => size.get(t)!);
    if (Math.max(...areas) > HOSTED * Math.min(...areas)) continue;
    const outer = edge.filter((e) => !held(e.o) && R(e.o).kind !== 'stairs' && R(e.o).kind !== 'elevator');
    const entered = k.live.some((d) => G.has(d.a));
    const common = entered || outer.length > 0;
    const alone = (o: number) => reach(k.live.map((d) => d.a).filter((i) => !G.has(i)), (i) => !G.has(i)).has(o);
    const free = tenants.filter((t) => edge.filter((e) => of[e.o] === t).every((e) => alone(e.o)));
    const bound = tenants.filter((t) => !free.includes(t));

    if (common) {
      for (const e of edge) if (held(e.o) && free.includes(of[e.o]) && spare(e.d)) close(e.d);
      continue;
    }
    if (bound.length > 1 || !free.length) continue;

    const to = new Map<number, string>(), todo: number[] = [];
    const rank = (e: (typeof edge)[number]) => (bound.includes(of[e.o]) ? -10 : 0) + (/kitchen/.test(R(e.i).kind) && /restaurant|dining|cafe|bar|counter/.test(R(e.o).kind) ? -1 : 0) - e.d.w * 0.1;
    for (const e of edge.filter((q) => held(q.o)).sort((m, n) => rank(m) - rank(n))) if (!to.has(e.i)) { to.set(e.i, of[e.o]); todo.push(e.i); }
    for (const i of todo) for (const d of inner(i)) { const o = across(d, i); if (G.has(o) && !to.has(o)) { to.set(o, to.get(i)!); todo.push(o); } }
    const side = (i: number) => to.get(i) ?? of[i];
    const cut = [...G].flatMap((i) => inner(i)).filter((d, n, l) => l.indexOf(d) === n && side(d.a) && side(d.b) && side(d.a) !== side(d.b));
    if (cut.some((d) => k.fixed.has(d))) continue;
    const left = served(cut);
    if ([...G].some((i) => !left.has(i)) || edge.some((e) => !left.has(e.o))) continue;
    for (const d of cut) close(d);
  }
  return parted;
}
