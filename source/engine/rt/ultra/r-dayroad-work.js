import { encodeBC7 } from '../load-tex.js';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

async function pixels(blob, w, h) {
  const b = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(b, 0, 0, w, h); b.close();
  return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
}

function halve(d, w, h, srgb) {
  const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 4), r = w * 4;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = (y * 2 * w + x * 2) * 4, t = (y * W + x) * 4;
    for (let c = 0; c < 4; c++) {
      const a = d[s + c], b = d[s + 4 + c], e = d[s + r + c], f = d[s + r + 4 + c];
      o[t + c] = srgb && c < 3 ? ENC[((LIN[a] + LIN[b] + LIN[e] + LIN[f]) * 1024 + 0.5) | 0] : (a + b + e + f + 2) >> 2;
    }
  }
  return o;
}

onmessage = async ({ data: { id, rgb, ch, w, h, mips, bc, srgb } }) => {
  try {
    let px = rgb ? await pixels(rgb, w, h) : new Uint8Array(w * h * 4).fill(255);
    for (let c = 0; c < 4; c++) if (ch[c]) { const g = await pixels(ch[c], w, h); for (let i = 0; i < px.length; i += 4) px[i + c] = g[i]; }
    const parts = [], offs = [0];
    for (let m = 0; m < mips; m++) {
      const p = bc ? encodeBC7(px, w, h, !srgb) : px;
      parts.push(p); offs.push(offs.at(-1) + p.length);
      if (m + 1 < mips) { px = halve(px, w, h, srgb); w >>= 1; h >>= 1; }
    }
    const out = new Uint8Array(offs.at(-1));
    parts.forEach((p, i) => out.set(p, offs[i]));
    postMessage({ id, buf: out.buffer, offs }, [out.buffer]);
  } catch (e) { postMessage({ id, error: String(e?.message ?? e) }); }
};
