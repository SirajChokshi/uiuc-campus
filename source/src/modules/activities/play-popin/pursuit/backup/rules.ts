import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import type { CaseKind, DriveStyle } from '../api.ts';

export type Help = 'roadblock' | 'cruiser';
export type Grade = 'prime' | 'risky' | 'far';

export const NEAR = 60, FAR = 110;

export interface Quarry { kind: CaseKind; style: DriveStyle; skill: number; level: number; toughness: number }

export function cunning(q: Quarry) {
  const style = q.style === 'twisty' ? 0.6 : q.style === 'direct' ? 0.2 : 0;
  const boss = q.kind === 'finale' && q.toughness > 1 ? 0.45 : 0;
  return clamp(style + boss + (q.skill - 0.8) * 0.6 + 0.15 * hardness(q.level));
}

export interface Moment {
  help: Help;
    gap: number;
    turns: number;
  cunning: number;
}

export function grade(m: Moment): Grade {
  if (m.gap > FAR) return 'far';
  if (m.gap > NEAR) return 'risky';
  if (m.help === 'roadblock' && m.turns > 1 && m.cunning > 0.45) return 'risky';
  return 'prime';
}

export const wasted = (g: Grade) => g === 'far';

export function evadeChance(g: Grade, c: number, turns: number) {
  if (g === 'far') return 1;
  const base = c < 0.15 ? 0 : 0.45 * c;
  return clamp(base + (g === 'risky' ? 0.25 : 0) + 0.05 * Math.min(2, turns) * (c < 0.15 ? 0 : 1), 0, 0.75);
}

export const punch = (gap: number, level: number) => mix(1.35, 1.25, hardness(level)) * mix(1, 0.45, clamp((gap - 70) / 60));

export const stops = (integrity: number, toughness: number, gap: number, level: number) => integrity * toughness <= punch(gap, level);

export const rattle = (integrity: number, toughness: number) => Math.max(0, Math.min(0.6, (integrity - 0.12) * toughness));

export const SHIFT_ON = 28, PATIENCE = 5;
