import { clamp, loudness, midiHz, mulberry, peakOf, type Rng } from '../dsp.ts';
import { RATE, body, buf, drop, eq, fm, metal, noise, partials, saturate, sin1, soft, string, swellNoise, table, tremolo, voice } from './synth.ts';

interface Spec {
  len: number | ((f: number) => number);
  rel: number;
  lvl: number;
  ref?: number;
  dc?: boolean;
  make: (o: Float32Array, f: number, r: Rng) => void;
}

const formant = (hz: number, list: readonly (readonly [number, number, number])[]) => {
  let a = 0.05;
  for (const [c, w, g] of list) a += g * Math.exp(-(((hz - c) / w) ** 2));
  return a;
};

function pianoPartials(f: number, warmth: number) {
  const B = 0.00015 * (f / 260) ** 0.6, list: [number, number, number][] = [];
  const scale = clamp((260 / f) ** 0.55, 0.45, 1.8);
  for (let k = 1; k <= 14; k++) {
    const ratio = k * Math.sqrt(1 + B * k * k);
    const amp = (k ** -(1.25 + warmth)) * (Math.abs(Math.sin(Math.PI * k * 0.12)) * 0.7 + 0.3) * (k === 1 && f < 120 ? 0.6 : 1);
    list.push([ratio, amp, (1.5 * scale) / k ** 0.75]);
    if (k <= 6) list.push([ratio * (1 + 0.0007 * (k % 2 ? 1 : -1)), amp * 0.8, (0.28 * scale) / k ** 0.5]);
  }
  return list;
}

function powerChord(o: Float32Array, f: number, r: Rng, len: number, drive: number) {
  string(o, f, r, len, 0.6, 0.14, 1);
  string(o, f * 1.4983, r, len, 0.55, 0.16, 0.9, 0.006);
  string(o, f * 2.001, r, len, 0.5, 0.2, 0.6, 0.011);
  eq(o, 'hp', 110);
  amp(o, drive);
  eq(o, 'lp', 3400, 0.9); eq(o, 'lp', 4200); eq(o, 'hp', 90);
  body(o, 220, 1, 0.5); body(o, 1500, 1, 0.4);
  const n = o.length;
  for (let i = 0; i < n; i++) { const u = i / n; o[i] *= (1.15 - 0.4 * u) * Math.min(1, (n - i) / (n * 0.3)); }
}
function amp(o: Float32Array, k: number) {
  let p = 1e-6;
  for (let i = 0; i < o.length; i++) p = Math.max(p, Math.abs(o[i]));
  const b = soft(0.15);
  for (let i = 0; i < o.length; i++) { const x = soft((o[i] / p) * k + 0.15) - b; o[i] = soft(x * 1.6); }
}

const saw = (k: number) => 1 / k;

