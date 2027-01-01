import type { XZ } from '../../../core/data.ts';
import type { GameEvents } from '../../../core/types.ts';
import '../../audio/api.ts';
import '../../police/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { CabbyCar, CabbyDrive, CabbyEvent, CabbyService, DriverProfile, DrivePhase, DriveState, Earnings, Hotspot, LiveRide, Receipt, RideOffer } from '../cabby-core/api.ts';
import { addEarnings, CABBY_COLOR, noEarnings, type CabbyDeps, type Judge, type Standing, type Verdict } from '../cabby-core/parts.ts';
import { keepOffer } from '../cabby-core/gender.ts';
import { Signal } from '../cabby-core/store.ts';
import { dist } from '../graph.ts';
import type { PackHost, Session } from '../packs.ts';
import type { Activity, Plan } from '../plan.ts';
import { allowed, calm, calmCast, calmOffer, chased as hunted, policeMatters } from '../peaceful-cabby/index.ts';
import { keepOwn } from '../peaceful-cabby/booked.ts';
import { savedCar } from '../peaceful-cabby/car.ts';
import { cabbyJobs, calmTaxi } from '../peaceful-cabby/taxi.ts';
import { linkLoop, unannounced, unexcused } from './loop.ts';
import { openMenu } from './menu.ts';
import { DEBUT, Offers, type Draft } from './offers.ts';
import { loreDue, medalOf, rideRep, shiftShare } from './renown.ts';
import { ABOUT, money, named, offerDetail, offerPrompt, receiptLine, rides, summary } from './words.ts';

export interface Cabby { service: CabbyService; update(dt: number): void; open(): void }

const FIRST: [number, number] = [2, 4], LATER: [number, number] = [4, 9];
const CARD_PATIENCE = 15;
const RECEIPT_FOR = 8, AWAY_FOR = 90, NOBODY_FOR = 5, HELD_FOR = 60;
const CARS_FRESH = 500, ROUTE_FRESH = 1.5;

const BROKEN = 'Cabby hit a snag. Try again in a moment';
const DIED = 'You wiped out', BUSTED = 'You got busted', CHASED = 'The police are after you', BUSY = 'You started another activity';

interface Run {
  draft: Draft;
  job: Activity;
  car: Vehicle;
  judge: Judge;
  live: LiveRide;
  plan: Plan;
  session?: Session;
  verdict?: Verdict;
  seconds: number;
  away: number;
  cut?: { why: string; offline: boolean };
  aboard: boolean;
  why?: string;
  over: boolean;
}

const warn = (e: unknown) => console.warn('[cabby]', e);
function quiet<T>(fn: () => T, or: T): T { try { return fn(); } catch (e) { warn(e); return or; } }
const hush = (fn: () => unknown) => { try { fn(); } catch (e) { warn(e); } };

