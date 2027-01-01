
import { group } from '../catalog.ts';
import { Biquad, TAU, clamp, lerp, midiHz, mulberry, smoothstep, type Synth } from '../dsp.ts';

export const KAZOO_GROUP = 'Parade';
const RATE = 32000;

interface Note { t: number; dur: number; m: number; to?: number;   scoop?: number;   bend?: number; vib?: number; amp?: number;   open?: number;   rate?: number }

function hum(s: Synth, out: Float32Array, n: Note) {
  const rate = s.rate, i0 = Math.round(n.t * rate), len = Math.min(out.length - i0, Math.round(n.dur * rate));
  const scoop = n.scoop ?? 1.5, vib = n.vib ?? 0.35, vr = n.rate ?? 6, amp = n.amp ?? 1, open = n.open ?? 0.6;
  const f1 = new Biquad('bp', 900, 3, rate), f2 = new Biquad('bp', 1700, 4, rate), f3 = new Biquad('bp', 3100, 2.5, rate), body = new Biquad('lp', 700, 0.8, rate), air = new Biquad('hp', 2500, 0.7, rate);
  const att = Math.min(0.03, n.dur * 0.2), rel = Math.min(0.07, n.dur * 0.3);
  let ph = s.rng(), wob = s.rng() * TAU, drift = 0, hz = 0, env = 0, rough = 1;
  for (let i = 0; i < len; i++) {
    const t = i / rate, u = i / len;
    if ((i & 15) === 0) {
      const glide = n.to === undefined ? n.m : lerp(n.m, n.to, u * u * (3 - 2 * u) * 0.5 + u * 0.5);
      const up = -scoop * Math.exp(-t / 0.035);
      const end = (n.bend ?? 0) * smoothstep(0.55, 1, u);
      wob += (TAU * vr * 16) / rate;
      drift = drift * 0.995 + (s.rng() - 0.5) * 0.012;
      const shake = vib * smoothstep(0.06, 0.25, t) * Math.sin(wob);
      hz = midiHz(glide + up + end + shake + drift);
      env = Math.min(1, t / att) * Math.min(1, (n.dur - t) / rel) * (0.85 + 0.15 * Math.exp(-t / 0.12)) * (1 + 0.08 * Math.sin(wob));
      const o = clamp(open * (0.45 + 0.55 * smoothstep(0, 0.08, t)) + 0.08 * Math.sin(wob * 0.5));
      f1.set('bp', lerp(800, 1300, o), 2.2, rate);
      f2.set('bp', lerp(1600, 2300, o), 3, rate);
    }
    ph += hz / rate;
    if (ph >= 1) { ph -= 1; rough = 0.9 + s.rng() * 0.2; }
    const src = (ph < 0.22 ? 1 : -0.6 + 0.5 * (1 - ph)) * rough + (0.5 - ph);
    const buzz = Math.tanh(src * 3.2 + 0.6) - 0.35 + (s.rng() - 0.5) * 0.25 * (ph < 0.4 ? 1 : 0.3);
    const y = f1.run(buzz) * 1.3 + f2.run(buzz) * 1.4 + f3.run(buzz) * 1.2 + body.run(buzz) * 0.12 + air.run(buzz) * 0.3;
    out[i0 + i] += y * env * amp;
  }
}

function line(s: Synth, notes: Note[], shift = 0, gain = 1) {
  const out = new Float32Array(s.buf.length);
  for (const n of notes) hum(s, out, { ...n, m: n.m + shift, to: n.to === undefined ? undefined : n.to + shift });
  s.mix(out, 0, gain);
}
const finish = (s: Synth) => { s.filter('hp', 220).filter('lp', 7500).drive(1.8); };

const TAUNTS: Note[][] = [
  [{ t: 0, dur: 0.2, m: 67, scoop: 2 }, { t: 0.21, dur: 0.14, m: 64 }, { t: 0.36, dur: 0.12, m: 69 }, { t: 0.49, dur: 0.13, m: 67 }, { t: 0.63, dur: 0.25, m: 64, bend: -1.5, vib: 0.5 }],
  [{ t: 0, dur: 0.16, m: 62, open: 0.3 }, { t: 0.2, dur: 0.14, m: 62, open: 0.4 }, { t: 0.38, dur: 0.45, m: 64, to: 72, vib: 0.45, open: 0.9 }],
  [{ t: 0, dur: 0.13, m: 65, scoop: 1 }, { t: 0.17, dur: 0.62, m: 72, scoop: 3, bend: 1, vib: 0.6, open: 0.9 }],
  [{ t: 0, dur: 0.22, m: 70, scoop: 2.5, open: 0.8 }, { t: 0.25, dur: 0.6, m: 70, to: 60, vib: 0.9, rate: 9, open: 0.5 }],
];

