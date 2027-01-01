import type { HudService, MenuItem } from '../../hud/api.ts';
import type { CabbyService } from '../cabby-core/api.ts';
import { carLine, earningsLine, money, named, offerDetail, offerPrompt, rides, stars } from './words.ts';

const stay = () => {};

export function openMenu(hud: HudService, service: CabbyService) {
  const d = service.drive, s = d.state();
  const back = () => openMenu(hud, service);
  const sub = (title: string, items: MenuItem[]) => hud.menu(title, [...items, { label: 'Back', run: back }], { back });
  const items: MenuItem[] = [];

  if (s.offer) {
    const o = s.offer;
    items.push({ label: offerPrompt(o), detail: offerDetail(o), run: () => { d.accept(o.id); } });
    items.push({ label: 'Decline', detail: 'Look for another ride', run: () => d.decline(o.id) });
  }
  if (s.ride) {
    const o = s.ride.offer;
    items.push({ label: `${o.rider.name} · ${money(o.fare)}`, detail: `${o.pickup.name} to ${o.dropoff.name} · ${o.rider.hint}`, run: stay });
    items.push(s.stopping
      ? { label: 'Stay online', detail: 'Keep taking rides after this one', run: () => { d.goOnline(); } }
      : { label: 'Go offline after this ride', detail: 'Finish this ride, then stop taking requests', run: () => d.goOffline() });
    items.push({ label: 'Cancel ride', detail: 'Ends your streak', run: () => d.cancelRide() });
  } else if (s.online) {
    items.push({ label: 'Go offline', detail: `${s.summary} · ${money(s.session.total)} from ${rides(s.session.rides)}`, run: () => d.goOffline() });
  } else {
    const fee = s.car && s.car.callFee > 0 ? money(s.car.callFee) : '';
    items.push({ label: fee ? `Repair and go online · ${fee}` : 'Go online', detail: s.refusal || (fee ? `Your ${named(s.car)} needs ${fee} of repairs before it can take riders` : `Take ride requests in your ${named(s.car)}`), disabled: !!s.refusal, run: () => { d.goOnline(); } });
  }

  if (s.car && !s.car.driving && s.online && !s.ride) {
    const c = s.car;
    items.push({ label: `Call my ${named(c)}${c.callFee > 0 ? ` · ${money(c.callFee)}` : ''}`, detail: carLine(c), disabled: !!c.blocked, run: () => { d.callCar(); } });
  }
  if (s.cars.length) {
    items.push({ label: `Car: ${s.car?.name ?? 'Choose one'}`, detail: s.ride ? 'Finish this ride to switch cars' : s.car ? carLine(s.car) : undefined, disabled: !!s.ride,
      run: () => sub('Choose a car', d.state().cars.map((c) => ({
        label: `${c.name}${c.id === s.car?.id ? ' (chosen)' : ''}`, detail: carLine(c),
        run: () => { d.chooseCar(c.id); back(); },
      }))) });
  } else items.push({ label: 'Find a car dealer', detail: 'You need a car of your own to drive with Cabby', run: () => { if (!d.findDealer()) hud.toast('No car dealer nearby', 3); } });

  const p = d.profile();
  items.push({ label: `Earnings · ${money(p.lifetime.total)}`, detail: `${p.status} · ${p.rating.toFixed(2)}★ · ${Math.round(p.acceptance * 100)}% accepted`, run: () => {
    const q = d.profile(), now = d.state();
    const rows: MenuItem[] = [];
    if (now.online || now.session.rides) rows.push({ label: `This session: ${money(now.session.total)}`, detail: earningsLine(now.session), run: stay });
    rows.push({ label: `All time: ${money(q.lifetime.total)}`, detail: earningsLine(q.lifetime) + (q.legacy ? ` · ${rides(q.legacy)} before Cabby` : ''), run: stay });
    rows.push({ label: `${q.status} · ${q.rating.toFixed(2)}★`, detail: `${Math.round(q.acceptance * 100)}% of rides accepted · Streak of ${q.streak}`, run: stay });
    const shut = q.tiers.filter((t) => !t.open && t.needs);
    if (q.tiers.length) rows.push({ label: `Rides: ${q.tiers.filter((t) => t.open).map((t) => t.name).join(', ') || 'None yet'}`, detail: shut.map((t) => `${t.name}: ${t.needs}`).join(' · ') || 'Every kind of ride is open', run: stay });
    if (q.compliments.length) rows.push({ label: 'Compliments', detail: q.compliments.slice(0, 5).map((c) => `${c.name} ×${c.count}`).join(' · '), run: stay });
    for (const r of q.history.slice(0, 10)) rows.push({ label: `${money(r.total)} · ${stars(r.stars)} · ${r.rider}`, detail: `${r.from} to ${r.to}${r.review ? ` · “${r.review}”` : ''}`, run: stay });
    sub('Cabby earnings', rows);
  } });

  const b = service.booking;
  if (b?.opener) {
    const opener = b.opener.bind(b);
    items.push({ label: 'Book a ride', detail: b.state().summary || 'Ride as a passenger', run: () => opener() });
  }
  items.push({ label: 'Close', run: stay });
  hud.menu(s.online ? 'Cabby · Online' : 'Cabby', items);
}
