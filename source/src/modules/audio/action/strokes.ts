import { loopFilter, type FilterKind, type Synth } from '../dsp.ts';
import { crunch, strike } from './impact-sound.ts';
import { add, band, blank, burst, filt, grit, lay, modes, resonate, shape, smear, swell, tame, unit, wander } from './kit.ts';

export function texture(s: Synth, f: number, q: number, perSec: number, g: number, env: (t: number) => number, len = 0.003, rough = 0.7) {
  const clump = wander(s, 45), e = (t: number) => env(t) * Math.max(0.1, 1 + rough * clump(t));
  const x = smear(s, grit(s, blank(s), perSec, e, 1.3), len);
  for (let i = 0; i < x.length; i++) { const k = e(i / s.rate); if (k > 0.002) x[i] += (s.rng() * 2 - 1) * 0.45 * k; }
  lay(s, filt(filt(x, s.rate, 'bp', f, q), s.rate, 'lp', f * 2.5), g);
}
export const arc = (t: number, d: number, at = 0.35, p = 1.5) => (u: number) => swell((u - t) / d, at, p);
export function contact(s: Synth, t: number, f: number, d: number, g: number, q = 0.8, a = 0.0015) {
  const x = blank(s); burst(s, x, t, d, 1, a);
  lay(s, filt(x, s.rate, 'bp', f * s.rand(0.88, 1.12), q), g);
}
export function body(s: Synth, t: number, f: number, d: number, g: number) {
  contact(s, t, f, d, g, 1.1, 0.003);
  const l = s.layer(d * 5); l.tone(f * 1.3, { to: f * 0.8, glide: d, d, a: 0.003 }); lay(s, l.buf, g * 0.35, t);
}
export function rustle(s: Synth, t: number, d: number, g: number, f = 1400) {
  const w = wander(s, 14), e = arc(t, d, 0.4, 1.3);
  texture(s, f * s.rand(0.85, 1.15), 0.6, 4000, g, (u) => e(u) * Math.max(0.3, 1 + 0.6 * w(u)), 0.008, 0.3);
}

type Layer = readonly [f: number, shape: number | FilterKind, gain: number, rate?: number, depth?: number];
const refine = (b: Float32Array, r: number, k: FilterKind, f: number, loop: boolean) => (loop ? loopFilter(b, r, k, f) : filt(b, r, k, f));
export function roll(s: Synth, layers: readonly Layer[]) {
  const out = blank(s);
  for (const [f, k, g, hz = 6, depth = 0.2] of layers) {
    const m = wander(s, hz, true), b = typeof k === 'number' ? band(s, f, k, 'bp', true) : band(s, f, 0.7, k, true);
    add(out, shape(b, s.rate, (t) => Math.max(0, 1 + depth * m(t))), g);
  }
  return out;
}
export function scrub(s: Synth, perSec: number, f: number, q: number, len = 0.003, clump = 12, depth = 0.7) {
  const m = wander(s, clump, true);
  return unit(loopFilter(smear(s, grit(s, blank(s), perSec, (t) => Math.max(0.05, 1 + depth * m(t)), 2), len, true), s.rate, 'bp', f, q));
}
export function knocks(s: Synth, times: readonly number[], lo: number, hi: number, q: number, len = 0.004) {
  const x = blank(s);
  for (const t of times) x[Math.round(t * s.rate) % x.length] += s.rand(0.6, 1.2);
  return unit(resonate(smear(s, x, len, true), s.rate, modes(s, lo, hi, 6, q), true));
}
export const scatter = (s: Synth, n: number) => Array.from({ length: n }, () => s.rand(0, s.dur));
export const done = (s: Synth, b: Float32Array, crest = 3.5) => { s.buf.set(tame(loopFilter(b, s.rate, 'hp', 40), crest)); };

export function crumple(s: Synth, t: number, span: number, g: number, k = 1) {
  const hits = Array.from({ length: Math.round(8 + 30 * k) }, (_, i) => { const u = i ? s.rng() ** 1.8 : 0; return [t + u * span, (1 - u * 0.8) * s.rand(0.4, 1)] as const; });
  strike(s, hits, 120, 900, 8, g * 0.8, 0.008, 10);
  strike(s, hits, 800, 6000, 14, g * 0.8, 0.004, 10);
  crunch(s, t, span * 0.5, 4000 * k + 1500, 500, 6000, 6, g * 0.5, 0.004);
}

export function taper(s: Synth) { const d = s.dur; shape(s.buf, s.rate, (t) => Math.min(1, (d - t) / (d * 0.25))); return s; }
