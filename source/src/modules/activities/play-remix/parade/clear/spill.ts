import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { FxKind } from '../../../../fx/api.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { BAD, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, kind, MARSHAL, type Place } from '../api.ts';
import { announce, choose, type Fit, friendly, go, look, other, recastTale, scoop, sides, slide, spotAt, stand, stretch, timely } from './kit.ts';
import { groupOf } from '../../persona.ts';

interface Tale extends Fit {
  club: string; who: string; shirt: string; what: string; icon: Icon; items: string[]; prize: string; prizeIs: string; fx: FxKind;
  call(p: Place): string; oops: string; good: string; bad: string;
}
export const SPILLS: Record<string, Tale> = {
  books: {
    fits: ['library', 'class', 'quad'], club: 'Book Club', who: 'Noor', shirt: '#8f8cf0', what: 'book boxes', icon: 'book', items: ['box', 'supplies', 'box'], prize: 'bookshelf', prizeIs: 'the reading shelf', fx: 'dust',
    call: (p) => `The Book Club’s cart gave out by ${p.name}. There are paperbacks everywhere!`,
    oops: 'Mind the first editions!', good: 'Every chapter accounted for. Even the boring ones.', bad: 'Well, now they’re well-loved copies.',
  },
  bake: {
    fits: ['food', 'dorm', 'greek', 'shops'], club: 'Bake Sale Society', who: 'Tomasz', shirt: '#f28bb0', what: 'bake sale boxes', icon: 'food', items: ['box', 'dishes', 'supplies'], prize: 'cake', prizeIs: 'the prize cake', fx: 'confetti',
    call: (p) => `Bake sale disaster by ${p.name}! The Society dropped the lot.`,
    oops: 'Slow down, those are soufflés!', good: 'You saved dessert. Dessert will remember.', bad: 'We’ll call them crumbles. Nobody will know.',
  },
  gear: {
    fits: ['engineering', 'arts', 'sports', 'street'], club: 'Robotics Club', who: 'Jun', shirt: '#3fb3c8', what: 'parts crates', icon: 'bolt', items: ['supplies', 'box', 'supplies'], prize: 'tv', prizeIs: 'the control screen', fx: 'sparks',
    call: (p) => `The Robotics Club’s hauler resigned by ${p.name} and dumped its cargo.`,
    oops: 'Gently! That had a warranty!', good: 'All parts recovered. The robot sends a thumbs-up. It’s learning.', bad: 'It’s fine. Percussive maintenance.',
  },
};

interface Plan { post: XZ; items: { s: number; x: number }[]; prize: { s: number; x: number } }
interface Item { o: THREE.Object3D; at: XZ; s: number; got: boolean; prize: boolean }

export const gentle = (hard: number) => mix(8, 6.5, hard);

