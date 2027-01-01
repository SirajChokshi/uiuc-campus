import { calm } from '../../peaceful-cabby/index.ts';
import type { LiveActivity, Notice, PhoneService } from '../../../hud/phone-os/api.ts';
import { whoGender } from '../../cabby-core/gender.ts';
import { TIER_NAMES } from '../../cabby-core/parts.ts';
import type { ActiveGig, BookingState, CabbyWho, DriverProfile, DriveState, Earnings, Gig, GigRecord, Receipt, RideOffer } from '../../cabby-core/api.ts';

export type Fmt = Pick<PhoneService['fmt'], 'money' | 'dist'>;

export const IDS = { offer: 'cabby.offer', trip: 'cabby.trip', shift: 'cabby.shift', rider: 'cabby.rider', booking: 'cabby.booking', ended: 'cabby.ended', gig: 'gigs.done' } as const;
export const DRIVE = { tab: 'drive' }, RIDE = { tab: 'ride' };
export const LIVE_GREEN = '#5cb81e';

const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const clamp01 = (v: number) => Math.min(1, Math.max(0, Number(v) || 0));
const share = (v: number) => Math.round(clamp01(v) * 50) / 50;
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const stars = (v: number) => (Number(v) || 0).toFixed(2);
export const first = (name: string) => { const w = name.trim().split(/\s+/); return (/^(dr|prof|mr|mrs|ms|coach|dj|chef)\.?$/i.test(w[0]) ? w.slice(0, 2).join(' ') : w[0]) || name; };

export function eta(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '';
  if (sec < 8) return 'Now';
  if (sec < 55) return `${Math.ceil(sec / 5) * 5}\u00a0s`;
  return sec < 3570 ? `${Math.round(sec / 60)}\u00a0min` : `${(sec / 3600).toFixed(1)}\u00a0h`;
}
const length = (sec: number) => (sec > 0 ? `${Math.max(1, Math.round(sec / 60))} min` : '');
const sentence = (s: string) => { const t = s.trim(); return !t || /[.!?…]$/.test(t) ? t : `${t}.`; };


export const offerLeft = (o: RideOffer) => (o.expires > 0 ? o.expires : o.window > 0 ? o.window : 15);

export function offerNotice(o: RideOffer, f: Fmt, accept: () => void, decline: () => void): Notice {
  const tier = o.tier === 'standard' ? '' : (TIER_NAMES[o.tier] ?? '').replace(/^Cabby /, '');
  const trip = join(tier, o.tripMetres > 0 && f.dist(o.tripMetres), length(o.tripSeconds), o.rider.party > 1 && `${o.rider.party} riders`, o.surge > 1.05 && `${o.surge.toFixed(1)}× surge`);
  const what = o.rider.mood === 'star' ? 'star ride' : o.rider.mood === 'vip' ? 'VIP ride' : 'ride';
  return {
    app: 'cabby', id: IDS.offer, params: DRIVE, level: 'urgent', sound: false,
    title: `${f.money(o.fare)} ${what} · ★ ${stars(o.rider.rating)}`,
    body: `To ${o.dropoff.name}${trip ? ` · ${trip}` : ''}`,
    actions: [{ label: 'Accept ride', kind: 'primary', run: accept }, { label: 'Decline', kind: 'plain', run: decline }],
    seconds: offerLeft(o) + 1,
  };
}

export function receiptNotice(r: Receipt, f: Fmt): Notice {
  const n = Math.max(0, Math.min(5, Math.round(r.stars)));
  const extras = join(r.tip > 0 && `${f.money(r.tip)} tip`, r.bonus > 0 && `${f.money(r.bonus)} bonus`);
  const head = join(`${'★'.repeat(n)}${'☆'.repeat(5 - n)} from ${first(r.rider)}`, extras);
  return {
    app: 'cabby', id: IDS.trip, params: DRIVE, level: 'urgent', sound: 'pay', seconds: 6,
    title: `You earned ${f.money(r.total)}`,
    body: r.review?.trim() ? `${head}. “${r.review.trim()}”` : head,
  };
}

export function cancelNotice(why: string, rider?: string): Notice {
  const w = (why ?? '').trim(), plain = !w || /^(ride |trip )?(cancell?ed|abandoned|quit)\.?$/i.test(w) || /^you (cancell?ed|abandoned)/i.test(w);
  return {
    app: 'cabby', id: IDS.trip, params: DRIVE, level: 'urgent', sound: 'error',
    title: 'Ride cancelled',
    body: plain ? (rider ? `Your ride with ${first(rider)} is off.` : 'This ride is off.') : sentence(w),
  };
}

