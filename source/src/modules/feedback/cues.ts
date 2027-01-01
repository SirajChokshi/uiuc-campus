import type { Anim } from '../characters/api.ts';
import type { FxAccent } from '../fx/api.ts';
import type { CueName } from './api.ts';
import { RANK, type Pattern } from './haptics.ts';

export interface Lens { fov?: number; push?: number; up?: number; side?: number; nod?: number; seconds?: number }

export interface CueDef {
  rumble: Pattern;
  rank: number;
  gap: number;
  sound?: string;
  backup?: string;
  volume?: number;
  placed?: boolean;
  fx?: FxAccent;
  color?: string;
  confetti?: number;
  dust?: boolean;
  shake?: number;
  lens?: Lens;
  gesture?: Anim;
  group?: 'progress' | 'contact';
  weight?: number;
}

const WARM = '#ffb35c', GOLD = '#ffd166', COOL = '#8fd3ff', GREEN = '#5fe08a';

export const gainOf = (strength: number) => 0.55 + 0.9 * strength;

export const CUES: Record<CueName, CueDef> = {
  interact: { rumble: [[0, 0.14, 40]], rank: RANK.light, gap: 0.15, sound: 'click', volume: 0.5, group: 'progress', weight: 1 },
  refuse: { rumble: [[0, 0.22, 50], [0.11, 0.22, 50]], rank: RANK.light, gap: 0.4, sound: 'error', volume: 0.7, group: 'progress', weight: 2 },
  enter: { rumble: [[0, 0.18, 70]], rank: RANK.light, gap: 0.5, sound: 'car_door' },
  exit: { rumble: [[0, 0.13, 50]], rank: RANK.light, gap: 0.5, sound: 'car_door_open' },

  tick: { rumble: [[0, 0.12, 35]], rank: RANK.light, gap: 0.2, sound: 'hover', volume: 0.8, group: 'progress', weight: 1 },
  spend: { rumble: [[0, 0.12, 45]], rank: RANK.light, gap: 0.25, sound: 'pay', volume: 0.8, group: 'progress', weight: 2 },
  money: { rumble: [[0, 0.13, 40], [0.09, 0.18, 50]], rank: RANK.light, gap: 0.4, sound: 'coins', volume: 0.8, group: 'progress', weight: 2 },
  pickup: { rumble: [[0, 0.2, 60]], rank: RANK.reward, gap: 0.2, sound: 'pickup', fx: 'glint', color: WARM, group: 'progress', weight: 3 },
  checkpoint: { rumble: [[0, 0.26, 70]], rank: RANK.reward, gap: 0.25, sound: 'checkpoint', fx: 'pulse', color: COOL, group: 'progress', weight: 4, lens: { fov: 2, seconds: 0.45 } },
  heal: { rumble: [[0, 0.14, 120], [0.14, 0.08, 140]], rank: RANK.light, gap: 1, sound: 'heal', volume: 0.7, fx: 'rise', color: GREEN, group: 'progress', weight: 3 },
  collect: { rumble: [[0, 0.2, 50], [0.1, 0.32, 80]], rank: RANK.reward, gap: 0.3, sound: 'collect', fx: 'glint', color: '#ff8a1f', group: 'progress', weight: 5, lens: { fov: 1.2, seconds: 0.4 } },

  start: { rumble: [[0, 0.24, 90]], rank: RANK.reward, gap: 1, sound: 'activity_start', group: 'progress', weight: 6 },
  discover: { rumble: [[0, 0.12, 110], [0.16, 0.16, 160]], rank: RANK.reward, gap: 2, sound: 'discover', volume: 0.9, fx: 'pulse', color: '#ffe2a8', group: 'progress', weight: 4.5, lens: { fov: 2.5, push: -0.3, seconds: 1.4 } },
  escape: { rumble: [[0, 0.3, 140], [0.16, 0.18, 160], [0.34, 0.09, 200]], rank: RANK.outcome, gap: 3, sound: 'wanted_clear', group: 'progress', weight: 7, lens: { fov: -1.5, seconds: 1.2 } },
  success: { rumble: [[0, 0.24, 70], [0.12, 0.32, 70], [0.24, 0.45, 160]], rank: RANK.outcome, gap: 1, sound: 'activity_success', confetti: 50, gesture: 'cheer_pump', group: 'progress', weight: 8, lens: { fov: 2, push: -0.25, seconds: 1 } },
  medal: { rumble: [[0, 0.26, 70], [0.12, 0.34, 70], [0.26, 0.55, 200]], rank: RANK.outcome, gap: 1, sound: 'unlock_reward', fx: 'crown', color: GOLD, confetti: 30, gesture: 'cheer_pump', group: 'progress', weight: 9, lens: { fov: 2.5, push: -0.3, seconds: 1.1 } },
  level_up: { rumble: [[0, 0.2, 60], [0.1, 0.28, 60], [0.2, 0.38, 60], [0.32, 0.6, 240]], rank: RANK.outcome, gap: 1.5, sound: 'level_up', volume: 0.8, fx: 'crown', color: GOLD, group: 'progress', weight: 10, lens: { fov: 3, push: -0.35, up: 0.1, seconds: 1.3 } },
  fail: { rumble: [[0, 0.4, 180], [0.24, 0.22, 240]], rank: RANK.outcome, gap: 1.5, sound: 'activity_fail', gesture: 'shake_head', group: 'progress', weight: 8, lens: { fov: -2, nod: -0.012, seconds: 1 } },

  countdown: { rumble: [[0, 0.2, 60]], rank: RANK.reward, gap: 0.3, sound: 'countdown' },
  go: { rumble: [[0, 0.45, 160]], rank: RANK.impact, gap: 1, sound: 'countdown_go', lens: { fov: 3, push: -0.3, seconds: 0.6 } },
  warn: { rumble: [[0, 0.2, 50], [0.12, 0.2, 50]], rank: RANK.reward, gap: 0.8, sound: 'timer_tick', lens: { fov: -0.8, seconds: 0.3 } },
  alert: { rumble: [[0, 0.4, 90], [0.16, 0.4, 90]], rank: RANK.impact, gap: 1.5, sound: 'wanted', lens: { fov: -2, push: 0.2, seconds: 0.5 } },
  heartbeat: { rumble: [[0, 0.2, 70], [0.2, 0.12, 60]], rank: RANK.light, gap: 0.6, sound: 'heartbeat', volume: 0.8 },

  boost: { rumble: [[0, 0.38, 120], [0.12, 0.24, 140], [0.26, 0.13, 160]], rank: RANK.reward, gap: 1.5, sound: 'boost_surge', backup: 'backfire', volume: 0.6, lens: { fov: 4, push: -0.4, seconds: 0.6 } },
  near_miss: { rumble: [[0, 0.16, 50], [0.05, 0.3, 70]], rank: RANK.reward, gap: 0.5, sound: 'whoosh_car', backup: 'pass_by', volume: 0.8, placed: true, lens: { fov: 1.5, side: 0.15, seconds: 0.35 } },
  trick: { rumble: [[0, 0.24, 70]], rank: RANK.reward, gap: 0.2, sound: 'checkpoint', volume: 0.4 },
  combo: { rumble: [[0, 0.22, 50], [0.1, 0.36, 110]], rank: RANK.reward, gap: 0.8, sound: 'collect', volume: 0.6, fx: 'glint', color: WARM, group: 'progress', weight: 5, lens: { fov: 2, seconds: 0.5 } },
  land: { rumble: [[0, 0.4, 110]], rank: RANK.impact, gap: 0.2, sound: 'land', dust: true, group: 'contact', weight: 2, lens: { up: -0.12, nod: -0.015, seconds: 0.35 } },
  bump: { rumble: [[0, 0.25, 70]], rank: RANK.impact, gap: 0.15, sound: 'bump_suspension', backup: 'impact_soft', volume: 0.7, placed: true, dust: true, group: 'contact', weight: 1 },
  impact: { rumble: [[0, 0.7, 220]], rank: RANK.impact, gap: 0.25, sound: 'impact_soft', placed: true, dust: true, shake: 0.45, group: 'contact', weight: 3, lens: { push: 0.3, fov: -2, seconds: 0.3 } },

  strike: { rumble: [[0, 0.45, 110]], rank: RANK.impact, gap: 0.08, sound: 'punch', placed: true, shake: 0.3, lens: { push: 0.18, fov: -1.2, seconds: 0.22 } },
  block: { rumble: [[0, 0.16, 40], [0.06, 0.3, 60]], rank: RANK.impact, gap: 0.1, sound: 'block', placed: true },
  dodge: { rumble: [[0, 0.14, 80]], rank: RANK.reward, gap: 0.25, sound: 'body_rustle', backup: 'swing', placed: true },
};

export const NAMES = Object.keys(CUES) as CueName[];
export const isCue = (n: unknown): n is CueName => typeof n === 'string' && Object.hasOwn(CUES, n);

export const MEDALS: Record<'bronze' | 'silver' | 'gold', { rumble: Pattern; color: string; strength: number }> = {
  bronze: { rumble: [[0, 0.28, 80], [0.14, 0.4, 140]], color: '#d9935a', strength: 0.4 },
  silver: { rumble: [[0, 0.28, 70], [0.12, 0.36, 70], [0.24, 0.5, 160]], color: '#d6e2ee', strength: 0.6 },
  gold: { rumble: [[0, 0.3, 70], [0.11, 0.4, 70], [0.22, 0.5, 70], [0.36, 0.7, 240]], color: GOLD, strength: 0.85 },
};
