import { Biquad, Synth, TAU, clamp, type FilterKind, type Rng } from '../dsp.ts';

export class Svf {
  private a1 = 0; private a2 = 0; private a3 = 0; private k = 1;
  private s1 = 0; private s2 = 0;
  low = 0; band = 0;
  private rate: number;
  constructor(rate: number, f = 1000, q = 1) { this.rate = rate; this.set(f, q); }
  set(f: number, q: number) {
    const g = Math.tan((Math.PI * clamp(f, 20, this.rate * 0.45)) / this.rate);
    this.k = 1 / q; this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
    return this;
  }
  run(x: number) {
    const v3 = x - this.s2, v1 = this.a1 * this.s1 + this.a2 * v3, v2 = this.s2 + this.a2 * this.s1 + this.a3 * v3;
    this.s1 = 2 * v1 - this.s1; this.s2 = 2 * v2 - this.s2;
    this.low = v2; this.band = v1 * this.k;
    return this.band;
  }
}

export function white(rng: Rng) { let h = (rng() * 4294967296) >>> 0 || 1; return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return (h >>> 0) / 2147483648 - 1; }; }

const GLOTTIS = Float32Array.from({ length: 1025 }, (_, i) => {
  let v = 0;
  for (let h = 1; h <= 40; h++) v += (Math.sin((TAU * h * i) / 1024 + h * h * 0.3) / h ** 1.15);
  return v;
});

export class Canvas {
  readonly voices: Synth['voices'];
  readonly b: Float32Array; readonly n: number; readonly rate: number; readonly rng: Rng; readonly w: () => number; readonly wrap: boolean;
  constructor(s: Synth | Canvas, wrap = true) {
    this.voices = s.voices; this.rate = s.rate; this.rng = s.rng; this.w = white(s.rng); this.wrap = wrap;
    this.b = s instanceof Canvas ? new Float32Array(s.n) : s.buf; this.n = this.b.length;
  }
  get dur() { return this.n / this.rate; }
  r(a: number, b: number) { return a + (b - a) * this.rng(); }
  at(t: number) { const i = Math.round(t * this.rate); return this.wrap ? ((i % this.n) + this.n) % this.n : Math.max(0, i); }
  len(i0: number, dur: number) { const m = Math.round(dur * this.rate); return this.wrap ? Math.min(m, this.n) : Math.min(m, this.n - i0); }
  child() { return new Canvas(this, this.wrap); }

  curve(points: number, lo: number, hi: number) {
    const p = Float32Array.from({ length: points }, () => this.r(lo, hi));
    return (u: number) => { const x = (((u % 1) + 1) % 1) * points, i = Math.floor(x) % points, f = x - Math.floor(x), k = f * f * (3 - 2 * f); return p[i] + (p[(i + 1) % points] - p[i]) * k; };
  }

  rms() { let s = 0; for (let i = 0; i < this.n; i++) s += this.b[i] * this.b[i]; return Math.sqrt(s / this.n) || 1e-9; }
  add(c: Canvas, level: number) { const g = level / c.rms(); for (let i = 0; i < this.n; i++) this.b[i] += c.b[i] * g; return this; }

  air(kind: FilterKind, f: number, q: number, level: number, mod?: (u: number) => number, sweep?: (u: number) => number) {
    const flt = new Svf(this.rate, f, q), tmp = new Float32Array(this.n), w = this.w;
    let g = 1, ss = 0;
    const step = (i: number) => {
      if ((i & 63) === 0) { const u = i / this.n; if (mod) g = mod(u); if (sweep) flt.set(sweep(u), q); }
      const x = w(), bp = flt.run(x);
      return (kind === 'bp' ? bp : kind === 'lp' ? flt.low : x - flt.low) * g;
    };
    for (let i = Math.max(0, this.n - 2048); i < this.n; i++) step(i);
    for (let i = 0; i < this.n; i++) { const v = step(i); tmp[i] = v; ss += v * v; }
    const k = level / (Math.sqrt(ss / this.n) || 1);
    for (let i = 0; i < this.n; i++) this.b[i] += tmp[i] * k;
    return this;
  }

  filter(kind: FilterKind, f: number, q = 0.7) {
    const flt = new Biquad(kind, f, q, this.rate);
    if (this.wrap) for (let i = Math.max(0, this.n - 4096); i < this.n; i++) flt.run(this.b[i]);
    for (let i = 0; i < this.n; i++) this.b[i] = flt.run(this.b[i]);
    return this;
  }

