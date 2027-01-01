import type { CabbyCar, DrivePhase, Earnings, LiveRide, Receipt, RideOffer } from '../cabby-core/api.ts';
import { aboutRider } from '../cabby-core/gender.ts';
import { TIER_NAMES } from '../cabby-core/parts.ts';
import { distance, mileage } from '../controls/units.ts';

export const ABOUT = 'Go online in your own car and take ride requests around town. Happy riders tip well.';

export const named = (c: CabbyCar | null) => (!c ? 'car' : /^[A-Z][a-z]/.test(c.name) ? c.name[0].toLowerCase() + c.name.slice(1) : c.name);

export const money = (v: number) => `$${Math.round(v)}`;
export const stars = (n: number) => `${Math.round(n)}★`;
export const rides = (n: number) => `${n} ${n === 1 ? 'ride' : 'rides'}`;
export const span = (s: number) => { const m = Math.round(s / 60); return m < 60 ? `${Math.max(s > 0 ? 1 : 0, m)} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };

export function offerPrompt(o: RideOffer) {
  const what = o.rider.mood === 'star' ? 'star rider' : o.rider.mood === 'vip' ? 'VIP ride' : 'ride';
  return `Accept ${what} · ${money(o.fare)} to ${o.dropoff.name}`;
}

export function offerDetail(o: RideOffer) {
  return [`${o.rider.name} ${o.rider.rating.toFixed(2)}★`, o.rider.tag, `${distance(o.pickupMetres)} to pickup`, `${distance(o.tripMetres)} trip`,
    o.surge > 1.05 ? `${o.surge.toFixed(1)}× surge` : '', o.tier !== 'standard' ? TIER_NAMES[o.tier] : ''].filter(Boolean).join(' · ');
}

export function receiptLine(r: Receipt) {
  const parts = [`${money(r.fare)} fare`, r.tip > 0 ? `${money(r.tip)} tip` : '', r.bonus > 0 ? `${money(r.bonus)} bonus` : ''].filter(Boolean).join(' + ');
  return `Cabby: ${money(r.total)} · ${stars(r.stars)} from ${r.rider} (${parts})`;
}

export const earningsLine = (e: Earnings) => `${money(e.fares)} fares · ${money(e.tips)} tips · ${money(e.bonus)} bonus · ${rides(e.rides)} · ${mileage(e.metres)} · ${span(e.seconds)}`;

export function carLine(c: CabbyCar) {
  if (c.blocked) return c.blocked;
  const where = c.driving ? 'Driving now' : c.out && c.distance !== undefined ? `${distance(c.distance)} away` : c.out ? 'Parked' : 'In your garage';
  return [where, `${Math.round(c.health)}% condition`, c.tiers.map((t) => TIER_NAMES[t]).join(', ')].filter(Boolean).join(' · ');
}

export function summary(phase: DrivePhase, car: CabbyCar | null, offer: RideOffer | null, ride: LiveRide | null, receipt: Receipt | null, session: Earnings, stopping: boolean): string {
  const o = ride?.offer, last = stopping ? ' · Last ride' : '';
  switch (phase) {
    case 'offline': return 'Drive with Cabby';
    case 'toCar': return `Get in your ${named(car)}`;
    case 'searching': return session.rides ? `Finding rides · ${money(session.total)} earned` : 'Finding rides';
    case 'offer': return offer ? `New ride · ${money(offer.fare)} to ${offer.dropoff.name}` : 'New ride';
    case 'toPickup': return `Pick up ${o?.rider.name ?? 'your rider'}${last}`;
    case 'boarding': return `Waiting for ${o?.rider.name ?? 'your rider'}${last}`;
    case 'riding': return `Drive ${o?.rider.name ?? 'your rider'} to ${o?.dropoff.name ?? (o ? aboutRider('{his} stop', o.rider) : 'their stop')}${last}`;
    case 'dropoff': return `Dropping off ${o?.rider.name ?? 'your rider'}${last}`;
    case 'receipt': return receipt ? `Earned ${money(receipt.total)} · ${stars(receipt.stars)}` : 'Ride complete';
    default: { const never: never = phase; return never; }
  }
}
