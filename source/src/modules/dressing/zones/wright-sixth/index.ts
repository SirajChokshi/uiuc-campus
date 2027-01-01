import type { Content } from '../../site.ts';
import { coble, daniel, healey, johnCourt, johnWalk, sixthJohn, swanlund, turner, westJohn } from './layout.ts';
import { Placer } from './place.ts';

export default {
  views: [
    { name: 'john-walk', eye: [-195.5, 2.0, -174.6], at: [-170, 0.8, -177.6] },
    { name: 'john-court', eye: [-312.2, 1.9, -179.5], at: [-312, 1.5, -194], time: 21 },
    { name: 'turner-front', eye: [-232, 1.9, -180.5], at: [-220, 0.8, -189.5] },
    { name: 'daniel-lawn', eye: [-216.6, 2.1, -44.2], at: [-219, 0.5, -36], time: 10 },
    { name: 'healey-terrace', eye: [-268, 1.9, -399.5], at: [-259, 1.4, -406] },
  ],
  plan(s) {
    const P = new Placer(s);
    johnCourt(P); sixthJohn(P); swanlund(P); turner(P); johnWalk(P); daniel(P); healey(P);
    if (!P.low) { westJohn(P); coble(P); }
  },
} satisfies Content;
