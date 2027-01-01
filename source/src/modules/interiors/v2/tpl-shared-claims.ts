import type { Item, Npc } from '../furnish.ts';
import type { Plan, PRoom } from '../plan.ts';

const owned = new WeakSet<PRoom>(), plans = new WeakSet<Plan>();
export const owns = (r: PRoom | undefined) => !!r && owned.has(r);
export function own(plan: Plan, r: PRoom) { owned.add(r); plans.add(plan); }

export function sparing(plan: Plan, laid: { items: Item[]; npcs: Npc[] }, run: () => { items: Item[]; npcs: Npc[] }): { items: Item[]; npcs: Npc[] } {
  if (!plans.has(plan)) return run();
  const mine = (q: { room: number }) => owns(plan.rooms[q.room]);
  const items = laid.items.filter(mine).map((i) => ({ ...i })), npcs = laid.npcs.filter(mine);
  const out = run();
  out.items = [...out.items.filter((i) => !mine(i)), ...items];
  out.npcs = [...out.npcs.filter((n) => !mine(n)), ...npcs];
  return out;
}
