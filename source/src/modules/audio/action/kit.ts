import { SOUNDS, type SoundDef } from '../catalog.ts';
import { Biquad, Synth, TAU, clamp, loopFilter, rmsOf, type FilterKind } from '../dsp.ts';

export function upgrade(name: string, make: (s: Synth) => void, o: Partial<Omit<SoundDef, 'name' | 'group' | 'make'>> = {}) {
  const d = SOUNDS.get(name);
  if (d) Object.assign(d, o, { make });
}

export const noise = (s: Synth) => { const b = new Float32Array(s.buf.length); for (let i = 0; i < b.length; i++) b[i] = s.rng() * 2 - 1; return b; };
export function unit(b: Float32Array) { const g = 1 / (rmsOf(b) || 1); for (let i = 0; i < b.length; i++) b[i] *= g; return b; }
export function add(to: Float32Array, from: Float32Array, g = 1) { const n = Math.min(to.length, from.length); for (let i = 0; i < n; i++) to[i] += from[i] * g; return to; }
export function filt(b: Float32Array, rate: number, kind: FilterKind, f: number, q = 0.7) {
  const k = new Biquad(kind, f, q, rate);
  for (let i = 0; i < b.length; i++) b[i] = k.run(b[i]);
  return b;
}
export function band(s: Synth, f: number, q = 1, kind: FilterKind = 'bp', loop = false, b = noise(s)) {
  return unit(loop ? loopFilter(b, s.rate, kind, f, q) : filt(b, s.rate, kind, f, q));
}

export function wander(s: Synth, hz: number, loop = false): (t: number) => number {
  const n = Math.max(2, Math.round(s.dur * hz)), step = s.dur / n;
  const p = Float32Array.from({ length: n + 1 }, () => s.rng() * 2 - 1);
  if (loop) p[n] = p[0];
  return (t) => {
    let x = t / step; if (loop) x %= n; else x = clamp(x, 0, n - 1e-6);
    const i = x | 0, u = x - i, k = u * u * (3 - 2 * u);
    return p[i] + (p[i + 1] - p[i]) * k;
  };
}

export function grit(s: Synth, out: Float32Array, perSec: number, density: (t: number, i: number) => number = () => 1, tail = 3) {
  const p = perSec / s.rate, r = s.rng;
  for (let i = 0; i < out.length; i++) {
    const d = density(i / s.rate, i);
    if (d > 0 && r() < p * d) out[i] += (r() < 0.5 ? -1 : 1) * r() ** tail * Math.min(1, 0.3 + d);
  }
  return out;
}
export function smear(s: Synth, b: Float32Array, len: number, loop = false) {
  const k = Math.exp(-1 / (len * s.rate)); let e = 0;
  if (loop) for (let i = Math.max(0, b.length - 2000); i < b.length; i++) e = Math.max(Math.abs(b[i]), e * k);
  for (let i = 0; i < b.length; i++) { e = Math.max(Math.abs(b[i]), e * k); b[i] = e * (s.rng() * 2 - 1); }
  return b;
}

export type Mode = readonly [hz: number, q: number, gain: number];
export function modes(s: Synth, lo: number, hi: number, n: number, q: number, tilt = 0.5, spread = 0.4): Mode[] {
  return Array.from({ length: n }, (_, i) => {
    const u = (i + s.rand(0.1, 0.9)) / n;
    return [lo * (hi / lo) ** u, q * s.rand(0.6, 1.5), s.rand(1 - spread, 1) / (1 + u * 3 * tilt)] as const;
  });
}
export function resonate(x: Float32Array, rate: number, bank: readonly Mode[], loop = false) {
  const out = new Float32Array(x.length);
  let i0 = 0, i1 = x.length;
  if (!loop) { while (i0 < i1 && !x[i0]) i0++; while (i1 > i0 && !x[i1 - 1]) i1--; }
  for (const [f, q, g] of bank) {
    const w = (TAU * Math.min(f, rate * 0.42)) / rate, r = Math.exp(-w / (2 * q)), a1 = 2 * r * Math.cos(w), a2 = r * r, b0 = (1 - r) * g * 2;
    const end = loop ? x.length : Math.min(x.length, i1 + Math.ceil((14 * q) / w));
    let y1 = 0, y2 = 0;
    if (loop) for (let i = Math.max(0, x.length - ((rate / 2) | 0)); i < x.length; i++) { const y = b0 * x[i] + a1 * y1 - a2 * y2; y2 = y1; y1 = y; }
    for (let i = i0; i < end; i++) { const y = b0 * x[i] + a1 * y1 - a2 * y2; y2 = y1; y1 = y; out[i] += y; }
  }
  return out;
}
export function pipe(x: Float32Array, rate: number, hz: number, fb: number, damp = 0.5, loop = false) {
  const D = Math.max(2, Math.round(rate / hz)), line = new Float32Array(D), out = new Float32Array(x.length);
  let k = 0, z = 0;
  const run = (v: number) => { const y = line[k]; z += (y - z) * damp; const o = v + z * fb; line[k] = o; if (++k === D) k = 0; return o; };
  if (loop) for (let i = Math.max(0, x.length - rate) | 0; i < x.length; i++) run(x[i]);
  for (let i = 0; i < x.length; i++) out[i] = run(x[i]);
  return out;
}

export function burst(s: Synth, out: Float32Array, t: number, decay: number, amp = 1, attack = 0.0008) {
  const i0 = Math.round(t * s.rate), n = Math.min(out.length - i0, Math.round((attack + decay * 6) * s.rate));
  for (let i = 0; i < n; i++) { const u = i / s.rate; out[i0 + i] += (s.rng() * 2 - 1) * amp * (u < attack ? u / attack : Math.exp(-(u - attack) / decay)); }
}
export const swell = (u: number, at = 0.4, p = 1.5) => (u <= 0 || u >= 1 ? 0 : Math.max(0, u < at ? Math.sin((u / at) * 1.5708) : Math.cos(((u - at) / (1 - at)) * 1.5708)) ** p);

export function tame(b: Float32Array, crest = 4) {
  unit(b);
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] / crest) * crest;
  return b;
}
export function lay(s: Synth, b: Float32Array, g: number, t = 0) {
  const w = Math.round(s.rate * 0.05); let best = 0, acc = 0;
  for (let i = 0; i < b.length; i++) { acc += b[i] * b[i]; if ((i + 1) % w === 0 || i === b.length - 1) { best = Math.max(best, acc / w); acc = 0; } }
  return s.mix(b, t, (g * 0.2) / (Math.sqrt(best) || 1));
}
export function shape(b: Float32Array, rate: number, f: (t: number, i: number) => number) { for (let i = 0; i < b.length; i++) b[i] *= f(i / rate, i); return b; }
export const decay = (t0: number, d: number, a = 0.002) => (t: number) => (t < t0 ? 0 : t - t0 < a ? (t - t0) / a : Math.exp(-(t - t0 - a) / d));
export const blank = (s: Synth) => new Float32Array(s.buf.length);
export function glue(s: Synth, crest = 5) {
  const b = s.buf, w = Math.round(s.rate * 0.05); let best = 1e-9, acc = 0;
  for (let i = 0; i < b.length; i++) { acc += b[i] * b[i]; if ((i + 1) % w === 0) { best = Math.max(best, acc / w); acc = 0; } }
  best = Math.max(best, acc / w);
  const c = Math.sqrt(best) * crest;
  for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] / c) * c;
  return s;
}
export function taper(s: Synth) { const d = s.dur; shape(s.buf, s.rate, (t) => Math.min(1, (d - t) / (d * 0.25))); return s; }
