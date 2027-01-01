import { peaceful } from '../../../core/peaceful.ts';
import { aboutRider } from '../cabby-core/gender.ts';
import type { CabbyBooking, CabbyDrive, CabbyEvent, CabbyService, DriveState, Receipt, RideOffer } from '../cabby-core/api.ts';
import { allowed, calm, calmLines, calmMood, calmOffer, calmRefusal, calmStop, friendly, knowPlaces } from './index.ts';

const receipt = (r: Receipt): Receipt => ({ ...r, review: calm(r.review, 'Good ride.'), badges: calmLines(r.badges ?? []) });

function offer(o: RideOffer): RideOffer {
  if (calmOffer(o)) return o;
  const r = o.rider;
  return {
    ...o, rider: { ...r, mood: calmMood(r.mood), tag: calm(r.tag, 'Easygoing'), hint: calm(r.hint, aboutRider('Easygoing rider. Just get {him} there', r)), ...(r.note ? { note: calm(r.note) } : {}) },
    ...(o.via ? { via: { ...o.via, ask: calm(o.via.ask, 'Could we stop for a coffee on the way?'), thanks: calm(o.via.thanks, 'Perfect. Thank you!') } } : {}),
  };
}

function state(s: DriveState): DriveState {
  const ride = s.ride;
  if (ride) knowPlaces(ride.offer.pickup.name, ride.offer.dropoff.name, ride.offer.via?.stop.name);
  return {
    ...s, refusal: calmRefusal(s.refusal), summary: calm(s.summary, 'Cabby'),
    offer: s.offer && calmOffer(s.offer) ? s.offer : null,
    ride: ride && { ...ride, offer: offer(ride.offer), ...(ride.said ? { said: friendly(ride.said) } : {}) },
    receipt: s.receipt && receipt(s.receipt),
  };
}

function event(e: CabbyEvent): CabbyEvent | null {
  switch (e.type) {
    case 'offer': return calmOffer(e.offer) ? e : null;
    case 'expired': case 'declined': return { ...e, offer: offer(e.offer) };
    case 'message': return allowed(e.text) ? e : null;
    case 'offline': return e.why ? { ...e, why: calm(e.why, 'Your shift ended') } : e;
    case 'cancelled': return { ...e, why: calm(e.why, 'Ride cancelled') };
    case 'receipt': return { ...e, receipt: receipt(e.receipt) };
    case 'online': case 'phase': return e;
    default: { const never: never = e; void never; return null; }
  }
}

function over<T extends object>(o: T, own: Partial<T>): T {
  const bound = new Map<unknown, unknown>();
  const target = Object.create(Object.getPrototypeOf(o)) as T;
  const read = (k: string | symbol) => {
    const v = Reflect.get(o, k, o);
    if (typeof v !== 'function') return v;
    let f = bound.get(v);
    if (!f) bound.set(v, (f = v.bind(o)));
    return f;
  };
  const get = (k: string | symbol) => (Object.hasOwn(own, k) ? Reflect.get(own, k) : read(k));
  return new Proxy(target, {
    get: (_, k) => get(k),
    set: (_, k, v) => Reflect.set(o, k, v, o),
    has: (_, k) => Object.hasOwn(own, k) || Reflect.has(o, k),
    ownKeys: () => [...new Set([...Reflect.ownKeys(o), ...Reflect.ownKeys(own)])],
    getOwnPropertyDescriptor: (_, k) => {
      const was = Reflect.getOwnPropertyDescriptor(o, k);
      return was || Object.hasOwn(own, k) ? { value: get(k), writable: true, configurable: true, enumerable: was?.enumerable ?? true } : undefined;
    },
  });
}

function drive(d: CabbyDrive): CabbyDrive {
  return over<CabbyDrive>(d, {
    state: () => state(d.state()),
    profile: () => { const p = d.profile(); return { ...p, history: p.history.map(receipt), compliments: p.compliments.filter((c) => allowed(c.name)) }; },
    subscribe: (fn) => d.subscribe((e) => { const c = event(e); if (c) fn(c); }),
    accept: (id) => { const o = d.state().offer; return (!o || o.id !== id || calmOffer(o)) && d.accept(id); },
  });
}

const bookings = new WeakMap<CabbyBooking, CabbyBooking>();
function booking(b: CabbyBooking): CabbyBooking {
  let c = bookings.get(b);
  if (c) return c;
  c = over<CabbyBooking>(b, {
    state: () => { const s = b.state(); return { ...s, refusal: calmRefusal(s.refusal) }; },
    places: (q) => b.places(q).filter(calmStop),
    quote: (p, t) => (calmStop(p) ? b.quote(p, t) : null),
    book: (p, t) => calmStop(p) && b.book(p, t),
    ...(b.path ? { path: (p?: Parameters<NonNullable<CabbyBooking['path']>>[0]) => (!p || calmStop(p) ? b.path!(p) : []) } : {}),
  });
  bookings.set(b, c);
  return c;
}

export function calmApp(c: CabbyService): CabbyService {
  if (!peaceful()) return c;
  let was = c.drive, d = drive(was);
  return over<CabbyService>(c, {
    get drive() { if (was !== c.drive) { was = c.drive; d = drive(was); } return d; },
    get booking() { return c.booking && booking(c.booking); },
  });
}
