

export type Bytes = Uint8Array | Uint8ClampedArray;

const one = new Uint8Array(4), oneWord = new Uint32Array(one.buffer);
oneWord[0] = 1;
const LITTLE = one[0] === 1;

export const bytesOf = (d: ArrayBufferView): Uint8Array => new Uint8Array(d.buffer, d.byteOffset, d.byteLength);

function wordsOf(d: ArrayBufferView): Uint32Array | null {
  return LITTLE && !((d.byteOffset | d.byteLength) & 3) ? new Uint32Array(d.buffer, d.byteOffset, d.byteLength >> 2) : null;
}

function texel(r: number, g: number, b: number, a: number) {
  one[0] = r; one[1] = g; one[2] = b; one[3] = a;
  return oneWord[0];
}

export function byteTable(f: (v: number) => number): Uint8Array {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) t[i] = f(i);
  return t;
}
export const COPY = byteTable((v) => v);

export function halfSteps(table: Uint8Array): Uint8Array {
  const h = new Uint8Array(table.length * 2 + 2), last = table.length - 1;
  for (let j = 0; j < h.length; j++) h[j] = table[Math.min(last, (j + 1) >> 1)];
  return h;
}
const halves = new WeakMap<Uint8Array, Uint8Array>();
const halfOf = (t: Uint8Array) => { let h = halves.get(t); if (!h) halves.set(t, (h = halfSteps(t))); return h; };
const RAW = halfSteps(COPY);

export function nearest(src: Bytes, base: number, w: number, h: number, n: number, out: Bytes, opaque: boolean) {
  const s = wordsOf(src), o = wordsOf(out), from = base >> 2, cols = new Int32Array(n);
  for (let x = 0; x < n; x++) cols[x] = Math.floor((x * w) / n);
  if (!s || !o) {
    for (let y = 0; y < n; y++) {
      const row = base + Math.floor((y * h) / n) * w * 4;
      for (let x = 0; x < n; x++) {
        const i = row + cols[x] * 4, q = (y * n + x) * 4;
        out[q] = src[i]; out[q + 1] = src[i + 1]; out[q + 2] = src[i + 2]; out[q + 3] = opaque ? 255 : src[i + 3];
      }
    }
    return;
  }
  const mask = opaque ? 0xff000000 : 0;
  let last = -1;
  for (let y = 0; y < n; y++) {
    const sy = Math.floor((y * h) / n), at = y * n;
    if (sy === last) { o.copyWithin(at, at - n, at); continue; }
    last = sy;
    const row = from + sy * w;
    if (w === n) { if (mask) for (let x = 0; x < n; x++) o[at + x] = s[row + x] | mask; else o.set(s.subarray(row, row + n), at); }
    else for (let x = 0; x < n; x++) o[at + x] = s[row + cols[x]] | mask;
  }
}

export function resample(src: Bytes, w: number, h: number, ch: number, n: number, out: Uint8Array, dec: Float32Array, back: Uint8Array | null, through: Uint8Array) {
  const d = bytesOf(src), table = back ? halfOf(back) : RAW, k = back ? (back.length - 1) * 2 : 2;
  if (w >= n && h >= n) shrink(d, w, h, ch, n, out, dec, through, table, k);
  else grow(d, w, h, ch, n, out, dec, table, k, !back);
}

function shrink(d: Uint8Array, w: number, h: number, ch: number, n: number, out: Uint8Array, dec: Float32Array, through: Uint8Array, table: Uint8Array, k: number) {
  const kx = Math.max(1, Math.floor(w / n)), ky = Math.max(1, Math.floor(h / n)), area = kx * ky, stride = w * ch;
  const cols = new Int32Array(n);
  for (let x = 0; x < n; x++) cols[x] = Math.floor((x * w) / n) * ch;
  if (area === 1) {
    for (let y = 0, o = 0; y < n; y++) {
      const row = Math.floor((y * h) / n) * stride;
      for (let x = 0; x < n; x++, o += 4) { const i = row + cols[x]; out[o] = through[d[i]]; out[o + 1] = through[d[i + 1]]; out[o + 2] = through[d[i + 2]]; }
    }
    return;
  }
  for (let y = 0, o = 0; y < n; y++) {
    const row = Math.floor((y * h) / n) * stride;
    for (let x = 0; x < n; x++, o += 4) {
      let r = 0, g = 0, b = 0;
      for (let a = 0, i = row + cols[x]; a < ky; a++, i += stride) for (let c = 0, j = i; c < kx; c++, j += ch) { r += dec[d[j]]; g += dec[d[j + 1]]; b += dec[d[j + 2]]; }
      out[o] = table[((r / area) * k) | 0]; out[o + 1] = table[((g / area) * k) | 0]; out[o + 2] = table[((b / area) * k) | 0];
    }
  }
}

