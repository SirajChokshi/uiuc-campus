import type { Plan } from '../plan.ts';

const claims = new WeakMap<Plan, Map<number, string>>();

export function claim(plan: Plan, room: number, pass: string) {
  let m = claims.get(plan);
  if (!m) claims.set(plan, (m = new Map()));
  m.set(room, pass);
}

export const claimedBy = (plan: Plan, room: number): string | undefined => claims.get(plan)?.get(room);

const owners = new WeakMap<Plan, Map<number, object>>();

export function own(plan: Plan, room: number, pass: object | undefined) {
  let m = owners.get(plan);
  if (!pass) { m?.delete(room); return; }
  if (!m) owners.set(plan, (m = new Map()));
  m.set(room, pass);
}
export const ownerOf = (plan: Plan, room: number) => owners.get(plan)?.get(room);
export const anyOwned = (plan: Plan) => !!owners.get(plan)?.size;
const PLAIN = new Set(['tpl-shared']);
export const keepPlain = (name: string) => { PLAIN.add(name); };

const mended = new WeakMap<Plan, Map<number, string>>();
export function mend(plan: Plan, room: number, name: string) {
  let m = mended.get(plan);
  if (!m) mended.set(plan, (m = new Map()));
  m.set(room, name);
}
export const mendedBy = (plan: Plan, room: number) => mended.get(plan)?.get(room);
const confirmed = new WeakMap<Plan, Map<number, string>>();
export function confirm(plan: Plan, room: number, name: string) {
  let m = confirmed.get(plan);
  if (!m) confirmed.set(plan, (m = new Map()));
  m.set(room, name);
}
export const confirmedBy = (plan: Plan, room: number) => confirmed.get(plan)?.get(room);
const dressed = new WeakMap<Plan, Set<number>>();
export function dress(plan: Plan, room: number) {
  let s = dressed.get(plan);
  if (!s) dressed.set(plan, (s = new Set()));
  s.add(room);
}
export const onlyDressed = (plan: Plan, room: number) => !!dressed.get(plan)?.has(room);
export const styledBy = (plan: Plan, room: number) => { const o = ownerOf(plan, room); return o && !PLAIN.has(claimedBy(plan, room) ?? '') ? o : undefined; };
const styled = (plan: Plan) => { let n = 0; for (const i of owners.get(plan)?.keys() ?? []) if (styledBy(plan, i)) n++; return n; };
export const anyStyled = (plan: Plan) => styled(plan) > 0;
export const manyOwned = (plan: Plan) => styled(plan) > plan.rooms.length / 4;

export const signedRooms = new WeakSet<object>();

export const overdrawn = new WeakSet<object>();