export const sessionLine = (s: Earnings, f: Fmt) => (s.rides > 0 ? `${f.money(s.total)} from ${plural(s.rides, 'ride')}` : '');

const PAST: [RegExp, string][] = [[/police are after you/i, 'The police chase ended your shift'], [/started another activity/i, 'Your shift ended when you started something else'], [/booked a ride/i, 'Your shift ended when you booked a ride']];

export function offlineNotice(why: string, s: Earnings, f: Fmt, level: Notice['level'] = 'urgent', later = false): Notice {
  const made = sessionLine(s, f), said = calm((later && PAST.find(([re]) => re.test(why))?.[1]) || why, 'Your shift ended');
  return {
    app: 'cabby', id: IDS.shift, params: DRIVE, level, seconds: 6,
    title: 'You’re offline',
    body: `${sentence(said)}${made ? ` You made ${made}.` : ''}`,
  };
}

const faceOf = (name: string, who: CabbyWho & { seed?: number }) => ({ name, gender: whoGender({ gender: who.gender, role: who.role, name, seed: who.seed }) });

export function riderNotice(who: string, text: string, rider?: CabbyWho & { seed?: number }): Notice {
  return { app: 'cabby', id: IDS.rider, params: DRIVE, level: 'urgent', sound: 'receive', title: who, body: text, avatar: faceOf(who, rider ?? {}) };
}

export function arrivedNotice(b: BookingState, off = ''): Notice {
  const d = b.driver;
  return {
    app: 'cabby', id: IDS.booking, params: RIDE, level: 'urgent', seconds: 8,
    title: d ? `${first(d.name)} has arrived` : 'Your Cabby has arrived',
    body: d ? join(d.car, d.plate, off && `${off} away`) || 'Your ride is waiting outside.' : 'Your ride is waiting outside.',
    ...(d ? { avatar: faceOf(d.name, d) } : {}),
  };
}

export function endedNotice(b: BookingState, to: string, f: Fmt): Notice | null {
  const l = b.last;
  if (!l) return null;
  const there = !to || l.place === to;
  return {
    app: 'cabby', id: IDS.ended, params: RIDE, level: 'urgent', seconds: 7, sound: 'success',
    title: there ? `Arrived at ${l.place}` : 'Ride complete',
    body: join(l.fare > 0 && `${f.money(l.fare)} paid`, l.driver ? `Rate your ride with ${first(l.driver.name)}` : 'Rate your ride'),
  };
}

export function swappedNotice(b: BookingState, before: string): Notice {
  const d = b.driver;
  return {
    app: 'cabby', id: IDS.booking, params: RIDE, level: 'urgent', seconds: 6,
    title: d ? `${first(d.name)} is coming instead` : 'Another driver is coming',
    body: join(`${before ? first(before) : 'Your driver'} got held up`, d?.car, d?.plate),
    ...(d ? { avatar: faceOf(d.name, d) } : {}),
  };
}

export function gigNotice(g: Gig, r: GigRecord, f: Fmt): Notice | null {
  if (!r.won) return null;
  const medal = r.medal ? `${r.medal[0].toUpperCase()}${r.medal.slice(1)}\u00a0medal` : '';
  return {
    app: 'gigs', id: IDS.gig, params: { tab: 'earned' }, level: 'urgent', sound: 'pay', seconds: 6,
    title: r.pay > 0 ? `${f.money(r.pay)} earned` : 'Gig complete',
    body: join(r.title || g.title, medal || g.client),
  };
}


const earned = (s: Earnings, f: Fmt) => (s.rides > 0 || s.total > 0 ? `${f.money(s.total)} earned` : '');

