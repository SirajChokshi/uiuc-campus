import { calmMood } from '../peaceful-cabby/index.ts';
import type { RiderMood, RideTier } from '../cabby-core/api.ts';
import { PREMIUM_LEVEL, PRO_LEVEL } from '../missions/career.ts';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const clamp01 = (v: number) => clamp(v, 0, 1);
export const num = (v: number, or = 0) => (Number.isFinite(v) ? v : or);

export interface Mood {
  hurry: number;
  tender: number;
  fare: number;
  tips: number;
  par: number;
  fade: number;
  idle: number;
  lost: number;
  horn: number;
  wait: number;
  cap?: number;
  thrill?: number;
  tricks?: boolean;
  quits?: boolean;
  level?: number;
  day: number;
  night: number;
  gauge: string;
  care: string;
}

const plain = { fare: 1, idle: 1, lost: 1, horn: 1, wait: 1, gauge: 'Pace', care: 'Comfort' };

export const MOODS: Record<RiderMood, Mood> = {
  regular: { ...plain, hurry: 0.5, tender: 1, tips: 1, par: 11, fade: 1.1, day: 30, night: 28 },
  hurry: { ...plain, hurry: 0.85, tender: 0.6, tips: 1.35, par: 12.5, fade: 1, idle: 1.5, lost: 1.4, horn: 0, wait: 1.6, tricks: true, quits: true, day: 18, night: 8 },
  gentle: { ...plain, hurry: 0.2, tender: 1.6, tips: 1.3, par: 8.5, fade: 1.4, idle: 0.4, lost: 0.7, horn: 1.5, wait: 0.7, cap: 19, care: 'Nerves', day: 14, night: 22 },
  errand: { ...plain, hurry: 0.55, tender: 1, tips: 1.1, par: 11, fade: 1.1, lost: 0.8, day: 16, night: 5 },
  thrill: { ...plain, hurry: 0.8, tender: 0.5, tips: 1.3, par: 12.5, fade: 1, idle: 1.4, lost: 0.3, horn: 0, wait: 1, thrill: 14, tricks: true, gauge: 'Thrill', care: 'Vehicle', day: 12, night: 24 },
  vip: { ...plain, hurry: 0.5, tender: 1.4, fare: 1.1, tips: 1.7, par: 10, fade: 0.9, idle: 1.3, lost: 1.3, horn: 1.6, wait: 1.5, cap: 25, level: PREMIUM_LEVEL, gauge: 'Schedule', day: 26, night: 18 },
  star: { ...plain, hurry: 0.55, tender: 1.3, fare: 1.5, tips: 2.2, par: 11.5, fade: 1, idle: 1.2, lost: 1.2, horn: 0, wait: 1.3, cap: 29, level: PRO_LEVEL, gauge: 'Schedule', day: 14, night: 20 },
};
export const MOOD_LIST = Object.keys(MOODS) as RiderMood[];
export const moodOf = (m: RiderMood): Mood => MOODS[calmMood(m)] ?? MOODS.regular;

export interface Tier {
  fare: number;
  tips: number;
  tender: number;
  share: number;
  lean: Partial<Record<RiderMood, number>>;
}

export const TIERS: Record<RideTier, Tier> = {
  standard: { fare: 1, tips: 1, tender: 1, share: 40, lean: {} },
  comfort: { fare: 1.15, tips: 1.15, tender: 1.1, share: 35, lean: { gentle: 1.4, vip: 2, star: 1.5, thrill: 0.6 } },
  xl: { fare: 1.25, tips: 1.2, tender: 1, share: 35, lean: { thrill: 1.5, regular: 1.3, vip: 0.5, star: 0.6 } },
  premier: { fare: 1.4, tips: 1.4, tender: 1.2, share: 40, lean: { vip: 3, star: 3, gentle: 1.2, errand: 0.6 } },
};
export const TIER_LIST = Object.keys(TIERS) as RideTier[];
export const tierOf = (t: RideTier): Tier => TIERS[t] ?? TIERS.standard;
