import type { Cargo, Part } from '../api.ts';
import { cargoById } from '../cargo.ts';

const row = (prop: string, xs: number[], o: Omit<Part, 'prop' | 'at'> = {}, y = 0, z = 0): Part[] => xs.map((x) => ({ prop, ...o, at: [x, y, z] }));


export const WIDE: Cargo[] = [
  { id: 'routes-library', name: 'whole dorm library', short: 'Dorm library', weak: 'turns', size: 3, tags: ['wide', 'wood', 'paper', 'heavy'], needs: {},
    look: [...row('bookshelf', [-1.25, -0.42, 0.42, 1.25]), ...row('boxes', [-0.9, 0.9], { k: 0.8 }, 0, 0.65)],
    from: ['library', 'home'], to: ['home', 'library', 'hall'], knock: ['impact_wood', 'wood_break'], puff: ['confetti', '#f4ecd8'],
    ask: 'We glued four bookshelves together. It’s one shelf now.', line: 'It’s wider than most doors. We learned that today.',
    ouch: ['The poetry section!', 'That’s a whole genre on the floor!', 'Mind the wings!'],
    chat: ['We call it the Great Wall of Reading.', 'Nobody has finished a single one of these.'],
    happy: 'Every shelf in order! You’re getting a library card.', glum: 'It’s four bookshelves again. Progress?' },
  { id: 'routes-wall', name: 'triple-screen cinema', short: 'Cinema wall', weak: 'bumps', size: 3, tags: ['wide', 'electric', 'glass'], needs: {},
    look: [{ prop: 'tv', at: [0, 0, 0], k: 1.1 }, { prop: 'tv', at: [-1.35, 0, 0.25], k: 0.85, yaw: 0.35 }, { prop: 'tv', at: [1.35, 0, 0.25], k: 0.85, yaw: -0.35 }, ...row('crate', [-0.6, 0.6], { k: 0.7 }, 0, -0.75), { prop: 'crate', at: [0, 0, -0.1], stretch: [2.6, 0.3, 1.2] }],
    from: ['shop', 'lab', 'home'], to: ['home', 'hall', 'sports'], knock: ['impact_plastic', 'glass_break'], puff: ['sparks', '#9fd0ff'],
    ask: 'We bought three TVs and bolted them into one. Can you haul it?', line: 'Watch the edges. There are a lot of edges.',
    ouch: ['The left screen!', 'That’s a dead pixel the size of a pizza!', 'Our surround vision!'],
    chat: ['We mostly watch one cooking show on it.', 'The remote has its own remote.'],
    happy: 'Front row seat for you, forever!', glum: 'It’s a one-and-a-half-screen cinema now.' },
  { id: 'routes-buffet', name: 'banquet buffet', short: 'Buffet', weak: 'brakes', size: 3, tags: ['wide', 'food'], needs: {},
    look: [...row('muffins', [-1.15, 1.15], { k: 0.95 }), { prop: 'cake', at: [0, 0, 0], k: 1.2 }, ...row('dishes', [0], { k: 0.9 }, 0, 0.9)],
    from: ['food', 'home'], to: ['hall', 'green', 'arts'], knock: ['dishes', 'impact_soft'], puff: ['confetti', '#ffd1e0'],
    ask: 'The caterer set up the buffet here by mistake. All of it.', line: 'Three tables wide. Please don’t redecorate the street with muffins.',
    ouch: ['The dessert wing!', 'Muffins overboard!', 'That was the fancy end!'],
    chat: ['I counted the muffins. Twice.', 'Is it wrong that I’m hungry already?'],
    happy: 'The buffet lives! Grab a plate.', glum: 'We’ll call it a scattered tasting menu.' },
];

export const TALL: Cargo[] = [
  { id: 'routes-mascot', name: 'giant mascot trophy', short: 'Big trophy', weak: 'turns', size: 3, tags: ['tall', 'heavy'], needs: {},
    look: [{ prop: 'crate', at: [0, 0, 0], stretch: [2.4, 0.6, 1.6] }, { prop: 'trophy', at: [0, 0.5, 0], k: 1.3 }, ...row('pennant', [-1.15, 1.15], { k: 1.8 }, 0.5, 0.3)],
    from: ['sports', 'hall'], to: ['sports', 'hall', 'home'], knock: ['impact_metal', 'impact_wood'], puff: ['confetti', '#ff5f05'],
    ask: 'We won the intramural cup. It’s enormous. Can you drive it?', line: 'It’s very tall and very proud. Watch what’s overhead.',
    ouch: ['Not the champion!', 'The trophy wobbled!', 'Respect the cup!'],
    chat: ['We won at competitive napping.', 'It doesn’t fit in the trophy case. Or the building.'],
    happy: 'Champions! You’re on the team now.', glum: 'The trophy has a new, humbler posture.' },
  { id: 'routes-stack', name: 'skyscraper of furniture', short: 'Furniture tower', weak: 'turns', size: 3, tags: ['tall', 'wood'], needs: {},
    look: [...row('dresser', [-0.4, 0.4], { stretch: [1, 1, 1.6] }), { prop: 'boxes', at: [0, 1.38, 0], k: 0.9 }, { prop: 'suitcase', at: [0, 2.12, 0], k: 0.7, yaw: 0.3 }],
    from: ['home', 'shop'], to: ['home'], knock: ['impact_wood', 'wood_break'], puff: ['debris', '#9a6a40'],
    ask: 'I stacked my whole room to save trips. One trip!', line: 'The suitcase on top is load-bearing. Somehow.',
    ouch: ['The penthouse!', 'My tower is leaning!', 'That drawer had my retainer!'],
    chat: ['An architecture student helped. First year.', 'From up there you can see my GPA.'],
    happy: 'Structural genius, both of us!', glum: 'It’s a bungalow of furniture now.' },
];