  ping(t: number, f: number, amp: number, decay: number, to = f, glide = decay * 2, attack = 0.001) {
    const i0 = this.at(t), m = this.len(i0, decay * 6), g = Math.exp(-1 / (decay * this.rate)), na = Math.max(1, attack * this.rate);
    let e = amp, ph = 0, j = i0;
    const k = Math.log(to / f) / Math.max(1, glide * this.rate), ng = glide * this.rate;
    let inc = (TAU * f) / this.rate;
    const mul = Math.exp(k);
    for (let i = 0; i < m; i++) {
      this.b[j] += Math.sin(ph) * e * (i < na ? i / na : 1);
      ph += inc; if (i < ng) inc *= mul; e *= g;
      if (++j === this.n) j = 0;
    }
  }

  burst(t: number, f: number, q: number, amp: number, decay: number, attack = 0.001, hold = 0) {
    const flt = new Svf(this.rate, f, q), i0 = this.at(t), m = this.len(i0, attack + hold + decay * 6);
    const na = Math.max(1, attack * this.rate), nh = na + hold * this.rate, g = Math.exp(-1 / (decay * this.rate));
    const norm = amp * Math.min(6, Math.sqrt(((this.rate / 2) * q) / (f * 1.57)));
    let e = 1, j = i0;
    for (let i = 0; i < m; i++) {
      this.b[j] += flt.run(this.w()) * norm * (i < na ? i / na : e);
      if (i > nh) e *= g;
      if (++j === this.n) j = 0;
    }
  }

  bubble(t: number, f: number, amp: number, rise = 0.1) {
    const d = 0.043 * f + 0.0014 * f ** 1.5;
    const decay = 1 / d;
    this.ping(t, f, amp, decay, f * (1 + rise * d * decay * 5), decay * 5, 0.0008);
  }

  whistle(t: number, dur: number, amp: number, f: (u: number) => number, harm = 0.06, env = (u: number) => Math.sin(Math.PI * u) ** 0.8) {
    const i0 = this.at(t), m = this.len(i0, dur), full = dur * this.rate;
    let ph = 0, j = i0, inc = 0;
    for (let i = 0; i < m; i++) {
      const u = i / full;
      if ((i & 7) === 0) inc = (TAU * f(u)) / this.rate;
      ph += inc;
      this.b[j] += (Math.sin(ph) + harm * Math.sin(2 * ph)) * env(u) * amp;
      if (++j === this.n) j = 0;
    }
  }

  reed(t: number, dur: number, f: number, to: number, amp: number, res: number, q = 1.5, a = 0.03, r = 0.08, vib = 0, vibHz = 5) {
    const i0 = this.at(t), m = this.len(i0, dur), flt = new Svf(this.rate, res, q), flt2 = new Svf(this.rate, res * 2.3, q);
    let ph = this.rng(), j = i0;
    for (let i = 0; i < m; i++) {
      const tt = i / this.rate, u = tt / dur;
      ph += (f * (to / f) ** u * (1 + vib * Math.sin(TAU * vibHz * tt))) / this.rate; ph -= Math.floor(ph);
      const x = GLOTTIS[(ph * 1024) | 0];
      this.b[j] += (flt.run(x) + 0.4 * flt2.run(x) + 0.15 * x) * amp * Math.min(1, tt / a, (dur - tt) / r);
      if (++j === this.n) j = 0;
    }
  }

  verb(size: number, wet: number, damp = 0.4) {
    const out = new Float32Array(this.n), k = this.rate / 44100;
    const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((l) => ({ d: new Float32Array(Math.round(l * k)), i: 0, z: 0 }));
    const fb = clamp(0.7 + size * 0.1, 0.6, 0.93);
    const run = (x: number) => {
      let s = 0;
      for (const c of combs) { const y = c.d[c.i]; c.z = y * (1 - damp) + c.z * damp; c.d[c.i] = x + c.z * fb; if (++c.i === c.d.length) c.i = 0; s += y; }
      return s * 0.12;
    };
    if (this.wrap) for (let i = Math.max(0, this.n - this.rate * 2); i < this.n; i++) run(this.b[i]);
    for (let i = 0; i < this.n; i++) out[i] = run(this.b[i]);
    for (const l of [556, 225]) {
      const d = new Float32Array(Math.round(l * k)); let p = 0;
      for (let pass = this.wrap ? 0 : 1; pass < 2; pass++) for (let i = pass ? 0 : Math.max(0, this.n - 4096); i < this.n; i++) {
        const y = d[p], o = y - out[i] * 0.5; d[p] = out[i] + y * 0.5; if (pass) out[i] = o; if (++p === d.length) p = 0;
      }
    }
    for (let i = 0; i < this.n; i++) this.b[i] = this.b[i] * (1 - wet * 0.5) + out[i] * wet * (1.6 - size * 0.3);
    return this;
  }
}


