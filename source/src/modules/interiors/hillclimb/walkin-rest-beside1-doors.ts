import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { InteriorFloor } from '../api.ts';
import { Shell } from '../climb/clear-b-body.ts';
import { dropUnfit } from '../climb/shopdoors.ts';
import { doorway, faceOf, innerHalf, walkable, type Doorway } from '../ewperf/inwalk-door.ts';
import type { Ready, Staged } from '../ewperf/inwalk-hold.ts';
import { isShut } from '../fix/access-garagedoors.ts';
import { followDoors, learnDoorstep } from '../gameplay/doorsteps.ts';
import { frontsOf, offerFronts } from '../gameplay/front-doors.ts';
import { rCenter, rd, rectOf, rw } from '../geom.ts';
import type { Exit } from '../plan.ts';
import { exitBehind, leadsIn, shutOn } from './walkin-kinds-rules.ts';
import type { Staging } from './walkin-rest.ts';

interface Threshold { b: Building; e: Entrance; at: V3 }
interface Host { doors: { query(x: number, z: number, r: number): Iterable<Threshold> }; drawn?: { place(l: Iterable<Threshold>): void } }
interface Walker {
  O: unknown;
  pair(h: { R: Ready; f: InteriorFloor; st: Staged; door: Entrance }): Doorway[];
  kinds?: { shared?: Set<string>; missed?: Set<string> };
}

const none = () => {};
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function doorsOn(s: Staging) {
  const { ctx, O, R, f, st } = s, { b } = R, H = O as unknown as Host;
  const box = rectOf(b.polygon[0]), [cx, cz] = rCenter(box), reach = Math.hypot(rw(box), rd(box)) / 2 + 10;
  const fronts = frontsOf(ctx, O, b) ?? [];
  offerFronts(ctx, O, cx, cz);
  for (const k of fronts) offerFronts(ctx, O, k.e.at[0], k.e.at[1]);
  const known = (e: Entrance) => fronts.find((q) => q.to === e)?.e ?? e;
  const near = new Set([...H.doors.query(cx, cz, reach)].filter((t) => !O.walkIns.has(t.b.id) && !O.passage(t.b, t.e) && O.site.offers(t) && !O.walled.closed(t.b, t.e) && !isShut(t.b.id, t.e)));
  dropUnfit(near);
  const mine = [...near].filter((t) => t.b.id === b.id);
  H.drawn?.place(mine);
  followDoors(ctx, new Map(mine.filter((t) => !O.shown.has(t)).map((t) => [t, () => {}])), (x, z) => O.ground(x, z));
  const open = mine.filter((t) => { const e = known(t.e); return leadsIn(O.site, b.id, e) && !shutOn(b.id, e) && !O.site.closed(b.id, e) && O.floorBehind(R, e) === f; })
    .sort((p, q) => +!!q.e.main - +!!p.e.main);
  const exitOf = (e: Entrance): Exit | undefined => exitBehind(O.site, O.heroes, b.id, st, e, O.exitFor(st.plan, e), (x, z) => O.ground(x, z));
  const exits = new Map(open.map((t) => [known(t.e), exitOf(known(t.e))]));

  const W = (globalThis as { __inwalk?: Walker }).__inwalk, walker = W && W.O === O ? W : null;

  const pair = (door: Entrance): Doorway[] => {
    if (!walker) return plain(door);
    const shown = O.shown as Map<Threshold, () => void>, was = [...shown];
    const marks = [walker.kinds?.shared, walker.kinds?.missed].filter((m): m is Set<string> => !!m).map((m) => [m, [...m]] as const);
    for (const t of near) if (!shown.has(t)) shown.set(t, none);
    try { return walker.pair({ R, f, st, door }); } finally {
      shown.clear();
      for (const [t, off] of was) shown.set(t, off);
      for (const [m, l] of marks) { m.clear(); for (const k of l) m.add(k); }
    }
  };
  const plain = (door: Entrance): Doorway[] => {
    const shell = new Shell(st.plan), shut = O.walled.exits(b, st.plan, (e) => st.ways.some((w) => w.exit === e)), out: Doorway[] = [];
    for (const t of [...open].sort((p, q) => +(known(q.e) === door) - +(known(p.e) === door))) {
      const e = known(t.e), x = exitOf(e), at: XZ = [t.at.x, t.at.z];
      if (!x || !walkable(e) || shut.has(x) || st.ways.some((w) => w.exit === x) || out.some((d) => d.exit === x)) continue;
      learnDoorstep(ctx, b, t.e);
      const inn = innerHalf(st.plan, x, st.y, shell), d = inn && doorway(b, t.e, e, x, faceOf(ctx, b, t.e, at), inn, O.ground(at[0], at[1]));
      if (d) out.push(d);
    }
    return out;
  };

  const first = open[0] && known(open[0].e);
  const all = (): Doorway[] => {
    if (!first) return [];
    const best = new Map<Exit, Doorway>(), off = (d: Doorway) => Math.hypot(d.out.x - d.in.x, d.out.z - d.in.z);
    const take = (l: Doorway[]) => { for (const d of l) { const had = best.get(d.exit); if (!had || off(d) < off(had) - 0.01) best.set(d.exit, d); } };
    const got = pair(first);
    take(got);
    for (const t of open) {
      const e = known(t.e);
      if (e !== first && exits.get(e) && !got.some((d) => gap(d.door.at, e.at) < 0.05)) take(pair(e).filter((d) => gap(d.door.at, e.at) < 0.05));
    }
    return [...best.values()];
  };
  return { all, exits };
}
