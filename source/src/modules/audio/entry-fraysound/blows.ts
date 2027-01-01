
import { Biquad, Synth, TAU, clamp, loudness, mulberry, peakOf, type FilterKind } from '../dsp.ts';

export const BLOW_RATE = 24000;
const R = BLOW_RATE;

export const LAYERS = ['punch', 'punch_heavy', 'kick', 'hurt', 'block', 'melee_snap', 'melee_knock', 'melee_body', 'melee_weight', 'melee_guard', 'melee_floor', 'melee_slip', 'melee_heave'] as const;
export type Layer = (typeof LAYERS)[number];
export type Layers = Partial<Record<Layer, Float32Array[]>>;

export type BlowKind = 'light' | 'ribs' | 'taken' | 'heavy' | 'block' | 'floor' | 'ko' | 'counter' | 'finale';
export const BLOWS: Record<BlowKind, { vars: number; level: number; dur: number }> = {
  light: { vars: 10, level: 0.145, dur: 0.24 },
  ribs: { vars: 6, level: 0.15, dur: 0.26 },
  taken: { vars: 6, level: 0.14, dur: 0.26 },
  block: { vars: 6, level: 0.095, dur: 0.2 },
  heavy: { vars: 8, level: 0.205, dur: 0.5 },
  floor: { vars: 5, level: 0.23, dur: 0.75 },
  ko: { vars: 3, level: 0.24, dur: 0.9 },
  counter: { vars: 4, level: 0.085, dur: 0.6 },
  finale: { vars: 2, level: 0.1, dur: 1.6 },
};

const filt = (x: Float32Array, kind: FilterKind, f: number, q = 0.7) => { const b = new Biquad(kind, f, q, R); for (let i = 0; i < x.length; i++) x[i] = b.run(x[i]); return x; };
const level = (x: Float32Array) => loudness({ rate: R, ch: [x] });

function peakAt(x: Float32Array) {
  const w = R / 200; let best = 0, at = 0;
  for (let i = 0; i + w <= x.length; i += w) { let s = 0; for (let j = i; j < i + w; j++) s += x[j] * x[j]; if (s > best) { best = s; at = i; } }
  return at;
}

function plain(l: Layer, i: number): Float32Array {
  const s = new Synth(0.4, mulberry(i * 31 + 5, l), R), v = s.rand(0.9, 1.1);
  const drum = (f: number, d: number, g: number) => s.tone(f * 2.2 * v, { to: f * v, glide: d * 0.6, d, a: 0.001, amp: g });
  const hit = (f: number, d: number, g: number, q = 0.8) => s.noise({ f: f * v, q, d, a: 0.0008, amp: g });
  switch (l) {
    case 'punch': drum(150, 0.025, 0.8); hit(700, 0.015, 0.7); hit(2200, 0.006, 0.3); break;
    case 'punch_heavy': case 'kick': drum(110, 0.045, 0.9); hit(600, 0.025, 0.8); hit(2000, 0.01, 0.35); break;
    case 'hurt': case 'melee_body': drum(120, 0.04, 0.9); hit(350, 0.03, 0.7, 1.2); break;
    case 'block': case 'melee_guard': drum(220, 0.025, 0.8); hit(500, 0.02, 0.7, 1.6); break;
    case 'melee_snap': hit(2600, 0.01, 0.8, 0.7); hit(1200, 0.012, 0.5); break;
    case 'melee_knock': drum(180, 0.025, 0.8); hit(450, 0.025, 0.8, 1); break;
    case 'melee_weight': drum(70, 0.07, 1); hit(220, 0.05, 0.4); break;
    case 'melee_floor': drum(85, 0.07, 1); hit(420, 0.035, 0.7); break;
    case 'melee_slip': case 'melee_heave': s.noise({ dur: 0.3, f: 500 * v, to: 1400, q: 1.2, a: 0.001, mod: (u) => Math.sin(Math.PI * u) ** 2 }); break;
    default: { const never: never = l; throw new Error(never); }
  }
  return s.buf;
}

