import type { Plan, PRoom } from '../plan.ts';

const held = new WeakMap<Plan, Map<number, string>>();

export function holdRoom(plan: Plan, r: PRoom, type: string) {
  let m = held.get(plan);
  if (!m) held.set(plan, (m = new Map()));
  m.set(r.i, type);
}

export const heldFor = (plan: Plan, r: PRoom): string | undefined => held.get(plan)?.get(r.i);

let drawing: Map<number, string> | undefined;
export const drawHeld = (plan: Plan) => { drawing = held.get(plan); };
export const finerIn = (room: number) => !!drawing?.has(room);
