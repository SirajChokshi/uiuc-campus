import type { CallDef, Dest, Outfit, Setting } from './api.ts';
import { legTime } from './model.ts';
import { destAt } from './places.ts';
import { patientRole } from './people.ts';

interface Tale { id: string; at: Setting[]; what: string; hello: string; ride: string; thanks: string; outfit: Outfit; wish: Setting[]; ask: string; perk: string; home: string }
const TALES: Tale[] = [
  { id: 'owngoal', at: ['sport', 'green'], what: 'twisted an ankle celebrating a goal', hello: 'Funny thing. It was an own goal.', ride: 'Do you think the replay caught my good side?', thanks: 'Tell my team I was brave!', outfit: 'athlete', wish: ['food'], ask: 'Skip the clinic? Victory waffles at {d}?', perk: 'waffles, big tip', home: 'Waffles fix everything. Science.' },
  { id: 'cram', at: ['study'], what: 'crammed for 40 hours straight', hello: 'Is it Tuesday? You look like Tuesday.', ride: 'I solved calculus in a dream. Then it unsolved.', thanks: 'I’m going to sleep until graduation.', outfit: 'student', wish: ['dorm'], ask: 'I just need my bed. {d}, please?', perk: 'a nap, +15s', home: 'My pillow. My beautiful, beautiful pillow.' },
  { id: 'worm', at: ['stage', 'dorm', 'plaza'], what: 'pulled something doing the worm', hello: 'The worm. It was the worm.', ride: 'In my head, everyone was clapping.', thanks: 'I’m retiring from the dance floor. Till Friday.', outfit: 'casual', wish: ['dorm'], ask: 'Take me home to {d} before anyone posts the video.', perk: 'hide at home, +15s', home: 'Nobody saw that. Delete nothing. I mean everything.' },
  { id: 'futon', at: ['dorm'], what: 'lost a wrestling match with a futon', hello: 'My roommate said it was a one-person job.', ride: 'The futon’s fine, by the way. Smug, even.', thanks: 'From now on I sleep on the floor. Loyal floor.', outfit: 'casual', wish: ['shop'], ask: 'I only need an ice pack. {d} has those!', perk: 'ice pack, big tip', home: 'Frozen peas. Nature’s ice pack.' },
  { id: 'funrun', at: ['green', 'sport'], what: 'ran a 10K on an empty stomach', hello: 'They called it a fun run. Liars.', ride: 'If you pass a waffle, stop. That is an order.', thanks: 'From now on I only sprint to brunch.', outfit: 'athlete', wish: ['food'], ask: 'Forget the doctor. {d}. Food. Now-ish.', perk: 'brunch, big tip', home: 'I can smell pancakes. I’m healed.' },
  { id: 'frisbee', at: ['green', 'plaza'], what: 'jammed a finger catching a frisbee', hello: 'In my defense, I did catch it.', ride: 'Silver lining: nine fully operational fingers.', thanks: 'High five! Actually, let’s not.', outfit: 'athlete', wish: ['study'], ask: 'I’ve got a quiz at {d}. Drop me there?', perk: 'make the quiz, +15s', home: 'I’ll bubble in the answers with my left hand.' },
  { id: 'books', at: ['study', 'shop'], what: 'carried a whole semester in one trip', hello: 'Organic chemistry. All nine volumes.', ride: 'Knowledge is power. Power is heavy.', thanks: 'E-books from now on. And naps.', outfit: 'student', wish: ['dorm'], ask: 'Could you just take me and the books to {d}?', perk: 'door to door, big tip', home: 'Home! The books can carry themselves upstairs.' },
  { id: 'brainfreeze', at: ['food', 'shop', 'plaza'], what: 'won a milkshake speed contest', hello: 'My brain is a snow cone.', ride: 'Was it worth it? Ask me when my eyebrows thaw.', thanks: 'Champion. Slightly frosty champion.', outfit: 'casual', wish: ['study', 'dorm'], ask: 'Drop me at {d}? I promised to show off the trophy.', perk: 'victory lap, +15s', home: 'Behold! The trophy! Ow, my forehead.' },
  { id: 'encore', at: ['stage', 'plaza'], what: 'took one bow too many', hello: 'Twelve curtain calls. My back filed a complaint.', ride: 'The understudy is thrilled. I can hear it from here.', thanks: 'And… scene.', outfit: 'casual', wish: ['food'], ask: 'The cast party is at {d}. The show must go on!', perk: 'cast party, big tip', home: 'Save me a seat. A soft one.' },
];

interface Data { name: string; tale: Tale; wish: Dest | null }

export const classic: CallDef<Data> = {
  kind: 'classic', slot: 'open', variants: TALES.map((t) => t.id),
  plan(c) {
    const asked = TALES.find((t) => t.id === c.variant);
    const order = TALES.map((t) => ({ t, k: c.rng() })).sort((a, b) => a.k - b.k).map((q) => q.t).filter((t) => !c.before.some((b) => b.variant === t.id));
    const want = asked ?? order[0] ?? TALES[0];
    const venue = c.venue({ settings: want.at });
    if (!venue) return null;
    const tale = asked ?? (venue.setting === 'street' || want.at.includes(venue.setting) ? want : TALES.find((t) => t.at.includes(venue.setting)) ?? want);
    const name = c.name(patientRole(tale.id, venue.name, tale.outfit)), here = venue.stop.center, back = c.drive(here, c.care[0].stop.center);
    let wish: Dest | null = null;
    if (!c.rough) {
      const v = c.venue({ settings: tale.wish, from: here, near: 160, far: Math.max(320, Math.min(520, back * 1.1)), avoid: [here], fallback: false });
      if (v) {
        const tip = tale.perk.includes('tip');
        wish = destAt(v, { id: `wish:${v.name}`, kind: v.setting === 'dorm' ? 'home' : 'other', worth: tip ? 0.95 : 0.92, perk: tale.perk, thanks: tale.home, icon: v.setting === 'food' ? 'food' : v.setting === 'shop' ? 'bag' : v.setting === 'study' ? 'book' : 'check', ...(tip ? { pay: 0.08 } : { time: 15 }) });
      }
    }
    return { kind: 'classic', variant: tale.id, title: 'Clumsy student', venue, stop: venue.stop, radio: `${name} ${tale.what} at ${venue.name}.`, work: legTime(Math.min(back, 600)) + 6, end: c.care[0].stop.center, data: { name, tale, wish } };
  },
  make(d) {
    const { name, tale, wish } = d.data;
    return {
      start() { d.patient({ name, outfit: tale.outfit, dests: wish ? [{ ...d.care[0], worth: 0.95 }, wish] : [...d.care], lines: { hello: tale.hello, ride: tale.ride, thanks: tale.thanks } }); },
      boarded() { if (wish) d.later(3.5, () => d.say(name, tale.ask.replace('{d}', wish.name))); },
    };
  },
};
