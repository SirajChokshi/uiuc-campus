// Lossless packing of 32-byte vertices, one block per cluster. geopack.js holds the matching shader.
//
// A block is 16 header words, then a bit stream with a fixed number of bits per vertex, then palette words.
// Header: 8 descriptors, then 8 bases, one of each per 32-bit field of the vertex.
// Descriptor: bits 0-7 offset in the vertex, 8-13 width, 16-20 shift, 31 palette.
//   plain:   value = base + (bits << shift)
//   palette: value = block[base + bits]
// The stride in bits rides in bits 21-29 of descriptor 0.

export const HEAD = 16;
const PAL = 0x80000000;
const DICT = [false, false, false, true, false, false, true, true];
const ROOM = (n) => HEAD + n * 8 + 4;

const width = (x) => 32 - Math.clz32(x);
const low = (x) => (x ? 31 - Math.clz32(x & -x) : 0);

// Scratch for one block of up to 1024 vertices.
const col = new Uint32Array(1024), codes = new Uint32Array(8 * 1024), table = new Uint32Array(768);
const keys = new Uint32Array(2048), slot = new Int16Array(2048), stamp = new Uint32Array(2048);
const desc = new Uint32Array(8), bases = new Uint32Array(8);
let gen = 0;

/** Distinct values of `col` into `table`, their indices into `codes`. Returns the count, or 0 past `most`. */
function distinct(n, most, t, c) {
  if (++gen === 0xffffffff) { stamp.fill(0); gen = 1; }
  let k = 0, last = col[0] ^ 1, at = 0;
  for (let i = 0; i < n; i++) {
    const v = col[i];
    if (v !== last) {
      let h = Math.imul(v, 0x9e3779b1) >>> 21;
      for (;;) {
        if (stamp[h] !== gen) { if (k === most) return 0; stamp[h] = gen; keys[h] = v; slot[h] = k; table[t + k++] = v; break; }
        if (keys[h] === v) break;
        h = (h + 1) & 2047;
      }
      at = slot[h]; last = v;
    }
    codes[c + i] = at;
  }
  return k;
}

/** Packs vertices [first, first + n) of `src` at word `at` of `out`, which must be zero there. Returns words used. */
export function packBlock(src, first, n, out, at) {
  let bits = 0, pal = 0;
  for (let f = 0; f < 8; f++) {
    const v0 = src[first * 8 + f];
    let lo = v0, hi = v0, diff = 0;
    for (let i = 0, p = first * 8 + f; i < n; i++, p += 8) {
      const v = (col[i] = src[p]);
      if (v < lo) lo = v; else if (v > hi) hi = v;
      diff |= v ^ v0;
    }
    let sh = low(diff), w = width((hi - lo) >>> sh), base = lo, flag = 0;
    const c = f * 1024;
    if (w === 32) { base = 0; sh = 0; }
    let k = 0;
    if (w && DICT[f]) {
      const most = Math.min(255, Math.floor((w * n) / 32));
      k = most > 1 ? distinct(n, most, pal, c) : 0;
      if (k && width(k - 1) * n + 32 * k < w * n) { w = width(k - 1); sh = 0; base = pal; flag = PAL; pal += k; }
      else k = 0;
    }
    if (!k && w) for (let i = 0; i < n; i++) codes[c + i] = (col[i] - base) >>> sh;
    desc[f] = bits | (w << 8) | (sh << 16) | flag;
    bases[f] = base;
    bits += w;
  }
  const o = at + HEAD, end = o + ((bits * n + 31) >> 5);
  for (let f = 0; f < 8; f++) {
    const D = desc[f], off = D & 255, w = (D >>> 8) & 63, c = f * 1024;
    out[at + f] = D;
    out[at + 8 + f] = D & PAL ? end - at + bases[f] : bases[f];
    if (!w) continue;
    for (let i = 0, b = off; i < n; i++, b += bits) {
      const v = codes[c + i], j = o + (b >>> 5), s = b & 31;
      out[j] |= v << s;
      if (s + w > 32) out[j + 1] |= v >>> (32 - s);
    }
  }
  out[at] |= bits << 21;
  for (let i = 0; i < pal; i++) out[end + i] = table[i];
  return end - at + pal;
}

