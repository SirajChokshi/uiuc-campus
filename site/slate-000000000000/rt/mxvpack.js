// Tighter lossless packing of one cluster's vertices, in the block layout of geopack-codec.js: 16 header words
// (8 descriptors, then 8 bases), a bit stream with a fixed number of bits per vertex, then palettes.
// mxvpack-wgsl.js holds the matching shader.
//
// Descriptor: bits 0-7 offset in the vertex, 8-13 width, 30-31 mode. The stride rides in bits 21-29 of descriptor 0.
//   0 plain:   value = base + (bits << shift), shift in bits 16-20
//   2 palette: value = block[base + bits]
// Float fields (0, 1, 2, 4, 5) also have
//   1 grid:    value = (low + bits) * step. The grid word `base` holds `low` in 24 signed bits and the step's exponent above.
//   3 grid palette: the grid word lies at block[base & 0xffff], followed by entries of (base >> 16) & 31 bits.
// Field 3 also has
//   1 halves:  two signed 16-bit offsets from `base`, the low one bits 14-18 wide, both shifted left by bits 19-22.
// Field 6 also has
//   1 lanes:   four byte offsets from `base`, their widths in bits 14-29.
//   3 split:   low bits index 24-bit colours at block[base & 0xffff]; the high bits (width in 14-17) add to alpha in `base`.

export const HEAD = 16;
export const NEW = 0x40000000, PAL = 0x80000000, BOTH = 0xc0000000;
const FLOAT = [true, true, true, false, true, true, false, false];

const width = (x) => 32 - Math.clz32(x);
const low = (x) => (x ? 31 - Math.clz32(x & -x) : 0);
const words = (bits) => (bits + 31) >> 5;

const N = 1024;
const col = new Uint32Array(N), colf = new Float32Array(col.buffer), alt = new Uint32Array(N);
const codes = new Uint32Array(8 * N), pick2 = new Uint16Array(N);
const keys = new Uint32Array(2048), slot = new Uint32Array(2048);
const desc = new Uint32Array(8), bases = new Uint32Array(8);
const pal = new Uint32Array(8 * N), pal2 = new Uint32Array(N), palN = new Int32Array(8), palW = new Int32Array(8), palHead = new Uint32Array(8);
const fu = new Float32Array(1), uu = new Uint32Array(fu.buffer);
let gen = 0, bits = 0;
const POW = Float64Array.from({ length: 256 }, (_, i) => 2 ** (i - 128));

/** Distinct values of `a` into `T` from `t`, their indices into `c`. Returns the count, or 0 past `most`. */
function distinct(a, n, most, T, t, c, o) {
  if (most < 2) return 0;
  if ((gen += 1024) > 0xfffff000) { slot.fill(0); gen = 1024; }
  const g = gen;
  let k = 0, last = (a[0] ^ 1) >>> 0, at = 0;
  for (let i = 0; i < n; i++) {
    const v = a[i];
    if (v !== last) {
      let h = Math.imul(v, 0x9e3779b1) >>> 21;
      for (;;) {
        const e = slot[h];
        if (e < g) {
          if (k === most) return 0;
          keys[h] = v; slot[h] = g + k; T[t + k] = v; at = k++; break;
        }
        if (keys[h] === v) { at = e - g; break; }
        h = (h + 1) & 2047;
      }
      last = v;
    }
    c[o + i] = at;
  }
  return k;
}

/** Most palette entries of `each` bits that can beat `cost` bits. */
const afford = (cost, each, n) => Math.min(n - 1, 511, Math.floor((cost - 2 * n) / each));

function put(out, o, b, v, w) {
  const j = o + (b >>> 5), s = b & 31;
  out[j] |= v << s;
  if (s + w > 32) out[j + 1] |= v >>> (32 - s);
}

function get(buf, o, b, w) {
  const j = o + (b >>> 5), s = b & 31;
  const x = (buf[j] >>> s) | (s ? buf[j + 1] << (32 - s) : 0);
  return (w < 32 ? x & ((1 << w) - 1) : x) >>> 0;
}

const NONE = 999;
let gLo = 0, gHi = 0;
/** Exponent of the coarsest binary grid that holds the column exactly; `gLo` and `gHi` bound the column on it. */
function gridOf(n, U, o) {
  let e = NONE, lo = colf[0], hi = lo;
  for (let i = 0; i < n; i++) {
    const v = U[o + i], m = v & 0x7fffffff;
    if (m === 0) { if (v !== 0) return NONE; }
    else {
      const x = m >>> 23;
      if (x === 0 || x === 255) return NONE;
      const l = m | 0x800000, g = x - 119 - Math.clz32(l & -l);
      if (g < e) e = g;
    }
    uu[0] = v; const f = fu[0];
    if (f < lo) lo = f; else if (f > hi) hi = f;
  }
  if (e < -60 || e > 60) return NONE;
  const inv = POW[128 - e];
  gLo = lo * inv; gHi = hi * inv;
  if (gLo < -8388608 || gHi > 8388607) return NONE;
  return e;
}

