

import { allows } from '../peaceful.ts';

interface Drawn { userData?: { actor?: unknown; borrowWho?: object; borrowDriver?: boolean; borrowLeft?: object }; visible?: boolean }
export interface Borrowable {
  kind?: string;
  owner?: string;
  driver?: string;
  unoccupied?: boolean;
  stolen?: boolean;
  riders?: unknown;
  passengers?: unknown;
  occupants?: unknown;
  crew?: unknown;
  spec?: { two?: boolean };
  rider?: { object?: unknown } | null;
  riderMine?: boolean;
  object?: { children?: readonly Drawn[] };
  rear?: { children?: readonly Drawn[] } | null;
}

const borrowedSet = new WeakSet<object>();
const watchers = new Set<(v: Borrowable) => boolean>();
const drivers = new Set<(v: Borrowable) => boolean>();
const own = new WeakMap<object, Set<object>>(), strangers = new WeakMap<object, object>();
const lists = new Set<(v: Borrowable) => readonly object[]>();

export const borrowing = () => !allows('theft');

const two = (v: Borrowable) => v.spec?.two ?? (v.kind === 'bike' || v.kind === 'scooter');
const aboard = (q: unknown) => (typeof q === 'number' ? q > 0 : Array.isArray(q) ? q.length > 0 : q instanceof Set || q instanceof Map ? q.size > 0 : !!q);

export function watchOccupied(f: (v: Borrowable) => boolean) {
  watchers.add(f);
  return () => { watchers.delete(f); };
}

export function watchDriver(f: (v: Borrowable) => boolean) {
  drivers.add(f);
  return () => { drivers.delete(f); };
}

export function watchAboard(f: (v: Borrowable) => readonly object[]) {
  lists.add(f);
  return () => { lists.delete(f); };
}

const drawn = (v: Borrowable) => {
  const out: Drawn[] = [];
  for (const kids of [v.object?.children, v.rear?.children]) {
    if (!kids) continue;
    for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k.userData?.actor && k.visible !== false && !(v.riderMine && k === v.rider?.object)) out.push(k);
    }
  }
  return out;
};

export function occupied(v: Borrowable) {
  if (v.driver === 'player') return false;
  if (v.driver === 'ai' && !v.unoccupied) return true;
  if (v.rider && !v.riderMine && !v.unoccupied) return true;
  if (drawn(v).length) return true;
  if (aboard(v.riders) || aboard(v.passengers) || aboard(v.occupants) || aboard(v.crew)) return true;
  for (const f of watchers) if (f(v)) return true;
  for (const f of drivers) if (f(v)) return true;
  for (const f of lists) if (f(v).length) return true;
  return false;
}

export const borrowed = (v: object | null | undefined) => !!v && borrowing() && borrowedSet.has(v);

export function borrow(v: object | null | undefined) { if (v && borrowing()) borrowedSet.add(v); }

export function endBorrow(v: object | null | undefined) { if (v) { borrowedSet.delete(v); own.delete(v); } }

export function addOwnPassenger(v: object, who: object) {
  if (!borrowed(v) || strangers.get(who) === v) return;
  const s = own.get(v);
  if (s) s.add(who); else own.set(v, new Set([who]));
}

export function removeOwnPassenger(v: object, who: object) { own.get(v)?.delete(who); }
export function keepStranger(v: object, who: object, on: boolean) {
  if (on) { strangers.set(who, v); removeOwnPassenger(v, who); } else strangers.delete(who);
}

const coming = new WeakMap<object, object>();
export function expectOwnPassenger(v: object, who: object) { if (borrowed(v)) coming.set(who, v); }
export function ownRide<T>(who: T, v: object): T {
  if (!who) return who;
  const seat = (who as { borrowSeat?(v: object): string | null }).borrowSeat?.(v);
  if (seat) { if (seat !== 'driver') addOwnPassenger(v, who as object); } else expectOwnPassenger(v, who as object);
  return who;
}
export function ownPassengerBoards(v: Borrowable, who: object, driver: boolean, follows = false) {
  const expected = coming.get(who) === v;
  coming.delete(who);
  if (!driver && (expected || follows || v.driver === 'player')) addOwnPassenger(v, who);
  else removeOwnPassenger(v, who);
}

export function isOwnPassenger(v: object, who: object) {
  const s = borrowed(v) ? own.get(v) : undefined;
  if (!s) return false;
  if (s.has(who)) return true;
  const k = (who as Drawn).userData;
  if (k?.borrowLeft === v && !k.borrowDriver) return true;
  return !!k?.borrowWho && !k.borrowDriver && s.has(k.borrowWho);
}

export function mayReenter(v: Borrowable) {
  if (!borrowed(v) || v.stolen) return false;
  if (v.driver === 'ai' && !v.unoccupied) return false;
  if (v.rider && !v.riderMine && !v.unoccupied) return false;
  if (aboard(v.riders) || aboard(v.passengers) || aboard(v.occupants) || aboard(v.crew)) return false;
  for (const f of drivers) if (f(v)) return false;
  for (const f of watchers) if (f(v)) return false;
  const kids = drawn(v);
  for (const k of kids) if (k.userData?.borrowDriver || !isOwnPassenger(v, k)) return false;
  let any = kids.length > 0;
  for (const f of lists) for (const who of f(v)) {
    if (!isOwnPassenger(v, who)) return false;
    any = true;
  }
  return any;
}

export const mayBorrow = (v: Borrowable) => borrowing() && !v.stolen && (!occupied(v) || mayReenter(v));

export const borrowMayReturn = (r: { stolen?: boolean }) => borrowing() && !r.stolen;

export const borrowLabel = (v: Borrowable, name: string) => `${two(v) ? 'Ride' : 'Drive'} ${name}`;
