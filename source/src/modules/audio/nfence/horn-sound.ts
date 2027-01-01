import { clamp, loopFilter, loudness, peakOf } from '../dsp.ts';

export interface Tone { x: Float32Array; rate: number;   held: number }

const OUT = 24000, SPAN = 1.5;

export function toneOf(src: Float32Array, rate: number, looped = false): Tone | null {
  let x: Float32Array, held: number;
  if (looped) { x = src.slice(); held = src.length / rate; }
  else {
    const w = Math.max(1, Math.round(rate * 0.02)), n = Math.floor(src.length / w), env = new Float32Array(n);
    let top = 0;
    for (let i = 0; i < n; i++) {
      let s = 0;
      for (let j = i * w; j < (i + 1) * w; j++) s += src[j] * src[j];
      env[i] = Math.sqrt(s / w); top = Math.max(top, env[i]);
    }
    if (top < 1e-4) return null;
    let from = 0, len = 0;
    for (let i = 0, run = 0; i < n; i++) {
      run = env[i] > top * 0.6 ? run + 1 : 0;
      if (run > len) { len = run; from = i - run + 1; }
    }
    held = len * 0.02;
    if (held < 0.3) return null;
    const a = (from + 3) * w, room = Math.min((len - 5) * w, Math.round(rate * 1.2));
    const xf = Math.round(rate * 0.04), seek = Math.round(rate * 0.03);
    const body = src.slice(a, a + room);
    const span = Math.round(rate * 0.05), g: number[] = [];
    for (let i = 0; i < room; i += span) {
      let s = 0; const e = Math.min(room, i + span);
      for (let j = i; j < e; j++) s += body[j] * body[j];
      g.push(clamp(top / Math.max(1e-5, Math.sqrt(s / (e - i))), 0.6, 1.8));
    }
    for (let i = 0; i < room; i++) {
      const u = clamp(i / span - 0.5, 0, g.length - 1), k = Math.floor(u), f = u - k;
      body[i] *= g[k] + (g[Math.min(k + 1, g.length - 1)] - g[k]) * f;
    }
    let best = room - xf, score = -Infinity;
    const tryAt = (L: number, hop: number) => {
      let c = 0, e = 1e-9;
      for (let j = 0; j < xf; j += hop) { c += body[j] * body[L + j]; e += body[L + j] * body[L + j]; }
      c /= Math.sqrt(e);
      if (c > score) { score = c; best = L; }
    };
    for (let L = room - xf - seek; L <= room - xf; L += 4) tryAt(L, 8);
    const near = best; score = -Infinity;
    for (let L = near - 4; L <= Math.min(near + 4, room - xf); L++) tryAt(L, 2);
    x = body.slice(0, best);
    for (let j = 0; j < xf; j++) { const u = j / xf; x[j] = body[j] * u + body[best + j] * (1 - u); }
  }
  const l = loudness({ rate, ch: [x] }, true);
  if (l < 1e-5) return null;
  for (let i = 0; i < x.length; i++) x[i] /= l;
  return { x, rate, held };
}

export interface Reed { tone: Tone; pitch: number; gain: number }
export interface Horn { reeds: Reed[]; air: boolean; low: number; high: number }

export type Pattern = readonly (readonly [number, number])[];

export function bake(h: Horn, level: number) {
  const rate = OUT, n = Math.round(SPAN * rate), xf = Math.round(rate * 0.15), out = new Float32Array(n);
  for (const { tone, pitch, gain } of h.reeds) {
    const x = tone.x, len = x.length, step = (pitch * tone.rate) / rate;
    const read = (i: number) => { const p = (i * step) % len, k = Math.floor(p), a = x[k]; return a + (x[k + 1 < len ? k + 1 : 0] - a) * (p - k); };
    for (let i = 0; i < xf; i++) { const u = (i / xf) * 1.5708; out[i] += gain * (read(i) * Math.sin(u) + read(n + i) * Math.cos(u)); }
    for (let i = xf; i < n; i++) out[i] += gain * read(i);
  }
  loopFilter(out, rate, 'hp', h.low); loopFilter(out, rate, 'lp', h.high);
  const g = Math.min(level / Math.max(loudness({ rate, ch: [out] }, true), 1e-6), 0.95 / Math.max(peakOf(out), 1e-6));
  for (let i = 0; i < n; i++) out[i] *= g;
  return { rate, ch: [out] };
}

export const edges = (air: boolean) => (air ? { up: 0.05, down: 0.1, scoop: 0.93 } : { up: 0.01, down: 0.035, scoop: 0.985 });
export const lengthOf = (p: Pattern) => p[p.length - 1][0] + p[p.length - 1][1];

export function gate(gain: AudioParam, rate: AudioParam, base: number, p: Pattern, air: boolean, t0: number) {
  const { up, down, scoop } = edges(air);
  gain.setValueAtTime(0, t0);
  for (const [s, len] of p) {
    const a = t0 + s, b = a + len;
    gain.setValueAtTime(0, a); gain.linearRampToValueAtTime(1, a + up);
    gain.setValueAtTime(1, b); gain.linearRampToValueAtTime(0, b + down);
    rate.setValueAtTime(base * scoop, a); rate.linearRampToValueAtTime(base, a + up * 2);
  }
}