export function driveLive(s: DriveState, f: Fmt): LiveActivity | null {
  const base = { app: 'cabby', params: DRIVE, color: LIVE_GREEN, glyph: 'car' };
  const made = earned(s.session, f), r = s.ride, who = r ? first(r.offer.rider.name) : '';
  const last = s.stopping ? 'Last ride' : '';
  switch (s.phase) {
    case 'offline': return null;
    case 'toCar':
      return { ...base, glyph: 'key', title: 'Get in your car', detail: join(s.car?.name, s.car?.distance ? f.dist(s.car.distance) : '', made), short: 'Get in' };
    case 'searching':
      return { ...base, glyph: 'search', title: 'Finding rides', detail: made ? join(made, plural(s.session.rides, 'ride')) : 'You’re online', short: made ? f.money(s.session.total) : 'Online' };
    case 'offer': {
      const o = s.offer;
      if (!o) return { ...base, glyph: 'search', title: 'Finding rides', detail: made || 'You’re online', short: made ? f.money(s.session.total) : 'Online' };
      return { ...base, glyph: 'bell-fill', title: `${f.money(o.fare)} ride request`, detail: join(`To ${o.dropoff.name}`, made), short: f.money(o.fare), progress: share(o.expires / Math.max(1, o.window)) };
    }
    case 'toPickup':
      if (!r) return { ...base, title: 'Heading to pickup', detail: made, short: 'Pickup' };
      return { ...base, glyph: 'person-fill', title: `Pick up ${who}`, detail: join(r.offer.pickup.name, made || f.dist(r.metresLeft)), short: eta(r.secondsLeft), progress: share(r.progress) };
    case 'boarding':
      return { ...base, glyph: 'person-fill', title: who ? `Waiting for ${who}` : 'Waiting for rider', detail: join(r && `To ${r.offer.dropoff.name}`, made), short: 'Here', progress: 1 };
    case 'riding':
      if (!r) return { ...base, title: 'Ride under way', detail: made, short: 'Riding' };
      return { ...base, glyph: 'nav-fill', title: `To ${r.offer.dropoff.name}`, detail: join(f.dist(r.metresLeft), made || `${f.money(r.offer.fare)} fare`, last), short: eta(r.secondsLeft), progress: share(r.progress) };
    case 'dropoff':
      return { ...base, glyph: 'flag', title: who ? `Dropping off ${who}` : 'Dropping off', detail: join(r?.offer.dropoff.name, made), short: 'Here', progress: 1 };
    case 'receipt':
      return { ...base, glyph: 'cash', title: s.receipt ? `Earned ${f.money(s.receipt.total)}` : 'Ride complete', detail: s.session.rides > 1 ? join(made, plural(s.session.rides, 'ride')) : s.receipt ? join(`${'★'.repeat(Math.max(0, Math.min(5, Math.round(s.receipt.stars))))} ${first(s.receipt.rider)}`, s.receipt.tip > 0 && `${f.money(s.receipt.tip)} tip`) : made, short: f.money(s.session.total) };
    default: { const never: never = s.phase; void never; return null; }
  }
}

export function bookingLive(b: BookingState, whole: number, f: Fmt): LiveActivity | null {
  const base = { app: 'cabby', params: RIDE, color: LIVE_GREEN, glyph: 'car' };
  const d = b.driver, who = d ? first(d.name) : 'Your driver', car = d ? join(d.car, d.plate) : '';
  const to = b.quote?.place.name ?? '', done = share(whole > 0 ? 1 - b.metresLeft / whole : 0);
  switch (b.phase) {
    case 'idle': return null;
    case 'coming':
      return d ? { ...base, title: `${who} is on the way`, detail: car || (to && `To ${to}`), short: eta(b.secondsLeft), progress: done }
        : { ...base, glyph: 'search', title: 'Finding your driver', detail: to && `To ${to}`, short: 'Cabby' };
    case 'waiting': return { ...base, glyph: 'pin', title: `${who} is here`, detail: car, short: 'Here', progress: 1 };
    case 'boarding': return { ...base, glyph: 'door', title: 'Getting in', detail: car, short: 'Here', progress: 1 };
    case 'choosing': return { ...base, glyph: 'map', title: 'Where to?', detail: `Tell ${d ? who : 'your driver'} where you’re headed`, short: 'Where?' };
    case 'riding': return { ...base, glyph: 'nav-fill', title: to ? `To ${to}` : 'On the way', detail: join(f.dist(b.metresLeft), b.quote && f.money(b.quote.fare)), short: eta(b.secondsLeft), progress: done };
    case 'stopping': {
      const end = b.last && (!d || b.last.driver?.name === d.name) ? b.last : null;
      if (end) return { ...base, glyph: 'flag', title: !to || end.place === to ? 'You’ve arrived' : 'Ride over', detail: join(end.place, end.fare > 0 && `${f.money(end.fare)} fare`), short: 'Here', progress: 1 };
      return { ...base, glyph: 'flag', title: to || b.stopFare > 0 ? 'Pulling over' : 'Getting out', detail: b.stopFare > 0 ? `${f.money(b.stopFare)} fare` : to, short: 'Here', progress: 1 };
    }
    default: { const never: never = b.phase; void never; return null; }
  }
}

