import type { XZ } from '../../../../../core/data.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { kit } from '../../../plan.ts';
import { mix } from '../../../packs/jobs/rules.ts';
import { GOLD, kind, MARSHAL, RIVALS, type PlaceKind, type Rail } from '../api.ts';
import { onRoute } from '../route.ts';
import { any, flee, foiled, grudge, Heat, HOW, landed, onto, order, overdue, giveUp, puff, PURPLE, purpleCar, skip, timed, toot, tries, turnOff } from './common.ts';

type Loot = 'banner' | 'trophy' | 'decoy';
const LOOT: Record<Loot, PlaceKind[]> = { banner: ['quad', 'class', 'library', 'arts', 'street'], trophy: ['sports', 'greek', 'engineering'], decoy: ['shops', 'food', 'dorm', 'street'] };
const TEXT: Record<Loot, { what: string; car: VehicleKind; icon: Icon; cry: string; taunt: string; won: string }> = {
  banner: { what: 'banner', car: 'hatchback', icon: 'intro', cry: 'They snatched our parade banner!', taunt: 'This banner says KAZOO now! Well, it will!', won: 'Our banner! Only slightly kazoo-scented.' },
  trophy: { what: 'trophy', car: 'sports', icon: 'collectibles', cry: 'They grabbed the golden trophy!', taunt: 'Finders keepers! We found it in your hands!', won: 'The trophy is safe. It’s plastic, but still.' },
  decoy: { what: 'confetti stash', car: 'van', icon: 'bag', cry: 'They took our confetti and sent out a decoy!', taunt: 'Guess which car has the sparkles!', won: 'You saw right through that decoy!' },
};

interface Plan { run: Path; j: number; other: Path | null }

const getaway = (route: Path, from: number, way: Path) => onto(route, from, way);

