import type { InteriorLayout } from '../api.ts';
import type { Stair } from '../furnish.ts';
import { rideEnds } from '../int-interiors/way-down.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';
import type { Plan } from '../plan.ts';
import { shapedOf } from '../sc-fill/shape.ts';
import { fillStairs, noteRepeats } from '../sc-fill/travel.ts';
import { runTo } from './genstair-plan.ts';
import { liftDoors } from './lift-door.ts';
import { liftHalls } from './lift-hall.ts';
import { dropFlights } from './stack-wells.ts';
import { stairRepeats } from './stair-walked.ts';
import { coresOf } from './staircore-spec.ts';

interface Hosted { spec: HeroSpec; broken: boolean }
interface Ready { b: { id: string }; L: InteriorLayout; units: unknown[] }
interface Service {
  heroes?: { of(id: string): readonly Hosted[]; inward?(k: HeroHop): unknown };
  homesIn?: Map<string, unknown>;
  stage?(R: Ready, ...rest: unknown[]): Promise<{ plan: Plan; stairs?: Stair[] }>;
}

export function dropRepeats(P: Plan, L: InteriorLayout, stairs: Stair[] | undefined, hosts: readonly Hosted[], inward: (k: HeroHop) => boolean = () => false) {
  const gone = new Set(P.links.filter((k) => k.kind !== 'elevator'));
  if (!gone.size || !hosts.length) return stairs;
  const at = (k: Plan['links'][number]) => P.frame.toWorld(k.at[0], k.at[1]);
  const walked = (k: Plan['links'][number], up: boolean) => !!runTo(P, k, up);
  for (const k of [...gone]) {
    const fill = fillStairs(P, L, k), stop = (up: boolean) => {
      if (fill) { const s = up ? fill.up : fill.down; return s ? { to: s.level, back: !!s.back } : null; }
      const n = (up ? k.up : k.down) && L.floors[P.index + (up ? 1 : -1)];
      return n ? { to: n.level, back: !!rideEnds(hosts, L, P.floor.level, n, { kind: k.kind, at: at(k) }) } : null;
    };
    const u = stop(true), d = stop(false);
    const up = !!u && !walked(k, true) && stairRepeats(P, L, k, u.to, u.back, hosts, inward);
    const down = !!d && !walked(k, false) && stairRepeats(P, L, k, d.to, d.back, hosts, inward);
    if (!up && !down) { gone.delete(k); continue; }
    if (fill) noteRepeats(k, { up, down });
    if (up) k.up = false;
    if (down) k.down = false;
    if ((u && !up) || (d && !down)) gone.delete(k);
  }
  if (!gone.size) return stairs;
  P.links = P.links.filter((k) => !gone.has(k));
  return stairs && dropFlights(P, stairs, gone);
}

export function hostRepeats(svc: object) {
  const I = svc as Service, stage = I.stage?.bind(I);
  if (!stage || !I.heroes) return;
  I.stage = async (R, ...rest) => {
    const st = await stage(R, ...rest);
    if (R.units?.length || I.homesIn?.has(R.b.id)) return st;
    const hosts = I.heroes!.of(R.b.id).filter((h) => !h.broken);
    st.stairs = dropRepeats(st.plan, R.L, st.stairs, hosts, (k) => !!I.heroes!.inward?.(k));
    const flights = new Set(st.stairs?.map((q) => q.link.room));
    liftHalls(st.plan, R.L, hosts.map((h) => h.spec), (k) => !!I.heroes!.inward?.(k), flights);
    if (hosts.some((h) => coresOf(h.spec).length) && !hosts.some((h) => h.spec.id.startsWith('int_sc_')) && !shapedOf(st.plan.floor)?.drawn) liftDoors(st.plan);
    return st;
  };
}
