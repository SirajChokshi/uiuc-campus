import { Biquad, TAU, clamp, type Rng } from '../dsp.ts';

export const RATE = 24000;

export const buf = (sec: number) => new Float32Array(Math.max(16, Math.round(sec * RATE)));

export const soft = (x: number) => (x > 3 ? 1 : x < -3 ? -1 : (x * (27 + x * x)) / (27 + 9 * x * x));

export class Svf {
  private s1 = 0; private s2 = 0; private a1 = 0; private a2 = 0; private a3 = 0; private k = 1.4;
  constructor(f = 1000, q = 0.7) { this.set(f, q); }
  set(f: number, q = 0.7) {
    const g = Math.tan((Math.PI * clamp(f, 20, RATE * 0.42)) / RATE);
    this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
    return this;
  }
  lp(x: number) {
    const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2;
    return v2;
  }
}

const SINE = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) SINE[i] = Math.sin((TAU * i) / 4096);
export const sin1 = (p: number) => { const x = (p - Math.floor(p)) * 4096, i = x | 0; return SINE[i] + (SINE[i + 1] - SINE[i]) * (x - i); };

function blep(t: number, dt: number) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

const TN = 2048;
const tables = new Map<string, Float32Array>();
export function table(name: string, f: number, h: (k: number, hz: number) => number) {
  const band = Math.ceil(Math.log2(f / 27.5) * 2), top = 27.5 * 2 ** (band / 2 + 0.25), key = `${name}${band}`;
  let t = tables.get(key);
  if (t) return t;
  t = new Float32Array(TN + 1);
  const max = Math.min(48, Math.floor((RATE * 0.4) / top));
  for (let k = 1; k <= max; k++) {
    const a = h(k, k * top * 0.84);
    if (Math.abs(a) < 1e-3) continue;
    const ph = (k * 0.37) % 1;
    for (let i = 0; i < TN; i++) t[i] += a * sin1((k * i) / TN + ph);
  }
  let e = 0;
  for (let i = 0; i < TN; i++) e += t[i] * t[i];
  const g = 0.5 / Math.sqrt(e / TN || 1);
  for (let i = 0; i < TN; i++) t[i] *= g;
  t[TN] = t[0];
  if (tables.size > 400) tables.clear();
  tables.set(key, t);
  return t;
}
export const read = (t: Float32Array, p: number) => { const x = (p - Math.floor(p)) * TN, i = x | 0; return t[i] + (t[i + 1] - t[i]) * (x - i); };

export interface Shape { a?: number; d?: number; s?: number }
const ctrl = 32;

export interface VoiceOpts extends Shape {
  wave?: 'saw' | 'pulse' | Float32Array;
  bright?: Float32Array;
  width?: number;
  n?: number; cents?: number;
  cut?: number; sweep?: number; fa?: number; fd?: number; q?: number; poles?: 2 | 4;
  vib?: number; vrate?: number; vdelay?: number;
  bend?: number; bendT?: number;
  drift?: number;
  drive?: number;
  gain?: number;
}

export function voice(o: Float32Array, f: number, r: Rng, v: VoiceOpts) {
  const { wave = 'saw', n = 1, cents = 8, a = 0.005, d = 0, s = 1, cut = 0, sweep = 0, fa = 0, fd = 0.2, q = 0.8, vib = 0, vrate = 5.3, vdelay = 0.25, bend = 0, bendT = 0.05, drift = 0, drive = 0, gain = 1, width = 0.5 } = v;
  const ph = new Float64Array(n), det = new Float64Array(n), inc = new Float64Array(n), vph = new Float64Array(n), vr = new Float64Array(n), dr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    ph[i] = n > 1 ? r() : 0;
    det[i] = 2 ** ((n > 1 ? (i / (n - 1) - 0.5) * 2 * cents + (r() - 0.5) * 2 : 0) / 1200);
    vph[i] = r(); vr[i] = vrate * (n > 1 ? 0.9 + r() * 0.2 : 1);
  }
  const amp = gain / Math.sqrt(n), f1 = new Svf(), f2 = new Svf();
  const filt = cut > 0, four = v.poles === 4, tab = typeof wave === 'string' ? null : wave, tab2 = v.bright, pulse = wave === 'pulse';
  let e = 0, dec = 1, fenv = 0;
  const dk = d ? Math.exp(-ctrl / (d * RATE)) : 1;
  let prevE = 0;
  for (let i0 = 0; i0 < o.length; i0 += ctrl) {
    const t = (i0 + ctrl) / RATE;
    if (t > a) dec *= dk;
    e = Math.min(1, t / a) * (s + (1 - s) * dec);
    fenv = fa > 0 && t < fa ? t / fa : Math.exp(-(t - fa) / fd);
    if (filt) { const c = cut + sweep * fenv; f1.set(c, four ? Math.max(q, 0.54) : q); if (four) f2.set(c, 0.54); }
    const pb = bend ? 2 ** ((bend * Math.exp(-t / bendT)) / 12) : 1;
    const vd = vib ? vib * clamp((t - vdelay) / 0.4) : 0;
    for (let k = 0; k < n; k++) {
      if (drift) dr[k] = (dr[k] + (r() - 0.5) * drift * 0.5) * 0.97;
      inc[k] = (f * det[k] * pb * (1 + dr[k] + (vd ? vd * sin1(vph[k] + t * vr[k]) : 0))) / RATE;
    }
    const end = Math.min(o.length, i0 + ctrl), step = (e - prevE) / ctrl;
    let g = prevE;
    for (let i = i0; i < end; i++) {
      let x = 0;
      for (let k = 0; k < n; k++) {
        const p = ph[k], dt = inc[k];
        if (tab) x += tab2 ? read(tab, p) * (1 - fenv) + read(tab2, p) * fenv : read(tab, p);
        else if (pulse) { let p2 = p + width; if (p2 >= 1) p2 -= 1; x += ((p < width ? 1 : -1) + blep(p, dt) - blep(p2, dt)) * 0.7; }
        else x += 2 * p - 1 - blep(p, dt);
        const np = p + dt; ph[k] = np >= 1 ? np - 1 : np;
      }
      x *= amp;
      if (filt) { x = f1.lp(x); if (four) x = f2.lp(x); }
      if (drive) x = soft(x * drive);
      g += step;
      o[i] += x * g;
    }
    prevE = e;
  }
  return o;
}

