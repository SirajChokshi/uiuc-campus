

const moved = new WeakMap<object, number>();

export function noteMoved(of: object | { floors: readonly object[] }, shift: number) {
  const all = 'floors' in of && Array.isArray(of.floors) ? [of, ...of.floors] : [of];
  for (const k of all) { if (Number.isFinite(shift) && shift !== 0) moved.set(k, shift); else moved.delete(k); }
}

export const movedBy = (of: object | null | undefined): number => (of ? moved.get(of) ?? 0 : 0);
