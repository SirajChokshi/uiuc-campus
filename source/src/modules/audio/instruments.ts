import { formants } from './voice/synth.ts';
import { Biquad, Synth, TAU, midiHz } from './dsp.ts';

export type Partials = readonly (readonly [number, number, number])[];

export const TOWER: Partials = [[0.5, 0.55, 2.6], [1, 0.6, 1.9], [1.003, 0.3, 1.7], [1.19, 0.45, 1.3], [1.5, 0.18, 0.9], [2, 0.7, 1.1], [2.005, 0.3, 1], [2.52, 0.22, 0.6], [2.67, 0.18, 0.5], [3, 0.2, 0.4], [4.05, 0.14, 0.25], [5.4, 0.08, 0.12], [6.8, 0.05, 0.06]];
export const GLASS: Partials = [[1, 1, 0.45], [2, 0.3, 0.25], [3.01, 0.15, 0.15], [4.2, 0.08, 0.08]];
export const METAL: Partials = [[1, 0.6, 0.18], [1.47, 0.5, 0.14], [2.09, 0.45, 0.1], [2.83, 0.35, 0.08], [3.61, 0.25, 0.05], [5.13, 0.2, 0.03]];
export const WOOD: Partials = [[1, 1, 0.04], [2.4, 0.5, 0.02], [3.9, 0.25, 0.012]];
export const COIN: Partials = [[1, 1, 0.12], [1.52, 0.6, 0.09], [2.31, 0.4, 0.06], [3.1, 0.2, 0.03]];

export type Inst = 'epiano' | 'piano' | 'marimba' | 'vibes' | 'guitar' | 'nylon' | 'drive' | 'pad' | 'strings' | 'brass' | 'lead' | 'soft' | 'flute' | 'synthpluck' | 'organ' | 'sub' | 'bass' | 'upright' | 'synthbass' | '808';

