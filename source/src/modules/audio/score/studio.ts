
import { Biquad, clamp, fadeEdges, type Pcm } from '../dsp.ts';
import { RATE, Svf, sin1, soft } from './synth.ts';
import { sampleOf, type Drum, type Voice } from './voices.ts';

export interface Ev {
  id: Voice | Drum;
  midi: number;
  at: number;
  dur: number;
  vel: number;
  pan: number;
  verb: number;
  echo: number;
  pump: boolean;
  wide?: number;
  cents?: number;
}

export interface Mix {
  gain: number;
  room: number;
  delay: number; fb: number;
  tone: number;
  pump: number;
  wow?: number;
  wet?: number;
}

interface Channel { verb: number; echo: number; pump: boolean; pan: number; gain: number; wide: number; cents: number }
const FLAT: Channel = { verb: 0.15, echo: 0, pump: false, pan: 0, gain: 1, wide: 0, cents: 0 };

export class Track {
  readonly evs: Ev[] = [];
  private send: Channel = { ...FLAT };
  ch(o: Partial<Channel>) { this.send = { ...FLAT, ...o }; return this; }
  note(id: Voice, midi: number, at: number, dur: number, vel: number, pan = this.send.pan) {
    const s = this.send;
    if (vel > 0.01) this.evs.push({ id, midi: Math.round(clamp(midi, 24, 98)), at: Math.max(0, at), dur: Math.max(0.03, dur), vel: vel * s.gain, pan, verb: s.verb, echo: s.echo, pump: s.pump, wide: s.wide, cents: s.cents });
  }
  hit(id: Drum, at: number, vel: number, pan = this.send.pan) {
    const s = this.send;
    if (vel > 0.01) this.evs.push({ id, midi: 0, at: Math.max(0, at), dur: 0, vel: vel * s.gain, pan, verb: s.verb, echo: s.echo, pump: s.pump });
  }
  into(id: Drum, len: number, end: number, vel: number) { this.hit(id, end - len, vel); }
}

const KICKS = /^(kick|taiko$|heart)/;

export function reverb(inp: Float32Array, L: Float32Array, R: Float32Array, room: number, wet: number) {
  const k = (0.45 + room * 1.1) * (RATE / 24000), len = [1123, 1381, 1693, 2027].map((n) => Math.round(n * k) | 1);
  const rt = 0.6 + room * 2.6, g = len.map((n) => 0.001 ** (n / RATE / rt));
  const [a, b, c, d] = len.map((n) => new Float32Array(n));
  const ap1 = new Float32Array(Math.round(211 * k)), ap2 = new Float32Array(Math.round(347 * k));
  const [ga, gb, gc, gd] = g, norm = wet * Math.sqrt(1 - ga * ga) * 1.6;
  let ia = 0, ib = 0, ic = 0, id = 0, p1 = 0, p2 = 0, fa = 0, fb = 0, fc = 0, fd = 0, lo = 0;
  const damp = 0.55 - room * 0.15, pre = Math.round((0.008 + room * 0.02) * RATE);
  for (let i = pre; i < inp.length; i++) {
    let x = inp[i - pre];
    lo += (x - lo) * 0.05; x -= lo;
    let t = ap1[p1], v = x - 0.6 * t; ap1[p1] = v; x = t + 0.6 * v; if (++p1 === ap1.length) p1 = 0;
    t = ap2[p2]; v = x - 0.6 * t; ap2[p2] = v; x = t + 0.6 * v; if (++p2 === ap2.length) p2 = 0;
    fa += (a[ia] - fa) * damp; fb += (b[ib] - fb) * damp; fc += (c[ic] - fc) * damp; fd += (d[id] - fd) * damp;
    const s = (fa + fb + fc + fd) * 0.5;
    a[ia] = (fa - s) * ga + x; b[ib] = (fb - s) * gb - x; c[ic] = (fc - s) * gc + x; d[id] = (fd - s) * gd - x;
    if (++ia === a.length) ia = 0; if (++ib === b.length) ib = 0; if (++ic === c.length) ic = 0; if (++id === d.length) id = 0;
    L[i] += (fa + fc * 0.6 - fd * 0.4) * norm; R[i] += (fb - fd * 0.6 + fc * 0.3) * norm;
  }
}

