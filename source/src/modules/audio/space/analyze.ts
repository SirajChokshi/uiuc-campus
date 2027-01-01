import { Biquad, peakOf, type Pcm } from '../dsp.ts';

const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-9));
export const BANDS = [250, 800, 2500, 6000];
export interface Analysis {
  lufs: number;
  peak: number;
  bands: number[];
  centroid: number;
  corr: number;
}

function fft(re: Float64Array, im: Float64Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export function spectrum(x: Float32Array, n = 2048) {
  const out = new Float64Array(n / 2), re = new Float64Array(n), im = new Float64Array(n);
  const frames = Math.max(1, Math.min(200, Math.floor(x.length / n))), hop = Math.max(1, Math.floor((x.length - n) / Math.max(1, frames - 1)));
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < n; i++) { re[i] = (x[f * hop + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); im[i] = 0; }
    fft(re, im);
    for (let i = 0; i < n / 2; i++) out[i] += (re[i] * re[i] + im[i] * im[i]) / frames;
  }
  return out;
}

export function lufs(p: Pcm) {
  const K = Math.tan((Math.PI * 1681.97) / p.rate), q = 0.7072, vh = 10 ** (4 / 20), vb = vh ** 0.4997, a0 = 1 + K / q + K * K;
  const b0 = (vh + (vb * K) / q + K * K) / a0, b1 = (2 * (K * K - vh)) / a0, b2 = (vh - (vb * K) / q + K * K) / a0, a1 = (2 * (K * K - 1)) / a0, a2 = (1 - K / q + K * K) / a0;
  let sum = 0;
  for (const ch of p.ch) {
    const hp = new Biquad('hp', 38, 0.5, p.rate);
    let e = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i], y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2; z2 = b2 * x - a2 * y;
      const k = hp.run(y); e += k * k;
    }
    sum += e / Math.max(1, ch.length);
  }
  return -0.691 + 10 * Math.log10(Math.max(sum, 1e-12));
}

export function analyze(p: Pcm): Analysis {
  const a = p.ch[0], b = p.ch[1] ?? a, spec = spectrum(a), e = [0, 0, 0, 0, 0];
  let tot = 1e-20, cw = 0;
  for (let i = 1; i < spec.length; i++) {
    const f = (i * p.rate) / (spec.length * 2);
    let k = 0; while (k < 4 && f > BANDS[k]) k++;
    e[k] += spec[i]; tot += spec[i]; cw += f * spec[i];
  }
  let ab = 0, aa = 1e-20, bb = 1e-20;
  for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i]; }
  const r1 = (v: number) => Math.round(v * 10) / 10;
  return { lufs: r1(lufs(p)), peak: r1(db(Math.max(...p.ch.map(peakOf)))), bands: e.map((v) => r1(10 * Math.log10(v / tot + 1e-9))), centroid: Math.round(cw / tot), corr: Math.round((ab / Math.sqrt(aa * bb)) * 100) / 100 };
}

export const slice = (p: Pcm, from: number, to: number): Pcm => ({ rate: p.rate, ch: p.ch.map((c) => c.subarray(Math.floor(from * p.rate), Math.floor(to * p.rate))) });
