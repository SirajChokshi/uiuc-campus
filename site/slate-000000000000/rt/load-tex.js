// Mip chains and block compression for one square texture, built inside a decode worker.
// The default choice follows today's game: BC7 where the worst channel read keeps 36 dB, plain RGBA8 otherwise.
import { ENC, AID } from './load-bc7.js';
import { encodeBlocks } from './gl-blocks.js';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const RAW = Float32Array.from({ length: 256 }, (_, i) => i / 255);
const SRGB = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const PLAIN = Uint8Array.from({ length: 4097 }, (_, i) => Math.round((i / 4096) * 255));

export const FAITHFUL = 36;
const FORMAT = { rgba: 'rgba8unorm', bc7: 'bc7-rgba-unorm' };
const levelBytes = (e, f) => (f === 'rgba' ? e * e * 4 : Math.max(1, e >> 2) ** 2 * 16);
function layout(edge, f) {
  const offs = [0];
  for (let e = edge; e >= 1; e >>= 1) offs.push(offs[offs.length - 1] + levelBytes(e, f));
  const buf = new ArrayBuffer(offs[offs.length - 1]);
  return { format: FORMAT[f], buf, offs, view: (l) => new Uint8Array(buf, offs[l], offs[l + 1] - offs[l]) };
}

const STRIP = 1 << 19;
function kernel(code) {
  const bytes = Uint8Array.from(atob(code), (c) => c.charCodeAt(0));
  const x = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
  const base = x.heap(), to = base + STRIP;
  const need = to + STRIP - x.memory.buffer.byteLength;
  if (need > 0) x.memory.grow(Math.ceil(need / 65536));
  return { x, base, to, mem: new Uint8Array(x.memory.buffer) };
}
let enc, aid;
function kernels() {
  if (aid !== undefined) return;
  try {
    enc = kernel(ENC); aid = kernel(AID);
    new Float64Array(aid.x.memory.buffer, aid.x.lin(), 256).set(LIN);
    new Uint8Array(aid.x.memory.buffer, aid.x.enc(), 4097).set(SRGB);
  } catch { enc = aid = null; }
}
export const canEncode = () => { kernels(); return !!enc; };

/** Runs f over strips of `step` input rows, each step giving `per` bytes. */
function strips(k, src, line, rows, step, per, out, f) {
  const band = Math.min(rows, Math.max(step, Math.floor(STRIP / Math.max(line, per / step) / step) * step));
  for (let y = 0, o = 0; y < rows; y += band) {
    const n = Math.min(band, rows - y), len = Math.min(Math.ceil(n / step) * per, out.length - o);
    k.mem.set(src.subarray(y * line, (y + n) * line), k.base);
    f(k.base, n, k.to);
    out.set(k.mem.subarray(k.to, k.to + len), o);
    o += len;
  }
  return out;
}
export function encodeBC7(d, w, h, apart, out) {
  kernels();
  const per = Math.max(1, w >> 2) * 16;
  return strips(enc, d, w * 4, h, 4, per, out ?? new Uint8Array(per * Math.ceil(h / 4)), (a, n, o) => enc.x.encode(apart ? 1 : 0, a, w, n, o));
}
export function decodeBC7(b, w, h = w) {
  kernels();
  return strips(aid, b, (w >> 2) * 16, h >> 2, 1, w * 16, new Uint8Array(w * h * 4), (a, n, o) => aid.x.decode(a, w, n * 4, o));
}

