
import type { Building, Entrance } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import { routingOf } from '../door-routes.ts';
import { groundOf, seatedOf } from '../ewperf/cause-seat.ts';
import { sharedOf } from '../fix/onward-pavilions.ts';
import { lowerToShops } from './stack-tenant.ts';
import { admits, boundDoors, fittingOf } from '../hero-site.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { entryFloor, groundFloor } from '../plan.ts';
import { fillOf } from '../sc-fill/spec.ts';
import { doorY } from '../threshold.ts';
import { alignStack, aligned, asksOf, holdAligned, joinedLevels, keepDoors, lowerBasements } from './stack-align.ts';
import { afterSeat } from './stack-late.ts';
import { sinkFloor } from './stack-sunk.ts';
import { noteLinks, holdLiftsOf } from './stack-wells.ts';
import { followLids, liddedByWalk } from './walkstair-lid.ts';
import { isPinned } from './walkstair-seat.ts';
import { walksOf } from './walkstair-spec.ts';

interface Hosted { spec: HeroSpec; broken: boolean; e?: { extra?: Record<string, unknown> } }
export interface Stack { b: Building; L: InteriorLayout; ents: Entrance[]; generated: boolean; units: unknown[]; grade?: Map<number, number> }
interface Service {
  heroes?: { of(id: string): readonly Hosted[]; inward?(k: HeroHop): unknown };
  homesIn?: Map<string, unknown>;
  prepare?(b: Building): Promise<Stack>;
  passageList?(): { b: Building; host: Building; door: Entrance }[];
}

export function alignBeside(ctx: Ctx, svc: object, R: Stack) {
  const I = svc as Service, { L, b, ents, generated } = R;
  if (!L?.floors?.length || aligned(L) || !I.heroes || I.homesIn?.has(b.id) || R.units?.length || L.floors.some((f) => sharedOf({ floor: f } as Parameters<typeof sharedOf>[0]) || f.rooms.some((r) => r.home))) return;
  const hosts = I.heroes.of(b.id).filter((h) => !h.broken && h.spec.b.id === b.id), all = hosts.map((h) => h.spec);
  const parts = all.filter((s) => (s.partial || fillOf(s)) && !s.behind && s.hops.some((k) => k.leave));
  if (!parts.length && generated && all.length && all.every((s) => fittingOf(s)?.only && !s.behind && !fillOf(s) && !s.id.startsWith('int_sc_'))) {
    const ground = groundOf(ctx), base = Number.isFinite(b.baseY) ? b.baseY : 0;
    const street = ents.filter((e) => !all.some((s) => admits(s, {}, e))).map((d) => doorY(d) ?? ground(d.at[0], d.at[1])).filter(Number.isFinite);
    lowerToShops(L, all, base, street, ground);
    return;
  }
  if (!parts.length || all.some((s) => !fittingOf(s)?.only && !s.partial && !fillOf(s))) return;
  const chief = parts.find((s) => !fittingOf(s)?.only), ground = groundOf(ctx), base = Number.isFinite(b.baseY) ? b.baseY : 0;
  const doors = new Map<number, number[]>();
  const height = (chief && boundDoors(chief)?.height) ?? ((d: Entrance) => doorY(d) ?? ground(d.at[0], d.at[1]));
  const specs = chief ? [chief, ...parts.filter((s) => s !== chief)] : parts;
  const asks = asksOf(specs, (s) => (hosts.find((h) => h.spec === s)?.e ?? ctx.assets?.get(s.id))?.extra?.interior, (k) => !!I.heroes!.inward?.(k));
  const routed = chief && routingOf(chief), street = routed ? routed.routes.filter((r) => r.to === 'generated' && r.b === b.id).map((r) => r.door) : ents.filter((e) => !all.some((s) => admits(s, {}, e)));
  const sills = street.map(height).filter(Number.isFinite).sort((m, n) => m - n);
  if (chief && sills.length && !generated) sinkFloor(L, groundFloor(L).level, asks.held, asks.joined, sills[sills.length >> 1]);
  const g = groundFloor(L);
  const add = (d: Entrance) => {
    const l = (generated ? g : entryFloor(L, ents, d, b.entrances)).level, y = height(d);
    if (Number.isFinite(y)) doors.set(l, [...(doors.get(l) ?? []), y]);
  };
  if (chief) for (const r of routingOf(chief)?.routes ?? []) { if (r.to === 'generated' && r.b === b.id) add(r.door); }
  else for (const e of ents) if (!all.some((s) => admits(s, {}, e))) add(e);
  if (!generated) for (const q of I.passageList?.() ?? []) if (q.b.id === b.id || q.host.id === b.id) add(q.door);

  const fixed = new Set<number>(), fill = parts.map(fillOf).find(Boolean);
  const off = (l: number, y: number) => asks.joined.has(l) && fill?.floors.includes(l) && Math.abs(asks.held.get(l)! - base - y) > 0.05;
  const seated = new Set<number>();
  for (const f of L.floors) if (!f.basement && ((fill && !off(f.level, f.y)) || (!chief && doors.has(f.level)))) {
    fixed.add(f.level);
    if (!fill) seated.add(f.level);
  }
  if (doors.has(g.level) && seatedOf(g) && !fixed.has(g.level)) seated.add(g.level);
  if (doors.has(g.level) && seatedOf(g)) fixed.add(g.level);
  if (fill && !chief) for (const f of L.floors) if (!fill.floors.includes(f.level) && doors.has(f.level)) fixed.add(f.level);
  try { alignStack(L, { ...asks, base, grade: R.grade, doors, fixed, seated, generated, ground }); } catch (err) { console.warn(`[interiors] could not align the floors of ${b.id}`, err); }
}

export function hostStack(ctx: Ctx, svc: object) {
  const I = svc as Service, was = I.prepare?.bind(I);
  if (!was || !I.heroes) return;
  I.prepare = async (b) => {
    const R = await was(b);
    if (!I.heroes!.of(b.id).some((h) => fillOf(h.spec))) { noteLinks(R.L); alignBeside(ctx, svc, R); holdLiftsOf(svc, R); }
    return R;
  };
}

export function keepBasements(svc: object, R: Stack) {
  const I = svc as Service;
  if (!R.L?.floors?.length || !aligned(R.L) || !I.heroes) return;
  const hosts = I.heroes.of(R.b.id), keep = new Set<number>();
  for (const h of hosts) for (const w of walksOf(h.spec)) if (!I.heroes.inward?.(w.hop)) keep.add(w.hop.to.level);
  for (const f of R.L.floors) if (isPinned(f) || liddedByWalk(f)) keep.add(f.level);
  keepDoors(R.L, Number.isFinite(R.b.baseY) ? R.b.baseY : 0, keep);
  lowerBasements(R.L, Number.isFinite(R.b.baseY) ? R.b.baseY : 0, keep);
  followLids(R.L);
  if (joinedLevels(R.L)) afterSeat(R.L, holdAligned(R.L));
}