export const VOICES = {
  piano: { len: (f) => clamp(3.2 * (260 / f) ** 0.5, 1.4, 4), rel: 0.22, lvl: 1, make(o, f, r) {
    partials(o, f, pianoPartials(f, clamp(0.1 + (f - 300) / 1500, 0, 0.8)), 0.003);
    noise(o, r, 'lp', Math.min(3000, f * 4 + 400), 0.7, 0.012, 0.12);
  } },
  felt: { len: (f) => clamp(3 * (260 / f) ** 0.5, 1.6, 4), rel: 0.4, lvl: 1, make(o, f, r) {
    partials(o, f, pianoPartials(f, 1.1), 0.012);
    noise(o, r, 'lp', 500, 0.7, 0.02, 0.1, 0.005);
  } },
  rhodes: { len: 2.8, rel: 0.18, lvl: 1, make(o, f, r) {
    fm(o, f, 1, 1.5, 0.25, 0.15, 1.1, 0.8);
    fm(o, f * 1.0015, 1, 0.8, 0.4, 0.1, 0.9, 0.4);
    if (f * 7 < 9000) fm(o, f, f * 14 < 9000 ? 14 : 7, 0.6, 0.02, 0, 0.05, 0.12);
    noise(o, r, 'bp', 1200, 1, 0.006, 0.03);
    for (let i = 0; i < o.length; i++) o[i] = soft(o[i] * 1.1 + 0.1) - soft(0.1);
  } },
  wurli: { dc: true, len: 2, rel: 0.1, lvl: 0.95, make(o, f) {
    fm(o, f, 1, 2.4, 0.18, 0.25, 0.7, 0.8, 0.002, 0.25);
    saturate(o, 1.6, 0.2);
  } },
  organ: { len: 3.2, rel: 0.06, lvl: 0.85, make(o, f, r) {
    const t = table('organ', f / 2, (k) => ({ 1: 0.5, 2: 1, 3: 0.6, 4: 0.6, 6: 0.3, 8: 0.25, 12: 0.12, 16: 0.08 } as Record<number, number>)[k] ?? 0);
    voice(o, f / 2, r, { wave: t, n: 2, cents: 5, a: 0.006, vib: 0.0025, vrate: 6.3, vdelay: -1, drive: 1.2 });
    partials(o, f, [[3, 0.35, 0.12]]);
    noise(o, r, 'bp', 2500, 1, 0.004, 0.15);
  } },
  guitar: { len: (f) => clamp(2.4 * (200 / f) ** 0.4, 1.2, 3), rel: 0.12, lvl: 1, make(o, f, r) {
    string(o, f, r, 4, 0.75, 0.13, 1, 0, 0.2); string(o, f * 1.0025, r, 3.5, 0.7, 0.17, 0.6, 0.004, 0.2);
    body(o, 200, 2, 0.8); body(o, 105, 3, 0.4); body(o, 3200, 1, 0.5); eq(o, 'hp', 80);
  } },
  nylon: { len: (f) => clamp(2 * (200 / f) ** 0.4, 1.1, 2.6), rel: 0.15, lvl: 1, make(o, f, r) {
    string(o, f, r, 3, 0.3, 0.22, 1, 0, 0.35); body(o, 190, 2, 0.8); eq(o, 'lp', 3500); eq(o, 'hp', 70);
  } },
  clean: { len: 2.4, rel: 0.12, lvl: 0.95, make(o, f, r) {
    string(o, f, r, 4.5, 0.5, 0.15, 1, 0, 0.15); string(o, f * 1.004, r, 4, 0.5, 0.2, 0.7, 0, 0.15);
    saturate(o, 1.5); eq(o, 'lp', 3800); eq(o, 'hp', 120);
  } },
  jazzgtr: { len: 1.6, rel: 0.1, lvl: 1, make(o, f, r) {
    string(o, f, r, 2.6, 0.22, 0.25, 1, 0, 0.3); eq(o, 'lp', 1800); body(o, 300, 1.2, 0.6);
  } },
  crunch: { len: 2.2, rel: 0.06, lvl: 0.9, ref: 45, make(o, f, r) { powerChord(o, f, r, 6, 9); } },
  chug: { len: 0.35, rel: 0.04, lvl: 0.95, ref: 45, make(o, f, r) {
    string(o, f, r, 0.8, 0.4, 0.15, 1, 0, 0.4); string(o, f * 1.4983, r, 0.8, 0.4, 0.15, 0.8, 0.003, 0.4);
    amp(o, 10); eq(o, 'lp', 2200, 0.8); eq(o, 'hp', 80); body(o, 160, 1, 0.6);
    for (let i = 0; i < o.length; i++) o[i] *= Math.exp(-i / (0.09 * RATE));
  } },
  leadgtr: { dc: true, len: 2.2, rel: 0.1, lvl: 0.9, make(o, f, r) {
    voice(o, f, r, { wave: table('pickup', f, (k) => (Math.abs(Math.sin(Math.PI * k * 0.2)) + 0.2) / k ** 0.8), n: 2, cents: 4, a: 0.005, d: 1.2, s: 0.6, bend: -0.8, bendT: 0.025, vib: 0.008, vrate: 5.8, vdelay: 0.18 });
    noise(o, r, 'bp', 2500, 1, 0.01, 0.4);
    amp(o, 7); eq(o, 'lp', Math.min(4200, f * 6 + 800), 0.9); eq(o, 'lp', 5000); body(o, 1200, 1.2, 0.5);
    for (let i = o.length - 4000; i < o.length; i++) o[i] *= (o.length - i) / 4000;
  } },
  pizz: { len: 0.6, rel: 0, lvl: 1, make(o, f, r) {
    string(o, f, r, 0.7, 0.25, 0.3, 1, 0, 0.45); string(o, f * 1.004, r, 0.6, 0.25, 0.3, 0.8, 0.005, 0.45);
    partials(o, f, [[1, 0.5, 0.08]]); body(o, 400, 1.5, 0.6);
  } },
  harp: { len: 2.2, rel: 0, lvl: 0.95, make(o, f) {
    partials(o, f, [[1, 1, 0.7], [2, 0.45, 0.4], [3, 0.2, 0.25], [4, 0.1, 0.15], [5, 0.05, 0.1]], 0.004);
  } },
  marimba: { len: 1, rel: 0, lvl: 1.1, make(o, f, r) {
    partials(o, f, [[1, 1, clamp(0.22 * (300 / f) ** 0.6, 0.08, 0.4)], [3.98, 0.35, 0.05], [9.8, 0.08, 0.012]]);
    noise(o, r, 'bp', 1500, 1, 0.005, 0.08);
  } },
  vibes: { len: 2.6, rel: 0.25, lvl: 0.95, make(o, f) {
    partials(o, f, [[1, 1, 0.9], [3.99, 0.25, 0.2], [9.9, 0.06, 0.03], [2, 0.05, 0.4]], 0.003); tremolo(o, 5.2, 0.3);
  } },
  glock: { len: 1.8, rel: 0, lvl: 0.7, ref: 84, make(o, f) {
    partials(o, f, [[1, 1, 0.5], [2.76, 0.25, 0.15], [5.4, 0.08, 0.05], [2, 0.1, 0.3]], 0.001);
  } },
  celesta: { len: 1.8, rel: 0, lvl: 0.9, ref: 76, make(o, f) {
    fm(o, f, 4, 0.9, 0.15, 0.05, 0.55, 0.8); fm(o, f * 2.003, 3.5, 0.5, 0.1, 0, 0.3, 0.15);
  } },
  kalimba: { len: 1.1, rel: 0, lvl: 1, make(o, f, r) {
    partials(o, f, [[1, 1, 0.3], [5.9, 0.2, 0.025], [2, 0.12, 0.12]]); noise(o, r, 'bp', 2200, 2, 0.004, 0.1);
  } },
  timpani: { len: 2, rel: 0, lvl: 1.2, ref: 45, make(o, f, r) {
    drop(o, f * 1.12, f, 0.03, 0.5, 1); partials(o, f, [[1.5, 0.5, 0.35], [1.98, 0.35, 0.25], [2.44, 0.2, 0.18], [2.9, 0.1, 0.12]]);
    noise(o, r, 'lp', 900, 0.7, 0.03, 0.5);
  } },
  strings: { len: 4, rel: 0.5, lvl: 0.9, make(o, f, r) {
    const t = table('str', f, (k, hz) => (1 / k ** 0.9) * formant(hz, [[290, 120, 0.8], [520, 200, 0.9], [1100, 500, 0.6], [2600, 900, 0.7]]) / (1 + (hz / 5000) ** 2));
    voice(o, f, r, { wave: t, n: 5, cents: 11, a: 0.28, vib: 0.005, vrate: 5.4, vdelay: 0.05, drift: 0.0015 });
    noise(o, r, 'bp', 2500, 0.8, 20, 0.006, 0.3);
  } },
  stacc: { len: 0.5, rel: 0.08, lvl: 1, make(o, f, r) {
    const t = table('stacc', f, (k, hz) => (1 / k ** 0.8) * formant(hz, [[300, 150, 0.8], [700, 350, 1], [2400, 1200, 0.9]]));
    voice(o, f, r, { wave: t, n: 4, cents: 10, a: 0.012, d: 0.09, s: 0.02, drift: 0.001 });
    noise(o, r, 'bp', 1800, 0.8, 0.03, 0.1, 0.01);
  } },
  fiddle: { len: 2.6, rel: 0.15, lvl: 0.85, ref: 72, make(o, f, r) {
    const t = table('fid', f, (k, hz) => (1 / k ** 0.85) * formant(hz, [[300, 150, 0.6], [550, 200, 0.8], [1300, 600, 0.7], [2800, 800, 0.6]]) / (1 + (hz / 4500) ** 3));
    voice(o, f, r, { wave: t, a: 0.06, d: 0.3, s: 0.8, vib: 0.007, vrate: 5.6, vdelay: 0.15, bend: -0.3, bendT: 0.03 });
    noise(o, r, 'bp', 3000, 1, 20, 0.012, 0.05);
  } },
  brass: { len: 2.6, rel: 0.14, lvl: 1, make(o, f, r) {
    voice(o, f, r, { n: 3, cents: 7, a: 0.025, d: 0.25, s: 0.7, cut: f * 2.5, sweep: Math.min(5000, f * 7), fa: 0.035, fd: 0.3, q: 1, bend: -0.5, bendT: 0.03, vib: 0.004, vdelay: 0.3, drive: 1.3 });
    body(o, 1100, 1, 0.5);
  } },
  horn: { len: 3.2, rel: 0.35, lvl: 1, ref: 55, make(o, f, r) {
    const dark = table('hornD', f, (k) => 1 / k ** 2.4), lit = table('hornB', f, (k, hz) => (1 / k ** 1.1) * (0.4 + formant(hz, [[500, 350, 1], [1300, 600, 0.6]])));
    voice(o, f, r, { wave: dark, bright: lit, n: 3, cents: 6, a: 0.07, d: 0.4, s: 0.85, fa: 0.12, fd: 1.4, bend: -0.4, bendT: 0.04, vib: 0.003, vdelay: 0.4, drive: 1.2 });
  } },
  braam: { len: 2.2, rel: 0.4, lvl: 1.15, ref: 43, make(o, f, r) {
    voice(o, f, r, { n: 4, cents: 14, a: 0.05, d: 0.7, s: 0.1, cut: f * 3, sweep: 1600, fa: 0.1, fd: 0.5, q: 1.4, drive: 2.5 });
    voice(o, f * 2, r, { n: 2, cents: 10, a: 0.06, d: 0.5, s: 0.05, cut: 500, sweep: 1500, fa: 0.1, fd: 0.4, gain: 0.5 });
    eq(o, 'lp', 2500);
  } },
  flute: { len: 2.6, rel: 0.1, lvl: 0.9, ref: 74, make(o, f, r) {
    voice(o, f, r, { wave: table('flute', f, (k) => [0, 1, 0.4, 0.18, 0.08, 0.04][k] ?? 0), a: 0.045, d: 0.2, s: 0.85, vib: 0.005, vrate: 5, vdelay: 0.2, bend: -0.2 });
    noise(o, r, 'bp', Math.min(6000, f * 2), 2, 20, 0.03, 0.03); noise(o, r, 'bp', 3000, 1.5, 0.04, 0.08, 0.01);
    tremolo(o, 5, 0.12);
  } },
  sax: { len: 2.6, rel: 0.08, lvl: 0.95, make(o, f, r) {
    const fm1 = [[520, 250, 1], [1400, 500, 0.5], [2800, 800, 0.3]] as const;
    voice(o, f, r, { wave: table('saxD', f, (k, hz) => (1 / k ** 1.3) * formant(hz, fm1)), bright: table('saxB', f, (k, hz) => (1 / k ** 0.7) * formant(hz, fm1)), a: 0.03, d: 0.2, s: 0.8, fa: 0.06, fd: 0.6, vib: 0.005, vrate: 5.2, vdelay: 0.25, bend: -0.6, bendT: 0.025 });
    noise(o, r, 'bp', 1600, 1, 20, 0.02, 0.03);
  } },
  muted: { len: 2.4, rel: 0.08, lvl: 0.9, make(o, f, r) {
    voice(o, f, r, { wave: table('mute', f, (k, hz) => (1 / k ** 0.6) * formant(hz, [[1700, 500, 1], [2600, 500, 0.5]]) / (1 + (hz / 4000) ** 3)), a: 0.03, d: 0.25, s: 0.75, vib: 0.004, vdelay: 0.3, bend: -0.5, bendT: 0.03 });
  } },
  accordion: { len: 3, rel: 0.08, lvl: 0.75, make(o, f, r) {
    voice(o, f, r, { wave: table('acc', f, (k, hz) => saw(k) * (k % 2 ? 1 : 0.7) * (0.5 + formant(hz, [[900, 500, 1], [2200, 700, 0.4]]))), n: 3, cents: 12, a: 0.04 });
    eq(o, 'lp', 3500);
  } },
  choir: { len: 4, rel: 0.6, lvl: 0.85, make(o, f, r) {
    voice(o, f, r, { wave: table('choir', f, (k, hz) => (1 / k ** 0.8) * formant(hz, [[700, 130, 1], [1150, 160, 0.6], [2800, 300, 0.25]])), n: 5, cents: 12, a: 0.4, vib: 0.006, vrate: 5, vdelay: 0, drift: 0.002 });
  } },
  pad: { len: 4.2, rel: 0.8, lvl: 0.8, make(o, f, r) {
    voice(o, f, r, { n: 4, cents: 14, a: 0.45, cut: clamp(f * 4, 700, 2200), sweep: 600, fa: 1.2, fd: 2, poles: 4, q: 0.9, drift: 0.001 });
  } },
  glasspad: { len: 4.2, rel: 0.9, lvl: 0.8, make(o, f, r) {
    voice(o, f, r, { wave: table('glass', f, (k) => [0, 1, 0.5, 0.15, 0.3, 0.05, 0.12, 0, 0.08][k] ?? 0), n: 3, cents: 9, a: 0.6, drift: 0.001, vib: 0.002, vrate: 0.7, vdelay: -1 });
  } },
  supersaw: { len: 3, rel: 0.2, lvl: 0.85, make(o, f, r) {
    voice(o, f, r, { n: 5, cents: 20, a: 0.008, d: 0.5, s: 0.6, cut: 3000, sweep: 3000, fd: 0.2 });
    eq(o, 'hp', 220);
  } },
  darkpad: { len: 4.2, rel: 0.8, lvl: 0.9, ref: 50, make(o, f, r) {
    voice(o, f, r, { n: 4, cents: 16, a: 0.5, cut: clamp(f * 3, 350, 1200), sweep: 400, fa: 1.5, fd: 1.5, q: 1.6 });
  } },
  pluck: { len: 0.9, rel: 0.15, lvl: 1, make(o, f, r) {
    voice(o, f, r, { n: 3, cents: 12, a: 0.002, d: 0.16, s: 0, cut: f * 1.5, sweep: 4500, fd: 0.08, q: 1.3 });
  } },
  blip: { dc: true, len: 0.7, rel: 0.1, lvl: 0.95, make(o, f, r) {
    voice(o, f, r, { wave: 'pulse', width: 0.3, a: 0.002, d: 0.12, s: 0, cut: f * 2, sweep: 3000, fd: 0.06, q: 1.8 });
  } },
  stab: { len: 0.8, rel: 0.1, lvl: 1, make(o, f, r) {
    voice(o, f, r, { n: 3, cents: 10, a: 0.003, d: 0.15, s: 0.05, cut: f * 2, sweep: 3500, fd: 0.1, q: 1.2 });
    fm(o, f, 2, 1.5, 0.08, 0, 0.15, 0.4);
  } },
  fmbell: { len: 1.6, rel: 0.3, lvl: 0.85, ref: 72, make(o, f) { fm(o, f, 3.5, 2, 0.4, 0.05, 0.5); fm(o, f * 1.003, 2, 1, 0.3, 0, 0.5, 0.5); } },
  lead: { len: 2.6, rel: 0.12, lvl: 0.9, ref: 70, make(o, f, r) {
    voice(o, f, r, { n: 3, cents: 10, a: 0.01, d: 0.3, s: 0.75, cut: 2500, sweep: 2500, fd: 0.25, vib: 0.006, vrate: 5.5, vdelay: 0.2, bend: -0.5, bendT: 0.02 });
  } },
  square: { dc: true, len: 2.4, rel: 0.1, lvl: 0.85, ref: 70, make(o, f, r) {
    voice(o, f, r, { wave: 'pulse', width: 0.4, n: 2, cents: 6, a: 0.01, d: 0.3, s: 0.7, cut: f * 4, sweep: 2000, fd: 0.2, vib: 0.006, vdelay: 0.2 });
  } },
  whistle: { len: 2.4, rel: 0.15, lvl: 0.85, ref: 74, make(o, f, r) {
    voice(o, f, r, { wave: table('wh', f, (k) => [0, 1, 0.15, 0.1][k] ?? 0), n: 2, cents: 5, a: 0.03, vib: 0.006, vdelay: 0.2, bend: -1, bendT: 0.04 });
  } },
  bass: { len: 2, rel: 0.06, lvl: 1, ref: 40, make(o, f, r) {
    string(o, f, r, 5, 0.35, 0.2, 1, 0, 0.5); partials(o, f, [[1, 0.7, 0.9], [2, 0.4, 0.5]], 0.004);
    saturate(o, 1.8); eq(o, 'lp', 1600);
  } },
  upright: { len: 1.6, rel: 0.08, lvl: 1.05, ref: 40, make(o, f, r) {
    drop(o, f * 1.03, f, 0.03, 0.55, 1); partials(o, f, [[2, 0.6, 0.3], [3, 0.35, 0.18], [4, 0.18, 0.1], [5, 0.08, 0.07]], 0.006);
    noise(o, r, 'lp', 700, 0.7, 0.02, 0.2, 0.004);
  } },
  sub: { len: 3, rel: 0.08, lvl: 0.85, ref: 40, make(o, f) {
    let p = 0; const inc = f / RATE;
    for (let i = 0; i < o.length; i++) { p += inc; o[i] = soft((sin1(p) + 0.25 * sin1(2 * p)) * 1.6) * Math.min(1, i / 150); }
  } },
  b808: { len: 2, rel: 0.1, lvl: 1, ref: 38, make(o, f) { drop(o, f * 2.2, f, 0.018, 0.7, 1, 2.6, 0, 0.05); } },
  synthbass: { len: 1.2, rel: 0.05, lvl: 1, ref: 40, make(o, f, r) {
    voice(o, f, r, { n: 2, cents: 7, a: 0.003, d: 0.3, s: 0.5, cut: 350, sweep: 1800, fd: 0.09, q: 1.6, poles: 4, drive: 1.4 });
    drop(o, f, f, 1, 0.8, 0.4);
  } },
  organbass: { len: 0.8, rel: 0.05, lvl: 1.05, ref: 40, make(o, f) { fm(o, f, 1, 2.2, 0.1, 0.15, 0.3); partials(o, f, [[2, 0.5, 0.15], [3, 0.2, 0.1]]); } },
  reese: { len: 3.4, rel: 0.12, lvl: 1, ref: 40, make(o, f, r) {
    voice(o, f, r, { n: 3, cents: 18, a: 0.01, cut: 700, sweep: 600, fa: 0.4, fd: 1, q: 1.1, drive: 1.8 });
    drop(o, f, f, 1, 3, 0.5);
  } },
  acid: { dc: true, len: 0.6, rel: 0.04, lvl: 1, ref: 43, make(o, f, r) {
    voice(o, f, r, { a: 0.002, d: 0.2, s: 0.3, cut: 400, sweep: 2200, fd: 0.08, q: 5, drive: 1.5 });
  } },
} satisfies Record<string, Spec>;

