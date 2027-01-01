import { BUTTONS, EXTRA, KEYS, PAD, useIn, type Context } from '../scheme.ts';
import { mayFight, sendable, sentUse } from './index.ts';

const ATTACK: readonly string[] = EXTRA.vehicleFire;
const HEAVY: readonly string[] = EXTRA.heavy;
const GUARD = 'Mouse2';

export function codeAllowed(code: string, c: Context): boolean {
  if (mayFight()) return true;
  if (ATTACK.includes(code)) return sendable('attack', c);
  if (HEAVY.includes(code)) return false;
  if (code === GUARD) return c === 'drive';
  return !code.startsWith('Act:') || sendable(code.slice(4), c);
}

export function withheldButton(b: number, c: Context, classic: boolean): boolean {
  if (mayFight() || c === 'drive') return false;
  if (classic) return b === PAD.RT && !sendable('attack', c);
  const x = BUTTONS.find((k) => k.b === b);
  if (!x || sentUse(x, c)) return false;
  const f = useIn(x, 'fight');
  return !!useIn(x, c) || (!!f && (f.does === 'attack' || f.does === 'heavy' || f.does === 'jump'));
}

export const fightKey = (key: string, c: Context, keysOf: (id: string) => readonly string[]) =>
  !mayFight() && KEYS.some((s) => !!useIn(s, c) && !sentUse(s, c) && keysOf(s.id).includes(key));

const UP = { pressed: false, touched: false, value: 0 };

export function calmPad(p: Gamepad, c: Context, classic: boolean): Gamepad {
  if (mayFight() || !p.buttons.some((b, i) => (b?.pressed || b?.value > 0) && withheldButton(i, c, classic))) return p;
  return {
    id: p.id, index: p.index, connected: p.connected, mapping: p.mapping, timestamp: p.timestamp, axes: p.axes,
    buttons: Array.from(p.buttons, (b, i) => (withheldButton(i, c, classic) ? UP : b)),
    vibrationActuator: p.vibrationActuator, hapticActuators: (p as { hapticActuators?: unknown }).hapticActuators,
  } as unknown as Gamepad;
}
