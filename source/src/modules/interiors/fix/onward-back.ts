import { offWells, onWalk, standOf, wellFor } from '../climb/walkstair-plan.ts';
import { coreStand } from '../climb/staircore-plan.ts';
import type { XZ } from '../../../core/data.ts';
import type { HeroHop } from '../hero-spec.ts';
import { isCirculation } from '../kinds.ts';
import { isBackstage, type Plan } from '../plan.ts';

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const CLEAR = 4.4;
const PRIVATE = /^(dorm|bedroom|apartment|living|office|locker|reserved)$/;

export function backSpot(P: Plan, k: HeroHop, was: XZ | null | undefined, own: boolean): XZ | null | undefined {
  const door = coreStand(P, k);
  if (door) return door;
  const w = wellFor(P.floor, k);
  if (w) return P.frame.toLocal(...standOf(w));
  if (was) was = offWells(P, was);
  if (!was || (own && k.exact)) return was;
  const busy: XZ[] = [...P.links.map((l) => l.spot), ...P.exits.flatMap((e) => [e.spot, e.door.at])];
  const room = (p: XZ) => Math.min(CLEAR, ...busy.map((q) => gap(p, q)));
  const kindAt = (c: number) => P.rooms[P.cellRoom[c]]?.kind;
  const c0 = P.grid.idx(was[0], was[1]), kind = c0 >= 0 ? kindAt(c0) : undefined;
  if (kind && room(was) >= CLEAR && (isCirculation(kind) || (own && !isBackstage(kind) && !PRIVATE.test(kind)))) return was;
  const part = P.wings.length && c0 >= 0 && P.free(c0) ? P.flood([c0]) : P.reach;
  const ok = (c: number) => !!part[c] && P.free(c) && kindAt(c) !== 'reserved' && !onWalk(P, P.grid.cx(c), P.grid.cz(c), 0.8);
  const from = own ? P.frame.toLocal(k.to.at[0], k.to.at[1]) : was;
  for (const [need, hall, max] of [[CLEAR, true, 30], [3, true, 30], [CLEAR, false, 15], [2.6, false, 15]] as const) {
    const c = P.nearest(from[0], from[1], max, (q) => {
      if (!ok(q)) return false;
      const t = kindAt(q);
      return (hall ? isCirculation(t) : !isBackstage(t) && !PRIVATE.test(t)) && room(P.pt(q)) >= need && P.roomy(q, 0.4);
    });
    if (c >= 0) return P.pt(c);
  }
  return was;
}
