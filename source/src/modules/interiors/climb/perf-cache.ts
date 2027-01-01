
export const MOST = 4000;

const tables: { size(): number; clear(): void }[] = [];

export function remembered<K, V>(f: (k: K) => V, most = MOST): (k: K) => V {
  const kept = new Map<K, V>();
  tables.push({ size: () => kept.size, clear: () => kept.clear() });
  return (k) => {
    let v = kept.get(k);
    if (v === undefined) {
      if (kept.size >= most) kept.clear();
      kept.set(k, (v = f(k)));
    }
    return v;
  };
}

export function rememberedPair<V>(f: (a: string, b: string) => V, most = MOST * 5): (a: string, b: string) => V {
  const kept = new Map<string, Map<string, V>>();
  let n = 0;
  const clear = () => { kept.clear(); n = 0; };
  tables.push({ size: () => n, clear });
  return (a, b) => {
    let row = kept.get(a);
    let v = row?.get(b);
    if (v === undefined) {
      if (n >= most) { clear(); row = undefined; }
      if (!row) kept.set(a, (row = new Map()));
      row.set(b, (v = f(a, b))); n++;
    }
    return v;
  };
}

export function keptTable<K, V>() {
  const t = new Map<K, V>();
  tables.push({ size: () => t.size, clear: () => t.clear() });
  return t;
}

export const heldAnswers = () => tables.reduce((n, t) => n + t.size(), 0);
export function forgetAnswers() { for (const t of tables) t.clear(); }
