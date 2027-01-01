import type { Cargo, Part } from '../api.ts';

const stack = (n: number): Part[] => Array.from({ length: n }, (_, i) => ({ prop: 'pizza', k: 2, at: [(i % 2) * 0.04, i * 0.22, (i % 3) * 0.03] as [number, number, number], yaw: i * 0.37 }));

export const ICE: Cargo = {
  id: 'loads-ice', name: 'cooler of ice cream', short: 'Ice cream', weak: 'bumps', size: 1,
  look: [{ prop: 'crate' }, { prop: 'pennant', at: [0.3, 0.8, 0.2], k: 1.2 }], tags: ['food', 'cold', 'soft'],
  needs: { fade: 0.005, fragile: 0.7, tip: 'The ice cream is melting! Hurry' }, from: ['food', 'shop'], to: ['green', 'home', 'hall'],
  knock: ['impact_plastic', 'impact_soft'], puff: ['splash', '#f6c6d8'],
  ask: 'Twelve tubs of ice cream. The freezer broke. Go!', line: 'Every second in this truck is a second closer to soup.',
  ouch: ['Not the mint chip!', 'That was the rocky road. Fitting.', 'Gentle! It’s already emotional!'],
  chat: ['I tasted all twelve flavours. For safety.', 'Is it warm in here or is it the ice cream?'],
  happy: 'Still frozen! You’re officially cool.', glum: 'We’ll serve it with straws.',
};

export const PIZZA: Cargo = {
  id: 'loads-pizza', name: 'stack of hot pizzas', short: 'Pizzas', weak: 'turns', size: 1,
  look: stack(5), tags: ['food', 'hot', 'light'],
  needs: { fade: 0.005, fragile: 0.7, tip: 'The pizzas are cooling! Hurry' }, from: ['food'], to: ['home', 'hall', 'lab', 'library'],
  knock: ['impact_soft', 'impact_soft'], puff: ['steam', '#ffffff'],
  ask: 'Ten pizzas for the study group. Nobody’s studying.', line: 'Keep them warm and keep them level. Mostly warm.',
  ouch: ['The cheese migrated!', 'Pineapple on the move!', 'All the toppings live on one side now!'],
  chat: ['One of those is just olives. Long story.', 'If we’re late they’ll start studying.'],
  happy: 'Piping hot! The group salutes you.', glum: 'Cold pizza is a classic. A sad classic.',
};

export const STATUE: Cargo = {
  id: 'loads-statue', name: 'top-heavy mascot statue', short: 'Statue', weak: 'turns', size: 1,
  look: [{ prop: 'trophy', k: 0.85 }], tags: ['tall', 'heavy'],
  needs: { maxSpeed: 13.4, rate: 0.015, tip: 'Top-heavy statue. Keep under 30 mph' }, from: ['arts', 'sports', 'shop'], to: ['sports', 'arts', 'hall'],
  knock: ['impact_metal', 'impact_metal'], puff: ['dust', '#d8d0c0'],
  ask: 'The club mascot needs a lift. He’s mostly head.', line: 'He’s top-heavy and very proud. Keep it slow.',
  ouch: ['He’s bowing! He never bows!', 'Mind the mascot!', 'That wobble was undignified!'],
  chat: ['We named him Kevin. It felt right.', 'Kevin has more followers than I do.'],
  happy: 'Kevin arrives in triumph!', glum: 'Kevin has seen things.',
};

export const BALLOONS: Cargo = {
  id: 'loads-balloons', name: 'bunch of party balloons', short: 'Balloons', weak: 'turns', size: 1,
  look: [{ prop: 'crate', k: 0.6 }, { prop: 'balloons', at: [0, 0.45, 0], k: 0.6 }], tags: ['light', 'tall', 'party'],
  needs: { maxSpeed: 13.4, rate: 0.015, fragile: 0.8, tip: 'Balloons catch the wind. Keep under 30 mph' }, from: ['shop', 'home'], to: ['green', 'home', 'hall'],
  knock: ['impact_soft', 'impact_soft'], puff: ['confetti', '#ffb020'],
  ask: 'I bought balloons for a surprise. They’re not subtle.', line: 'Drive slowly or we’ll take off.',
  ouch: ['They’re trying to escape!', 'We’re getting lift!', 'Hold on, balloons!'],
  chat: ['The surprise is for me. I planned it myself.', 'I inhaled a little helium earlier. I’m fine now.'],
  happy: 'Every balloon accounted for!', glum: 'Some of them live in the sky now.',
};

export const PAPERS: Cargo = {
  id: 'loads-papers', name: 'only copy of a thesis', short: 'Thesis', weak: 'brakes', size: 1,
  look: [{ prop: 'boxes', k: 0.8 }, { prop: 'box', at: [0, 0.7, 0], k: 0.9, yaw: 0.3 }], tags: ['paper', 'light'],
  needs: {}, from: ['library', 'hall', 'home'], to: ['library', 'hall', 'lab'],
  knock: ['impact_soft', 'impact_soft'], puff: ['confetti', '#ffffff'],
  ask: 'This is my thesis. The only copy. I don’t trust clouds.', line: 'Four hundred pages, no page numbers. Please.',
  ouch: ['Chapter three!', 'My footnotes!', 'That was the bibliography!'],
  chat: ['It’s about procrastination. Took nine years.', 'My advisor has read the title.'],
  happy: 'Every page in order. Call me Doctor. Soon.', glum: 'I’ll tell them it’s experimental.',
};

