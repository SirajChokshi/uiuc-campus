import type { PRoom } from '../plan.ts';
import type { Laid } from './pass.ts';

export const claimed = new WeakSet<PRoom>();

export function sparing(mine: Set<number>, laid: Laid, edit: (rest: Laid) => Laid | void): Laid {
  const rest: Laid = { items: laid.items.filter((i) => !mine.has(i.room)), npcs: laid.npcs.filter((n) => !mine.has(n.room)) };
  const out = edit(rest) ?? rest;
  return {
    items: [...out.items.filter((i) => !mine.has(i.room)), ...laid.items.filter((i) => mine.has(i.room))],
    npcs: [...out.npcs.filter((n) => !mine.has(n.room)), ...laid.npcs.filter((n) => mine.has(n.room))],
  };
}
