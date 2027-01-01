import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Bar, CallDef, Dest, Errand, Icon, Outfit, Patient, Setting, Venue } from '../api.ts';
import { legTime } from '../model.ts';
import { destAt } from '../places.ts';
import { bumps, find, firstFit, paced, speedText, sway } from './common.ts';
import { patientRole } from '../people.ts';

type Limit = 'speed' | 'turns' | 'bumps';
type Whim = 'detour' | 'air' | 'favour';

interface Guest {
  id: string; title: string; at: Setting[]; outfit: Outfit; tag: string; limit: Limit; bar: string;
  what: string; hello: string; ride: string; thanks: string; ouch: string[]; no: string;
  whims: Whim[];
  wish: Setting[]; wishIcon: Icon; wishDo: string; wishAsk: string; wishYes: string;
  airDo: string; airAsk: string; airYes: string;
  favDo: string; favAsk: string; favYes: string;
}

const GUESTS: Guest[] = [
  {
    id: 'corndog', title: 'Corn dog champion', at: ['food', 'plaza'], outfit: 'casual', tag: 'Stuffed', limit: 'speed', bar: 'Tummy',
    what: 'won the corn dog contest', hello: 'Gently. I am now forty percent corn dog.', ride: 'Second place had eight. Amateur.', thanks: 'Tell the judges I’ll defend my title. Lying down.',
    ouch: ['Whoa! The corn dogs are unionizing!', 'Slow down! I can taste the mustard again!'], no: 'Fine. The champion suffers in silence. Loudly.',
    whims: ['detour', 'air'], wish: ['food', 'shop'], wishIcon: 'food', wishDo: 'Grab ginger ale', wishAsk: 'Swing by {d}! My friend has ginger ale waiting.', wishYes: 'Ahh. Bubbles of mercy.',
    airDo: 'Stop for fresh air', airAsk: 'Pull over a sec? I need air. Corn-free air.', airYes: 'Sweet, sweet oxygen. Drive on.',
    favDo: '', favAsk: '', favYes: '',
  },
  {
    id: 'carsick', title: 'Carsick freshman', at: ['dorm', 'study'], outfit: 'student', tag: 'Carsick', limit: 'turns', bar: 'Stomach',
    what: 'got carsick on a campus tour', hello: 'Wide turns, please. I’m begging on behalf of breakfast.', ride: 'Is it normal for buildings to wobble?', thanks: 'Solid ground. I will never leave you.',
    ouch: ['Not the corners! Anything but the corners!', 'My stomach took that turn after I did!'], no: 'Okay. I’ll just stare at the horizon and hum.',
    whims: ['air', 'favour'], wish: ['dorm'], wishIcon: 'bag', wishDo: '', wishAsk: '', wishYes: '',
    airDo: 'Stop for a breather', airAsk: 'Can we stop for a moment? Just till the world does.', airYes: 'The trees have stopped spinning. Mostly.',
    favDo: 'Roll down the window', favAsk: 'Could you roll my window down? It sticks a bit.', favYes: 'Fresh air! And one leaf. I accept the leaf.',
  },
  {
    id: 'diva', title: 'Stage diva', at: ['stage', 'plaza', 'study'], outfit: 'casual', tag: 'Diva', limit: 'bumps', bar: 'Composure',
    what: 'strained a vocal cord mid-aria', hello: 'No bumps, darling. This voice is insured for twelve dollars.', ride: 'This lighting is dreadful. Do you have a spotlight?', thanks: 'I shall recover. Dramatically.',
    ouch: ['Barbarian! My high C!', 'Was that a pothole or a critic?'], no: 'Ignored! In my own ambulance! I shall write a monologue.',
    whims: ['favour', 'detour'], wish: ['food', 'plaza', 'stage'], wishIcon: 'coffee', wishDo: 'Collect honey tea', wishAsk: 'My honey tea waits at {d}. Fetch it, chauffeur!', wishYes: 'Lukewarm. Acceptable. Barely.',
    airDo: 'Stop to compose', airAsk: 'Halt! I must compose myself.', airYes: 'Composed. Proceed.',
    favDo: 'Play their aria', favAsk: 'Put on my aria. The long one.', favYes: 'Listen to that range. That’s me, you know.',
  },
  {
    id: 'dizzy', title: 'Dizzy spinner', at: ['green', 'sport'], outfit: 'athlete', tag: 'Dizzy', limit: 'turns', bar: 'Balance',
    what: 'spun twenty times for a relay', hello: 'There are three of you. Hi, all three.', ride: 'Which way is left? Trick question. Everything is left.', thanks: 'You’re down to one of you. Progress!',
    ouch: ['Too spinny! Too spinny!', 'I’m back in the relay!'], no: 'Fine, I’ll count backwards. Nine, potato, seven.',
    whims: ['detour', 'favour'], wish: ['dorm', 'shop'], wishIcon: 'bag', wishDo: 'Pick up a lucky pillow', wishAsk: 'My lucky pillow is at {d}. Can we grab it?', wishYes: 'Lucky pillow acquired. The spinning respects it.',
    airDo: 'Stop for a breather', airAsk: 'Can we stop till the sky sits still?', airYes: 'Sky’s sitting. Let’s go.',
    favDo: 'Turn on the fan', favAsk: 'Hit the fan? It only works if you fiddle with it.', favYes: 'A breeze. A beautiful, non-spinning breeze.',
  },
];

