
import { cut, drive, filter, finish, Mix, onset, speed, sustain, type Made } from './kit.ts';

export type Cue = 'raise' | 'spotted' | 'warn' | 'found' | 'breakaway' | 'opening' | 'search' | 'pulse' | 'clear' | 'grab' | 'escaped' | 'busted';

export const PLAIN = ['keycard', 'radio_static', 'heartbeat', 'pass_by', 'light_switch'];
export const BODIES = ['countdown', 'countdown_go', 'siren_yelp', 'siren_phaser', 'handcuffs', 'save', 'notify', 'impact_soft'];

export type Source = (name: string) => Float32Array;

export const LOUD: Record<Cue, number> = {
  raise: -21, spotted: -24, warn: -20, found: -20, breakaway: -23, opening: -24,
  search: -23, pulse: -25, clear: -28, grab: -25, escaped: -21, busted: -21,
};

export function tone(src: Source, hz: number, len: number, soft = false) {
  const k = hz / 2000, y = speed(sustain(src('keycard'), 2000, 0.03, len * k + 0.01), k);
  return cut(filter(y, 'lp', soft ? hz * 1.6 : Math.min(3200, hz * 3), 0.6), 0, len, soft ? 0.015 : 0.004, soft ? len * 0.6 : 0.012);
}

export const hiss = (src: Source, len: number, from = 0.3) => filter(filter(cut(src('radio_static'), from, len, 0.004, len * 0.5), 'hp', 700), 'lp', 4200);

const head = (x: Float32Array, len: number, tail = 0.4) => cut(x, onset(x), len, 0.003, len * tail);
const hit = (src: Source, k = 1) => head(speed(src('countdown'), k), 0.45);
const boom = (src: Source, k = 0.8, len = 1.2) => head(speed(src('countdown_go'), k), len, 0.6);
const slide = (src: Source, name: string, a: number, b: number, len: number) => filter(cut(speed(src(name), a, b, len), 0, len, 0.03, len * 0.55), 'lp', 2600);

function pips(m: Mix, src: Source, at: number, notes: number[], len: number, step: number, gain: number, soft = false) {
  notes.forEach((hz, i) => m.add(tone(src, hz, i === notes.length - 1 ? len * 1.6 : len, soft), at + i * step, gain));
  return at + (notes.length - 1) * step + len * 1.6;
}

export function makeCue(cue: Cue, src: Source, n = 1): Made {
  let m: Mix;
  switch (cue) {
    case 'raise': {
      const stars = clampStars(n), step = 0.17 - stars * 0.012;
      m = new Mix(1.5 + stars * step);
      m.add(stars >= 3 ? boom(src, 0.85) : hit(src, 0.8), 0, 1.1).add(hiss(src, 0.08), 0, 0.35);
      const end = pips(m, src, 0.06, Array.from({ length: stars }, (_, i) => 740 * 2 ** ((i * 2) / 12)), step * 0.7, step, 0.55);
      if (stars >= 3) m.add(slide(src, 'siren_yelp', 0.7, 1.15, 0.7), end - 0.1, 0.3);
      m.add(hiss(src, 0.1, 0.9), end + 0.02, 0.25);
      break;
    }
    case 'spotted':
      m = new Mix(0.5).add(hiss(src, 0.06), 0, 0.3);
      pips(m, src, 0.03, [880, 1320], 0.09, 0.12, 0.6);
      break;
    case 'warn':
      m = new Mix(0.75).add(hit(src, 1.1), 0, 1);
      pips(m, src, 0, [1250, 940, 1250, 940, 1250], 0.085, 0.1, 0.7);
      break;
    case 'found':
      m = new Mix(1.4).add(boom(src, 1, 1), 0, 1.1).add(slide(src, 'siren_phaser', 0.6, 1.25, 0.6), 0.02, 0.45);
      pips(m, src, 0.05, [700, 935, 1250, 1250], 0.09, 0.11, 0.6);
      break;
    case 'breakaway':
      m = new Mix(1.7).add(cut(src('pass_by'), 0.45, 1.15, 0.2, 0.6), 0, 0.9).add(slide(src, 'siren_yelp', 1.1, 0.45, 1.1), 0.1, 0.4);
      pips(m, src, 0.25, [990, 660], 0.16, 0.2, 0.6, true);
      break;
    case 'opening':
      m = new Mix(0.9).add(head(src('notify'), 0.8), 0, 0.8);
      pips(m, src, 0, [660, 880], 0.12, 0.14, 0.45, true);
      break;
    case 'search':
      m = new Mix(2).add(hiss(src, 0.1), 0, 0.3).add(slide(src, 'siren_yelp', 0.9, 0.4, 1.4), 0, 0.3);
      pips(m, src, 0.08, [990, 740, 495], 0.2, 0.26, 0.7, true);
      m.add(filter(cut(src('pass_by'), 0.75, 0.85, 0.05, 0.6), 'lp', 1200), 0, 0.5);
      break;
    case 'pulse':
      const knock = (k: number) => filter(head(speed(src('impact_soft'), k), 0.2), 'lp', 900);
      m = new Mix(0.6).add(filter(drive(speed(src('heartbeat'), 1.5), 6), 'hp', 70), 0, 0.6).add(knock(0.8), 0, 1).add(knock(0.75), 0.16, 0.7);
      break;
    case 'clear':
      m = new Mix(0.4);
      pips(m, src, 0, [587], 0.1, 0.1, 0.6, true);
      break;
    case 'grab':
      m = new Mix(0.45).add(head(src('handcuffs'), 0.25, 0.3), 0, 0.8).add(hit(src, 1.2), 0, 0.6);
      break;
    case 'escaped': {
      m = new Mix(2.6).add(head(speed(src('save'), 0.75), 2.2, 0.7), 0, 0.9).add(head(src('save'), 1.6, 0.7), 0.45, 0.7);
      const end = pips(m, src, 0, [880, 660, 440], 0.14, 0.18, 0.35, true);
      m.add(hiss(src, 0.25, 1.2), end, 0.15);
      break;
    }
    case 'busted':
      m = new Mix(1.8).add(boom(src, 0.65, 1.7), 0, 1.2);
      pips(m, src, 0.1, [620, 440], 0.25, 0.3, 0.4, true);
      break;
    default: { const never: never = cue; throw new Error(`unknown cue ${never}`); }
  }
  return finish(m.x, LOUD[cue], 0.08);
}

const clampStars = (n: number) => Math.max(1, Math.min(5, Math.round(n) || 1));
