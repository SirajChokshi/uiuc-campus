import { Biquad, TAU, midiHz, type Synth } from '../dsp.ts';

export const hz = (semi: number) => midiHz(74 + semi);

const onset = (i: number, n: number) => (i >= n ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * i) / n));
const at = (s: Synth, t: number) => Math.max(0, Math.round(t * s.rate));

export function partial(s: Synth, t: number, f: number, amp: number, decay: number, attack = 0.002, fall = 0) {
  if (f > s.rate * 0.42) return;
  const b = s.buf, i0 = at(s, t), na = Math.max(1, Math.round(attack * s.rate));
  const n = Math.min(b.length - i0, Math.round((decay * 6.5 + attack) * s.rate)), g = Math.exp(-1 / (decay * s.rate));
  const w = (TAU * f) / s.rate, head = Math.min(n, fall ? Math.max(na, Math.round(0.025 * s.rate)) : na), k = 1 / (0.006 * s.rate);
  let ph = 0, e = amp;
  for (let i = 0; i < head; i++) {
    b[i0 + i] += Math.sin(ph) * e * onset(i, na);
    ph += fall ? w * (1 + fall * Math.exp(-i * k)) : w;
    if (i >= na) e *= g;
  }
  const cw = Math.cos(w) * g, sw = Math.sin(w) * g;
  let re = Math.cos(ph) * e, im = Math.sin(ph) * e;
  for (let i = i0 + head, end = i0 + n; i < end; i++) {
    b[i] += im;
    const r = re * cw - im * sw; im = re * sw + im * cw; re = r;
  }
}

export function grain(s: Synth, t: number, f: number, amp: number, decay: number, q = 1.2, attack = 0.0006) {
  const b = s.buf, i0 = at(s, t), na = Math.max(1, Math.round(attack * s.rate));
  const n = Math.min(b.length - i0, Math.round((decay * 7 + attack) * s.rate)), g = Math.exp(-1 / (decay * s.rate));
  const flt = new Biquad('bp', f, q, s.rate), k = amp * Math.sqrt((s.rate / 2) / (f / q)) * 0.7;
  let e = k;
  for (let i = 0; i < n; i++) {
    b[i0 + i] += flt.run(s.rng() * 2 - 1) * e * onset(i, na);
    if (i >= na) e *= g;
  }
}

export function tock(s: Synth, t: number, f: number, amp: number, o: { body?: number; edge?: number; len?: number } = {}) {
  const len = o.len ?? 1, body = o.body ?? 1, edge = o.edge ?? 1;
  partial(s, t, f, amp, 0.0075 * len, 0.0012, 0.3);
  partial(s, t, f * 2.31, amp * 0.45, 0.005 * len, 0.0008, 0.15);
  partial(s, t, f * 0.45, amp * 0.5 * body, 0.011 * len, 0.0018, 0.4);
  grain(s, t, f * 1.7, amp * 0.9, 0.005 * len, 2.5, 0.0008);
  grain(s, t, f * 4, amp * 0.8 * edge, 0.003 * len, 1.1);
}

export function latch(s: Synth, t: number, f: number, amp: number) {
  grain(s, t, f, amp * 1.3, 0.004, 1.4, 0.0004);
  grain(s, t, f * 0.5, amp * 1.1, 0.007, 2.2, 0.0005);
  partial(s, t, f * 0.83, amp * 0.3, 0.008, 0.0005);
  partial(s, t, f * 1.37, amp * 0.18, 0.006, 0.0005);
}

export function glass(s: Synth, t: number, semi: number, amp: number, ring = 0.22, bright = 1) {
  const f = hz(semi), a = 0.004;
  const d = ring * Math.min(1.3, (900 / f) ** 0.5), v = amp * Math.min(1.15, (900 / f) ** 0.3);
  partial(s, t, f, v, d, a);
  partial(s, t, f * 1.0025, v * 0.4, d * 1.1, a * 2);
  partial(s, t, f * 2.003, v * 0.3, d * 0.6, a);
  partial(s, t, f * 2.76, v * 0.22 * bright, d * 0.3, 0.002);
  partial(s, t, f * 4.07, v * 0.08 * bright, d * 0.15, 0.0015);
  partial(s, t, f * 5.4, v * 0.07 * bright, 0.015, 0.001);
}

