import { stamped } from './dtrees-stamps.js';
import { encodeBC7 } from '../load-tex.js';
import { ready } from './gi-walls-codec.js';
import { facings, fill } from './gi-relief-field.js';
import { shape, facing } from './gi-relief.js';
import { packTile } from './r-refl-src-pack.js';
import { unpack as wshade } from './gi-wshade-codec.js';

let fetched = 0, reads = 0;
async function get(r) {
  const ranged = r.len > 0;
  const res = await fetch(r.url ?? r, ranged ? { headers: { range: `bytes=${r.off}-${r.off + r.len - 1}` } } : {});
  if (!res.ok) throw new Error(`${r.url ?? r}: ${res.status}`);
  let b = await res.arrayBuffer();
  if (ranged && res.status === 200) b = b.slice(r.off, r.off + r.len);
  fetched += b.byteLength; reads++;
  return b;
}
const inflate = async (b) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const raw = async (r) => (r ? inflate(await get(r)) : null);

function planes(b) {
  const n = b.length >> 2, o = new Uint8Array(b.length);
  for (let c = 0; c < 4; c++) { let v = 0; const s = c * n; for (let i = 0; i < n; i++) { v = (v + b[s + i]) & 255; o[i * 4 + c] = v; } }
  return o;
}

function halve(d, w, h, layers = 1, srgb = false) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Uint8Array(W * H * 4 * layers), r = w * 4;
  for (let l = 0; l < layers; l++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = ((l * h + y * 2) * w + x * 2) * 4, t = ((l * H + y) * W + x) * 4;
    for (let c = 0; c < 3; c++) o[t + c] = srgb ? ENC[((LIN[d[s + c]] + LIN[d[s + 4 + c]] + LIN[d[s + r + c]] + LIN[d[s + r + 4 + c]]) * 1024 + 0.5) | 0] : (d[s + c] + d[s + 4 + c] + d[s + r + c] + d[s + r + 4 + c] + 2) >> 2;
    o[t + 3] = (d[s + 3] + d[s + 7] + d[s + r + 3] + d[s + r + 7] + 2) >> 2;
  }
  return o;
}
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

async function pixels(url) {
  const b = await createImageBitmap(new Blob([await get(url)]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0);
  const out = { w: b.width, h: b.height, d: new Uint8Array(g.getImageData(0, 0, b.width, b.height).data.buffer) };
  b.close();
  return out;
}
function chain(px, w, h, mips, skip, bc, srgb) {
  const parts = [], offs = [0];
  for (let m = 0; m < mips; m++) {
    if (m >= skip) { const p = bc ? encodeBC7(px, w, h, !srgb) : px; parts.push(p); offs.push(offs.at(-1) + p.length); }
    if (m + 1 < mips) { px = halve(px, w, h, 1, srgb); w >>= 1; h >>= 1; }
  }
  const out = new Uint8Array(offs.at(-1));
  parts.forEach((p, i) => out.set(p, offs[i]));
  return { buf: out.buffer, offs };
}

const OPS = {
  async raw({ r }) { return { data: await raw(r) }; },
  dapple: (a) => stamped(a, raw),
  wshade: (a) => wshade(a, get, inflate),
  async vol({ r }) { return { data: planes(await raw(r)) }; },
  async gi({ vol, wall, relief, n, ny }) {
    const [v, w, f] = await Promise.all([raw(vol), raw(wall), raw(relief)]);
    let data = planes(v);
    if (f) {
      const M = { tiers: [{ n: [n, ny, n], slab: 0 }], vol: { size: [n, n, ny * 7] } }, all = new Uint8Array(n * n * ny * 7 * 4);
      all.set(data);
      fill(M, all, { left: 0, top: ny * 6, span: n, pieces: 1, ny }, facings(f, n), shape, facing);
      data = all;
    }
    return { data, wall: w && planes(w) };
  },
  async refl({ r, ...o }) { return packTile(await get(r), o); },
  async walls({ r, M, depth }) { return { data: ready(M, await raw(r), depth) }; },
  async chain({ rgb, a, srgb, w, h, mips, skip, bc }) {
    const [c, al] = await Promise.all([pixels(rgb), a ? pixels(a) : null]);
    if (c.w !== w || c.h !== h) throw new Error(`${rgb} is ${c.w}x${c.h}, not ${w}x${h}`);
    for (let i = 0; i < c.d.length; i += 4) c.d[i + 3] = al ? al.d[i] : 255;
    return chain(c.d, w, h, mips, skip, bc, srgb);
  },
};

function buffers(o, out = new Set()) {
  if (o instanceof ArrayBuffer) out.add(o);
  else if (ArrayBuffer.isView(o)) out.add(o.buffer);
  else if (o && typeof o === 'object') for (const v of Object.values(o)) buffers(v, out);
  return out;
}
onmessage = async ({ data: { id, op, arg } }) => {
  try {
    const out = await OPS[op](arg);
    out.fetched = fetched; out.reads = reads; fetched = reads = 0;
    postMessage({ id, out }, [...buffers(out)]);
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
};