const def = group(KAZOO_GROUP, { level: 0.075, bus: 'sfx', jitter: 0.015, range: 25, gap: 0.12, rate: RATE });

const FIRST = TAUNTS.map((_, v) => mulberry(v * 7919 + 17, 'sfx_kazoo')());
export const tauntOf = (draw: number) => { const v = FIRST.indexOf(draw); return v >= 0 ? v : Math.floor(draw * TAUNTS.length); };

def('sfx_kazoo', 'Short cheeky kazoo taunt', 0.95, (s) => {
  line(s, TAUNTS[tauntOf(s.rng())]);
  finish(s);
}, { vars: 4 });

def('sfx_kazoo_fanfare', 'Triumphant little kazoo fanfare', 2.1, (s) => {
  const b = 0.13;
  const tune: Note[] = [
    { t: 0, dur: b * 0.85, m: 60, scoop: 1 }, { t: b, dur: b * 0.85, m: 60, scoop: 0.7 }, { t: 2 * b, dur: b * 0.85, m: 60, scoop: 0.7 },
    { t: 3 * b, dur: 0.3, m: 65, scoop: 1.5, open: 0.8 }, { t: 0.72, dur: 0.16, m: 64 }, { t: 0.9, dur: 0.16, m: 67 },
    { t: 1.08, dur: 0.85, m: 72, scoop: 2.5, vib: 0.5, open: 0.95, amp: 1.15 },
  ];
  line(s, tune);
  line(s, tune.slice(3).map((n, i) => ({ ...n, t: n.t + 0.015, m: n.m - (i === 1 ? 4 : i === 2 ? 3 : i === 3 ? 3 : 5), rate: 5.4 })), 0, 0.5);
  finish(s);
}, { level: 0.085, jitter: 0, gap: 0.5 });

def('sfx_kazoo_sad', 'Sad descending kazoo slide', 1.8, (s) => {
  line(s, [
    { t: 0, dur: 0.26, m: 62, scoop: 1, open: 0.5 }, { t: 0.29, dur: 0.26, m: 61, scoop: 0.8, open: 0.45 },
    { t: 0.58, dur: 1.1, m: 60, to: 50, scoop: 1, vib: 0.7, rate: 5, open: 0.35 },
  ]);
  finish(s);
}, { jitter: 0.01, gap: 0.5 });

def('sfx_confetti_cannon', 'Confetti cannon pop with fluttering paper', 1.6, (s) => {
  s.tone(190, { to: 55, glide: 0.08, dur: 0.3, amp: 0.55, a: 0.001, d: 0.05 });
  s.tone(420, { to: 140, glide: 0.03, dur: 0.1, amp: 0.6, a: 0.0005, d: 0.02 });
  s.noise({ dur: 0.15, f: 1400, q: 0.6, amp: 2.6, a: 0.0005, d: 0.025 });
  s.noise({ dur: 0.2, f: 500, q: 1, amp: 1.8, a: 0.001, d: 0.03 });
  s.noise({ dur: 0.05, kind: 'hp', f: 3000, amp: 0.5, a: 0.0005, d: 0.008 });
  s.drive(2.2);
  s.noise({ t: 0.01, dur: 0.4, f: 2500, to: 700, q: 0.8, amp: 0.35, a: 0.01, d: 0.09 });
  const flap = s.rand(11, 15);
  s.noise({ t: 0.08, dur: 1.4, f: 4200, to: 3000, q: 0.9, amp: 0.1, a: 0.08, d: 0.5, mod: (_u, t) => 0.5 + 0.5 * Math.sin(TAU * flap * t) });
  s.grains(70, 0.1, 1.3, { f: 3800, spread: 0.8, len: 0.008, amp: 0.3, fall: 1.5, q: 1.2 });
}, { level: 0.12, vars: 2, jitter: 0.04, gap: 0.1 });

export const KAZOO_SOUNDS = ['sfx_kazoo', 'sfx_kazoo_fanfare', 'sfx_kazoo_sad', 'sfx_confetti_cannon'] as const;
