import { encodeBC7, type Mip } from './bc7.ts';
import { decodeAid } from './slim/encoder-bc7.ts';

const WEIGHTS = [Int32Array.from([0, 21, 43, 64]), Int32Array.from([0, 9, 18, 27, 37, 46, 55, 64]), Int32Array.from([0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64])];

let S: Uint8Array = new Uint8Array(0), O = 0;
const get = (at: number, n: number) => {
  const i = O + (at >> 3), v = S[i] | (S[i + 1] << 8) | (S[i + 2] << 16);
  return (v >> (at & 7)) & ((1 << n) - 1);
};
const set = (d: Uint8Array, o: number, at: number, n: number, v: number) => {
  const i = o + (at >> 3), s = at & 7, m = ((1 << n) - 1) << s, w = v << s;
  d[i] = (d[i] & ~m) | w;
  if (s + n > 8) d[i + 1] = (d[i + 1] & ~(m >> 8)) | (w >> 8);
};

const A = new Int32Array(4), B = new Int32Array(4), IC = new Uint8Array(16), IA = new Uint8Array(16);
let rot = 0, cb = 4, ab = 4, cat = 65, aat = 65, mode = 6;
const up = (v: number, n: number) => ((v << (8 - n)) | (v >> (2 * n - 8))) & 255;

function indices(I: Uint8Array, at: number, n: number) {
  I[0] = get(at, n - 1);
  for (let i = 1; i < 16; i++) I[i] = get(at - 1 + i * n, n);
}

function parse() {
  const h = S[O];
  if (h & 64 && !(h & 63)) {
    mode = 6; rot = 0; cb = ab = 4; cat = aat = 65;
    const pa = get(63, 1), pb = get(64, 1);
    for (let c = 0; c < 4; c++) { A[c] = (get(7 + c * 14, 7) << 1) | pa; B[c] = (get(14 + c * 14, 7) << 1) | pb; }
    indices(IC, 65, 4); IA.set(IC);
    return true;
  }
  let at: number, eb: number, fb: number, swap = 0;
  if (h & 32 && !(h & 31)) { mode = 5; rot = get(6, 2); at = 8; eb = 7; fb = 8; cat = 66; cb = 2; aat = 97; ab = 2; }
  else if (h & 16 && !(h & 15)) { mode = 4; rot = get(5, 2); swap = get(7, 1); at = 8; eb = 5; fb = 6; cat = swap ? 81 : 50; cb = swap ? 3 : 2; aat = swap ? 50 : 81; ab = swap ? 2 : 3; }
  else return false;
  for (let c = 0; c < 3; c++, at += 2 * eb) { A[c] = up(get(at, eb), eb); B[c] = up(get(at + eb, eb), eb); }
  A[3] = up(get(at, fb), fb); B[3] = up(get(at + fb, fb), fb);
  indices(IC, cat, cb); indices(IA, aat, ab);
  return true;
}

const cell = new Uint8Array(64);
function fill() {
  const WC = WEIGHTS[cb - 2], WA = WEIGHTS[ab - 2], r = rot - 1;
  for (let i = 0; i < 16; i++) {
    const o = i * 4, wc = WC[IC[i]], wa = WA[IA[i]];
    cell[o] = ((64 - wc) * A[0] + wc * B[0] + 32) >> 6;
    cell[o + 1] = ((64 - wc) * A[1] + wc * B[1] + 32) >> 6;
    cell[o + 2] = ((64 - wc) * A[2] + wc * B[2] + 32) >> 6;
    cell[o + 3] = ((64 - wa) * A[3] + wa * B[3] + 32) >> 6;
    if (r >= 0) { const t = cell[o + r]; cell[o + r] = cell[o + 3]; cell[o + 3] = t; }
  }
}

export function decodeBC7(src: Uint8Array, w: number, h: number): Uint8Array {
  const fast = decodeAid(src, w, h);
  if (fast) return fast;
  const out = new Uint8Array(w * h * 4);
  S = src; O = 0;
  for (let by = 0; by < h; by += 4) for (let bx = 0; bx < w; bx += 4, O += 16) {
    if (parse()) fill(); else cell.fill(128);
    const across = Math.min(4, w - bx) * 4;
    for (let y = 0; y < 4 && by + y < h; y++) out.set(across === 16 ? cell.subarray(y * 16, y * 16 + 16) : cell.subarray(y * 16, y * 16 + across), ((by + y) * w + bx) * 4);
  }
  S = new Uint8Array(0);
  return out;
}

const turned = new Uint8Array(16);
function reorder(d: Uint8Array, o: number, I: Uint8Array, at: number, bits: number, ends: number, eb: number, n: number) {
  for (let i = 0; i < 16; i++) turned[i] = I[(3 - (i >> 2)) * 4 + (i & 3)];
  let m = 0;
  if (turned[0] >> (bits - 1)) {
    m = (1 << bits) - 1;
    for (let c = 0; c < n; c++) {
      const p = ends + c * 2 * eb, a = get(p, eb), b = get(p + eb, eb);
      set(d, o, p, eb, b); set(d, o, p + eb, eb, a);
    }
    if (mode === 6) { set(d, o, 63, 1, get(64, 1)); set(d, o, 64, 1, get(63, 1)); }
  }
  set(d, o, at, bits - 1, turned[0] ^ m);
  for (let i = 1; i < 16; i++) set(d, o, at - 1 + i * bits, bits, turned[i] ^ m);
}

export function flipBC7({ data, width: w, height: h }: Mip): Mip {
  if (h === 1) return { data, width: w, height: h };
  if (h & 3) {
    const px = decodeBC7(data, w, h), row = w * 4, f = new Uint8Array(px.length);
    for (let y = 0; y < h; y++) f.set(px.subarray(y * row, (y + 1) * row), (h - 1 - y) * row);
    return { data: encodeBC7(f, w, h), width: w, height: h };
  }
  const out = new Uint8Array(data.length), across = (w + 3) >> 2, down = h >> 2;
  S = data;
  for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) {
    O = (y * across + x) * 16;
    const o = ((down - 1 - y) * across + x) * 16;
    out.set(data.subarray(O, O + 16), o);
    if (!parse()) continue;
    if (mode === 6) reorder(out, o, IC, 65, 4, 7, 7, 4);
    else {
      const eb = mode === 5 ? 7 : 5;
      reorder(out, o, IC, cat, cb, 8, eb, 3);
      reorder(out, o, IA, aat, ab, 8 + 6 * eb, mode === 5 ? 8 : 6, 1);
    }
  }
  S = new Uint8Array(0);
  return { data: out, width: w, height: h };
}
