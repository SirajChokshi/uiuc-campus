// Which indices of a split piece are still the ones the decode worker read.
//
// The material splitters append to the indices. The texture bank splitter rewrites them from the first cluster it
// splits, so a later cluster can land on the offset, length and base of another. A record kept ahead is reused only
// where its indices are unchanged.

let split = null, splitOf = null, splitN = 0;

/** `out` was split from `p` and kept the first `n` indices of `p`. */
export function keptPrefix(p, out, n) {
  if (p === split) { splitN = Math.min(splitN, n); split = out; return; }
  split = out; splitOf = p; splitN = n;
}

/** Forgets the split piece. */
export function keptNone() { split = splitOf = null; splitN = 0; }

/** Whether `out` is the split piece of `src` that kept its indices. */
export const keptBy = (src, out) => out === split && splitOf === src;

/** How many leading indices of `out` are those of `src`. */
export function keptCount(src, out) {
  if (out === src) return src.index.count;
  if (keptBy(src, out)) return Math.min(splitN, src.index.count);
  const n = Math.min(src.index.count, out.index.count);
  const a = new Uint32Array(src.buf, src.index.off, n), b = new Uint32Array(out.buf, out.index.off, n);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

/** Whether the first `n` indices from `f` are the same in both. */
export function sameIndices(a, b, f, n) {
  if (f + n > a.length || f + n > b.length) return false;
  for (let i = f; i < f + n; i++) if (a[i] !== b[i]) return false;
  return true;
}
