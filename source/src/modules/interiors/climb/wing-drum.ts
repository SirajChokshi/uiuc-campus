import type { XZ } from '../../../core/data.ts';
import { edgeDist, inPoly } from '../geom.ts';
import type { Cut } from '../hero-parts-plan.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { stairNumber } from './staircore-spec.ts';
import { drumCore, drumHalls, drumOrder, drumSeen, takeDrum } from './tall-core.ts';
import { fitsWings, sumCost, type WingCost } from './wing-spec.ts';

export interface DrumWings {
  of: Map<number, Set<Cut>>;
  all: Set<Cut>;
}
const NAMED = /atriumup|drum/i;

export function drumWings(spec: HeroSpec, parts: readonly Cut[], owner: (id: string) => Cut | undefined, at: (l: HeroLevel, q: XZ) => Cut, main: Cut): DrumWings | null {
  const c = drumCore(spec), levels = drumSeen(spec);
  if (!c || !levels.length) return null;
  const of = new Map<number, Set<Cut>>(levels.map((n) => [n, new Set<Cut>()])), all = new Set<Cut>();
  const add = (n: number, q: Cut | undefined) => { if (!q || !of.has(n)) return; of.get(n)!.add(q); if (q !== main) all.add(q); };
  const off = (q: XZ) => (inPoly(c.outline, ...q) ? 0 : edgeDist(c.outline, ...q));
  for (const l of spec.levels) {
    if (!of.has(l.level)) continue;
    const rooms = l.rooms.filter((r) => inPoly(c.outline, ...r.spot.at));
    for (const r of rooms) add(l.level, owner(r.room.id) ?? at(l, r.spot.at));
    for (const k of spec.stairs) if (off(k.at.at) < 0.5 && off(k.to.at) < 0.5) for (const e of [k.at, k.to]) if (e.level === l.level) add(l.level, at(l, e.at));
    for (const q of parts) if (q.levels.includes(l.level) && (stairNumber(q.id) === '5' || stairNumber(q.wing?.wing) === '5' || NAMED.test(`${q.id} ${q.wing?.wing ?? ''}`))) add(l.level, q);
  }
  for (const r of drumHalls(spec)) { const l = spec.levels.find((q) => q.level === r.level); if (l) add(l.level, owner(r.room.id) ?? at(l, r.spot.at)); }
  return { of, all };
}

export function addDrum(spec: object, D: DrumWings, l: number, need: Set<Cut>, main: Cut, costOf: (c: Cut) => WingCost, cap: number, lead?: number) {
  const cost = sumCost([costOf(main), ...[...need].map(costOf)]);
  let used = main.bytes + [...need].reduce((t, c) => t + c.bytes, 0);
  const take = (n: number) => {
    const more = [...(D.of.get(n) ?? [])].filter((c) => c !== main && !need.has(c));
    const sum = sumCost([cost, ...more.map(costOf)]), bytes = more.reduce((t, c) => t + c.bytes, used);
    if (more.length && (!fitsWings(sum) || bytes > cap)) return false;
    Object.assign(cost, sum);
    used = bytes;
    for (const c of more) need.add(c);
    return true;
  };
  if (!D.of.has(l)) return;
  for (const c of D.of.get(l)!) {
    if (c === main || need.has(c)) continue;
    Object.assign(cost, sumCost([cost, costOf(c)]));
    used += c.bytes;
    need.add(c);
  }
  const order = drumOrder(spec, l);
  if (lead !== undefined && order.slice(0, 2).includes(lead)) take(lead);
  takeDrum(spec, l, take, order);
}
