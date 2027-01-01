import { bumpLevel, retort, witness, type BumpLevel, type Retort, type Traits } from '../../../pedestrians/reactions/mind.ts';
import type { Role } from '../api.ts';

export const MEET = 0.6;
export const AGAIN = 10;
export const PATIENCE = 1.6;

export type Answer = 'sorry' | 'complain' | 'confront' | 'shove' | 'flee';
export interface Knock { level: BumpLevel; meant: boolean; down: boolean; answer: Answer; push: number; force: number }

export interface Grudge { bumps: number; last: number; hard: number }
export const grudge = (): Grudge => ({ bumps: 0, last: -100, hard: -100 });

const needed = (role: Role) => role === 'client' || role === 'host' || role === 'ally';

export function knock(g: Grudge, t: Traits, role: Role, speed: number, on: number, now: number, roll: number, charge = true): Knock | null {
  const felt = bumpLevel(speed, on);
  if (!felt) return null;
  if (now - g.last > 30) g.bumps = 0;
  const hard = felt !== 'brush';
  const meant = role !== 'foe' && hard && charge && on > 0.7 && now - g.hard < AGAIN;
  g.last = now; g.bumps += hard ? 1 : 0.6;
  if (hard && charge) g.hard = now;
  const level: BumpLevel = meant && felt === 'bump' ? 'shove' : felt;
  const down = level === 'bowl' && (meant || role === 'extra');
  const r: Retort = retort(t, level, Math.ceil(g.bumps), roll);
  let answer: Answer = r === 'fight' ? 'shove' : r;
  if (needed(role) && !meant && (answer === 'shove' || answer === 'flee')) answer = answer === 'shove' ? 'confront' : 'complain';
  const push = !hard ? 0 : level === 'bump' ? 3.2 : 4.6;
  const force = Math.min(1, Math.max(0.1, (speed * (0.45 + 0.55 * on) - 2) / 5));
  return { level, meant, down, answer, push, force };
}

export type Fright = 'flinch' | 'cower' | 'back' | 'flee' | 'film' | 'watch';

export function fright(t: Traits, role: Role, d: number, r: number, fight: boolean, roll: number): Fright | null {
  if (role === 'foe' || role === 'exempt' || d > r) return null;
  if (role === 'ally') return d < 8 ? 'flinch' : null;
  if (!fight) {
    if (t.courage < 0.3 && d < r * 0.5) return 'cower';
    return role === 'extra' ? 'flee' : d < r * 0.6 ? 'back' : 'flinch';
  }
  const w = witness(t, d, r, false, 1, roll);
  switch (w) {
    case 'cower': return 'cower';
    case 'flee': return role === 'extra' ? 'flee' : 'back';
    case 'film': case 'report': return role === 'extra' ? 'film' : 'watch';
    case 'back': case 'intervene': return d < 7 ? 'back' : 'watch';
    default: { const never: never = w; return never; }
  }
}

export type Stance = 'stand' | 'walk' | 'seat' | 'busy' | 'none';
export function stanceOf(anim: string | undefined): Stance {
  if (!anim) return 'stand';
  if (anim === 'walk' || anim === 'run' || anim === 'sprint') return 'walk';
  if (/^(drive|ride|car_|down|get_up|tumble_|home_|jump|fall|vault|mantle|roll|leap_|land_hard|dodge)/.test(anim)) return 'none';
  if (anim.startsWith('sit')) return 'seat';
  if (/^(handoff|receive|high_five|interact|throw|catch|pick_up|kneel|punch|guard|hit|work_|wobble_)/.test(anim)) return 'busy';
  return 'stand';
}
