

export type LaterGroup = 'indoors';
export type LaterName = string | { name: string; variant: string };
type Need = (names: Iterable<LaterName>) => Promise<void> | undefined;

const groups = new WeakMap<object, Map<LaterGroup, Need>>();

export function deferUntil(key: object, group: LaterGroup, need: Need) {
  let m = groups.get(key);
  if (!m) groups.set(key, (m = new Map()));
  m.set(group, need);
}

export const hasLater = (key: object | undefined, group: LaterGroup) => !!key && !!groups.get(key)?.has(group);
export const laterDone = (key: object, group: LaterGroup) => { groups.get(key)?.delete(group); };

export function needLater(key: object | undefined, group: LaterGroup, names: Iterable<LaterName>): Promise<void> | undefined {
  const p = key ? groups.get(key)?.get(group)?.(names) : undefined;
  return p?.catch((e) => console.warn(`[startup] ${group}`, e));
}

const watches = new WeakMap<object, Set<Promise<void>>>();
let heard: (() => void) | null = null;
export const onEarly = (fn: (() => void) | null) => { heard = fn; };

export function usedEarly(key: object, arrives: Promise<void>) {
  const w = watches.get(key);
  w?.add(arrives);
  if (w) heard?.();
  return !!w;
}
export const watching = (key: object) => watches.has(key);

export function watchLater<T>(key: object, make: () => T): { made: T; missing?: Promise<void> } {
  const w = new Set<Promise<void>>();
  watches.set(key, w);
  let made: T;
  try { made = make(); } finally { watches.delete(key); }
  return w.size ? { made, missing: Promise.all(w).then(() => {}, (e) => console.warn('[startup]', e)) } : { made };
}
