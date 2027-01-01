const all = new WeakMap<object, Set<() => void>>();

export function follows(physics: object, sync: () => void) {
  let s = all.get(physics);
  if (!s) all.set(physics, (s = new Set()));
  s.add(sync);
}

export function followNow(physics: object) { for (const f of all.get(physics) ?? []) f(); }