export function partials(o: Float32Array, f: number, list: readonly (readonly [number, number, number])[], a = 0.002, gain = 1, at = 0) {
  const i0 = Math.round(at * RATE), na = Math.max(1, Math.round(a * RATE));
  for (const [k, amp, d] of list) {
    const fr = f * k;
    if (fr > RATE * 0.45 || amp < 1e-3) continue;
    const w = (TAU * fr) / RATE, g = Math.exp(-1 / (d * RATE)), cw = Math.cos(w) * g, sw = Math.sin(w) * g;
    const n = Math.min(o.length - i0, Math.round(d * 6.5 * RATE)), A = amp * gain;
    let re = A, im = 0;
    for (let i = 0; i < n; i++) {
      o[i0 + i] += i < na ? (im * i) / na : im;
      const nr = re * cw - im * sw; im = re * sw + im * cw; re = nr;
    }
  }
  return o;
}

export function fm(o: Float32Array, f: number, ratio: number, index: number, iDecay: number, iFloor: number, decay: number, gain = 1, a = 0.002, offset = 0) {
  let p = 0, m = offset, idx = index, e = gain, att = 0;
  const di = Math.exp(-1 / (iDecay * RATE)), de = Math.exp(-1 / (decay * RATE)), inc = f / RATE, da = 1 / (a * RATE), fl = index * iFloor;
  for (let i = 0; i < o.length; i++) {
    if (att < 1) att = Math.min(1, att + da);
    o[i] += sin1(p + (fl + idx) * sin1(m) * 0.159) * e * att;
    idx *= di; e *= de; p += inc; m += inc * ratio;
    if (e < 1e-4) break;
  }
  return o;
}

export function drop(o: Float32Array, f0: number, f1: number, sweep: number, decay: number, gain = 1, drive = 0, at = 0, hold = 0) {
  let p = 0, s = 1, e = 1;
  const ds = Math.exp(-1 / (sweep * RATE)), de = Math.exp(-1 / (decay * RATE)), i0 = Math.round(at * RATE), h = hold * RATE;
  for (let i = 0; i0 + i < o.length && e > 1e-4; i++) {
    p += (f1 + (f0 - f1) * s) / RATE; s *= ds;
    let x = sin1(p);
    if (drive) x = soft(x * drive);
    o[i0 + i] += x * e * gain * (i < 12 ? i / 12 : 1);
    if (i > h) e *= de;
  }
  return o;
}

export function noise(o: Float32Array, r: Rng, kind: 'lp' | 'hp' | 'bp', f: number, q: number, decay: number, gain = 1, a = 0.0005, at = 0, to = 0) {
  const flt = new Biquad(kind, f, q, RATE), i0 = Math.max(0, Math.round(at * RATE)), na = Math.max(1, a * RATE);
  const bw = kind === 'bp' ? f / q : kind === 'lp' ? f : RATE / 2 - f;
  const g = gain * Math.min(6, Math.sqrt((RATE / 2) / Math.max(60, bw))) * 0.5, de = Math.exp(-1 / (decay * RATE));
  const n = Math.min(o.length - i0, Math.round(na + decay * 7 * RATE));
  let e = 1;
  for (let i = 0; i < n; i++) {
    if (to && (i & 63) === 0) flt.set(kind, f * (to / f) ** (i / n), q, RATE);
    let env = e;
    if (i < na) env = i / na; else e *= de;
    o[i0 + i] += flt.run(r() * 2 - 1) * g * env;
  }
  return o;
}

