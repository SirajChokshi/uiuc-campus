 
export const STORE_CAP = 96 * 1048576;

export function overCap(held: { key: string; bytes: number; used: number }[], cap = STORE_CAP) {
  let total = held.reduce((n, h) => n + h.bytes, 0);
  const out: string[] = [];
  for (const h of [...held].sort((a, b) => a.used - b.used)) {
    if (total <= cap) break;
    out.push(h.key); total -= h.bytes;
  }
  return out;
}
