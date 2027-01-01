import type { BrawlMove } from '../../characters/melee/api.ts';
import { BLOWS, type BlowSpec } from '../entry-recoil/blows.ts';
import { EXTRA, type Move, type Style } from '../melee/rules.ts';

const L = (shape: string, big: number, over = 0.85): BlowSpec => ({ shape, hand: 0, big, donor: shape === 'straight' || shape === 'jab' ? 'jab' : 'hook_left', over });
const R = (shape: string, big: number, over = 0.9): BlowSpec => ({ shape, hand: 1, big, donor: 'cross', over });

const SPECS: Record<keyof typeof EXTRA, BlowSpec> = {
  stepJab: L('straight', 0.15, 0.7),
  stepCross: R('straight', 0.25, 0.7),
  powerCross: R('straight', 0.8, 1),
  swingLeft: L('hook', 0.25, 0.6),
  swingRight: R('hook', 0.25, 0.7),
  bigLeft: L('hook', 0.9, 0.8),
  bigRight: R('hook', 0.9, 0.9),
  digLeft: L('body', 0.2),
  digRight: R('body', 0.2),
  shovel: R('body', 0.8, 1),
  riseLeft: L('uppercut', 0.1),
  riseRight: R('uppercut', 0.1),
  liftLeft: L('uppercut', 0.6, 1),
  liftRight: R('uppercut', 0.6, 1),
  overLeft: L('overhand', 0.6),
  rush: R('straight', 0.4, 0.8),
  leap: R('straight', 0.7, 1),
};

export interface Carriage { style: Style; hand: 0 | 1; big: number }
const CARRIAGE = new Map<string, Carriage>();
for (const k of Object.keys(SPECS) as (keyof typeof EXTRA)[]) {
  const m: Move = EXTRA[k], s = SPECS[k];
  BLOWS[m.take!] = s;
  CARRIAGE.set(m.take!, { style: m.style!, hand: s.hand, big: s.big });
}

export const carriageOf = (m: BrawlMove | null) => (m?.take ? CARRIAGE.get(m.take) : undefined);
export const handOf = (m: Move): 0 | 1 => BLOWS[m.take ?? m.clip]?.hand ?? 1;

export interface Lunge { x: number; z: number; far: number; over: number; leap: boolean }
const lunges = new WeakMap<BrawlMove, Lunge>();
export const lungeOf = (m: BrawlMove | null) => (m ? lunges.get(m) : undefined);
export const carryOver = (m: BrawlMove, l: Lunge) => { lunges.set(m, l); };
