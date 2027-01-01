
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import type { Well } from '../climb/sidegrade-well.ts';
import type { Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';
import type { Sill } from '../ewperf/cause-seat.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Owner, Ready, Staged } from '../ewperf/inwalk-hold.ts';
import type { Laid } from '../ewperf/raised-steps.ts';

export interface Layout { ctx: Ctx; host: Owner; b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[];   base: number }
export interface Choice extends Layout {
  floor: InteriorFloor;
  lead: Sill; doors: Sill[];
  was: number; want: number; lo: number; hi: number;
  top: number;
}
export interface Floor { ctx: Ctx; O: Owner; R: Ready; f: InteriorFloor; plan: Plan; y: number }
export interface Staging extends Floor {
  st: Staged;
  laid: Map<Exit, Laid>;
  doors(): Doorway[];
}
export interface Unfitted {
  plan: Plan; exit: Exit;
  drop: number;
  width: number;
  why: string;
  others: readonly Well[];
  avoid: XZ[];
  joins(legs: Rect[], top: XZ): boolean;
}

export interface RestFix {
  only?: readonly string[];
  serves?(id: string): boolean;
  order?: number;
  admit?(l: Layout): boolean | undefined;
  seat?(c: Choice): number | undefined;
  layout?(l: Layout & { skipped: boolean }): void;
  ready?(l: Layout): void;
  plan?(f: Floor): void;
  before?(s: Staging): void;
  well?(u: Unfitted): Well | null | undefined;
  after?(s: Staging): void | Generator<void, void>;
  paired?(h: { R: Ready; f: InteriorFloor; st: Staged; door: Entrance }, doors: Doorway[]): Doorway[] | void;
  fitted?(d: Doorway, st: Staged): void;
}

let all: RestFix[] | null = null;
const byBuilding = new Map<string, RestFix[]>();
const unsure = new Set<string>();
const ofPlan = new WeakMap<object, RestFix[]>();
const NONE: RestFix[] = [];

function load(): RestFix[] {
  let found: Record<string, { default?: RestFix }> = {};
  try { found = import.meta.glob<{ default?: RestFix }>('./walkin-rest-*-fix.ts', { eager: true }); } catch {   }
  return Object.keys(found).sort().flatMap((k) => found[k].default ?? []).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}
export function useFixes(list: RestFix[]) { all = list; byBuilding.clear(); unsure.clear(); }
export const anyFix = () => (all ??= load()).length > 0;

export function fixesFor(id: string): RestFix[] {
  if (!anyFix()) return NONE;
  let l = byBuilding.get(id);
  if (!l || (unsure.has(id) && all!.some((f) => f.serves && !f.only && !l!.includes(f) && safely(() => f.serves!(id))))) {
    const rest = all!.filter((f) => !f.only && (!f.serves || safely(() => f.serves!(id))));
    byBuilding.set(id, (l = [...all!.filter((f) => f.only?.includes(id)), ...rest]));
    if (all!.some((f) => f.serves && !f.only && !rest.includes(f))) unsure.add(id); else unsure.delete(id);
  }
  return l;
}
export const fixesOn = (plan: object) => ofPlan.get(plan) ?? NONE;
export const noteFixes = (plan: object, l: RestFix[]) => { if (l.length) ofPlan.set(plan, l); };

export function safely<T>(f: () => T): T | undefined {
  try { return f(); } catch (err) { console.warn('[interiors] doorway fix', err); return undefined; }
}
export function firstOf<T>(l: readonly RestFix[], f: (x: RestFix) => T | null | undefined): T | undefined {
  for (const x of l) { const v = safely(() => f(x)); if (v !== undefined && v !== null) return v; }
  return undefined;
}
