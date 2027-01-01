import { guardKind } from '../../peaceful-encounters/guard.ts';
import { allowedVariants, variantAllowed } from '../../peaceful-encounters/rules.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { KEPT, partWith, unburied } from '../../play-fix/encounters/fixes.ts';
import { groundAt } from './stage.ts';
import { closeIn, footway, haltAt } from '../../play-speed/roadside.ts';
import { dist, type Path } from '../../graph.ts';
import type { GaugePanel, Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { fresh, Mouth } from './banter.ts';
import { fillPronouns } from '../../../characters/api.ts';
import { arrows, buzz, draft, grade, handoff, leash, look, names, one, startSpot, step, stroll, toward, type Env, type Kind } from './common.ts';
import { perform, tension } from './extras.ts';
import { add, between, clamp, destination, footRoute, footSpot, fwd, keepOff, reachable, runOut, smooth, standable, walkable, wander, yawAt } from './layout.ts';
import { Flair, WOW } from './mayhem.ts';
import { leftBehind, lostThing } from './props.ts';
import { collect, thin } from '../../play-world/encounters/scene.ts';


const LEFT = [
  { what: 'lunch bag', look: 'lunch', call: 'Hey! Somebody abandoned their lunch!', ask: (f: string) => `${f} left lunch. There’s a pickle in there {he}’s been saving since Monday!`, muse: 'Why does my stomach feel betrayed?', end: 'My pickle! You saved my entire afternoon!' },
  { what: 'project poster', look: 'tube', call: 'The poster! The poster’s still here!', ask: (f: string) => `${f} presents in five minutes and the poster’s right here. I can’t run in clogs.`, muse: 'Nailed the rehearsal. Nothing can go wrong.', end: 'My poster! I was about to present with jazz hands!' },
  { what: 'gym bag', look: 'duffel', call: 'Oh no, not the gym bag again!', ask: (f: string) => `${f} forgot the gym bag. Hold it at arm’s length.`, muse: 'Leg day! Feeling suspiciously light...', end: 'My bag! Fourth time this week. Please don’t smell it.' },
  { what: 'stack of books', look: 'books', call: 'Books left behind! This is not a drill!', ask: (f: string) => `${f} has an open-book quiz. Guess what’s missing.`, muse: 'Open-book quiz. Easiest day of my life.', end: 'My books! You just saved my semester!' },
] as const;

const REPLIES = ['Jeez! You don’t have to yell!', 'Huh? Is that for me?', 'Oh no. Did I forget something?'];
const NUDGES = ['{He} never looks back. Ever.', 'Hustle! Call out once you’re close!', 'Use your pep-band voice!'];
const LEFT_BYES = ['{He}’ll survive. Probably.', 'Well, I’ll mail it to {him}.'];

export const headStartPace = (head: number, left: number, speed: number) => (speed * left) / (Math.max(1, left + head));
const need = (bike: boolean) => (bike ? 8 : 4.7);
const earshot = (bike: boolean) => (bike ? 30 : 20);

interface Relay { at: XZ; path: Path; head: number; who: string; pal: string; bike: boolean; thing: (typeof LEFT)[number] }

export const relay: Kind<Relay> = {
  id: 'relay', kind: 'parcel_favor', name: 'Left behind', description: 'Someone forgot something and has already set off. Bring it to them before they head inside.',
  color: '#ff9f1c', icon: 'delivery', reward: kit.wage(35),
  weight: ({ mode, hour }) => (mode === 'car' ? 0 : (hour > 7 && hour < 22 ? 1 : 0.3) * (mode === 'bike' ? 1.8 : 1)),
  layout(e) {
    if (e.mode === 'car' || !variantAllowed('relay', e.mode === 'bike' ? 'bike' : 'foot')) return null;
    const bike = e.mode === 'bike', g = e.sites.graph('bike'), at = bike ? startSpot(e, g, 30, 50) : startSpot(e, g, 20, 34);
    if (!at) return null;
    const least = bike ? (e.big ? 220 : 160) : e.big ? 120 : 90, dir = toward(e.at, at);
    let path: Path | null = null;
    const out = (turn: number) => () => runOut(g, at, { len: bike ? 340 : 200, min: least, dir: fwd(kit.yawTo(e.at, at) + turn), rng: e.rng, wiggle: 0.3, strict: turn !== 0, away: e.at });
    for (const make of [() => wander(g, at, dir, bike ? 3 : 2, bike ? 120 : 105, e.rng), out(0), out(e.rng() < 0.5 ? 1.4 : -1.4)]) {
      const raw = make();
      if (!raw) continue;
      const p = smooth(keepOff(e.sites, walkable(e.sites, raw), at), 3, 1);
      if (p.length >= least && dist(p.sample(p.length).at, at) >= p.length * 0.55) { path = p; break; }
    }
    if (!path) return null;
    const L = path.length;
    const head = L * (bike ? 0.48 : 0.3);
    const [who, pal] = names(e.rng, 2);
    const things = allowedVariants('relay', LEFT, (t) => t.look, (t) => t.what);
    return things.length ? { at, path, head, who, pal, bike, thing: fresh(things, e.rng) } : null;
  },
  world: { spots: (l) => [l.at], route: (l) => l.path, walkIn: () => 3.4, short: 18, suits: (l, hidden) => [-30, -20, -10, 0, 10, 20, 30].some((k) => l.head - 12 + k >= 10 && hidden(l.path.sample(l.head - 12 + k).at)) },
  draft: (l) => draft(kit.wage(35), [`Catch ${l.pal}`, l.path.sample(l.head).at]),

  stage(l, st, e) {
    if (!variantAllowed('relay', l.thing.look) || !variantAllowed('relay', l.bike ? 'bike' : 'foot')) return null;
    const { who, pal, path, thing, bike } = l, rng = e.rng;
    const giver = st.person(who, l.at, kit.yawTo(l.at, e.at), look(rng, 'student', { role: 'student' }, who), 'wave');
    giver.face = () => st.host.here;
    const item = st.prop(leftBehind(thing.look), add(l.at, fwd(giver.yaw + 1.3), 0.8), rng() * 6);
    const from = l.head - 12;
    const friend = st.person(pal, path.sample(from).at, yawAt(path, from), look(rng, 'casual', { backpack: false, role: 'friend' }, pal));
    friend.follow(path, 1.2, from, haltAt(e.sites, path, l.head + 6, from));
    return {
      at: () => giver.pos, label: `Return ${pal}’s ${thing.what}`, radius: bike ? 10 : 6, notice: bike ? 65 : 42, life: 35,
      call: [who, thing.call],
      bye: [who, fillPronouns(fresh(LEFT_BYES, rng), friend.look.gender!)],
      leave() {
        friend.follow(path, 1.5, friend.s);
        if (st.world) collect(st, giver, item, () => stroll(st, giver, rng, 0.3)); else { stroll(st, giver, rng, 0); st.take(item); }
        return 12;
      },
      after() {
        if (dist(giver.pos, st.host.here) > 60 && !st.world?.sees(giver.pos)) st.drop(giver);
        st.after(1, () => friend.play('cheer'));
        stroll(st, friend, rng, 4, 3.2);
        return 14;
      },
      plan(): Plan {
        const reward = kit.wage(35);
        let called = false, met = 0, reach = 0, warned = false, mused = false, nudged = false, flair: Flair | null = null;
        const mouth = new Mouth(st.host, rng, 2.5), ask = `${fillPronouns(thing.ask(pal), friend.look.gender!)} Go!`, nudge = fillPronouns(fresh(NUDGES, rng), friend.look.gender!);
        const meet = (s: Session) => {
          buzz(s, 0.3);
          friend.stop().play('wave').face = () => st.host.here;
          met = s.stepTime || 0.01; reach = friend.s;
          friend.gesture('startle');
          friend.say(called ? fresh(REPLIES, rng) : 'Whoa! Is that mine?');
          if (called) mouth.cut('You', `${pal.toUpperCase()}!`);
          s.data.route = undefined;
          s.ctx.services.audio?.setIntensity?.(null);
        };
        const carry = handoff(`Catch ${pal}`, friend, `Give ${pal} the ${thing.what}`, {
          intro: [who, ask],
          enter(s) {
            st.take(item);
            giver.play('idle').face = () => friend.pos;
            giver.gesture('handoff');
            perform(s.ctx, 'receive', 1);
            friend.follow(path, clamp(headStartPace(friend.s - earshot(bike), path.length - friend.s, need(bike)), 1.8, 5.5), friend.s);
            s.data.route = path; mouth.hold(ask);
            flair = new Flair(s, bike ? 10 : 7, (k) => mouth.chat(who, WOW[k]));
            tension(s, 0.5, bike ? 'drive' : 'quest');
            s.marker({ id: 'encounters:friend', at: () => friend.pos, kind: 'friend', icon: 'person', label: pal, color: s.color });
            s.cleanupStep(s.prompt({ label: `Call out to ${pal}`, at: null, enabled: () => !met && !called && dist(s.here, friend.pos) < earshot(bike), run: () => {
              called = true; friend.cruise = 0.1; perform(s.ctx, 'wave', 1);
              s.eco.cue('checkpoint', 0.5);
              st.after(0.5, () => { if (s.live && !met) meet(s); });
            } }));
          },
          move(s, dt, cur) {
            const gap = dist(s.here, friend.pos);
            if (!met) {
              if (!friend.moving) { if (called) meet(s); else s.fail(`${pal} slipped inside`); return; }
              flair?.tick(dt, path);
              if (!mused && gap < 19.5 && !called) { mused = true; friend.say(thing.muse); }
              else if (!mused && bike && s.stepTime > 8 && mouth.chat(pal, thing.muse)) mused = true;
              if (!nudged && s.stepTime > 6 && gap > 30) nudged = mouth.chat(who, nudge);
              if (gap < 6 && !called) { meet(s); return; }
              const late = !called && (path.length - friend.s) / (path.length - l.head) < 0.35;
              if (late && !warned) { warned = true; s.hud.toast(`Hurry, before ${pal} goes inside!`, 3); s.eco.cue('error', 0.5); buzz(s, 0.35, 180); }
              cur.progress = late ? `${pal} is nearly there!` : flair?.shown || (s.completions(s.activity.id) ? '' : 'Get close and shout');
              if (gap > l.head + 200) s.fail(`You lost ${pal}`);
            } else {
              if (!friend.moving && gap > 10 && gap < 45 && !s.car && reachable(e.sites, friend.pos, s.here)) friend.goTo(closeIn(e.sites, friend.pos, s.here, 6), 2.8);
              else if (friend.moving && gap < 3) friend.stop();
              if (s.stepTime - met > 60) s.fail(`${pal} couldn’t wait`);
            }
          },
          gave(s) {
            const spare = (path.length - reach) / (path.length - l.head);
            grade(s, 0.3 + spare * 1.2);
            if (spare > 0.4) flair?.settle(kit.five(reward * 0.2), 'Time to spare'); else flair?.settle();
          },
          guide(s, fx) { if (!met) arrows(s, fx, path, friend.s); },
        });
        return { reward, steps: [carry], finale: [pal, thing.end], script: { police: false, ...thin(st, path, 0.6) } };
      },
    };
  },
};


const LOST = [
  { what: 'phone', it: 'it', look: 'phone', sound: 'message', call: 'My phone! I had it a minute ago!', how: 'My roommate keeps calling it.', noise: 'ringing',
    texts: ['Texting you from my laptop. Any luck?', 'If it rings twice, that’s my mom.'], end: 'My phone! Forty missed texts about a missing phone.' },
  { what: 'earbuds', it: 'them', look: 'case', sound: 'crosswalk', call: 'My earbuds! Now I can hear my own thoughts!', how: 'I set them to beep.', noise: 'beeping',
    texts: ['It’s so quiet. Is that what birds sound like?', 'Take your time. Actually, don’t.'], end: 'Sweet, sweet noise. Thank you!' },
  { what: 'keys', it: 'them', look: 'keys', sound: 'fare_beep', call: 'Has anyone seen my keys? Again?', how: 'There’s a tracker on them. This happens a lot.', noise: 'chirping',
    texts: ['My roommate’s locked out too. No pressure.', 'Check the weird spots. I dropped them in a bush once.'], end: 'Keys! I’m gluing these to my hand.' },
] as const;

export const signal = (d: number, range = 45) => clamp(1 - (d - 2) / (range - 2), 0, 1) ** 1.4;
export const loudness = (v: number) => (v <= 0.02 ? 'Nothing yet' : v < 0.25 ? 'Faint' : v < 0.55 ? 'Warmer' : v < 0.85 ? 'Getting loud!' : 'Right here!');

interface Search { at: XZ; centre: XZ; spot: XZ; r: number; len: number; place: string; who: string; thing: (typeof LOST)[number] }
const searchTime = (len: number) => kit.allowance(len, kit.PACE.walk, 55);

function hideout(e: Env, c: XZ, r: number): XZ | null {
  for (let i = 0; i < 20; i++) {
    const q = add(c, fwd(e.rng() * Math.PI * 2), between(e.rng, r * 0.35, r * 0.8));
    if (standable(e, q, 1.2) && reachable(e.sites, c, q)) return q;
  }
  return null;
}

export const search: Kind<Search> = {
  id: 'search', kind: 'item_search', name: 'Follow that beep', description: 'Someone dropped something nearby. Search the area and follow the sound to find it.',
  color: '#e8d44d', icon: 'collectibles', reward: kit.wage(55),
  weight: ({ mode, hour }) => (mode === 'foot' ? (hour > 7 && hour < 21 ? 1 : 0.4) : 0),
  layout(e) {
    const at = footSpot(e, 20, 34), things = allowedVariants('search', LOST, (t) => t.look, (t) => t.what);
    if (!at || !things.length) return null;
    const walk = (a: XZ, b: XZ) => footRoute(e.sites, a, b, e.route && ((m, n) => e.route!(m, n, 'walk')));
    const r = 20;
    for (const turn of [0, 1.5, -1.5]) {
      const raw = runOut(e.sites.graph('bike'), at, { len: between(e.rng, 60, 90), min: 50, dir: fwd(kit.yawTo(e.at, at) + turn), rng: e.rng, wiggle: 0.25, away: e.at, strict: turn !== 0 });
      if (!raw) continue;
      const way = keepOff(e.sites, walkable(e.sites, raw), at);
      for (const back of [0, 12, 25]) {
        if (way.length - back < 45) break;
        const centre = way.sample(way.length - back).at;
        if (dist(centre, at) < 40 || !standable(e, centre, 0.5)) continue;
        const spot = hideout(e, centre, r);
        if (!spot) continue;
        const len = walk(at, centre).length;
        if (len > 220) break;
        const near = e.sites.landmarks.find((q) => dist(q.at, centre) < 50) ?? destination(e, centre, 1, 40, /./);
        const place = near && dist(near.at, centre) < 55 ? near.name : e.sites.streetAt(centre) ?? '';
        return { at, centre, spot, r, len, place, who: names(e.rng, 1)[0], thing: fresh(things, e.rng) };
      }
    }
    return null;
  },
  world: { spots: (l) => [l.at], walkIn: () => 3.2, short: 30 },
  draft: (l) => ({ ...draft(kit.wage(55), [`Find ${l.who}’s ${l.thing.what}`, l.centre], [`Return the ${l.thing.what}`, l.at]), time: searchTime(l.len) }),

  stage(l, st, e) {
    if (!variantAllowed('search', l.thing.look)) return null;
    const { who, thing, centre, r } = l, rng = e.rng, where = l.place ? `near ${l.place}` : 'back the way I came', area = l.place ? ` near ${l.place}` : '';
    const owner = st.person(who, l.at, rng() * 6.28, look(rng, 'student', { role: 'student' }, who), 'idle');
    const fidget = () => owner.gesture(one(['look_around', 'shrug'] as const, rng));
    fidget();
    owner.face = () => st.host.here;
    let prop: THREE.Object3D | null = null, glance = 4, spot = l.spot, settled = false;
    const walk = (a: XZ, b: XZ) => footRoute(e.sites, a, b, e.route && ((m, n) => e.route!(m, n, 'walk')));
    const lay = () => { prop ??= st.prop(lostThing(thing.look), spot, rng() * 6); };
    if (st.world) {
      const w = st.world;
      let wait = 0;
      if (!w.sees(spot, 0.5)) lay();
      else st.every((dt) => { if (!prop && !settled && (wait -= dt) <= 0) { wait = 0.5; if (!w.sees(spot, 0.5)) lay(); } });
    }
    return {
      at: () => owner.pos, label: `Help find ${who}’s ${thing.what}`, radius: 6, notice: 42, life: 40,
      call: [who, thing.call],
      bye: [who, 'Guess it lives in the grass now.'],
      tick(dt) {
        if (dist(st.host.here, owner.pos) < 18) owner.play('wave');
        else if ((glance -= dt) < 0) { glance = 5; fidget(); }
      },
      leave() { stroll(st, owner, rng, 0.5); return 12; },
      after() { st.after(0.8, () => owner.play('cheer')); stroll(st, owner, rng, 5); return 14; },
      plan(): Plan {
        const reward = kit.wage(55), limit = searchTime(l.len);
        let texts = 0, nextText = 9, inside = false, ping = 0, hunting = 0, found = -1, far = false, closest = 0;
        const mouth = new Mouth(st.host, rng, 3), panel: GaugePanel = { title: `Listen for ${thing.noise}`, gauges: [{ name: 'Signal', value: 0 }], };
        const hunt = step(`Find the ${thing.what}${area}`, centre, r, {
          intro: [who, `Dropped ${thing.it} ${where}. ${thing.how}`],
          hide: () => inside && found < 0,
          enter(s) {
            owner.play(thing.look === 'phone' ? 'hands_on_hips' : 'phone').face = () => st.host.here;
            lay();
            s.data.hidden = spot;
            const label = `Pick up the ${thing.what}`;
            s.data.handoff = label;
            s.cleanupStep(() => { s.gauges = null; s.data.hidden = s.data.handoff = undefined; });
            s.cleanupStep(s.prompt({ label, at: null, enabled: () => found < 0 && !s.car && dist(s.here, spot) < 2.8 && (s.ctx.interactions.reachesSpot?.(s.ctx.services.player.position, spot[0], spot[1], 2.8, spot) ?? true), run: () => {
              found = 0; perform(s.ctx, 'pick_up', 1, kit.yawTo(s.here, spot), true); st.sound('pickup'); s.eco.cue('collect', 0.5); buzz(s, 0.35, 140); grade(s, 0.2 + (s.time ?? 0) / limit);
              s.bonus = Math.round(reward * 0.25 * ((s.time ?? 0) / limit)); s.time = undefined; s.gauges = null; s.data.handoff = undefined;
            } }));
          },
          tick(s, dt) {
            if (found >= 0) { found += dt; if (found > 0.4 && prop) { st.take(prop); prop = null; } return found > 0.8; }
            if (!settled && prop && dist(s.here, spot) < 50) {
              settled = true;
              const clear = unburied(st.ctx, e.sites, spot, prop.position.y);
              if (clear !== spot) { spot = clear; prop.position.set(spot[0], groundAt(st.ctx, spot[0], spot[1], prop.position.y), spot[1]); s.data.hidden = spot; }
            }
            const d = dist(s.here, spot), c = dist(s.here, centre);
            if (!inside && c < r) { s.eco.cue('discover', 0.4); buzz(s, 0.2); ping = 0.3; }
            inside = c < r || (inside && c < r + 8);
            const v = signal(d);
            if (inside) {
              hunting += dt;
              panel.gauges[0].value = v; panel.aside = loudness(v);
              if (hunting > nextText && texts < thing.texts.length && mouth.chat(who, thing.texts[texts])) { texts++; nextText += 14; }
              s.gauges = panel;
            } else s.gauges = null;
            if (v > 0 && (ping -= dt) <= 0) { ping = 2.4 - v * 1.6; st.sound(thing.sound, spot, 0.25 + v * 0.75, 0.9 + v * 0.4); if (inside && v > closest + 0.2) { closest = v; buzz(s, 0.1 + v * 0.25, 60); } }
            if (!far && hunting > 22) { far = true; mouth.cut(who, 'Hang on, I think I see something glinting!'); s.eco.cue('discover', 0.4); }
            if (prop && !st.world) prop.rotation.y += dt * 1.5;
          },
          draw(s, fx) {
            if (found >= 0) return;
            const d = dist(s.here, spot);
            if (!inside) fx.beacon(centre[0], centre[1], 4, s.color, s.icon, !e.sites.inVista(centre));
            if (d < 7 || far) fx.cue(spot[0], spot[1], s.color, s.icon);
          },
        });
        let turned = 0;
        const give = handoff(`Return the ${thing.what}`, owner, `Give ${who} the ${thing.what}`, {
          enter(s) {
            owner.play('wave').face = () => st.host.here;
            const way = footway(e.sites, walk(owner.pos, s.here));
            if (way.length > 25) owner.follow(way, 4.6, 0, haltAt(e.sites, way, way.length * 0.6, 0, false));
            mouth.cut(who, `You found ${thing.it}?! Coming, coming!`);
            turned = 0;
            partWith(s.data.offer, who, KEPT, rng);
          },
          move(s, dt) {
            turned += dt;
            const gap = dist(s.here, owner.pos);
            if (turned > 1 && !owner.moving && gap > 10 && gap < 25 && reachable(e.sites, owner.pos, s.here)) { turned = 0; owner.goTo(closeIn(e.sites, owner.pos, s.here, 6), 3); }
            else if (owner.moving && gap < 3) owner.stop();
          },
        });
        return { reward, time: limit, steps: [hunt, give], finale: [who, thing.end],
          script: { timeout: 'The battery died before you found anything', tick: leash(() => centre, l.len + 160, `${who} gave up waiting`) } };
      },
    };
  },
};

guardKind(relay);
guardKind(search);