export const spill = kind<Plan>({
  id: 'spill', variants: Object.keys(SPILLS), lead: 120, pairs: false,
  plan(p) {
    const n = Math.round(mix(5, 8, p.hard)), len = 12 + n * 7;
    const q = stretch(p, len, 8);
    if (!q) return null;
    const place = p.place(q.at), v = choose(p, SPILLS, place.kind), k = sides(p.roads.sites, p.path, q.s + 10, 1);
    if (!k) return null;
    const half = clamp(q.width / 2 - 2.2, 1.8, 3.2);
    const items = Array.from({ length: n }, (_, i) => ({ s: q.s + i * 7, x: ((Math.floor(i / 3)) % 2 ? 1 : -1) * k.side * half * mix(0.9, 1, p.rng()) }));
    return spotAt(p, q, v, 12 + n * 1.6, { post: k.at, items, prize: { s: q.s + n * 7 + 4, x: -k.side * half } });
  },
  make(h, spot) {
    const group = groupOf(SPILLS[spot.variant].club, true) ?? groupOf(spot.place?.name, false);
    const T = recastTale(SPILLS[spot.variant], 'club member', group), sh = h.sh, items: Item[] = [], top = gentle(h.hard);
    let f: Figure | null = null, got = 0, bruised = 0, saved = false, told = false, closing = 0;
    const total = spot.data.items.length;
    const put = (id: string, c: XZ, yaw: number) => (id === 'cake' ? h.prop(id, c, yaw, { kind: 'exempt' }) : h.model('supplies', c, yaw, { spare: 'box', thing: { kind: 'exempt' } }));
    const finish = () => {
      const share = (got - bruised * 0.35) / total, fast = hurried();
      const score = clamp(share * mix(0.75, 0.88, timely(h.age, spot.seconds + 4, h.hard, 0)) + (saved ? 0.12 : 0));
      h.done({
        score, title: score > 0.8 ? 'All swept up!' : share >= 0.4 ? 'Mostly swept up' : 'What a mess',
        note: `${got}/${total} saved${bruised ? `, ${bruised} scuffed` : ''}${fast ? ', +12 s on schedule' : ''}${saved ? `, plus ${T.prizeIs}` : ''}`,
        rush: fast ? 12 : undefined, pay: 0.04 * score + (saved ? 0.03 : 0), say: [T.who, score > 0.7 ? T.good : T.bad], tags: [saved ? 'spill-saved' : 'spill-swept'],
      });
    };
    const take = (q: Item) => {
      q.got = true; scoop(h, q.o);
      if (q.prize) { saved = true; sh.sound('coins', 0.7); sh.panel.callout(`Saved ${T.prizeIs}!`, GOLD, 'Bonus', true); }
      else {
        got++;
        if (Math.abs(sh.ride.speed) > top + 0.5) {
          bruised++; sh.sound('impact_soft', 0.8);
          sh.burst(T.fx, sh.s.ground(q.at, 0.6), { count: 16, scale: 0.8 });
          sh.panel.callout('Too fast!', BAD, 'Scuffed', true);
          if (!told) { told = true; sh.say(T.who, T.oops); }
        } else { sh.sound('collect', 0.6, undefined, 1 + got * 0.05); sh.pop(q.at, GOOD); }
      }
      sh.feel(0.2, 80);
    };
    const hurried = () => bruised >= total / 2;
    const left = () => items.filter((q) => !q.got && !q.prize);
    const next = () => left().sort((a, b) => dist(a.at, h.here) - dist(b.at, h.here))[0];

    return {
      prepare() {
        spot.data.items.forEach((q, i) => { const c = h.on(q.s, q.x).at; items.push({ o: put(T.items[i % T.items.length], c, i * 1.3), at: c, s: q.s, got: false, prize: false }); });
        const c = h.on(spot.data.prize.s, spot.data.prize.x).at;
        items.push({ o: put(T.prize, c, h.on(spot.data.prize.s).yaw), at: c, s: spot.data.prize.s, got: false, prize: true });
        f = stand(h, spot.data.post, spot.at, look(h, T.shirt, 'casual', T.who, 'club member', group), 'wave', friendly(h, T.who));
      },
      begin() {
        h.pace(mix(0.6, 0.8, h.hard)); h.hold(spot.s - 8);
        announce(h, 'Spill ahead!', spot.place, T.call(spot.place));
      },
      tick(dt) {
        for (const q of items) if (!q.got && dist(q.at, h.here) < (q.prize ? 3.4 : 2.8)) take(q);
        const first = left()[0];
        h.hold((first ? first.s : spot.data.prize.s) - 9);
        if (first && h.lead.s > first.s - 12 && h.age > 14) {
          first.got = true; slide(h, first.o, h.on(first.s, 4.5).at, 1);
          sh.chat(MARSHAL, 'The float’s doing its own sweeping now!', 6);
        }
        if (!left().length && (saved || (closing += dt) > (hurried() ? 2 : 7))) finish();
      },
      goal: () => (left().length ? `Sweep up the ${T.club}’s ${T.what}` : `Grab ${T.prizeIs} for a bonus`),
      hint: () => (Math.abs(sh.ride.speed) > top + 0.5 && left().length && dist(left()[0].at, h.here) < 30 ? 'Fast! Scuffing them, but gaining time' : left().length ? `Gently for full marks, fast to gain time · ${got}/${total}` : 'Optional bonus, or wait to move on'),
      target: () => next()?.at ?? (saved ? undefined : items[items.length - 1]?.at),
      paint() {
        const n = next();
        for (const q of items) if (!q.got) sh.beacon(q, q.at, 2.6, q.prize ? GOLD : WARN, q.prize ? 'collectibles' : T.icon, q === n);
      },
      bar: () => ({ label: 'Swept up', value: got / total, text: `${got}/${total}`, color: bruised ? WARN : GOOD }),
      pilot(): PilotHint {
        const rest = items.filter((q) => !q.got && !(q.prize && other()));
        if (!rest.length) return { goal: h.here, stop: true, keys: [] };
        const q = rest.find((i) => i.s > h.pos - 3) ?? rest[0];
        if (dist(q.at, h.here) > 45 || q.s < h.pos - 3) return go(h, q.at, { stop: false, cruise: 14 });
        const pts = rest.filter((i) => i.s >= q.s).map((i) => i.at);
        const last = rest[rest.length - 1];
        pts.push(h.on(last.s + 15).at);
        return { goal: pts[pts.length - 1], path: pts, cruise: other() ? 16 : top - 1.5, stop: false, keys: [] };
      },
      end() { if (f && !h.lost(f)) f.play('clap', 'cheer'); for (const q of items) if (!q.got) { q.got = true; slide(h, q.o, h.on(q.s, (h.on(q.s).width / 2 + 1)).at, 1.2); } },
    };
  },
});
