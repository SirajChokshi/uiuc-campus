import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import type { Library } from '../../characters/melee/library.ts';
import { BLOWS } from './blows.ts';

const turns = { parry: 0, counter: 0 };
const chosen = new WeakMap<BrawlMove, boolean>();

function other(m: BrawlMove, kind: keyof typeof turns) {
  let o = chosen.get(m);
  if (o === undefined) chosen.set(m, (o = turns[kind]++ % 2 === 1));
  return o;
}

const straight = (shape: string) => shape === 'straight' || shape === 'jab';

export function parryFor(lib: Library, m: BrawlMove): Take | undefined {
  const left = lib.take('parry_left');
  return left && (!lib.take('parry') || other(m, 'parry')) ? left : undefined;
}

export function counterFor(lib: Library, m: BrawlMove, c: string): Take | undefined {
  const s = BLOWS[c];
  if (!s) return undefined;
  if (s.shape === 'hook') return lib.take(s.hand ? 'enemy_counter_hook_right' : 'enemy_counter_hook_left');
  if (!straight(s.shape)) return undefined;
  const left = lib.take('enemy_counter_left');
  return left && (!s.hand || other(m, 'counter')) ? left : undefined;
}

export function missFor(lib: Library, c: string, hand: number): Take | undefined {
  const s = BLOWS[c];
  if (!s) return undefined;
  if (s.shape === 'hook') return lib.take(hand ? 'whiff_hook_right' : 'whiff_hook_left');
  return straight(s.shape) && !hand ? lib.take('whiff_left') : undefined;
}