/** Fidelity in dB of the worst channel in `mask`. With `covered`, colour counts as far as alpha shows it. */
export function fidelity(want, got, mask, covered) {
  let r = 0, g = 0, b = 0, a = 0, e;
  for (let i = 0; i < want.length; i += 4) {
    const k = covered ? want[i + 3] / 255 : 1;
    e = (want[i] - got[i]) * k; r += e * e;
    e = (want[i + 1] - got[i + 1]) * k; g += e * e;
    e = (want[i + 2] - got[i + 2]) * k; b += e * e;
    e = want[i + 3] - got[i + 3]; a += e * e;
  }
  const worst = Math.max(mask & 1 ? r : 0, mask & 2 ? g : 0, mask & 4 ? b : 0, mask & 8 ? a : 0) / Math.max(1, want.length / 4);
  return worst > 0 ? 10 * Math.log10(65025 / worst) : 99;
}
/** Fidelity of BC7 on strips from across the image, an eighth of its rows. */
function trial(d, e, apart, mask, covered) {
  const n = 8, rows = e >> 6, s = new Uint8Array(n * rows * e * 4);
  for (let k = 0; k < n; k++) {
    const y = Math.floor(((k + 0.5) / n) * (e - rows + 1)) & ~3;
    s.set(d.subarray(y * e * 4, (y + rows) * e * 4), k * rows * e * 4);
  }
  return fidelity(s, decodeBC7(encodeBC7(s, e, n * rows, apart), e, n * rows), mask, covered);
}

/** Half-size level. With `cover`, colour is weighted by alpha so clear texels leave no fringe. */
function halve(d, e, srgb, cover, out) {
  const h = e >> 1;
  if (!cover && aid) return strips(aid, d, e * 4, e, 2, h * 4, out, (a, n, o) => aid.x.halve(a, e, n, srgb ? 1 : 0, o));
  const L = srgb ? LIN : RAW, E = srgb ? SRGB : PLAIN, row = e * 4;
  for (let y = 0, o = 0; y < h; y++) for (let x = 0, i = y * 2 * row; x < h; x++, i += 8, o += 4) {
    const j = i + row, a0 = d[i + 3], a1 = d[i + 7], a2 = d[j + 3], a3 = d[j + 7], a = a0 + a1 + a2 + a3;
    if (cover && a) {
      const s = 4096 / a;
      for (let c = 0; c < 3; c++) out[o + c] = E[((L[d[i + c]] * a0 + L[d[i + 4 + c]] * a1 + L[d[j + c]] * a2 + L[d[j + 4 + c]] * a3) * s + 0.5) | 0];
    } else if (srgb) for (let c = 0; c < 3; c++) out[o + c] = E[((L[d[i + c]] + L[d[i + 4 + c]] + L[d[j + c]] + L[d[j + 4 + c]]) * 1024 + 0.5) | 0];
    else for (let c = 0; c < 3; c++) out[o + c] = (d[i + c] + d[i + 4 + c] + d[j + c] + d[j + 4 + c] + 2) >> 2;
    out[o + 3] = (a + 2) >> 2;
  }
  return out;
}

/** Fills clear texels from the coarser level, which a canvas leaves black. */
function bleed(L, e) {
  const top = L[L.length - 1];
  if (!top[3]) {
    const d = L[0]; let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < d.length; i += 4) { const c = d[i + 3]; r += d[i] * c; g += d[i + 1] * c; b += d[i + 2] * c; a += c; }
    if (a) { top[0] = r / a; top[1] = g / a; top[2] = b / a; }
  }
  for (let l = L.length - 2; l >= 0; l--) {
    const d = L[l], up = L[l + 1], w = e >> l, hw = w >> 1;
    for (let y = 0, o = 0; y < w; y++) for (let x = 0; x < w; x++, o += 4) if (!d[o + 3]) {
      const q = ((y >> 1) * hw + (x >> 1)) * 4; d[o] = up[q]; d[o + 1] = up[q + 1]; d[o + 2] = up[q + 2];
    }
  }
}

