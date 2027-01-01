import { paradeAllows } from '../../../peaceful-missions/jobs/parade.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim, Appearance } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { Patience, ramp } from '../../../play-patience/patience.ts';
import { kind, type Place } from '../api.ts';
import { voice } from '../temper.ts';
import { announce, choose, clearOff, friendly, go, hasty, quick, look, other, pavement, present, spotAt, stand, stay, stretch, tap, timely, within, type Fit } from './kit.ts';
import { groupOf } from '../../persona.ts';

interface Tale extends Fit {
  who: string; group: string; shirts: string[]; outfit: Appearance['outfit']; poses: Anim[];
  call(p: Place): string; hello: string; kind: string; rude: string;
}
export const CROWDS: Record<string, Tale> = {
  photo: {
    fits: ['quad', 'arts', 'library', 'greek'], who: 'Photographer', group: 'photo shoot', shirts: ['#f26a1b', '#1c3f7a', '#f4f4f4'], outfit: 'casual', poses: ['cheer_pump', 'hands_on_hips', 'wave', 'clap'],
    call: (p) => `There’s a group photo happening in the middle of the road by ${p.name}!`,
    hello: 'One perfect shot and we’re gone. Promise!', kind: 'That’s the one! Frame it! We’re moving!', rude: 'You honked during the smile!',
  },
  tour: {
    fits: ['class', 'engineering', 'dorm', 'library'], who: 'Tour guide', group: 'campus tour', shirts: ['#1c3f7a', '#7fb3e6', '#e8e2d0'], outfit: 'student', poses: ['look_up', 'talk', 'film', 'idle'],
    call: (p) => `A campus tour has stopped to admire ${p.name}. From the middle of the street.`,
    hello: 'And on your left, a very patient parade.', kind: 'Follow me, folks! Wave to the floats!', rude: 'And that, folks, is campus traffic.',
  },
  dance: {
    fits: ['sports', 'food', 'shops', 'street'], who: 'Dance captain', group: 'flash mob', shirts: ['#e2457a', '#f5c518', '#3fb37f'], outfit: 'athlete', poses: ['dance', 'dance', 'cheer_jump'],
    call: (p) => `A flash mob just broke out by ${p.name}. Nobody rehearsed an exit.`,
    hello: 'Honk on the beat and we’ll dance off the road!', kind: 'You’ve got rhythm! Take it to the kerb!', rude: 'Off beat! My choreography!',
  },
};

interface Plan { n: number; exits: [XZ[], XZ[]] }
interface One { f: Figure; exit: XZ; gone: boolean }

export const onBeat = (x: number, hard: number) => Math.abs(x - 0.75) <= mix(0.16, 0.1, hard);
export const swing = (t: number, period: number) => { const u = (t / period) % 2; return u < 1 ? u : 2 - u; };