export const CONES: Cargo = {
  id: 'loads-cones', name: 'team’s practice cones', short: 'Cones', weak: 'bumps', size: 1,
  look: [{ prop: 'cone', at: [-0.3, 0, -0.2], k: 1.2 }, { prop: 'cone', at: [0.3, 0, -0.2], k: 1.2 }, { prop: 'cone', at: [0, 0, 0.3], k: 1.2 }, { prop: 'cone', at: [0, 0.3, 0.3], k: 1.2 }],
  tags: ['sturdy', 'light'], needs: { fragile: 0.5 }, from: ['sports', 'shop', 'home'], to: ['sports', 'green'],
  knock: ['impact_plastic', 'impact_plastic'], puff: ['dust', '#ff8a3a'],
  ask: 'Coach needs the cones. Just cones. Easy money.', line: 'They’re cones. You can’t really hurt a cone.',
  ouch: ['The cones are fine!', 'Cone down! It’s fine.', 'That’s what cones are for.'],
  chat: ['Coach counts them every night.', 'One of these has seniority.'],
  happy: 'Cones delivered. Textbook.', glum: 'How do you even dent a cone?',
};

export const GIFT: Cargo = {
  id: 'loads-gift', name: 'giant surprise gift', short: 'Gift', weak: 'brakes', size: 1,
  look: [{ prop: 'parcel', k: 1.1 }], tags: ['paper', 'party'], needs: {}, from: ['shop', 'home'], to: ['home', 'green', 'hall'],
  knock: ['impact_soft', 'impact_soft'], puff: ['confetti', '#ff6fa8'],
  ask: 'Big gift, big surprise, bigger hurry.', line: 'Don’t shake it. Okay, shake it a little. I forget what’s in it.',
  ouch: ['The bow!', 'I heard a crunch!', 'That took an hour to wrap!'],
  chat: ['I used an entire roll of tape.', 'The card just says “Surprise!!”'],
  happy: 'Not a ribbon out of place!', glum: 'The surprise is that it’s open.',
};

export const BREAD: Cargo = {
  id: 'loads-bread', name: 'steaming sourdough', short: 'Sourdough', weak: 'bumps', size: 1,
  look: [{ prop: 'crate', k: 0.8, stretch: [1.3, 0.6, 1] }, { prop: 'bag', at: [-0.3, 0.38, 0], k: 1.5 }, { prop: 'bag', at: [0.3, 0.38, 0.05], k: 1.5, yaw: 0.4 }],
  tags: ['food', 'hot'], needs: { minSpeed: 6.7, rate: 0.012, fragile: 0.7, tip: 'Steaming bread needs a breeze. Keep moving' }, from: ['food', 'home'], to: ['green', 'hall', 'food'],
  knock: ['impact_soft', 'impact_soft'], puff: ['steam', '#ffffff'],
  ask: 'Fresh sourdough, straight from the oven!', line: 'It needs a breeze or the crust goes soggy. Keep rolling.',
  ouch: ['My crust!', 'The starter felt that!', 'Bread shouldn’t bounce!'],
  chat: ['My starter is called Doughlores.', 'I fed that starter through finals.'],
  happy: 'Listen to that crunch!', glum: 'It’s more of a sponge now.',
};

export const ACORN: Cargo = {
  id: 'loads-acorn', name: 'prize-winning giant acorn', short: 'Acorn', weak: 'brakes', size: 1,
  look: [{ prop: 'crate', k: 0.7 }, { prop: 'acorn', at: [0, 0.56, 0], k: 2.2 }], tags: ['fragile'],
  needs: { fragile: 1.4 }, from: ['green', 'lab'], to: ['green', 'lab', 'arts'],
  knock: ['impact_wood', 'wood_break'], puff: ['leaves', '#c98a3a'],
  ask: 'This acorn won the county fair. Handle with awe.', line: 'It’s a champion. Champions bruise.',
  ouch: ['Not the champion!', 'Its cap!', 'The judges will notice!'],
  chat: ['Second place was a regular acorn.', 'I polish it on Sundays.'],
  happy: 'A champion’s welcome!', glum: 'Now it’s just a big nut.',
};

export const STAGE: Cargo = {
  id: 'loads-stage', name: 'stack of stage pallets', short: 'Stage', weak: 'turns', size: 2,
  look: [{ prop: 'pallets', k: 0.85 }], tags: ['wood', 'heavy', 'wide'], needs: {}, from: ['arts', 'shop', 'hall'], to: ['green', 'arts', 'sports'],
  knock: ['impact_wood', 'wood_break'], puff: ['debris', '#8d6e4c'],
  ask: 'I need a whole stage moved. It pays like a whole stage.', line: 'That’s the entire set. It fills the bed.',
  ouch: ['The set is shifting!', 'Exit, pursued by pallets!', 'That’s act two sliding!'],
  chat: ['The play is six hours. You’re welcome to leave.', 'I built this during one rehearsal.'],
  happy: 'The show goes on!', glum: 'We’ll call the set “abstract”.',
};

export const OWN: Cargo[] = [ICE, PIZZA, STATUE, BALLOONS, PAPERS, CONES, GIFT, BREAD, ACORN, STAGE];
