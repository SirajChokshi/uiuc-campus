import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { groundOf } from '../ewperf/cause-seat.ts';
import type { Stair } from '../furnish.ts';
import { ABANDONED } from '../ewperf/inslice-pace.ts';
import { edgeDist, inPoly, type Frame2 } from '../geom.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import { handover } from '../int-interiors/way-down.ts';
import { footprintOf } from '../layout.ts';
import { frameFor, groundFloor, otherEntries, type Plan } from '../plan.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { fillStair } from '../sc-fill/travel.ts';
import { aligned } from './stack-align.ts';
import { seatCapStairs } from './staircore-keep.ts';
import { isCapDoor } from './staircore-cap.ts';
import { noteStairEnds } from './walkstair-doors.ts';
import { rejoinAll, rejoinWells, settleWells, trimWells } from './stack-wells.ts';
import { coresOf } from './staircore-spec.ts';
import { authoredStairs } from './walkstair-authored.ts';
import { landOf } from './walkstair-fit.ts';
import { coredOf } from './staircore-plan.ts';
import { isPinned } from './walkstair-seat.ts';
import { fitNow, fittedOf } from './beside-plan.ts';
import { holdNow, noteWalkCollider } from './walkstair-hold.ts';
import { holdLid, keepLids } from './walkstair-lid.ts';
import { floorsFor, forgetDropped, layJoints, stairId, type Source } from './genstair-plan.ts';
import { sinkBasements } from './genstair-sink.ts';
import { keptSig, listedUp } from './genstair-dropped.ts';
import { buildRefusal, refuse } from './walkstair-why.ts';
import { walksOf } from './walkstair-spec.ts';

interface Ready { L: InteriorLayout; b: Building; units: readonly unknown[]; ents: readonly object[] }
interface Owner { heroes: { inward?(k: HeroHop): unknown; of(id: string): { spec: HeroSpec; broken: boolean; loaded?: { v: ArrayLike<number>; i: ArrayLike<number> } | null }[] } }

const hostsOf = (O: Owner, id: string) => O.heroes.of(id).filter((h) => !h.broken);

export function barredStair(owner: object, R: Ready, i: number, k: number, at: XZ) {
  const { L } = R, from = L.floors[i], to = L.floors[k], link = { kind: 'stairs', at };
  const fill = fillStair(L, from.level, to.level, link);
  if (fill !== null) return fill;
  const h = handover(hostsOf(owner as Owner, R.b.id), L, from.level, to, link);
  return h ? `authored: this stair leads into the authored interior on floor ${to.level} and has no walkable link` : '';
}

export function authoredWays(owner: object, R: Ready, i: number, caps = true): Polygon[] {
  const base = Number.isFinite(R.b.baseY) ? R.b.baseY : 0, lo = base + R.L.floors[i].y + 0.3, hi = base + R.L.floors[i + 1].y + 2.1, out: Polygon[] = [];
  const meets = (a: number, b: number) => b > lo && a < hi;
  for (const h of hostsOf(owner as Owner, R.b.id)) {
    for (const a of authoredStairs(h.spec)) if (meets(a.lo, a.hi)) out.push(a.poly);
    for (const c of coresOf(h.spec)) if (meets(c.lo, c.hi)) out.push(c.outline);
    for (const w of walksOf(h.spec)) if (meets(Math.min(w.y, w.hop.at.y), Math.max(w.y, w.hop.at.y) + w.height)) {
      if (w.well.length > 2 && (caps || !isCapDoor(w.hop))) out.push([w.well]);
      if (caps || !isCapDoor(w.hop)) out.push([landOf(w)]);
    }
  }
  return out;
}

export function authoredAt(owner: object, R: Ready, i: number, at: XZ, ways = authoredWays(owner, R, i)) {
  if (ways.some((q) => inPoly(q, at[0], at[1]) || edgeDist(q, at[0], at[1]) < 0.2)) return true;
  const base = Number.isFinite(R.b.baseY) ? R.b.baseY : 0, lo = base + R.L.floors[i].y + 0.8, hi = base + R.L.floors[i + 1].y + 0.8;
  for (const h of hostsOf(owner as Owner, R.b.id)) {
    for (const l of h.spec.levels) for (const r of l.rooms) if (r.y < hi && r.y + r.h > lo && inPoly(r.room.polygon, at[0], at[1])) return true;
    for (const q of fittingOf(h.spec)?.hollows ?? []) if (q.y > lo - 0.8 && q.y < hi && inPoly(q.poly, at[0], at[1])) return true;
  }
  return false;
}

export function sinkForStairs(ctx: Ctx, owner: object, R: Ready) {
  if (R.units.length || aligned(R.L) || !R.L.floors.some((f) => f.basement)) return;
  const hosts = hostsOf(owner as Owner, R.b.id), base = Number.isFinite(R.b.baseY) ? R.b.baseY : 0, g = groundFloor(R.L);
  const ring = R.b.polygon[0] ?? [];
  let top = base + g.y;
  for (const [x, z] of ring) top = Math.max(top, groundOf(ctx)(x, z));
  const street = new Set(otherEntries(R.L, R.ents as Entrance[], R.b.entrances).map((q) => q.floor));
  const pinned = (f: InteriorFloor) => street.has(f) || isPinned(f) || !!coredOf(f)
    || hosts.some((h) => walksOf(h.spec).some((w) => w.hop.to.level === f.level));
  const beside = (f: InteriorFloor) => {
    for (const h of hosts) { const l = h.spec.levels.find((q) => floorOf(h.spec, q.level) === f.level); if (l) return l.y - base; }
    return undefined;
  };
  sinkBasements(R.L, top, pinned, beside);
}

