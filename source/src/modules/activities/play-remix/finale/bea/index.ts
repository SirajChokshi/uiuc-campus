import type { Member } from '../contract.ts';
import { flyers } from './flyers.ts';
import { monologue } from './monologue.ts';
import { overture } from './overture.ts';

export const bea: Member = {
  who: 'bea', color: '#b58cff', icon: 'photo',
  places: ['Lincoln Hall', 'Smith Memorial Hall', 'Krannert Center for the Performing Arts', 'Foellinger Auditorium', 'Gregory Hall', 'The Sousa Archives and Center for American Music', 'Davenport Hall'],
  theme: { name: 'Opening Night', claim: 'Bea: Darling, first in the car directs. Tonight we premiere!', perk: '+2 s more per roadside cheer' },
  aboard: 'Bea: And scene! Drive, darling.',
  withChip: 'Bea: A chauffeur? Finally, the treatment I deserve.',
  stunts: { slide: ['Bea: Now that is choreography!'], air: ['Bea: Gerald has taken flight! Where are the wires?'], close: ['Bea: Darling, that was a very intimate scene.'] },
  banter: { crash: ['Bea: Very avant-garde parking.'], fast: ['Bea: Faster! My hair has never looked this windswept!'], drift: ['Bea: A pirouette! On four wheels!'], horn: ['Bea: Yes, announce me!'] },
  variants: [overture, monologue, flyers],
};
