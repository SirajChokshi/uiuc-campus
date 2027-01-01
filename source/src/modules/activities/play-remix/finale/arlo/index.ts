import type { Member } from '../contract.ts';
import { budget } from './budget.ts';
import { glue } from './glue.ts';
import { ledger } from './ledger.ts';

export const arlo: Member = {
  who: 'arlo', color: '#4fd18b', icon: 'book',
  places: ['David Kinley Hall', 'Main Library', 'Mumford Hall', 'Henry Administration Building', 'Psychology Building', 'Davenport Hall', 'English Building'],
  theme: { name: 'The Great Returns Sale', claim: 'Arlo: First aboard sets the theme. I propose a fiscally responsible sale.', perk: '+6 s on every clock' },
  aboard: 'Arlo: Sir Acorn has claimed the roof again.',
  withChip: 'Arlo: I’ll ride with Chip. His mileage is tax deductible.',
  load: 'rider',
  stunts: { close: ['Arlo: For once, I approve of the risk.'], curb: ['Arlo: Is this a road? Spiritually, is this a road?'], air: ['Arlo: That jump was not in the budget!'] },
  banter: { crash: ['Arlo: That will cost about nine dollars.'], fast: ['Arlo: This is faster than I budgeted for.'], drift: ['Arlo: My calculator and I disagree with that turn.'], horn: ['Arlo: Honking is free. My favourite feature.'] },
  variants: [ledger, glue, budget],
};
