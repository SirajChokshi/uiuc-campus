
export function memo<K, V>(f: (k: K) => V, max = 1000): (k: K) => V {
  const kept = new Map<K, V>();
  return (k) => {
    let v = kept.get(k);
    if (v === undefined && !kept.has(k)) {
      v = f(k);
      if (kept.size >= max) kept.clear();
      kept.set(k, v);
    }
    return v as V;
  };
}