export function ready(raw: Layers): Record<Layer, Float32Array[]> {
  const out = {} as Record<Layer, Float32Array[]>;
  for (const l of LAYERS) {
    const air = l === 'melee_slip' || l === 'melee_heave';
    const cut = (raw[l] ?? []).flatMap((x) => {
      if (x.length < R * 0.05) return [];
      let from = 0;
      if (!air) {
        const at = Math.min(peakAt(x), R * 0.2), top = peakOf(x.subarray(at, at + 240));
        from = at; while (from > 0 && at - from < R * 0.03 && peakOf(x.subarray(Math.max(0, from - 48), from)) > top * 0.12) from -= 48;
        from = Math.max(0, from - 24);
      }
      const y = x.slice(from), g = level(y);
      if (!(g > 1e-4)) return [];
      for (let i = 0; i < y.length; i++) y[i] *= 0.1 / g;
      return [y];
    });
    out[l] = cut.length ? cut : [0, 1, 2].map((i) => { const y = plain(l, i), g = 0.1 / level(y); for (let j = 0; j < y.length; j++) y[j] *= g; return y; });
  }
  return out;
}

interface Put { speed?: number; hp?: number; lp?: number; hold?: number; fade?: number; back?: boolean }

class Mix {
  readonly s: Synth;
  private k: Record<Layer, Float32Array[]>;
  private i: number;
  private salt: number;
  constructor(k: Record<Layer, Float32Array[]>, kind: BlowKind, i: number) {
    this.k = k; this.i = i; this.salt = kind.length * 3 + kind.charCodeAt(0);
    this.s = new Synth(BLOWS[kind].dur, mulberry(i * 7919 + 11, kind), R);
  }
  r(a: number, b: number) { return this.s.rand(a, b); }
  take(l: Layer, n = 0) { const t = this.k[l], step = t.length % 2 ? 2 : 3; return t[(this.i * (t.length % step ? step : 1) + this.salt + n * 5 + l.length) % t.length]; }

  put(l: Layer, g: number, t = 0, o: Put = {}) {
    const src = this.take(l), speed = (o.speed ?? 1) * this.r(0.95, 1.05), out = this.s.buf, i0 = Math.round(t * R);
    const n = Math.min(out.length - i0, Math.floor((src.length - 1) / speed));
    const hp = o.hp ? new Biquad('hp', o.hp, 0.7, R) : null, lp = o.lp ? new Biquad('lp', o.lp, 0.7, R) : null;
    const hold = (o.hold ?? 9) * R, k = Math.exp(-1 / ((o.fade ?? 0.05) * R));
    let e = 1;
    for (let j = 0; j < n; j++) {
      const at = (o.back ? n - 1 - j : j) * speed, a = Math.floor(at);
      let v = src[a] + (src[a + 1] - src[a]) * (at - a);
      if (hp) v = hp.run(v);
      if (lp) v = lp.run(v);
      if (j > hold) e *= k;
      out[i0 + j] += v * g * e;
    }
  }
  thump(f0: number, f1: number, d: number, g: number, t = 0) {
    const out = this.s.buf, i0 = Math.round(t * R), n = Math.min(out.length - i0, Math.round(d * 6 * R));
    let ph = 0;
    for (let j = 0; j < n; j++) {
      const u = j / R, f = f1 + (f0 - f1) * Math.exp(-u / (d * 0.35));
      ph += (TAU * f) / R;
      out[i0 + j] += Math.sin(ph) * g * Math.exp(-u / d) * Math.min(1, j / 24);
    }
  }
  burst(f: number, q: number, d: number, g: number, t = 0, to = f) {
    const l = this.s.layer(Math.min(d * 6, this.s.dur - t));
    l.noise({ f, to, q, d, a: 0.0006, amp: 1 });
    const p = peakOf(l.buf) || 1;
    this.s.mix(l, t, g / p);
  }
  tail(g: number, len: number, tone = 1800) {
    const x = this.s.buf, src = x.slice(0, Math.round(0.12 * R)), wet = new Float32Array(x.length);
    for (const ms of [29.7, 37.1, 41.1, 43.7, 53.3]) {
      const D = Math.round((ms / 1000) * R), line = new Float32Array(D), fb = 0.001 ** (ms / 1000 / len), c = 1 - Math.exp((-TAU * tone) / R);
      let z = 0;
      for (let j = 0; j < x.length; j++) { const q = j % D, y = line[q]; z += (y - z) * c; line[q] = (j < src.length ? src[j] : 0) + z * fb; wet[j] += y; }
    }
    const k = (g * peakOf(x)) / (peakOf(wet) || 1);
    for (let j = 0; j < x.length; j++) x[j] += wet[j] * k * Math.min(1, j / (0.03 * R));
  }
  snapUp(lift: number, len = 0.012) {
    const x = this.s.buf, n = Math.min(x.length, Math.round(len * 3 * R));
    for (let j = 0; j < n; j++) x[j] *= 1 + lift * Math.exp(-j / (len * R));
  }
}

