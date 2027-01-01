import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { PackActivity } from '../../packs.ts';
import type { Lot } from '../../packs/roadtrips/lot.ts';
import { PARKING, parkingTrip as original } from '../../packs/roadtrips/parking.ts';
import { clearAfter, isCompact } from '../../packs/roadtrips/trip.ts';
import type { Plan } from '../../plan.ts';
import { cardFor, keepCourse, standing, takeCourse } from '../../play-world/parking/course.ts';
import { rngFrom } from '../../sites.ts';
import { DRILLS, payFor, QUIRKS, type DrillId, type Quirk } from './drills.ts';
import { Drills, onDone, type Result } from './session.ts';

let forced: string | null = null, last: Result | null = null;
onDone((r) => { last = r; });
const page = (): Ctx | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { game?: { ctx?: Ctx } }).game?.ctx);

export function parse(q: string | null | undefined): { id: DrillId; quirk?: Quirk } | null {
  const [id, quirk] = (q ?? '').split(':');
  return DRILLS.includes(id as DrillId) && variantAllowed('roadtrips-parking', id) ? { id: id as DrillId, quirk: QUIRKS.includes(quirk as Quirk) ? (quirk as Quirk) : undefined } : null;
}

function expose() {
  if (typeof window === 'undefined') return;
  (window as unknown as { parkingDebug: unknown }).parkingDebug = {
    drills: DRILLS, quirks: QUIRKS,
    force(q: string | null) { forced = q; },
    get last() { return last; },
    get course() { return standing(page()); },
    start(q: string) {
      if (!parse(q)) throw new Error(`Unknown drill ${q}. Try ${DRILLS.join(', ')}`);
      const A = page()?.services.activities;
      if (!A) return;
      if (A.active) A.abandon();
      forced = q; last = null;
      A.start(PARKING, { travel: true });
      forced = null;
    },
  };
}

export function parkingTrip(lot: Lot, done: () => number): PackActivity {
  const base = original(lot, done);
  expose();
  let live: Ctx | undefined;
  const asked = () => parse(forced ?? (live ?? page())?.config?.params?.get('parking'));
  const enlist = (ctx: Ctx | undefined) => { if (ctx && ctx !== live && ctx.services?.questWorld) { live = ctx; keepCourse(ctx, lot, PARKING, (n) => cardFor(n, asked())); } };
  enlist(page());
  return {
    ...base,
    available(h) { enlist(h.ctx); return true; },
    description: `${base.description.replace(/ Nail each spot.*$/, '')} Choose safe spots or bold ones, dodge bad neighbours and run the valet rush. For gold: take some gold spots and park cleanly.`,
    plan(from, n, rng) {
      const old = base.plan(from, -1, rngFrom('drill'));
      if (!old?.vehicle || n < 0) return old;
      const want = asked(), up = standing(live ?? page()), had = up?.card;
      const card = want ? (had && had.drill.id === want.id && (!want.quirk || had.key.endsWith(`:${want.quirk}`)) ? had : cardFor(done(), want)) : had && !up!.beaten ? had : cardFor(done());
      const swap = !!had && !want && had.key !== card.key;
      const { drill } = card, seed = `run${rng()}`, at = old.vehicle.at;
      let trip: Drills | undefined;
      const plan: Plan = {
        reward: payFor(drill.id, drill.level),
        ...(swap ? { from: base.at } : {}),
        steps: [{
          type: 'custom', text: 'Pick a spot', at, radius: 10,
          script: {
            enter: () => trip?.enter(0),
            tick: (_s, dt) => { trip?.frame(dt); return !!trip?.advance; },
            hide: () => !!trip?.hidden,
            draw: (_s, fx) => trip?.draw(fx),
          },
        }],
        script: {
          police: false, fastTravel: false, traffic: 1, crowd: 1,
          begin(s) {
            clearAfter();
            const V = s.ctx.services.vehicles, own = s.car && isCompact(s.car.kind) && s.car.owner !== 'activities' ? s.car : null;
            if (s.car && (!own || drill.guests.length)) V.exit();
            const g = takeCourse(s.ctx, lot, card, s.sites);
            const car = drill.guests.length ? g.guests[0]?.v : own ?? g.loaner;
            if (!car) { s.fail('No car available here'); return; }
            if (!drill.guests.length) {
              V.setLocked?.(car, false);
              if (s.car !== car && !V.enter(car)) { s.fail('Could not get in the car'); return; }
            }
            trip = new Drills(s, car, lot, g, rngFrom(seed));
            if (own && car === own) trip.place(g.lay.start.at, g.lay.start.yaw);
            trip.start();
            if (s.live) trip.show();
          },
          end(_s, won) { if (trip) { trip.won.yes = won; if (won) trip.grounds.beaten = true; } trip = undefined; },
        },
      };
      return plan;
    },
  };
}
