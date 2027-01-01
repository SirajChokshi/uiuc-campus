

const later = new WeakMap<object, { go?: () => Promise<void> }>();
const due = new WeakMap<object, Promise<void>>();

export function holdCopies(home: object) {
  const h: { go?: () => Promise<void> } = {};
  later.set(home, h);
  return () => { if (later.get(home) === h) later.delete(home); void h.go?.(); };
}

export function copiesLater(home: object, go: () => Promise<void>) {
  const h = later.get(home);
  if (!h) return false;
  h.go = go;
  return true;
}

export function endCopies(home: object): Promise<void> {
  const h = later.get(home);
  if (!h) return due.get(home) ?? Promise.resolve();
  later.delete(home);
  const p = (h.go?.() ?? Promise.resolve()).finally(() => { if (due.get(home) === p) due.delete(home); });
  due.set(home, p);
  return p;
}

export const copiesHeld = (home: object) => later.has(home);