export function swellNoise(o: Float32Array, r: Rng, len: number, f: number, to: number, q: number, gain: number, at = 0) {
  const flt = new Biquad('bp', f, q, RATE), i0 = Math.round(at * RATE), n = Math.min(o.length - i0, Math.round(len * RATE));
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if ((i & 63) === 0) flt.set('bp', f * (to / f) ** u, q, RATE);
    o[i0 + i] += flt.run(r() * 2 - 1) * gain * u * u * u * Math.min(1, (n - i) / 120);
  }
  return o;
}

export function string(o: Float32Array, f: number, r: Rng, decay: number, bright: number, pick = 0.18, gain = 1, at = 0, damp = 0.3) {
  const c = clamp(damp * (220 / f) ** 0.5, 0.08, 0.5);
  const len = RATE / f - c, N = Math.max(4, Math.floor(len - 0.1)), frac = len - N, ap = (1 - frac) / (1 + frac);
  const line = new Float64Array(N), ex = new Float64Array(N);
  let z = 0;
  const lp = 0.08 + bright * 0.9;
  for (let i = 0; i < N; i++) { z += (r() * 2 - 1 - z) * lp; ex[i] = z; }
  const off = Math.max(1, Math.round(N * pick));
  let mean = 0, pk = 0;
  for (let i = 0; i < N; i++) { const body = 1 - Math.abs((i / N - 0.5) * 2); line[i] = ex[i] - ex[(i + off) % N] * 0.8 + (body - 0.5) * (0.6 - bright * 0.5) * 0.6; mean += line[i]; }
  mean /= N;
  for (let i = 0; i < N; i++) { line[i] -= mean; pk = Math.max(pk, Math.abs(line[i])); }
  for (let i = 0; i < N; i++) line[i] /= pk || 1;
  const g = Math.min(0.99995, 0.001 ** (1 / (decay * f)));
  const i0 = Math.round(at * RATE);
  let prev = 0, x1 = 0, y1 = 0, k = 0;
  for (let i = i0; i < o.length; i++) {
    const x = line[k], avg = (x * (1 - c) + prev * c) * g; prev = x;
    const y = ap * (avg - y1) + x1; x1 = avg; y1 = y;
    line[k] = y; if (++k === N) k = 0;
    o[i] += x * gain * (i - i0 < 24 ? (i - i0) / 24 : 1);
  }
  return o;
}

export function eq(o: Float32Array, kind: 'lp' | 'hp' | 'bp', f: number, q = 0.7) {
  const flt = new Biquad(kind, f, q, RATE);
  for (let i = 0; i < o.length; i++) o[i] = flt.run(o[i]);
  return o;
}

export function body(o: Float32Array, f: number, q: number, gain: number) {
  const flt = new Biquad('bp', f, q, RATE);
  for (let i = 0; i < o.length; i++) o[i] += flt.run(o[i]) * gain;
  return o;
}

export function saturate(o: Float32Array, k: number, bias = 0) {
  let p = 1e-6;
  for (let i = 0; i < o.length; i++) p = Math.max(p, Math.abs(o[i]));
  const b = soft(bias);
  for (let i = 0; i < o.length; i++) o[i] = soft((o[i] / p) * k + bias) - b;
  return o;
}

export function tremolo(o: Float32Array, hz: number, depth: number) {
  for (let i = 0; i < o.length; i++) o[i] *= 1 - depth * 0.5 + depth * 0.5 * sin1((i * hz) / RATE);
  return o;
}

export function metal(o: Float32Array, r: Rng, f: number, hp: number, decay: number, gain: number, hiss = 0.5, at = 0) {
  const ratios = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523], f1 = new Biquad('hp', hp, 0.8, RATE), f2 = new Biquad('bp', hp * 1.1, 0.9, RATE);
  const ph = ratios.map(() => r()), inc = ratios.map((k) => (f * k) / RATE), i0 = Math.round(at * RATE), de = Math.exp(-1 / (decay * RATE));
  let e = 1;
  for (let i = i0; i < o.length && e > 2e-3; i++) {
    let x = 0;
    for (let k = 0; k < 6; k++) { ph[k] += inc[k]; if (ph[k] >= 1) ph[k] -= 1; x += ph[k] < 0.5 ? 0.33 : -0.33; }
    x = x * (1 - hiss) + (r() * 2 - 1) * hiss;
    const y = f1.run(x);
    o[i] += (y + f2.run(y)) * e * gain;
    e *= de;
  }
  return o;
}
