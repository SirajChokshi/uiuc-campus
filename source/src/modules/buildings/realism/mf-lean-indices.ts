 
export interface Indices { array: ArrayLike<number> }

type List = Uint16Array | Uint32Array;

interface Stretch { start: number; end: number; saved?: List }
interface Hidden { off: Set<Stretch>; cuts: { start: number; idx: List }[] }

const known = new WeakMap<Indices, Hidden>();
const of = (a: Indices) => { let h = known.get(a); if (!h) known.set(a, (h = { off: new Set(), cuts: [] })); return h; };

export function noteHidden(a: Indices, s: Stretch) {
  if (s.saved) of(a).off.add(s); else known.get(a)?.off.delete(s);
}

export function noteCuts(a: Indices, runs: Iterable<{ start: number; end: number }>) {
  const h = of(a), idx = a.array as List;
  for (const r of runs) h.cuts.push({ start: r.start, idx: idx.slice(r.start, r.end) });
}

export function withWhole<T>(a: Indices, read: (idx: List) => T): T {
  const idx = a.array as List, h = known.get(a);
  if (!h || (!h.off.size && !h.cuts.length)) return read(idx);
  const parts: { start: number; idx: List }[] = [];
  for (const s of h.off) if (s.saved) parts.push({ start: s.start, idx: s.saved });
  parts.push(...h.cuts);
  const was = parts.map((p) => { const w = idx.slice(p.start, p.start + p.idx.length); idx.set(p.idx, p.start); return w; });
  try { return read(idx); } finally { for (let i = parts.length - 1; i >= 0; i--) idx.set(was[i], parts[i].start); }
}