export function mixdown(evs: readonly Ev[], length: number, m: Mix, maxTail = 2.6): Pcm {
  let end = length;
  const smp = evs.map((e) => {
    const s = sampleOf(e.id, e.midi), full = s.data.length / RATE / s.ratio;
    end = Math.max(end, e.at + Math.min(full, s.rel ? e.dur + s.rel * 1.5 : full));
    return s;
  });
  const N = Math.ceil(Math.min(length + maxTail, end + 0.4 + m.room * 1.8) * RATE);
  const L = new Float32Array(N), R = new Float32Array(N), V = new Float32Array(N), E = new Float32Array(N);
  const pumping = m.pump > 0 && evs.some((e) => e.pump);
  const PL = pumping ? new Float32Array(N) : L, PR = pumping ? new Float32Array(N) : R;
  let echoed = false;

  evs.forEach((e, idx) => {
    const { data, rel } = smp[idx], ratio = e.cents ? smp[idx].ratio * 2 ** (e.cents / 1200) : smp[idx].ratio;
    const o = Math.round(e.at * RATE);
    let pos = 0;
    const srcLen = Math.floor((data.length - 1) / ratio), hold = rel ? Math.round(e.dur * RATE) : srcLen, rl = Math.max(1, Math.round(rel * RATE));
    const n = Math.min(srcLen, hold + rl * 1.6);
    if (o >= N) return;
    const w = Math.round(((e.wide ?? 0) * RATE) / 1000), flip = idx % 2 === 1, oL = flip ? w : 0, oR = flip ? 0 : w;
    const th = (clamp(e.pan, -1, 1) + 1) * Math.PI / 4, gl = Math.cos(th) * 1.41 * e.vel, gr = Math.sin(th) * 1.41 * e.vel;
    const dl = e.pump && pumping ? PL : L, dr = e.pump && pumping ? PR : R;
    const vs = e.verb * e.vel, es = m.delay ? e.echo * e.vel : 0;
    if (es) echoed = true;
    const stop = Math.min(n, N - o - w);
    const dark = e.midi && e.vel < 0.6 && e.midi > 52 ? 0.5 + e.vel * 0.8 : 1;
    let z = 0;
    const same = ratio === 1, fade = 1 / (rl * 1.6);
    for (let i = 0; i < stop; i++, pos += ratio) {
      let x: number;
      if (same) x = data[i]; else { const j = pos | 0; x = data[j] + (data[j + 1] - data[j]) * (pos - j); }
      if (dark < 1) x = z += (x - z) * dark;
      if (i > hold) { const u = 1 - (i - hold) * fade; x *= u * u; }
      const k = o + i;
      dl[k + oL] += x * gl; dr[k + oR] += x * gr;
      V[k] += x * vs;
      if (es) E[k] += x * es;
    }
  });

  if (pumping) {
    const env = new Float32Array(N).fill(1), rec = Math.round(0.28 * RATE), att = 120;
    for (const e of evs) if (!e.midi && KICKS.test(e.id)) {
      const o = Math.round(e.at * RATE), depth = m.pump * Math.min(1, e.vel);
      for (let i = 0; i < rec && o + i < N; i++) {
        const u = i < att ? i / att : (1 - (i - att) / (rec - att)) ** 2;
        env[o + i] = Math.min(env[o + i], 1 - depth * u);
      }
    }
    for (let i = 0; i < N; i++) { L[i] += PL[i] * env[i]; R[i] += PR[i] * env[i]; }
  }

  if (echoed) {
    const D = Math.round(m.delay * RATE), el = new Float32Array(N), er = new Float32Array(N);
    let fl = 0, fr = 0;
    for (let i = D; i < N; i++) {
      fl += (E[i - D] + er[i - D] * m.fb - fl) * 0.45; el[i] = fl;
      fr += (el[i - D] * m.fb - fr) * 0.45; er[i] = fr;
      L[i] += fl; R[i] += fr * 1.2;
    }
  }
  reverb(V, L, R, m.room, m.wet ?? 1);

  const fl = new Svf(m.tone), fr = new Svf(m.tone), hl = new Biquad('hp', 32, 0.7, RATE), hr = new Biquad('hp', 32, 0.7, RATE);
  if (m.wow) wow(L, R, m.wow);
  const tone = m.tone < RATE * 0.4, g = m.gain;
  for (let i = 0; i < N; i++) {
    let l = hl.run(L[i]) * g, r = hr.run(R[i]) * g;
    if (tone) { l = fl.lp(l); r = fr.lp(r); }
    L[i] = limit(l); R[i] = limit(r);
  }
  fadeEdges(L, RATE, 0, 0.25); fadeEdges(R, RATE, 0, 0.25);
  return { rate: RATE, ch: [L, R] };
}

const limit = (x: number) => { const a = x < 0 ? -x : x; return a < 0.45 ? x : Math.sign(x) * (0.45 + 0.4 * soft((a - 0.45) / 0.4)); };

function wow(L: Float32Array, R: Float32Array, depth: number) {
  const sl = L.slice(), sr = R.slice(), span = depth * RATE * 0.002;
  for (let i = 0; i < L.length; i++) {
    const d = span * (1.2 + sin1(i / RATE * 0.9) + 0.15 * sin1(i / RATE * 6)), p = Math.max(0, i - d), j = p | 0, f = p - j, j2 = Math.min(L.length - 1, j + 1);
    L[i] = sl[j] + (sl[j2] - sl[j]) * f; R[i] = sr[j] + (sr[j2] - sr[j]) * f;
  }
}
