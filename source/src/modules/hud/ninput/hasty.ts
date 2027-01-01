const GRACE = 0.5;
const guarded = new WeakSet<object>();

export function guard<T extends object>(items: T[], on = true): T[] {
  if (on && items[0]) guarded.add(items[0]);
  return items;
}

export function guardKeys<R>(items: object[], now: () => number, key: (c: string, r: boolean) => R) {
  if (!items[0] || !guarded.has(items[0])) return key;
  const born = now();
  return (c: string, r: boolean): R | true => (c === 'KeyE' && now() - born < GRACE) || key(c, r);
}