export function homeStairs(R: Ready, p: Plan, usual: Stair[]) {
  for (const l of p.links) if (l.kind === 'stairs') for (const k of [p.index - 1, p.index]) if (R.L.floors[k] && (k < p.index ? l.down : l.up)) refuse(R.b.id, stairId(R.L, k, p.frame.toWorld(l.at[0], l.at[1])), buildRefusal('home', p.floor.level), true);
  return usual;
}

const owned = new WeakSet<InteriorFloor>(), ahead = new WeakMap<InteriorFloor, Plan>(), sigOfAhead = new WeakMap<InteriorLayout, string>();
const abandoned = (err: unknown) => err === ABANDONED || (err as Error | undefined)?.message === 'abandoned';

export function settleStairs(owner: object, R: Ready) {
  for (const h of hostsOf(owner as Owner, R.b.id)) noteWalkCollider(h.spec, h.loaded);
  settleWells(owner, R);
  for (const f of R.L.floors) { fitNow(f); if (fittedOf(f)) holdNow(f); }
  keepLids(R.L);
}

export async function readyStairs(owner: object, R: Ready, i: number, plain: (i: number, f: Frame2) => Promise<Plan>) {
  const { L } = R;
  if (!L.floors[i] || owned.has(L.floors[i]) || !(listedUp(L, i).length || listedUp(L, i - 1).length)) return;
  try {
    const frame = frameFor(groundFloor(L), footprintOf(R.b)), was = keptSig(L);
    for (const k of floorsFor({ L }, i)) {
      const f = L.floors[k];
      if (owned.has(f)) continue;
      rejoinWells(owner, R, f);
      const own = frameFor(f, footprintOf(R.b)), q = await plain(k, own);
      owned.add(f);
      if (own.angle === frame.angle && own.ox === frame.ox && own.oz === frame.oz) ahead.set(f, q);
    }
    rejoinAll(owner, R);
    if (was !== keptSig(L)) for (const f of L.floors) ahead.delete(f);
    sigOfAhead.set(L, keptSig(L));
  } catch (err) {
    if (abandoned(err)) throw err;
    console.warn('[interiors] generated stairs', err);
  }
}

const noEnds = () => [];

export async function genStairs(owner: object, R: Ready, p: Plan, usual: Stair[], plain: (i: number, f: Frame2) => Promise<Plan>): Promise<Stair[]> {
  const { L } = R, i = p.index;
  owned.add(p.floor);
  if (!p.links.some((l) => l.kind === 'stairs')) { noteStairEnds(p, noEnds); return usual; }
  const frame = frameFor(groundFloor(L), footprintOf(R.b)), plans = new Map<number, Plan>(), ways = new Map<number, Polygon[]>();
  try {
    settleStairs(owner, R);
    holdLid(p);
    const key = L.floors.map((f) => fillStair(L, f.level, f.level + 1, { kind: 'stairs', at: [0, 0] }) ?? '-').join();
    const lay = async (k: number) => {
      rejoinWells(owner, R, L.floors[k]);
      const own = frameFor(L.floors[k], footprintOf(R.b));
      let q = ahead.get(L.floors[k]);
      ahead.delete(L.floors[k]);
      if (!owned.has(L.floors[k])) {
        const made = await plain(k, own);
        owned.add(L.floors[k]);
        if (own.angle === frame.angle && own.ox === frame.ox && own.oz === frame.oz) q = made;
      }
      q ??= await plain(k, frame);
      holdLid(q);
      trimWells(owner, R, q);
      plans.set(k, q);
    };
    const need = () => floorsFor({ L, key }, i);
    rejoinAll(owner, R);
    forgetDropped({ L, key });
    if (sigOfAhead.get(L) !== keptSig(L)) for (const f of L.floors) ahead.delete(f);
    for (let n = 0; n < 3; n++) {
      const was = keptSig(L);
      for (const k of need()) await lay(k);
      const changed = forgetDropped({ L, key });
      if (!changed && was === keptSig(L)) break;
      rejoinAll(owner, R);
      forgetDropped({ L, key });
    }
    for (const k of need()) if (!plans.has(k)) await lay(k);
    const waysAt = (k: number) => { let w = ways.get(k); if (!w) ways.set(k, (w = authoredWays(owner, R, k))); return w; };
    const S: Source = {
      L, key, frame, plain: (k) => plans.get(k)!, shared: hostsOf(owner as Owner, R.b.id).length > 0,
      barred: (a, b, at) => barredStair(owner, R, a, b, at),
      authored: (a, at, beside) => authoredAt(owner, R, a, at, beside ? authoredWays(owner, R, a, false) : waysAt(a)),
      ways: waysAt,
      waysBeside: (k) => authoredWays(owner, R, k, false),
    };
    seatCapStairs(p);
    return layJoints(p, S, usual);
  } catch (err) {
    if (abandoned(err)) throw err;
    console.warn('[interiors] generated stairs', err);
    noteStairEnds(p, noEnds);
    refuse(L.buildingId, `gen:${p.floor.level}`, `build: laying out the stairs failed (${String(err)})`);
    return usual;
  }
}
export { stairOpens } from './genstair-build.ts';