export function warm(s: Synth, t: number, semi: number, amp: number, ring = 0.2, attack = 0.008, color = 0.8) {
  const f = hz(semi);
  partial(s, t, f, amp, ring, attack);
  partial(s, t, f * 2, amp * 0.4 * color, ring * 0.5, attack);
  partial(s, t, f * 3, amp * 0.16 * color * color, ring * 0.35, attack);
  if (color > 1) partial(s, t, f * 4, amp * 0.06 * color * color, ring * 0.3, attack);
}

export function glide(s: Synth, t: number, dur: number, f0: number, f1: number, amp: number, peak = 0.4) {
  const b = s.buf, i0 = at(s, t), n = Math.min(b.length - i0, Math.round(dur * s.rate)), r = Math.log(f1 / f0);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    ph += (TAU * f0 * Math.exp(r * u)) / s.rate;
    b[i0 + i] += Math.sin(ph) * amp * swell(u, peak);
  }
}

const swell = (u: number, peak: number) => {
  const x = u < peak ? u / peak : (1 - u) / (1 - peak);
  return x * x * (3 - 2 * x);
};

export function air(s: Synth, t: number, dur: number, f0: number, f1: number, amp: number, o: { q?: number; peak?: number; curve?: number } = {}) {
  const q = o.q ?? 1.3, peak = o.peak ?? 0.5, curve = o.curve ?? 1;
  const b = s.buf, i0 = at(s, t), n = Math.min(b.length - i0, Math.round(dur * s.rate)), r = Math.log(f1 / f0);
  const one = new Biquad('bp', f0, q, s.rate), two = new Biquad('bp', f0, q, s.rate);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if ((i & 15) === 0) {
      const f = f0 * Math.exp(r * u ** curve);
      one.set('bp', f, q, s.rate); two.set('bp', f, q, s.rate);
      k = amp * Math.sqrt((s.rate / 2) / (f / q)) * 1.1;
    }
    b[i0 + i] += two.run(one.run(s.rng() * 2 - 1)) * k * swell(u, peak);
  }
}

export function room(s: Synth, wet: number, time = 0.5, side = 0) {
  const b = s.buf, n = b.length, rate = s.rate;
  const ms = (x: number) => Math.max(1, Math.round(((x * (side ? 1.07 : 1)) / 1000) * rate));
  const pre = ms(9), src = new Float32Array(n), hp = new Biquad('hp', 350, 0.7, rate);
  for (let i = pre; i < n; i++) src[i] = hp.run(b[i - pre]);
  for (const d of [4.7, 7.3, 11.9]) {
    const D = ms(d), line = new Float32Array(D);
    for (let i = 0, k = 0; i < n; i++) {
      const z = line[k], v = src[i] + z * 0.6;
      line[k] = v; src[i] = z - v * 0.6;
      if (++k === D) k = 0;
    }
  }
  const [n0, n1, n2, n3] = [23.3, 29.9, 37.1, 43.7].map(ms);
  const l0 = new Float32Array(n0), l1 = new Float32Array(n1), l2 = new Float32Array(n2), l3 = new Float32Array(n3);
  const [f0, f1, f2, f3] = [n0, n1, n2, n3].map((l) => 10 ** ((-3 * l) / rate / time));
  const damp = 1 - Math.exp((-TAU * 5500) / rate);
  let i0 = 0, i1 = 0, i2 = 0, i3 = 0, a = 0, c = 0, d = 0, e = 0;
  for (let i = 0; i < n; i++) {
    a += (l0[i0] - a) * damp; c += (l1[i1] - c) * damp; d += (l2[i2] - d) * damp; e += (l3[i3] - e) * damp;
    const A = a * f0, C = c * f1, D = d * f2, E = e * f3, h = src[i] + (A + C + D + E) * 0.5;
    l0[i0] = h - A; l1[i1] = h - C; l2[i2] = h - D; l3[i3] = h - E;
    if (++i0 === n0) i0 = 0; if (++i1 === n1) i1 = 0; if (++i2 === n2) i2 = 0; if (++i3 === n3) i3 = 0;
    b[i] += (A - C + D - E) * wet;
  }
}
