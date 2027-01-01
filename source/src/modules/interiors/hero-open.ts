import type { XZ } from '../../core/data.ts';
import { edgeDist, inPoly, inRect } from './geom.ts';
import type { HeroLevel, HeroRoom, HeroWindow } from './hero-spec.ts';

const open = new WeakSet<HeroRoom>(), airy = new WeakSet<HeroLevel>(), unsealed = new WeakSet<HeroLevel>();

export function openRoom(l: HeroLevel, r: HeroRoom) { open.add(r); airy.add(l); }
export const sealedIn = (l: HeroLevel, r: HeroRoom | null) => l.sealed && !(r && open.has(r));
export const someOpen = (l: HeroLevel) => !l.sealed || airy.has(l);
export const sealedNow = (l: HeroLevel) => l.sealed && !unsealed.has(l);

const by = (r: HeroRoom, x: number, z: number, d: number) => inRect(r.box, x, z, d) && (inPoly(r.room.polygon, x, z) || edgeDist(r.room.polygon, x, z) <= d);
export function standIn(l: HeroLevel, r: HeroRoom | null, [x, z]: XZ) {
  const shut = r ? sealedIn(l, r) : l.sealed && !(airy.has(l) && l.rooms.some((q) => open.has(q) && by(q, x, z, 2)));
  if (l.sealed && !shut) unsealed.add(l); else unsealed.delete(l);
  return shut;
}

const lit = (l: HeroLevel, at: XZ, room = '') => l.rooms.find((r) => open.has(r) && (room ? r.room.id === room || (!l.rooms.some((q) => q.room.id === room) && by(r, ...at, 2)) : by(r, ...at, 2)));
export const admitsLight = (l: HeroLevel, at: XZ) => !l.sealed || (airy.has(l) && !!lit(l, at));
export function windowsOf(l: HeroLevel, list: HeroWindow[]) {
  if (!l.sealed) return list;
  if (!airy.has(l)) return [];
  return list.flatMap((w) => { const r = lit(l, w.at, w.room); return r ? [{ ...w, room: r.room.id }] : []; });
}
