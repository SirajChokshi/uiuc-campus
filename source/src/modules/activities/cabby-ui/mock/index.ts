import type { XZ } from '../../../../core/data.ts';
import type { ActiveGig, BookingPlace, BookingQuote, BookingState, CabbyBooking, CabbyCar, CabbyDrive, CabbyEvent, CabbyService, DriverProfile, DrivePhase, DriveState, Gig, GigEvent, GigsService, GigStats, Receipt, RideOffer, RideStop } from '../../cabby-core/api.ts';
import { addEarnings, noEarnings } from '../../cabby-core/parts.ts';
import { DRIVER, RIDER, whoGender } from '../../cabby-core/gender.ts';
import { Signal } from '../../cabby-core/store.ts';

export function mockCabby(me: XZ = [-300, -250], phase: DrivePhase = 'offline', empty = false): CabbyService & { set(p: DrivePhase): void } {
  const at = (x: number, z: number): XZ => [me[0] + x, me[1] + z];
  const stop = (name: string, street: string, p: XZ): RideStop => ({ name, street, at: p, curb: p, yaw: 0, door: p });
  const offer: RideOffer = { id: 'r1', tier: 'comfort', rider: { name: 'Maya', gender: whoGender({ name: 'Maya', seed: 41 }), role: RIDER, rating: 4.87, trips: 212, seed: 41, mood: 'hurry', tag: 'Running late', hint: 'Speed matters most', party: 1, note: 'Red jacket, by the bike racks' },
    pickup: stop('Illini Union', 'Green Street', at(120, -90)), dropoff: stop('Grainger Engineering Library', 'Springfield Avenue', at(260, -520)),
    pickupMetres: 210, pickupSeconds: 24, tripMetres: 640, tripSeconds: 66, fare: 96, surge: 1.4, tipUpTo: 30, expires: 11, window: 15 };
  const cars: CabbyCar[] = [
    { id: 1, name: 'Hand-me-down hatchback', kind: 'hatchback', paint: '#6f8fa6', health: 82, tiers: ['standard'], seats: 3, out: false, driving: false, callFee: 0 },
    { id: 2, name: 'Sedan', kind: 'sedan', paint: '#1f55c4', health: 100, tiers: ['standard', 'comfort'], seats: 4, out: true, driving: true, distance: 0, callFee: 5 },
    { id: 3, name: 'SUV', kind: 'suv', paint: '#24613a', health: 0, tiers: ['standard', 'comfort', 'xl'], seats: 4, out: false, driving: false, callFee: 125, blocked: 'Needs repairs' },
  ];
  const names = ['Dev', 'Priya', 'Marcus', 'Lena', 'Omar', 'Grace', 'Theo'];
  const history: Receipt[] = empty ? [] : names.map((n, i) => ({ id: `h${i}`, rider: n, gender: whoGender({ name: n, seed: i * 17 + 3 }), role: RIDER, seed: i * 17 + 3, tier: i % 3 ? 'standard' : 'comfort', from: 'Main Library', to: i % 2 ? 'Memorial Stadium' : 'Illinois Terminal', metres: 400 + i * 90, seconds: 60 + i * 12,
    fare: 60 + i * 9, tip: 10 + ((i * 7) % 20), bonus: i % 2 ? 8 : 0, total: 70 + i * 9 + ((i * 7) % 20) + (i % 2 ? 8 : 0), stars: i === 3 ? 3 : i === 5 ? 4 : 5, review: i === 3 ? 'Took the long way.' : 'Super smooth ride, great playlist!', badges: i === 3 ? [] : ['Smooth driver', 'Quick pickup'], hour: 16 - i }));
  const life = history.reduce(addEarnings, noEarnings()), session = history.slice(0, 3).reduce(addEarnings, noEarnings());
  const sig = new Signal<CabbyEvent>();
  let cur = phase, car = cars[1], stopping = false;
  const set = (p: DrivePhase) => { cur = p; sig.emit({ type: 'phase', phase: p }); if (p === 'offer') sig.emit({ type: 'offer', offer }); if (p === 'receipt' && history[0]) sig.emit({ type: 'receipt', receipt: history[0] }); };
  const state = (): DriveState => {
    const riding = ['toPickup', 'boarding', 'riding', 'dropoff'].includes(cur);
    return { phase: cur, online: cur !== 'offline', refusal: '', cars, car, offer: cur === 'offer' ? offer : null,
      ride: riding ? { offer, metresLeft: 320, secondsLeft: 34, progress: 0.5, quality: 0.9, stars: 5, gauges: [{ name: 'Pace', value: 0.9 }, { name: 'Comfort', value: 0.75 }], viaDone: false, said: 'I’m coming down now!' } : null,
      receipt: cur === 'receipt' ? history[0] ?? null : null, session: cur === 'offline' ? noEarnings() : session, stopping,
      hotspots: [{ name: 'Green Street', at: at(100, -100), radius: 220, surge: 1.4 }, { name: 'Downtown Champaign', at: at(-700, -300), radius: 260, surge: 1.2 }], summary: cur === 'offline' ? 'You’re offline' : 'You’re online' };
  };
  const profile = (): DriverProfile => ({ rating: empty ? 5 : 4.86, acceptance: 0.92, streak: empty ? 0 : 3, status: empty ? 'New driver' : 'Cabby Gold',
    tiers: [{ tier: 'standard', name: 'Cabby', open: true }, { tier: 'comfort', name: 'Cabby Comfort', open: true }, { tier: 'xl', name: 'Cabby XL', open: false, needs: 'An SUV or van' }, { tier: 'premier', name: 'Cabby Premier', open: false, needs: 'A sports car and 4.6 stars' }],
    lifetime: life, legacy: empty ? 0 : 6, history, compliments: empty ? [] : [{ name: 'Smooth driver', count: 6 }, { name: 'Quick pickup', count: 4 }, { name: 'Great route', count: 2 }] });
  const drive: CabbyDrive = {
    state, profile, subscribe: (f) => sig.on(f),
    goOnline: () => { sig.emit({ type: 'online' }); set('searching'); return true; },
    goOffline: () => { if (state().ride) stopping = true; else { set('offline'); sig.emit({ type: 'offline', session }); } },
    chooseCar: (id) => { car = cars.find((c) => c.id === id) ?? car; return true; }, callCar: () => true,
    accept: () => { set('toPickup'); return true; }, decline: () => { sig.emit({ type: 'declined', offer }); set('searching'); },
    cancelRide: () => { sig.emit({ type: 'cancelled', why: 'Ride cancelled' }); set('searching'); }, dismissReceipt: () => set('searching'), findDealer: () => true,
    route: () => [me, at(0, -90), offer.pickup.at, at(120, -520), offer.dropoff.at],
  };
  const places: BookingPlace[] = [{ id: 'home', name: 'Home', at: at(-500, -200) as [number, number], note: 'Home' }, { id: 'u', name: 'Illini Union', at: at(300, -100) as [number, number], note: 'Recent' },
    { id: 's', name: 'Memorial Stadium', at: at(-400, 900) as [number, number] }, { id: 't', name: 'Illinois Terminal', at: at(-900, -700) as [number, number] }, { id: 'k', name: 'Krannert Center', at: at(700, 300) as [number, number] }];
  const driver = { name: 'Andre', gender: whoGender({ name: 'Andre', seed: 9 }), role: DRIVER, rating: 4.94, trips: 1830, car: 'Silver sedan', paint: '#a7aaad', plate: 'CU 4821', seed: 9 };
  const idle: BookingState = { phase: 'idle', refusal: '', driver: null, quote: null, pickup: null, car: null, metresLeft: 0, secondsLeft: 0, stopFare: 0, summary: 'Book a Cabby', last: null };
  let bs = { ...idle };
  const bsig = new Signal<void>();
  const put = (s: Partial<BookingState>) => { bs = { ...bs, ...s }; bsig.emit(); };
  const quote = (place: BookingPlace, tier: BookingQuote['tier'] = 'standard'): BookingQuote => { const m = Math.hypot(place.at[0] - me[0], place.at[1] - me[1]) * 1.3; return { place, tier, fare: Math.round((4 + m * 0.006) * (tier === 'comfort' ? 1.4 : 1)), metres: m, seconds: m / 6.5, pickupSeconds: tier === 'comfort' ? 40 : 20, affordable: true }; };
  const booking: CabbyBooking & { set(p: BookingState['phase']): void } = {
    state: () => bs, subscribe: (f) => bsig.on(f), places: (q) => places.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), quote,
    book: (p, t) => { put({ phase: 'coming', driver, quote: quote(p, t), pickup: me as [number, number], car: at(-150, 80) as [number, number], metresLeft: 180, secondsLeft: 20, stopFare: 5 }); return true; },
    set: (p) => { if (!bs.quote) booking.book(places[2]); put({ phase: p }); },
    cancel: () => put({ ...idle }), stopHere: () => put({ ...idle, last: { place: bs.quote!.place.name, fare: 5, driver } }), skip: () => put({ ...idle, last: { place: bs.quote!.place.name, fare: bs.quote!.fare, driver } }),
    rate: () => put({ last: null }),
  };
  return { drive, booking, set };
}

