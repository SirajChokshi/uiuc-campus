// Splits clusters whose triangles fall in different groups, for ufast and the splitters chained with it.
//
// `runs` of a piece lists, per opaque or cutout cluster, the stretches of triangles that share one material:
// [clusters, start of each cluster's runs and the end, then (material, first index) per run].
// The decode worker makes that list ahead, so the main thread walks runs and never triangles.

import { MAGIC, readPiece } from '../format.js';
import { keptNone, keptPrefix } from '../big-cells-kept.js';
import { EXTENT, copyExtents, joinExtent, splitDone, splitExtents } from '../big-cells-records.js';

const MOST = 16 << 20; // largest shared output buffer; a bigger piece gets a buffer of its own

const grow = (a, n) => { if (n <= a.length) return a; const x = new a.constructor(Math.max(n, a.length * 2)); x.set(a); return x; };
const pad = (n) => (n + 15) & ~15;
const whole = (n) => n - (n % 3);
const bitsIn = (k) => { k -= (k >> 1) & 0x55555555; k = (k & 0x33333333) + ((k >> 2) & 0x33333333); return Math.imul((k + (k >> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; };

// `now` holds the runs made last on this thread; `next` takes those of the piece being written.
let now = new Uint32Array(1 << 14), next = new Uint32Array(1 << 14), nowLen = 0;

/** Writes the runs of `piece` into `now`. False when a cluster reaches outside the piece. */
function survey(piece) {
  const { buf } = piece, nc = piece.cluster.count, nv = piece.vert.count;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, piece.cluster.off, nc * 12), sv = new Uint16Array(buf, piece.vert.off, nv * 16);
  lent = null; splitDone(null, null, null); keptNone();
  let R = (now = grow(now, nc + 2)), w = nc + 2;
  R[0] = nc;
  for (let c = 0; c < nc; c++) {
    R[c + 1] = w;
    const o = c * 12;
    if ((su[o + 7] & 3) > 1) continue;
    const f = su[o + 4], e = f + whole(su[o + 5]), base = su[o + 6];
    if (e > si.length) return false;
    let prev = -1;
    for (let i = f; i < e; i += 3) {
      const v = base + si[i];
      if (v >= nv) return false;
      const m = sv[v * 16 + 14];
      if (m !== prev) {
        prev = m;
        if (w + 2 > R.length) R = now = grow(R, w + 2);
        R[w++] = m; R[w++] = i;
      }
    }
  }
  R[nc + 1] = w; nowLen = w;
  return true;
}

/** For the decode worker: gives each decoded piece its runs and adds them to the transfer list. */
export function prepare(parts, move) {
  for (const p of parts) {
    if (!p.cluster.count || !p.index.count) continue;
    try {
      if (!survey(p)) continue;
      p.runs = now.slice(0, nowLen);
      move.push(p.runs.buffer);
    } catch { /* left to the main thread */ }
  }
}

// The renderer copies a split piece before it takes the next, so one buffer serves every piece from the loader.
// `lent` is the piece in it, whose runs are in `now`.
let shared = new ArrayBuffer(0), lent = null;

const memo = new Int8Array(65536).fill(-1), asked = new Uint16Array(65536), size = new Int32Array(32);
let mixed = new Int32Array(512), held = new Uint32Array(1024);


/**
 * Splits the clusters of `passes` (a bit per pass) whose triangles fall in different groups.
 * `of(row)` gives a group below `groups` and is asked once per material, in the order materials first appear.
 * Parts come in group order with their triangles in the original order and their indices appended.
 * The result for a piece from the decode worker stays valid until the next piece is split.
 */
export function splitBy(piece, matBase, of, passes, groups) {
  const { buf } = piece, nc = piece.cluster.count;
  if (!nc || !piece.index.count) return piece;
  let R = piece.runs, len = R?.length ?? 0;
  const lend = piece === lent || len > 0;
  if (piece === lent) { R = now; len = nowLen; }
  else if (!lend) { if (!survey(piece)) return piece; R = now; len = nowLen; }
  const su = new Uint32Array(buf, piece.cluster.off, nc * 12);

  let nm = 0, moreI = 0, moreC = 0, na = 0;
  try {
    for (let c = 0; c < nc; c++) {
      const a = R[c + 1], z = R[c + 2];
      if (a === z || !((passes >> (su[c * 12 + 7] & 3)) & 1)) continue;
      let mask = 0;
      for (let r = a; r < z; r += 2) {
        const m = R[r];
        let g = memo[m];
        if (g < 0) {
          g = of(matBase + m);
          if (!(g >= 0 && g < groups)) throw new RangeError(`split: group ${g} of ${groups}`);
          memo[m] = g; asked[na++] = m;
        }
        mask |= 1 << g;
      }
      if (mask & (mask - 1)) {
        if (nm + 2 > mixed.length) mixed = grow(mixed, nm + 2);
        mixed[nm++] = c; mixed[nm++] = mask;
        moreI += whole(su[c * 12 + 5]); moreC += bitsIn(mask) - 1;
      }
    }
    return nm ? write(piece, su, R, len, nm, moreI, moreC, lend) : piece;
  } finally {
    for (let i = 0; i < na; i++) memo[asked[i]] = -1;
  }
}

function write(piece, su, R, len, nm, moreI, moreC, lend) {
  const { buf, vert: V, inst: N } = piece, nc = piece.cluster.count;
  const si = new Uint32Array(buf, piece.index.off, piece.index.count);
  const ib = (si.length + moreI) * 4, cb = su.byteLength + moreC * 48;
  const fixed = 80 + pad(V.bytes) + pad(N.bytes), end = fixed + pad(ib) + pad(cb);
  let out, vo = 80, io, co, no;
  if (lend && end <= MOST) {
    if (piece === lent && end <= shared.byteLength) {
      // Split again: the vertices stay, the indices grow in place and the clusters move behind them.
      held = grow(held, su.length); held.set(su); su = held.subarray(0, su.length);
    } else {
      if (end > shared.byteLength) shared = new ArrayBuffer(Math.min(MOST, pad(Math.max(end * 1.25, 1 << 20))));
      const u8 = new Uint8Array(shared);
      u8.set(new Uint8Array(buf, V.off, V.bytes), vo);
      if (N.bytes) u8.set(new Uint8Array(buf, N.off, N.bytes), vo + pad(V.bytes));
      new Uint32Array(shared, fixed, si.length).set(si);
    }
    out = shared; no = vo + pad(V.bytes); io = fixed; co = io + pad(ib);
  } else {
    lend = false;
    io = vo + pad(V.bytes); co = io + pad(ib); no = co + pad(cb);
    out = new ArrayBuffer(end);
    const u8 = new Uint8Array(out);
    u8.set(new Uint8Array(buf, V.off, V.bytes), vo);
    u8.set(new Uint8Array(buf, N.off, N.bytes), no);
    new Uint32Array(out, io, si.length).set(si);
  }
  new Uint32Array(out, 0, 20).set([MAGIC, 4, end, 0, 1, vo, V.bytes, 0, 2, io, ib, 0, 3, co, cb, 0, 4, no, N.bytes, 0]);
  const I = new Uint32Array(out, io, ib >> 2), C = new Uint32Array(out, co, cb >> 2);

  const total = nc + moreC, T = (next = grow(next, len + moreC));
  const kept = lend && splitExtents(piece, ((len + moreC) >> 1) * EXTENT), was = nc + 2, will = total + 2;
  T[0] = total;
  let ni = si.length, k = 0, w = total + 2, from = 0;
  for (let j = 0; j <= nm; j += 2) {
    const c = j < nm ? mixed[j] : nc;
    if (c > from) {
      C.set(su.subarray(from * 12, c * 12), k * 12);
      const a = R[from + 1], z = R[c + 1];
      for (let q = from; q < c; q++) T[1 + k++] = R[q + 1] - a + w;
      if (kept) copyExtents(piece, (a - was) >> 1, (w - will) >> 1, (z - a) >> 1);
      T.set(R.subarray(a, z), w); w += z - a;
    }
    if (c === nc) break;
    from = c + 1;
    const o = c * 12, a = R[c + 1], z = R[c + 2], stop = su[o + 4] + whole(su[o + 5]);
    for (let r = a; r < z; r += 2) size[memo[R[r]]] += (r + 2 < z ? R[r + 3] : stop) - R[r + 1];
    for (let mask = mixed[j + 1]; mask; mask &= mask - 1) {
      const g = 31 - Math.clz32(mask & -mask), t = k * 12;
      for (let q = 0; q < 12; q++) C[t + q] = su[o + q];
      C[t + 4] = ni; C[t + 5] = size[g]; size[g] = 0;
      T[1 + k++] = w;
      let prev = -1;
      for (let r = a; r < z; r += 2) {
        const m = R[r];
        if (memo[m] !== g) continue;
        const start = m !== prev;
        if (start) { T[w++] = m; T[w++] = ni; prev = m; }
        if (kept) joinExtent(piece, (r - was) >> 1, ((w - will) >> 1) - 1, start);
        for (let i = R[r + 1], e = r + 2 < z ? R[r + 3] : stop; i < e; i++) I[ni++] = si[i];
      }
    }
  }
  T[k + 1] = w;
  const res = readPiece(out);
  splitDone(piece, kept ? res : null, T);
  keptPrefix(piece, res, si.length);
  if (lend) { next = now; now = T; nowLen = w; lent = res; }
  return res;
}