export const FLOATS: Cargo[] = [
  { id: 'routes-corn', name: 'giant corn float', short: 'Corn float', weak: 'turns', size: 3, tags: ['wide', 'tall', 'party'], needs: {},
    look: [{ prop: 'float2', stretch: [0.8, 0.42, 0.5] }],
    from: ['green', 'home', 'arts'], to: ['sports', 'green', 'hall'], knock: ['impact_wood', 'impact_soft'], puff: ['confetti', '#f5c518'],
    ask: 'Our parade float is due across campus. It’s a giant corn.', line: 'Fans are waiting on the parade route. Or we could sneak through the back.',
    ouch: ['The kernels!', 'You’re shucking us!', 'Mind the husk!'],
    chat: ['Two hundred ping-pong balls went into that cob.', 'His name is Cornelius.'],
    happy: 'Cornelius has arrived! A-maize-ing!', glum: 'Cornelius looks a bit creamed.' },
  { id: 'routes-rocket', name: 'cardboard rocket float', short: 'Rocket float', weak: 'turns', size: 3, tags: ['wide', 'tall', 'party', 'paper'], needs: {},
    look: [{ prop: 'float1', stretch: [0.8, 0.42, 0.5] }],
    from: ['lab', 'home'], to: ['sports', 'green', 'hall'], knock: ['impact_soft', 'impact_wood'], puff: ['confetti', '#7cc8f2'],
    ask: 'Engineering built a rocket. It needs a lift.', line: 'The crowd wants a flyby on the long route. Your call, captain.',
    ouch: ['Houston, we have a wobble!', 'A fin came loose!', 'Abort! No, don’t abort!'],
    chat: ['It’s rated for zero miles per hour.', 'The clouds are cotton candy. Were cotton candy.'],
    happy: 'Perfect landing, commander!', glum: 'We’ll log that as a rapid unscheduled wobble.' },
];


const fragile = (id: string, more: Partial<Cargo> = {}): Cargo => ({ ...cargoById(id), ...more });
export const FRAGILE: Cargo[] = [
  fragile('dishes'),
  { id: 'routes-glass', name: 'glass sculpture', short: 'Glass art', weak: 'bumps', size: 1, tags: ['glass', 'art'], needs: { fragile: 1.3 },
    look: [{ prop: 'crate', k: 0.9 }, { prop: 'dishes', at: [0, 0.74, 0], k: 0.9 }, { prop: 'trophy', at: [0.05, 1.2, 0], k: 0.35 }],
    from: ['arts', 'shop'], to: ['arts', 'hall', 'library'], knock: ['dishes', 'glass_break'], puff: ['debris', '#cfe8ff'],
    ask: 'My glass sculpture opens tonight. It’s called “Anxiety”.', line: 'Every bump adds meaning. Please add no meaning.',
    ouch: ['That tinkle was expensive!', 'My thesis!', 'Gently! It’s mostly air!'],
    chat: ['It represents the student experience. Fragile.', 'I blew that glass myself. I was dizzy for a week.'],
    happy: 'Flawless! The critics will weep.', glum: 'I’ll rename it “Aftermath”.' },
  { id: 'routes-lab', name: 'crate of lab glassware', short: 'Glassware', weak: 'bumps', size: 1, tags: ['glass'], needs: { fragile: 1.3 },
    look: [{ prop: 'dishes', k: 1.1 }, { prop: 'box', at: [0, 0, 0.55], k: 0.9 }],
    from: ['lab'], to: ['lab', 'hall'], knock: ['dishes', 'glass_break'], puff: ['debris', '#e8f4ff'],
    ask: 'Forty beakers, one budget. Can you move them?', line: 'If you hear crunching, that’s my funding.',
    ouch: ['The Erlenmeyers!', 'That was borosilicate!', 'My hypothesis is cracking!'],
    chat: ['One beaker is just for my coffee.', 'Peer review is nothing next to potholes.'],
    happy: 'Statistically perfect driving!', glum: 'The results are… fragmented.' },
];

