import type { XZ } from '../../../../core/data.ts';
import type { Child, KeyHint, Kit, PhoneService } from '../../../hud/phone-os/api.ts';
import type { CabbyCar, DriverProfile, DriveState, Hotspot, LiveRide, Receipt, RideOffer } from '../../cabby-core/api.ts';
import { verdict } from '../earn/model.ts';
import { heat } from './map.ts';
import { busiest, clamp01, eta, far, feeText, gap, gauge, gaugesOf, grade, headline, inside, left, nearestSpot, plural, readiness, spent, surging, surgeText, target, type TripPhase } from './model.ts';
import { put, setVar, tierOf, type Parts } from './parts.ts';

export interface Actions {
  go(): void; offline(): void; cars(): void; dealer(): void; away(): void; callCar(): void;
  accept(o: RideOffer): void; decline(o: RideOffer): void; cancel(r: LiveRide): void; stopNew(): void; resume(): void;
  next(): void; details(r: Receipt): void; head(h: Hotspot): void; account(): void;
}
export interface Env { ui: Kit; k: Parts; phone: PhoneService; act: Actions; profile(): DriverProfile }

export interface Screen {
  body: Child[];
  foot?: Child[];
  dock?: HTMLElement;
  main?: HTMLElement;
  paint?(s: DriveState): void;
  tick?(dt: number): void;
  hints?: KeyHint[];
  alt2?(): void;
}
type Paint = (s: DriveState) => void;

const BACK: KeyHint = { keys: '⌫', label: 'Back' };
const hints = (select: string, ...more: KeyHint[]): KeyHint[] => [{ keys: 'Enter', label: select }, ...more, BACK];
const each = (list: Paint[]): Paint => (s) => { for (const p of list) p(s); };


function carLine(e: Env, c: CabbyCar): HTMLElement {
  const f = e.phone.fmt, { div } = e.k;
  if (c.blocked) return div('cbd-sub cbd-bad', c.blocked);
  const fee = feeText(c, f.money);
  if (fee) return div('cbd-sub cbd-warn', fee);
  if (c.driving) return div('cbd-sub', 'Driving now');
  if (c.out && c.distance !== undefined && c.distance <= 60) return div('cbd-sub', `Parked ${f.dist(c.distance)} away`);
  return div('cbd-sub', 'We’ll bring it to you');
}

function openTiers(e: Env, c: CabbyCar) {
  const open = e.profile().tiers.filter((t) => t.open).map((t) => t.tier);
  return open.length ? open : c.tiers;
}

function carCard(e: Env, s: DriveState): HTMLElement {
  const { div } = e.k, c = s.car;
  const tiers = c && !c.blocked ? openTiers(e, c) : [];
  const card = div(`cbd-carcard${c?.blocked ? ' cbd-carcard-off' : ''}`,
    c ? e.k.car(c, 84) : div('cbd-car cbd-car-none', e.ui.glyph('car')),
    div('cbd-grow',
      div('cbd-name cbd-clamp2', c ? c.name : 'Choose a car'),
      c ? carLine(e, c) : div('cbd-sub', `${plural(s.cars.length, 'car')} in your garage`),
      tiers.length ? div('cbd-tiers', ...tiers.map((t) => e.k.tint(div('cbd-minitier', tierOf(t).short), tierOf(t).color))) : null),
    e.ui.glyph('chevron', 'cbd-chev'));
  return e.ui.tap(card, e.act.cars, { key: 'cbd-car', label: c ? `${c.name}. Change car` : 'Choose a car' });
}

function spotRow(e: Env, h: Hotspot, me: XZ, paint: Paint[], lead = ''): HTMLElement {
  const { div } = e.k, f = e.phone.fmt;
  const text = (p: XZ) => (inside(h, p) ? 'You’re here' : f.dist(gap(p, h.at)));
  const sub = div('cbd-spot-far', text(me));
  paint.push(() => put(sub, text(e.phone.me())));
  const row = div('cbd-spot', div('cbd-spot-heat', e.ui.glyph('bolt-fill'), surgeText(h.surge)), div('cbd-spot-name', lead ? e.ui.el('span', 'cbd-spot-lead', lead) : null, h.name), sub);
  row.style.setProperty('--cbd-heat', heat(h.surge));
  return e.ui.tap(row, () => e.act.head(h), { key: `cbd-spot-${h.name}`, label: `Head to ${h.name}` });
}

const busy = (e: Env, s: DriveState) => busiest(s.hotspots, e.phone.me()).filter((h) => surging(h.surge));