function set(f, w, d, base, pn = 0, pw = 32, head = 0) {
  desc[f] = bits | (w << 8) | d; bases[f] = base; palN[f] = pn; palW[f] = pw; palHead[f] = head;
  bits += w;
}

/** Tries a palette of whole words. */
function whole(f, n, cost) {
  const k = distinct(col, n, afford(cost, 32, n), pal, f * N, codes, f * N);
  if (!k || width(k - 1) * n + 32 * k >= cost) return false;
  set(f, width(k - 1), PAL, 0, k);
  return true;
}

function floatField(f, n, w) {
  const c = f * N, all = distinct(col, n, afford(w * n, 1, n), pal, c, codes, c);
  const e = all ? gridOf(all, pal, c) : gridOf(n, col, 0);
  if (e === NONE) {
    if (!all || all > afford(w * n, 32, n) || width(all - 1) * n + 32 * all >= w * n) return false;
    set(f, width(all - 1), PAL, 0, all);
    return true;
  }
  const a = gLo, gw = width(gHi - a), g = ((a & 0xffffff) | ((e + 127) << 24)) >>> 0, inv = POW[128 - e];
  const cost = Math.min(gw, w) * n;
  const k = all && all <= afford(cost - 32, gw, n) ? all : 0;
  if (k && width(k - 1) * n + 32 * (1 + words(k * gw)) < cost) {
    for (let i = 0; i < k; i++) { uu[0] = pal[c + i]; pal[c + i] = fu[0] * inv - a; }
    set(f, width(k - 1), BOTH, gw << 16, k, gw, g);
    return true;
  }
  if (gw >= w) return false;
  if (all) { for (let i = 0; i < all; i++) { uu[0] = pal[c + i]; pal[c + i] = fu[0] * inv - a; } for (let i = c; i < c + n; i++) codes[i] = pal[codes[i] + c]; }
  else for (let i = 0; i < n; i++) codes[c + i] = colf[i] * inv - a;
  set(f, gw, NEW, g);
  return true;
}

