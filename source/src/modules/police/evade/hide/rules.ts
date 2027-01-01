import type { XZ } from '../../../../core/data.ts';
import { clamp, dist } from '../../nav.ts';

export type PlaceKind = 'garage' | 'covered' | 'alley' | 'nook' | 'cover' | 'lot';

export interface PlaceRule {
  hidden: number;
  reach: number;
  cool: number;
  notice: number;
  roofed: boolean;
  name: string;
}

export const PLACES: Record<PlaceKind, PlaceRule> = {
  garage: { hidden: 1, reach: 7, cool: 1.6, notice: 0.9, roofed: true, name: 'garage' },
  covered: { hidden: 0.8, reach: 9, cool: 1.5, notice: 1, roofed: true, name: 'cover' },
  nook: { hidden: 0.85, reach: 8, cool: 1.5, notice: 0.9, roofed: false, name: 'spot' },
  alley: { hidden: 0.75, reach: 9, cool: 1.45, notice: 1, roofed: false, name: 'alley' },
  cover: { hidden: 0.7, reach: 9, cool: 1.4, notice: 1, roofed: false, name: 'cover' },
  lot: { hidden: 0.45, reach: 16, cool: 1.2, notice: 1.2, roofed: false, name: 'lot' },
};

export const TUNE = {
  still: { car: 0.6, foot: 0.5 },
  slow: { car: 5, foot: 2.6 },
  settle: 0.6,
  leash: { car: 22, foot: 14 },
  near: { car: 80, foot: 45 },
  rise: 0.6,
  fall: 0.14,
  muffled: 0.7,
  hearing: 0.85,
  outside: 1.5,
  curious: 0.5,
  carReach: 1.25,
  footReachHigh: 1.15,
  through: 2.6,
  fromOutside: 0.65,
  obvious: { car: 25, foot: 14 },
  watched: { car: 22, foot: 9 },
  stretch: { car: 45, foot: 25 },
  alleyMouth: 0.4,
  checkFor: 22,
  lookFor: 3,
  checkedCool: 0.25,
  uneasyCool: 0.4,
  lead: 0.1,
  credit: 0.12,
  creditGap: 20,
  exposed: 12,
  marks: 3,
  markRange: { car: 320, foot: 130 },
};

export type Mode = 'car' | 'foot';

export function hiddenReach(kind: PlaceKind, level: number, mode: Mode, suspicion = 0) {
  const base = PLACES[kind].reach * (0.8 + level * 0.07) * (mode === 'car' ? TUNE.carReach : level >= 4 ? TUNE.footReachHigh : 1);
  return base * (1 + suspicion * 1.5);
}

export function suspicionGain(o: { kind: PlaceKind; mode: Mode; level: number; d: number; speed: number; seen: boolean; outside: boolean }) {
  const R = TUNE.near[o.mode] * (o.seen ? 1 : TUNE.hearing);
  if (o.d >= R || o.speed < TUNE.still[o.mode]) return 0;
  const close = 0.35 + 0.65 * (1 - o.d / R);
  const pace = clamp(0.8 + o.speed / (o.mode === 'car' ? 6 : 5), 0.8, 1.5);
  return TUNE.rise * PLACES[o.kind].notice * close * pace * (0.85 + o.level * 0.06) * (o.seen ? 1 : TUNE.muffled) * (o.outside ? TUNE.outside : 1);
}

export function coolRate(kind: PlaceKind, settled: boolean, suspicion: number, checked: boolean) {
  if (checked) return TUNE.checkedCool;
  const full = settled ? PLACES[kind].cool : 1;
  return Math.min(1.6, full + (TUNE.uneasyCool - full) * clamp(suspicion, 0, 1));
}

export function judgeEntry(at: XZ, vel: XZ, mouth: XZ, dir: XZ | null, mode: Mode, shaken: boolean): 'watched' | 'near' | null {
  const d = dist(at[0], at[1], mouth[0], mouth[1]), sp = Math.hypot(vel[0], vel[1]);
  const k = shaken ? 0.5 : 1;
  if (sp > 1.5 && d < TUNE.watched[mode] * k) {
    const fx = vel[0] / sp, fz = vel[1] / sp;
    const toward = d < 4 ? 1 : ((mouth[0] - at[0]) * fx + (mouth[1] - at[1]) * fz) / d;
    if (toward > 0.5 && (!dir || dir[0] * fx + dir[1] * fz > 0.6)) return 'watched';
  }
  return d < TUNE.obvious[mode] * k ? 'near' : null;
}
