// Lossless packing of 32-byte vertices, one block per cluster. mxvpack.js holds the block format and
// mxvpack-wgsl.js the matching shader.
import { packBlock, room as ROOM, saved, weld, welded, weldMap } from './mxvpack.js';
import { aheadOf, relayCopy } from './big-cells-relay.js';
import { aheadLayout, relayedAt } from './big-cells-plan.js';
export { HEAD, packBlock, unpackVertex } from './mxvpack.js';

/** Words `prepack` lays out in, copied out before the next piece. */
let pool = null, pooled = 0;
/** A growing, zeroed run of words. */
class Words {
  constructor(n, from, reuse) {
    if (reuse) { if (!pool || pool.length < n) pool = new Uint32Array(Math.max(n, 1 << 16)); else pool.fill(0, 0, pooled); pooled = 0; }
    this.a = reuse ? pool : from ?? new Uint32Array(n); this.n = from?.length ?? 0; this.full = !!from; this.reuse = reuse; this.saved = 0;
  }
  /** Packs a block and notes what that saves. `was` holds its `m` vertices before welding. */
  add(src, first, n, was = src, w0 = first, m = n) { const at = this.put(src, first, n); if (this.reuse) this.saved += saved(was, w0, m, this.n - at); return at; }
  put(src, first, n) {
    if (this.full || this.n + ROOM(n) > this.a.length) { const g = new Uint32Array(this.a.length * 2 + ROOM(n)); g.set(this.a.subarray(0, this.n)); this.a = g; this.full = false; if (this.reuse) pool = g; }
    const at = this.n; this.n += packBlock(src, first, n, this.a, at); if (this.reuse) pooled = Math.min(this.a.length, this.n + 2); return at;
  }
}

const R5 = 5;
/** The records the renderer makes of a piece's clusters, five numbers each: first, count, base, top, own. */
function records(I, C, nv) {
  const R = [];
  for (let c = 0; c < C.length; c += 12) {
    const f = C[c + 4], n = C[c + 5] - (C[c + 5] % 3), b = C[c + 6];
    if (!n) continue;
    let m = 0;
    for (let i = f; i < f + n; i++) if (I[i] > m) m = I[i];
    if (n > 384 || m > 1023) for (let k = 0; k < n; k += 384) R.push(f + k, Math.min(384, n - k), b, 0, 1);
    else R.push(f, n, b, m, b + m >= nv ? 1 : 0);
  }
  return R;
}

const views = (p) => [new Uint32Array(p.buf, p.vert.off, p.vert.count * 8), new Uint32Array(p.buf, p.index.off, p.index.count), new Uint32Array(p.buf, p.cluster.off, p.cluster.count * 12)];

export const WIDE = 0x80000000;
const WELDED = 0x80000000;

/**
 * Lays out one upload: vertex words, index words and, per cluster record in the renderer's order,
 * [byte offset of its indices (WIDE set for 16-bit ones), word offset of its block].
 * dir lists the shared blocks as [base, count, offset], with WELDED set in the count of a block that held repeated
 * vertices. Where those went is worked out again when a layout is reused, which costs less than keeping it.
 * `pre` is an earlier layout of the same vertices.
 */
