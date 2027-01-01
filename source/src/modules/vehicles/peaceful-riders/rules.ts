import { allows } from '../../../core/peaceful.ts';
import { ridersAstride } from './inside.ts';

interface Ride {
  spec?: { two?: boolean };
  kind?: string;
  driver?: string;
  unoccupied?: boolean;
  owner?: string;
  rider?: unknown;
  riderMine?: boolean;
  alive?: boolean;
  object?: { children: readonly { userData?: { actor?: unknown }; visible?: boolean }[] };
}

export const ridersMayBeHit = () => allows('fight') && allows('harm');
export const ridersMayBeRunOver = () => allows('harm');

const two = (v: Ride) => v.spec?.two ?? (v.kind === 'bike' || v.kind === 'scooter');

export function hasRider(v: Ride | null | undefined) {
  if (!v || v.alive === false || !two(v) || v.driver === 'player') return false;
  if (v.driver === 'ai' && !v.unoccupied) return true;
  if (v.rider && !v.riderMine) return true;
  const kids = v.object?.children;
  if (kids) for (let i = 0; i < kids.length; i++) if (kids[i].userData?.actor && kids[i].visible !== false && !(v.riderMine && kids[i] === (v.rider as { object?: unknown } | null)?.object)) return true;
  return ridersAstride(v as never);
}

export const shielded = (v: Ride | null | undefined) => !ridersMayBeRunOver() && hasRider(v);
export const shieldsContact = (a: Ride | null | undefined, b: Ride | null | undefined) =>
  !ridersMayBeRunOver() && !!a && !!b && (hasRider(a) || hasRider(b) || (!!two(a) && a.driver === 'player') || (!!two(b) && b.driver === 'player'));