export type Voice = keyof typeof VOICES;
const spec = (v: Voice): Spec => VOICES[v];

interface Hit { len: number; lvl: number; make: (o: Float32Array, r: Rng) => void }
const clap = (o: Float32Array, r: Rng, f = 1300) => {
  for (let i = 0; i < 4; i++) noise(o, r, 'bp', f * (0.9 + i * 0.07), 1.1, 0.006, 0.9, 0.0005, i * 0.009 + r() * 0.002);
  noise(o, r, 'bp', f, 0.9, 0.06, 0.9, 0.001, 0.03);
};
const tom = (o: Float32Array, r: Rng, f: number) => {
  drop(o, f * 1.5, f, 0.04, 0.16, 1, 1.3); partials(o, f, [[1.59, 0.3, 0.1], [2.14, 0.15, 0.06]]); noise(o, r, 'bp', 1500, 0.8, 0.02, 0.2);
};

export const KIT = {
  kick: { len: 0.45, lvl: 1.35, make(o, r) { drop(o, 220, 52, 0.022, 0.11, 1, 1.8, 0, 0.03); noise(o, r, 'bp', 3500, 1, 0.004, 0.25); } },
  kickdeep: { len: 0.7, lvl: 1.35, make(o, r) { drop(o, 180, 46, 0.03, 0.2, 1, 2, 0, 0.04); noise(o, r, 'bp', 2500, 1, 0.005, 0.15); } },
  kickac: { len: 0.4, lvl: 1.3, make(o, r) { drop(o, 150, 60, 0.025, 0.09, 1, 1.6); noise(o, r, 'lp', 1800, 0.7, 0.015, 0.35); noise(o, r, 'bp', 3000, 1.5, 0.006, 0.2); } },
  kicksoft: { len: 0.35, lvl: 1.1, make(o, r) { drop(o, 120, 58, 0.025, 0.09, 1, 1.2); eq(o, 'lp', 800); noise(o, r, 'lp', 900, 0.7, 0.01, 0.15); } },
  snare: { len: 0.4, lvl: 1.15, make(o, r) {
    drop(o, 260, 190, 0.015, 0.05, 0.8, 1.5); drop(o, 420, 330, 0.01, 0.03, 0.35);
    noise(o, r, 'bp', 2200, 0.6, 0.07, 0.7); noise(o, r, 'hp', 5000, 0.7, 0.06, 0.4);
  } },
  snaresoft: { len: 0.3, lvl: 1, make(o, r) { drop(o, 240, 200, 0.015, 0.04, 0.6); noise(o, r, 'bp', 1800, 0.7, 0.06, 0.7); eq(o, 'lp', 4500); } },
  snaregated: { len: 0.45, lvl: 1.15, make(o, r) {
    drop(o, 300, 180, 0.015, 0.07, 0.8, 1.5);
    const t = buf(0.45); noise(t, r, 'bp', 2500, 0.5, 0.25, 0.8); noise(t, r, 'hp', 4000, 0.7, 0.2, 0.4);
    for (let i = 0; i < t.length; i++) o[i] += t[i] * clamp((0.3 - i / RATE) / 0.05);
  } },
  snaretrap: { len: 0.3, lvl: 1.1, make(o, r) { drop(o, 320, 210, 0.01, 0.035, 0.7); noise(o, r, 'hp', 2500, 0.7, 0.05, 0.6); clap(o, r, 1600); } },
  clap: { len: 0.4, lvl: 1, make(o, r) { clap(o, r); } },
  snap: { len: 0.15, lvl: 0.8, make(o, r) { noise(o, r, 'bp', 2400, 3, 0.015, 1); noise(o, r, 'bp', 1200, 2, 0.01, 0.5); } },
  hat: { len: 0.12, lvl: 0.42, make(o, r) { metal(o, r, 410, 6500, 0.02, 1, 0.55); } },
  hatsoft: { len: 0.12, lvl: 0.38, make(o, r) { noise(o, r, 'hp', 5000, 0.7, 0.018, 1, 0.002); eq(o, 'lp', 8000); } },
  open: { len: 0.5, lvl: 0.34, make(o, r) { metal(o, r, 410, 6000, 0.1, 1, 0.55); } },
  pedal: { len: 0.1, lvl: 0.28, make(o, r) { metal(o, r, 380, 5500, 0.015, 1, 0.7); } },
  rim: { len: 0.1, lvl: 0.65, make(o, r) { partials(o, 1650, [[1, 0.6, 0.012], [0.28, 0.7, 0.018], [1.6, 0.2, 0.008]], 0.0005); noise(o, r, 'bp', 3000, 1.5, 0.006, 0.6); } },
  shaker: { len: 0.15, lvl: 0.32, make(o, r) { noise(o, r, 'bp', 6000, 1.2, 0.022, 1, 0.018); } },
  tamb: { len: 0.3, lvl: 0.3, make(o, r) { for (let i = 0; i < 6; i++) partials(o, 5200 + r() * 3000, [[1, 0.2, 0.05], [1.31, 0.1, 0.03]], 0.001, 1, r() * 0.012); noise(o, r, 'hp', 6000, 0.7, 0.05, 0.6); } },
  ride: { len: 1.2, lvl: 0.32, make(o, r) { metal(o, r, 520, 4800, 0.25, 0.6, 0.5); partials(o, 2630, [[1, 0.12, 0.3], [1.37, 0.1, 0.25], [1.83, 0.08, 0.2], [2.41, 0.06, 0.15], [0.71, 0.05, 0.3]]); } },
  crash: { len: 2.4, lvl: 0.42, make(o, r) { metal(o, r, 330, 3500, 0.5, 0.8, 0.8); noise(o, r, 'bp', 4500, 0.6, 0.45, 0.5); noise(o, r, 'bp', 1500, 0.8, 0.08, 0.2); } },
  tomhi: { len: 0.6, lvl: 1, make(o, r) { tom(o, r, 170); } },
  tommid: { len: 0.6, lvl: 1, make(o, r) { tom(o, r, 125); } },
  tomlo: { len: 0.8, lvl: 1.05, make(o, r) { tom(o, r, 90); } },
  brush: { len: 0.4, lvl: 0.45, make(o, r) { noise(o, r, 'bp', 3500, 0.7, 0.06, 1, 0.03); drop(o, 220, 200, 0.01, 0.03, 0.1, 0, 0.03); } },
  swish: { len: 0.6, lvl: 0.25, make(o, r) { noise(o, r, 'bp', 3000, 0.8, 0.08, 1, 0.2, 0, 4500); } },
  conga: { len: 0.4, lvl: 0.75, make(o, r) { drop(o, 360, 290, 0.01, 0.07, 1); noise(o, r, 'bp', 1500, 1.5, 0.01, 0.3); } },
  congalo: { len: 0.5, lvl: 0.75, make(o, r) { drop(o, 250, 200, 0.012, 0.09, 1); noise(o, r, 'bp', 1000, 1.5, 0.01, 0.2); } },
  cowbell: { len: 0.4, lvl: 0.45, make(o, r) { voice(o, 562, r, { wave: 'pulse', d: 0.07, s: 0 }); voice(o, 845, r, { wave: 'pulse', d: 0.07, s: 0 }); eq(o, 'bp', 900, 1); } },
  taiko: { len: 1.5, lvl: 1.4, make(o, r) {
    drop(o, 130, 62, 0.05, 0.32, 1, 1.8); partials(o, 62, [[1.6, 0.5, 0.2], [2.3, 0.3, 0.14], [3.1, 0.15, 0.1]]);
    noise(o, r, 'lp', 700, 0.7, 0.06, 0.6); noise(o, r, 'bp', 1200, 1, 0.02, 0.2);
  } },
  taikohi: { len: 0.8, lvl: 1.1, make(o, r) { drop(o, 210, 125, 0.03, 0.16, 1, 1.5); partials(o, 125, [[1.6, 0.4, 0.12], [2.4, 0.2, 0.08]]); noise(o, r, 'bp', 900, 0.8, 0.04, 0.5); } },
  tick: { len: 0.06, lvl: 0.35, make(o, r) { partials(o, 3200, [[1, 0.6, 0.008], [1.48, 0.4, 0.006]], 0.0003); noise(o, r, 'hp', 5000, 0.7, 0.005, 0.5); } },
  anvil: { len: 0.8, lvl: 0.45, make(o, r) { partials(o, 620, [[1, 0.5, 0.15], [1.47, 0.4, 0.12], [2.31, 0.35, 0.1], [3.17, 0.25, 0.07], [4.6, 0.15, 0.05]]); noise(o, r, 'bp', 3000, 1, 0.02, 0.5); } },
  heart: { len: 0.5, lvl: 1.1, make(o) { drop(o, 95, 55, 0.03, 0.1, 1, 1.8); } },
  impact: { len: 2.8, lvl: 1.4, make(o, r) {
    drop(o, 110, 38, 0.12, 0.6, 1, 2.2); noise(o, r, 'lp', 2500, 0.7, 0.25, 0.5, 0.002, 0, 200); noise(o, r, 'bp', 4000, 0.6, 0.5, 0.25);
  } },
  riser: { len: 2, lvl: 0.45, make(o, r) { swellNoise(o, r, 2, 400, 6000, 1.2, 3); } },
  risershort: { len: 1, lvl: 0.45, make(o, r) { swellNoise(o, r, 1, 500, 6000, 1.2, 3); } },
  downer: { len: 2, lvl: 0.35, make(o, r) { noise(o, r, 'bp', 5000, 1, 0.4, 1, 0.01, 0, 300); } },
  crackle: { len: 3.4, lvl: 0.06, make(o, r) {
    for (let i = 0; i < 40; i++) noise(o, r, 'hp', 1500 + r() * 3000, 0.7, 0.001, r() ** 3 * 3, 0.0002, r() * 3.3);
    noise(o, r, 'bp', 3000, 0.5, 30, 0.05, 0.05);
  } },
} satisfies Record<string, Hit>;

