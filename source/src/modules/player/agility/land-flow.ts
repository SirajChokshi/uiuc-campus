import { mantleCarry } from '../feel/traverse.ts';
import type { Traversal } from '../moves/parkour.ts';

export const NEXT_MOVE = 0.1;

export function runOn(m: Traversal, planned: number, onward: boolean) {
  const f = m.flow;
  if (!f || !onward || f.enter < 1.5) return;
  if (f.plain && m.kind === 'mantle') m.fitted = true;
  f.plain = false;
  if (m.kind !== 'mantle' || planned <= 0) return;
  m.exit = Math.max(m.exit, mantleCarry(m.top - m.from.y, f.enter));
  f.leave = m.exit;
}