const MAKE: Record<BlowKind, (m: Mix, i: number) => void> = {
  light(m, i) {
    m.put(i % 3 === 2 ? 'kick' : 'punch', 1, 0, { speed: 1.06, hp: 100, hold: 0.07, fade: 0.05 });
    m.put('melee_knock', 0.6, 0, { speed: 1.08, hp: 160, hold: 0.06, fade: 0.04 });
    m.put('melee_snap', 0.55, 0, { speed: 1.05, hp: 1200 });
    m.thump(m.r(210, 250), 105, 0.028, 0.3);
    m.snapUp(0.6);
  },
  ribs(m) {
    m.put('melee_body', 1, 0, { speed: 1, hp: 80, hold: 0.05, fade: 0.04 });
    m.put('punch', 0.5, 0, { speed: 0.95, lp: 1500, hold: 0.04, fade: 0.03 });
    m.put('melee_snap', 0.22, 0, { speed: 0.85, lp: 4000 });
    m.thump(m.r(170, 200), 85, 0.035, 0.35);
    m.snapUp(0.5);
  },
  taken(m) {
    m.put('hurt', 0.9, 0, { speed: 0.92, lp: 2200, hold: 0.05, fade: 0.04 });
    m.put('melee_body', 0.7, 0, { speed: 0.9, lp: 1200, hold: 0.05, fade: 0.04 });
    m.put('melee_snap', 0.15, 0, { speed: 0.8, lp: 3000 });
    m.thump(m.r(150, 180), 75, 0.04, 0.25);
  },
  block(m) {
    m.put('melee_guard', 0.9, 0, { speed: 0.95, hp: 220, lp: 1300, hold: 0.03, fade: 0.025 });
    m.put('block', 0.7, 0.008, { speed: 1.05, hp: 250, lp: 1100, hold: 0.03, fade: 0.025 });
    const f = m.r(280, 420);
    m.burst(f, 4, 0.018, 0.5); m.burst(f * 1.9, 5, 0.01, 0.25, 0.01);
    m.burst(1600, 0.8, 0.03, 0.08, 0.015);
    filt(m.s.buf, 'hp', 180);
  },
  heavy(m, i) {
    m.put('punch_heavy', 1, 0, { speed: 0.92, hold: 0.12, fade: 0.1 });
    m.put(i % 2 ? 'kick' : 'melee_body', 0.6, 0.004, { speed: 0.85, lp: 2500 });
    m.put('melee_weight', 0.6, 0.003, { speed: 0.92 });
    m.put('melee_knock', 0.5, 0, { speed: 0.9 });
    m.put('melee_snap', 0.6, 0, { speed: 0.92 });
    m.thump(m.r(150, 175), 58, 0.06, 0.35);
    m.snapUp(0.7, 0.015);
    m.tail(0.14, 0.4, 1400);
  },
  floor(m) {
    m.put('punch_heavy', 1, 0, { speed: 0.86 });
    m.put('kick', 0.7, 0.006, { speed: 0.8 });
    m.put('melee_weight', 0.7, 0.004, { speed: 0.85 });
    m.put('melee_knock', 0.6, 0.002, { speed: 0.85 });
    m.put('melee_floor', 0.5, 0.01, { speed: 0.8, lp: 900, hold: 0.12, fade: 0.08 });
    m.put('melee_snap', 0.65, 0, { speed: 0.85 });
    m.burst(1800, 0.7, 0.02, 0.35);
    m.thump(m.r(140, 160), 48, 0.11, 0.45);
    m.snapUp(0.8, 0.018);
    m.tail(0.28, 0.8, 1300);
  },
  ko(m) {
    MAKE.floor(m, 0);
    m.put('melee_knock', 0.6, 0.012, { speed: 0.7 });
    m.thump(120, 40, 0.16, 0.35, 0.01);
  },
  counter(m) {
    m.put('melee_snap', 1, 0, { speed: 1.2, hp: 1500 });
    m.burst(3500, 0.9, 0.012, 0.6);
    const f = m.r(520, 600);
    m.s.bell(f, [[1, 1, 0.12], [1.5, 0.7, 0.1], [2.01, 0.4, 0.07], [2.76, 0.2, 0.04]], 0.004, 0.4, 0.002);
    m.thump(260, 90, 0.05, 0.35);
    m.put('melee_slip', 0.8, 0.02, { speed: 1.2, hp: 700 });
    m.tail(0.25, 0.5, 3000);
  },
  finale(m, i) {
    const s = m.s;
    m.thump(100, 38, 0.3, 0.5, 0.02);
    const l = s.layer(0.9);
    l.noise({ f: 1600, to: 180, q: 1.1, a: 0.001, mod: (u) => Math.sin(Math.PI * Math.min(1, u * 4) / 2) * (1 - u) ** 2 });
    s.mix(l, 0.05, 0.7 / (peakOf(l.buf) || 1));
    m.put('melee_heave', 0.6, 0.08, { speed: 0.6, lp: 1500 });
    const f = i ? 98 : 110;
    s.bell(f, [[1, 1, 0.5], [1.5, 0.6, 0.4], [2, 0.45, 0.3], [3, 0.2, 0.18], [4.02, 0.1, 0.1]], 0.03, 0.4, 0.02);
    m.tail(0.3, 1.4, 1400);
  },
};

export function mixBlow(k: Record<Layer, Float32Array[]>, kind: BlowKind, i: number): Float32Array {
  const m = new Mix(k, kind, i), x = m.s.buf, { level: want } = BLOWS[kind];
  MAKE[kind](m, i);
  filt(x, 'hp', 28);
  const g0 = want / (level(x) || 1), knee = 0.5;
  for (let j = 0; j < x.length; j++) { const v = x[j] * g0, a = Math.abs(v); x[j] = a < knee ? v : Math.sign(v) * (knee + 0.3 * Math.tanh((a - knee) / 0.3)); }
  const g = Math.min(want / (level(x) || 1), 0.95 / (peakOf(x) || 1)), end = Math.round(x.length * 0.2);
  for (let j = 0; j < x.length; j++) x[j] *= g * clamp((x.length - j) / end);
  return x;
}

export function split(x: Float32Array): [Float32Array, Float32Array] {
  const n = Math.min(x.length, Math.round(0.15 * R)), top = new Float32Array(n), body = x.slice(), b = new Biquad('hp', 1500, 0.7, R);
  for (let j = 0; j < n; j++) { top[j] = b.run(x[j]) * clamp((n - j) / (0.03 * R)); body[j] -= top[j]; }
  return [body, top];
}
