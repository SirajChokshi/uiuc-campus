import { allows } from '../../../core/peaceful.ts';
import { borrow, borrowed, mayBorrow, occupied } from '../../../core/peaceful-borrow/borrow.ts';
import type { Vehicle } from '../api.ts';
import { watchLife, watchMine } from '../peaceful-borrow/inside.ts';
import { isVeo } from '../veo/index.ts';
import type { Car } from '../vehicle.ts';

const LENDERS = new Set(['own', 'garage', 'player', 'rental', 'veo', 'activities']);
const SERVICE = new Set(['police', 'transit', 'responders', 'cabby']);
const given = new WeakSet<object>();

interface Own { readonly car: Vehicle | null; is?(v: Vehicle): boolean }
let own: () => Own | null | undefined = () => null;

export function watchOwn(find: () => unknown, other: () => unknown = find) {
  const fleet = () => find() as { ctx?: { services?: { player?: { character?: { object?: unknown } } } }; life?: { lives?: { get(v: Car): { leaving?: unknown; struck?: unknown } | undefined } } } | null;
  watchMine(() => { const p = fleet()?.ctx?.services?.player; return p ? [p, p.character, p.character?.object] : []; });
  watchLife((v) => fleet()?.life?.lives?.get(v));
  own = () => (find() as { own?: Own | null } | null | undefined)?.own ?? (other() as { own?: Own | null } | null | undefined)?.own;
}
export function isOwn(v: Vehicle) { const o = own(); return v.owner === 'own' || !!o && (o.car === v || !!o.is?.(v)); }

export const theftAllowed = () => allows('theft');

export function giveKeys(v: object | null | undefined) { if (v) given.add(v); }

export function hasKeys(v: Car) {
  if (isOwn(v)) return true;
  if (SERVICE.has(v.owner)) return false;
  return given.has(v) || LENDERS.has(v.owner) || (v.owner === 'vehicles' && !v.waiting && isVeo(v));
}

export const borrows = (v: Car) => !theftAllowed() && !hasKeys(v) && mayBorrow(v);

export function mayDrive(v: Car, scripted = false) {
  if (theftAllowed()) return true;
  if (!hasKeys(v)) return mayBorrow(v);
  if (v.spec?.two && !isOwn(v) && v.owner !== 'activities' && occupied(v)) return false;
  if (v.driver !== 'ai') return true;
  if (isOwn(v)) return true;
  return v.owner === 'activities' && (scripted || !!v.unoccupied);
}

export function droveAway(v: Car) {
  if (theftAllowed()) return;
  if (LENDERS.has(v.owner)) giveKeys(v);
  else if (!hasKeys(v)) borrow(v);
}

export function maySit(v: Vehicle, mode: 'drive' | 'ride', fleet: { current?: Vehicle | null } | undefined) {
  if (theftAllowed() || mode === 'ride') return true;
  return fleet?.current === v && (hasKeys(v as Car) || borrowed(v));
}

export function spawnSeated(v: Car) {
  if (theftAllowed()) return;
  if (!SERVICE.has(v.owner)) giveKeys(v);
  else if (!occupied(v)) borrow(v);
}
