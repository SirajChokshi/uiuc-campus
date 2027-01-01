export function over<F>(o: object, k: string, make: (f: () => F | undefined) => F) {
  const d = Object.getOwnPropertyDescriptor(o, k), r = o as Record<string, F | undefined>;
  if (!d?.get) { const f = r[k]; r[k] = make(() => f); return; }
  if (!d.configurable) return;
  const get = d.get, set = d.set, ours = new WeakSet<object>();
  const guard = (f: () => F | undefined) => { const g = make(f); ours.add(g as object); return g; };
  const first = get.call(o) as F | undefined;
  let outer = guard(() => first);
  Object.defineProperty(o, k, {
    configurable: true, enumerable: d.enumerable, get: () => outer,
    set: (f: F | undefined) => {
      if (f && ours.has(f as object)) { outer = f; return; }
      set?.call(o, f);
      const now = get.call(o) as F | undefined;
      outer = guard(() => now);
    },
  });
}
