import type { Content } from '../../site.ts';
import { courts, curbside, gateway, pockets, west } from './layout.ts';
import { murals } from './murals.ts';
import { Planner } from './place.ts';
import { poles } from './poles.ts';
import { bizCurb } from './sites-biz.ts';

export default {
  views: [
    { name: 'plaza', eye: [-553, 1.9, -297], at: [-564, 1.6, -286.8] },
    { name: 'fifth-sixth', eye: [-322.5, 1.8, -305.2], at: [-334, 0.9, -301.5] },
    { name: 'court', eye: [-424.4, 1.9, -270.9], at: [-440, 1.3, -268.5] },
    { name: 'back-patio', eye: [-337.4, 2.1, -366], at: [-339, 1.4, -353] },
    { name: 'night', eye: [-426.5, 1.9, -263], at: [-440, 1.6, -272], time: 21 },
  ],
  plan(s) {
    const p = new Planner(s);
    p.reserve(-353, -294.5, 5);
    gateway(p);
    courts(p);
    pockets(p);
    murals(p);
    curbside(p);
    west(p);
    poles(p);
    bizCurb(p);
  },
} satisfies Content;
