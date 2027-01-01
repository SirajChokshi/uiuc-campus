import { Biquad } from '../dsp.ts';
import { spectrum } from '../space/analyze.ts';

export interface Timbre {
  centroid: number;
  body: number;
  comb: number;
  buzz: number;
}

export function timbre(x: Float32Array, rate: number): Timbre {
  const n = 4096, p = spectrum(x, n), hz = rate / n;
  let all = 0, mid = 0, low = 0, high = 0;
  for (let i = Math.ceil(25 / hz); i < p.length && i * hz < 8000; i++) {
    const f = i * hz;
    all += p[i]; mid += p[i] * f;
    if (f < 160) low += p[i];
    if (f >= 800 && f < 5000) high += p[i];
  }
  if (!(all > 0)) return { centroid: 0, body: 0, comb: 0, buzz: 0 };

  const step = 2, fs = rate / step, band = new Float32Array(Math.floor(x.length / step));
  const f1 = new Biquad('hp', 500, 0.7, rate), f2 = new Biquad('hp', 500, 0.7, rate), f3 = new Biquad('lp', 3000, 0.7, rate), f4 = new Biquad('lp', 3000, 0.7, rate);
  for (let i = 0; i < band.length * step; i++) { const y = f4.run(f3.run(f2.run(f1.run(x[i])))); if (i % step === 0) band[i / step] = y; }
  const sum = new Float64Array(band.length + 1);
  for (let i = 0; i < band.length; i++) sum[i + 1] = sum[i] + band[i] * band[i];
  const win = Math.round(fs * 0.05), lo = Math.floor(fs / 450), hi = Math.ceil(fs / 60), frames = 24, found: number[] = [];
  const room = band.length - win - hi;
  for (let k = 0; k < frames && room > 0; k++) {
    const at = Math.floor((room * k) / frames), e0 = sum[at + win] - sum[at];
    let best = 0;
    for (let lag = lo; lag <= hi; lag++) {
      let c = 0;
      for (let i = 0; i < win; i++) c += band[at + i] * band[at + i + lag];
      const e1 = sum[at + lag + win] - sum[at + lag];
      if (e0 > 0 && e1 > 0) best = Math.max(best, c / Math.sqrt(e0 * e1));
    }
    found.push(best);
  }
  found.sort((a, b) => a - b);
  const comb = found[found.length >> 1] ?? 0;
  return { centroid: mid / all, body: 10 * Math.log10(low / all + 1e-12), comb, buzz: comb * Math.sqrt(high / all) };
}

export const LIMITS = { centroid: 1000, body: -9, buzz: 0.2 };
export const buzzy = (t: Timbre) => t.buzz > LIMITS.buzz || t.body < LIMITS.body || t.centroid > LIMITS.centroid;
