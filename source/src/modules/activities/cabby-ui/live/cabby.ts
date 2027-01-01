import type { Notice, PhoneService } from '../../../hud/phone-os/api.ts';
import type { BookingPhase, BookingState, CabbyBooking, CabbyEvent, CabbyService, DriveState, Earnings, RideOffer } from '../../cabby-core/api.ts';
import type { Background } from '../types.ts';
import { cabbyTexts } from './cabby-texts.ts';
import * as T from './copy.ts';
import { drop, inFront, outcome, sharedOf, Slot, tell } from './desk.ts';

const AGAIN = 2.5;
const AFTER = 5, PATIENCE = 20;

export function cabbyLive(phone: PhoneService, cabby: CabbyService): Background {
  const d = cabby.drive, f = phone.fmt, sh = sharedOf(phone), ev = phone.ctx?.events;
  const texts = cabbyTexts(phone, cabby);
  const driveSlot = new Slot(phone, 'cabby'), bookSlot = new Slot(phone, 'cabby.booking');
  let clock = 0, next = 0, stepped = 0, sent = -Infinity, driving = false;
  let offer: RideOffer | null = null, until = 0, answered = false, rider = '', was = '';
  let lost: Notice | null = null, lostAt = -Infinity, held: { why: string; session: Earnings; at: number } | null = null;

  const left = (o: RideOffer) => Math.max(0, Math.min(until - clock, o.expires < o.window ? o.expires : Infinity));

  const post = (o: RideOffer, again = false) => {
    if (inFront(phone, 'cabby')) return;
    const showing = phone.showing;
    if (showing && showing !== T.IDS.offer && showing.startsWith('cabby.')) phone.dismiss(showing);
    const n = T.offerNotice(o, f, () => { answered = true; d.accept(o.id); settle(); }, () => { answered = true; d.decline(o.id); settle(); });
    phone.notify(again ? { ...n, seconds: left(o) + 1 } : n);
  };
  const clear = () => { if (!offer) return; offer = null; drop(phone, T.IDS.offer); };
  const take = (o: RideOffer) => {
    if (offer?.id === o.id) return;
    offer = o; until = clock + T.offerLeft(o); answered = false;
    post(o);
  };
  const keep = () => {
    if (!offer || answered || inFront(phone, 'cabby')) return;
    const st = phone.noticeState(T.IDS.offer);
    if ((st === 'stored' || st === 'gone') && left(offer) > AGAIN) post(offer, true);
  };

  const show = (s: DriveState) => {
    if (s.offer && s.phase === 'offer') take(s.offer); else if (!s.offer) clear();
    if (s.ride) rider = s.ride.offer.rider.name;
    driving = s.online || s.phase !== 'offline';
    if (driveSlot.set(T.driveLive(s, f))) sent = clock;
    sh.cabby = driving || bookSlot.on;
  };
  const settle = () => {
    if (clock - sent >= 1) flush(); else next = Math.min(next, sent + 1);
  };

  const release = () => {
    if (!held) return;
    const age = clock - held.at;
    if (phone.isOpen || (age >= AFTER && phone.idle)) tell(phone, T.offlineNotice(held.why, held.session, f, 'urgent', true));
    else if (age >= PATIENCE) tell(phone, T.offlineNotice(held.why, held.session, f, 'passive', true));
    else return;
    held = null;
  };

  const onDrive = (e: CabbyEvent) => {
    switch (e.type) {
      case 'online': held = null; drop(phone, T.IDS.shift); texts.online(); driving = true; sh.cabby = true; break;
      case 'offline':
        clear(); drop(phone, T.IDS.rider);
        if (e.why?.trim()) {
          lost = null;
          const A = phone.ctx?.services?.activities;
          if (!phone.isOpen && (clock - lostAt < 2 || !phone.idle || A?.active)) held = { why: e.why, session: e.session, at: clock };
          else tell(phone, T.offlineNotice(e.why, e.session, f));
        }
        break;
      case 'offer': take(e.offer); driving = true; sh.cabby = true; break;
      case 'expired': case 'declined': if (offer?.id === e.offer.id) clear(); return settle();
      case 'phase':
        if (e.phase !== 'offer') clear();
        if (e.phase !== was) {
          was = e.phase;
          if (e.phase === 'toPickup') drop(phone, T.IDS.trip);
          if (e.phase === 'riding') drop(phone, T.IDS.rider);
        }
        if (e.phase !== 'offline') { driving = true; sh.cabby = true; }
        break;
      case 'receipt': drop(phone, T.IDS.rider); outcome(phone, T.receiptNotice(e.receipt, f)); rider = ''; break;
      case 'cancelled': {
        drop(phone, T.IDS.rider);
        const n = (lost = T.cancelNotice(e.why, rider || d.state().ride?.offer.rider.name));
        lostAt = clock; rider = '';
        queueMicrotask(() => { if (lost === n) { lost = null; outcome(phone, n); } });
        break;
      }
      case 'message': {
        const now = d.state().phase, text = e.text?.trim();
        if (text && now !== 'riding' && now !== 'dropoff') tell(phone, T.riderNotice(e.who || rider || 'Your rider', text, d.state().ride?.offer.rider));
        return;
      }
      default: { const never: never = e; void never; }
    }
    settle();
  };

  let booking: CabbyBooking | undefined, unbook = () => {}, phase: BookingPhase = 'idle', whole = 0, leg = '', driver = '', bound = '';
  const offBy = (b: BookingState) => {
    const at = b.car ?? b.pickup, me = at && phone.me?.();
    const m = at && me ? Math.hypot(at[0] - me[0], at[1] - me[1]) : 0;
    return m > 15 ? f.dist(m) : '';
  };
  const moved = (b: BookingState) => {
    const who = b.driver ? `${b.driver.name}|${b.driver.plate}` : '';
    if (b.phase === 'coming' && phase === 'coming' && driver && who && who !== driver) tell(phone, T.swappedNotice(b, driver.split('|')[0]));
    driver = who;
    if (b.quote) bound = b.quote.place.name; else if (b.phase === 'coming' || b.phase === 'choosing') bound = '';
    if (b.phase === 'idle' && !b.last) drop(phone, T.IDS.ended);
    if (b.phase === phase) return;
    if (b.phase === 'waiting' && (phase === 'coming' || phase === 'idle')) tell(phone, T.arrivedNotice(b, offBy(b)));
    else if (phase === 'waiting' || (phase === 'coming' && b.phase === 'idle')) drop(phone, T.IDS.booking);
    if (b.phase === 'idle' && (phase === 'riding' || phase === 'stopping') && bound && booking?.rate) tell(phone, T.endedNotice(b, bound, f));
    else if (phase === 'idle') drop(phone, T.IDS.ended);
    phase = b.phase;
  };
  const showBooking = (b: BookingState) => {
    moved(b);
    const at = b.quote?.place.at, now = `${b.phase}|${b.quote?.place.id ?? ''}|${at ? `${Math.round(at[0])},${Math.round(at[1])}` : ''}|${driver}`;
    if (now !== leg) { leg = now; whole = b.phase === 'riding' ? b.quote?.metres ?? 0 : 0; }
    if (b.metresLeft > whole) whole = b.metresLeft;
    if (bookSlot.set(T.bookingLive(b, whole, f))) sent = clock;
    sh.cabby = driving || bookSlot.on;
  };
  const watch = () => {
    const b = cabby.booking;
    if (b === booking) return;
    unbook(); booking = b; unbook = () => {};
    if (!b) { phase = 'idle'; bookSlot.set(null); return; }
    const first = b.state();
    phase = first.phase; driver = first.driver ? `${first.driver.name}|${first.driver.plate}` : '';
    unbook = b.subscribe(() => { moved(b.state()); settle(); });
    showBooking(b.state());
  };

  function flush() {
    next = clock + 1;
    release();
    watch();
    if (booking && (phase !== 'idle' || bookSlot.on)) showBooking(booking.state());
    if (driving || offer || driveSlot.on) { show(d.state()); keep(); }
    else sh.cabby = bookSlot.on;
  }

  const offs = [d.subscribe(onDrive)];
  if (ev) {
    offs.push(ev.on('phone:close', () => { if (offer) queueMicrotask(keep); }));
    offs.push(ev.on('phone:app', (e) => { if (offer && e.app === 'cabby') drop(phone, T.IDS.offer); }));
    offs.push(ev.on('phone:notice', (e) => {
      if (e.state !== 'hidden' || e.app !== 'cabby') return;
      if (e.id === T.IDS.offer) { if (offer && e.action !== undefined) answered = true; }
      else if ((e.id === T.IDS.rider || e.id === T.IDS.booking || e.id === T.IDS.ended) && phone.noticeState(e.id) === 'stored') phone.dismiss(e.id);
    }));
  }
  driving = true;
  flush();
  return {
    tick(dt) {
      clock += dt;
      if (clock >= next) { texts.step(clock - stepped); stepped = clock; flush(); }
    },
    stop() {
      for (const o of offs) o();
      unbook(); texts.stop();
      for (const id of [T.IDS.offer, T.IDS.trip, T.IDS.shift, T.IDS.rider, T.IDS.booking, T.IDS.ended]) drop(phone, id);
      driveSlot.set(null); bookSlot.set(null); lost = held = null;
      sh.cabby = false; offer = null;
    },
  };
}