export const INSTS: Record<Inst, (s: Synth, f: number, t: number, dur: number, amp: number) => void> = {
  epiano(s, f, t, dur, amp) {
    const n = Math.min(2.2, dur + 0.25);
    s.tone(f, { t, dur: n, amp, d: 0.9, r: 0.2 });
    s.tone(f, { t, dur: n, amp: amp * 0.5, d: 0.25, r: 0.15, fm: [1, 1.6] });
    s.tone(f * 7, { t, amp: amp * 0.06, d: 0.03 });
  },
  piano(s, f, t, dur, amp) {
    const n = Math.min(2.5, dur + 0.2);
    ([[1, 1, 1.1], [2.001, 0.5, 0.7], [3.003, 0.28, 0.45], [4.006, 0.16, 0.3], [5.01, 0.1, 0.2]] as const).forEach(([k, a, d]) => s.tone(f * k, { t, dur: n, amp: amp * a, d, r: 0.18 }));
    s.tone(f * 1.0015, { t, dur: n, amp: amp * 0.4, d: 0.9, r: 0.18 });
  },
  marimba(s, f, t, _d, amp) { s.bell(f, [[1, 1, 0.22], [3.93, 0.25, 0.04], [9.2, 0.06, 0.01]], t, amp); },
  vibes(s, f, t, _d, amp) { s.bell(f, [[1, 1, 0.7], [4, 0.18, 0.15], [10, 0.05, 0.02]], t, amp); },
  guitar(s, f, t, dur, amp) { s.pluck(f, t, Math.min(2, dur + 0.15), amp * 1.4, 0.45, 0.997); },
  nylon(s, f, t, dur, amp) { s.pluck(f, t, Math.min(1.6, dur + 0.1), amp * 1.6, 0.25, 0.995); },
  drive(s, f, t, dur, amp) {
    const n = Math.min(2, dur), l = s.layer(n + 0.05);
    for (const k of [1, 1.498, 2.003]) l.tone(f * k, { wave: 'saw', dur: n, amp: 0.4, a: 0.004, r: 0.04, lp: 2500 });
    l.drive(5).filter('lp', 2800).filter('hp', 90);
    s.mix(l, t, amp * 0.45);
  },
  pad(s, f, t, dur, amp) {
    for (const k of [0.994, 1, 1.006]) s.tone(f * k, { t, wave: 'saw', dur: dur + 0.4, amp: amp * 0.4, a: 0.3, r: 0.6, lp: 1100 });
  },
  strings(s, f, t, dur, amp) {
    for (const k of [0.996, 1.004]) s.tone(f * k, { t, wave: 'saw', dur: dur + 0.25, amp: amp * 0.5, a: 0.12, r: 0.35, lp: 2200, vib: [5.2, 0.004] });
  },
  brass(s, f, t, dur, amp) {
    for (const k of [0.998, 1.002]) s.tone(f * k, { t, wave: 'saw', dur: dur + 0.08, amp: amp * 0.55, a: 0.03, r: 0.12, lp: Math.min(4000, f * 6), vib: [5.5, 0.003] });
  },
  lead(s, f, t, dur, amp) {
    s.tone(f * 0.997, { t, wave: 'saw', dur: dur + 0.05, amp: amp * 0.45, a: 0.01, r: 0.08, lp: 3200, vib: [5.5, 0.004] });
    s.tone(f * 1.003, { t, wave: 'square', dur: dur + 0.05, amp: amp * 0.25, a: 0.01, r: 0.08, lp: 2400 });
  },
  soft(s, f, t, dur, amp) {
    s.tone(f, { t, wave: 'tri', dur: dur + 0.1, amp, a: 0.02, r: 0.15, vib: [4.8, 0.004] });
    s.tone(f * 2, { t, dur: dur + 0.1, amp: amp * 0.2, a: 0.02, d: 0.3 });
  },
  flute(s, f, t, dur, amp) {
    s.tone(f, { t, dur: dur + 0.05, amp, a: 0.05, r: 0.1, vib: [5, 0.005] });
    s.tone(f * 2, { t, dur: dur + 0.05, amp: amp * 0.15, a: 0.05, r: 0.1 });
    s.noise({ t, dur: dur + 0.05, f: f * 2, q: 3, amp: amp * 0.08, a: 0.04, r: 0.1 });
  },
  synthpluck(s, f, t, _d, amp) {
    s.tone(f, { t, wave: 'saw', amp: amp * 0.6, d: 0.08, lp: 4000 });
    s.tone(f, { t, wave: 'tri', amp: amp * 0.8, d: 0.18 });
  },
  organ(s, f, t, dur, amp) {
    ([[0.5, 0.4], [1, 1], [2, 0.5], [3, 0.3], [4, 0.25]] as const).forEach(([k, a]) => s.tone(f * k, { t, dur: dur + 0.06, amp: amp * a * 0.6, a: 0.01, r: 0.08, vib: [6.5, 0.002] }));
  },
  sub(s, f, t, dur, amp) {
    s.tone(f, { t, dur: dur + 0.04, amp, a: 0.006, r: 0.06 });
    s.tone(f * 2, { t, wave: 'tri', dur: dur + 0.04, amp: amp * 0.3, a: 0.006, r: 0.06 });
    s.tone(f * 3, { t, dur: dur + 0.04, amp: amp * 0.12, a: 0.006, r: 0.06 });
  },
  bass(s, f, t, dur, amp) {
    s.tone(f, { t, wave: 'saw', dur: dur + 0.04, amp: amp * 0.7, d: 0.5, r: 0.05, lp: 600 });
    s.tone(f, { t, dur: dur + 0.04, amp: amp * 0.7, d: 0.8, r: 0.05 });
  },
  upright(s, f, t, dur, amp) {
    s.tone(f, { t, to: f * 0.995, dur: dur + 0.05, amp, a: 0.008, d: 0.45, r: 0.06 });
    s.tone(f * 2, { t, wave: 'tri', dur: dur + 0.05, amp: amp * 0.45, a: 0.008, d: 0.2, r: 0.06 });
    s.tone(f * 3, { t, dur: dur + 0.05, amp: amp * 0.2, d: 0.1, r: 0.06 });
  },
  synthbass(s, f, t, dur, amp) {
    s.tone(f, { t, wave: 'saw', dur: dur + 0.03, amp: amp * 0.6, d: 0.12, r: 0.04, lp: 1400 });
    s.tone(f, { t, wave: 'square', dur: dur + 0.03, amp: amp * 0.5, r: 0.04, lp: 350 });
  },
  '808'(s, f, t, dur, amp) {
    s.tone(f * 1.8, { t, to: f, glide: 0.04, dur: dur + 0.1, amp, d: 0.7, r: 0.1 });
    s.tone(f * 2, { t, wave: 'tri', dur: dur + 0.1, amp: amp * 0.35, d: 0.3, r: 0.1 });
  },
};

export type Drum = 'kick' | 'boom' | 'snare' | 'clap' | 'hat' | 'open' | 'rim' | 'shaker' | 'ride' | 'crash' | 'tom' | 'brush';

