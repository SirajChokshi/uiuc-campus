import { CARGO } from '../../packs/jobs/rules.ts';
import type { Cargo } from './api.ts';

type Extra = Omit<Cargo, keyof (typeof CARGO)[number]>;
const OLD: Record<string, Extra> = {
  dresser: { short: 'Dresser', size: 1, look: 'dresser', tags: ['wood', 'tall', 'heavy'], needs: {}, from: ['home', 'shop'], to: ['home'], knock: ['impact_wood', 'wood_break'], puff: ['debris', '#9a6a40'] },
  bookshelf: { short: 'Bookshelf', size: 1, look: 'bookshelf', tags: ['wood', 'paper', 'tall', 'heavy'], needs: {}, from: ['library', 'home', 'shop'], to: ['home', 'library', 'hall'], knock: ['impact_wood', 'wood_break'], puff: ['confetti', '#f4ecd8'] },
  fishtank: { short: 'Fish tank', size: 1, look: 'fishtank', tags: ['wet', 'glass', 'heavy'], needs: {}, from: ['lab', 'home', 'shop'], to: ['home', 'lab'], knock: ['splash', 'glass_break'], puff: ['splash', '#7fc8ff'] },
  cake: { short: 'Cake', size: 1, look: 'cake', tags: ['food', 'soft'], needs: {}, from: ['food', 'home'], to: ['home', 'hall', 'green'], knock: ['impact_soft', 'impact_soft'], puff: ['confetti', '#ffd1e0'] },
  dishes: { short: 'China', size: 1, look: 'dishes', tags: ['glass'], needs: {}, from: ['home', 'shop'], to: ['home', 'arts'], knock: ['dishes', 'glass_break'], puff: ['debris', '#f2f2f2'] },
  tv: { short: 'TV', size: 1, look: 'tv', tags: ['electric', 'glass', 'wide'], needs: {}, from: ['shop', 'home', 'lab'], to: ['home', 'hall'], knock: ['impact_plastic', 'glass_break'], puff: ['sparks', '#9fd0ff'] },
};

const NEW: Cargo[] = [
  { id: 'tuba', name: 'concert tuba', short: 'Tuba', weak: 'turns', size: 1, look: 'tuba', tags: ['loud', 'metal'], needs: {}, from: ['arts', 'sports'], to: ['arts', 'sports', 'home'],
    knock: ['impact_metal', 'impact_metal'], puff: ['sparks', '#ffd36a'],
    ask: 'Our tuba player graduated. The tuba stayed. Can you drive it?', line: 'It honks on sharp turns. Please don’t make it honk.',
    ouch: ['That was a B flat!', 'It’s playing by itself!', 'Mind the bell!'], chat: ['It’s older than the band director.', 'I once found a sandwich in there.'],
    happy: 'Still in tune! Mostly!', glum: 'Now it only plays jazz.' },
  { id: 'muffins', name: 'muffin brunch table', short: 'Brunch table', weak: 'brakes', size: 1, look: 'muffins', tags: ['food', 'soft'], needs: {}, from: ['food'], to: ['hall', 'green', 'home'],
    knock: ['impact_soft', 'impact_wood'], puff: ['confetti', '#e0b070'],
    ask: 'I set the whole brunch table at the wrong building.', line: 'Yes, the table comes too. Brake like you mean brunch.',
    ouch: ['The blueberry one!', 'Muffins in flight!', 'That’s the good jam!'], chat: ['Forty muffins. Six guests. I panicked.', 'The bran ones are for ballast.'],
    happy: 'Brunch is served, and nobody has to know.', glum: 'It’s a deconstructed brunch now.' },
  { id: 'suitcase', name: 'overstuffed suitcase', short: 'Suitcase', weak: 'bumps', size: 1, look: [{ prop: 'suitcase', k: 1.1 }], tags: ['soft', 'light'], needs: {}, from: ['home', 'hall'], to: ['home', 'hall'],
    knock: ['impact_plastic', 'impact_soft'], puff: ['confetti', '#2fb5c9'],
    ask: 'I packed for one weekend. I need a truck.', line: 'Three of us sat on it to close it. No bumps.',
    ouch: ['The zipper’s singing!', 'My socks have escaped!', 'That was my spare spare hoodie!'], chat: ['I brought four phone chargers and no phone.', 'There’s a lamp in there. Don’t ask.'],
    happy: 'Zipper intact! You’re a hero.', glum: 'Half my wardrobe lives on Green Street now.' },
  { id: 'boxes', name: 'tower of mystery boxes', short: 'Boxes', weak: 'turns', size: 1, look: [{ prop: 'boxes' }, { prop: 'box', at: [0.1, 0.88, 0], yaw: 0.4 }], tags: ['paper', 'light'], needs: {}, from: ['home', 'shop', 'hall'], to: ['home', 'hall'],
    knock: ['impact_soft', 'impact_soft'], puff: ['dust', '#c8a878'],
    ask: 'I labelled every box “misc”. Can you move them?', line: 'Keep them upright. I think one has soup in it.',
    ouch: ['Not the misc!', 'That one rattled!', 'Something in there meowed. Kidding!'], chat: ['One of those is just packing peanuts.', 'I’ve moved these four times without opening them.'],
    happy: 'All the misc, safe and sound!', glum: 'Well, now it’s extra misc.' },
];

export const CLASSICS: Cargo[] = CARGO.map((c) => ({ ...c, ...OLD[c.id] }));
export const STOCK: Cargo[] = [...CLASSICS, ...NEW];
export const cargoById = (id: string) => STOCK.find((c) => c.id === id)!;
