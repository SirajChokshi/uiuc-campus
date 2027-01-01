import { mix } from '../../../packs/jobs/rules.ts';
import type { RideLook } from '../looks.ts';
import type { Variant } from './rules.ts';
import { say, type Plan, type Show } from './show.ts';
import type { Prop, Section } from './stage.ts';

const size = (s: Show) => (s.h.sh.low ? 4 : 7);
const gang = (s: Show): RideLook[] => (s.h.hard > 0.5 ? ['raiderScooter', 'raiderCar', 'raiderScooter'] : ['raiderScooter', 'raiderScooter', 'raiderScooter']);

function duel(): Plan {
  let c: Section[] = [];
  return {
    rides: ['raiderScooter', 'raiderScooter', 'raiderScooter', 'raiderScooter'],
    stage(s) {
      const { start, halt, side } = s.L;
      c = [s.st.section(start + 45, side, size(s), 0), s.st.section(mix(start, halt, 0.6), -side, size(s), 1), s.st.section(halt + 4, side, size(s) + 1, 2), s.st.section(s.L.stand - 4, -side, size(s), 3)];
      s.st.float(start + 80);
    },
    script(s) {
      return {
        open: `It’s a float-off at ${s.where}! Warm up the crowd, then drown out every kazoo solo.`,
        good: 'Ten out of ten! I’d give eleven but the card only goes to ten.',
        poor: 'Hear that? That’s the sound of victory. It’s mostly kazoo.',
        rival: () => Math.max(s.h.lead.s + 40, Math.min(s.h.pos + 24, s.h.lead.s + 70)),
        beats: [
          { goal: 'Warm up the crowd', max: 8, min: 6, open: 1, every: 1.5, tasks: [s.hype(c[0], 'chant', 7), s.hype(c[1], 'honk', 7)] },
          { goal: 'Drown out the rival’s solos', call: 'Kazoo solo incoming!', note: 'Drown it out with confetti', alarm: true, say: say('r', 'Maestro, my solo! Bzzzzz-wahhh!'), max: 10, min: 8, open: 1, every: 4, tasks: [s.solo(4), s.solo(4)] },
          { goal: 'Fend off the last raid', call: 'One last raid!', note: 'Keep them off the floats', alarm: true, say: say('m', 'They’re going for the floats in front of the judges! Stop them!'), max: 10, tasks: [s.assault(s.heat.raiders, gang(s), 10)] },
          { goal: 'Give the judges a grand finale', call: 'Grand finale!', note: 'Salute your floats', say: say('j', 'Impress us. We are very hard to impress.'), max: 10, open: 2, every: 1, tasks: [s.salute(4, 6, 'Grand salute!'), s.hype(c[2], 'chant', 9), s.dazzle(2, 5)] },
        ],
      };
    },
  };
}

function sprint(): Plan {
  let c: Section[] = [], k: Prop[] = [];
  return {
    rides: ['raiderScooter', 'raiderScooter', 'raiderScooter', 'raiderScooter'],
    stage(s) {
      const { start, halt, side } = s.L, at = (f: number) => mix(start + 45, halt + 6, f);
      const big = s.st.real('kazoo') ? 1 : 1.2, decoy = s.st.real('kazoo') ? 'kazoo' as const : 'balloons' as const;
      c = [0, 0.36, 0.7, 1].map((f, i) => s.st.section(at(f), i % 2 ? -side : side, size(s), i, i === 1 || i === 2));
      k = [0.18, 0.53, 0.86].map((f, i) => s.st.prop(decoy, at(f), i % 2 ? side : -side, big));
      s.st.float(start + 70);
    },
    script(s) {
      return {
        open: 'The kazoos are racing us to the judges and stealing every crowd! Chase them down!',
        good: 'Fast, loud and covered in confetti. My three favourite things.',
        poor: 'First to the judges, first in their hearts. Toot toot!',
        rival: () => Math.max(s.h.pos + 40, s.L.start + 70 + s.h.age * 5),
        beats: [
          {
            goal: 'Chase the rivals down the stretch', max: 15, min: 11, open: 2, every: 2.4,
            tasks: [s.hype(c[0], 'chant', 8), s.pop(k[0], 8), s.hype(c[1], 'honk', 8, true), s.pop(k[1], 8), s.hype(c[2], 'chant', 8, true)],
            tick() { for (const x of c.slice(1, 3)) if (!x.won && !x.stolen && s.st.rivalS > x.s) { s.st.steal(x); s.st.purple(x.at, 0.8); } },
          },
          { goal: 'Beat back the ambush', call: 'Ambush!', note: 'Raiders cutting in', alarm: true, say: say('r', 'Surprise! We know a shortcut!'), max: 10, tasks: [s.assault(s.heat.raiders, gang(s), 10)] },
          { goal: 'Finish strong before the judges', call: 'Final stretch!', note: 'Catch the rival float', say: say('m', 'Last stretch! Give it everything!'), max: 12, open: 2, every: 1.5, tasks: [s.pop(k[2], 8), s.hype(c[3], 'honk', 9), { ...s.solo(6), call: 'Outshine the rival float!', hint: 'Outshine the rival float [Fire]', won: 'Outshone!', lost: 'The rivals outshone us' }] },
        ],
      };
    },
  };
}