export const DRUMS: Record<Drum, (s: Synth, t: number, amp: number) => void> = {
  kick(s, t, amp) { s.tone(150, { t, to: 48, glide: 0.08, amp, d: 0.12 }); s.noise({ t, f: 3000, amp: amp * 0.2, d: 0.004 }); },
  boom(s, t, amp) { s.tone(120, { t, to: 45, glide: 0.1, amp, d: 0.22 }); s.tone(180, { t, to: 90, glide: 0.05, wave: 'tri', amp: amp * 0.3, d: 0.04 }); },
  snare(s, t, amp) { s.tone(230, { t, to: 180, wave: 'tri', amp: amp * 0.6, d: 0.04 }); s.noise({ t, f: 2800, q: 0.6, amp: amp * 0.7, d: 0.06 }); },
  clap(s, t, amp) {
    for (let i = 0; i < 3; i++) s.noise({ t: t + i * 0.011, f: 1300, q: 1.2, amp: amp * 0.8, d: 0.006 });
    s.noise({ t: t + 0.03, f: 1200, q: 1, amp: amp * 0.8, d: 0.05 });
  },
  hat(s, t, amp) { s.noise({ t, kind: 'hp', f: 7000, amp: amp * 0.5, d: 0.015 }); },
  open(s, t, amp) { s.noise({ t, kind: 'hp', f: 6500, amp: amp * 0.4, d: 0.09 }); },
  rim(s, t, amp) { s.bell(1700, [[1, 0.6, 0.012], [0.27, 0.6, 0.015]], t, amp, 0.0005); },
  shaker(s, t, amp) { s.noise({ t, f: 6000, q: 1.5, amp: amp * 0.35, a: 0.015, d: 0.02 }); },
  ride(s, t, amp) { s.noise({ t, kind: 'hp', f: 6000, amp: amp * 0.25, d: 0.12 }); s.bell(3100, [[1, 0.15, 0.2], [1.43, 0.12, 0.15], [1.87, 0.1, 0.1]], t, amp); },
  crash(s, t, amp) { s.noise({ t, f: 5000, q: 0.5, amp: amp * 0.45, d: 0.35 }); },
  tom(s, t, amp) { s.tone(160, { t, to: 95, glide: 0.15, amp: amp * 0.9, d: 0.12 }); },
  brush(s, t, amp) { s.noise({ t, f: 3500, q: 0.8, amp: amp * 0.4, a: 0.02, d: 0.05 }); },
};

export function run(s: Synth, inst: Inst, notes: readonly number[], t: number, step: number, amp = 0.4, hold = 1) {
  notes.forEach((m, i) => { if (m > 0) INSTS[inst](s, midiHz(m), t + i * step, step * hold, amp); });
  return s;
}
export function chord(s: Synth, inst: Inst, notes: readonly number[], t: number, dur: number, amp = 0.3, strum = 0) {
  notes.forEach((m, i) => INSTS[inst](s, midiHz(m), t + i * strum, dur, amp / Math.sqrt(notes.length)));
  return s;
}

const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240], [660, 1720, 2410]];

export function babble(s: Synth, t: number, dur: number, pitch: number, amp: number, rate = 5) {
  const up = formants(pitch);
  const f1 = new Biquad('bp', 600 * up, 5, s.rate), f2 = new Biquad('bp', 1200, 7, s.rate), f3 = new Biquad('bp', 2500, 8, s.rate);
  let ph = 0, syl = 0, len = 0, a = VOWELS[0], b = VOWELS[1], f0 = pitch, loud = 1, hiss = false;
  s.gen((u, tt) => {
    if (syl >= len) {
      syl = 0; len = Math.round((s.rate / rate) * s.rand(0.6, 1.4));
      a = b; b = VOWELS[Math.floor(s.rng() * VOWELS.length)];
      loud = s.rng() < 0.12 ? 0.05 : s.rand(0.5, 1); hiss = s.rng() < 0.3;
      f0 = pitch * (1.1 - u * 0.25) * s.rand(0.93, 1.08);
    }
    const v = syl / len;
    if ((syl & 63) === 0) { f1.set('bp', (a[0] + (b[0] - a[0]) * v) * up, 5, s.rate); f2.set('bp', (a[1] + (b[1] - a[1]) * v) * up, 7, s.rate); f3.set('bp', b[2] * up, 8, s.rate); }
    syl++;
    ph += f0 / s.rate; if (ph > 1) ph -= 1;
    const src = (1 - 2 * ph) * 0.5 + (s.rng() - 0.5) * 0.12;
    const edge = Math.min(1, tt / 0.05, (dur - tt) / 0.08);
    const e = Math.sin(Math.PI * v) ** 0.7 * loud * Math.max(0, edge);
    const c = hiss && v < 0.2 ? (s.rng() - 0.5) * 0.05 : 0;
    return (f1.run(src) + f2.run(src) * 0.7 + f3.run(src) * 0.3 + c) * e * amp;
  }, t, dur);
  return s;
}

export function chirp(s: Synth, t: number, f: number, to: number, dur: number, amp: number, trill = 0) {
  let ph = 0;
  s.gen((u, tt) => {
    const fr = f * (to / f) ** u * (1 + (trill ? 0.12 * Math.sin(TAU * trill * tt) : 0));
    ph += (TAU * fr) / s.rate;
    return Math.sin(ph) * Math.sin(Math.PI * u) ** 1.5 * amp;
  }, t, dur);
  return s;
}