/** The eight words of vertex `i` of the block at `at`, as the shader reads them. */
export function unpackVertex(buf, at, i, out = new Uint32Array(8)) {
  const b0 = i * ((buf[at] >>> 21) & 511);
  for (let f = 0; f < 8; f++) {
    const D = buf[at + f], w = (D >>> 8) & 63, b = b0 + (D & 255), j = at + HEAD + (b >>> 5), s = b & 31;
    let x = (buf[j] >>> s) | (s ? buf[j + 1] << (32 - s) : 0);
    if (w < 32) x &= (1 << w) - 1;
    const base = buf[at + 8 + f];
    out[f] = D & PAL ? buf[at + base + x] : base + (x << ((D >>> 16) & 31));
  }
  return out;
}

/** A growing, zeroed run of words. */
class Words {
  constructor(n, from) { this.a = from ?? new Uint32Array(n); this.n = from?.length ?? 0; this.full = !!from; }
  put(src, first, n) {
    if (this.full || this.n + ROOM(n) > this.a.length) { const g = new Uint32Array(this.a.length * 2 + ROOM(n)); g.set(this.a.subarray(0, this.n)); this.a = g; this.full = false; }
    const at = this.n; this.n += packBlock(src, first, n, this.a, at); return at;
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

/**
 * Lays out one upload: vertex words, index words and, per cluster record in the renderer's order,
 * [byte offset of its indices (WIDE set for 16-bit ones), word offset of its block].
 * dir lists the shared blocks as [base, count, offset]; `pre` is an earlier layout of the same vertices.
 */
export function layout(p, pre) {
  const [src, I, C] = views(p), nv = p.vert.count, R = records(I, C, nv), nr = R.length / R5;
  const span = new Map();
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
  const at = new Map();
  let W, fresh = 0;
  if (pre && shared) {
    W = new Words(0, pre.words);
    for (let k = 0; k < pre.dir.length; k += 3) at.set(pre.dir[k], k);
  } else W = new Words((shared ? total : 0) * 5 + span.size * HEAD + 9000);
  const dir = new Uint32Array(span.size * 3), block = new Map();
  let k = 0;
  for (const [b, n] of span) {
    const h = at.get(b);
    let o;
    if (h !== undefined && pre.dir[h + 1] >= n) o = pre.dir[h + 2]; else { o = W.put(src, b, n); fresh += n; }
    dir[k++] = b; dir[k++] = n; dir[k++] = o; block.set(b, o);
  }

  const rec = new Uint32Array(nr * 2), idx = new Uint32Array((bytes + 3) >> 2), i8 = new Uint8Array(idx.buffer), i16 = new Uint16Array(idx.buffer);
  let o = 0, own = null;
  for (let r = 0, q = 0; r < R.length; r += R5, q += 2) {
    const f = R[r], n = R[r + 1], b = R[r + 2];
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
      top = map.size - 1; list = own.l; l0 = 0; rec[q + 1] = W.put(own.v, 0, map.size); fresh += map.size;
    } else rec[q + 1] = block.get(b);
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
  return { words: W.a.subarray(0, W.n), idx: idx.subarray(0, (o + 3) >> 2), rec, dir, fresh };
}

/** Lays out freshly decoded pieces off the main thread and adds the result to the transfer list. */
export function prepack(parts, move) {
  for (const p of parts) {
    if (!p.cluster.count) continue;
    try {
      const g = layout(p);
      p.geopack = { words: g.words.slice(), idx: g.idx.slice(), rec: g.rec, dir: g.dir, fresh: 0 };
      for (const a of [p.geopack.words, p.geopack.idx, g.rec, g.dir]) move.push(a.buffer);
    } catch { /* the renderer lays it out instead */ }
  }
  return move;
}

/** 32-byte units a layout takes, with two spare words because the shader reads one past the last. */
export const units = (g) => (g.words.length ? Math.ceil((g.words.length + 2) / 8) : 0);
