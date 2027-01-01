import { noteAct } from '../../peaceful-missions/entries.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Path } from '../../graph.ts';
import type { Stop } from '../../packs/story/atlas.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Char, Ride, Stage } from '../../packs/story/stage.ts';
import type { Step } from '../../plan.ts';

export interface PropAhead { kind: PropKind; at: XZ; yaw?: number;   pickup?: boolean; size?: number }
export interface CastAhead { who: Char; at: XZ | ((st: Stage) => XZ); pose?: Anim; face?: XZ }
export interface CarAhead { ride: Ride; at: XZ; yaw: number;   driven?: boolean }

export interface Ahead {
  props?: PropAhead[];
  cast?: CastAhead[];
  uses?: Char[];
  car?: CarAhead;
  boards?: boolean;
  drive?: { from?: XZ; to: XZ; path?: Path; open?: boolean;   lay?(st: Stage, path: Path): void };
  learn?(st: Stage): PropAhead[];
  enter?(st: Stage): void;
  at?: XZ;
  set?(st: Stage): void;
}

const byStep = new WeakMap<Step, Ahead>(), byCommon = new WeakMap<object, Ahead>();

export function merge(a: Ahead | undefined, b: Ahead): Ahead {
  if (!a) return b;
  const set = a.set && b.set ? (st: Stage) => { a.set!(st); b.set!(st); } : a.set ?? b.set;
  return { ...a, ...b, props: [...(a.props ?? []), ...(b.props ?? [])], cast: [...(a.cast ?? []), ...(b.cast ?? [])], uses: [...(a.uses ?? []), ...(b.uses ?? [])], set, at: a.at ?? b.at, drive: a.drive && b.drive ? { ...a.drive, ...b.drive } : a.drive ?? b.drive };
}

export function expect(c: object, a: Ahead) { byCommon.set(c, merge(byCommon.get(c), a)); return c; }
export function expectOn<T extends Step>(step: T, a: Ahead): T { byStep.set(step, merge(byStep.get(step), a)); return step; }
export function bind(c: { enter?(st: Stage): void; act?: string }, step: Step, a?: Ahead) {
  noteAct(step, c.act);
  const all = merge(merge(byCommon.get(c), a ?? {}), { enter: c.enter });
  if (all) byStep.set(step, merge(byStep.get(step), all));
}
export const aheadOf = (step: Step | undefined) => (step ? byStep.get(step) : undefined);

export interface Opening { props: PropAhead[]; car?: Stop;   lead?: CarAhead }

export const leadCar = (path: Path, ride: Ride, lead: number): CarAhead => { const q = path.sample(Math.min(lead, path.length * 0.2)); return { ride, at: q.at, yaw: Math.atan2(-q.dx, -q.dz), driven: true }; };
