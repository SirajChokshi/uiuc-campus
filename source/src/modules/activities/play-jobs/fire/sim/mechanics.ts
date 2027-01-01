import type { XZ } from '../../../../../core/data.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Recipe, SpotSpec } from '../api.ts';

export type Link = readonly [number, number] | {
  from: number; to: number;
  oneWay?: boolean;
  pace?: number;
};

export interface WebSpec {
  links: readonly Link[];
  every: number;
  hold: number;
  fronts?: number;
}

export interface WindShift {
  at: number;
  toward: XZ;
  strength?: number;
}

export interface WindSpec {
  toward: XZ;
  strength?: number;
  shifts?: readonly WindShift[];
  gusts?: { every: number; last?: number; boost?: number };
}

export interface FlareSpec {
  at: readonly number[];
  after?: number;
  heat?: number;
  times?: number;
}

export interface Mechanics { webs?: readonly WebSpec[]; wind?: WindSpec; flares?: readonly FlareSpec[] }

export function withMechanics(r: Recipe, m: Mechanics): Recipe {
  return { ...r, extra: { ...r.extra, sim: { ...mechanicsOf(r), ...m } } };
}

export function mechanicsOf(r: { extra?: Record<string, any> }): Mechanics {
  const m = r.extra?.sim;
  return m && typeof m === 'object' ? m : {};
}

export function linksNear(spots: readonly SpotSpec[], reach: number, only?: readonly number[]): [number, number][] {
  const ids = (only ?? spots.map((_, i) => i)).filter((i) => spots[i] && !spots[i].hazard), out: [number, number][] = [];
  for (let a = 0; a < ids.length; a++) for (let b = a + 1; b < ids.length; b++) {
    const p = spots[ids[a]], q = spots[ids[b]];
    const dy = p.up - q.up + (p.base !== undefined && q.base !== undefined ? p.base - q.base : 0);
    if (Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1], dy) <= reach) out.push([ids[a], ids[b]]);
  }
  return out;
}

export const num = (v: unknown, fallback: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback);

const unit = (d: unknown): XZ => {
  if (!Array.isArray(d)) return [0, 0];
  const x = num(d[0], 0), z = num(d[1], 0), l = Math.hypot(x, z);
  return l > 1e-6 ? [x / l, z / l] : [0, 0];
};

export const WIND_NOTICE = 2.5;

export class Wind {
  toward: XZ; strength: number;
  gusting = false;
  coming: 'turn' | 'gust' = 'turn';
  turns = 0; gusts = 0;
  private shifts: WindShift[];
  private every = 0; private last = 3; private boost = 1.6; private clock = 0; private told = false; private toldTurn = false;

  constructor(w: WindSpec) {
    this.toward = unit(w.toward); this.strength = num(w.strength, 0.5, 0, 0.8);
    this.shifts = (Array.isArray(w.shifts) ? w.shifts : []).filter((s: WindShift) => s && Number.isFinite(s.at)).sort((a: WindShift, b: WindShift) => a.at - b.at);
    if (w.gusts) { this.every = num(w.gusts.every, 14, 8, 120); this.last = num(w.gusts.last, 3, 1, this.every / 2); this.boost = num(w.gusts.boost, 1.6, 1, 2.5); }
  }

  tick(t: number, dt: number): boolean {
    let tell = false;
    const s = this.shifts[0];
    if (s) {
      if (!this.toldTurn && t >= s.at - WIND_NOTICE) { this.toldTurn = true; tell = true; this.coming = 'turn'; }
      if (t >= s.at) { this.shifts.shift(); this.toldTurn = false; this.toward = unit(s.toward); this.strength = num(s.strength, this.strength, 0, 0.8); this.turns++; }
    }
    if (this.every) {
      this.clock += dt;
      if (!this.told && this.clock >= this.every - WIND_NOTICE) { this.told = true; tell = true; this.coming = 'gust'; }
      if (!this.gusting && this.clock >= this.every) { this.gusting = true; this.gusts++; }
      if (this.clock >= this.every + this.last) { this.clock = 0; this.gusting = false; this.told = false; }
    }
    return tell;
  }

  along(from: XZ, to: XZ) {
    const x = to[0] - from[0], z = to[1] - from[1], d = Math.hypot(x, z);
    return d < 1e-6 ? 0 : ((x * this.toward[0] + z * this.toward[1]) / d) * clamp(d / 3);
  }

  pace(from: XZ, to: XZ) {
    const k = this.along(from, to) * this.strength;
    return clamp(1 + (k > 0 && this.gusting ? k * this.boost : k), 0.25, 2.5);
  }
}

export function heading(d: XZ) {
  const names = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
  return names[(Math.round(Math.atan2(d[0], -d[1]) / (Math.PI / 4)) + 8) % 8];
}
