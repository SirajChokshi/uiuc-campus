import { paradeFights } from '../../../peaceful-missions/jobs/parade.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { GOLD, kind, MARSHAL, type Float, type Host, type Place, type PlaceKind, type Rail } from '../api.ts';
import { Patience, ramp } from '../../../play-patience/patience.ts';
import { placeAt } from '../places.ts';
import { CREW_SAYS, speak } from '../temper.ts';
import { kerbSpots, onRoute, wayBetween } from '../route.ts';
import { ahead, alive, any, cap, fan, follow, order, reversed, saved, skip, tap, timed, tries, turnOff } from './common.ts';

const CREW = 'Float crew';

const WHY: Record<'snack' | 'lost' | 'showoff', Partial<Record<PlaceKind, string>> & { any: string }> = {
  snack: {
    any: 'The crew of %F smelled snacks near %!',
    food: '%F is making a snack run to %!', shops: '%F ducked out for supplies at %!',
    greek: '%F heard there’s a cookout at %!', get dorm() { return paradeFights() ? '%F is raiding the vending machines at %!' : '%F is emptying the vending machines at %!'; },
  },
  lost: {
    any: '%F took a wrong turn toward %!',
    engineering: '%F trusted a homemade GPS near %. It recalculated wrong!',
    library: '%F is navigating by a 1974 map from %!',
    quad: '%F thought the shortcut went through %!',
    class: '%F followed a tour group toward %!',
  },
  showoff: {
    any: '%F went to show off near %!',
    sports: '%F is doing a victory lap past %!', arts: '%F wants an encore outside %!',
    greek: '%F is cruising past % to impress their rivals!', dorm: '%F went to wake up their friends at %!',
  },
};
type Wander = keyof typeof WHY;
const WANDER: Record<Wander, PlaceKind[]> = { snack: ['food', 'shops', 'greek'], lost: ['engineering', 'library', 'quad', 'class', 'street'], showoff: ['sports', 'arts', 'greek', 'dorm'] };
const fill = (t: string, f: Float, p: Place) => cap(t.replace('%F', f.name).replace('%', p.name));

function wanderer(h: Host, j: number) {
  const line = h.floats.filter((f) => !f.away);
  return line.length > 1 ? line.find((f) => f.s < j + 14) : undefined;
}

class Homeward {
  h: Host; r: Rail; t = 0; close = 0; top: number;
  constructor(h: Host, r: Rail, top = 11) { this.h = h; this.r = r; this.top = top; }
  tick(dt: number) {
    const { h, r } = this, d = dist(h.here, r.at), q = ahead(h, r);
    this.t += dt;
    if (d < 50) this.close += dt;
    r.cruise = d > 70 ? 0 : q.gap > 0 && q.off < 8 ? clamp(Math.abs(h.sh.ride.speed) + (q.gap - 16) * 0.5, 5, this.top + 2) : this.top;
    return r.path.length - r.s < 20 || h.path.project(r.at).d < 12 || (this.t > 16 && d < 50);
  }
  get share() { return this.t ? this.close / this.t : 1; }
  get left() { return clamp(this.r.s / Math.max(1, this.r.path.length - 16)); }
  get hint() { return dist(this.h.here, this.r.at) > 70 ? 'The float is waiting for you. Go back!' : 'Stay close and lead the float back to the parade'; }
  get goal() { return this.r.path.sample(this.r.path.length).at; }
  pilot() { return follow(this.h, this.r, 14, 16); }
  private nerves = new Patience({ fuse: 0.7 }); private bumped = -9;
  takes(force: number, o?: Vehicle) {
    if (o !== this.r.v) return false;
    if (this.h.age - this.bumped < 2) return true;
    this.bumped = this.h.age;
    const q = this.nerves.note(ramp(force, 3, 16, 4, 40), this.h.age, 1, 90);
    this.h.mood(-ramp(force, 8, 20, 0, 0.08));
    if (q.mood !== 'easy' || force > 6) this.h.sh.chat?.(CREW, speak(CREW_SAYS, q.mood), 0);
    return true;
  }
}

