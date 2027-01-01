import type { Vehicle } from '../../vehicles/api.ts';
import { jacking } from '../../vehicles/carin/state.ts';

export const JACK_LONGEST = 8;
const SITS = 2.4;

const staged = (v: Vehicle | null | undefined) => {
  const j = jacking();
  return j && v && (j.v as Vehicle) === v && j.plan.style !== 'scramble' ? j : null;
};

export const jacked = (v: Vehicle | null | undefined) => !!staged(v);

export function stillJacking(v: Vehicle | null | undefined) {
  const j = staged(v);
  return !!j && j.haul && j.t > 0 && j.t < SITS;
}
