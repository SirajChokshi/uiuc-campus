import { animated, deformOf } from './authored.ts';
import type { Binding, Lane, N } from './lane.ts';

export const asks = (b: Binding) => animated(b) || deformOf(b) > 0;

export function opted(l: Lane<N, N>): Lane<N, N> {
  if (!l.own) return l;
  const bind = l.bind.bind(l);
  l.bind = (b) => (asks(b) ? bind(b) : null);
  return l;
}