export function offline(e: Env, s: DriveState): Screen {
  const { div, button } = e.k, ui = e.ui, f = e.phone.fmt, ready = readiness(s), prof = e.profile(), paint: Paint[] = [];
  const rookie = !prof.lifetime.rides && !prof.legacy;
  const standing = ui.tap(div('cbd-standing', e.k.rate(prof.rating)), e.act.account, { key: 'cbd-standing', label: `Rating ${prof.rating.toFixed(2)}. Your driver profile` });
  const head = (sub: string) => div('cbd-head', div('cbd-grow', div('cbd-title', div('cbd-dot'), 'You’re offline'), div('cbd-sub cbd-clip', sub)), standing);
  const refusal = s.refusal ? div('cbd-alert', ui.glyph('warning'), div('cbd-grow', ui.el('b', '', 'Can’t go online. '), s.refusal)) : null;
  refusal?.setAttribute('role', 'alert');

  if (ready === 'noCar') {
    const main = button('Find a dealer', e.act.dealer, { kind: 'brand', glyph: 'nav-fill', key: 'cbd-dealer', autofocus: true });
    const owned = s.cars.length > 0;
    return {
      main, hints: hints('Find a dealer'),
      body: owned ? [head('None of your cars can drive'), s.car ? carCard(e, s) : null, s.refusal !== s.car?.blocked ? refusal : null]
        : [head('Get rolling with Cabby'), div('cbd-empty', div('cbd-empty-art', ui.glyph('car')),
          div('cbd-grow', div('cbd-name', s.refusal || 'Get your first ride'), div('cbd-sub', 'Cabby drivers use their own car. Pick one up at a dealer.')))],
      foot: [div('cbd-row', owned ? button('Your cars', e.act.cars, { kind: 'soft', key: 'cbd-cars', cls: 'cbd-fit' }) : null, main)],
    };
  }
  if (ready === 'choose') {
    const main = button('Choose a car', e.act.cars, { kind: 'brand', glyph: 'key', key: 'cbd-choose', autofocus: true });
    const other = s.refusal && s.refusal !== s.car?.blocked && !/^choose a car/i.test(s.refusal);
    return { main, hints: hints('Choose'), body: [head(s.car ? 'This car can’t take riders now' : 'Pick a car to start driving'), carCard(e, s), other ? refusal : null], foot: [main] };
  }

  const spots = busy(e, s).slice(0, 2), me = e.phone.me(), life = prof.lifetime;
  const go = ready === 'ready' ? ui.tap(div('cbd-go', div('cbd-go-ring'), div('cbd-go-core', 'GO')), e.act.go, { key: 'cbd-go', autofocus: true, label: 'Go online' }) : undefined;
  const card = carCard(e, s);
  if (!go) card.setAttribute('data-autofocus', '');
  const extra = !go ? null
    : spots.length ? div('cbd-spots', ...spots.map((h) => spotRow(e, h, me, paint)))
    : life.rides ? div('cbd-figs', e.k.fig(life.rides.toLocaleString('en-US'), 'Rides').el, e.k.fig(f.money(life.total), 'Earned').el, e.k.fig(`${Math.round(clamp01(prof.acceptance) * 100)}%`, 'Accepted').el)
    : div('cbd-steps', ...[['Tap GO', 'power'], ['Accept a ride', 'check'], ['Get paid', 'cash']].map(([t, g]) => div('cbd-step', ui.glyph(g), t)));
  const sub = !go ? 'Hang tight for a moment' : rookie ? 'Ready for your first ride?' : [prof.status, prof.streak >= 2 ? `${prof.streak} in a row` : ''].filter(Boolean).join(' · ') || 'Ready to earn?';
  return { main: go ?? card, dock: go, hints: hints(go ? 'Go online' : 'Select'), body: [head(sub), refusal, card, extra], paint: each(paint) };
}


export function toCar(e: Env, s: DriveState): Screen {
  const { div, button } = e.k, f = e.phone.fmt, c = s.car;
  const dist = div('cbd-big'), sub = div('cbd-sub');
  const paint = (n: DriveState) => {
    const d = n.car?.out ? n.car.distance : undefined;
    if (d === undefined) { put(dist, 'On its way'); put(sub, 'Get in to start'); }
    else if (d < 6) { put(dist, 'Right here'); put(sub, 'Hop in to start'); }
    else { put(dist, f.dist(d)); put(sub, `${eta(d / 3)} walk`); }
  };
  paint(s);
  const main = button('Put phone away', e.act.away, { kind: 'brand', glyph: 'chevron-down', key: 'cbd-away', autofocus: true });
  const call = c && far(c) ? button(c.callFee > 0 ? `Bring my car here · ${f.money(c.callFee)}` : 'Bring my car here', e.act.callCar, { kind: 'soft', small: true, glyph: 'key', key: 'cbd-call' }) : null;
  return {
    main, paint, hints: hints('Put away'),
    body: [div('cbd-title', 'Head to your car'),
      div('cbd-walk', div('cbd-grow', dist, sub, c ? div('cbd-walk-name cbd-clamp2', c.name) : null), c ? e.k.car(c, 120) : null), call],
    foot: [div('cbd-row', e.k.square('power', 'Go offline', e.act.offline, { key: 'cbd-off', kind: 'danger' }), main)],
  };
}


