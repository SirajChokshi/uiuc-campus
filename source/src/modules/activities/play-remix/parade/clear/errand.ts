import { paradeFights } from '../../../peaceful-missions/jobs/parade.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { BAD, COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { Patience, ramp } from '../../../play-patience/patience.ts';
import { GOLD, kind, MARSHAL, RIVALS, type Place, type PlaceKind, type PlanCtx } from '../api.ts';
import { speak } from '../temper.ts';
import { announce, board, byStop, fixed, friendly, go, look, order, other, present, scoop, stand, stay, tap, timely, within } from './kit.ts';
import { groupOf } from '../../persona.ts';

interface Offer { what: string; kinds: PlaceKind[]; who: string; line: string; back: string }
interface Tale { icon: Icon; what: string; call: string; model: string; offers: Offer[] }

export const ERRANDS: Record<string, Tale> = {
  confetti: {
    icon: 'collectibles', what: 'confetti', call: 'We’re out of confetti! The float looks emotionally bare.', model: 'crate',
    offers: [
      { what: 'shredded notes', kinds: ['library', 'class', 'dorm'], who: 'Study group', line: 'Old lecture notes, pre-shredded. Very cathartic.', back: 'It’s raining organic chemistry! Beautiful!' },
      { what: 'glitter cannons', kinds: ['arts', 'engineering', 'shops'], who: 'Effects crew', line: 'Glitter cannons! Stand back. Further. Perfect.', back: 'Now THAT is a sky. We’ll be finding this for years.' },
    ],
  },
  snacks: {
    icon: 'food', what: 'snacks', call: 'The float crew is starving. One of them just eyed the papier-mâché.', model: 'supplies',
    offers: [
      { what: 'granola bars', kinds: ['dorm', 'sports', 'shops', 'class'], who: 'Snack runner', line: 'Granola bars. Nutritious. Technically food.', back: 'Chewy. Dense. Morale is… stable.' },
      { what: 'a hot feast', kinds: ['food', 'greek'], who: 'Cook', line: 'Fresh out of the oven! Drive smooth!', back: 'Hot food! The crew would follow you anywhere.' },
    ],
  },
  drummer: {
    icon: 'taxi', what: 'drummer', get call() { return paradeFights() ? `Our drummer’s missing! I bet ${RIVALS.name} lured them off.` : 'Our drummer’s missing! I bet they stopped to jam somewhere.'; }, model: '',
    offers: [
      { what: 'Rookie Pip', kinds: ['dorm', 'greek', 'quad', 'class'], who: 'Pip', line: 'Me? Lead drummer? I know two beats!', back: 'Pip’s keeping time! Mostly! I love the enthusiasm.' },
      { what: 'Maestro Dee', kinds: ['arts', 'sports', 'quad'], who: 'Dee', line: 'You need the best? Obviously. Open the door.', back: 'Listen to that groove! The whole street’s bouncing.' },
    ],
  },
};

interface Source { at: XZ; post: XZ; place: Place; leg: number; meet: number; offer: number }
interface Plan { from: Source[] }

const SPILLS = { easy: ['A few crumbs escaped. No harm done.'], sore: ['That sauce was for the crew, not the upholstery!'], cross: ['Is that lunch or a smoothie now?'], done: ['Is that lunch or a smoothie now?'] };
const LEAD = 60;
const parFor = (leg: number) => 6 + (leg * 2) / 14;

function sources(p: PlanCtx, s: number, last: number, kinds: PlaceKind[][], wide: boolean): Source[] {
  const start = p.on(Math.max(0, s - LEAD + 20)).at, out: Source[] = [];
  const meets = [0, 0.5, 1].map((k) => Math.round(mix(Math.max(0, s - 20), last, k)));
  const tries: [number, number, number][] = [[30, 45, 100], [90, 45, 100], [150, 45, 110], [0, 60, 120], [60, 60, 120], [120, 60, 130], [40, 90, 150], [100, 90, 150], [180, 80, 150], [60, 120, 200], [0, 120, 200]];
  if (wide) for (let k = 0; k < 10; k++) tries.push([[30, 90, -30, 150, 30][k % 5], 110, 170 + (k % 5) * 50]);
  tries.forEach(([du, near, far], i) => {
    if (i >= 11 && out.length >= 2) return;
    const st = p.aside(clamp(s + du, 20, p.path.length - 20), near, far, kinds[i % kinds.length]);
    if (!st || out.some((q) => dist(q.at, st.lane) < 40 || q.place.name === st.place.name)) return;
    const there = p.roads.drive(start, st.center);
    let meet = s, back = Infinity;
    const reach = s - LEAD + 9 * (there / 12 + 6);
    for (const m of meets) {
      if (m > reach && m > meets[0]) continue;
      const d = p.roads.drive(st.center, p.on(m).at);
      if (d < back - 10) { back = d; meet = m; }
    }
    out.push({ at: st.lane, post: byStop(p.roads.sites, st), place: st.place, leg: (there + back) / 2, meet, offer: 0 });
  });
  return out.sort((x, y) => x.leg - y.leg);
}