export const liveKey = (a: LiveActivity | null) => (a ? `${a.title}|${a.detail}|${a.short}|${a.glyph}|${a.progress}` : '');


export interface CabbyCard { status: string; tone: 'off' | 'on' | 'alert'; amount: string; label: string; rating: string;   foot?: string }

export function cabbyCard(s: DriveState, p: DriverProfile, b: BookingState | null, f: Fmt): CabbyCard {
  const rated = p.lifetime.rides > 0 || p.legacy > 0 || p.history.length > 0;
  const rating = rated ? stars(p.rating) : 'New';
  if (b && b.phase !== 'idle' && !s.online) {
    const moving = b.phase === 'coming' || b.phase === 'riding';
    const status = b.phase === 'coming' ? 'Pickup' : b.phase === 'riding' ? 'Riding' : b.phase === 'choosing' ? 'Where to?' : b.phase === 'stopping' ? 'Stopping' : 'Arrived';
    return { status, tone: 'on', amount: moving ? eta(b.secondsLeft) || 'Soon' : b.phase === 'choosing' ? 'Go' : 'Here', label: b.quote ? b.quote.place.name : 'Your ride', rating, foot: b.driver ? join(first(b.driver.name), b.driver.plate) : 'Your Cabby' };
  }
  const unpaid = !s.online && rated && p.lifetime.total <= 0;
  const amount = unpaid ? String(p.lifetime.rides || p.legacy) : f.money(s.online ? s.session.total : p.lifetime.total);
  const label = s.online ? 'This session' : unpaid ? (amount === '1' ? 'Ride driven' : 'Rides driven') : 'Total earned';
  const card = (status: string, tone: CabbyCard['tone'] = 'on'): CabbyCard => ({ status, tone, amount, label, rating });
  switch (s.phase) {
    case 'offline': return card(s.car?.blocked ? 'No car ready' : s.car || s.cars.length ? 'Offline' : 'No car yet', 'off');
    case 'toCar': return card('Get in car');
    case 'searching': return card('Online');
    case 'offer': return card('New ride', 'alert');
    case 'toPickup': case 'boarding': return card('Pickup');
    case 'riding': case 'dropoff': return card('On a ride');
    case 'receipt': return card('Online');
    default: { const never: never = s.phase; void never; return card('Online'); }
  }
}

export const open = (g: Gig) => !g.blocked;
const suits = (g: Gig) => !g.needs.some((n) => !n.met && n.kind === 'vehicle');
export const gigPay = (g: Gig, f: Fmt) => (g.pay > 0 ? f.money(g.pay) : '');
export const gigWhere = (g: Gig, f: Fmt) => (g.startsHere || g.distance < 25 ? 'Nearby' : `${f.dist(g.distance)} away`);
export const gigLength = (g: Gig) => length(g.seconds);

export function topGig(list: readonly Gig[]): Gig | null {
  let plain: Gig | null = null;
  for (const g of list) {
    if (!open(g)) continue;
    if (g.featured) return g;
    plain ??= g;
  }
  return plain;
}

export function pitchGig(list: readonly Gig[], skip: readonly string[] = []): Gig | null {
  const fit = list.filter((g) => open(g) && suits(g) && !/pursuit|bounty|takedown|getaway/.test(g.kind));
  const fresh = fit.filter((g) => !skip.includes(g.id));
  return fresh.find((g) => g.featured) ?? fresh[0] ?? topGig(fit) ?? topGig(list);
}

export interface GigsCard { tag: string; title: string; pay: string; meta: string; gig: Gig | null }

export function gigsCard(active: ActiveGig | null, list: readonly Gig[], f: Fmt): GigsCard {
  if (active) return { tag: active.enRoute ? 'On the way' : 'In progress', title: active.gig.title, pay: gigPay(active.gig, f), meta: active.objective?.progress?.trim() || active.gig.label, gig: active.gig };
  const g = topGig(list);
  if (!g) {
    const why = list[0]?.blocked;
    if (why && /finish/i.test(why)) return { tag: 'Up next', title: list[0].title, pay: gigPay(list[0], f), meta: join(gigWhere(list[0], f).replace(' away', ''), length(list[0].seconds)), gig: list[0] };
    return { tag: 'Gigs', title: why ? 'Gigs on hold' : 'No work right now', pay: '', meta: why || 'Check back later', gig: null };
  }
  return { tag: g.featured ? 'Featured' : 'Top gig', title: g.title, pay: gigPay(g, f), meta: join(gigWhere(g, f).replace(' away', ''), length(g.seconds)), gig: g };
}