const RULE: Record<Limit, (top: number) => string> = { speed: (t) => `Stay under ${speedText(t)}`, turns: (t) => `Gentle turns, under ${speedText(t)}`, bumps: (t) => `No grass or hard braking, under ${speedText(t)}` };
const AIR = 3, WINDOW = 14, FAVOUR_COST = 6;

interface Data { name: string; guest: Guest; dest: Dest | null; ride: number; via: Venue | null; extra: number }

export const fussy: CallDef<Data> = {
  kind: 'fussy', slot: 'open', variants: GUESTS.map((g) => g.id),
  plan(c) {
    const care = c.care[0].stop.center;
    return firstFit(c, 'fussy', GUESTS, (guest, loose) => {
      const venue = find(c, { settings: guest.at, accept: (v) => { const l = c.drive(v.stop.center, care); return l > 240 && l < 460; } }, false) ?? find(c, { settings: guest.at }, loose);
      if (!venue) return null;
      const here = venue.stop.center;
      let ride = c.drive(here, care), dest: Dest | null = null;
      if (!c.rough && (ride > 500 || ride < 200 || dist(here, care) < 170)) {
        const v = find(c, { settings: ['dorm', 'study', 'green'], from: here, near: 260, far: 400, avoid: [here], accept: (q) => dist(q.stop.center, here) > 180 && c.drive(here, q.stop.center) < 520 }, true);
        if (v) { dest = destAt(v, { id: `rest:${v.name}`, kind: v.setting === 'dorm' ? 'home' : 'other', worth: 1, perk: 'a quiet place to rest', icon: 'check' }); ride = c.drive(here, v.stop.center); }
      }
      const end = dest?.stop.center ?? care;
      let via: Venue | null = null, extra = 0;
      if (!c.rough && guest.whims.includes('detour')) {
        const cost = (v: Venue) => c.drive(here, v.stop.center) + c.drive(v.stop.center, end) - ride;
        const ok = (v: Venue) => { const x = cost(v); return x > 30 && x < 200 && c.drive(here, v.stop.center) > 110 && dist(v.stop.center, end) > 80; };
        const ask = { settings: guest.wish, from: here, near: 120, far: Math.max(260, ride * 0.8), avoid: [here, end], accept: ok };
        via = c.venue({ ...ask, fallback: false }) ?? c.venue({ ...ask, settings: ['food', 'shop', 'dorm', 'study', 'plaza', 'green', 'sport'], fallback: false }) ?? c.venue({ ...ask, from: [(here[0] + end[0]) / 2, (here[1] + end[1]) / 2], near: 60, far: 260, settings: ['food', 'shop', 'dorm', 'study', 'plaza', 'green', 'sport'], fallback: false });
        if (via) extra = Math.max(0, cost(via));
      }
      const name = c.name(patientRole(guest.id, venue.name, guest.outfit));
      return { kind: 'fussy', variant: guest.id, title: guest.title, venue, stop: venue.stop, icon: guest.limit === 'speed' ? 'food' : 'cross', radio: `${name} ${guest.what} at ${venue.name}. Drive gently.`, work: legTime(ride) * 1.1 + 8, end, data: { name, guest, dest, ride, via, extra } };
    });
  },
  make(d) {
    const { name, guest: g, dest, ride, via, extra } = d.data;
    const top = g.limit === 'speed' ? mix(17, 15, d.hard) : mix(19, 17, d.hard), fair = legTime(ride) * 1.15;
    const whims = g.whims.map((w): Whim => (w === 'detour' && !via ? 'air' : w)).filter((w, i, a) => a.indexOf(w) === i);
    let p: Patient, load = 0, over = 0, rode = 0, next = 0, whim: Whim | null = null, left = 0, span = 0, held = 0, job: Errand | null = null, gripe = -9, granted = 0, quick = 0, worn = 0;
    const fill = (s: string) => s.replace('{d}', via?.name ?? '');
    const goal = () => p.dests.reduce((m, q) => Math.min(m, dist(d.car, q.stop.lane)), Infinity);

    const close = (yes: boolean) => {
      if (!whim) return;
      const w = whim;
      whim = null; job?.cancel(); job = null; held = 0;
      d.chose(w, yes ? 'grant' : 'ignore');
      if (!yes) { d.say(name, g.no); return; }
      granted++;
      d.slack = (d.slack ?? 0) + (w === 'detour' ? legTime(extra) + 8 : w === 'air' ? 8 : 0);
      p.bonus += 0.08;
      d.soothe(p, 0.15);
      if (w === 'favour') d.addTime(-FAVOUR_COST);
      d.award(0.03, `${name} is pleased`, w === 'favour' ? `−${FAVOUR_COST}s` : '+comfort');
      d.say(name, w === 'detour' ? g.wishYes : w === 'air' ? g.airYes : g.favYes);
    };
    const ask = () => {
      whim = whims[next++]; held = 0;
      span = left = whim === 'detour' ? legTime(d.drive(d.car, via!.stop.center)) * 1.2 + 6 : WINDOW;
      d.sound('notify', 0.6);
      if (whim === 'detour') {
        d.say(name, fill(g.wishAsk));
        d.tell(`${name} wants a detour`, `${g.wishDo} at ${via!.name}`, 'info');
        job = d.errand({ text: `${g.wishDo} at ${via!.name}`, label: `${g.wishDo} · tip`, at: via!.stop.center, how: 'pass', radius: 14, optional: true, priority: 0.5, suggest: () => p.comfort > 0.45 && d.time > left + fair * 0.6, icon: g.wishIcon, color: WARN, run: () => close(true) });
      } else if (whim === 'air') { d.say(name, g.airAsk); d.tell(g.airDo, 'Optional: stop for a moment', 'info'); }
      else { d.say(name, g.favAsk); d.tell(g.favDo, 'Optional favour', 'info'); }
    };

    return {
      start() {
        p = d.patient({ name, outfit: g.outfit, tag: g.tag, fragile: 1.5, comfort: 0.9, bonus: -0.12, dests: [dest ?? d.care[0]], pose: g.limit === 'bumps' ? 'idle' : 'sit_ground', lines: { hello: g.hello, ride: g.ride, thanks: g.thanks, ouch: g.ouch } });
      },
      boarded() {
        p.rideDrain = (mix(0.32, 0.42, d.hard) / Math.max(20, fair)) / Math.max(1e-4, p.drain);
        d.later(2.2, () => d.tell(RULE[g.limit](top), `${name} is particular`, 'warn'));
      },
      tick(dt) {
        if (p.state !== 'aboard') return;
        rode += dt;
        const q = rode < fair * 1.1 ? (granted ? 0.02 : 0.06) : 0;
        p.bonus += q - quick; quick = q;
        const f = d.feel, now = Math.max(f.speed / top, g.limit === 'speed' ? 0 : g.limit === 'turns' ? sway(f) / 0.8 : bumps(f) / 0.85);
        load += (now - load) * (1 - Math.exp(-dt * 3));
        if (load > 1) {
          over += dt;
          const k = Math.min(1, load - 1 + 0.2) * dt;
          d.soothe(p, -k * 0.06);
          const w = Math.min(0.25 - worn, k * 0.05);
          worn += w; p.bonus -= w;
          if (over > 0.8 && rode - gripe > 9) { gripe = rode; d.chat(name, d.any(g.ouch)); }
        } else over = 0;
        if (whim) {
          left -= dt;
          if (whim === 'air') { held = f.speed < 1.5 ? held + dt : Math.max(0, held - dt); if (held >= AIR) close(true); }
          if (whim && left <= 0 && held <= 0) close(false);
        } else if (next < whims.length && rode > (next ? Math.max(9, fair * 0.3) : 3) && goal() > (next ? 70 : 40)) ask();
      },
      dropped() {
        if (whim) { d.chose(whim, 'ignore'); whim = null; job?.cancel(); }
        if (quick) d.addTime(8);
      },
      lost() { whim = null; job?.cancel(); },
      act: { label: () => `${g.favDo} (−${FAVOUR_COST}s)`, ready: () => whim === 'favour' && p.state === 'aboard', run: () => close(true), auto: (bold) => !bold },
      bars() {
        if (p.state !== 'aboard') return [];
        const out: Bar[] = [{ label: g.bar, value: clamp(load / 1.5), color: load > 1 ? BAD : load > 0.8 ? WARN : GOOD, text: g.limit === 'speed' || d.feel.speed > top ? `${speedText(d.feel.speed)} / ${speedText(top)}` : load > 1 ? 'Too rough!' : 'Steady', urgent: load > 1 }];
        if (whim) out.push({ label: whim === 'detour' ? g.wishDo : whim === 'air' ? g.airDo : g.favDo, value: held > 0 ? held / AIR : left / span, color: held > 0 ? GOOD : COOL, text: held > 0 ? 'Hold still' : `${Math.ceil(left)}s` });
        return out;
      },
      hint() {
        if (p.state !== 'aboard' || !d.driving) return '';
        if (whim === 'air') return `Stop for ${AIR}s to please ${name}, or keep going`;
        if (whim === 'favour') return `[E] ${g.favDo} for a tip, or ignore it`;
        if (whim === 'detour') return `Drive past ${via!.name} for a tip, or skip it`;
        return `${RULE[g.limit](top)}${d.kits && p.comfort < 0.7 ? ' · [E] first aid' : ''}`;
      },
      advise(bold) {
        if (p.state !== 'aboard') return null;
        if (bold) {
          const q = [...p.dests].sort((a, b) => dist(d.car, a.stop.lane) - dist(d.car, b.stop.lane))[0];
          return { to: q.stop.lane, stop: true, cruise: 24 };
        }
        if (whim === 'air') return { wait: true };
        const cruise = g.limit === 'speed' ? top - 2.5 : 14;
        if (whim === 'detour' && via && extra < 260) return { to: via.stop.center, stop: false, cruise, gentle: true };
        return paced(d, cruise, true);
      },
    };
  },
};
