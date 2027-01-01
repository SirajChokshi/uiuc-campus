

export type LevelShifts = Record<string, Record<number, number>>;

interface Off { by: Map<number, number>;   stack: { level: number; y: number }[] }
const offs = new WeakMap<object, Off>();

export function noteLevels(origin: readonly number[], by: Map<number, number>, stack: Off['stack']) {
  if ([...by.values()].some((v) => v !== 0)) offs.set(origin, { by, stack }); else offs.delete(origin);
}

export const levelOff = (origin: readonly number[] | null | undefined, level: unknown): number =>
  (origin && typeof level === 'number' ? offs.get(origin)?.by.get(level) ?? 0 : 0);

export function offAt(origin: readonly number[] | null | undefined, y: number, level?: unknown): number {
  const o = origin && offs.get(origin);
  if (!o) return 0;
  const l = (typeof level === 'number' && o.stack.find((q) => q.level === level)) || o.stack.findLast((q) => q.y <= y + 0.6) || o.stack[0];
  return o.by.get(l.level) ?? 0;
}

export function originOn<T extends readonly number[]>(origin: T, level: unknown): T {
  const d = levelOff(origin, level);
  return d ? ([origin[0], origin[1] + d, origin[2]] as unknown as T) : origin;
}

export const splitLevels = (origin: readonly number[] | null | undefined) => !!origin && offs.has(origin);