export function layout(p, pre, reuse = false) {
  const [src, I, C] = views(p), nv = p.vert.count, R = records(I, C, nv), nr = R.length / R5;
  const span = new Map(), { A, was } = relaying.now;
  let total = 0, bytes = 0;
  for (let r = 0; r < R.length; r += R5) {
    bytes += R[r + 1] * 2 + 2;
    if (R[r + 4]) continue;
    const b = R[r + 2], n = R[r + 3] + 1, had = span.get(b) ?? 0;
    if (n > had) { span.set(b, n); total += n - had; }
  }
  // Heavily overlapping clusters each get a block of their own.
  const shared = total <= nv * 1.5 + 1024;
  if (!shared) span.clear();
  const at = A ? relayedAt(A) : new Map();
  let W, fresh = 0;
  if (pre && shared) {
    W = new Words(0, pre.words);
    for (let k = 0; k < pre.dir.length; k += 3) at.set(pre.dir[k], k);
  } else W = new Words((shared ? total : 0) * 4 + span.size * 16 + 9000, null, reuse);
  const dir = new Uint32Array(span.size * 3), block = new Map(), maps = new Map();
  let k = 0;
  for (const [b, n] of span) {
    const h = at.get(b), had = h === undefined ? 0 : pre.dir[h + 1] & 0x7fffffff;
    let o, map = null;
    if (h !== undefined && had >= n) {
      o = pre.dir[h + 2];
      if (pre.dir[h + 1] >= WELDED) { if (A) map = A.welds(h / 3); else { weld(src, b, had); map = weldMap.slice(0, had); } }
    } else {
      const u = weld(src, b, n);
      if (u < n) { o = W.add(welded, 0, u, src, b, n); map = weldMap.slice(0, n); } else o = W.add(src, b, n);
      fresh += n;
    }
    if (map) maps.set(b, map);
    dir[k++] = b; dir[k++] = (Math.max(n, had) | (map ? WELDED : 0)) >>> 0; dir[k++] = o; block.set(b, o);
  }

  const rec = new Uint32Array(nr * 2), idx = new Uint32Array((bytes + 3) >> 2), i8 = new Uint8Array(idx.buffer), i16 = new Uint16Array(idx.buffer);
  let o = 0, own = null;
  for (let r = 0, q = 0; r < R.length; r += R5, q += 2) {
    const f = R[r], n = R[r + 1], b = R[r + 2];
    if (A && shared && was[r / R5] >= 0) { rec[q + 1] = block.get(b); o = relayCopy(A, pre, was[r / R5], n, rec, q, i8, o); continue; }
    let top = R[r + 3], list = I, l0 = f;
    if (R[r + 4] || !shared) {
      own ??= { v: new Uint32Array(384 * 8), l: new Uint32Array(384) };
      const map = new Map();
      for (let i = 0; i < n; i++) {
        const x = I[f + i];
        let l = map.get(x);
        if (l === undefined) { l = map.size; map.set(x, l); const s = (b + x) * 8; for (let j = 0; j < 8; j++) own.v[l * 8 + j] = src[s + j] ?? 0; }
        own.l[i] = l;
      }
      top = map.size - 1; list = own.l; l0 = 0; rec[q + 1] = W.add(own.v, 0, map.size); fresh += map.size;
    } else {
      rec[q + 1] = block.get(b);
      const map = maps.get(b);
      if (map) {
        own ??= { v: new Uint32Array(384 * 8), l: new Uint32Array(384) };
        top = 0;
        for (let i = 0; i < n; i++) { const l = (own.l[i] = map[I[f + i]]); if (l > top) top = l; }
        list = own.l; l0 = 0;
      }
    }
    if (top > 255) {
      o = (o + 1) & ~1;
      rec[q] = (o | WIDE) >>> 0;
      for (let i = 0; i < n; i++) i16[(o >> 1) + i] = list[l0 + i];
      o += n * 2;
    } else {
      rec[q] = o;
      for (let i = 0; i < n; i++) i8[o + i] = list[l0 + i];
      o += n;
    }
  }
  const g = { words: W.a.subarray(0, W.n), idx: idx.subarray(0, (o + 3) >> 2), rec, dir, fresh, saved: W.saved * 4 };
  if (reuse && shared && !pre) g.ahead = aheadOf(R, dir, maps);
  return g;
}

/** Lays out freshly decoded pieces off the main thread and adds the result to the transfer list. */
export function prepack(parts, move) {
  for (const p of parts) {
    if (!p.cluster.count) continue;
    try {
      const g = layout(p, null, true);
      p.geopack = { words: g.words.slice(), idx: g.idx.slice(), rec: g.rec, dir: g.dir, fresh: 0, saved: g.saved };
      for (const a of [p.geopack.words, p.geopack.idx, g.rec, g.dir]) move.push(a.buffer);
      if (g.ahead) { p.geopack.ahead = g.ahead; move.push(g.ahead.buffer); }
    } catch { /* the renderer lays it out instead */ }
  }
  if (pool?.length > 1 << 18) pool = null;
  return move;
}

const relaying = aheadLayout(layout, records);
records = relaying.listed;
layout = relaying.run;
export const relaySource = relaying.from;

/** 32-byte units a layout takes, with two spare words because the shader reads one past the last. */
export const units = (g) => (g.words.length ? Math.ceil((g.words.length + 2) / 8) : 0);
