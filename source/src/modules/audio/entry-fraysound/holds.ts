
import type { Synth } from '../dsp.ts';
import { glue, lay, swell, wander } from '../action/kit.ts';
import type { Ingredient, Takes } from './sounds.ts';

export type Control = 'shove' | 'grab' | 'takedown';
export const CONTROLS: readonly Control[] = ['shove', 'grab', 'takedown'];
export const controlOf = (f: object | undefined): Control | undefined => {
  const c = (f as { move?: { control?: Control } } | undefined)?.move?.control;
  return c && CONTROLS.includes(c) ? c : undefined;
};

type Put = (s: Synth, src: Float32Array, t: number, g: number, o?: { speed?: number; dur?: number; hp?: number; lp?: number; env?: (u: number) => number }) => void;
type Make = (s: Synth, k: Takes, i: number) => void;

function mass(s: Synth, t: number, f: number, d: number, g: number, a = 0.006) {
  const l = s.layer(d * 6 + 0.03), hz = f * s.rand(0.93, 1.07);
  l.tone(hz * 1.7, { to: hz, glide: d, d, a });
  l.noise({ kind: 'lp', f: hz * 4, amp: 0.9, d: d * 0.8, a });
  lay(s, l.drive(1.5).buf, g, t);
}

function rub(s: Synth, t: number, d: number, f: number, g: number, at = 0.3, catchy = 0.7) {
  const l = s.layer(d), w = wander(l, 40);
  l.noise({ f: f * s.rand(0.9, 1.1), q: 0.9, a: 0.001, mod: (u, v) => swell(u, at, 1.2) * Math.max(0.15, 1 + catchy * w(v)) });
  lay(s, l.buf, g, t);
}
const pat = (s: Synth, t: number, f: number, d: number, g: number) => { const l = s.layer(d * 5); l.noise({ f, q: 1, d, a: 0.004 }); lay(s, l.buf, g, t); };

function tug(s: Synth, t: number, d: number, g: number, f = 1500) {
  rub(s, t, d, f, g, 0.3, 0.9);
  rub(s, t, d, f * 0.45, g * 0.5, 0.3, 0.4);
}

function drag(s: Synth, t: number, n: number, g: number) {
  let u = t;
  for (let j = 0; j < n; j++) {
    const k = g * (1 - j * 0.2);
    pat(s, u, 140, 0.022, k * 0.8);
    rub(s, u, 0.11, 1000, k * 0.6, 0.25);
    u += s.rand(0.11, 0.16);
  }
}