const V: Record<string, [number, number, number]> = {
  a: [750, 1220, 2500], e: [550, 1800, 2500], i: [320, 2200, 2900], o: [520, 900, 2400], u: [360, 1100, 2300],
  ae: [680, 1700, 2450], uh: [620, 1250, 2450], er: [490, 1350, 1700], ih: [420, 1950, 2550], aw: [600, 950, 2450],
};
const VOWEL = Object.values(V);
export { V as VOWELS };
type F3 = readonly [number, number, number];
const SONORANT: Record<string, [F3, number]> = { m: [[280, 1000, 2200], 0.35], n: [[280, 1500, 2500], 0.35], l: [[360, 1100, 2700], 0.6], r: [[420, 1150, 1550], 0.65], w: [[320, 700, 2300], 0.6], y: [[300, 2200, 3000], 0.6], b: [[250, 900, 2300], 0.12], d: [[250, 1700, 2600], 0.12], g: [[250, 2000, 2300], 0.1], v: [[300, 1100, 2300], 0.3] };
const FRIC: Record<string, [number, number, number]> = { s: [5200, 1.2, 0.5], sh: [2800, 1.5, 0.55], f: [3500, 0.6, 0.2], t: [3800, 1, 0.5], k: [2000, 2, 0.5], p: [900, 1, 0.45], h: [1500, 0.8, 0.25] };
const ONS = ['m', 'n', 'l', 'r', 'w', 'd', 'b', 's', 't', 'k', 'g', 'v', 'f', 'sh', 'h', 'y', 'p', '', 'd', 'n'];
const COD = ['n', 'l', 's', 't', 'm', 'r', ''];

interface Seg { d: number; f: F3; v: number; n: number; nf: number; nq: number }

export interface Talk { pitch: number; amp: number; rate?: number; exc?: number; scale?: number; rise?: number }

export function voice(c: Canvas, t: number, segs: Seg[], o: Talk) {
  const rate = c.rate, total = segs.reduce((s, g) => s + g.d, 0), i0 = c.at(t), m = c.len(i0, total);
  const sc = o.scale ?? c.voices.formants(o.pitch), exc = o.exc ?? 0.3;
  const F1 = new Svf(rate), F2 = new Svf(rate), F3f = new Svf(rate), N = new Svf(rate, 3000, 1);
  let f1 = segs[0].f[0], f2 = segs[0].f[1], f3 = segs[0].f[2], g1 = 0, gn = 0, ph = c.rng(), si = 0, left = segs[0].d, j = i0, inc = 0, jit = 0, nf = 0;
  const slew = 0.28, rise = o.rise ?? -0.12, accent = c.r(0.15, 0.5), tilt = 0.5 + exc * 0.7;
  for (let i = 0; i < m; i++) {
    if ((i & 31) === 0) {
      left -= (i ? 32 : 0) / rate;
      while (left <= 0 && si < segs.length - 1) left += segs[++si].d;
      const g = segs[si], u = i / (total * rate);
      f1 += (g.f[0] - f1) * slew; f2 += (g.f[1] - f2) * slew; f3 += (g.f[2] - f3) * slew;
      F1.set(f1 * sc * (1 + exc * 0.15), 4.5); F2.set(f2 * sc, 7); F3f.set(f3 * sc, 7);
      if (g.nf !== nf) { nf = g.nf; N.set(nf, g.nq); }
      if (c.rng() < 0.1) jit = c.r(-0.01, 0.01);
      const contour = 1 + rise * (u - 0.5) * 2 + (0.06 + exc * 0.12) * Math.exp(-(((u - accent) / 0.18) ** 2)) + 0.03 * Math.sin(u * total * 9);
      inc = (o.pitch * (contour + jit)) / rate;
    }
    const g = segs[si];
    g1 += (g.v - g1) * 0.006; gn += (g.n - gn) * 0.008;
    ph += inc; if (ph >= 1) ph -= 1;
    const w = c.w(), x = (GLOTTIS[(ph * 1024) | 0] + w * 0.08) * g1;
    const edge = Math.min(1, i / 200, (total * rate - i) / 400);
    c.b[j] += (F1.run(x) * 0.8 + F2.run(x) * tilt * 2.2 + F3f.run(x) * tilt * 1.6 + N.run(w) * gn * 0.6) * o.amp * edge;
    if (++j === c.n) j = 0;
  }
}