function siege(): Plan {
  let c: Section[] = [], k: Prop[] = [];
  return {
    rides: ['raiderScooter', 'raiderScooter', 'raiderVan', 'raiderScooter', 'raiderScooter'],
    stage(s) {
      const { halt, stand, side } = s.L, big = s.st.real('kazoo') ? 1 : 1.2, decoy = s.st.real('kazoo') ? 'kazoo' as const : 'balloons' as const;
      c = [s.st.section(halt - 45, side, size(s), 0, true), s.st.section(halt - 18, -side, size(s), 1, true), s.st.section(stand - 14, side, size(s) + 1, 2, true)];
      k = [s.st.prop(decoy, halt - 30, -side, big), s.st.prop(decoy, halt - 6, side, big), s.st.prop(decoy, stand + 4, -side, big)];
      s.st.float(s.L.rival - 6);
      for (const x of c) s.st.steal(x);
    },
    script(s) {
      const n = s.heat.raiders;
      return {
        open: `The kazoos have taken over ${s.where}! Win that crowd back before the judges sit down.`,
        good: 'You held the line and looked fabulous doing it. Champions!',
        poor: 'This is kazoo territory now. We have a flag and everything.',
        rival: () => s.L.rival,
        beats: [
          { goal: 'Win back the stolen crowds', max: 9, min: 7, open: 1, every: 2, tasks: [s.hype(c[0], 'cheer', 7, true), s.hype(c[1], 'honk', 7, true), s.hype(c[2], 'cheer', 7, true)] },
          { goal: s.st.real('kazoo') ? 'Clear the kazoos off the judges’ stand' : 'Clear their balloons off the judges’ stand', call: s.st.real('kazoo') ? 'Giant kazoos!' : 'Rival balloons!', note: 'Pop them before the judges look', max: 9, min: 6, open: 2, every: 2, tasks: k.map((p) => s.pop(p, 7)) },
          { goal: 'Hold off the raid', call: 'Here they come!', note: 'Guard the floats', alarm: true, say: say('m', 'They’re storming the floats! Hold the line!'), max: 8, tasks: [s.assault(2, ['raiderScooter'], 8, 0.45)] },
          {
            goal: 'Dazzle the judges and stop the van', call: 'The big kazoo van!', note: 'And the judges want a show', alarm: true, say: say('j', 'We’d love a finale. Preferably without that van in it.'), max: 11,
            tasks: [s.assault(n - 1, ['raiderVan', 'raiderScooter'], 11, 0.55), s.dazzle(4, 9, 'Dazzle the judges!')],
          },
        ],
      };
    },
  };
}

export const PLANS: Record<Variant, { make(): Plan; span: number; flank: boolean }> = {
  duel: { make: duel, span: 140, flank: false },
  sprint: { make: sprint, span: 175, flank: true },
  siege: { make: siege, span: 100, flank: false },
};
