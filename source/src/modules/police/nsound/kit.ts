import { loudnessOf } from '../../audio/adaptive/meter.ts';
import { Biquad, clamp, fadeEdges, loudness, peakOf, type FilterKind } from '../../audio/dsp.ts';

export const RATE = 22050;
const EVEN = 0.2;

export function ingredient(x: Float32Array, rate: number): Float32Array {
  const y = rate === RATE ? x.slice() : speed(x, rate / RATE);
  const l = loudness({ rate: RATE, ch: [y] });
  if (l > 1e-6) { const g = EVEN / l; for (let i = 0; i < y.length; i++) y[i] *= g; }
  return y;
}

export function speed(x: Float32Array, a: number, b = a, most = Infinity): Float32Array {
  const n = Math.max(0, Math.min(Math.floor((x.length - 1) / ((a + b) / 2)), Math.floor(most * RATE)));
  const y = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n && p < x.length - 1; i++) {
    const k = p | 0, f = p - k;
    y[i] = x[k] + (x[k + 1] - x[k]) * f;
    p += a === b ? a : a * (b / a) ** (i / n);
  }
  return y;
}

export function cut(x: Float32Array, from: number, len: number, fin = 0.005, fout = 0.04): Float32Array {
  const a = clamp(Math.round(from * RATE), 0, x.length);
  return fadeEdges(x.slice(a, Math.min(x.length, a + Math.round(len * RATE))), RATE, fin, fout);
}

export function filter(x: Float32Array, kind: FilterKind, f: number, q = 0.7) {
  const b = new Biquad(kind, f, q, RATE);
  for (let i = 0; i < x.length; i++) x[i] = b.run(x[i]);
  return x;
}

export function drive(x: Float32Array, k: number) {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / k;
  return x;
}

export function sustain(x: Float32Array, hz: number, from: number, len: number): Float32Array {
  const a = Math.round(from * RATE), cycle = (Math.max(1, Math.floor(0.05 * hz)) * RATE) / hz;
  const y = new Float32Array(Math.round(len * RATE));
  if (a + cycle + 2 > x.length) return y;
  for (let i = 0; i < y.length; i++) {
    const p = a + (i % cycle), k = p | 0, f = p - k;
    y[i] = x[k] + (x[k + 1] - x[k]) * f;
  }
  return y;
}

export function onset(x: Float32Array) {
  const top = peakOf(x) * 0.1;
  let i = 0;
  while (i < x.length && Math.abs(x[i]) < top) i++;
  return Math.max(0, i / RATE - 0.005);
}

export class Mix {
  readonly x: Float32Array;
  constructor(seconds: number) { this.x = new Float32Array(Math.ceil(seconds * RATE)); }
  add(y: Float32Array, at = 0, gain = 1) {
    const o = Math.round(at * RATE), n = Math.min(y.length, this.x.length - o);
    for (let i = 0; i < n; i++) this.x[o + i] += y[i] * gain;
    return this;
  }
}

export interface Made { x: Float32Array; gain: number; seconds: number }

export function finish(x: Float32Array, lufs: number, tail = 0.03): Made {
  fadeEdges(x, RATE, 0.002, tail);
  const pk = peakOf(x);
  if (pk < 1e-6) return { x, gain: 0, seconds: x.length / RATE };
  const k = 0.8 / pk;
  for (let i = 0; i < x.length; i++) x[i] *= k;
  const l = loudnessOf([x], RATE).momentary;
  return { x, gain: Math.min(10 ** ((lufs - l) / 20), 0.9 / 0.8), seconds: x.length / RATE };
}