export function mockGigs(me: XZ = [-300, -250], empty = false): GigsService {
  const g = (id: string, title: string, client: string, category: Gig['category'], label: string, pay: number, distance: number, more: Partial<Gig> = {}): Gig => ({
    id, kind: id, title, client, blurb: 'Pick up the order, keep it in one piece and get it there before the rush.', category, label, color: '#ff7a1a', pay, estimate: true, distance, seconds: 90 + pay, at: [me[0] + distance * 0.7, me[1] - distance * 0.7],
    where: distance ? 'Green Street' : 'Near you', startsHere: !distance, needs: [{ label: 'Timed', met: true, kind: 'time' }], completions: 0, ...more });
  const all: Gig[] = empty ? [] : [
    g('d1', 'Lunch rush delivery', 'Mia Za’s', 'delivery', 'Delivery', 140, 0, { featured: true, completions: 4, medal: 'silver' }),
    g('m1', 'Move-in day haul', 'Campus Movers', 'moving', 'Moving', 260, 420, { featured: true, needs: [{ label: 'Truck provided', met: true, kind: 'vehicle' }, { label: 'Timed', met: true, kind: 'time' }] }),
    g('e1', 'Campus mail round', 'Campus Mail', 'errand', 'Mail round', 110, 260),
    g('e2', 'Return overdue books', 'Main Library', 'errand', 'Library errand', 80, 610),
    g('c1', 'Collect a customer’s car', 'Neil Street Auto', 'driving', 'Car pickup', 180, 900, { needs: [{ label: 'On foot to start', met: true, kind: 'other' }] }),
    g('s1', 'Paramedic shift', 'Carle Ambulance', 'service', 'Paramedic', 300, 1200, { needs: [{ label: 'Ambulance provided', met: true, kind: 'vehicle' }] }),
    g('s2', 'Parade escort', 'Homecoming Committee', 'driving', 'Escort', 220, 700, { blocked: 'Available in the afternoon', needs: [{ label: 'Afternoons', met: false, kind: 'time' }] }),
  ];
  const stats: GigStats = empty ? { earned: 0, done: 0, seconds: 0, byCategory: {}, history: [] } : { earned: 1240, done: 8, seconds: 1300, byCategory: { delivery: { earned: 620, done: 4 }, moving: { earned: 400, done: 2 }, errand: { earned: 220, done: 2 } },
    history: all.slice(0, 4).map((x, i) => ({ id: x.id, title: x.title, category: x.category, pay: i === 2 ? 0 : x.pay, seconds: 120 + i * 20, medal: i === 2 ? undefined : 'gold', won: i !== 2, hour: 15 - i })) };
  const saved = new Set(empty ? [] : ['e2']), sig = new Signal<GigEvent>();
  let active: ActiveGig | null = null;
  return {
    list(f = {}) {
      const l = all.filter((x) => (!f.category || x.category === f.category) && (!f.query || x.title.toLowerCase().includes(f.query.toLowerCase())));
      return f.sort === 'pay' ? l.sort((a, b) => b.pay - a.pay) : f.sort === 'near' ? l.sort((a, b) => a.distance - b.distance) : f.sort === 'quick' ? l.sort((a, b) => a.seconds - b.seconds) : l;
    },
    get: (id) => all.find((x) => x.id === id),
    categories: () => [...new Set(all.map((x) => x.category))].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), count: all.filter((x) => x.category === id).length })),
    accept(id) { const gig = all.find((x) => x.id === id); if (!gig) return false; active = { gig, objective: { title: gig.title, text: 'Head to the pickup', target: gig.at, timeLeft: 95 }, elapsed: 20, enRoute: !gig.startsHere }; sig.emit({ type: 'started', gig }); return true; },
    active: () => active, quit() { active = null; sig.emit({ type: 'changed' }); },
    stats: () => stats, saved: () => all.filter((x) => saved.has(x.id)),
    toggleSaved(id) { const on = !saved.has(id); if (on) saved.add(id); else saved.delete(id); sig.emit({ type: 'changed' }); return on; },
    subscribe: (f) => sig.on(f), isGig: () => true,
  };
}