export const prank = kind<Plan>({
  id: 'prank', variants: ['banner', 'trophy', 'decoy'], lead: 75, weight: 1.8,
  plan(p) {
    const here = p.place(p.on((p.from + p.to) / 2).at).kind;
    for (const v of order(p, LOOT, here)) {
      const t = turnOff({ ...p, from: Math.max(p.from + 30, 170), to: Math.max(p.to, p.from + 120, 260) }, 340);
      if (!t || t.s < 150) return null;
      let other: Path | null = null;
      if (v === 'decoy') {
        for (const s of [t.s + 90, t.s - 90, t.s + 50]) {
          const w = s > 150 && s < p.path.length - 60 ? p.branch(s, 200) : null;
          if (w && Math.abs(p.path.project(w.points[0].at).s - t.s) < 130 && dist(w.sample(80).at, t.way.sample(80).at) > 50) { other = w; break; }
        }
        if (!other && t.s + 160 < p.path.length) other = kit.trim(p.path, t.s + 20, Math.min(p.path.length - 5, t.s + 200));
        if (!other && !p.variant) continue;
      }
      const s = Math.min(t.s, other ? p.path.project(other.points[0].at).s : Infinity);
      return { s, at: p.on(s).at, place: p.place(t.way.sample(150).at), variant: v, seconds: 26, data: { run: t.way, j: t.s, other } };
    }
    return null;
  },
  make(h, spot) {
    const v = spot.variant as Loot, T = TEXT[v], sh = h.sh, { run, other } = spot.data;
    let thief: Heat | null = null, decoy: Rail | null = null, trail = 0, fooled = 0, found = v !== 'decoy' || !other, gone = false;
    const need = mix(11, 14, h.hard), top = mix(12, 14.5, h.hard) + (v === 'trophy' ? 1.5 : 0);

    const park = (way: Path, s: number, car: VehicleKind, side: number) => {
      const path = getaway(h.path, s, way), r = purpleCar(h, car, path);
      if (r) r.park(side * Math.max(2.4, Math.min(3.4, onRoute(h.path, s).width / 2 - 1.3)));
      return r;
    };
    return {
      prepare() {
        const first = Math.min(spot.data.j, other ? h.path.project(other.points[0].at).s : Infinity);
        const r = park(run, first - 25, T.car, 1);
        if (r) { thief = new Heat(h, r, need, top); thief.least = 11; }
        if (other) decoy = park(other, first - 32, 'van', -1);
      },
      begin() {
        if (!thief) return;
        h.pace(0.5);
        thief.on = true; thief.r.side = 0; thief.r.speed = 9;
        if (decoy) { decoy.cruise = top; decoy.side = 0; decoy.speed = 9; }
        puff(h, h.lead.at); toot(h, thief.r.at);
        for (const c of h.lead.crew) c.act('gasp');
        sh.alarm(`${T.what[0].toUpperCase() + T.what.slice(1)} stolen!`, RIVALS.name.replace('the ', 'The '), 'notify');
        sh.say(MARSHAL, `${grudge(h, `It’s ${RIVALS.name}!`)} ${T.cry}`);
        sh.also(RIVALS.short, T.taunt);
      },
      tick(dt) {
        if (!thief) { skip(h); return; }
        const r = thief.r;
        thief.tick(dt);
        if (!found && decoy) {
          if ((trail -= dt) <= 0) { trail = 0.8; puff(h, r.at, GOLD, 25); }
          const split = dist(r.at, decoy.at) > 30, dd = dist(h.here, decoy.at);
          if (split && dd < 22 && dd < thief.d) fooled += dt;
          if ((split && thief.d < 30 && thief.d < dd) || fooled > 2.5 || h.age > 16) {
            found = true; flee(h, decoy, 16);
            if (fooled > 2.5) { sh.alarm('Decoy!', 'The other van has the confetti', 'buzzer'); sh.say(RIVALS.short, 'Wrong van! This one’s full of kazoos!'); }
            else sh.cheerUp('Found the real thieves!', 'Follow the sparkles');
          }
        }
        if (thief.beaten) {
          gone = true; giveUp(h, r); puff(h, r.at, GOLD, 120); sh.sound('collect', 0.8);
          const s = Math.max(0.5, timed(h.age, 26, 52, 0.6) - (fooled > 2.5 ? 0.15 : 0));
          h.done(foiled(s, `${T.what[0].toUpperCase() + T.what.slice(1)} recovered!`, thief.note, T.won));
        } else if (r.done || overdue(h, 50)) {
          flee(h, r, 16);
          h.done(landed(`They kept the ${T.what}`, `Escaped toward ${spot.place.name}`, any(['We’ll draw a new one in crayon.', 'I want it known that I booed.'], h.rng)));
        }
      },
      goal: () => (found ? `Get the ${T.what} back from ${RIVALS.name}` : 'Find which van has the confetti'),
      hint: () => (found ? HOW : 'Follow the van trailing gold sparkles'),
      target: () => thief?.r.at,
      veiled: () => !found,
      paint(fx) {
        if (!thief) return;
        sh.beacon(thief, thief.r.at, 5, found ? PURPLE : GOLD, found ? T.icon : 'search', found);
        if (!found && decoy) sh.beacon(decoy, decoy.at, 5, PURPLE, 'search', false);
        if (found) {
          const r = thief.r, pts: XZ[] = [];
          for (let u = r.s + 6; u < Math.min(r.path.length, r.s + 70); u += 6) pts.push(r.path.sample(u).at);
          if (pts.length > 1) fx.guide(pts, PURPLE, 1.4, r.s);
        }
      },
      bar: () => (thief ? { label: 'Wearing them down', value: thief.value, color: PURPLE, text: `${Math.round(thief.r.path.length - thief.r.s)} m to escape` } : undefined),
      honk: () => !!thief?.honk(),
      crashed: (_f, o) => !!thief?.crash(o) || (!!o && o === decoy?.v),
      pilot: () => (thief ? thief.pilot() : {}),
      end() { if (thief && !gone) flee(h, thief.r, 14); if (decoy && !found) flee(h, decoy, 14); },
    };
  },
});
