import { mayFight } from './index.ts';

interface Fight {
  press?(): void;
  jump?(): boolean;
  stop?(): void;
  release?(): void;
  readonly hostile?: readonly unknown[];
  readonly action?: string;
  buffer?: { clear(): void };
  guarding?: boolean;
  blocking?: boolean;
  jumpOwned?: boolean;
  [k: string]: unknown;
}

const NOTHING = () => {};
const NEVER = () => false;
const MOVES = ['press', 'start', 'dodge', 'decide', 'square'];

export function calmFight(melee: object | null | undefined) {
  if (!melee || mayFight()) return;
  const m = melee as Fight;
  for (const k of MOVES) if (typeof m[k] === 'function' && m[k] !== NOTHING) m[k] = NOTHING;
  if (typeof m.jump === 'function') m.jump = NEVER;
  m.buffer?.clear?.();
  if (m.hostile?.length) m.release?.();
  if (m.guarding || (m.action && m.action !== 'none')) m.stop?.();
  if ('guarding' in m) m.guarding = false;
  if ('blocking' in m) m.blocking = false;
  if ('jumpOwned' in m) m.jumpOwned = false;
}
