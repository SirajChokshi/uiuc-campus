


let split = null, splitOf = null, splitN = 0;

export function keptPrefix(p, out, n) {
  if (p === split) { splitN = Math.min(splitN, n); split = out; return; }
  split = out; splitOf = p; splitN = n;
}

export function keptNone() { split = splitOf = null; splitN = 0; }

export const keptBy = (src, out) => out === split && splitOf === src;

export function keptCount(src, out) {
  if (out === src) return src.index.count;
  if (keptBy(src, out)) return Math.min(splitN, src.index.count);
  const n = Math.min(src.index.count, out.index.count);
  const a = new Uint32Array(src.buf, src.index.off, n), b = new Uint32Array(out.buf, out.index.off, n);
  let i = 0;
  while (i < n && a[i] === b[i]) i++;
  return i;
}

export function sameIndices(a, b, f, n) {
  if (f + n > a.length || f + n > b.length) return false;
  for (let i = f; i < f + n; i++) if (a[i] !== b[i]) return false;
  return true;
}
