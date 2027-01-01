import { peacefulBump, peacefulRetort } from '../../player/peaceful-start/start.ts';
import type { Reaction } from '../api.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent, State } from '../agent.ts';
import type { Door } from '../spots.ts';
import { clamp } from '../util.ts';
import type { Field } from './route.ts';


export interface Traits { courage: number; temper: number; social: number; nosy: number }

function hash01(seed: number, salt: number) {
  let h = Math.imul((seed | 0) ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function traitsOf(seed: number, timid: boolean, outfit?: string, night = false): Traits {
  let courage = hash01(seed, 1);
  let temper = hash01(seed, 2);
  if (outfit === 'athlete') courage += 0.12;
  if (outfit === 'staff') { courage += 0.08; temper -= 0.15; }
  if (night) temper += 0.12;
  if (timid) { courage *= 0.35; temper *= 0.6; }
  return { courage: clamp(courage, 0, 1), temper: clamp(temper, 0, 1), social: hash01(seed, 3), nosy: hash01(seed, 4) };
}

export type BumpLevel = 'brush' | 'bump' | 'shove' | 'bowl';

export function bumpLevel(speed: number, squareOn: number): BumpLevel | null {
  if (speed < 1 || squareOn < 0.25) return null;
  const force = speed * (0.45 + 0.55 * squareOn);
  return peacefulBump<BumpLevel>(force < 2.4 ? 'brush' : force < 4.6 ? 'bump' : force < 6.3 ? 'shove' : 'bowl');
}

export type Retort = 'sorry' | 'complain' | 'confront' | 'shove' | 'fight' | 'flee';

export function retort(t: Traits, level: BumpLevel, bumps: number, r: number): Retort {
  return peacefulRetort(tempered(t, level, bumps, r));
}

function tempered(t: Traits, level: BumpLevel, bumps: number, r: number): Retort {
  const anger = t.temper + (bumps - 1) * 0.28 + (level === 'brush' ? -0.35 : level === 'bump' ? -0.1 : level === 'shove' ? 0.15 : 0.3) + (r - 0.5) * 0.2;
  if (t.courage < 0.3 && (bumps > 2 || (bumps > 1 && level !== 'brush'))) return 'flee';
  if (bumps >= 3 && t.courage > 0.6 && anger > 1.1) return 'fight';
  if (anger > 0.95 && t.courage > 0.5) return 'shove';
  if (anger > 0.68 && t.courage > 0.4) return 'confront';
  return anger < 0.2 || (level === 'brush' && t.social > 0.4) ? 'sorry' : 'complain';
}

export type Witness = 'flee' | 'cower' | 'back' | 'film' | 'report' | 'intervene';

export function witness(t: Traits, d: number, r: number, friend: boolean, blows: number, roll: number): Witness {
  const nerve = t.courage + (friend ? 0.22 : 0) - Math.min(blows - 1, 4) * 0.08 + (roll - 0.5) * 0.25;
  if (d < (friend ? 16 : 12) && nerve > (friend ? 0.98 : 1.06) && blows < 5) return 'intervene';
  if (nerve < 0.3 && d < Math.max(5, r * 0.75)) return 'cower';
  if (d < 4 && nerve < 0.7) return 'flee';
  if (nerve < 0.45 + (1 - d / r) * 0.25) return d < r ? 'flee' : 'back';
  if (t.social > 0.55 && roll < 0.3) return 'report';
  return t.nosy > 0.38 ? 'film' : 'back';
}

export function contagion(t: Traits, intensity: number, d: number) {
  if (intensity < 0.15 || d > 6) return 0;
  return intensity * (1 - d / 6) * (1.5 - t.courage * 1.3) * 2.2;
}

export type Gawk = 'recoil' | 'help' | 'film' | 'watch' | 'ignore';

export function gawk(t: Traits, d: number, force: number, roll: number): Gawk {
  if (d < 7 && t.courage < 0.7) return 'recoil';
  if (force > 8 && d < 28 && t.courage > 0.78 && t.social > 0.4) return 'help';
  const pull = 0.35 + t.nosy * 0.6 + Math.min(force, 20) / 40 - d / 70;
  if (roll > pull) return 'ignore';
  return t.nosy > 0.55 ? 'film' : 'watch';
}

export type Errand = { door: Door; field: Field; until: number; late: boolean; hurry: number; why: 'class' | 'shelter' };

export function rushPhase(t: number, len: number): 'out' | 'flow' | 'in' | 'late' {
  const k = t / len;
  return k < 0.25 ? 'out' : k < 0.55 ? 'flow' : k < 0.8 ? 'in' : 'late';
}

const COMPASS = ['north', 'northwest', 'west', 'southwest', 'south', 'southeast', 'east', 'northeast'];
export const compass = (dx: number, dz: number) => COMPASS[(Math.round(Math.atan2(-dx, -dz) / (Math.PI / 4)) + 8) % 8];

export function walkAway(d: number) {
  const min = Math.max(1, Math.round(d / 80));
  return d < 60 ? 'just around the corner' : min === 1 ? 'about a minute away' : `about ${min} minutes away`;
}

export interface Moving { x: number; y: number; z: number }

export interface Act {
  kind: Reaction;
  show: State;
  t: number;
  len: number;
  phase: number;
  back: State; saved: number; anim0: Anim; face0: number;
  loose: boolean;
  moved: boolean;
  pose: Anim; poseUntil: number; flash: Anim;
  look: Moving | null;
  lx: number; lz: number;
  go: { x: number; z: number } | null;
  speed: number;
  px: number; pz: number;
  other: Agent | null;
  scene: { id: number; x: number; z: number; until: number } | null;
  check: number;
  stuck: number;
  n: number;
  flag: boolean;
}

export interface Mind extends Traits {
  act: Act | null;
  bumps: number; bumped: number;
  grudge: number;
  talked: number;
  cool: number;
  panic: number;
  gaze: Moving | null; gazeUntil: number;
  errand: Errand | null;
  rider?: 'on' | 'off';
  pending: number;
  cue: { anim: Anim | null; at: number; k: number } | null;
}

export function mindOf(a: Agent): Mind {
  return a.mind ??= {
    ...traitsOf(a.look.seed ?? a.id, a.timid, a.look.outfit, a.ch === 'night'),
    act: null, bumps: 0, bumped: -100, grudge: -100, talked: 0, cool: 0, panic: 0,
    gaze: null, gazeUntil: 0, errand: null, pending: 0, cue: null,
  };
}