export const stray = kind<{ way: Path; stop: number }>({
  id: 'stray', variants: ['snack', 'lost', 'showoff'], lead: 22, limit: 95, pairs: false, weight: 1.2,
  plan(p) {
    const t = turnOff(p, 190);
    const v = t && order(p, WANDER, t.place.kind)[0];
    if (!t || !v) return null;
    const way = v === 'showoff' ? t.way : kit.trim(t.way, 0, Math.min(t.way.length, v === 'snack' ? 120 : 150)), end = way.sample(way.length).at;
    return { s: t.s + 12, at: end, place: placeAt(p.roads.sites, end, WANDER[v], 110), variant: v, seconds: v === 'snack' ? 24 : 28, data: { way, stop: t.s } };
  },
  make(h, spot) {
    const v = spot.variant as Wander, { way, stop: j } = spot.data, sh = h.sh, name = spot.place.name;
    let f: Float | undefined, r: Rail | null = null, home: Homeward | null = null;
    let noticed = 0, snacking = false, bite = 0, honked = -9, caught = 0, toots = 0;
    const fans: (Figure | null)[] = [];
    const d = () => (r ? dist(h.here, r.at) : 999);
    const out = () => !!r && r.s > (v === 'snack' ? 35 : 55);
    const deadline = mix(42, 36, h.hard);

    const turnBack = () => {
      if (!f || !r || home) return;
      caught = h.age; h.cheer(f); sh.sound('checkpoint', 0.7);
      if (v === 'snack') { h.rejoin(f); h.done(saved(timed(h.age, 16, 40, 0.6), 'Back in line!', 'Snacks can wait', [CREW, 'Fine. But we’re stopping for fries later.'])); return; }
      const back = wayBetween(h.roads.sites, r.at, h.on(j + 15).at) ?? reversed(kit.trim(way, 0, Math.max(10, r.s)));
      r.follow(back); home = new Homeward(h, r);
      sh.cheerUp('Got their attention!', 'Lead them home');
      sh.say(CREW, v === 'lost' ? 'Oh! This isn’t the route? Lead the way!' : 'Okay, okay, show’s over. We’ll follow you.');
    };
    const notice = (n: number) => { noticed = Math.min(1, noticed + n); if (noticed >= 1) turnBack(); };

    return {
      prepare() {
        if (v === 'lost') return;
        const end = v === 'snack' ? way.length : way.length * 0.6, c = way.sample(end).at;
        kerbSpots(h.roads.sites, way, end, v === 'snack' ? 2 : sh.low ? 4 : 7).forEach((p, i) => {
          const g = fan(h, p, c, i);
          if (g && v === 'snack') g.play('wave');
          fans.push(g);
        });
      },
      begin() {
        f = wanderer(h, j);
        r = f ? h.borrow(f, way) : null;
        if (!r || !f) return;
        r.cruise = v === 'showoff' ? 11 : 10; h.pace(0.5); h.excused(true);
        sh.alarm(v === 'snack' ? 'Snack detour!' : v === 'lost' ? 'Wrong turn!' : 'Show-offs!', name, 'notify');
        sh.say(MARSHAL, fill(WHY[v][spot.place.kind] ?? WHY[v].any, f, spot.place));
        if (v === 'snack') h.later(4, () => { if (!snacking) sh.chat(CREW, 'Five minutes! We’ll bring enough for everyone!', -1); });
      },
      tick(dt) {
        if (!r || !f) { skip(h); return; }
        if (home) {
          if (home.tick(dt)) {
            h.rejoin(f);
            const s = clamp(0.55 * timed(caught, 20, 40, 0.3) + 0.45 * home.share + 0.1, 0.5, 1);
            h.done(saved(s, 'Float brought home!', v === 'lost' ? `Rescued from ${name}` : 'The encore is over', [MARSHAL, v === 'lost' ? 'Somebody buy that crew a compass.' : 'Save some sparkle for the finale!']));
          } else if (home.t > 45) { h.rejoin(f); h.done(saved(0.5, 'They found their way', 'Eventually', [CREW, 'We made it back! Mostly by luck.'])); }
          return;
        }
        if (v === 'snack') {
          if (snacking) {
            r.cruise = 10;
            if (r.s > way.length - 6) {
              if (d() < 35) { if (bite === 0) sh.sound('eat', 0.8); bite += dt / 3; }
              if (bite >= 1) {
                h.cheer(f); h.rejoin(f);
                h.done({ ...saved(timed(h.age, 28, 50, 0.7), 'Snacks for everyone!', `Treats from ${name}`, [MARSHAL, 'Unscheduled. Delicious. I saw nothing.']), spirit: 0.2 });
                return;
              }
            }
          }
        } else {
          const q = ahead(h, r);
          if (out()) {
            if (q.gap > 4 && q.gap < 25 && q.off < 5) notice(dt / 1.2);
            else if (d() < 24) notice(dt / (v === 'lost' ? 5 : 9));
          }
          if (v === 'showoff') {
            r.cruise = d() > 60 ? 7 : mix(10, 12, h.hard);
            if (r.s > way.length * 0.6 - 10 && r.s < way.length * 0.6 + 10) for (const g of alive(h, fans)) if (g.anim === 'idle') g.play('cheer');
          }
        }
        if (!home && (h.age > deadline || (v === 'showoff' && r.done))) {
          h.done({ score: 0.15, title: 'The float dawdled off', note: `Lost near ${name}`, say: [MARSHAL, 'They’ll catch up. Probably with a souvenir.'] });
        }
      },
      goal: () => (!f ? 'Check on the floats' : home ? `Lead ${f.name} back to the parade` : snacking ? `Escort ${f.name} to ${name}` : v === 'snack' ? `${cap(f.name)} wants snacks at ${name}` : `${paradeFights() ? 'Catch' : 'Catch up with'} ${f.name} near ${name}`),
      hint() {
        if (home) return home.hint;
        if (v === 'snack') return snacking ? (bite > 0 ? 'Wait while they grab the snacks' : 'Stay with them for a spirit boost') : 'Catch up: [E] lets them snack for spirit, [H] sends them back now';
        if (v === 'lost') return 'Pull alongside or honk [H] to get their attention';
        return 'Cut them off to stop them fast, or honk [H] from close by';
      },
      target: () => (home ? home.goal : r?.at),
      paint() {
        if (!r) return;
        if (home) { sh.beacon(home, home.goal, 6, GOOD, 'check'); sh.cue(r, r.at, GOLD, 'intro'); return; }
        sh.beacon(r, r.at, 6, snacking ? GOLD : WARN, v === 'snack' ? 'food' : v === 'lost' ? 'compass' : 'intro');
        if (v === 'snack') sh.cue(spot, spot.at, GOLD, 'food');
      },
      bar: () => (home ? { label: 'Way home', value: home.left, color: GOOD } : v === 'snack' ? (snacking ? { label: 'Grabbing snacks', value: bite, color: GOLD } : undefined) : { label: v === 'lost' ? 'Getting their attention' : 'Reining them in', value: noticed, color: COOL }),
      act() {
        if (v !== 'snack' || home || snacking || !out() || d() > 35) return undefined;
        return { label: 'Allow a snack stop', run: () => { snacking = true; sh.cheerUp('Snack stop approved', 'Escort them there'); sh.say(CREW, 'You’re the best escort ever!'); } };
      },
      honk() {
        if (home || !out() || d() > 40 || h.age - honked < 1) return false;
        honked = h.age;
        if (v === 'snack') { turnBack(); return true; }
        if (++toots === 1) sh.chat(CREW, v === 'lost' ? 'Was that honk for us?' : 'Honk louder, we can’t hear you over the cheering!');
        notice(v === 'lost' ? 0.34 : 0.22);
        return true;
      },
      crashed: (force, o) => !!home?.takes(force, o),
      pilot() {
        if (!r) return {};
        if (home) return home.pilot();
        return follow(h, r, 13, 20, v === 'snack' ? tap(h, 'KeyE', !snacking && out() && d() < 30) : tap(h, 'KeyH', out() && d() < 35));
      },
    };
  },
});