export const crowd = kind<Plan>({
  id: 'crowd', variants: Object.keys(CROWDS), lead: 120, pairs: false,
  plan(p) {
    const q = stretch(p, 28, 16);
    if (!q) return null;
    const place = p.place(q.at), v = choose(p, CROWDS, place.kind), sites = p.roads.sites, n = Math.round(mix(5, 8, p.hard));
    const row = (sd: number) => Array.from({ length: n }, (_, i) => pavement(sites, p.path, q.s - 4 + i * 1.6, sd, 2 + (i % 2))).filter((c): c is XZ => !!c);
    const a = row(-1), b = row(1);
    if (!a.length && !b.length) return null;
    const exits: [XZ[], XZ[]] = [a.length ? a : b, b.length ? b : a];
    return spotAt(p, q, v, mix(16, 21, p.hard), { n, exits });
  },
  make(h, spot) {
    const V = spot.variant, T = CROWDS[V], sh = h.sh, { n, exits } = spot.data, folk: One[] = [];
    const wait = h.on(spot.s - 20).at, on = h.on(spot.s);
    let rest = 0;
    let phase: 'come' | 'play' | 'leave' = 'come', t = 0, clock = 0, hits = 0, misses = 0, rude = false, knocks = 0, scared = false, greeted = false;
    const goalN = V === 'photo' ? Math.round(mix(2, 3, h.hard)) : Math.round(mix(4, 6, h.hard));
    const period = mix(1.5, 1.05, h.hard), cross = mix(7, 10, h.hard);
    const close = () => within(h, spot.at, 34) && Math.abs(sh.ride.speed) < 6;
    const beat = () => swing(clock, period);
    const nerves = new Patience({ settle: 3, recover: 4 }), tries = new Patience({ settle: 8, recover: 3 });
    let gaveUp = false;

    const leave = (fast: boolean) => {
      if (phase === 'leave') return;
      phase = 'leave'; t = 0; rude = fast;
      sh.say(T.who, fast ? T.rude : T.kind);
      folk.forEach((o, i) => { if (o.gone && !fast) return; o.gone = true; h.later(i * 0.1, () => clearOff(h, o.f, o.exit, fast ? 4.4 : 3.2, fast ? 'idle' : 'cheer')); });
    };
    const strike = () => {
      if (phase !== 'play' || rest > 0) return;
      rest = 0.9;
      if (onBeat(beat(), h.hard)) {
        hits++; sh.sound(V === 'photo' ? 'shutter' : 'checkpoint', 0.8, undefined, 1 + hits * 0.06); sh.feel(0.3, 100);
        if (V === 'photo') { sh.panel.flash('#ffffff'); for (const o of folk) o.f.act('cheer_jump'); }
        else {
          sh.burst('confetti', sh.s.ground(spot.at, 2.5), { count: 40, scale: 1 });
          const k = Math.ceil(folk.length / goalN);
          folk.filter((o) => !o.gone).slice(0, hits >= goalN ? 99 : k).forEach((o) => { o.gone = true; clearOff(h, o.f, o.exit, 2.6, 'dance'); });
        }
        if (hits >= goalN) leave(false);
      } else {
        misses++; sh.sound('error', 0.5);
        sh.panel.callout(V === 'photo' ? 'Blurry!' : 'Off beat!', BAD, 'Wait until the bar turns green', true);
        const q = tries.note(ramp(Math.abs(beat() - 0.75), 0.15, 0.6, 30, 40), h.age);
        if (q.mood === 'done') { gaveUp = true; leave(true); }
        else if (q.mood !== 'easy') sh.chat(T.who, voice.say(V === 'photo' ? ['Somebody always blinks. Breathe!', 'My smile is starting to cramp.'] : ['Listen for the beat, driver!', 'You’re throwing off the whole back row!']));
      }
    };
    const live = () => folk.filter((o) => !h.lost(o.f));

    return {
      prepare() {
        const half = clamp(on.width / 2 - 1.5, 1.5, 3);
        for (let i = 0; i < n; i++) {
          const sd = i % 2, exit = exits[sd][i % exits[sd].length];
          const c = V === 'photo' ? h.on(spot.s + (i % 2) * 1.1, mix(-half, half, i / (n - 1))).at
            : V === 'tour' ? h.on(spot.s + (i % 4) * 1.3 - 2, -half + Math.floor(i / 4) * 1.4).at
            : h.on(spot.s + Math.floor(i / 3) * 1.8, ((i % 3) - 1) * Math.min(1.8, half)).at;
          const to = V === 'tour' ? exits[1][i % exits[1].length] : exit;
          const face = V === 'tour' ? to : wait;
          const f = stand(h, c, face, look(h, T.shirts[i % 3], T.outfit, i ? undefined : T.who, i ? 'group member' : T.who.toLowerCase(), i && V === 'photo' ? groupOf(spot.place?.name, false) : null), T.poses[i % T.poses.length], friendly(h, i ? undefined : T.who, (q) => { knocks = Math.max(knocks, q.k); if (q.k > 0.25 || q.mood !== 'easy') scared = true; }, {}, T.who));
          if (f) folk.push({ f, exit: to, gone: false });
        }
      },
      begin() { h.hold(spot.s - 34); announce(h, 'People in the road!', spot.place, T.call(spot.place)); },
      tick(dt) {
        t += dt;
        if (!folk.length) { h.done({ score: 0, title: '', skip: true }); return; }
        if (phase !== 'leave') {
          const d = dist(h.here, spot.at), sp = Math.abs(sh.ride.speed);
          if (d < 14 && (sp > 3 || d < 8)) {
            const q = nerves.note(ramp(d, 14, 5, 20, 160) * ramp(sp, 3, 12, 0.6, 1.6) * dt, h.age);
            if (q.before < 40 && q.strain >= 40) sh.chat(T.who, 'Whoa, brakes! Brakes!', -2);
            if (q.mood === 'done') scared = true;
          }
          if (scared) { leave(true); return; }
        }
        if (phase === 'come' && close()) {
          phase = 'play'; t = 0;
          if (!greeted) { greeted = true; sh.say(T.who, T.hello); }
          if (V === 'tour') folk.forEach((o, i) => h.later((i / n) * cross * 0.6, () => { if (phase === 'play') { o.gone = true; clearOff(h, o.f, o.exit, clamp(dist(o.f.p, o.exit) / (cross * 0.5), 1.2, 2.4), 'wave'); } }));
        }
        if (phase === 'play') {
          clock += dt; rest -= dt;
          if (V === 'tour' && t > cross) leave(false);
          else if (V !== 'tour' && !live().length) leave(false);
        }
        if (phase === 'leave') {
          const clear = live().every((o) => h.path.project(o.f.p, spot.s - 20, spot.s + 20).d > Math.min(3.2, on.width / 2));
          if ((clear && t > 1) || t > 6) {
            if (rude && !paradeAllows('scare-crowd')) h.done({ score: 0.2, spirit: -0.08, title: 'Too close!', note: `The ${T.group} is rattled`, tags: ['crowd-rushed'] });
            else if (rude && knocks > 0.25) h.done({ score: ramp(knocks, 0.25, 0.8, 0.45, 0.2), spirit: -ramp(knocks, 0.25, 0.8, 0.04, 0.1), title: 'Too close!', note: `The ${T.group} is rattled`, tags: ['crowd-rushed'] });
            else if (rude && gaveUp) h.done({ score: 0.5, spirit: -0.03, title: 'Scattered!', note: `The ${T.group} gave up`, tags: ['crowd-rushed'] });
            else if (rude) h.done(hasty(h, { score: 0, title: 'Scattered!', tags: ['crowd-rushed'] }));
            else h.done({ score: clamp(timely(h.age, spot.seconds + 5, h.hard, 0.75) - misses * 0.08), spirit: 0.14, title: V === 'photo' ? 'Say cheese!' : V === 'tour' ? 'Tour crossed!' : 'Nailed the beat!', note: 'New fans on the kerb', tags: ['crowd-won'] });
          }
        }
      },
      goal: () => (phase === 'leave' ? 'Let them reach the kerb' : V === 'photo' ? `Help finish the photo shoot by ${spot.place.name}` : V === 'tour' ? `Let the tour cross by ${spot.place.name}` : `Move the flash mob along by ${spot.place.name}`),
      hint() {
        if (phase === 'come') return 'Pull up short of the group';
        if (phase === 'leave') return 'Wait for the road to clear';
        if (!paradeAllows('scare-crowd')) return V === 'tour' ? 'Wait while they cross' : V === 'photo' ? '[E] when the bar turns green' : 'Honk [H] or press [E] when the bar turns green';
        if (V === 'tour') return `Wait while they cross, or honk [H] (${quick(h)})`;
        return V === 'photo' ? `[E] when the bar turns green · [H] rush them (${quick(h)})` : 'Honk [H] or press [E] when the bar turns green';
      },
      target: () => (phase === 'come' ? wait : undefined),
      paint() { if (phase === 'come') sh.beacon(spot, wait, 6, COOL, V === 'photo' ? 'photo' : 'tour', true); },
      bar() {
        if (phase !== 'play') return undefined;
        if (V === 'tour') return { label: 'Tour crossing', value: clamp(t / cross), color: COOL };
        const x = beat(), ok = onBeat(x, h.hard);
        return { label: V === 'photo' ? 'Focus' : 'Beat', value: x, color: ok ? GOOD : WARN, text: ok ? 'Now!' : `${hits}/${goalN}`, urgent: ok };
      },
      act: () => (phase === 'play' && V !== 'tour' && rest <= 0 ? { label: V === 'photo' ? 'Take the photo' : 'Hit the beat', run: strike } : undefined),
      honk() {
        if (phase !== 'play') return false;
        if (V === 'dance') strike(); else if (paradeAllows('scare-crowd')) leave(true);
        return true;
      },
      pilot() {
        if (phase === 'come') return go(h, spot.at, { keep: 24 });
        if (phase !== 'play') return stay(h);
        if (other() && paradeAllows('scare-crowd')) return stay(h, V === 'dance' ? tap(h, 'KeyE', beat() < 0.3) : tap(h, 'KeyH'));
        return stay(h, V !== 'tour' && rest <= 0 && Math.abs(beat() - 0.75) < 0.05 ? ['KeyE'] : []);
      },
      end() { for (const o of folk) if (present(h, o.f) && dist(o.f.p, o.exit) > 1) clearOff(h, o.f, o.exit, 3.6, 'idle'); },
    };
  },
});
