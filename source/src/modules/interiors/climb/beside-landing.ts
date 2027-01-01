import type { XZ } from '../../../core/data.ts';
import { isCirculation } from '../kinds.ts';
import type { Plan, PRoom } from '../plan.ts';

const chosen = new WeakMap<Plan, Map<string, { at: XZ; room: number }>>();
const key = (id: string | undefined, from: XZ, byPlace: boolean) => `${id ?? from.join()}|${byPlace}`;

export function inner(p: Plan, r: PRoom) {
  if (isCirculation(r.kind)) return false;
  return !r.doors.some((d) => {
    if (d.kind === 'exit') return true;
    const o = p.rooms[d.a === r.i ? d.b : d.a];
    return !!o && o.reached && (isCirculation(o.kind) || o.kind === 'stairs');
  });
}

export function noteLanding(p: Plan, id: string | undefined, from: XZ, byPlace: boolean, at: XZ) {
  const room = p.cellRoom[p.grid.idx(at[0], at[1])];
  if (room === undefined || room < 0) return;
  let m = chosen.get(p);
  if (!m) chosen.set(p, (m = new Map()));
  m.set(key(id, from, byPlace), { at, room });
}

export function notedLanding(p: Plan, id: string | undefined, from: XZ, byPlace: boolean): XZ | null {
  const n = chosen.get(p)?.get(key(id, from, byPlace));
  if (!n) return null;
  const inRoom = (k: number) => p.cellRoom[k] === n.room && p.free(k) && !!p.reach[k];
  const k = p.grid.idx(n.at[0], n.at[1]);
  if (k >= 0 && inRoom(k) && p.roomy(k, 0.4)) return n.at;
  for (const r of [0.4, 0.2]) {
    const c = p.nearest(n.at[0], n.at[1], 8, (q) => inRoom(q) && p.roomy(q, r));
    if (c >= 0) return p.pt(c);
  }
  const c = p.nearest(n.at[0], n.at[1], 8, inRoom);
  return c >= 0 ? p.pt(c) : null;
}