type Late = 'overslept' | 'tuneup' | 'photos';
const LATE: Record<Late, PlaceKind[]> = { overslept: ['dorm', 'greek', 'library'], tuneup: ['engineering', 'arts', 'class'], photos: ['quad', 'sports', 'food', 'shops', 'street'] };
const LATE_TEXT: Record<Late, { alarm: string; why: string; act: string; icon: Icon; woke: string; done: string }> = {
  overslept: { alarm: 'Overslept!', why: 'The crew of %F overslept by %. Go wake them!', act: 'Wake the crew', icon: 'moon', woke: 'We’re up! We’re up! Is it Tuesday?', done: 'Better late than never' },
  tuneup: { alarm: 'Last-minute repairs!', why: '%F is still being patched up by %. Fetch them!', act: 'Hurry the repairs', icon: 'wrench', woke: 'Duct tape applied. Let’s roll!', done: 'Held together by tape and hope' },
  photos: { alarm: 'Photo stop!', why: '%F stopped for selfies at %. They’re missing the parade!', act: 'Wrap up the photos', icon: 'photo', woke: 'One more! …Fine, we’re coming.', done: 'Cameras down, wheels rolling' },
};

export const late = kind<{ home: Path; s: number }>({
  id: 'late', variants: ['overslept', 'tuneup', 'photos'], lead: 90, limit: 100, pairs: false, weight: 1.6,
  plan(p) {
    const asked = order(p, LATE, 'street')[0];
    if (!asked) return null;
    for (const s of tries(p).slice(0, 3)) {
      const st = p.aside(s, 90, 170, p.variant ? LATE[asked] : undefined);
      if (!st) continue;
      const v = order(p, LATE, st.place.kind)[0];
      const join = clamp(s - 60, 20, p.path.length - 40);
      if (!p.roads.sites.graph('car').route(st.center, p.on(join).at)) continue;
      const home = wayBetween(p.roads.sites, st.center, p.on(join).at);
      if (!home || home.length < 60 || home.length > 260) continue;
      return { s, at: st.center, place: st.place, variant: v, seconds: Math.round(14 + home.length / 9), data: { home, s: join } };
    }
    return null;
  },
  make(h, spot) {
    const v = spot.variant as Late, T = LATE_TEXT[v], sh = h.sh, way = spot.data.home;
    let f: Float | null = null, home: Homeward | null = null, ready = 0, last = -9, caught = 0, rush = false;
    const crew: (Figure | null)[] = [];
    const need = v === 'overslept' ? 3 : 2;
    const d = () => (f ? dist(h.here, f.at) : 999);
    const go = (quick: boolean) => {
      if (!f || home) return;
      rush = quick; caught = h.age;
      for (const g of alive(h, crew)) g.play('cheer');
      h.cheer(f); sh.sound('engine_start', 0.8, f.v.position);
      const r = h.borrow(f, way);
      if (!r) { h.rejoin(f); h.done(saved(0.9, 'Late float fetched!', T.done, [CREW, T.woke])); return; }
      home = new Homeward(h, r, quick ? 13 : 10.5);
      sh.cheerUp(quick ? 'Flooring it!' : 'They’re rolling!', 'Lead them to the parade');
      sh.say(CREW, quick ? 'Hold on to the glitter!' : T.woke);
    };
    const nudge = () => {
      if (h.age - last < 0.5) return;
      last = h.age; ready++;
      sh.sound(v === 'photos' ? 'shutter' : v === 'tuneup' ? 'impact_metal' : 'whistle', 0.6, f!.v.position);
      for (const g of alive(h, crew)) g.act(v === 'overslept' ? 'startle' : 'nod');
    };
    const close = () => !!f && !home && d() < 28;
    return {
      prepare() {
        const q = onRoute(way, 0);
        f = h.stray(q.at, q.yaw);
        if (!f) return;
        if (h.floats.some((q) => q !== f && q.name === f!.name)) f.name = 'the latecomers’ float';
        f.v.indicator = 'hazard';
        kerbSpots(h.roads.sites, way, 6, 3).forEach((p, i) => {
          const g = fan(h, p, q.at, i);
          g?.play(v === 'overslept' ? 'sit_ground' : v === 'tuneup' ? 'hands_on_hips' : 'film', 'idle');
          crew.push(g);
        });
      },
      begin() {
        if (!f) return;
        h.pace(0.5); h.excused(true);
        sh.alarm(T.alarm, spot.place.name, 'notify');
        sh.say(MARSHAL, fill(T.why, f, spot.place));
      },
      tick(dt) {
        if (!f) { skip(h); return; }
        if (home) {
          f.v.indicator = null;
          if (home.tick(dt) || home.t > 50) {
            h.rejoin(f);
            const s = clamp(0.5 * timed(caught, 20, 45, 0.3) + 0.5 * home.share + 0.1 - (rush ? 0.1 : 0), 0.5, 1);
            h.done({ ...saved(home.t > 50 ? 0.5 : s, 'Late float delivered!', T.done, [MARSHAL, any(['One more float! Now that’s a parade.', v === 'overslept' ? 'Welcome aboard, sleepyheads!' : 'Fashionably late. I’ll allow it.'], h.rng)]), spirit: rush ? 0.08 : 0.16 });
          }
        } else if (h.age > mix(45, 40, h.hard)) h.done({ score: 0.1, title: 'They missed the start', note: `Left waiting at ${spot.place.name}`, say: [MARSHAL, 'They say they’ll catch the tail end.'] });
      },
      goal: () => (!f ? 'Check the lineup' : home ? `Lead ${f.name} to the parade` : `Fetch ${f.name} from ${spot.place.name}`),
      hint: () => (home ? home.hint : !close() ? 'Drive over to the late float' : ready < need ? `[E] ${T.act} · ${ready}/${need}` : '[E] lead them gently for spirit · [H] rush them there'),
      target: () => (home ? home.goal : f?.at),
      paint() {
        if (!f) return;
        if (home) { sh.beacon(home, home.goal, 6, GOOD, 'check'); sh.cue(f, f.at, GOLD, 'intro'); } else sh.beacon(f, f.at, 7, WARN, T.icon);
      },
      bar: () => (home ? { label: 'Way to the parade', value: home.left, color: GOOD } : close() || ready ? { label: T.act, value: ready / need, text: `${ready}/${need}`, color: GOLD } : undefined),
      act: () => (!close() ? undefined : ready < need ? { label: T.act, run: nudge } : { label: 'Lead them gently', run: () => go(false) }),
      honk() {
        if (!close()) return false;
        if (ready < need) nudge(); else go(true);
        return true;
      },
      crashed: (force, o) => !!home?.takes(force, o),
      pilot() {
        if (!f) return {};
        if (home) return home.pilot();
        return h.drive(f.at, { keep: 14, cruise: 18, keys: tap(h, 'KeyE', d() < 24) });
      },
    };
  },
});
