import type { Vehicle } from '../api.ts';

let leaving: { v: Vehicle; side: number; clock: { time: number }; ended: number } | null = null;

export const noteLeaving = (v: Vehicle, side: number, clock: { time: number }) => { leaving = { v, side, clock, ended: Infinity }; };
export const leftOff = () => { if (leaving && leaving.ended === Infinity) leaving.ended = leaving.clock.time; };
export const forgetLeaving = () => { leaving = null; };

export function backInBy(v: Vehicle) {
  const l = leaving;
  return l && l.v === v && (l.ended === Infinity || l.ended === l.clock.time) ? l.side : 0;
}
