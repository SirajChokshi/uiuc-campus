

export const homeLampMarks: (() => void)[] = [];

export function markHomeLamp<F extends () => void>(off: F): F {
  if (typeof off === 'function') homeLampMarks.push(off);
  return off;
}