const vow = (d: number, f: F3, v = 1): Seg => ({ d, f, v, n: 0, nf: 3000, nq: 1 });
function cons(k: string, d: number, next: F3): Seg[] {
  if (SONORANT[k]) { const [f, v] = SONORANT[k]; const s: Seg[] = [{ d, f, v, n: k === 'v' ? 0.2 : 0, nf: 3000, nq: 1 }]; if ('bdg'.includes(k)) s.push({ d: 0.012, f, v: 0.2, n: 0.6, nf: f[1] * 1.5, nq: 1.5 }); return s; }
  const [nf, nq, n] = FRIC[k];
  if ('tkp'.includes(k)) return [{ d: d * 0.7, f: next, v: 0, n: 0, nf, nq }, { d: 0.03, f: next, v: 0, n: n * 1.6, nf, nq }];
  return [{ d: d * 1.4, f: next, v: 0, n, nf, nq }];
}

export function speak(c: Canvas, t: number, dur: number, o: Talk) {
  const segs: Seg[] = [], syl = 1 / (o.rate ?? 5);
  let used = 0;
  while (used < dur) {
    const word = 1 + Math.floor(c.rng() * 3);
    for (let k = 0; k < word && used < dur; k++) {
      const last = used + syl * 1.3 >= dur, v = VOWEL[Math.floor(c.rng() * VOWEL.length)], stress = k === 0 ? 1 : c.r(0.55, 0.8);
      const on = ONS[Math.floor(c.rng() * ONS.length)], vd = syl * (0.45 + stress * 0.35) * c.r(0.8, 1.25) * (last ? 1.5 : 1);
      const parts: Seg[] = on ? cons(on, syl * 0.28, v) : [];
      parts.push(vow(vd, v, stress));
      if (c.rng() < 0.25) parts.push(vow(vd * 0.5, c.rng() < 0.5 ? V.i : V.u, stress * 0.8));
      if (k === word - 1) { const co = COD[Math.floor(c.rng() * COD.length)]; if (co) parts.push(...cons(co, syl * 0.25, v)); }
      for (const p of parts) { segs.push(p); used += p.d; }
    }
    if (c.rng() < 0.12) { segs.push(vow(0.08, V.uh, 0)); used += 0.08; }
  }
  voice(c, t, segs, { rise: c.rng() < 0.15 ? 0.1 : -c.r(0.06, 0.16), ...o });
}

export const somePitch = (c: Canvas) => c.voices.voiceHz(c.rng());

export function babbleCrowd(c: Canvas, voices: number, o: { dur?: number; exc?: number; duty?: number; spread?: number } = {}) {
  const dur = o.dur ?? c.dur;
  for (let k = 0; k < voices; k++) {
    const pitch = somePitch(c), amp = 1 - c.rng() * (o.spread ?? 0.6), rate = c.r(4.2, 5.8), scale = c.voices.formants(pitch) * c.r(0.95, 1.05);
    let t = c.r(0, 2);
    const end = t + dur;
    while (t < end - 0.8) {
      const d = Math.min(c.r(0.8, 2.6), end - t - 0.3);
      if (c.rng() < (o.duty ?? 0.8)) speak(c, c.wrap ? t : t % dur, d, { pitch, amp, rate, scale, exc: o.exc });
      t += d + c.r(0.3, 1.4);
    }
  }
  return c;
}

export function mass(c: Canvas, level: number, bright = 1, mod?: (u: number) => number) {
  for (const [f, q, g] of [[420, 1.2, 1], [750, 1.6, 0.9], [1250, 1.8, 0.6 * bright], [2500, 2, 0.25 * bright]]) {
    const k = Math.round(c.dur * c.r(3, 6)), flutter = c.curve(Math.max(2, k), 0.6, 1.2);
    c.air('bp', f, q, level * g, (u) => flutter(u) * (mod ? mod(u) : 1));
  }
  return c;
}

export function laugh(c: Canvas, t: number, pitch: number, amp: number) {
  const n = 4 + Math.floor(c.rng() * 4), v = c.rng() < 0.6 ? V.a : V.e, segs: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const g = 1 - (i / n) * 0.7;
    segs.push({ d: 0.07, f: v, v: 0.05, n: 0.9 * g, nf: 1400, nq: 0.8 }, vow(c.r(0.08, 0.11), v, g), vow(0.05 + i * 0.008, v, 0));
  }
  voice(c, t, segs, { pitch: c.voices.shoutHz(pitch), amp, exc: 0.8, rise: -0.15, scale: c.voices.formants(pitch) });
  return c;
}

