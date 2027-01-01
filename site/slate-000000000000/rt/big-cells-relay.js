// Keeps what the decode worker worked out for a piece whose clusters are split later on the main thread.
//
// The splitters keep every vertex and regroup triangles. The layout packed ahead was then laid out again in full:
// every block was welded again and every index was read twice. Here the worker keeps where welded vertices went and
// the records it laid out, so only the split clusters are read again. The result is the one layout() gives, word for word.

import { sameIndices } from './big-cells-kept.js';

const WIDE = 0x80000000, WELDED = 0x80000000, R5 = 5, H = 4;

/** [records, blocks, 0, 0], [first, count, base, top, own] per record, start of each block's welds, welds in pairs. */
export function aheadOf(R, dir, maps) {
  const nr = R.length / R5, nd = dir.length / 3;
  let nw = 0;
  for (let k = 0; k < nd; k++) if (dir[k * 3 + 1] >= WELDED) nw += dir[k * 3 + 1] & ~WELDED;
  const at = H + R.length, out = new Uint32Array(at + nd + ((nw + 1) >> 1)), w = new Uint16Array(out.buffer, (at + nd) * 4, nw);
  out[0] = nr; out[1] = nd;
  for (let i = 0; i < R.length; i++) out[H + i] = R[i];
  let o = 0;
  for (let k = 0; k < nd; k++) {
    out[at + k] = o;
    if (dir[k * 3 + 1] < WELDED) continue;
    const n = dir[k * 3 + 1] & ~WELDED;
    w.set(maps.get(dir[k * 3]).subarray(0, n), o);
    o += n;
  }
  return out;
}

/** What `pre` kept, or null. */
export function aheadRead(pre) {
  const a = pre?.ahead;
  if (!a?.length || a[1] * 3 !== pre.dir.length) return null;
  const nr = a[0], nd = a[1], at = H + nr * R5;
  const R = a.subarray(H, at), starts = a.subarray(at, at + nd), w = new Uint16Array(a.buffer, a.byteOffset + (at + nd) * 4);
  const byBase = new Map();
  for (let k = 0; k < nd; k++) byBase.set(pre.dir[k * 3], k);
  return {
    R, nr, byBase, bytes: new Uint8Array(pre.idx.buffer, pre.idx.byteOffset, pre.idx.byteLength),
    welds: (k) => w.subarray(starts[k], starts[k] + (pre.dir[k * 3 + 1] & ~WELDED)),
  };
}

/**
 * Records of a split piece, as layout() lists them. Records that stayed whole are copied. `was` gets, per record,
 * the kept record it copies, or -1. `kept` leading indices are unchanged, and `old` holds the indices before the split.
 */
export function relayRecords(I, C, nv, A, was, kept = 0, old = null) {
  const R = [];
  let k = 0;
  for (let c = 0; c < C.length; c += 12) {
    const f = C[c + 4], n = C[c + 5] - (C[c + 5] % 3), b = C[c + 6];
    if (!n) continue;
    let hit = -1;
    if (n <= 384) for (let j = k, e = Math.min(A.nr, k + 8); j < e; j++) {
      const q = j * R5;
      if (A.R[q] === f && A.R[q + 1] === n && A.R[q + 2] === b && !A.R[q + 4] && (f + n <= kept || (old && sameIndices(old, I, f, n)))) { hit = j; k = j + 1; break; }
    }
    if (hit >= 0) { R.push(f, n, b, A.R[hit * R5 + 3], 0); was.push(hit); continue; }
    let m = 0;
    for (let i = f; i < f + n; i++) if (I[i] > m) m = I[i];
    if (n > 384 || m > 1023) for (let j = 0; j < n; j += 384) { R.push(f + j, Math.min(384, n - j), b, 0, 1); was.push(-1); }
    else { R.push(f, n, b, m, b + m >= nv ? 1 : 0); was.push(-1); }
  }
  return R;
}

/** Copies the indices of kept record `j` to byte `o` of `i8`. Returns the next byte. */
export function relayCopy(A, pre, j, n, rec, q, i8, o) {
  const e = pre.rec[j * 2], s = (e & ~WIDE) >>> 0;
  if (e & WIDE) {
    o = (o + 1) & ~1;
    rec[q] = (o | WIDE) >>> 0;
    if (n > 64) i8.set(A.bytes.subarray(s, s + n * 2), o); else for (let i = 0, z = n * 2; i < z; i++) i8[o + i] = A.bytes[s + i];
    return o + n * 2;
  }
  rec[q] = o;
  if (n > 128) i8.set(A.bytes.subarray(s, s + n), o); else for (let i = 0; i < n; i++) i8[o + i] = A.bytes[s + i];
  return o + n;
}