export function searching(e: Env, s: DriveState): Screen {
  const { div, button } = e.k, f = e.phone.fmt, paint: Paint[] = [];
  const me = e.phone.me(), spots = busy(e, s), here = spots.find((h) => inside(h, me)), best = here ? undefined : nearestSpot(spots, me) ?? spots[0];
  const earned = e.k.fig(f.money(s.session.total), 'Earned'), rides = e.k.fig(String(s.session.rides), 'Rides'), tips = e.k.fig(f.money(s.session.tips), 'Tips');
  paint.push((n) => { earned.set(f.money(n.session.total)); rides.set(String(n.session.rides)); tips.set(f.money(n.session.tips)); });
  const main = button('Keep driving', e.act.away, { kind: 'main', glyph: 'steering', key: 'cbd-away', autofocus: true });
  return {
    main, hints: hints('Select'), paint: each(paint),
    body: [div('cbd-finding-row', div('cbd-title cbd-finding', 'Finding trips', div('cbd-dots', div(''), div(''), div(''))),
      here ? e.k.surge(here.surge) : null),
    div('cbd-sweep', div('')),
    div('cbd-figs', earned.el, rides.el, tips.el),
    best ? spotRow(e, best, me, paint, 'Busy: ') : null],
    foot: [div('cbd-row', button('Go offline', e.act.offline, { kind: 'danger', key: 'cbd-off', cls: 'cbd-fit' }), main)],
  };
}


export function offer(e: Env, o: RideOffer): Screen {
  const { div, button } = e.k, ui = e.ui, f = e.phone.fmt, r = o.rider;
  const secs = div('cbd-clock-n'), clock = div('cbd-clock', secs);
  clock.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="cbd-clock-arc" cx="22" cy="22" r="19" pathLength="100"/></svg>');
  const arc = clock.querySelector<SVGCircleElement>('.cbd-clock-arc')!;
  const accept = ui.tap(div('cbd-btn cbd-btn-brand cbd-accept', div('cbd-accept-fill'), clock, ui.el('span', 'cbd-btn-label', 'Accept')), () => e.act.accept(o), { key: 'cbd-accept', autofocus: true, label: `Accept ride for ${f.money(o.fare)}` });
  const decline = button('Decline', () => e.act.decline(o), { kind: 'soft', key: 'cbd-decline', cls: 'cbd-fit' });

  let shownLeft = -1, urgent: boolean | null = null, seen = o.expires, t = o.expires, idle = 9;
  const paint = (n: DriveState) => {
    if (n.offer?.id !== o.id) return;
    const x = n.offer.expires;
    if (x !== seen) { seen = x; idle = 0; t = Math.abs(x - t) > 0.6 ? x : t + (x - t) * 0.5; }
    else if (idle > 1.5) t = x;
  };
  const tick = (dt: number) => {
    idle += dt;
    if (idle <= 1.5) t = Math.max(0, t - dt);
    const v = left(t, o.window);
    if (Math.abs(v - shownLeft) > 0.002 || shownLeft < 0) {
      shownLeft = v;
      arc.style.strokeDasharray = `${(v * 100).toFixed(1)} 100`;
      setVar(accept, '--cbd-v', v);
    }
    put(secs, String(Math.max(0, Math.ceil(t))));
    const u = t <= 5;
    if (u !== urgent) { urgent = u; accept.classList.toggle('cbd-urgent', u); }
  };
  tick(0);

  const stops: Parameters<Parts['route']>[0] = [{ kind: 'pickup', title: o.pickup.name, detail: `${eta(o.pickupSeconds)} · ${f.dist(o.pickupMetres)}` }];
  if (o.via) stops.push({ kind: 'via', title: o.via.stop.name, detail: o.via.extra > 0 ? `Stop +${f.money(o.via.extra)}` : 'Optional stop' });
  stops.push({ kind: 'dropoff', title: o.dropoff.name, detail: `${eta(o.tripSeconds)} · ${f.dist(o.tripMetres)}` });

  return {
    main: accept, tick, paint, alt2: () => e.act.decline(o),
    hints: hints('Accept', { keys: 'R', pad: ['Y'], label: 'Decline' }),
    body: [div('cbd-offer-top',
      div('cbd-fare-line', div(`cbd-fare${o.fare >= 1000 ? ' cbd-fare-long' : ''}`, f.money(o.fare)),
        o.tipUpTo > 0 ? div('cbd-tip', ui.el('b', '', `+${f.money(o.tipUpTo)}`), ui.el('span', '', 'tip')) : null),
      div('cbd-chips', e.k.tier(o.tier), surging(o.surge) ? e.k.surge(o.surge) : null)),
    div('cbd-rider', e.k.avatar(r.name, r.seed, 36, r),
      div('cbd-grow', div('cbd-rider-line', div('cbd-name cbd-clip', r.name), e.k.rate(r.rating), e.k.party(r.party)),
        div('cbd-rider-about', e.k.tag(r), r.hint ? ui.el('span', 'cbd-hint', r.hint) : null))),
    e.k.route(stops)],
    foot: [div('cbd-row', decline, accept)],
  };
}