function halves(n, w) {
  const f = 3, c = f * N, flip = 0x80008000;
  let o = 0;
  for (let i = 0; i < n; i++) o |= col[i];
  const s = low((o | (o >>> 16)) & 0xffff);
  let x0 = 65536, x1 = 0, y0 = 65536, y1 = 0;
  for (let i = 0; i < n; i++) {
    const v = col[i] ^ flip, x = (v & 0xffff) >>> s, y = v >>> (16 + s);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const wx = width(x1 - x0), lw = wx + width(y1 - y0);
  if (whole(f, n, Math.min(w, lw) * n)) return true;
  if (lw >= w) return false;
  for (let i = 0; i < n; i++) { const v = col[i] ^ flip; codes[c + i] = (((v & 0xffff) >>> s) - x0) | (((v >>> (16 + s)) - y0) << wx); }
  set(f, lw, NEW | (wx << 14) | (s << 19), ((x0 << s) | (y0 << (16 + s))) ^ flip);
  return true;
}

function colours(n, w) {
  const f = 6, c = f * N;
  let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0, a0 = 255, a1 = 0;
  for (let i = 0; i < n; i++) {
    const v = col[i], r = v & 255, g = (v >>> 8) & 255, b = (v >>> 16) & 255, a = v >>> 24;
    if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g;
    if (b < b0) b0 = b; if (b > b1) b1 = b; if (a < a0) a0 = a; if (a > a1) a1 = a;
    alt[i] = v & 0xffffff;
  }
  const wr = width(r1 - r0), wg = width(g1 - g0), wb = width(b1 - b0), wa = width(a1 - a0), lw = wr + wg + wb + wa;
  let cost = Math.min(w, lw) * n, k = distinct(col, n, afford(cost, 32, n), pal, c, codes, c);
  if (k && width(k - 1) * n + 32 * k < cost) cost = width(k - 1) * n + 32 * k; else k = 0;
  if (wa && wr + wg + wb) {
    const k2 = distinct(alt, n, afford(cost - wa * n, 24, n), pal2, 0, pick2, 0), iw = width(k2 - 1);
    if (k2 && (iw + wa) * n + 32 * words(k2 * 24) < cost) {
      for (let i = 0; i < k2; i++) pal[c + i] = pal2[i];
      for (let i = 0; i < n; i++) codes[c + i] = pick2[i] | (((col[i] >>> 24) - a0) << iw);
      set(f, iw + wa, BOTH | (wa << 14), a0 << 24, k2, 24);
      return true;
    }
  }
  if (k) { set(f, width(k - 1), PAL, 0, k); return true; }
  if (lw >= w) return false;
  const sb = wr + wg, sa = sb + wb;
  for (let i = 0; i < n; i++) { const v = col[i]; codes[c + i] = ((v & 255) - r0) | ((((v >>> 8) & 255) - g0) << wr) | ((((v >>> 16) & 255) - b0) << sb) | (((v >>> 24) - a0) << sa); }
  set(f, lw, NEW | (wr << 14) | (wg << 18) | (wb << 22) | (wa << 26), r0 | (g0 << 8) | (b0 << 16) | (a0 << 24));
  return true;
}

/** Most words a block of `n` vertices can take. */
export const room = (n) => HEAD + n * 8 + 16;

function field(src, first, n, f) {
  const v0 = src[first * 8 + f];
  let lo = v0, hi = v0, diff = 0;
  col[0] = v0;
  for (let i = 1, p = first * 8 + 8 + f; i < n; i++, p += 8) {
    const v = (col[i] = src[p]);
    if (v < lo) lo = v; else if (v > hi) hi = v;
    diff |= v ^ v0;
  }
  if (diff === 0) { set(f, 0, 0, v0); return; }
  let sh = low(diff), w = width((hi - lo) >>> sh), base = lo;
  if (w === 32) { base = 0; sh = 0; }
  if (FLOAT[f] ? floatField(f, n, w) : f === 6 ? colours(n, w) : f === 3 ? halves(n, w) : whole(f, n, w * n)) return;
  for (let i = 0, c = f * N; i < n; i++) codes[c + i] = (col[i] - base) >>> sh;
  set(f, w, sh << 16, base);
}

function emit(out, o, off, w, c, n) {
  for (let i = 0, b = off; i < n; i++, b += bits) {
    const v = codes[c + i], j = o + (b >>> 5), s = b & 31;
    out[j] |= v << s;
    if (s + w > 32) out[j + 1] |= v >>> (32 - s);
  }
}

/** Packs vertices [first, first + n) of `src` at word `at` of `out`, which must be zero there. Returns words used. */
export function packBlock(src, first, n, out, at) {
  bits = 0;
  for (let f = 0; f < 8; f++) field(src, first, n, f);
  const o = at + HEAD;
  let end = o + words(bits * n);
  for (let f = 0; f < 8; f++) {
    const D = desc[f], off = D & 255, w = (D >>> 8) & 63, c = f * N, k = palN[f];
    out[at + f] = D;
    out[at + 8 + f] = k ? bases[f] | (end - at) : bases[f];
    if (w) emit(out, o, off, w, c, n);
    if (!k) continue;
    if (FLOAT[f] && D & NEW) out[end++] = palHead[f];
    const pw = palW[f];
    if (pw === 32) for (let i = 0; i < k; i++) out[end + i] = pal[c + i];
    else for (let i = 0; i < k; i++) put(out, end, i * pw, pal[c + i], pw);
    end += words(k * pw);
  }
  out[at] |= bits << 21;
  return end - at;
}

const ungrid = (g, x) => { fu[0] = (((g << 8) >> 8) + x) * POW[(g >>> 24) + 1]; return uu[0]; };

/** Field `f` of vertex `i` of the block at `at`, as the shader reads it. */
export function unpackField(buf, at, i, f) {
  const D = buf[at + f], base = buf[at + 8 + f], w = (D >>> 8) & 63, mode = D >>> 30;
  const x = get(buf, at + HEAD, i * ((buf[at] >>> 21) & 511) + (D & 255), w);
  if (mode === 0) return (base + (x << ((D >>> 16) & 31))) >>> 0;
  if (mode === 2) return buf[at + base + x];
  if (FLOAT[f]) {
    if (mode === 1) return ungrid(base, x);
    const p = at + (base & 0xffff), pw = (base >>> 16) & 31;
    return ungrid(buf[p], get(buf, p + 1, x * pw, pw));
  }
  if (f === 6) {
    if (mode === 3) { const iw = w - ((D >>> 14) & 15); return (get(buf, at + (base & 0xffff), (x & ((1 << iw) - 1)) * 24, 24) | (((base >>> 24) + (x >>> iw)) << 24)) >>> 0; }
    let v = base, s = 0;
    for (let k = 0; k < 4; k++) { const l = (D >>> (14 + 4 * k)) & 15; v += ((x >>> s) & ((1 << l) - 1)) * 2 ** (8 * k); s += l; }
    return v >>> 0;
  }
  const wx = (D >>> 14) & 31, sh = (D >>> 19) & 15;
  return ((((base & 0xffff) + ((x & ((1 << wx) - 1)) << sh)) & 0xffff) | (((base >>> 16) + ((x >>> wx) << sh)) << 16)) >>> 0;
}

/** The eight words of vertex `i` of the block at `at`. */
export function unpackVertex(buf, at, i, out = new Uint32Array(8)) {
  for (let f = 0; f < 8; f++) out[f] = unpackField(buf, at, i, f);
  return out;
}

/** Whether `buf` holds the first `n` vertices of the block at `at` and the palettes their first `fields` fields use. */
export function holds(buf, at, n, fields = 8) {
  if (at + HEAD > buf.length) return false;
  const stride = (buf[at] >>> 21) & 511;
  if (at + HEAD + words(stride * n) > buf.length) return false;
  for (let f = 0; f < fields; f++) {
    const D = buf[at + f], base = buf[at + 8 + f];
    if (!(D & PAL)) continue;
    const w = (D >>> 8) & 63, iw = D & NEW && f === 6 ? w - ((D >>> 14) & 15) : w, mask = (1 << iw) - 1;
    let top = 0;
    for (let i = 0; i < n; i++) top = Math.max(top, get(buf, at + HEAD, i * stride + (D & 255), w) & mask);
    const end = !(D & NEW) ? base + top + 1 : (base & 0xffff) + (f === 6 ? words((top + 1) * 24) : 1 + words((top + 1) * ((base >>> 16) & 31)));
    if (at + end > buf.length) return false;
  }
  return true;
}

/** Positions of the first `n` vertices of the block at `at`, written from word `o` of `out`. False when `buf` lacks them. */
export function unpackVertexPositions(buf, at, n, out, o = 0) {
  if (!holds(buf, at, n, 3)) return false;
  for (let i = 0; i < n; i++) for (let f = 0; f < 3; f++) out[o + i * 3 + f] = unpackField(buf, at, i, f);
  return true;
}

const seen = new Int16Array(2048), mark = new Uint32Array(2048);
let turn = 0;
/** Vertices left by the last `weld`, and where each source vertex went. */
export const welded = new Uint32Array(N * 8), weldMap = new Uint16Array(N);

/** Gathers the distinct vertices among [first, first + n) of `src` in order of first use. Returns how many. */
export function weld(src, first, n) {
  if (++turn === 0xffffffff) { mark.fill(0); turn = 1; }
  const g = turn;
  let k = 0;
  for (let i = 0, s = first * 8; i < n; i++, s += 8) {
    const x = src[s], y = src[s + 1], z = src[s + 2];
    let h = Math.imul(Math.imul(x ^ Math.imul(y, 0x85ebca6b), 0x9e3779b1) ^ z ^ src[s + 3], 0x9e3779b1) >>> 21;
    for (;;) {
      if (mark[h] !== g) {
        mark[h] = g; seen[h] = i;
        if (k !== i) for (let j = 0; j < 8; j++) welded[k * 8 + j] = src[s + j];
        weldMap[i] = k++; break;
      }
      const o = (first + seen[h]) * 8;
      if (src[o] === x && src[o + 1] === y && src[o + 2] === z) {
        let j = 3;
        while (j < 8 && src[o + j] === src[s + j]) j++;
        if (j === 8) {
          if (k === i) welded.set(src.subarray(first * 8, s));
          weldMap[i] = weldMap[seen[h]]; break;
        }
      }
      h = (h + 1) & 2047;
    }
  }
  return k;
}

/** Share of the vertex memory of the earlier packing that this one takes, on the cautious side. */
export const SHARE = 0.8;

let counted = 0;
/** One block in this many is measured against the earlier packing. */
export const EVERY = 8;
/**
 * Words the earlier packing would have taken beyond `used` for this block, scaled up from the blocks measured.
 * That packing knew plain offsets, and palettes of whole words for fields 3, 6 and 7.
 */
export function saved(src, first, n, used) {
  if (counted++ % EVERY) return 0;
  let b = 0, p = 0;
  for (let f = 0; f < 8; f++) {
    const v0 = src[first * 8 + f];
    let lo = v0, hi = v0, diff = 0;
    for (let i = 0, s = first * 8 + f; i < n; i++, s += 8) {
      const v = (col[i] = src[s]);
      if (v < lo) lo = v; else if (v > hi) hi = v;
      diff |= v ^ v0;
    }
    let w = width((hi - lo) >>> low(diff));
    if (w && (f === 3 || f > 5)) {
      const k = distinct(col, n, Math.min(255, Math.floor((w * n) / 32)), pal, 0, codes, 0);
      if (k && width(k - 1) * n + 32 * k < w * n) { w = width(k - 1); p += k; }
    }
    b += w;
  }
  return (HEAD + words(b * n) + p - used) * EVERY;
}
