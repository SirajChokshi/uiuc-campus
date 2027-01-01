
import { formants, shoutHz, voiceHz } from './voice/synth.ts';

export const TAU = Math.PI * 2;
export type Rng = () => number;

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const midiHz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export function mulberry(seed: number, name = ''): Rng {
  let h = (seed ^ 2166136261) | 0;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(r: Rng, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];

export interface Pcm { rate: number; ch: Float32Array[] }

export type FilterKind = 'lp' | 'hp' | 'bp';

export class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0;
  private z1 = 0; private z2 = 0;
  constructor(kind: FilterKind, f: number, q: number, rate: number) { this.set(kind, f, q, rate); }
  set(kind: FilterKind, f: number, q: number, rate: number) {
    const w = (TAU * clamp(f, 15, rate * 0.45)) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (kind === 'lp') { this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; }
    else if (kind === 'hp') { this.b0 = (1 + c) / 2 / a0; this.b1 = -(1 + c) / a0; this.b2 = this.b0; }
    else { this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; }
    this.a1 = (-2 * c) / a0; this.a2 = (1 - al) / a0;
  }
  run(x: number) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

export type Wave = 'sine' | 'tri' | 'saw' | 'square';

export interface Env {
  t?: number;
  dur?: number;
  amp?: number;
  a?: number;
  d?: number;
  r?: number;
}
export interface ToneOpts extends Env {
  wave?: Wave;
  to?: number;
  glide?: number;
  vib?: [number, number];
  fm?: [number, number];
  lp?: number;
}
export interface NoiseOpts extends Env {
  f?: number;
  to?: number;
  q?: number;
  kind?: FilterKind;
  brown?: number;
  mod?: (u: number, t: number) => number;
}

function envAt(t: number, dur: number, a: number, d: number | undefined, r: number) {
  let e = t < a ? t / a : 1;
  if (d) e *= Math.exp(-Math.max(0, t - a) / d);
  const left = dur - t;
  if (left < r) e *= left / r;
  return e;
}

function blep(t: number, dt: number) {
  if (t < dt) { t /= dt; return t + t - t * t - 1; }
  if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
  return 0;
}

export class Synth {
  readonly buf: Float32Array;
  readonly rate: number;
  readonly rng: Rng;
  constructor(dur: number, rng: Rng, rate = 32000) {
    this.rate = rate; this.rng = rng;
    this.buf = new Float32Array(Math.max(1, Math.round(dur * rate)));
  }
  get dur() { return this.buf.length / this.rate; }
  rand(a: number, b: number) { return a + (b - a) * this.rng(); }
  readonly voices = { formants, shoutHz, voiceHz };

  private span(t = 0, dur?: number): [number, number, number] {
    const i0 = Math.max(0, Math.round(t * this.rate));
    const d = dur ?? this.dur - t;
    return [i0, Math.min(this.buf.length - i0, Math.round(d * this.rate)), d];
  }

  tone(f: number, o: ToneOpts = {}): this {
    const [, n, dur] = this.span(o.t, o.dur ?? (o.d ? o.d * 6 + (o.a ?? 0) : undefined));
    const i0 = Math.max(0, Math.round((o.t ?? 0) * this.rate));
    const amp = o.amp ?? 0.5, a = o.a ?? 0.003, r = o.r ?? Math.min(0.02, dur * 0.5), wave = o.wave ?? 'sine';
    const ratio = o.to ? o.to / f : 1, glide = o.glide ?? dur;
    const flt = o.lp ? new Biquad('lp', o.lp, 0.7, this.rate) : null;
    let ph = 0, mph = 0, fr = f;
    for (let i = 0; i < n; i++) {
      const t = i / this.rate;
      if ((i & 31) === 0) {
        fr = ratio === 1 ? f : f * ratio ** Math.min(1, t / glide);
        if (o.vib) fr *= 1 + o.vib[1] * Math.sin(TAU * o.vib[0] * t);
      }
      const dt = fr / this.rate;
      let s: number;
      if (wave === 'sine') {
        if (o.fm) { mph += dt * o.fm[0]; s = Math.sin(TAU * ph + o.fm[1] * Math.sin(TAU * mph)); }
        else s = Math.sin(TAU * ph);
      } else if (wave === 'tri') s = ph < 0.5 ? 4 * ph - 1 : 3 - 4 * ph;
      else if (wave === 'saw') s = 2 * ph - 1 - blep(ph, dt);
      else s = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep((ph + 0.5) % 1, dt);
      ph += dt; if (ph >= 1) ph -= Math.floor(ph);
      if (flt) s = flt.run(s);
      this.buf[i0 + i] += s * amp * envAt(t, dur, a, o.d, r);
    }
    return this;
  }

  noise(o: NoiseOpts = {}): this {
    const [i0, n, dur] = this.span(o.t, o.dur ?? (o.d ? o.d * 6 + (o.a ?? 0) : undefined));
    const f = o.f ?? 1000, kind = o.kind ?? 'bp', q = o.q ?? (kind === 'bp' ? 1 : 0.7);
    const a = o.a ?? 0.002, r = o.r ?? Math.min(0.02, dur * 0.5);
    const ratio = o.to ? o.to / f : 1, brown = o.brown ?? 0;
    const bw = kind === 'bp' ? f / q : kind === 'lp' ? f : this.rate / 2 - f;
    const amp = (o.amp ?? 0.5) * Math.min(8, Math.sqrt((this.rate / 2) / Math.max(40, bw))) * 0.6;
    const flt = new Biquad(kind, f, q, this.rate);
    let b = 0, m = 1;
    for (let i = 0; i < n; i++) {
      const t = i / this.rate;
      if ((i & 63) === 0) {
        if (ratio !== 1) flt.set(kind, f * ratio ** (t / dur), q, this.rate);
      }
      if (o.mod) m = o.mod(t / dur, t);
      let w = this.rng() * 2 - 1;
      if (brown) { b = b * 0.96 + w * 0.2; w = lerp(w, b, brown); }
      this.buf[i0 + i] += flt.run(w) * amp * m * envAt(t, dur, a, o.d, r);
    }
    return this;
  }

  bell(f: number, partials: readonly (readonly [number, number, number])[], t = 0, amp = 0.5, a = 0.002): this {
    const i0 = Math.max(0, Math.round(t * this.rate)), na = Math.max(1, Math.round(a * this.rate));
    for (const [ratio, pa, d] of partials) {
      const fr = f * ratio;
      if (fr > this.rate * 0.45) continue;
      const w = (TAU * fr) / this.rate, g = Math.exp(-1 / (d * this.rate));
      const A = pa * amp, n = Math.min(this.buf.length - i0, Math.round(d * 7 * this.rate));
      let re = A * Math.cos(w * 0.25), im = A * Math.sin(w * 0.25);
      const cw = Math.cos(w) * g, sw = Math.sin(w) * g;
      for (let i = 0; i < n; i++) {
        this.buf[i0 + i] += i < na ? (im * i) / na : im;
        const nr = re * cw - im * sw; im = re * sw + im * cw; re = nr;
      }
    }
    return this;
  }

  pluck(f: number, t = 0, dur = 1, amp = 0.5, bright = 0.5, sustain = 0.996): this {
    const [i0, n] = this.span(t, dur);
    const len = this.rate / f, N = Math.max(2, Math.floor(len)), frac = len - N, ap = (1 - frac) / (1 + frac);
    const line = new Float32Array(N);
    let z = 0;
    for (let i = 0; i < N; i++) { z += (this.rng() * 2 - 1 - z) * (0.15 + bright * 0.85); line[i] = z; }
    let prev = 0, apIn = 0, apOut = 0, k = 0;
    const rel = Math.min(n, Math.round(0.03 * this.rate));
    for (let i = 0; i < n; i++) {
      const x = line[k], avg = (x + prev) * 0.5 * sustain; prev = x;
      const y = ap * (avg - apOut) + apIn; apIn = avg; apOut = y;
      line[k] = y; if (++k === N) k = 0;
      const left = n - i;
      this.buf[i0 + i] += x * amp * (left < rel ? left / rel : 1) * (i < 32 ? i / 32 : 1);
    }
    return this;
  }

  grains(count: number, t: number, dur: number, o: NoiseOpts & { len?: number; spread?: number; fall?: number } = {}): this {
    const { len = 0.008, spread = 1, fall = 0, f = 2000, amp = 0.4, ...rest } = o;
    const { t: _t, d: _d, dur: _dur, ...nz } = rest;
    for (let i = 0; i < count; i++) {
      const u = this.rng() ** (1 + fall);
      this.noise({ q: 1.5, a: 0.0005, ...nz, t: t + u * dur, d: len * this.rand(0.5, 1.5), f: f * 2 ** this.rand(-spread, spread), amp: amp * this.rand(0.3, 1) * (fall ? 1 - u * 0.8 : 1) });
    }
    return this;
  }

  gen(fn: (u: number, t: number) => number, t = 0, dur?: number): this {
    const [i0, n, d] = this.span(t, dur);
    for (let i = 0; i < n; i++) { const tt = i / this.rate; this.buf[i0 + i] += fn(tt / d, tt); }
    return this;
  }

  mix(src: Float32Array | Synth, t = 0, amp = 1): this {
    const s = src instanceof Synth ? src.buf : src, [i0] = this.span(t);
    const n = Math.min(s.length, this.buf.length - i0);
    for (let i = 0; i < n; i++) this.buf[i0 + i] += s[i] * amp;
    return this;
  }

  filter(kind: FilterKind, f: number, q = 0.7): this {
    const flt = new Biquad(kind, f, q, this.rate);
    for (let i = 0; i < this.buf.length; i++) this.buf[i] = flt.run(this.buf[i]);
    return this;
  }

  drive(k: number): this {
    const p = peakOf(this.buf) || 1;
    for (let i = 0; i < this.buf.length; i++) this.buf[i] = Math.tanh((this.buf[i] / p) * k);
    return this;
  }

  echo(delay: number, fb = 0.35, damp = 3000): this {
    const D = Math.max(1, Math.round(delay * this.rate)), flt = new Biquad('lp', damp, 0.7, this.rate), b = this.buf;
    for (let i = D; i < b.length; i++) b[i] += flt.run(b[i - D]) * fb;
    return this;
  }

  layer(dur = this.dur) { return new Synth(dur, this.rng, this.rate); }
}

export function peakOf(b: Float32Array) {
  let p = 0;
  for (let i = 0; i < b.length; i++) { const v = Math.abs(b[i]); if (v > p) p = v; }
  return p;
}
export function rmsOf(b: Float32Array) {
  let s = 0;
  for (let i = 0; i < b.length; i++) s += b[i] * b[i];
  return Math.sqrt(s / Math.max(1, b.length));
}

export function loudness(p: Pcm, whole = false) {
  const win = Math.round(p.rate * 0.1);
  let best = 0;
  for (const b of p.ch) {
    const hp = new Biquad('hp', 120, 0.6, p.rate);
    let total = 0, acc = 0, prev = 0, mx = 0, cnt = 0;
    const half = win >> 1;
    for (let i = 0; i < b.length; i++) {
      const v = hp.run(b[i]), e = v * v;
      total += e; acc += e;
      if (++cnt === half) { mx = Math.max(mx, acc + prev); prev = acc; acc = 0; cnt = 0; }
    }
    mx = Math.max(mx, acc + prev);
    best = Math.max(best, Math.sqrt(whole ? total / b.length : mx / (half * 2)));
  }
  return best;
}

export function normalize(p: Pcm, target: number, whole = false, ceiling = 0.95) {
  const pk = Math.max(...p.ch.map(peakOf)), l = loudness(p, whole);
  if (pk < 1e-9) return p;
  const g = Math.min(target / Math.max(l, 1e-9), ceiling / pk);
  for (const b of p.ch) for (let i = 0; i < b.length; i++) b[i] *= g;
  return p;
}

export function fadeEdges(b: Float32Array, rate: number, fin = 0.0005, fout = 0.015) {
  const a = Math.min(b.length, Math.round(fin * rate)), z = Math.min(b.length, Math.round(fout * rate));
  for (let i = 0; i < a; i++) b[i] *= i / a;
  for (let i = 0; i < z; i++) b[b.length - 1 - i] *= i / z;
  return b;
}

export function crossfadeLoop(b: Float32Array, rate: number, xf: number) {
  const n = Math.round(xf * rate), len = b.length - n, out = b.slice(0, len);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    out[i] = b[i] * Math.sin((u * Math.PI) / 2) + b[len + i] * Math.cos((u * Math.PI) / 2);
  }
  return out;
}

export function wrapLoop(b: Float32Array, rate: number, len: number) {
  const n = Math.round(len * rate), out = new Float32Array(n);
  for (let i = 0; i < b.length; i++) out[i % n] += b[i];
  return out;
}

export function loopFilter(b: Float32Array, rate: number, kind: FilterKind, f: number, q = 0.7) {
  const flt = new Biquad(kind, f, q, rate);
  for (let i = Math.max(0, b.length - rate / 2) | 0; i < b.length; i++) flt.run(b[i]);
  for (let i = 0; i < b.length; i++) b[i] = flt.run(b[i]);
  return b;
}

export const loopHz = (f: number, len: number) => Math.max(1, Math.round(f * len)) / len;

export interface Levels { peak: number; rms: number; loudness: number; duration: number; finite: boolean }
export function measure(p: Pcm, whole = false): Levels {
  let finite = true, peak = 0, rms = 0;
  for (const b of p.ch) {
    for (let i = 0; i < b.length; i++) if (!Number.isFinite(b[i])) { finite = false; break; }
    peak = Math.max(peak, peakOf(b)); rms = Math.max(rms, rmsOf(b));
  }
  return { peak, rms, loudness: loudness(p, whole), duration: p.ch[0].length / p.rate, finite };
}
