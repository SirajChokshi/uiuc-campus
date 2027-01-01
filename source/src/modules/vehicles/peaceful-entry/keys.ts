import { allows } from '../../../core/peaceful.ts';
import type { Vehicle } from '../api.ts';
import { isVeo } from '../veo/index.ts';
import type { Car } from '../vehicle.ts';

const LENDERS = new Set(['own', 'garage', 'player', 'rental', 'veo', 'activities']);
const SERVICE = new Set(['police', 'transit', 'responders', 'cabby']);
const given = new WeakSet<object>();

interface Own { readonly car: Vehicle | null; is?(v: Vehicle): boolean }
let own: () => Own | null | undefined = () => null;

export function watchOwn(find: () => unknown, other: () => unknown = find) { own = () => (find() as { own?: Own | null } | null | undefined)?.own ?? (other() as { own?: Own | null } | null | undefined)?.own; }
export function isOwn(v: Vehicle) { const o = own(); return v.owner === 'own' || !!o && (o.car === v || !!o.is?.(v)); }

export const theftAllowed = () => allows('theft');

export function giveKeys(v: object | null | undefined) { if (v) given.add(v); }

export function hasKeys(v: Car) {
  if (isOwn(v)) return true;
  if (SERVICE.has(v.owner)) return false;
  return given.has(v) || LENDERS.has(v.owner) || (v.owner === 'vehicles' && !v.waiting && isVeo(v));
}

export function mayDrive(v: Car, scripted = false) {
  if (theftAllowed()) return true;
  if (!hasKeys(v)) return false;
  if (v.driver !== 'ai') return true;
  if (isOwn(v)) return true;
  return v.owner === 'activities' && (scripted || !!v.unoccupied);
}

export function droveAway(v: Car) {
  if (!theftAllowed() && LENDERS.has(v.owner)) giveKeys(v);
}

export function maySit(v: Vehicle, mode: 'drive' | 'ride', fleet: { current?: Vehicle | null } | undefined) {
  if (theftAllowed() || mode === 'ride') return true;
  return fleet?.current === v && hasKeys(v as Car);
}

export function spawnSeated(v: Car) {
  if (!theftAllowed() && !SERVICE.has(v.owner)) giveKeys(v);
}
