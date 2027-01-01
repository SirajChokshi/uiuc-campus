import type { HudService, MenuItem } from '../../hud/api.ts';
import type { BookingPlace, BookingTier } from '../cabby-core/api.ts';
import type { Booking } from './booking.ts';
import { TIER_IDS, TIERS } from './tiers.ts';

export interface MenuHost {
  hud: Pick<HudService, 'menu'>;
  desk: Booking;
  cash(): number;
  away(m: number): string;
  waypoint(): boolean;
  ready(tier: BookingTier): void;
}

export function cabbyMenu(m: MenuHost) {
  const { desk, hud } = m, s = desk.state(), d = s.driver;
  if (!d) { pick(m); return; }
  const who = `${d.name} ★ ${d.rating.toFixed(2)} · ${d.car} · ${d.plate}`;
  switch (s.phase) {
    case 'coming':
    case 'waiting':
      hud.menu('Your Cabby', [
        { label: s.summary, detail: s.quote ? `${who} · to ${s.quote.place.name} · $${s.quote.fare}` : who, run() {} },
        { label: 'Cancel ride', detail: 'No charge', run: () => desk.cancel() },
      ]);
      return;
    case 'choosing': pick(m); return;
    case 'riding': {
      const q = s.quote!;
      hud.menu(`${TIERS[q.tier].name} to ${q.place.name}`, [
        { label: `Skip the ride · $${q.fare}`, detail: `Arrive at ${q.place.name} now`, run: () => desk.skip() },
        { label: `Stop here · $${s.stopFare}`, detail: 'Pay for the distance so far', run: () => desk.stopHere() },
        { label: 'Change destination', detail: who, run: () => pick(m) },
      ]);
      return;
    }
    case 'idle': case 'boarding': case 'stopping': return;
    default: { const never: never = s.phase; void never; }
  }
}

function pick(m: MenuHost) {
  const { desk, hud } = m, s = desk.state(), riding = s.phase !== 'idle', items: MenuItem[] = [];
  if (!riding) m.ready('comfort');
  for (const p of desk.places()) {
    if (items.length >= 8) break;
    const q = desk.quote(p);
    if (!q) continue;
    items.push({ label: `${p.name} · $${q.fare}`, disabled: !q.affordable,
      detail: [p.note, m.away(q.metres), `about ${Math.max(1, Math.round(q.seconds / 60))} min`].filter(Boolean).join(' · '),
      run: () => { if (riding) desk.book(p); else choose(m, p); } });
  }
  if (!m.waypoint()) items.push({ label: 'Somewhere else', detail: 'Set a waypoint on the map and it shows up here', disabled: true, run() {} });
  if (s.phase === 'choosing') items.push({ label: 'Get out', detail: 'No charge', run: () => desk.stopHere() });
  hud.menu(`${riding ? 'Where to?' : 'Book a Cabby'} ($${Math.floor(m.cash())})`, items, s.phase === 'riding' ? { back: () => cabbyMenu(m) } : undefined);
}

function choose(m: MenuHost, p: BookingPlace) {
  const items: MenuItem[] = [];
  for (const t of TIER_IDS) {
    const q = m.desk.quote(p, t);
    if (q) items.push({ label: `${TIERS[t].name} · $${q.fare}`, detail: TIERS[t].blurb, disabled: !q.affordable, run: () => { m.desk.book(p, t); } });
  }
  m.hud.menu(`Ride to ${p.name}`, items, { back: () => pick(m) });
}