export function holdSounds(put: Put): Record<'fray_reach' | 'fray_lunge' | 'fray_shove' | 'fray_grab' | 'fray_takedown' | 'fray_fend' | 'fray_bump', Make> {
  const take = (k: Takes, p: Ingredient, i: number) => { const l = k[p]; return l?.length ? l[i % l.length] : undefined; };
  const or = (s: Synth, k: Takes, p: Ingredient, i: number, t: number, g: number, o: Parameters<Put>[4], alt: () => void) => {
    const x = take(k, p, i);
    if (x) put(s, x, t, g, o); else alt();
  };
  const cloth = (s: Synth, k: Takes, i: number, t: number, g: number, speed = 1, dur = 0.3) => or(s, k, 'cloth', i, t, g, { speed, dur, hp: 300 }, () => rub(s, t, dur, 1300 * speed, g, 0.4, 0.5));
  const pad = (s: Synth, k: Takes, i: number, t: number, g: number, speed: number, lp: number) => or(s, k, 'pad', i, t, g, { speed, lp, dur: 0.3 }, () => { mass(s, t, 120 * speed, 0.04, g); pat(s, t, 380 * speed, 0.03, g * 0.7); });
  const weight = (s: Synth, k: Takes, i: number, t: number, g: number, speed: number) => { mass(s, t, 85 * speed, 0.07, g * 0.7); or(s, k, 'weight', i, t, g, { speed, lp: 600 }, () => {}); };

  return {
    fray_reach(s, k, i) {
      cloth(s, k, i, 0, 1, 1.05, 0.22);
      rub(s, 0, 0.22, 600, 0.5, 0.6, 0.2);
    },
    fray_lunge(s, k, i) {
      pat(s, 0, 120, 0.03, 0.7); rub(s, 0, 0.12, 900, 0.4, 0.2);
      const l = s.layer(0.3); l.noise({ f: 250, to: 700, q: 1, a: 0.001, mod: (u) => swell(u, 0.7, 1.4) }); lay(s, l.buf, 1);
      cloth(s, k, i, 0.02, 0.8, 0.85);
    },
    fray_shove(s, k, i) {
      const gap = s.rand(0.012, 0.025);
      pad(s, k, i, 0, 1, 0.9, 2200); pad(s, k, i + 1, gap, 0.8, 0.95, 2000);
      pat(s, 0, 800, 0.015, 0.35); pat(s, gap, 700, 0.015, 0.3);
      weight(s, k, i, 0.005, 0.6, 1.05);
      cloth(s, k, i, 0.02, 0.5, 0.9);
      drag(s, 0.14, 2, 0.45);
      glue(s, 4);
    },
    fray_grab(s, k, i) {
      pat(s, 0, 1100, 0.01, 0.6); pad(s, k, i, 0, 0.45, 1.1, 1500);
      cloth(s, k, i, 0, 0.9, 1.15, 0.14);
      const at = s.rand(0.08, 0.12);
      tug(s, at, 0.3, 1, 1500); cloth(s, k, i + 1, at, 0.9, 0.8, 0.32);
      pad(s, k, i + 2, at + 0.16, 0.4, 0.85, 1200);
      drag(s, at + 0.18, 2, 0.3);
      glue(s, 5);
    },
    fray_takedown(s, k, i) {
      weight(s, k, i, 0, 1.1, 0.85);
      or(s, k, 'slam', i, 0, 0.9, { speed: 0.85, lp: 1800, dur: 0.3 }, () => pad(s, k, i, 0, 0.9, 0.8, 1500));
      pad(s, k, i + 1, 0.01, 0.8, 0.8, 1500);
      cloth(s, k, i, 0.03, 0.6, 0.85, 0.4);
      tug(s, 0.1, 0.4, 0.45, 1100);
      rub(s, 0.12, 0.45, 700, 0.45, 0.25);
      drag(s, 0.28, 3, 0.45);
      s.filter('hp', 30); glue(s, 3.5);
    },
    fray_fend(s, k, i) {
      or(s, k, 'guard', i, 0, 0.8, { speed: 0.9, lp: 1800 }, () => pad(s, k, i, 0, 0.8, 1, 1500));
      cloth(s, k, i, 0.01, 0.8, 1, 0.25); tug(s, 0.06, 0.18, 0.5, 1300);
      glue(s, 4.5);
    },
    fray_bump(s, k, i) {
      weight(s, k, i, 0, 1, 0.9);
      pad(s, k, i, 0, 1, 0.82, 1600);
      pad(s, k, i + 1, s.rand(0.04, 0.07), 0.55, 0.9, 1400);
      mass(s, 0.004, 130, 0.05, 0.6, 0.008);
      cloth(s, k, i, 0.01, 0.5, 0.85, 0.35); rub(s, 0.05, 0.3, 1000, 0.3, 0.4, 0.5);
      s.filter('hp', 30); glue(s, 3.5);
    },
  };
}

export function holdSound(c: Control, move: string): { name: keyof ReturnType<typeof holdSounds>; volume: number; pitch: number } | null {
  const big = c === 'takedown';
  switch (move) {
    case 'swing': return { name: big ? 'fray_lunge' : 'fray_reach', volume: 1, pitch: c === 'grab' ? 1.1 : 1 };
    case 'hit': return { name: `fray_${c}`, volume: 1, pitch: 1 };
    case 'block': return { name: 'fray_fend', volume: big ? 1.2 : 1, pitch: big ? 0.85 : 1 };
    case 'miss': return { name: 'fray_reach', volume: big ? 1.2 : 0.8, pitch: big ? 0.8 : 0.9 };
    default: return null;
  }
}
