import { allows } from '../peaceful.ts';
import { mayBorrow, occupied } from '../peaceful-borrow/borrow.ts';
import { borrowOffer, watchBorrow } from './borrow.ts';
import type { Ctx } from '../types.ts';
import { keySeam, rideSeam } from './seams.ts';

interface Ride { owner: string; driver: string; kind?: string; name?: string; position: { x: number; z: number }; leftAt?: number; enterable?: boolean; unoccupied?: boolean; stolen?: boolean }
interface Life { choose?(prev: Ride | null, early: number): Ride | null; early?(): Ride | null; kept?(v: Ride): boolean; label?(v: Ride): string }
interface Fleet {
  all?: readonly Ride[];
  offered?: Ride | null;
  starter?: Ride | null;
  life?: Life;
  own?: { is?(v: Ride): boolean; mayUse?(v: Ride): boolean | null } | null;
  mayUse?(v: Ride): boolean | null;
  share?: { is(v: Ride): boolean };
  status?(v: Ride): { locked?: boolean } | null;
}

const STRANGERS = new Set(['vehicles', 'traffic', 'police']);
const BOARD = /^(?:Drive|Ride|Steal|Break into|Flip over and drive|Stop breaking in|Locked:|Leave it)\b| is locked$/;
const OTHER = /^(?:Ride (?:this )?Veo|Drive your car)\b/;

let ctx: Ctx | null = null;
const given = new WeakSet<Ride>(), wrapped = new WeakSet<object>(), hid: Ride[] = [];

const fleet = () => ctx?.services?.vehicles as unknown as Fleet | undefined;

export function watchRides(c: Ctx) {
  ctx = c;
  watchBorrow(fleet, mayRide, () => !!c.services?.activities?.active);
  c.events?.on?.('vehicle:enter', ({ vehicle, stolen }) => {
    const v = vehicle as unknown as Ride;
    if (!stolen) given.add(v);
  });
}

export function mayRide(v: Ride): boolean {
  if (allows('theft')) return true;
  const F = fleet();
  if (F?.own?.is?.(v)) return true;
  if (keySeam.mayDrive) return keySeam.mayDrive(v as never);
  if (mayBorrow(v)) return true;
  if (occupied(v)) return false;
  const said = F?.mayUse?.(v) ?? F?.own?.mayUse?.(v) ?? rideSeam.peace?.mayUse?.(v as never);
  if (typeof said === 'boolean') return said;
  if (v.driver === 'ai' && !v.unoccupied) return false;
  if (v.stolen) return false;
  if (v === F?.starter || given.has(v) || v.leftAt === Infinity) { given.add(v); return true; }
  if (!STRANGERS.has(v.owner)) return true;
  if (F?.share?.is?.(v)) return true;
  return !!F?.life?.kept?.(v) && !F.status?.(v)?.locked;
}

export function strangerRide(label: string, global: boolean) {
  const F = fleet();
  if (!F) return false;
  if (global && !label) {
    const v = F.life?.early?.();
    return !!v && !mayRide(v);
  }
  if (borrowOffer(label, 'vehicle') === false) return true;
  const v = F.offered;
  if (!v || OTHER.test(label) || !BOARD.test(label)) return false;
  return !mayRide(v);
}

export function skipStrangers() {
  const F = fleet(), L = F?.life;
  if (keySeam.mayDrive || !F || !L?.choose || wrapped.has(L)) return;
  wrapped.add(L);
  const choose = L.choose;
  L.choose = function (prev, early) {
    if (allows('theft')) return choose.call(this, prev, early);
    const all = F.all ?? [], me = ctx?.services.player?.position;
    for (let i = 0; i < all.length; i++) {
      const v = all[i];
      if (!v.enterable || (me && (Math.abs(v.position.x - me.x) > 13 || Math.abs(v.position.z - me.z) > 13)) || mayRide(v)) continue;
      v.enterable = false;
      hid.push(v);
    }
    try { return choose.call(this, prev && mayRide(prev) ? prev : null, early); } finally {
      for (let i = 0; i < hid.length; i++) hid[i].enterable = true;
      hid.length = 0;
    }
  };
}
