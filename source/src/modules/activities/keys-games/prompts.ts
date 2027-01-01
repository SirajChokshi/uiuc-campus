import type { Input } from '../../../core/input.ts';
import { layout } from '../../../core/keys/layout.ts';
import { caps, controlName, fill, hasTokens, key, now, type Named } from '../../../core/keys/prompt.ts';
import { holdsTrigger } from './trigger.ts';
import { fighting, hint } from '../peaceful-offers/hints.ts';

type Device = Pick<Input, 'controls' | 'usingPad'> & Partial<Pick<Input, 'locked' | 'lockRefused'>>;

const NAMES: Record<string, Named | 'shoot'> = {
  E: 'interact', Space: 'jump', Shift: 'sprint', Move: 'move', WASD: 'move', Aim: 'move', AD: 'steer', Shoot: 'shoot',
  interact: 'interact', jump: 'jump', sprint: 'sprint', move: 'move', steer: 'steer', shoot: 'shoot', leave: 'leave',
};

const named = (k: string) => (Object.hasOwn(NAMES, k) ? NAMES[k] : undefined);

const CLASSIC: Record<string, string> = { interact: 'E', jump: 'Space', sprint: 'Shift', move: 'Move', steer: 'AD', shoot: 'Shoot' };
export const classicName = (k: string, move = 'Move') => (k === 'move' ? move : Object.hasOwn(CLASSIC, k) ? CLASSIC[k] : k);

export const live = (input: Device | undefined): boolean => !!input?.controls;

export const stamp = (input: Device) => (live(input) ? `${input.usingPad ? 1 : 0}.${now.version}.${layout.version}.${holdsTrigger(input) ? 1 : 0}` : '');

function action(k: string): Named | undefined {
  const n = named(k);
  return n === 'shoot' ? 'jump' : n;
}

export const OR = '\u200b/';

export function gameCaps(input: Device, k: string): string[] | null {
  if (fighting(k)) return [];
  const a = action(k);
  if (!a) return null;
  if (named(k) === 'shoot' && holdsTrigger(input)) return [controlName(a, 'game', input.usingPad), OR, controlName('attack', 'game', input.usingPad)];
  return a === 'move' ? [controlName(a, 'game', input.usingPad)] : caps(a, 'game', input.usingPad);
}

export function gameCap(input: Device, k: string, gap = ''): string | null {
  if (fighting(k)) return '';
  const a = action(k);
  if (!a) return null;
  return gap ? caps(a, 'game', input.usingPad).join(gap) : controlName(a, 'game', input.usingPad);
}

export function gameWord(k: string): string | null {
  if (fighting(k)) return '';
  const a = action(k);
  return a ? key(a, 'game') : null;
}

const SPOKEN: Record<string, string> = { LS: 'left stick', RS: 'right stick' };
export function spokenLine(input: Device, t: string) {
  t = hint(t, 'game');
  if (!hasTokens(t)) return t;
  return t.replace(/\{key:\w+(?:@\w+)?\}/g, (m) => { const n = fill(m, 'game', input.usingPad); return input.usingPad ? SPOKEN[n] ?? n : n; });
}

export class LiveLines {
  private input: Device;
  private lines = new Map<HTMLElement, string>();
  private seen = '';
  constructor(input: Device) { this.input = input; }

  write(e: HTMLElement, t: string) {
    t = hint(t, 'game');
    if (!live(this.input) || !hasTokens(t)) { this.lines.delete(e); e.textContent = t; return; }
    this.tick();
    this.lines.set(e, t);
    e.textContent = spokenLine(this.input, t);
  }

  tick() {
    if (!live(this.input)) return false;
    const s = stamp(this.input);
    if (s === this.seen) return false;
    this.seen = s;
    for (const [e, t] of this.lines) e.textContent = spokenLine(this.input, t);
    return true;
  }
}

const FACE: Record<string, string> = { A: '#3c9a3f', B: '#d2403a', X: '#2f72d0', Y: '#d9a20f' };
export const padTint = (cap: string): [string, string] => [FACE[cap] ?? '#2b3442', cap === 'Y' ? '#1a1404' : '#fff'];