interface Taps { i0: Int32Array; i1: Int32Array; t: Float64Array }
function taps(size: number, n: number, unit: number): Taps {
  const i0 = new Int32Array(n), i1 = new Int32Array(n), t = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    const f = ((x + 0.5) * size) / n - 0.5 + size, i = Math.floor(f);
    t[x] = f - i; i0[x] = (i % size) * unit; i1[x] = ((i + 1) % size) * unit;
  }
  return { i0, i1, t };
}

function grow(d: Uint8Array, w: number, h: number, ch: number, n: number, out: Uint8Array, dec: Float32Array, table: Uint8Array, k: number, raw: boolean) {
  const X = taps(w, n, ch), Y = taps(h, n, 1);
  const fixed = raw && X.t.every((v) => Number.isInteger(v * 16)) && Y.t.every((v) => Number.isInteger(v * 16));
  let held0 = -1, held1 = -1;
  if (fixed) {
    const U = Int32Array.from(X.t, (v) => v * 16);
    let A = new Int32Array(n * 4), B = new Int32Array(n * 4);
    for (let y = 0; y < n; y++) {
      const r0 = Y.i0[y], r1 = Y.i1[y];
      if (r0 !== held0) { const t = A; A = B; B = t; const was = held1; held1 = held0; held0 = r0; if (was !== r0) widenFixed(d, r0 * w * ch, n, X, U, A); }
      if (r1 !== held1) { held1 = r1; widenFixed(d, r1 * w * ch, n, X, U, B); }
      blendFixed(A, B, Y.t[y] * 16, n, out, y * n * 4);
    }
    return;
  }
  let A = new Float64Array(n * 4), B = new Float64Array(n * 4);
  for (let y = 0; y < n; y++) {
    const r0 = Y.i0[y], r1 = Y.i1[y];
    if (r0 !== held0) { const t = A; A = B; B = t; const was = held1; held1 = held0; held0 = r0; if (was !== r0) widen(d, r0 * w * ch, n, X, dec, A); }
    if (r1 !== held1) { held1 = r1; widen(d, r1 * w * ch, n, X, dec, B); }
    blend(A, B, Y.t[y], n, out, y * n * 4, table, k);
  }
}
function widen(d: Uint8Array, at: number, n: number, X: Taps, dec: Float32Array, l: Float64Array) {
  const { i0, i1, t } = X;
  for (let x = 0, q = 0; x < n; x++, q += 4) {
    const i = at + i0[x], j = at + i1[x], u = t[x], m = 1 - u;
    l[q] = dec[d[i]] * m + dec[d[j]] * u; l[q + 1] = dec[d[i + 1]] * m + dec[d[j + 1]] * u; l[q + 2] = dec[d[i + 2]] * m + dec[d[j + 2]] * u;
  }
}
function blend(T: Float64Array, B: Float64Array, v: number, n: number, out: Uint8Array, o: number, table: Uint8Array, k: number) {
  const m = 1 - v;
  for (let q = 0, e = n * 4; q < e; q += 4, o += 4) {
    out[o] = table[((T[q] * m + B[q] * v) * k) | 0];
    out[o + 1] = table[((T[q + 1] * m + B[q + 1] * v) * k) | 0];
    out[o + 2] = table[((T[q + 2] * m + B[q + 2] * v) * k) | 0];
  }
}
function widenFixed(d: Uint8Array, at: number, n: number, X: Taps, U: Int32Array, l: Int32Array) {
  const { i0, i1 } = X;
  for (let x = 0, q = 0; x < n; x++, q += 4) {
    const i = at + i0[x], j = at + i1[x], u = U[x], m = 16 - u;
    l[q] = d[i] * m + d[j] * u; l[q + 1] = d[i + 1] * m + d[j + 1] * u; l[q + 2] = d[i + 2] * m + d[j + 2] * u;
  }
}
function blendFixed(T: Int32Array, B: Int32Array, v: number, n: number, out: Uint8Array, o: number) {
  const m = 16 - v;
  for (let q = 0, e = n * 4; q < e; q += 4, o += 4) {
    out[o] = (T[q] * m + B[q] * v + 128) >> 8; out[o + 1] = (T[q + 1] * m + B[q + 1] * v + 128) >> 8; out[o + 2] = (T[q + 2] * m + B[q + 2] * v + 128) >> 8;
  }
}

