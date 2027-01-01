import { ALL_RED, Signals, YELLOW, type Controller } from '../signals.ts';

export const PHASE = 13, SET_OFF = 6;

const phases = new WeakMap<Controller, number>();

export function scrambleIn(c: Controller, t: number): number {
  let k = phases.get(c);
  if (k === undefined) {
    if (new Set(c.phase.values()).size < c.green.length) { k = c.green.length - 1; c.cycle += PHASE - c.green[k]; c.green[k] = PHASE; }
    else { k = c.green.push(PHASE) - 1; c.cycle += PHASE + YELLOW + ALL_RED; }
    phases.set(c, k);
  }
  const [a, u] = Signals.at(c, t);
  if (a === k) return u < SET_OFF ? u - SET_OFF : c.cycle - u;
  let left = c.green[a] + YELLOW + ALL_RED - u;
  for (let i = a + 1; i < k; i++) left += c.green[i] + YELLOW + ALL_RED;
  return left;
}
