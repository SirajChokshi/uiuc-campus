
import type { Fix } from './walkin-dh-fix.ts';

export interface Seated {
  shift: number;
  was: number;
  exits?: Fix['exits'];
  lapsed?: boolean;
  reworked?: ReadonlySet<string>;
}

const NONE: Seated = { shift: 0, was: 0 };
const moved = new WeakMap<object, Seated>();

export const seated = (spec: object | null | undefined): Seated => (spec && moved.get(spec)) || NONE;
export function noteSeat(spec: object, s: Seated) { moved.set(spec, s); }
export const liftBefore = (spec: { lift: number }) => moved.get(spec)?.was ?? spec.lift;
export const lapsedAt = (spec: object | null | undefined, exit: string) => { const s = seated(spec); return !!s.lapsed || !!s.reworked?.has(exit); };
