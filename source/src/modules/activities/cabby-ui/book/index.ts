import type { XZ } from '../../../../core/data.ts';
import type { Child, Control, KeyHint, Page } from '../../../hud/phone-os/api.ts';
import type { BookingDriver, BookingPhase, BookingPlace, BookingQuote, BookingState, BookingTier, CabbyBooking } from '../../cabby-core/api.ts';
import { spoken } from '../../cabby-riders/places.ts';
import { legs, TIERS } from '../kit/index.ts';
import type { CabbyApp, Tab } from '../types.ts';
import { browsePage } from './browse.ts';
import { away, brief, cap, driverKey, eta, etaParts, firstName, isAt, lastKey, NEAR, OPTIONS, pickedPlace, pickTier, progress, Quotes, refusalLook, STAR_WORDS, suggest, tidyPlaces, tipChoices, tripsText, waypointName } from './logic.ts';
import { rideMap, type Mark, type RideMap } from './map.ts';
import { liveText, parts, SKIP } from './parts.ts';

const TIER_LIST: BookingTier[] = ['standard', 'comfort'];

type View = 'home' | 'refused' | 'after' | 'quote' | 'pickup' | 'aboard' | 'trip';
interface Picking { before: XZ | null; phase: BookingPhase; dest: string; at: number }
interface Memory { done: string; picking: Picking | null; leg: string; most: number; tier: BookingTier; swapped: string }
const memories = new WeakMap<CabbyBooking, Memory>();

const destKey = (s: BookingState) => (s.quote?.place ? `${s.quote.place.id}@${s.quote.place.at?.map(Math.round).join(',')}` : '');
const canChoose = (p: BookingPhase) => p === 'idle' || p === 'choosing' || p === 'riding';
const SELECT: KeyHint = { keys: 'Enter', label: 'Select' }, BACK: KeyHint = { keys: '⌫', label: 'Back' };
const MAP_HINT: KeyHint = { keys: 'R', pad: ['Y'], label: 'Map' };

