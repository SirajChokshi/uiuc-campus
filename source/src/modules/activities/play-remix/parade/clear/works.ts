import { paradeAllows } from '../../../peaceful-missions/jobs/parade.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { at, local } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { Patience, ramp } from '../../../play-patience/patience.ts';
import { kind, MARSHAL, type Place } from '../api.ts';
import { announce, choose, friendly, go, hasty, quick, look, other, pavement, send, sides, slide, spotAt, stand, stay, stretch, tap, timely, within, type Fit } from './kit.ts';

interface Tale extends Fit {
  model: string; is: string; gap: number; rows: number; what: string; who: string; verb: string; sound: string;
  call(p: Place): string; tidy: string; smash: string; after: string;
}
export const WORKS: Record<string, Tale> = {
  barricades: {
    fits: ['street', 'class', 'library'], model: 'barrier', is: 'barricade', gap: 2.7, rows: 1, what: 'barricades', who: 'Foreman Dot', verb: 'Ask the crew to open up', sound: 'impact_wood',
    call: (p) => `Roadworks by ${p.name}! Nobody told the barricades about the parade.`,
    tidy: 'A parade? Hold on, I’ll swing these open.', smash: 'Hey! I arranged those alphabetically!', after: 'Smooth as fresh asphalt. Onward!',
  },
  barrels: {
    fits: ['engineering', 'shops', 'food'], model: 'barrel', is: 'bin', gap: 1.5, rows: 1, what: 'barrels', who: 'Foreman Ike', verb: 'Help roll the barrels aside', sound: 'impact_plastic',
    call: (p) => `There’s a wall of orange barrels outside ${p.name}. Very festive. Very in the way.`,
    tidy: 'Give me a sec. These roll better than they look.', smash: 'Those were load-bearing barrels! Emotionally!', after: 'Not a barrel out of place. Lovely.',
  },
  cones: {
    fits: ['sports', 'quad', 'dorm', 'greek', 'arts'], model: 'cone', is: 'cone', gap: 1.2, rows: 2, what: 'cones', who: 'Coach Bev', verb: 'Help stack the cones', sound: 'impact_plastic',
    call: (p) => `Someone laid out a whole cone drill across the road by ${p.name}!`,
    tidy: 'Hustle, people! Cones to the sideline!', smash: 'That’s one way to run the drill!', after: 'Textbook. The cones salute you.',
  },
};

interface Plan { post: XZ; side: number }
interface Piece { o: THREE.Object3D; at: XZ; side: number; i: number; hit: boolean; nudged?: boolean }