function pair(all: Source[], T: Tale, most: number): Source[] {
  const ok = all.filter((q) => q.leg <= most), fit = (q: Source, i: number) => (T.offers[i].kinds.includes(q.place.kind) ? 0 : 20);
  const best = (list: Source[], cost: (q: Source) => number) => [...list].sort((x, y) => cost(x) - cost(y))[0];
  const one = best(ok, (q) => q.leg + fit(q, 0));
  if (!one) return [];
  const two = best(all.filter((q) => q.leg > one.leg + 8 && q.leg <= most + 25), (q) => Math.abs(q.leg - one.leg - 40) + fit(q, 1));
  return two ? [{ ...one, offer: 0 }, { ...two, offer: 1 }] : [{ ...one, offer: 1 }];
}

export const errand = kind<Plan>({
  id: 'errand', variants: Object.keys(ERRANDS), lead: LEAD, weight: 1.3, pairs: false, shares: true,
  plan(p) {
    const s = p.from + Math.min(20, (p.to - p.from) * 0.2);
    const last = Math.max(s, Math.min(s + 120, Math.max(p.to, s + 60), p.path.length - 215));
    const most = mix(170, 210, p.hard);
    const tries = order(p, Object.keys(ERRANDS));
    const all = sources(p, s, last, tries.flatMap((v) => ERRANDS[v].offers.map((o) => o.kinds)), !!p.variant);
    if (!all.length) return null;
    const cap = p.variant ? Math.max(most, all[Math.min(1, all.length - 1)].leg) : most;
    const options = tries.map((v) => ({ v, from: pair(all, ERRANDS[v], cap) })).filter((o) => o.from.length);
    if (!options.length || (!p.variant && options[0].from.length < 2 && p.rng() < 0.6)) return null;
    const worth = (o: (typeof options)[number]) => o.from.reduce((n, q) => n + 2 + (ERRANDS[o.v].offers[q.offer].kinds.includes(q.place.kind) ? 1 : 0), 0) - (p.used.includes(o.v) ? 10 : 0);
    const { v, from } = options.reduce((a, b) => (worth(b) > worth(a) ? b : a));
    const main = from[from.length - 1];
    return { s, at: main.at, place: main.place, variant: v, seconds: Math.round(clamp(parFor(main.leg), 16, 45)), data: { from } };
  },
  make(h, spot) {
    const V = spot.variant, T = ERRANDS[V], sh = h.sh;
    const src = spot.data.from.map((q) => ({ ...q, o: T.offers[q.offer], best: q.offer === 1, f: null as Figure | null, box: null as THREE.Object3D | null, color: q.offer ? GOLD : COOL }));
    type Src = (typeof src)[number];
    let offs: (() => void)[] = [];
    let phase: 'pick' | 'load' | 'back' = 'pick', got: Src | null = null, bumps = 0, bumpAt = -9, dwell = 0;
    const cook = new Patience();
    const fragile = V === 'snacks';
    const here = () => src.find((q) => within(h, q.at, 15));
    const nearest = () => [...src].sort((a, b) => dist(a.at, h.here) - dist(b.at, h.here))[0];
    const choice = () => src.find((q) => q.best !== other()) ?? src[0];
    const aboard = () => { if (phase !== 'load') return; phase = 'back'; sh.sound('pickup', 0.7); };
    const collect = (q: Src) => {
      if (phase !== 'pick') return;
      got = q; phase = 'load';
      for (const off of offs) off();
      h.hold(Math.max(h.lead.s, q.meet)); h.pace(1.4);
      sh.say(q.o.who, q.o.line);
      if (V === 'drummer') board(h, q.f, sh.ride, aboard, 5.5);
      else {
        if (present(h, q.f)) { q.f.face(h.here); q.f.act('handoff'); }
        if (q.box) scoop(h, q.box);
        h.later(0.6, aboard);
      }
    };
    const deliver = () => {
      const q = got!, par = parFor(q.leg);
      const time = timely(h.age, par + 6, h.hard, 0.7);
      const score = clamp((q.best ? 1 : 0.85) * time - bumps * 0.12, 0.4, 1);
      const c = sh.s.ground(h.lead.at, 4);
      if (V === 'confetti') sh.burst('confetti', c, { count: q.best ? 260 : 80, scale: q.best ? 2.6 : 1.2 });
      if (V === 'drummer') { sh.sound('bowl_brass', q.best ? 0.9 : 0.4); sh.sound('countdown_go', 0.6); }
      if (V === 'snacks') sh.sound('cheer', 0.8);
      h.done({
        score, spirit: q.best ? 0.22 : 0.06, pay: q.best ? 0.08 : 0.04, rush: q.best ? undefined : 15,
        title: V === 'drummer' ? `${q.o.who}’s on the drums!` : `Delivered ${q.o.what}!`,
        note: bumps > 1.5 ? 'Rather shaken up' : bumps > 0.3 ? 'A little sloshed' : q.best ? `From ${q.place.name}` : '+15 s on schedule',
        say: [MARSHAL, q.o.back], tags: [`errand-${V}`, q.best ? 'errand-best' : 'errand-quick'],
      });
    };
    const home = () => (got && h.lead.s < got.meet - 15 ? h.on(got.meet + 8).at : h.lead.at);
    const label = (q: Src) => `${q.o.what} (${q.best ? 'more spirit' : 'saves time'})`;

    return {
      prepare() {
        for (const q of src) {
          q.f = stand(h, q.post, q.at, look(h, V === 'drummer' ? '#f26a1b' : q.best ? '#e2457a' : '#6fb7ff', 'casual', q.o.who, q.o.who === 'Cook' ? 'cook' : V === 'drummer' ? 'drummer' : 'helper', V === 'drummer' ? null : groupOf(q.place?.name, false)), V === 'drummer' ? 'dance' : 'wave', friendly(h, q.o.who));
          if (T.model) q.box = fixed(h, T.model, [q.post[0] + 1, q.post[1] + 0.6], 0.4);
        }
      },
      begin() {
        h.pace(1.2); h.hold(Math.max(h.lead.s, Math.min(...src.map((q) => q.meet))));
        announce(h, V === 'drummer' ? 'Drummer missing!' : `Need ${T.what}!`, spot.place, T.call);
        if (src.length > 1) sh.also(MARSHAL, `Grab ${src[0].o.what} at ${src[0].place.name} to save time, or ${src[1].o.what} at ${src[1].place.name} to win hearts.`);
        else sh.also(MARSHAL, `Try ${src[0].place.name}.`);
        offs = src.map((q) => h.mark(q.at, label(q), q.color, T.icon));
      },
      tick(dt) {
        if (phase === 'pick') {
          const q = here();
          dwell = q && Math.abs(sh.ride.speed) < 3 ? dwell + dt : 0;
          if (q && dwell > 0.8) collect(q);
        } else if (phase === 'load') {
          if (V === 'drummer') sh.still(dt);
        } else if (within(h, h.lead.at, 28)) deliver();
      },
      goal: () => (phase === 'back' ? `Bring ${got!.o.what} to the lead float` : phase === 'load' ? `Picking up ${got!.o.what}` : src.length > 1 ? `Choose where to get ${V === 'drummer' ? 'a drummer' : T.what}` : `Get ${src[0].o.what} from ${src[0].place.name}`),
      hint: () => (phase === 'back' ? (fragile ? 'Pull up beside the lead float · bumps spill the food' : 'Pull up beside the lead float')
        : phase === 'load' ? 'Hold still' : src.map((q) => `${q.best ? 'Gold' : 'Blue'}: ${label(q)}`).join(' · ')),
      target: () => (phase === 'back' ? home() : phase === 'pick' ? nearest().at : undefined),
      paint() {
        if (phase === 'pick') for (const q of src) sh.beacon(q, q.at, 7, q.color, T.icon, true);
        if (phase === 'back') sh.beacon(spot, home(), 9, GOOD, 'check', true);
      },
      bar: () => (phase === 'back' && fragile ? { label: 'Food intact', value: clamp(1 - bumps * 0.25), color: bumps > 1.5 ? BAD : bumps > 0.3 ? WARN : GOOD } : undefined),
      act: () => { const q = phase === 'pick' ? here() : undefined; return q && { label: `Pick up ${q.o.what}`, run: () => collect(q) }; },
      crashed(force, o) {
        if (phase === 'back' && o && h.floats.some((f) => f.v === o) && force < 8) return true;
        if (phase === 'back' && fragile && force > 4 && h.age - bumpAt > 2) {
          bumpAt = h.age;
          const spill = ramp(force, 4, 14, 0.3, 1.2);
          bumps += spill;
          const q = cook.note(spill * 40, h.age, 1, 90);
          sh.panel.callout(spill > 0.8 ? 'Spilled a lot!' : 'Spilled a bit!', spill > 0.8 ? BAD : WARN, '', true);
          sh.chat(MARSHAL, speak(SPILLS, q.mood), 0);
        }
        return false;
      },
      pilot() {
        if (phase === 'pick') { const q = choice(); return go(h, q.at, { cruise: 20, keys: tap(h, 'KeyE', within(h, q.at, 14)) }); }
        if (phase === 'load') return stay(h);
        const to = home();
        return go(h, to, { keep: to === h.lead.at ? 18 : 6, cruise: fragile ? 17 : 20 });
      },
    };
  },
});