export function trip(e: Env, s: DriveState, p: TripPhase, r: LiveRide): Screen {
  const { div, button } = e.k, ui = e.ui, f = e.phone.fmt, o = r.offer, who = o.rider, to = target(p, r);
  const moving = p === 'toPickup' || p === 'riding', aboard = p === 'riding' || p === 'dropoff';
  const out = !!s.car && !s.car.driving && p !== 'dropoff';
  const paint: ((r: LiveRide) => void)[] = [];

  const time = div('cbd-eta'), dist = div('cbd-eta-dist');
  const bar = div(`cbd-track${moving ? '' : ' cbd-track-done'}`, div('cbd-track-fill'), div('cbd-track-car'), div(`cbd-track-end${aboard ? ' cbd-track-end-sq' : ''}`));
  if (moving) paint.push((n) => { put(time, n.secondsLeft < 4 && n.metresLeft < 25 ? 'Arriving' : eta(n.secondsLeft)); put(dist, f.dist(Math.max(0, n.metresLeft))); setVar(bar, '--cbd-v', clamp01(n.progress)); });
  else { time.textContent = 'Arrived'; dist.textContent = p === 'boarding' ? `${eta(o.tripSeconds)} ride next` : f.dist(o.tripMetres); setVar(bar, '--cbd-v', 1); }

  const dest = p === 'boarding' ? o.dropoff : to;
  const place = div('cbd-dest cbd-clamp2', ui.el('span', 'cbd-dest-name', dest.name));

  const said = div('cbd-bubble-text'), bubble = div('cbd-bubble', said);
  const idle = !aboard && who.note ? who.note : who.hint;
  let was: string | null = null;
  paint.push((n) => {
    const t = n.said || '';
    if (t === was) return;
    const fresh = was !== null && !!t;
    was = t;
    put(said, t || idle || who.tag || who.name);
    bubble.classList.toggle('cbd-bubble-quiet', !t);
    bubble.classList.toggle('cbd-bubble-long', (t || idle || '').length > 64);
    if (fresh) bubble.animate?.([{ transform: 'scale(0.94)', opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.3, 1.25, 0.5, 1)' });
  });

  const score = e.k.stars(r.stars, 'cbd-stars-s');
  let lit = Math.round(r.stars);
  paint.push((n) => { const v = Math.round(n.stars); if (v === lit) return; lit = v; [...score.children].forEach((g, i) => g.classList.toggle('cbd-on', i < v)); });

  const shownGauges = gaugesOf(p, r);
  const gauges = shownGauges.map((g, i) => {
    const b = e.k.bar(gauge(g.value, r.gauges));
    paint.push((n) => { const q = n.gauges[i]; if (!q) return; const v = gauge(q.value, n.gauges); setVar(b, '--cbd-v', v); const gr = grade(v); if (b.dataset.grade !== gr) b.dataset.grade = gr; });
    return div('cbd-gauge', div('cbd-gauge-name', aboard ? g.name : 'Patience'), b);
  });

  const via = o.via && p === 'riding' ? div(`cbd-via${r.viaDone ? ' cbd-via-done' : ''}`, ui.glyph(r.viaDone ? 'check' : 'bag'),
    div('cbd-grow cbd-clamp2', r.viaDone ? 'Bonus stop made' : `Optional stop: ${o.via.stop.name}`), o.via.extra > 0 ? ui.el('b', '', `+${f.money(o.via.extra)}`) : null) : null;

  const main = button(out ? 'Hide' : moving ? 'Drive' : p === 'dropoff' ? 'Hide phone' : 'Hide', e.act.away, { kind: 'main', small: true, glyph: moving && !out ? 'steering' : 'chevron-down', key: 'cbd-away', autofocus: true, label: 'Put phone away' });
  const stopNew = s.stopping ? button('Resume requests', e.act.resume, { kind: 'soft', small: true, key: 'cbd-stopnew', label: 'Take new requests again' })
    : button('Stop requests', e.act.stopNew, { kind: 'soft', small: true, key: 'cbd-stopnew', label: 'Stop new requests' });
  stopNew.title = s.stopping ? 'Take new requests again' : 'Stop new requests after this ride';
  const cancel = p === 'dropoff' ? null : button('Cancel', () => e.act.cancel(r), { kind: 'danger', small: true, key: 'cbd-cancel', label: 'Cancel ride', cls: 'cbd-fit' });

  const all = (n: DriveState) => { if (n.ride) for (const fn of paint) fn(n.ride); };
  all(s);
  const eyebrow = out ? 'Get back in your car' : s.stopping ? `${headline(p, r)} · Last ride` : headline(p, r);
  return {
    main, paint: all, hints: hints('Select'),
    body: [div('cbd-trip-head',
      div('cbd-trip-top', div(`cbd-eyebrow cbd-clip cbd-grow${out ? ' cbd-warn' : ''}`, eyebrow), div('cbd-trip-sum', f.money(o.fare))),
      div('cbd-trip-top', div('cbd-eta-line cbd-grow', time, dist), aboard ? score : e.k.rate(who.rating)),
      place, bar, via),
    div('cbd-pass',
      div('cbd-talk', e.k.avatar(who.name, who.seed, 34, who), bubble),
      gauges.length ? div('cbd-gauges', ...gauges) : null)],
    foot: [div('cbd-row cbd-row-tight', main, stopNew, cancel)],
  };
}


export function receipt(e: Env, s: DriveState): Screen {
  const { div, button } = e.k, ui = e.ui, f = e.phone.fmt, r = s.receipt;
  const ends = s.stopping || !s.online;
  const main = button(ends ? 'Done' : 'Continue', e.act.next, { kind: 'brand', key: 'cbd-next', autofocus: true });
  const off = ends ? null : button('Go offline', e.act.offline, { kind: 'soft', key: 'cbd-off', cls: 'cbd-fit' });
  if (!r) return { main, hints: hints('Continue'), body: [div('cbd-title', 'Ride complete'), div('cbd-sub', 'Your earnings are in.')], foot: [div('cbd-row', off, main)] };

  const cell = (label: string, v: string, cls = '') => div(`cbd-line ${cls}`, div('', label), div('cbd-line-v', v));
  const line = (label: string, v: number, cls = '') => cell(label, `${cls && v > 0 ? '+' : ''}${f.money(v)}`, v > 0 ? cls : '');
  const bill = ui.tap(div('cbd-bill',
    div('cbd-lines-row', line('Fare', r.fare), line('Tip', r.tip, 'cbd-line-tip'), r.bonus ? line('Bonus', r.bonus, 'cbd-line-bonus') : cell(spent(r.seconds), f.dist(r.metres))),
    ui.glyph('chevron', 'cbd-chev')), () => e.act.details(r), { key: 'cbd-details', label: 'Ride details' });

  return {
    main, hints: hints(ends ? 'Done' : 'Continue'),
    body: [div('cbd-done',
      div('cbd-grow', div(`cbd-eyebrow cbd-done-eyebrow${r.stars < 4 ? ' cbd-done-plain' : ''}`, ui.glyph('check'), verdict(r.stars)), div('cbd-total', f.money(r.total))),
      div('cbd-done-side', e.k.stars(r.stars, 'cbd-stars-l'), ends ? div('cbd-sub', s.session.rides > 1 ? `Shift over · ${f.money(s.session.total)}` : 'Shift over') : div('cbd-sub', tierOf(r.tier).name))),
    div('cbd-review', e.k.avatar(r.rider, r.seed, 32, r), div('cbd-grow cbd-quote cbd-clamp3', r.review ? `“${r.review}” ` : null, ui.el('span', 'cbd-by', r.review ? `— ${r.rider}` : r.rider))),
    r.badges.length ? div('cbd-badges', ...r.badges.slice(0, 3).map((b) => e.k.badge(b))) : null,
    bill],
    foot: [div('cbd-row', off, main)],
  };
}