export type Drum = keyof typeof KIT;

export interface Sample { data: Float32Array; ratio: number; rel: number }

export const BANK_BYTES = 18 * 1024 * 1024;
const bank = new Map<string, Float32Array>();
const trims = new Map<string, number>();
let bytes = 0;
export const bankBytes = () => bytes;
export function clearBank() { bank.clear(); bytes = 0; }
const UNIT = 0.1;

function finish(o: Float32Array, tail: number) {
  let n = o.length;
  const floor = peakOf(o) * 0.002;
  while (n > 64 && Math.abs(o[n - 1]) < floor) n--;
  const out = o.slice(0, n), f = Math.min(n, Math.round(tail * RATE));
  for (let i = 0; i < f; i++) out[n - 1 - i] *= i / f;
  return out;
}
function render(id: Voice | Drum, midi: number) {
  const r = mulberry(midi * 7 + id.length, id);
  if (id in VOICES) {
    const s = spec(id as Voice), f = midiHz(midi), len = typeof s.len === 'number' ? s.len : s.len(f), o = buf(len);
    s.make(o, f, r);
    if (s.dc) eq(o, 'hp', 30);
    return finish(o, Math.min(0.25, len * 0.2));
  }
  const h: Hit = KIT[id as Drum], o = buf(h.len); h.make(o, r);
  return /^riser/.test(id) ? o : finish(o, Math.min(0.2, h.len * 0.2));
}
const LOW = /^(kick|heart|taiko$|impact)/;
const BACKBEAT = /^(snare|clap|taikohi|tom)/;
const loud = (o: Float32Array) => Math.max(loudness({ rate: RATE, ch: [o] }), 1e-5);
function gainFor(id: Voice | Drum, o: Float32Array, drum: boolean) {
  const s = drum ? null : spec(id as Voice), low = s ? (s.ref ?? 64) < 45 : LOW.test(id);
  const target = (s ? s.lvl : KIT[id as Drum].lvl) * UNIT * (s ? (low ? 0.72 : 1) : BACKBEAT.test(id) ? 1.25 : low ? 0.95 : 1);
  let l: number;
  if (s && (s.ref ?? 64) < 45) {
    l = trims.get(id) ?? loud(render(id, s.ref!));
    trims.set(id, l);
    l = Math.sqrt(l * Math.max(l, loud(o)));
  } else l = loud(o);
  return Math.min(target / l, 0.75 / Math.max(peakOf(o), 1e-5));
}
function cached(key: string, id: Voice | Drum, midi: number, drum: boolean) {
  let d = bank.get(key);
  if (d) { bank.delete(key); bank.set(key, d); return d; }
  d = render(id, midi);
  const g = gainFor(id, d, drum);
  for (let i = 0; i < d.length; i++) d[i] *= g;
  if (d.byteLength + bytes > BANK_BYTES) for (const [k, old] of bank) { if (d.byteLength + bytes <= BANK_BYTES) break; bank.delete(k); bytes -= old.byteLength; }
  bank.set(key, d); bytes += d.byteLength;
  return d;
}

const ZONE = 4;
export function sampleOf(id: Voice | Drum, midi = 0): Sample {
  if (!midi) return { data: cached(id, id, 0, true), ratio: 1, rel: 0 };
  const root = Math.round(midi / ZONE) * ZONE + 1;
  return { data: cached(`${id}${root}`, id, root, false), ratio: 2 ** ((midi - root) / 12), rel: spec(id as Voice).rel };
}
