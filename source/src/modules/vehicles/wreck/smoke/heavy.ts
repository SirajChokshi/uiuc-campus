import type { Vehicle } from '../../api.ts';
import type { Spec } from '../../specs.ts';
import type { Car } from '../../vehicle.ts';
import type { Blow } from '../api.ts';
import { isHeavy } from '../kinds.ts';
import type { Stage, Wreck } from '../state.ts';
import { reach, type Layout } from './engine.ts';

const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const ramp = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export interface Works {
  rear: boolean;
  cabOver: boolean;
  electric: boolean;
  face: number; engine: number; tank: number;
  tankHalf: number; tankX: number;
  front: number; back: number; drive: number;
  gain: number;
  split: Float32Array;
  splitAt: number; splitSide: number;
}

export const heavyWorks = (v: Vehicle | Car | null | undefined): boolean => !!(v as Car)?.spec && isHeavy(v as Car);

const seatZ = (v: Car) => v.seat?.z ?? v.spec.seat?.[2] ?? -v.spec.l / 2;

export const rearEngine = (kind: string, l: number, seat: number) => kind === 'bus' && seat + l / 2 < Math.max(1.5, l * 0.18);

export function noseOf(v: Car) {
  const hl = v.spec.l / 2, lamp = v.model?.head?.[2];
  return lamp !== undefined && lamp < 0 && lamp > -hl - 0.3 ? clamp(lamp - 0.1, -hl, -hl + 2) : -hl;
}

export function worksOf(v: Car): Works {
  const s: Spec = v.spec, l = s.l, hl = l / 2, seat = seatZ(v), ax = s.axles;
  const front = ax?.[0] ?? -l * 0.3;
  let back = v.trailer?.joint?.axle ?? ax?.[ax.length - 1] ?? l * 0.28, drive = back;
  const W = v.model?.wheels;
  if (W) for (const q of W) { if (q.z > back) back = q.z; if (!q.front && q.z > front + 1.5 && q.z < drive) drive = q.z; }
  const rear = rearEngine(v.kind, l, seat), nose = noseOf(v);
  const cabOver = !rear && (v.kind === 'firetruck' || seat - nose < 1.75);
  const face = rear ? hl : nose;
  const engine = rear ? hl - 0.8 : cabOver ? Math.max(nose + 1, front + 0.2) : (nose + seat - 0.8) / 2 + 0.2;
  const r = s.r ?? 0.48, lo = front + r + 0.5, hi = Math.max(lo, drive - r - 0.5);
  const tankHalf = clamp((hi - lo) / 2, 0.3, 0.7);
  const tank = clamp(rear ? hi - 0.9 : Math.max(lo + 0.5, seat + 1.6), lo, hi);
  return {
    rear, cabOver, electric: !!v.object?.userData?.electric, face, engine, tank, tankHalf, tankX: Math.min(s.w, 2.6) * 0.42,
    front, back, drive, gain: 1 + 0.45 * ramp(1, 0.4, s.tough ?? 1), split: new Float32Array(2), splitAt: -Infinity, splitSide: 0,
  };
}

export const heavyLayout = (k: Works): Layout => (k.rear ? 'rear' : 'front');

export function heavyStrength(s: Pick<Spec, 'tough'>, a: number) { return Math.min(1, a / Math.sqrt(clamp(s.tough ?? 1, 0.4, 1))); }

type Hit = Pick<Blow, 'x' | 'y' | 'z' | 'nx' | 'nz' | 'spread' | 'amount' | 'cost'>;

export function splitBy(k: Works, s: Pick<Spec, 'tough'>, b: Hit) {
  if (k.electric) return 0;
  const side = ramp(0.4, 0.8, Math.abs(b.nx));
  if (side <= 0) return 0;
  const off = Math.abs(b.z - k.tank) - k.tankHalf - Math.min(b.spread, 0.5);
  const near = 1 - ramp(0, 0.9, off), low = 1 - ramp(1.4, 2.2, b.y ?? 0.6);
  const paid = b.cost > 0 ? Math.min(b.amount + 0.1, Math.max(b.amount * 0.75, 0.4 * b.amount + 0.6 * Math.sqrt(Math.min(1, b.cost / 46)))) : b.amount;
  return side * near * low * ramp(0.3, 0.75, heavyStrength(s, paid));
}

const TOUGH = { tough: 0.5 };

export function heavyReach(k: Works, b: Hit, w: number, l: number) {
  const base = reach(heavyLayout(k), b.x, b.z, b.nx, b.nz, b.spread, w, l);
  const side = ramp(0.35, 0.75, Math.abs(b.nx));
  if (side <= 0) return base * k.gain;
  const by = 1 - ramp(0.8, 3, Math.abs(b.z - k.engine) - Math.min(b.spread, 1));
  const fuel = splitBy(k, TOUGH, b) > 0.1 ? 0.8 : 0;
  return ((1 - side) * base + side * Math.max(0.55 + 0.5 * by, fuel)) * k.gain;
}

export const worksFor = (w: Wreck): Works => (w.own.heavyWorks ??= worksOf(w.car));

export type HeavyPart = 'axle:front' | `air:${string}` | 'tank:left' | 'tank:right';
export function tellHeavy(stage: Stage | null, w: Wreck, part: HeavyPart) {
  if (stage && !w.own.restoring) stage.tell(w.car, part as Parameters<Stage['tell']>[1], 'broken');
}

export function heavyBlow(w: Wreck, b: Blow, stage: Stage | null) {
  const k = worksFor(w), i = b.nx < 0 ? 0 : 1, more = splitBy(k, w.car.spec, b);
  if (more < 0.1) return;
  const had = k.split[i];
  k.split[i] = Math.min(1, Math.max(had, more) + 0.4 * Math.min(had, more));
  if (!w.own.restoring) { k.splitAt = b.time; k.splitSide = i ? 1 : -1; }
  if (had < 0.25 && k.split[i] >= 0.25) tellHeavy(stage, w, i ? 'tank:right' : 'tank:left');
}

export function heavyWorn(w: Wreck, by: number) {
  const k: Works | undefined = w.own.heavyWorks;
  if (k && by < 1) for (let i = 0; i < 2; i++) k.split[i] = k.split[i] * by < 0.1 ? 0 : k.split[i] * by;
}