export function bookTab({ app, cabby }: CabbyApp, b: CabbyBooking): Tab {
  const ui = app.ui, phone = app.phone, fmt = phone.fmt, P = parts(ui), { d } = P;
  let mem = memories.get(b);
  if (!mem) memories.set(b, (mem = { done: '', picking: null, leg: '', most: 0, tier: 'standard', swapped: '' }));
  const M = mem;

  const quotes = new Quotes((p, t) => b.quote(p, t));
  let map: RideMap | null = null, page: Page | null = null, browse: Page | null = null;
  let chosen: BookingPlace | null = null, chosenIn: BookingPhase = 'idle', chosenOver = '';
  let tier: BookingTier | null = null, failed = '';
  let stars = 0, tip = 0, rated = '';
  let shownView = '', shownSig = '', dirty = false, wait = 0, held = 0, seenDriver = '', ticks: ((s: BookingState) => void)[] = [];
  let keys: Partial<Record<Control, () => void>> = {};
  let places: BookingPlace[] | null = null, placesKey = '';

  const off = b.subscribe(() => { dirty = true; });
  app.onEnd(() => off?.());

  const cash = () => Math.floor(Number(app.ctx.state?.money) || 0);
  const here = (s = b.state()): XZ => ((s.phase === 'choosing' || s.phase === 'riding') && isAt(s.car) ? s.car : phone.me());
  const where = (at?: XZ) => {
    let street: string | undefined;
    try { const p = at ?? phone.me(); street = app.ctx.services.world?.streetName?.(p[0], p[1]); } catch {   }
    return street || phone.placeName(at) || 'Current location';
  };
  const tierName = (t: BookingTier) => TIERS[t]?.name ?? 'Cabby';

  const allPlaces = (s = b.state()) => {
    const w = app.ctx.state?.waypoint, k = `${s.phase}|${destKey(s)}|${isAt(w) ? w.map(Math.round).join(',') : ''}`;
    if (!places || k !== placesKey) {
      let raw: BookingPlace[] = [];
      try { raw = b.places() ?? []; } catch (e) { console.warn('[cabby] places', e); }
      places = tidyPlaces(raw, s.phase === 'riding' ? s.quote?.place : null);
      placesKey = k;
    }
    return places;
  };

  const wantsRating = (s: BookingState) => typeof b.rate === 'function' && !!s.last && M.done !== lastKey(s.last);

  const viewOf = (s: BookingState): View => {
    if (chosen && (s.phase !== chosenIn || (s.phase === 'riding' && destKey(s) !== chosenOver))) { chosen = null; failed = ''; }
    switch (s.phase) {
      case 'idle': return wantsRating(s) ? 'after' : s.refusal ? 'refused' : chosen ? 'quote' : 'home';
      case 'coming': case 'waiting': case 'boarding': return 'pickup';
      case 'choosing': return chosen ? 'quote' : 'aboard';
      case 'riding': return chosen ? 'quote' : 'trip';
      case 'stopping': return 'trip';
      default: { const never: never = s.phase; void never; return 'home'; }
    }
  };
  const sig = () => {
    const s = b.state(), v = viewOf(s);
    const extra = v === 'refused' ? s.refusal : (v === 'after' || s.phase === 'stopping') && s.last ? lastKey(s.last) : v === 'quote' ? `${chosen!.id}|${cash()}` : '';
    return `${v}|${s.phase}|${destKey(s)}|${s.quote?.fare ?? ''}|${driverKey(s.driver)}|${extra}`;
  };
  const refresh = () => { dirty = false; if (page?.visible) page.refresh(); };


  const quotesFor = (s: BookingState, p: BookingPlace): BookingQuote[] => {
    quotes.at(here(s), `${s.phase}|${destKey(s)}|${cash()}`, Number(app.ctx.time) || 0);
    if (s.phase === 'idle') return TIER_LIST.map((t) => { const q = quotes.get(p, t); return q && { ...q, tier: t }; }).filter((q): q is BookingQuote => !!q);
    const t: BookingTier = s.quote?.tier ?? 'standard';
    const q = quotes.get(p, t);
    return q ? [{ ...q, tier: q.tier ?? t }] : [];
  };

  const choose = (p: BookingPlace) => {
    const s = b.state();
    if (!canChoose(s.phase)) return;
    chosen = p; chosenIn = s.phase; chosenOver = destKey(s); failed = '';
    tier = pickTier(quotesFor(s, p), M.tier);
    if (browse) { const was = browse; browse = null; was.close(); }
    refresh();
  };
  const unchoose = () => { chosen = null; failed = ''; refresh(); };

  const book = () => {
    const s = b.state(), p = chosen;
    if (!p || !tier) return;
    const t = tier;
    let ok = false;
    try { ok = b.book(p, t); } catch (e) { console.warn('[cabby] book', e); }
    if (!ok) {
      quotes.clear(); places = null;
      failed = (s.phase === 'idle' && b.state().refusal) || 'We couldn’t confirm this ride. Try again or pick another spot.';
      tier = pickTier(quotesFor(b.state(), p), t);
      phone.sound('error');
      refresh();
      return;
    }
    if (s.phase === 'idle') M.tier = t;
    M.leg = ''; M.done = '';
    if (s.phase === 'idle') M.swapped = '';
    chosen = null; failed = ''; places = null; quotes.clear();
    phone.sound('success'); phone.haptic(0.3);
    if (s.phase === 'choosing') { app.leave(); return; }
    if (s.phase === 'riding') app.toast(`Now heading to ${spoken(p.name)}`, 'check');
    refresh();
  };

  const openBrowse = () => {
    const s = b.state();
    if (!canChoose(s.phase)) return;
    const phase = s.phase, over = destKey(s);
    places = null;
    browse = app.push(browsePage(app, P, {
      title: phase === 'riding' ? 'Edit trip' : 'Plan your ride', prompt: phase === 'riding' ? 'Choose a new destination' : 'Choose a destination',
      from: phase === 'idle' ? where() : 'Current location', here: here(s), places: allPlaces(s),
      pick: choose, onMap: pickOnMap, more: (q) => b.places(q), frame: () => { if (M.picking) settlePick(b.state()); },
      valid: () => { const n = b.state(); return n.phase === phase && (phase !== 'riding' || destKey(n) === over) && !(phase === 'idle' && n.refusal); },
    }));
  };

  const pickOnMap = () => {
    const s = b.state(), w = app.ctx.state?.waypoint;
    if (!canChoose(s.phase)) return;
    M.picking = { before: isAt(w) ? [w[0], w[1]] : null, phase: s.phase, dest: destKey(s), at: phone.played };
    phone.showMap();
  };

  const settlePick = (s: BookingState): boolean => {
    const k = M.picking;
    if (!k) return false;
    M.picking = null;
    if (phone.played - k.at > 300) return false;
    places = null;
    if (s.phase !== k.phase || destKey(s) !== k.dest) {
      if (s.phase === 'riding' && s.quote) { chosen = null; M.leg = ''; browse?.close(); browse = null; app.toast(`Now heading to ${spoken(s.quote.place.name)} · ${fmt.money(s.quote.fare)}`, 'check'); }
      return false;
    }
    const w = app.ctx.state?.waypoint;
    if (!isAt(w) || (k.before && away(w, k.before) < 1)) {
      if (!isAt(w) || k.phase === 'riding') app.toast('Set a waypoint on the map to ride there', 'info');
      return false;
    }
    let raw: BookingPlace[] = [];
    try { raw = b.places() ?? []; } catch {   }
    choose(pickedPlace(w, raw, waypointName(w, app.ctx.state.flags?.['hud.waypoint']) || phone.placeName(w)));
    return true;
  };

  const once = (f: () => void) => { if (held > 0) return; held = 1; f(); refresh(); };
  const leaveFor = (phase: BookingPhase, f: () => void) => {
    if (held > 0) return;
    held = 1;
    app.leave(() => { if (b.state().phase === phase) f(); });
  };

  const cancel = () => {
    const s = b.state(), who = cap(firstName(s.driver?.name));
    app.confirm({ title: 'Cancel your ride?', text: s.phase === 'waiting' ? `${who} is already waiting for you.` : `${who} is on the way to pick you up.`,
      action: 'Cancel ride', cancel: 'Keep my ride', destructive: true,
      run: () => { const n = b.state().phase; if (n === 'coming' || n === 'waiting') once(() => { b.cancel(); app.toast('Ride cancelled', 'close'); }); } });
  };
  const skip = () => leaveFor('riding', () => b.skip());
  const stopHere = () => {
    const s = b.state();
    app.confirm({ title: 'Stop here?', text: `You’ll pay ${fmt.money(s.stopFare)} for the distance so far.`, action: `Stop here · ${fmt.money(s.stopFare)}`, cancel: 'Keep riding',
      run: () => leaveFor('riding', () => b.stopHere()) });
  };
  const getOut = () => leaveFor('choosing', () => b.stopHere());

  const finish = (send: boolean) => {
    const s = b.state();
    if (!s.last) return;
    M.done = lastKey(s.last);
    if (!send || !stars) b.rate?.(0, 0);
    else {
      const paid = Math.min(tip, Math.max(0, cash()));
      b.rate?.(stars, paid);
      phone.sound(paid ? 'pay' : 'success');
      app.toast(paid ? `Thanks! ${fmt.money(paid)} tip sent to ${firstName(s.last.driver?.name)}` : 'Thanks for rating your ride', 'check');
    }
    stars = 0; tip = 0;
    refresh();
  };


  const live = (f: (s: BookingState) => string, cls = '') => { const t = liveText(ui, cls); ticks.push((s) => t.set(f(s))); return t.el; };
  const bar = (text: Child, on = false, label = '') => [d('cbb-top', d(''), d(`cbb-pill${on ? ' cbb-pill-on' : ''}`, d('cbb-pill-dot'), d('cbb-pill-sum', text)), d('cbb-side', label ? d('cbb-sidechip', label) : null))];
  const wallet = (on = false) => bar(fmt.money(cash()), on);
  const etaBadge = (s0: BookingState) => {
    const v = liveText(ui), u = liveText(ui);
    const set = (s: BookingState) => { const [a, c] = etaParts(s.secondsLeft); v.set(a); u.set(c); };
    set(s0); ticks.push(set);
    return P.badge(v.el, u.el);
  };
  const carOn = (s: BookingState, aboard = false) => (isAt(s.car) ? { at: s.car, aboard } : undefined);
  const search = (label = 'Where to?') => d('cbb-search',
    ui.tap(d('cbb-search-main', ui.glyph('search'), d('cbb-search-label', label)), openBrowse, { key: 'where', autofocus: true }),
    ui.tap(d('cbb-search-map', ui.glyph('map'), 'Map'), pickOnMap, { key: 'map', label: 'Pick on map' }));
  const suggestions = (s: BookingState, n: number): Child[] => {
    const at = here(s), all = allPlaces(s), few = suggest(all, at, n);
    if (!few.length) return [d('cbb-empty cbb-empty-tight', d('cbb-sub', 'No suggestions nearby. Pick a spot on the map.'))];
    return [d('cbb-list', ...few.map((p) => P.place(p, fmt.dist(away(p.at, at)), () => choose(p)))),
      all.length > few.length ? ui.tap(d('cbb-seeall', `See all ${all.length} places`, ui.glyph('chevron')), openBrowse, { key: 'all' }) : null];
  };

  interface Screen { top: Child[]; sheet: Child[]; hints?: KeyHint[] }


  const home = (s: BookingState, m: RideMap): Screen => {
    const at = phone.me();
    m.show({ key: 'home', marks: [{ at, kind: 'me', pulse: true, mine: true }], span: 340, follow: true });
    keys = { alt: openBrowse, alt2: pickOnMap };
    const hr = phone.hour(), hello = hr < 5 || hr >= 21 ? 'Heading out late?' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    return { top: wallet(), hints: [SELECT, { keys: 'E', pad: ['X'], label: 'All places' }, MAP_HINT, BACK],
      sheet: [d('cbb-hello', d('cbb-hello-t', hello), d('cbb-sub cbb-clip cbb-at', ui.glyph('nav-fill'), d('cbb-clip', where()))), search(), ...suggestions(s, 3)] };
  };

  const refused = (s: BookingState, m: RideMap): Screen => {
    const look = refusalLook(s.refusal);
    m.show({ key: 'refused', marks: [{ at: phone.me(), kind: 'me', mine: true }], span: 340, follow: true });
    let online = false;
    try { online = !!cabby.drive?.state().online; } catch {   }
    return { top: wallet(), sheet: [
      d('cbb-state', d(`cbb-state-icon cbb-tone-${look.tone}`, ui.glyph(look.glyph)), d('cbb-title', look.title), d('cbb-state-text', s.refusal)),
      online ? P.button('Go to Drive', () => { if (page) page.tab = 'drive'; }, { key: 'drive', glyph: 'steering', autofocus: true })
        : P.button('Got it', () => app.leave(), { key: 'ok', autofocus: true })] };
  };

  const option = (q: BookingQuote, s: BookingState, cheapest: BookingQuote | undefined) => {
    const o = OPTIONS[q.tier] ?? OPTIONS.standard, inCar = s.phase !== 'idle', on = q.tier === tier;
    const art = inCar && s.driver ? P.car(s.driver, 70) : P.art(o.kind, o.paint, 70);
    const when = inCar ? (s.driver ? [firstName(s.driver.name), s.driver.car].filter(Boolean).join(' · ') : `${eta(q.seconds)} trip`) : `${eta(q.pickupSeconds)} away`;
    const short = Math.ceil(q.fare - cash());
    const fast = !inCar && cheapest && q === cheapest && q.affordable;
    const el = d(`cbb-opt${on ? ' cbb-on' : ''}${q.affordable ? '' : ' cbb-opt-off'}`, art,
      d('cbb-grow', d('cbb-opt-name', tierName(q.tier)),
        d('cbb-opt-when', d('cbb-clip', inCar ? cap(when) : when), fast ? d('cbb-opt-tag', ui.glyph('bolt-fill'), 'Faster') : null),
        !q.affordable ? d('cbb-opt-short', ui.glyph('lock'), short > 0 ? `Need ${fmt.money(short)} more` : 'Not enough cash')
          : inCar ? null : d('cbb-opt-blurb', o.blurb)),
      d('cbb-opt-price', fmt.money(q.fare)));
    if (inCar) { el.classList.add('cbb-opt-fixed'); return el; }
    el.setAttribute('role', 'radio'); el.setAttribute('aria-checked', String(on));
    return ui.tap(el, () => {
      tier = q.tier; failed = ''; refresh();
      const go = page?.body.querySelector<HTMLElement>('[data-key="book"]');
      if (go) page!.focus(go);
    }, { key: `opt:${q.tier}`, disabled: !q.affordable });
  };

  const quote = (s: BookingState, m: RideMap): Screen => {
    const p = chosen!, from = here(s), qs = quotesFor(s, p), inCar = s.phase !== 'idle', change = s.phase === 'riding';
    tier = pickTier(qs, tier ?? M.tier);
    const q = qs.find((x) => x.tier === tier) ?? qs[0];
    m.show({ key: `quote|${p.id}|${p.at}|${!!q}`, route: q ? { from, to: p.at, way: () => b.path?.(p) } : undefined, car: inCar ? carOn(s, true) : undefined,
      marks: [...(inCar && isAt(s.car) ? [] : [{ at: from, kind: 'pickup' as const }]), { at: p.at, kind: 'dropoff', label: brief(spoken(p.name)) }] });
    keys = { back: unchoose, alt: openBrowse };
    const top = [P.round('arrow-left', 'Back', unchoose, 'back'),
      ui.tap(d('cbb-float cbb-dest', d('cbb-end-b'), d('cbb-clip cbb-grow', p.name), ui.glyph('edit')), openBrowse, { key: 'edit', label: `Change ${p.name}` })];
    const hints = [SELECT, { keys: 'E', pad: ['X'], label: 'Change' }, BACK];
    if (!q) {
      const near = away(from, p.at) < NEAR + 60;
      return { top, hints, sheet: [
        d('cbb-state', d('cbb-state-icon cbb-tone-gray', ui.glyph(near ? 'person' : 'road')), d('cbb-title', near ? 'That’s just around the corner' : 'No rides to this spot'),
          d('cbb-state-text', near ? `${p.name} is ${fmt.dist(away(from, p.at))} away. Walking is quicker.` : `Cabby can’t drop you at ${p.name} right now. Try a spot closer to a street.`)),
        P.button('Choose another place', openBrowse, { key: 'other', autofocus: true })] };
    }
    const fastest = qs.length > 1 && Math.abs(qs[0].pickupSeconds - qs[1].pickupSeconds) >= 30 ? [...qs].sort((a, c) => a.pickupSeconds - c.pickupSeconds)[0] : undefined;
    const label = change ? 'Update trip' : inCar ? 'Start ride' : `Confirm ${TIERS[q.tier]?.short ?? 'Cabby'}`;
    return { top, hints, sheet: [
      d('cbb-qhead', d('cbb-qtitle', change ? 'New destination' : inCar ? 'Ready to go?' : 'Choose a ride'), inCar ? null : d('cbb-qmeta', ui.glyph('route'), `${fmt.dist(q.metres)} · ${eta(q.seconds)}`)),
      inCar ? d('cbb-legs', legs(ui, [{ title: change ? 'Current location' : where(from), detail: change && s.quote ? `Instead of ${brief(spoken(s.quote.place.name), 30)}` : 'Pickup', kind: 'pickup' }, { title: p.name, detail: `${fmt.dist(q.metres)} · ${eta(q.seconds)}`, kind: 'dropoff' }])) : null,
      d('cbb-opts', ...qs.map((x) => option(x, s, fastest))),
      failed ? P.note('warning', failed, 'red') : !tier ? P.note('wallet', `You have ${fmt.money(cash())}. Earn a little more or try somewhere closer.`) : null,
      !tier ? null : d('cbb-pay', d('cbb-pay-icon', ui.glyph('cash')), d('cbb-grow cbb-strong', 'Cash'), d('cbb-sub', `${fmt.money(cash())} available`)),
      tier ? P.button(`${label} · ${fmt.money(q.fare)}`, book, { key: 'book', kind: 'brand', autofocus: true })
        : P.button('Choose another place', openBrowse, { key: 'other', autofocus: true })] };
  };

  const driverCard = (dr: BookingDriver) => d('cbb-card',
    d('cbb-card-top', P.duo(dr), d('cbb-card-car', P.plate(dr), d('cbb-card-model', dr.car))),
    d('cbb-card-who', d('cbb-strong cbb-clip', dr.name || 'Your driver'), d('cbb-sub', tripsText(dr.trips))));

  const pickup = (s: BookingState, m: RideMap): Screen => {
    const dr = s.driver, who = firstName(dr?.name), me = phone.me();
    const spot: XZ = s.phase !== 'coming' && isAt(s.car) ? s.car : isAt(s.pickup) ? s.pickup : me;
    const street = where(spot), walk = away(me, spot);
    const marks: Mark[] = [{ at: spot, kind: 'pickup', label: s.phase === 'coming' ? 'Pickup' : undefined, pulse: s.phase === 'waiting' }];
    const far = walk > 25 && s.phase !== 'boarding';
    if (far) marks.unshift({ at: me, kind: 'me', mine: true });
    m.show({ key: `${s.phase}|${driverKey(dr)}|${isAt(s.car)}`, marks, car: carOn(s), walk: far ? [me, spot] : undefined,
      route: s.phase === 'coming' && isAt(s.car) ? { from: s.car, to: spot, way: () => b.path?.() } : undefined, span: s.phase === 'coming' && isAt(s.car) ? undefined : far ? undefined : 260 });
    const trip = s.quote ? d('cbb-legs cbb-legs-box', legs(ui, [{ title: street, detail: far ? `${fmt.dist(walk)} walk` : 'Pickup', kind: 'pickup' }, { title: s.quote.place.name, detail: eta(s.quote.seconds), kind: 'dropoff' }])) : null;
    const card = dr ? driverCard(dr) : d('cbb-finding', P.busy(), d('cbb-sub', 'Matching you with a nearby driver…'));
    const stop = P.button('Cancel', cancel, { kind: 'danger', key: 'cancel', label: 'Cancel ride' });
    const top = bar(s.quote ? fmt.money(s.quote.fare) : fmt.money(cash()), true, s.quote ? TIERS[s.quote.tier]?.short : '');
    const swapped = s.phase === 'coming' && M.swapped && M.swapped === driverKey(dr);
    if (s.phase === 'boarding') return { top, sheet: [P.head('Hopping in…', s.quote ? `Next stop: ${s.quote.place.name}` : 'Buckle up, then tell your driver where to go'), P.busy(), card] };
    keys = { alt: cancel };
    const hints = [SELECT, { keys: 'E', pad: ['X'], label: 'Cancel ride' }, BACK];
    if (s.phase === 'waiting') return { top, hints, sheet: [
      P.head('Your ride is here', `${cap(who)} is waiting on ${street}`, P.badge(ui.glyph('check'), null, 'cbb-badge-go')),
      card, trip,
      d('cbb-row cbb-row-lead', stop, P.button(far ? 'Walk to car' : 'Head to car', () => app.leave(), { key: 'go', kind: 'brand', glyph: 'chevron-down', autofocus: true }))] };
    return { top, hints, sheet: [
      P.head(dr ? `${cap(who)} is on the way` : 'Finding your ride',
        dr ? live((n) => (n.metresLeft > 0 ? `${fmt.dist(n.metresLeft)} from your pickup` : `Heading to ${street}`)) : 'This only takes a moment', dr ? etaBadge(s) : null),
      swapped ? P.note('refresh', 'Your first driver got held up, so we sent another.', 'blue') : null,
      card, trip,
      d('cbb-row cbb-row-lead', stop, P.button('Put phone away', () => app.leave(), { key: 'go', glyph: 'chevron-down', autofocus: true }))] };
  };

  const aboard = (s: BookingState, m: RideMap): Screen => {
    const dr = s.driver;
    m.show({ key: `aboard|${driverKey(dr)}`, marks: isAt(s.car) ? [] : [{ at: phone.me(), kind: 'me', pulse: true }], car: carOn(s, true), span: 340 });
    keys = { alt: openBrowse, alt2: pickOnMap };
    return { top: wallet(true), hints: [SELECT, { keys: 'E', pad: ['X'], label: 'All places' }, MAP_HINT, BACK], sheet: [
      dr ? d('cbb-ask', P.portrait(dr, 44), d('cbb-bubble', d('cbb-ask-who', dr.name || 'Your driver', P.stars(dr)), d('cbb-ask-t', 'Where can I take you?')))
        : P.head('Where to?', 'Tell your driver where you’re headed'),
      search('Where to?'), ...suggestions(s, 3),
      P.button(s.stopFare > 0 ? `Get out · ${fmt.money(s.stopFare)}` : 'Get out', getOut, { kind: 'gray', key: 'out', glyph: 'door', small: true })] };
  };

  const trip = (s: BookingState, m: RideMap): Screen => {
    const q = s.quote, dr = s.driver, to = q?.place, at: XZ = isAt(s.car) ? s.car : phone.me(), stopping = s.phase === 'stopping';
    const leg = `${destKey(s)}|${driverKey(dr)}`;
    if (M.leg !== leg) { M.leg = leg; M.most = 0; }
    const share = (n: BookingState) => { M.most = Math.max(M.most, n.metresLeft || 0); return progress(n.metresLeft || 0, q?.metres ?? 0, M.most); };
    if (stopping) m.show({ key: `end|${leg}`, marks: [], car: carOn(s, true) ?? { at, aboard: true }, span: 260 });
    else if (to && isAt(to.at)) m.show({ key: `trip|${leg}`, route: { from: at, to: to.at, way: () => b.path?.() }, car: carOn(s, true) ?? { at, aboard: true }, marks: [{ at: to.at, kind: 'dropoff', label: brief(spoken(to.name)) }] });
    else m.show({ key: `trip|${leg}`, marks: [], car: carOn(s, true) ?? { at, aboard: true }, span: 420, follow: true });
    if (stopping) {
      const end = s.last && (!dr || driverKey(s.last.driver) === driverKey(dr)) ? s.last : null, who2 = end?.driver ?? dr, fare = end ? end.fare : s.stopFare;
      const there = !!to && isAt(to.at) && (end ? end.place === to.name && end.fare >= (q?.fare ?? Infinity) : away(at, to.at) < 120);
      const name = end?.place || (there ? to!.name : '');
      return { top: bar(fare > 0 ? fmt.money(fare) : fmt.money(cash()), true), sheet: [
        P.head(there ? 'You’ve arrived' : end || !to ? 'Hopping out…' : 'Pulling over…', name ? `${name}. Don’t forget your things.` : 'Don’t forget your things.', there ? P.badge(ui.glyph('check'), null, 'cbb-badge-go') : null),
        P.busy(),
        fare > 0 ? d('cbb-pay', d('cbb-pay-icon', ui.glyph('cash')), d('cbb-grow cbb-strong', 'Fare'), d('cbb-strong', fmt.money(fare))) : null,
        who2 ? P.driverLine(who2) : null] };
    }
    const top = bar(q ? fmt.money(q.fare) : fmt.money(cash()), true, q ? TIERS[q.tier]?.short : '');
    const track = d('cbb-track', d('cbb-track-fill'), d('cbb-track-b'), d('cbb-track-car'));
    let was = -1;
    ticks.push((n) => { const v = Math.round(share(n) * 500) / 500; if (v !== was) { was = v; track.style.setProperty('--v', String(v)); } });
    keys = { alt: openBrowse };
    return { top, hints: [SELECT, { keys: 'E', pad: ['X'], label: 'Change destination' }, BACK], sheet: [
      d('cbb-triphead',
        d('cbb-etaline', d('cbb-eta', live((n) => (n.secondsLeft < 8 && n.metresLeft < 40 ? 'Arriving' : eta(n.secondsLeft)))), d('cbb-etadist', live((n) => (n.metresLeft > 0 ? fmt.dist(n.metresLeft) : '')))),
        d('cbb-tripto cbb-clamp', to ? `To ${to.name}` : s.summary || 'Enjoy the ride'),
        track),
      dr ? P.driverLine(dr) : null,
      P.button(q ? `Skip ride · ${fmt.money(q.fare)}` : 'Skip ride', skip, { key: 'skip', glyph: SKIP, autofocus: true }),
      d('cbb-row',
        ui.tap(d('cbb-tile', ui.glyph('stop'), d('cbb-grow', d('cbb-tile-t', 'Stop here'), d('cbb-tile-s', live((n) => `Pay ${fmt.money(n.stopFare)}`)))), stopHere, { key: 'stop' }),
        ui.tap(d('cbb-tile', ui.glyph('route'), d('cbb-grow', d('cbb-tile-t', 'Change'), d('cbb-tile-s', 'Destination'))), openBrowse, { key: 'change', label: 'Change destination' }))] };
  };

  const after = (s: BookingState, m: RideMap): Screen => {
    const last = s.last!, dr = last.driver, who = firstName(dr?.name), k = lastKey(last);
    if (rated !== k) { rated = k; stars = 0; tip = 0; }
    m.show({ key: `after|${k}`, marks: [{ at: phone.me(), kind: 'me', pulse: true }], span: 420 });
    const money = cash();
    if (tip > money) tip = 0;
    const rate = (n: number) => { stars = Math.max(1, Math.min(5, n)); refresh(); };
    const row = d('cbb-stars', ...[1, 2, 3, 4, 5].map((n) => ui.tap(d(`cbb-star${n <= stars ? ' cbb-on' : ''}`, ui.glyph('star-fill')), () => rate(n), { key: `star:${n}`, label: `${n} ${n === 1 ? 'star' : 'stars'}`, autofocus: n === 5 })));
    row.setAttribute('role', 'radiogroup');
    const tips = tipChoices(last.fare);
    return { top: wallet(), hints: [SELECT, BACK], sheet: [
      d('cbb-after',
        dr ? P.portrait(dr, 64) : d('cbb-state-icon cbb-tone-green', ui.glyph('check')),
        d('cbb-title', 'How was your ride?'),
        d('cbb-sub', `${cap(who)} · ${last.place}`)),
      d('cbb-ratebox', row, d(`cbb-rateword${stars ? ' cbb-on' : ''}`, STAR_WORDS[stars])),
      d('cbb-tipbox',
        d('cbb-tiphead', d('cbb-strong cbb-grow', `Add a tip for ${who}`), d('cbb-sub', `Fare ${fmt.money(last.fare)}`)),
        d('cbb-tips', ...tips.map((t) => ui.tap(d(`cbb-tip${t === tip ? ' cbb-on' : ''}`, fmt.money(t)), () => { tip = tip === t ? 0 : t; if (tip && !stars) stars = 5; refresh(); }, { key: `tip:${t}`, disabled: t > money, label: `Tip ${fmt.money(t)}` })))),
      d('cbb-row cbb-row-lead', P.button('Not now', () => finish(false), { kind: 'gray', key: 'later' }),
        P.button(tip ? `Submit · ${fmt.money(tip)} tip` : 'Submit', () => finish(true), { key: 'submit', kind: 'brand', disabled: !stars }))] };
  };

  const SCREENS: Record<View, (s: BookingState, m: RideMap) => Screen> = { home, refused, after, quote, pickup, aboard, trip };

  return {
    id: 'ride', label: 'Ride', glyph: 'car', map: true,
    badge: () => { const s = b.state(); return s.phase === 'waiting' || s.phase === 'choosing' || (s.phase === 'idle' && wantsRating(s)) ? 1 : 0; },
    live: sig,
    build(p) {
      page = p; dirty = false;
      map ??= rideMap(app);
      if (shownSig && sig() !== shownSig) held = 0;
      const s = b.state();
      if (s.phase === 'coming') {
        const k = driverKey(s.driver);
        if (seenDriver && k && k !== seenDriver) M.swapped = k;
        seenDriver = k;
      } else { seenDriver = ''; M.swapped = ''; }
      if (s.phase !== 'idle' && s.phase !== 'stopping') M.done = '';
      const v = viewOf(s);
      shownSig = sig();
      ticks = []; keys = {};
      const sc = SCREENS[v](s, map);
      for (const t of ticks) t(s);
      p.setHints(sc.hints);
      const id = `${v}|${v === 'quote' ? chosen?.id : v === 'pickup' || v === 'trip' ? s.phase : ''}`;
      const was = shownView, fresh = id !== shownView;
      shownView = id;
      const el = map.build({ top: sc.top, sheet: sc.sheet, cls: `cbb cbb-v-${v}${fresh && was && !app.ctx.config?.capture ? ' cbb-enter' : ''}` });
      if (fresh) queueMicrotask(() => {
        if (!el.isConnected) return;
        const sheet = el.querySelector<HTMLElement>('[data-scroll]');
        if (sheet) sheet.scrollTop = 0;
        const f = el.querySelector<HTMLElement>('[data-autofocus]') ?? sheet?.querySelector<HTMLElement>('[data-tap]:not(.ph-off)');
        if (f) p.focus(f);
      });
      return el;
    },
    frame(dt) {
      if (held > 0) held -= dt;
      if (M.picking && settlePick(b.state())) return;
      if (dirty) { dirty = false; if (sig() !== shownSig) { refresh(); return; } }
      map?.tick(dt);
      if ((wait -= dt) > 0) return;
      wait = 0.2;
      if (!ticks.length) return;
      const s = b.state();
      if (sig() !== shownSig) { refresh(); return; }
      if (s.car) map?.move(s.car);
      for (const t of ticks) t(s);
    },
    control(c) {
      if (!c) return;
      if (c === 'zoomIn' || c === 'zoomOut') { map?.zoom(c === 'zoomIn' ? 1 : -1); return true; }
      const f = keys[c];
      if (!f) return;
      phone.sound(c === 'back' ? 'back' : 'tap');
      f();
      return true;
    },
    onShow(p) { page = p; browse = null; places = null; },
    onHide(p) { queueMicrotask(() => { if (p.tab !== 'ride') shownView = ''; }); },
  };
}