export type Chan = [src: Bytes, from: number, map: Uint8Array] | number;
const shifted = (m: Uint8Array, by: number) => { const t = new Int32Array(256); for (let i = 0; i < 256; i++) t[i] = m[i] << by; return t; };
const fill = (v: number) => new Uint8Array(256).fill(byteOf(v));
const byteOf = (v: number) => { one[0] = v; return one[0]; };

export function compose(out: Uint8Array, at: number, px: number, ...ch: [Chan, Chan, Chan, Chan]) {
  const view = new Uint8Array(out.buffer, out.byteOffset + at, px), w = wordsOf(view);
  const any = ch.find((c): c is Exclude<Chan, number> => typeof c !== 'number')?.[0];
  if (!any) {
    const [r, g, b, a] = ch as number[];
    if (w) w.fill(texel(r, g, b, a)); else for (let k = 0; k < px; k += 4) { view[k] = r; view[k + 1] = g; view[k + 2] = b; view[k + 3] = a; }
    return;
  }
  const z = bytesOf(any);
  const [[a, fa, ma], [b, fb, mb], [c, fc, mc], [d, fd, md]] = ch.map((q): [Uint8Array, number, Uint8Array] => (typeof q === 'number' ? [z, 0, fill(q)] : [bytesOf(q[0]), q[1], q[2]]));
  if (!w) { for (let k = 0; k < px; k += 4) { view[k] = ma[a[k + fa]]; view[k + 1] = mb[b[k + fb]]; view[k + 2] = mc[c[k + fc]]; view[k + 3] = md[d[k + fd]]; } return; }
  const C = shifted(mc, 16), D = shifted(md, 24);
  const lead = ma === COPY && mb === COPY && !fa && fb === 1 && typeof ch[0] !== 'number' && typeof ch[1] !== 'number' && ch[0][0] === ch[1][0] ? wordsOf(a) : null;
  if (lead) { for (let i = 0, k = 0; k < px; i++, k += 4) w[i] = (lead[i] & 0xffff) | C[c[k + fc]] | D[d[k + fd]]; return; }
  const A = shifted(ma, 0), B = shifted(mb, 8);
  for (let i = 0, k = 0; k < px; i++, k += 4) w[i] = A[a[k + fa]] | B[b[k + fb]] | C[c[k + fc]] | D[d[k + fd]];
}

export function composeColour(out: Uint8Array, at: number, px: number, src: Bytes, alpha: Chan) {
  const s = wordsOf(src), w = wordsOf(new Uint8Array(out.buffer, out.byteOffset + at, px));
  if (!s || !w) { compose(out, at, px, [src, 0, COPY], [src, 1, COPY], [src, 2, COPY], alpha); return; }
  const n = px >> 2;
  if (typeof alpha === 'number') { const a = byteOf(alpha) << 24; for (let i = 0; i < n; i++) w[i] = (s[i] & 0xffffff) | a; return; }
  const d = bytesOf(alpha[0]), f = alpha[1], m = shifted(alpha[2], 24);
  for (let i = 0; i < n; i++) w[i] = (s[i] & 0xffffff) | m[d[(i << 2) + f]];
}

export function composeAlpha(out: Uint8Array, at: number, px: number, alpha: Chan) {
  const end = at + px;
  if (typeof alpha === 'number') { const a = byteOf(alpha); for (let o = at + 3; o < end; o += 4) out[o] = a; return; }
  const d = bytesOf(alpha[0]), m = alpha[2];
  for (let o = at + 3, i = alpha[1]; o < end; o += 4, i += 4) out[o] = m[d[i]];
}

export function curve(f: (x: number) => number, top: number, n = 65536) {
  const scale = n / top, table = new Int16Array(n + 2), lo = new Uint8Array(n + 3), hi = new Uint8Array(n + 3);
  for (let i = 0; i <= n + 2; i++) { lo[i] = f(Math.max(0, (i - 0.02) / scale)); hi[i] = f((i + 0.02) / scale); }
  for (let i = 0; i <= n + 1; i++) table[i] = lo[i] === hi[i + 1] ? lo[i] : -1;
  return { scale, table };
}

export const weighed = (lut: ArrayLike<number>, r: number, g: number, b: number): [Float64Array, Float64Array, Float64Array] =>
  [Float64Array.from(lut, (v) => v * r), Float64Array.from(lut, (v) => v * g), Float64Array.from(lut, (v) => v * b)];
