
import { clamp, type Rng } from '../../audio/dsp.ts';
import { hiss, tone, type Source } from './cues.ts';
import { cut, drive, filter, finish, Mix, RATE, speed, type Made } from './kit.ts';

export type Mood = 'calm' | 'routine' | 'urgent' | 'frantic';
export const MOODS: Mood[] = ['calm', 'routine', 'urgent', 'frantic'];

interface Texture {
  pace: number;   span: number;
  low: number; high: number; grit: number; bed: number;   crowd: number;
  lufs: number;
}
export const TEXTURE: Record<Mood, Texture> = {
  calm: { pace: 0.94, span: 2.1, low: 320, high: 2100, grit: 1.2, bed: 0.05, crowd: 0, lufs: -28 },
  routine: { pace: 1, span: 1.8, low: 380, high: 2700, grit: 1.8, bed: 0.07, crowd: 0, lufs: -26 },
  urgent: { pace: 1.09, span: 1.4, low: 450, high: 3300, grit: 3, bed: 0.1, crowd: 0.45, lufs: -24 },
  frantic: { pace: 1.16, span: 1.15, low: 520, high: 3700, grit: 4.5, bed: 0.14, crowd: 0.9, lufs: -23 },
};

export interface Talk { x: Float32Array; wired: boolean; high: boolean; used: number }

export function trim(x: Float32Array, wired: boolean): Float32Array {
  if (wired) return cut(x, 0.15, x.length / RATE - 0.35, 0.02, 0.05);
  const hop = Math.round(RATE * 0.02), env = envelope(x, hop), top = Math.max(0, ...env);
  let a = 0, z = env.length;
  while (a < z && env[a] < top * 0.1) a++;
  while (z > a && env[z - 1] < top * 0.1) z--;
  return cut(x, Math.max(0, a - 1) * 0.02, (z - a + 3) * 0.02, 0.02, 0.05);
}

function envelope(x: Float32Array, hop: number) {
  const env: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) { let e = 0; for (let j = i; j < i + hop; j++) e += x[j] * x[j]; env.push(Math.sqrt(e / hop)); }
  return env;
}

export function phrase(x: Float32Array, len: number, rng: Rng): Float32Array {
  const all = x.length / RATE;
  if (all <= len + 0.15) return x;
  const hop = Math.round(RATE * 0.02), env = envelope(x, hop);
  const quiet = (from: number, to: number) => {
    let best = Math.round(to / 0.02), least = Infinity;
    for (let f = Math.max(0, Math.round(from / 0.02)); f < Math.min(env.length, Math.round(to / 0.02)); f++) if (env[f] < least) { least = env[f]; best = f; }
    return best * 0.02;
  };
  const slack = all - len, a = slack > 0.5 && rng() < 0.5 ? quiet(slack * 0.3, slack) : 0;
  return cut(x, a, quiet(a + len * 0.75, Math.min(all, a + len * 1.15)) - a, 0.02, 0.06);
}

export function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

export class Voices {
  readonly list: Talk[] = [];
  private clock = 0;
  private rng: Rng;
  constructor(rng: Rng) { this.rng = rng; }
  add(x: Float32Array, wired: boolean, high: boolean) { const y = trim(x, wired); if (y.length > RATE * 0.5) this.list.push({ x: y, wired, high, used: 0 }); }

  next(who: string, high = (hash(who) >>> 7) % 3 === 0, wired?: boolean): Talk | null {
    let pool = this.list.filter((t) => t.high === high && (wired === undefined || t.wired === wired));
    if (!pool.length) pool = this.list.filter((t) => wired === undefined || t.wired === wired);
    if (!pool.length) pool = this.list;
    if (!pool.length) return null;
    if (pool.length >= 9) { const share = hash(who) % 3; pool = pool.filter((_, i) => i % 3 === share); }
    const rested = [...pool].sort((a, b) => a.used - b.used).slice(0, Math.max(1, Math.ceil(pool.length / 3)));
    const t = rested[Math.floor(this.rng() * rested.length)];
    t.used = ++this.clock;
    return t;
  }
}

function through(t: Talk, len: number, T: Texture, rng: Rng, bend = 1) {
  const k = T.pace * bend, y = speed(phrase(t.x, len * k, rng), k);
  filter(filter(y, 'hp', t.wired ? T.low * 0.8 : T.low, 0.8), 'lp', T.high, 0.9);
  const lift = t.wired ? 1.3 : 2.2;
  for (let i = 0; i < y.length; i++) y[i] *= lift;
  return filter(drive(y, t.wired ? T.grit * 0.7 : T.grit), 'lp', T.high * 1.15);
}

export function transmission(v: Voices, src: Source, who: string, mood: Mood, rng: Rng, chars = 40): Made | null {
  const T = TEXTURE[mood], desk = who === 'Dispatch';
  const first = v.next(who, desk ? true : undefined);
  if (!first) return null;
  const len = clamp(0.7 + chars / 45, 0.8, 2.2) * (T.span / 1.8);
  const bend = 0.97 + (hash(who) % 7) * 0.01;
  const a = through(first, Math.min(len, T.span), T, rng, bend);
  const second = rng() < T.crowd ? v.next(`${who}+`, !first.high) : null;
  const b = second && second !== first ? through(second, T.span * 0.6, T, rng) : null;
  const lead = 0.07, at = a.length / RATE;
  const bAt = lead + at + (mood === 'frantic' ? -0.15 : 0.12);
  const end = b ? bAt + b.length / RATE : lead + at;
  const m = new Mix(end + 0.3);
  m.add(cut(src('light_switch'), 0, 0.05), 0, 0.5).add(hiss(src, 0.09, rng() * 1.5), 0.01, 0.45);
  m.add(hiss(src, Math.min(1.9, end), 0.05), 0.04, T.bed);
  if (end > 1.9) m.add(hiss(src, end - 1.8, 0.05), 1.8, T.bed);
  m.add(a, lead, 1);
  if (b) m.add(hiss(src, 0.07, 0.6), bAt - 0.03, 0.4).add(b, bAt, 0.8);
  if (mood === 'frantic') for (let i = 0; i < 3; i++) m.add(hiss(src, 0.05, rng() * 1.5), lead + rng() * (end - lead), 0.35);
  if (mood === 'calm') m.add(tone(src, 620, 0.07, true), end + 0.02, 0.25);
  else if (desk) m.add(tone(src, 1100, 0.05), end + 0.02, 0.2);
  m.add(hiss(src, mood === 'calm' ? 0.22 : 0.12, 1.1), end + 0.06, 0.4);
  return finish(m.x, T.lufs);
}

export function call(v: Voices, id: number, high: boolean, mood: Mood, rng: Rng): Made | null {
  const t = v.next(`officer${id}`, high, false);
  if (!t) return null;
  const calm = mood === 'calm', k = (calm ? 0.98 : 1.08) + (hash(`${id}`) % 5) * 0.012;
  const y = speed(phrase(t.x, (calm ? 1.3 : 0.95) * k, rng), k);
  filter(y, 'hp', calm ? 180 : 320, 0.8);
  if (!calm) {
    const push = filter(y.slice(), 'bp', 1800, 0.9);
    for (let i = 0; i < y.length; i++) y[i] = y[i] * 1.3 + push[i] * 2.2;
    drive(y, 2.5);
  }
  filter(y, 'lp', 4500);
  const m = new Mix(y.length / RATE + 0.35).add(y, 0, 1).add(filter(y.slice(), 'lp', 1800), 0.11, 0.22).add(filter(y.slice(), 'lp', 1200), 0.23, 0.1);
  return finish(m.x, calm ? -28 : -23);
}
