
export const LIMIT = 100;
export const SETTLE = 5, RECOVER = 1.5;

export type Mood = 'easy' | 'sore' | 'cross' | 'done';

export interface Temper {
  fuse?: number;
  settle?: number;
  recover?: number;
}

export const ramp = (v: number, a: number, b: number, lo: number, hi: number) => lo + (hi - lo) * Math.min(1, Math.max(0, (v - a) / (b - a)));

export const moodOf = (strain: number): Mood => (strain >= LIMIT ? 'done' : strain >= 65 ? 'cross' : strain >= 40 ? 'sore' : 'easy');

export interface Felt {
  cost: number;
  before: number;
  strain: number;
  mood: Mood;
}

export class Patience {
  private held = 0;
  private at = -Infinity;
  private fuse: number;
  private settle: number;
  private recover: number;

  constructor(t: Temper = {}) { this.fuse = t.fuse ?? 1; this.settle = t.settle ?? SETTLE; this.recover = t.recover ?? RECOVER; }

  strain(now: number) {
    if (this.held <= 0) return 0;
    return Math.max(0, this.held - this.recover * Math.max(0, now - this.at - this.settle));
  }

  mood(now: number) { return moodOf(this.strain(now)); }

  note(cost: number, now: number, notice = 1, cap = LIMIT): Felt {
    const before = this.strain(now), c = Math.max(0, cost * this.fuse * Math.min(1, Math.max(0, notice))) || 0;
    if (c <= 0) return { cost: 0, before, strain: before, mood: moodOf(before) };
    this.held = Math.max(before, Math.min(cap, before + c)); this.at = now;
    return { cost: c, before, strain: this.held, mood: moodOf(this.held) };
  }

  soothe(points: number, now: number) {
    const s = this.strain(now);
    if (s <= 0) return;
    const wait = Math.max(0, this.settle - (now - this.at));
    this.held = Math.max(0, s - points); this.at = now - (this.settle - wait);
  }

  clear() { this.held = 0; this.at = -Infinity; }
}

export class Tempers<K> {
  private all = new Map<K, Patience>();
  private make: (k: K) => Temper | undefined;
  constructor(make: (k: K) => Temper | undefined = () => undefined) { this.make = make; }
  of(k: K) {
    let p = this.all.get(k);
    if (!p) this.all.set(k, (p = new Patience(this.make(k))));
    return p;
  }
  clear() { this.all.clear(); }
}

interface Spot { x: number; z: number }

export function notice(from: Spot, yaw: number | undefined, at: Spot, loud = 0.3, reach = 25) {
  const dx = at.x - from.x, dz = at.z - from.z, d = Math.hypot(dx, dz), far = reach * (0.6 + loud);
  if (d >= far) return 0;
  const near = ramp(d, far * 0.4, far, 1, 0);
  if (d < 3 || yaw === undefined || !Number.isFinite(yaw)) return near;
  const ahead = (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d;
  return near * Math.max(ramp(ahead, -0.2, 0.5, 0, 1), ramp(loud, 0.4, 0.9, 0, 1));
}

export class Voice {
  private pick: () => number;
  private last = '';
  constructor(pick: () => number = Math.random) { this.pick = pick; }
  say(lines: readonly string[]) {
    if (!lines.length) return '';
    let i = Math.min(lines.length - 1, Math.floor(this.pick() * lines.length));
    if (lines[i] === this.last && lines.length > 1) i = (i + 1) % lines.length;
    return (this.last = lines[i]);
  }
}
