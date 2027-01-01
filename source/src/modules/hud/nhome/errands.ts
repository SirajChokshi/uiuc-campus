

export const ERRAND_REACH = 1200;

const held = new Map<string, number>();

export function errand<M extends { id: string }>(add: (m: M) => () => void, m: M): () => void {
  const off = add(m), key = `m:${m.id}`;
  held.set(key, (held.get(key) ?? 0) + 1);
  let done = false;
  return () => {
    if (!done) { done = true; const n = (held.get(key) ?? 1) - 1; if (n > 0) held.set(key, n); else held.delete(key); }
    off();
  };
}

export const isErrand = (id: string) => held.size > 0 && held.has(id);
