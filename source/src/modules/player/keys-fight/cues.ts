import { keyLabel } from '../../../core/keymap.ts';
import { controlName, key, now, reachable } from '../../../core/keys/prompt.ts';

export type FightControl = 'attack' | 'jump' | 'back' | 'sprint' | 'heavy';

const CLASSIC: Record<Exclude<FightControl, 'heavy'>, [string, string]> = { attack: ['J', 'RT'], jump: ['Space', 'A'], back: ['S', 'LS ↓'], sprint: ['Shift', 'B'] };

export const onePress = (pad = now.pad) => now.live && reachable('heavy', 'fight', pad);

export function fightCap(c: FightControl, pad: boolean) {
  if (now.live) return controlName(c, 'fight', pad);
  const k = CLASSIC[c === 'heavy' ? 'attack' : c];
  return pad ? k[1] : keyLabel(k[0]);
}

export function rowKeys<C extends FightControl>(keys: readonly C[], pad: boolean): readonly FightControl[] {
  const n = keys.length;
  return n >= 2 && keys[n - 2] === 'jump' && keys[n - 1] === 'attack' && onePress(pad) ? [...keys.slice(0, n - 2), 'heavy'] : keys;
}

export const fightKey = (c: FightControl, classic: string) => (now.live ? key(c, 'fight') : classic);

export const progressKey = (c: FightControl, _pad: boolean, classic: string) => fightKey(c, classic);

export const punchCue = (pad: boolean) => (now.live ? `${key('attack', 'fight')} to punch` : pad ? 'RT to punch' : 'Click or J to punch');
