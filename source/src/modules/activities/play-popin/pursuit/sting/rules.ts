import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import type { DriveStyle } from '../api.ts';
import type { ChaseOpts, Outcome } from '../contract.ts';


export const METER = 110, PAST = 30;
export type Verdict = 'early' | 'perfect' | 'late';

export const meterAt = (before: number) => clamp((METER - PAST - before) / METER);

export function windowFor(level: number) {
  const half = mix(12, 7.5, hardness(level));
  return { from: meterAt(half + 4), to: meterAt(4 - half) };
}
export const judge = (v: number, w: { from: number; to: number }): Verdict => (v < w.from ? 'early' : v > w.to ? 'late' : 'perfect');

export const stingLead = (drive: number, level: number) => drive / mix(9, 12, hardness(level)) + mix(14, 9, hardness(level));

export function stingPace(left: number, due: number, playerDue = 0, help = false) {
  const t = help ? Math.max(due, playerDue + 8) : due;
  return clamp(left / Math.max(1, t), 3.5, 17);
}

export interface Fallout { title: string; note: string; chase: ChaseOpts; end: Partial<Outcome>; alarm: number }
export type Slip = 'early' | 'late' | 'missed' | 'blown';

export function slip(how: Slip, pace: number, worn: number): Fallout {
  switch (how) {
    case 'early': return { title: 'Too early!', note: 'They saw you coming', chase: { pace: pace * 1.05 }, end: { bonus: -0.2, note: 'Caught, the loud way' }, alarm: 1 };
    case 'late': return { title: 'Too late!', note: 'They drove right past you', chase: { pace: pace * 1.12, worn: clamp(worn + 0.2, 0, 0.6) }, end: { bonus: -0.15, note: 'Better late than never' }, alarm: 0 };
    case 'missed': return { title: 'They beat you there!', note: 'The trap is off. Chase them', chase: { pace }, end: { bonus: -0.2 }, alarm: 1 };
    case 'blown': return { title: 'Cover blown!', note: 'So much for subtle', chase: { pace: pace * 1.05 }, end: { bonus: -0.25, note: 'Subtlety is overrated' }, alarm: 1 };
  }
}
export const TRAPPED: Partial<Outcome> = { how: 'trap', leads: 1, bonus: 0.3, pay: 0.06, title: 'Perfect trap!', note: 'Caught red-handed' };


export const racePace = (level: number) => mix(13, 17, hardness(level));
export const PLAYER_PACE = 17;

export function cutPace(theirs: number, mine: number, level: number) {
  const margin = mix(6, 2.5, hardness(level));
  return clamp(theirs / (mine / PLAYER_PACE + margin), 8, racePace(level) + 6);
}

export const SECOND_CHANCE = 160;

export const AMBUSH: Partial<Outcome> = { leads: 1, bonus: 0.25, pay: 0.06, title: 'Cut off!', note: 'They never saw it coming' };
export const RUN_DOWN: Partial<Outcome> = { bonus: 0.1, title: 'Getaway foiled!', note: 'Stopped short of the hideout' };
export const LATE_CATCH: Partial<Outcome> = { bonus: -0.2, title: 'Flushed out!', note: 'They nearly made it inside' };


export type Role = 'loot' | 'lookout';
export interface Side { role: Role; label: string; color: string; stake: string; style: DriveStyle; pace: number; tough: number; tricks: number; end: Partial<Outcome>;   alarm: number }

export const SIDES: Record<Role, Side> = {
  loot: { role: 'loot', label: 'Loot', color: '#f7bb45', stake: 'bonus pay', style: 'straight', pace: 0.95, tough: 1.25, tricks: 0, alarm: 0,
    end: { pay: 0.15, bonus: 0.15, title: 'Loot recovered!', note: 'Every last bit of it' } },
  lookout: { role: 'lookout', label: 'Lookout', color: '#6fb7ff', stake: '2 leads', style: 'twisty', pace: 1.12, tough: 0.8, tricks: 1, alarm: 1,
    end: { leads: 2, bonus: 0.05, title: 'Lookout caught!', note: 'They know where the boss hides' } },
};

export const chooseTime = (level: number) => Math.round(mix(14, 10, hardness(level)));
