 
export const SPAN = 1.5;

export type Source = { bitmap: ImageBitmap; flip: boolean } | { file: Blob; flip: boolean } | { pixels: Uint8ClampedArray };
export interface ToneJob { color: Source; mask: Source; w: number; h: number; channels: { i: number; lum: number }[]; sigma: number; gain: [number, number, number] }

const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

function blur(a: Float32Array, w: number, h: number, sigma: number) {
  const r = Math.max(1, Math.round(Math.sqrt(4 * sigma * sigma + 1) / 2 - 0.5)), b = new Float32Array(a.length), d = 2 * r + 1, col = new Float64Array(w);
  for (let k = 0; k < 3; k++) {
    for (let y = 0; y < h; y++) {
      const o = y * w, e = o + w - 1;
      let s = a[o] * (r + 1);
      for (let i = 1; i <= r; i++) s += a[Math.min(e, o + i)];
      for (let x = 0; x < w; x++) { b[o + x] = s / d; s += a[Math.min(e, o + x + r + 1)] - a[Math.max(o, o + x - r)]; }
    }
    for (let x = 0; x < w; x++) col[x] = b[x] * (r + 1);
    for (let i = 1; i <= r; i++) { const o = Math.min(h - 1, i) * w; for (let x = 0; x < w; x++) col[x] += b[o + x]; }
    for (let y = 0; y < h; y++) {
      const o = y * w, p = Math.min(h - 1, y + r + 1) * w, q = Math.max(0, y - r) * w;
      for (let x = 0; x < w; x++) { a[o + x] = col[x] / d; col[x] += b[p + x] - b[q + x]; }
    }
  }
  return a;
}

export function broadTone(color: ArrayLike<number>, mask: ArrayLike<number>, w: number, h: number, tint: { channels: { i: number; lum: number }[] }, sigma: number, gain: [number, number, number] = [1, 1, 1]) {
  const n = w * h, lum = new Float32Array(n), out = new Uint8Array(n * 4), best = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    lum[i] = 0.2126 * LINEAR[color[o]] * gain[0] + 0.7152 * LINEAR[color[o + 1]] * gain[1] + 0.0722 * LINEAR[color[o + 2]] * gain[2];
    out[o] = mask[o]; out[o + 1] = mask[o + 1]; out[o + 2] = mask[o + 2]; out[o + 3] = 128;
  }
  for (const c of tint.channels) {
    const weight = new Float32Array(n), ratio = new Float32Array(n);
    for (let i = 0; i < n; i++) { weight[i] = mask[i * 4 + c.i] / 255; ratio[i] = Math.min(lum[i] / c.lum, 3); }
    const cover = blur(weight.slice(), w, h, sigma);
    const mean = (v: Float32Array) => {
      const s = new Float32Array(n);
      for (let i = 0; i < n; i++) s[i] = v[i] * weight[i];
      blur(s, w, h, sigma);
      for (let i = 0; i < n; i++) s[i] = cover[i] > 1e-3 ? Math.min(2.5, Math.max(0.35, s[i] / cover[i])) : 1;
      return s;
    };
    const first = mean(ratio), held = new Float32Array(n);
    for (let i = 0; i < n; i++) held[i] = Math.min(first[i] * 1.2, Math.max(first[i] * 0.8, ratio[i]));
    const tone = mean(held);
    for (let i = 0; i < n; i++) {
      if (weight[i] <= best[i]) continue;
      best[i] = weight[i];
      out[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, Math.log2(tone[i]) / (2 * SPAN) + 0.5)) * 255);
    }
  }
  return out;
}