const hist = new Int32Array(256), BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Keeps the share of texels passing the cutout test, so foliage holds its density with distance. */
function keepCoverage(d, w, edge, want) {
  hist.fill(0);
  for (let i = 3; i < d.length; i += 4) hist[d[i]]++;
  const goal = want * (d.length >> 2);
  let at = 255, n = 0;
  while (at > 0 && n + hist[at] < goal) n += hist[at--];
  const lo = Math.max(1, Math.ceil(edge / 3)), hi = Math.min(254, edge * 2);
  at = at > hi ? hi + 1 : Math.max(at, lo);
  n = 0; for (let a = at + 1; a < 256; a++) n += hist[a];
  const part = hist[at] ? (goal - n) / hist[at] : 0, k = edge / at;
  for (let i = 0, o = 3; o < d.length; i++, o += 4) {
    const a = d[o]; if (!a) continue;
    const pass = a > at || (a === at && (at > hi || (BAYER[((i % w) & 3) + ((((i / w) | 0) & 3) << 2)] + 0.5) / 16 < part));
    d[o] = pass ? Math.min(255, Math.max(edge, (a * k + 0.5) | 0)) : Math.max(1, Math.min(edge - 1, (a * k) | 0));
  }
}

/**
 * d: RGBA8 of edge x edge.
 * o.mode: 'rgba', 'bc7' (always) or 'auto'. o.mask: channels read. o.cut: alpha threshold, 0 if none.
 * o.want: 'bc7' | 'rgba' asked for by the baker. o.plain: whether plain texels may be kept beside BC7.
 * o.spare: add BC7 blocks to a plain result. o.drop: top levels left out. o.only: levels encoded from there.
 * Returns { format, buf, offs, db }.
 */
export function buildChain(d, edge, kind, o) {
  kernels();
  const srgb = kind === 'color', mask = o.mask ?? 15;
  let alpha = false;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { alpha = true; break; }
  // Colour whose alpha is read follows coverage.
  const cover = srgb && alpha && (mask & 8) !== 0;

  let f = 'rgba', db = 0;
  if ((enc || o.codec) && o.mode === 'bc7') f = 'bc7';
  else if (enc && o.mode === 'auto') {
    if (o.want) f = o.want;
    else if (!o.plain) f = 'bc7';
    else { db = trial(d, edge, !srgb, mask, cover); f = db >= FAITHFUL ? 'bc7' : 'rgba'; }
    if (!o.plain) f = 'bc7';
  }
  const bc = f !== 'rgba', out = layout(edge, f), L = [];
  if (bc) L.push(d); else { L.push(out.view(0)); L[0].set(d); }
  const last = o.only && !cover && bc ? (o.drop ?? 0) + o.only : 99;
  for (let l = 1, e = edge; e > 1 && l < last; l++, e >>= 1) L.push(halve(L[l - 1], e, srgb, cover, bc ? new Uint8Array(e * e) : out.view(l)));
  if (cover) {
    bleed(L, edge);
    const t = Math.ceil((o.cut ?? 0) * 255 - 1e-6);
    if (t > 1 && t < 255) {
      let n = 0; for (let i = 3; i < L[0].length; i += 4) if (L[0][i] >= t) n++;
      const want = n / (edge * edge);
      if (want > 0 && want < 1) for (let l = 1; (edge >> l) >= 8; l++) keepCoverage(L[l], edge >> l, t, want);
    }
  }
  const end = o.only ? Math.min(L.length, (o.drop ?? 0) + o.only) : L.length;
  const pack = (to) => { for (let l = o.drop ?? 0; l < end; l++) o.codec ? encodeBlocks(o.codec, L[l], edge >> l, to.view(l)) : encodeBC7(L[l], edge >> l, edge >> l, !srgb, to.view(l)); return { format: to.format, buf: to.buf, offs: to.offs }; };
  if (bc) return { ...pack(out), db };
  const r = { format: out.format, buf: out.buf, offs: out.offs, db };
  // Should the renderer have no array left for plain texels, blocks stand in.
  if (enc && o.mode === 'auto' && o.spare) r.spare = pack(layout(edge, 'bc7'));
  return r;
}
