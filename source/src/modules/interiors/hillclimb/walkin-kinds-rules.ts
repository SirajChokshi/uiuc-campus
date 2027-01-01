
import type { Building, Entrance } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import { routeOf } from '../door-routes.ts';
import { behind } from '../far-doors-floor.ts';
import { floorsAt } from '../far-doors.ts';
import { isShut, mayBeShut } from '../fix/access-garagedoors.ts';
import { isClosed, mayBeClosed } from '../fix/access-vehicledoors.ts';
import { boundDoors } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Exit, Plan } from '../plan.ts';
import { doorY } from '../threshold.ts';

const LINK = /bridge|\bvia\b|\bconnection\b|\bconnector\b|\b(passage|tunnel|link|walkway) (to|into|from|through)\b|\bwalk[- ]?through\b/i;

export function admitsDoor(e: Entrance) {
  const n = e.name;
  return !n || e.kind === 'storefront' || !LINK.test(n);
}

const WAS_UNFIT = /garage|loading|service|staff|employee|delivery|tunnel|bridge|\bvia\b|passage|emergency|exit only/i;
const WAS_KIND = /^(utility|greenhouse|stadium|parking|arena|industrial|canopy|garage)$/;
export const ordinaryDoor = (e: Entrance) => (!e.kind || e.kind === 'storefront') && e.door !== 'overhead' && e.treatment !== 'revolving' && !WAS_UNFIT.test(e.name ?? '');
export const ordinaryKind = (b: Building) => !WAS_KIND.test(b.kind ?? '') && !b.landmark;

export interface Routes {
  pick(id: string, o: object, door?: Entrance): unknown;
  beside?(id: string, d: Entrance): HeroSpec | undefined;
  closed(id: string, d: Entrance): boolean;
}

export const leadsIn = (site: Routes, id: string, e: Entrance) => !!site.beside?.(id, e) || !site.pick(id, {}, e);

export const looksFirst = (site: Routes, L: InteriorLayout, id: string, e: Entrance) => !!site.beside?.(id, e) || mayBeShut(L, e) || mayBeClosed(L, e);

export const shutOn = (id: string, e: Entrance) => isShut(id, e) || isClosed(id, e);

interface Floor { plan: Plan; ways: readonly { spot: [number, number]; exit?: Exit }[] }
interface Hosted { spec: HeroSpec; broken: boolean }
export interface Hosts { has(id: string): boolean; of?(id: string): readonly Hosted[] }

export const hostsIn = (heroes: Hosts, id: string): HeroSpec[] => (heroes.has(id) ? (heroes.of?.(id) ?? []).filter((h) => !h.broken).map((h) => h.spec) : []);

const judged = new WeakMap<Plan, Map<Entrance, Exit | null>>();

export function exitBehind(site: Routes, heroes: Hosts, id: string, l: Floor, e: Entrance, usual: Exit | undefined, ground: (x: number, z: number) => number): Exit | undefined {
  const spec = site.beside?.(id, e);
  if (!spec) return usual;
  let seen = judged.get(l.plan);
  if (!seen) judged.set(l.plan, (seen = new Map()));
  let x = seen.get(e);
  if (x === undefined) {
    x = null;
    try {
      const d = routeOf(spec, e)?.door ?? e, y = boundDoors(spec)?.height(d) ?? doorY(d) ?? ground(d.at[0], d.at[1]);
      const specs = [spec, ...(heroes.of?.(spec.b.id) ?? []).map((h) => h.spec).filter((s) => s !== spec)];
      x = behind(l.plan, d, floorsAt(specs, y), usual, l.ways)?.exit ?? null;
    } catch (err) { console.warn(`[inwalk] could not look behind a door of ${id}`, err); }
    seen.set(e, x);
  }
  return x ?? undefined;
}

const BARE = 15, PLANT = 40;
const AWKWARD = /^(restroom|bathroom|stairs)$/;

export function bare(b: Building, plan: Pick<Plan, 'items' | 'rooms'>) {
  if (b.kind !== 'utility') return false;
  const n = plan.items?.length ?? 0;
  if (n < BARE) return true;
  if (n >= PLANT) return false;
  let all = 0, plant = 0;
  for (const r of plan.rooms) { all += r.area; if (r.kind === 'mechanical') plant += r.area; }
  return plant > all / 2;
}

export const awkward = (plan: Pick<Plan, 'rooms'>, x: Exit) => AWKWARD.test(plan.rooms[x.door.a]?.kind ?? '');