export const works = kind<Plan>({
  id: 'works', variants: Object.keys(WORKS), lead: 120, pairs: false, shares: true,
  plan(p) {
    const q = stretch(p, 32, 18);
    if (!q) return null;
    const place = p.place(q.at), v = choose(p, WORKS, place.kind);
    const k = sides(p.roads.sites, p.path, q.s + 5, p.rng() < 0.5 ? 1 : -1);
    if (!k) return null;
    return spotAt(p, q, v, mix(15, 19, p.hard), { post: k.at, side: k.side });
  },
  make(h, spot) {
    const T = WORKS[spot.variant], sh = h.sh, on = h.on(spot.s), pieces: Piece[] = [];
    const hold = h.on(spot.s - 14).at, work = mix(5, 8, h.hard);
    let f: Figure | null = null, phase: 'ask' | 'work' | 'open' | 'smashed' = 'ask', done = 0, t = 0, opened = 0;
    const edge = (sd: number, i: number) => pavement(sh.s.sites, h.path, spot.s + 2 + i * 1.5, sd, 1) ?? h.on(spot.s + 2 + i * 1.5, sd * (on.width / 2 + 0.8)).at;
    const nerves = new Patience({ settle: 4, recover: 5 });
    const ready = () => phase === 'ask' && within(h, spot.at, 26);
    const move = (q: Piece, i: number) => slide(h, q.o, edge(q.side, i), 1.3, 0, Math.PI / 2 * q.side);

    const ask = () => {
      phase = 'work';
      sh.say(T.who, T.tidy); sh.sound('whistle', 0.5);
      send(h, f, () => h.on(spot.s + 2.5, spot.data.side * (on.width / 2 - 0.5)).at, 3, () => { f?.face(spot.at); f?.play('interact', 'idle'); });
    };
    const smash = () => {
      if (!paradeAllows('smash-through')) { ask(); return; }
      phase = 'smashed'; t = 0;
      sh.sound(T.sound, 0.9); sh.feel(0.4, 150);
      sh.burst('dust', sh.s.ground(spot.at, 0.5), { count: 14, scale: 1 });
      f?.act('startle');
      pieces.forEach((q, i) => { if (!q.hit) slide(h, q.o, h.on(spot.s + 3 + i, q.side * (on.width / 2 - 0.3)).at, 0.8, 0.3, 1.3); });
    };

    return {
      prepare() {
        const half = clamp(on.width / 2 - 0.8, 2.4, 4.5), n = Math.max(2, Math.round((half * 2) / T.gap) + (T.gap > 2 ? 0 : 1));
        const rows = T.rows + (h.hard > 0.5 && T.gap < 2 ? 1 : 0);
        for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) {
          const x = mix(-half + (T.gap > 2 ? 1 : 0), half - (T.gap > 2 ? 1 : 0), i / (n - 1)) + (r % 2 ? 0.4 : 0);
          const c = h.on(spot.s + r * 3, x).at;
          const q: Piece = { o: null!, at: c, side: x < 0 ? -1 : 1, i, hit: false };
          q.o = h.model(T.model, c, on.yaw, { spare: 'box', thing: { kind: 'scenery', what: T.is, judge: (o) => { if (o.byPlayer) q.hit = true; return true; } } });
          pieces.push(q);
        }
        f = stand(h, spot.data.post, spot.at, look(h, '#d8f03a', 'staff', T.who, T.who.startsWith('Coach') ? 'coach' : 'road worker'), 'hands_on_hips', friendly(h, T.who));
      },
      begin() { h.hold(spot.s - 30); announce(h, 'Roadworks ahead!', spot.place, T.call(spot.place)); },
      tick(dt) {
        t += dt;
        if (phase === 'ask' || phase === 'work') {
          const me = local(h.here, sh.ride.yaw, 1.5);
          const sp = Math.abs(sh.ride.speed), struck = pieces.find((q) => !q.nudged && (q.hit || (sp > 2 && dist(me, q.at) < 1.8)));
          if (struck && phase === 'ask') {
            const q = nerves.note(ramp(sp, 2, 7, 30, 110), h.age);
            if (q.mood === 'done' || h.pos > spot.s + 1) { smash(); return; }
            struck.nudged = true; sh.sound(T.sound, 0.5);
            if (!struck.hit) slide(h, struck.o, h.on(spot.s + 2, struck.side * (on.width / 2 - 0.3)).at, 0.8, 0, 0.8);
            sh.chat(T.who, q.mood === 'easy' ? 'Mind the equipment!' : 'Easy on my setup there!', -1);
          }
        }
        if (phase === 'work') {
          if (within(h, spot.at, 32)) done = clamp(done + dt / work);
          const due = Math.floor(done * pieces.length + 1e-6);
          while (opened < due) { move(pieces[opened], opened >> 1); if (opened % 2 === 0) sh.sound(T.sound, 0.35); opened++; }
          if (done >= 1) { phase = 'open'; t = 0; if (f) f.walk(() => spot.data.post, 3, undefined, 'wave'); }
        }
        if (phase === 'open' && t > 1.2) h.done({ score: timely(h.age, spot.seconds + 3, h.hard, 0.7), title: 'Way opened!', note: `The ${T.what} were moved properly`, say: [MARSHAL, T.after], tags: ['road-tidy'] });
        if (phase === 'smashed' && t > 1) h.done(hasty(h, { score: 0, title: 'Smashed through!', say: [T.who, T.smash], tags: ['road-smashed'] }));
      },
      goal: () => (phase === 'ask' ? `Clear the ${T.what} by ${spot.place.name}` : `Open a way through the ${T.what}`),
      hint: () => (phase === 'ask' ? (ready() ? (paradeAllows('smash-through') ? `[E] for a tidy opening, or smash through (${quick(h)})` : '[E] ask the crew to open the way') : 'Drive up to the roadworks') : phase === 'work' ? (within(h, spot.at, 32) ? 'Stay close while they clear the lane' : 'Get back to the roadworks') : ''),
      target: () => (phase === 'ask' ? hold : undefined),
      bar: () => (phase === 'work' ? { label: 'Clearing the lane', value: done, color: GOOD } : undefined),
      paint() { if (phase === 'ask') sh.beacon(spot, hold, 6, WARN, 'bolt', true); },
      act: () => (ready() ? { label: T.verb, run: ask } : undefined),
      crashed: (_f, o) => !o && phase !== 'work' && within(h, spot.at, 12),
      pilot() {
        if (phase !== 'ask') return phase === 'smashed' ? { goal: h.on(spot.s + 30).at, path: h.along(spot.s + 30), cruise: 8, stop: false, keys: [] } : stay(h);
        if (other() && paradeAllows('smash-through')) return within(h, spot.at, 40) ? { goal: h.on(spot.s + 30).at, path: [h.on(spot.s).at, h.on(spot.s + 30).at], cruise: 10, stop: false, keys: [] } : go(h, hold);
        return go(h, spot.at, { keep: 18, keys: tap(h, 'KeyE', ready()) });
      },
      end() {
        if (phase === 'ask' || phase === 'work') pieces.slice(opened).forEach((q, i) => { if (!q.hit && dist(at(q.o.position), q.at) < 1) move(q, i >> 1); });
      },
    };
  },
});