export function createCabby(h: PackHost, d: CabbyDeps): Cabby {
  const ctx = h.ctx, S = ctx.services, A = S.activities;
  const sig = new Signal<CabbyEvent>(), rng = ctx.rng('cabby'), offers = new Offers(d, rng), loop = linkLoop(h);
  const jobs = cabbyJobs(ctx, h.activities.filter((a) => a.kind === 'taxi' && !a.pack));
  const mine = new Set<string>(jobs.map((a) => a.id));

  let phase: DrivePhase = 'offline', draft: Draft | null = null, run: Run | null = null, receipt: Receipt | null = null;
  let session: Earnings = noEarnings(), stopping = false;
  let wait = 0, held = 0, away = 0, fresh = true, misses = 0;
  let pending: Run | null = null;
  let unprompt: (() => void) | null = null;
  let restored = false, heldAt = -Infinity;
  let lastJob: Activity | undefined;

  const between = ([a, b]: [number, number]) => a + rng() * (b - a);
  const tell = (text: string, secs = 3.5) => { if (!service.presents && allowed(text)) hush(() => h.hud.toast(text, secs)); };
  const emit = (e: CabbyEvent) => { if ((e.type === 'offer' && !calmOffer(e.offer)) || (e.type === 'message' && !allowed(e.text))) return; sig.emit(e); };
  const go = (p: DrivePhase) => { if (phase === p) return; phase = p; emit({ type: 'phase', phase: p }); };
  const changed = () => emit({ type: 'phase', phase });
  const standing = (): Standing => { const r = h.reputation; return d.ledger.standing(r?.level ?? 1, r?.payBonus ?? 0, h.eco.has('tips')); };
  const inCar = () => { const v = h.car; return !!v && v === d.cars.vehicle(); };

  let cars: CabbyCar[] = [], chosen: CabbyCar | null = null, refusal = '', carsAt = -Infinity;
  let spots: Hotspot[] = [], spotsAt = -1;
  const stale = () => { carsAt = -Infinity; };

  const look = () => {
    cars = d.cars.list();
    chosen = d.cars.chosen();
    if (!restored && cars.length) {
      restored = true;
      const id = d.ledger.car;
      if (id && chosen?.id !== id && !chosen?.driving && (!chosen || savedCar(chosen.id)) && cars.some((c) => c.id === id) && d.cars.choose(id)) { cars = d.cars.list(); chosen = d.cars.chosen(); }
    }
  };
  const remember = (c: CabbyCar | null) => { if (c && savedCar(c.id) && d.ledger.car !== c.id) hush(() => d.ledger.setCar(c.id)); };

  const down = () => !!S.player?.dead || (ctx.state?.health ?? 100) <= 0;
  const chased = () => hunted(S.police?.level);
  const booked = () => quiet(() => { const b = A.cabbyBooking; return !!b && b.state().phase !== 'idle'; }, false);

  const whyNot = (): string => {
    if (!jobs.length) return 'Cabby isn’t available here';
    if (ctx.time - heldAt < HELD_FOR) return 'Wait until the police let you go';
    if (chased()) return 'Lose the police first';
    if (down()) return 'You can’t drive right now';
    if (h.active) return 'Finish the current activity first';
    if (S.transit?.riding) return 'Get off the bus first';
    if (booked()) return 'Finish your booked ride first';
    if (!chosen) return cars.length ? 'Choose a car first' : 'You need a car of your own';
    return chosen.blocked ?? '';
  };
  const refresh = () => { carsAt = performance.now(); look(); refusal = phase === 'offline' ? whyNot() : ''; };
  const hotspots = () => {
    const at = Math.floor(h.hour * 2);
    if (at !== spotsAt) { spotsAt = at; spots = quiet(() => d.routes.hotspots(h.hour), []); }
    return spots;
  };

  const fetch = (): Vehicle | null => {
    const ok = d.cars.bring();
    stale();
    return ok ? d.cars.vehicle() : null;
  };

  const unfit = (v: Vehicle | null): string => {
    if (!v) return '';
    const vs = S.vehicles;
    if (vs?.all && !vs.all.includes(v)) return 'Your car is gone';
    if (v.health <= 0) return 'Your car is wrecked';
    const st = quiet(() => vs?.status?.(v), undefined);
    return st && !st.drivable ? (st.condition === 'flooded' ? 'Your car is flooded' : 'Your car is wrecked') : '';
  };

  const dropOffer = () => { draft = null; unprompt?.(); unprompt = null; };

  const online = (p: DrivePhase) => {
    session = noEarnings(); stopping = false; fresh = true; misses = 0; away = 0; receipt = null;
    remember(chosen); stale(); hush(() => loop.hold());
    phase = p;
    emit({ type: 'online' });
    changed();
  };

  const offline = (why?: string) => {
    if (phase === 'offline') return;
    dropOffer(); stopping = false; run = null; pending = null; away = 0; stale();
    hush(() => loop.release());
    go('offline');
    emit({ type: 'offline', session, ...(why ? { why } : {}) });
    const sum = session.rides ? ` · ${money(session.total)} from ${rides(session.rides)}` : '';
    tell(why ? `Cabby offline: ${why}${sum}` : `Cabby offline${sum}`, 4);
  };

  const toCar = (guide: boolean) => {
    dropOffer(); away = 0; stale();
    go('toCar');
    if (guide) hush(() => d.cars.guide());
  };

  const search = () => {
    dropOffer(); away = 0; held = 0;
    const dead = unfit(d.cars.vehicle());
    if (dead) { offline(dead); return; }
    if (!inCar()) { toCar(false); return; }
    wait = between(fresh ? FIRST : LATER);
    go('searching');
  };

  const make = (car: CabbyCar, v: Vehicle): Draft | null => {
    hush(() => offers.seed(() => d.ledger.profile([], d.pricing.status).history));
    const from: XZ = [v.position.x, v.position.z];
    return offers.make(car, standing(), from, v.yaw, h.hour, h.eco.num(DEBUT));
  };

  const prompt = (o: RideOffer) => {
    if (service.presents || unprompt) return;
    unprompt = ctx.interactions.add({ label: offerPrompt(o), at: null, priority: 5, enabled: () => draft?.offer === o && !service.presents, run: () => { drive.accept(o.id); } });
  };

  const offerNext = () => {
    refresh();
    const v = d.cars.vehicle();
    if (!chosen || !v) { offline('Your car isn’t available'); return; }
    if (chosen.blocked) { offline(chosen.blocked); return; }
    const dead = unfit(v);
    if (dead) { offline(dead); return; }
    const made = make(chosen, v), next = made && calmOffer(made.offer) ? made : null;
    if (!next) {
      wait = NOBODY_FOR;
      if (misses++ === 1) tell('No riders nearby. Try driving somewhere busier');
      return;
    }
    misses = 0; fresh = false; receipt = null; draft = next;
    go('offer');
    emit({ type: 'offer', offer: next.offer });
    if (draft !== next) return;
    hush(() => S.audio?.play('message', { volume: 0.8 }));
    if (!service.presents) { prompt(next.offer); tell(`New Cabby request: ${offerDetail(next.offer)}`, 4); }
  };

  const pass = (type: 'declined' | 'expired') => {
    if (!draft) return;
    const o = draft.offer;
    dropOffer();
    hush(() => d.ledger.offered(false));
    emit({ type, offer: o });
    if (phase === 'offer') search();
  };

  const prepare = (dr: Draft, job: Activity, car: Vehicle): Run => {
    const o = dr.offer, judge = d.judge(o, standing());
    dr.cast = calmCast(keepOffer(o, dr.cast));
    keepOwn(ctx, car);
    const live: LiveRide = { offer: o, metresLeft: o.pickupMetres, secondsLeft: o.pickupSeconds, progress: 0, quality: judge.quality ?? 1, stars: judge.stars ?? 5, gauges: judge.gauges ?? [], viaDone: false };
    const r: Run = { draft: dr, job, car, judge, live, plan: { steps: [], reward: 0 }, seconds: 0, away: 0, aboard: false, over: false };
    const plan = d.planRide({
      offer: o, cast: dr.cast, car, judge, routes: d.routes, passengers: d.passengers, live,
      phase: (p) => { if (run !== r) return; if (p === 'riding' || p === 'dropoff') r.aboard = true; go(p); },
      said: (text) => {
        if (run !== r || !text || !allowed(text)) return;
        live.said = text;
        if (phase === 'toPickup') emit({ type: 'message', who: o.rider.name, text });
      },
      done: (v, s) => {
        if (r.over || r.verdict) return;
        r.verdict = v; r.session ??= s;
        hush(() => credit(r, v, s));
      },
      ended: (_ok, why) => { if (why) r.why = why; },
    });
    if (!plan?.steps?.length) throw new Error('ride without steps');
    delete plan.vehicle;
    const sc = plan.script ?? {}, begin = sc.begin, end = sc.end;
    plan.script = Object.assign(sc, {
      retry: false,
      begin(s: Session) { r.session = s; begin?.call(sc, s); },
      end(s: Session, ok: boolean) {
        r.session = s;
        try { end?.call(sc, s, ok); } finally { guard(() => settle(r, ok), undefined); }
      },
    });
    r.plan = plan;
    return r;
  };

  const credit = (r: Run, v: Verdict, s: Session) => {
    const rides = Math.max(0, standing().rides || 0), tried = h.eco.num('tried.taxi');
    s.rep = rideRep(shiftShare(r.draft.offer, r.live.viaDone), medalOf(v, s), { rides, fresh: !tried, known: loop.knownKinds() });
    loop.finishing(r.plan, () => receipt, loreDue(rides));
  };

  const begin = (r: Run) => {
    dropOffer(); receipt = null; fresh = false; away = 0; stopping = false;
    run = r; lastJob = r.job; route = null;
    go('toPickup');
  };

  const bill = (r: Run): Receipt => {
    const { offer: o, cast } = r.draft, v = r.verdict ?? r.judge.verdict();
    const secs = r.session?.elapsed || r.seconds;
    return { id: o.id, rider: o.rider.name, gender: o.rider.gender, role: o.rider.role, seed: o.rider.seed, tier: o.tier, from: o.pickup.name, to: o.dropoff.name, metres: o.tripMetres, seconds: secs,
      fare: v.fare, tip: v.tip, bonus: v.bonus, total: v.total, stars: v.stars, review: calm(cast.lines.review?.[v.stars >= 5 && !(o.via && !r.live.viaDone) ? 0 : v.stars >= 3 ? 1 : 2] ?? '', 'Good ride.'), badges: [...(v.badges ?? [])], hour: h.hour };
  };

  const interruption = (r: Run): string => {
    if (r.cut) return r.cut.offline ? r.cut.why : '';
    const e = loop.ending();
    if (e?.how === 'down') return e.why || DIED;
    if (down()) return DIED;
    if (chased()) return CHASED;
    if (!e && loop.known) return BUSY;
    return '';
  };

  const settle = (r: Run, ok: boolean) => {
    if (r.over) return;
    r.over = true;
    if (run !== r) return;
    run = null; route = null; stale();
    if (ok) {
      const b = bill(r);
      receipt = b;
      addEarnings(session, b);
      hush(() => d.ledger.record(b));
      if (r.draft.debut && h.eco.num(DEBUT) === r.draft.debut) hush(() => h.eco.set(DEBUT, undefined));
      if (!stopping) { wait = RECEIPT_FOR; go('receipt'); }
      emit({ type: 'receipt', receipt: b });
      if (!loop.known) tell(receiptLine(b), 5);
      if (stopping) offline();
      return;
    }
    const stop = interruption(r);
    if (stop) {
      if (stop === BUSY && r.aboard) hush(() => d.ledger.cancelled());
      emit({ type: 'cancelled', why: stop }); offline(stop); return;
    }
    const reason = r.cut?.why || r.why || loop.ending()?.why || 'Ride cancelled';
    hush(() => d.ledger.cancelled());
    emit({ type: 'cancelled', why: reason });
    if (stopping) offline(); else search();
  };

  const cut = (r: Run, why: string, off: boolean) => {
    r.cut = { why, offline: off };
    try { if (h.active?.id === r.job.id) A.abandon(); } finally { settle(r, false); }
  };
  const interrupt = (why: string) => {
    if (phase === 'offline') return;
    if (run) cut(run, why, true);
    offline(why);
  };

  const jobFor = (): Activity => {
    if (lastJob) return lastJob;
    const here = h.here;
    return jobs.reduce((a, b) => (dist(b.at, here) < dist(a.at, here) ? b : a));
  };

  const startHere = (job: Activity): Plan | null => {
    const refuse = (why: string) => {
      hush(() => h.eco.cue('error'));
      tell(why);
      if (service.presents && service.opener && phase === 'offline' && whyNot()) hush(() => service.opener!('drive'));
      return null;
    };
    look();
    if (ctx.time - heldAt < HELD_FOR) return refuse('Wait until the police let you go');
    if (booked()) return refuse('Finish your booked ride first');
    if (!chosen || chosen.blocked) {
      const other = cars.find((c) => !c.blocked);
      if (!other || !d.cars.choose(other.id)) return refuse(chosen?.blocked ?? 'You need a car of your own to drive with Cabby');
      look();
    }
    if (!chosen) return null;
    if (chosen.callFee > 0) {
      if (run) return refuse('Finish this ride first');
      offline(); stale();
      unexcused(h.hud);
      queueMicrotask(() => open('drive'));
      return null;
    }
    const v = fetch();
    if (!v) return refuse(`Your ${named(chosen)} can’t be brought here right now`);
    const dead = unfit(v);
    if (dead) return refuse(dead);
    const dr = (draft && calmOffer(draft.offer) ? draft : null) ?? make(chosen, v);
    if (!dr) return null;
    const r = prepare(dr, job, v);
    if (run) { if (run.aboard) hush(() => d.ledger.cancelled()); run.over = true; run = null; }
    if (phase === 'offline') { run = r; online('toPickup'); }
    begin(r);
    if (h.car !== v) hush(() => d.cars.guide());
    return r.plan;
  };

  for (const a of jobs) {
    const old = a.plan, best = / Best: \w+ medal\.$/.exec(a.description ?? '')?.[0] ?? '';
    a.name = 'Cabby'; a.description = ABOUT + best; a.color = CABBY_COLOR; a.timed = false;
    a.plan = (from, k, r) => {
      if (k < 0) return calmTaxi(old.call(a, from, k, r));
      if (pending) { const p = pending; pending = null; begin(p); return p.plan; }
      return guard(() => startHere(a), null);
    };
  }

  function recover(e: unknown) {
    warn(e);
    const r = run;
    pending = null;
    if (r) {
      r.over = true; run = null;
      hush(() => { if (h.active?.id === r.job.id) A.abandon(); });
    }
    hush(() => offline(BROKEN));
    if (phase !== 'offline') { phase = 'offline'; draft = null; stopping = false; }
  }
  function guard<T>(fn: () => T, or: T): T { try { return fn(); } catch (e) { recover(e); return or; } }

  const on = <K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void) => ctx.events?.on(name, (e) => guard(() => fn(e), undefined));
  on('player:died', () => interrupt(DIED));
  on('police:busted', () => { if (!policeMatters()) return; heldAt = ctx.time; stale(); interrupt(BUSTED); });
  on('police:released', () => { heldAt = -Infinity; stale(); });
  on('police:level', (e) => { stale(); if (hunted(e.level)) interrupt(CHASED); });
  on('activity:start', (e) => { stale(); if (!mine.has(e.activity.id) || !run) interrupt(BUSY); });
  on('activity:end', (e) => {
    stale();
    if (run && e.activity.id === run.job.id) {
      if (!e.success && (e.cause === 'swapped' || e.cause === 'down')) run.cut = { why: e.cause === 'down' ? DIED : BUSY, offline: true };
      settle(run, e.success);
    }
  });
  on('vehicle:enter', stale);
  on('vehicle:wrecked', (e) => { stale(); if (phase !== 'offline' && !run && phase !== 'receipt' && e.vehicle === d.cars.vehicle()) offline('Your car is wrecked'); });
  on('vehicle:exit', stale);

  let route: { key: string; at: number; path: XZ[] } | null = null;
  const routeOf = (asked?: RideOffer): XZ[] => {
    const o = asked ?? run?.live.offer ?? draft?.offer;
    if (!o) {
      const v = phase === 'toCar' ? d.cars.vehicle() : null;
      if (!v) return [];
      if (route && route.key === 'walk' && ctx.time - route.at < ROUTE_FRESH) return route.path;
      const to: XZ = [v.position.x, v.position.z], way = quiet(() => ctx.services.world?.route(h.here, to, 'walk') ?? [], [] as XZ[]);
      route = { key: 'walk', at: ctx.time, path: [h.here, ...way, to] };
      return route.path;
    }
    const own = !!run && run.live.offer.id === o.id, leg = own ? phase : 'offer';
    if (leg === 'dropoff') return [];
    const key = `${o.id}:${leg}:${own && run!.live.viaDone}`;
    if (route && route.key === key && ctx.time - route.at < ROUTE_FRESH) return route.path;
    const here = h.here, via = o.via && !(own && run!.live.viaDone) ? [o.via.stop.at] : [];
    const stops: XZ[] = leg === 'riding' ? [here, ...via, o.dropoff.at] : leg === 'boarding' ? [o.pickup.at, ...via, o.dropoff.at]
      : own ? [here, o.pickup.at] : [here, o.pickup.at, ...via, o.dropoff.at];
    const path: XZ[] = [];
    for (let i = 1; i < stops.length; i++) path.push(...d.routes.path(stops[i - 1], stops[i]));
    route = { key, at: ctx.time, path };
    return path;
  };

  const state = (): DriveState => {
    if (performance.now() - carsAt > CARS_FRESH) hush(refresh);
    const offer = draft?.offer ?? null, ride = run?.live ?? null;
    return { phase, online: phase !== 'offline', refusal: phase === 'offline' ? refusal : '', cars, car: chosen, offer, ride, receipt, session, stopping,
      hotspots: hotspots(), summary: summary(phase, chosen, offer, ride, receipt, session, stopping) };
  };
  const blank = (): DriverProfile => ({ rating: 5, acceptance: 1, streak: 0, status: '', tiers: [], lifetime: noEarnings(), legacy: 0, history: [], compliments: [] });

  const drive: CabbyDrive = {
    state: () => { try { return state(); } catch (e) { warn(e); return { phase, online: phase !== 'offline', refusal: '', cars: [], car: null, offer: null, ride: null, receipt: null, session, stopping, hotspots: [], summary: 'Cabby' }; } },
    profile: () => {
      try { if (performance.now() - carsAt > CARS_FRESH) refresh(); return d.ledger.profile(d.pricing.tiers(chosen, standing()), (rating, n) => d.pricing.status(rating, n)); }
      catch (e) { warn(e); return blank(); }
    },
    subscribe: (fn) => sig.on(fn),
    goOnline: () => guard(() => {
      if (phase !== 'offline') {
        if (!stopping) return false;
        stopping = false; changed();
        return true;
      }
      refresh();
      if (refusal) return false;
      const v = fetch();
      if (!v || unfit(v)) return false;
      const name = named(chosen);
      if (h.car === v) { wait = between(FIRST); online('searching'); tell('Cabby online. Finding rides…'); }
      else { online('toCar'); hush(() => d.cars.guide()); tell(`Cabby online. Get in your ${name} to take rides`); }
      return true;
    }, false),
    goOffline: () => guard(() => {
      if (run) { if (!stopping) { stopping = true; changed(); tell('Going offline after this ride'); } }
      else offline();
    }, undefined),
    chooseCar: (id) => guard(() => {
      if (run) return false;
      look();
      if (chosen?.id === id) { remember(chosen); return true; }
      if (!d.cars.choose(id)) return false;
      restored = true;
      refresh(); remember(chosen);
      if (phase !== 'offline' && chosen?.blocked) offline(chosen.blocked);
      else if (phase !== 'offline') {
        const v = fetch();
        if (phase !== 'receipt') { if (v && h.car === v) search(); else toCar(!!v); }
      }
      changed();
      return true;
    }, false),
    callCar: () => guard(() => {
      if (run || h.active) return false;
      look();
      if (!chosen || chosen.blocked) return false;
      const v = fetch();
      if (!v) return false;
      if (h.car !== v) hush(() => d.cars.guide());
      if (phase === 'toCar') away = 0;
      changed();
      return true;
    }, false),
    accept: (id) => guard(() => {
      if (phase !== 'offer' || !draft || draft.offer.id !== id) return false;
      const v = d.cars.vehicle();
      const dead = unfit(v);
      if (dead) { offline(dead); return false; }
      if (!calmOffer(draft.offer)) { dropOffer(); search(); wait = 0; return false; }
      if (!v || h.car !== v) { toCar(false); return false; }
      if (h.active) { interrupt(BUSY); return false; }
      const r = prepare(draft, jobFor(), v);
      pending = r;
      try { unannounced(h.hud, () => h.start(r.job.id)); } finally { pending = null; }
      if (run !== r) {
        if (!r.over) { r.over = true; if (phase === 'offer') search(); }
        return false;
      }
      hush(() => d.ledger.offered(true));
      return true;
    }, false),
    decline: (id) => guard(() => { if (draft?.offer.id === id) pass('declined'); }, undefined),
    cancelRide: () => guard(() => { if (run) cut(run, 'Ride cancelled', false); }, undefined),
    dismissReceipt: () => guard(() => {
      if (!receipt) return;
      receipt = null;
      hush(() => loop.clear());
      if (phase === 'receipt') search(); else changed();
    }, undefined),
    findDealer: () => quiet(() => d.cars.findDealer(), false),
    route: (o) => quiet(() => routeOf(o), []),
  };

  const service: CabbyService = { drive, get booking() { return A.cabbyBooking; } };

  let check = 0, inspect = 0;
  const tick = (dt: number) => {
    if (down()) { interrupt(DIED); return; }
    if (chased()) { interrupt(CHASED); return; }
    if (run) {
      const r = run;
      if (h.active?.id !== r.job.id) {
        if (h.active) r.cut = { why: BUSY, offline: true };
        settle(r, false);
        return;
      }
      r.seconds += dt;
      const v = h.car;
      r.away = phase === 'dropoff' || (v && (v === r.car || v === d.cars.vehicle())) ? 0 : r.away + dt;
      if (r.away > AWAY_FOR) cut(r, 'You left your car', true);
      return;
    }
    if (h.active) { interrupt(BUSY); return; }
    if ((check -= dt) <= 0) { check = 1; if (booked()) { interrupt('You booked a ride'); return; } }
    loop.hold();
    if (phase !== 'receipt' && (inspect -= dt) <= 0) {
      inspect = 0.25;
      const dead = unfit(d.cars.vehicle());
      if (dead) { offline(dead); return; }
    }
    switch (phase) {
      case 'toCar':
        if (inCar()) search();
        else if ((away += dt) > AWAY_FOR) offline('You were away from your car too long');
        return;
      case 'searching':
        if (!inCar()) { toCar(false); return; }
        if ((wait -= dt) > 0) return;
        if (held < CARD_PATIENCE && loop.celebrating()) { held += dt; return; }
        held = 0;
        offerNext();
        return;
      case 'offer':
        if (!draft) { search(); return; }
        if (!inCar()) { toCar(false); return; }
        if (service.presents) { if (unprompt) { unprompt(); unprompt = null; } } else prompt(draft.offer);
        if ((draft.offer.expires -= dt) <= 0) { draft.offer.expires = 0; pass('expired'); }
        return;
      case 'receipt':
        if ((wait -= dt) <= 0) search();
        return;
      default:
        search();
    }
  };

  function open(tab?: 'drive') {
    stale();
    if (service.opener) {
      try { if (tab) service.opener(tab); else service.opener(); return; } catch (e) { warn(e); }
    }
    hush(() => openMenu(h.hud, service));
  }

  return {
    service,
    update(dt) {
      if (phase === 'offline' || !(dt > 0)) return;
      try { tick(dt); } catch (e) { recover(e); }
    },
    open: () => open(),
  };
}