export function call(c: Canvas, t: number, pitch: number, amp: number, vowels: string[], len = 0.3) {
  const segs: Seg[] = [];
  for (const v of vowels) segs.push(vow(len, V[v]), vow(len * 0.25, V[v], 0.15));
  voice(c, t, segs, { pitch: c.voices.shoutHz(pitch), amp, exc: 1, rise: -0.1, scale: c.voices.formants(pitch) + 0.02 });
}


export function step(c: Canvas, t: number, amp: number, hard = 1) {
  c.burst(t, c.r(150, 260), 1.2, amp * 0.7, 0.018, 0.003);
  c.burst(t + 0.004, c.r(1200, 2400), 1, amp * 0.6 * hard, 0.012, 0.002);
  c.burst(t + c.r(0.06, 0.1), c.r(700, 1300), 1, amp * 0.4 * hard, 0.02, 0.006);
}

export type Bird = 'robin' | 'sparrow' | 'wren' | 'chickadee' | 'cardinal' | 'blackbird' | 'chirps';
export function bird(c: Canvas, kind: Bird, t: number, amp: number) {
  const k = c.r(0.93, 1.08), t0 = t;
  switch (kind) {
    case 'robin':
      for (let i = 0; i < 4; i++) {
        const f = c.r(2200, 2800) * k, up = i % 2 ? -0.2 : 0.25;
        for (let n = 0; n < 2; n++) { c.whistle(t, 0.13, amp, (u) => f * (1 + up * Math.sin(Math.PI * u * 0.8) + n * 0.08 + 0.02 * Math.sin(u * 30))); t += 0.17; }
        t += c.r(0.12, 0.25);
      }
      break;
    case 'sparrow':
      for (let i = 0; i < 3; i++) { c.whistle(t, 0.09, amp, (u) => 3400 * k * (1 - 0.05 * u)); t += 0.17; }
      for (let i = 0; i < 10; i++) { c.whistle(t, 0.035, amp * 0.8, (u) => 4800 * k * (1 - 0.35 * u), 0.15); t += 0.05; }
      for (let i = 0; i < 2; i++) { c.whistle(t + 0.06, 0.1, amp * 0.7, (u) => 2800 * k * (1 + 0.15 * u)); t += 0.14; }
      break;
    case 'wren':
      for (let i = 0; i < 16; i++) { const f = (5200 - i * 150) * k * c.r(0.9, 1.1); c.whistle(t, 0.06, amp * (0.6 + 0.4 * Math.sin((i / 16) * 3)), (u) => f * (1 + 0.2 * Math.sin(u * 5))); t += 0.085; }
      break;
    case 'chickadee':
      c.whistle(t, 0.35, amp, (u) => 3900 * k * (1 - 0.03 * u), 0.02, (u) => Math.min(1, u * 6, (1 - u) * 6)); t += 0.45;
      c.whistle(t, 0.14, amp * 0.9, () => 3350 * k, 0.02); c.whistle(t + 0.16, 0.22, amp * 0.8, () => 3300 * k, 0.02); t += 0.4;
      break;
    case 'cardinal':
      for (let i = 0; i < 6; i++) { c.whistle(t, 0.16, amp, (u) => (4200 - 2300 * u ** 0.7) * k, 0.1); t += 0.24 - i * 0.02; }
      break;
    case 'blackbird':
      c.whistle(t, 0.08, amp * 0.6, (u) => 2200 + 600 * u); t += 0.14;
      c.whistle(t, 0.1, amp * 0.7, (u) => 3000 - 500 * u); t += 0.16;
      c.whistle(t, 0.6, amp, (u) => (3300 + 500 * Math.sin(u * 3) + 450 * Math.sin(u * 180)) * k, 0.2); t += 0.6;
      break;
    case 'chirps':
      for (let i = 0, n = 2 + Math.floor(c.rng() * 4); i < n; i++) { c.whistle(t, 0.06, amp * c.r(0.6, 1), (u) => (3200 + 1600 * Math.sin(Math.PI * u)) * k, 0.2); t += c.r(0.25, 0.6); }
      break;
    default: { const never: never = kind; throw new Error(never); }
  }
  return t - t0;
}