export const MELTING: Cargo[] = [
  { id: 'routes-icecake', name: 'ice cream cake', short: 'Ice cream cake', weak: 'bumps', size: 1, tags: ['food', 'cold'], needs: { fade: 0.003 },
    look: [{ prop: 'cake', k: 1.15 }],
    from: ['food', 'shop'], to: ['home', 'hall', 'green'], knock: ['impact_soft', 'splash'], puff: ['splash', '#ffd1e0'],
    ask: 'I bought an ice cream cake. Then I remembered I own a bike.', line: 'It’s melting. But it also hates bumps. No pressure!',
    ouch: ['The sprinkles slid!', 'It’s slumping!', 'Brain freeze for everyone!'],
    chat: ['Is it supposed to glisten like that?', 'I can hear it getting softer.'],
    happy: 'Still frozen-ish! You’re a lifesaver.', glum: 'Good news: we now have milkshakes.' },
  { id: 'routes-pizza', name: 'tower of hot pizzas', short: 'Pizza tower', weak: 'turns', size: 1, tags: ['food', 'hot'], needs: { fade: 0.003 },
    look: [{ prop: 'boxes', k: 0.9 }, ...[0, 1, 2, 3, 4].map((i): Part => ({ prop: 'pizza', at: [0, 0.8 + i * 0.16, 0], k: 1.5, yaw: i * 0.5 }))],
    from: ['food'], to: ['home', 'lab', 'library', 'hall'], knock: ['impact_soft', 'impact_soft'], puff: ['steam', '#ffffff'],
    ask: 'Study group ordered twenty pizzas. They’re getting cold!', line: 'Hurry, but keep the cheese on the pizza side.',
    ouch: ['The toppings migrated!', 'That one’s a calzone now!', 'Hot cheese emergency!'],
    chat: ['Nobody is studying tonight.', 'One of these is pineapple. We don’t talk about it.'],
    happy: 'Hot and flat! The two pizza virtues.', glum: 'Lukewarm and folded. They’ll still eat it.' },
];


export const ACORNS: Cargo = { id: 'routes-acorns', name: 'crate of giant acorns', short: 'Giant acorns', weak: 'bumps', size: 2, tags: ['bouncy'], needs: {},
  look: [{ prop: 'boxes', k: 1.1 }, ...[[-0.35, -0.2], [0.35, -0.2], [0, 0.25], [0, -0.05]].map(([x, z], i): Part => ({ prop: 'acorn', at: [x, i === 3 ? 1.25 : 0.85, z], k: 1.5 }))],
  from: ['green', 'arts'], to: ['green', 'arts', 'hall', 'home'], knock: ['impact_wood', 'impact_soft'], puff: ['leaves', '#c98a3a'],
  ask: 'I carved giant acorns for the fall festival. They bounce. A lot.', line: 'Hit a bump and they hop out. Chase them if you can!',
  ouch: ['There goes an acorn!', 'Acorn on the loose!', 'They’re making a break for it!'],
  chat: ['The squirrels have been following me all week.', 'Each one took a month to sand.'],
  happy: 'A full harvest! Thank you!', glum: 'Some squirrel is going to be thrilled.' };

export const BALLOONS: Cargo = { id: 'routes-balloons', name: 'party balloon haul', short: 'Balloons', weak: 'turns', size: 2, tags: ['bouncy', 'light', 'party'], needs: {},
  look: [{ prop: 'parcel', k: 1.1 }, { prop: 'balloons', at: [-0.3, 0.8, 0], k: 0.6 }, { prop: 'balloons', at: [0.35, 0.8, 0.1], k: 0.55, yaw: 2 }],
  from: ['shop', 'home', 'hall'], to: ['green', 'home', 'hall', 'sports'], knock: ['impact_soft', 'impact_soft'], puff: ['confetti', '#ff7ab0'],
  ask: 'Surprise party in ten minutes and I have way too many balloons.', line: 'I tied them with a hopeful knot. Grab any that float off!',
  ouch: ['A bunch got loose!', 'Fly back, little guys!', 'My hopeful knot!'],
  chat: ['I inhaled a bit of helium earlier. I’m fine.', 'The birthday girl thinks this is a dentist visit.'],
  happy: 'Best surprise ever!', glum: 'It’s a minimalist party now.' };

export const LUGGAGE: Cargo = { id: 'routes-luggage', name: 'pile of rolling suitcases', short: 'Suitcases', weak: 'turns', size: 2, tags: ['bouncy'], needs: {},
  look: [...row('suitcase', [-0.5, 0.45], { k: 0.95 }, 0, -0.3), ...row('suitcase', [-0.4, 0.5], { k: 0.9, yaw: 0.3 }, 0, 0.3), { prop: 'bag', at: [0, 1.3, 0], k: 1.4 }],
  from: ['home', 'sports'], to: ['home', 'sports', 'hall'], knock: ['impact_plastic', 'impact_soft'], puff: ['confetti', '#2fb5c9'],
  ask: 'The whole team left their wheelie bags with me.', line: 'The wheels are extremely good. Too good. Watch for runaways.',
  ouch: ['Runaway suitcase!', 'That one’s got the jerseys!', 'Why are the wheels so smooth?'],
  chat: ['I don’t know whose bag is whose.', 'One of them is humming. Probably a hair dryer.'],
  happy: 'All bags accounted for! Five-star service.', glum: 'We’ll be sharing socks this weekend.' };
