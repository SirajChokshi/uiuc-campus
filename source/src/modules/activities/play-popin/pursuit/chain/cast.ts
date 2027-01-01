import { fillPronouns, type Appearance, type Recurring } from '../../../../characters/api.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import { pranksters } from '../../../missions/regulars.ts';
import { recurring } from '../../../persona.ts';
import { castLook, lastingLook } from '../../../play-world/persona.ts';
import type { CaseKind } from '../api.ts';
import type { Persona } from '../contract.ts';

export const DISPATCH = 'Sergeant Moss';
export const PAINTS = ['#e0a000', '#7d3cff', '#16a085', '#ff4fa0', '#ff5f05', '#2fbf4a', '#d8324a', '#3a7bd5', '#f2f2f2', '#8fd400'];

export interface Prankster extends Persona {
    roles?: CaseKind[];
  car?: VehicleKind; paint?: string;
  look?: Partial<Recurring>;
}

const FIRST: Prankster[] = [
  { name: 'the Mascot Snatcher', what: 'swiped the intramural squirrel head', bolt: 'The squirrel is free now!', order: 'Return the squirrel head!', back: 'His name is Geraldine!', ouch: 'Mind the nuts in the trunk!', fret: 'The squirrel keeps telling me to floor it!', run: 'Squirrels don’t drive, they scamper!', yield: 'Fine. The squirrel head is yours. It smells like nachos.', roles: ['getaway', 'split'], car: 'van', paint: '#8a5a2b' },
  { name: 'the Confetti Bandit', what: 'confetti-bombed the chess club', bolt: 'Checkmate was a lifestyle!', order: 'Pull over, sparky!', back: 'You’ll never vacuum me alive!', ouch: 'Ow! Glitter everywhere!', fret: 'Why did I rent a car for this?', run: 'Catch me in a cloud of sparkle!', yield: 'I’ll sweep it up. Do you have four hundred brooms?', roles: ['dodger', 'split'], car: 'hatchback', paint: '#ff4fa0' },
  { name: 'the Parking Hopper', what: 'owes 200 parking tickets', bolt: 'Parking is a state of mind!', order: 'Time to pay those tickets!', back: 'Can I put it on a meal plan?', ouch: 'That scratch is a pre-existing scratch!', fret: 'Okay, where’s a spot? Where’s a spot?!', run: 'I’m double-parking my legs!', yield: 'Do you take payment in houseplants?', roles: ['dodger', 'stakeout'], car: 'hatchback', paint: '#16a085' },
  { name: 'the Rival Prankster', what: 'knit sweaters for every bike rack', bolt: 'Those racks were shivering!', order: 'Drop the yarn and pull over!', back: 'I purled for nine weeks!', ouch: 'My needles!', fret: 'Knit one, panic two, panic two!', run: 'Unravel THIS!', yield: 'It was a gift! They had thumbholes and everything.', roles: ['stakeout', 'sting'], car: 'sedan', paint: '#7d3cff' },
  { name: 'the Donut Getaway', what: 'bolted with the club fair’s donuts', bolt: 'These are glazed. I earned them!', order: 'Step away from the sprinkles!', back: 'I joined forty clubs for these!', ouch: 'That jelly donut just exploded!', fret: 'We’re down to the plain ones!', run: 'Save the crullers!', yield: 'Eleven left! Wait. Ten and a half.', roles: ['getaway', 'sting'], car: 'van', paint: '#e0a000' },
  { name: 'the Couch Joyrider', what: 'took the lounge couch for a spin', bolt: 'This couch has never seen the sun!', order: 'The couch has a curfew!', back: 'It’s my emotional support sofa!', ouch: 'There are crumbs with tenure in here!', fret: 'I can’t find reverse under the cushions!', run: 'Go on without me, couch!', yield: 'We found $3 in the couch. Take it. Take all of it.', roles: ['getaway', 'split'], car: 'pickup', paint: '#3a7bd5' },
  { name: 'the Trivia Bandit', what: 'swiped the trivia night trophy', bolt: 'Final answer: goodbye!', order: 'Category: pulling over!', back: 'Can I phone a faster friend?', ouch: 'That question was unfair!', fret: 'Who knows how brakes work?!', run: 'Bonus round: cardio!', yield: 'A triangle has four sides. In my heart.', roles: ['stakeout', 'dodger'], car: 'hatchback', paint: '#2fbf4a' },
  { name: 'the Speed King', what: 'crowned {himself} fastest driver on campus', bolt: 'Behold! Zero to sixty, eventually!', order: 'Race is over, Your Majesty!', back: 'My mom says I’m extremely fast!', ouch: 'Not the fuzzy dice!', fret: 'The check engine light is judging me!', run: 'The king retreats with dignity!', yield: 'I waive my title. Keep the cardboard crown.', roles: ['speeder'], car: 'sports', paint: '#d8324a' },
];

const MORE: Prankster[] = [
  { name: 'the Turbo TA', what: 'is racing to return grades by Friday', bolt: 'Extra credit for whoever catches me!', order: 'Office hours, roadside, now!', back: 'That’s not on the syllabus!', ouch: 'Partial credit for that!', fret: 'I need an extension!', run: 'See you at discussion!', yield: 'Fine. Everyone gets an A. Please don’t tell.', roles: ['speeder'], car: 'sedan', paint: '#3a7bd5', look: { likes: ['glasses'] } },
  { name: 'the Espresso Rocket', what: 'had nine shots before an 8 a.m.', bolt: 'I CAN HEAR COLORS!', order: 'Switch to decaf and pull over!', back: 'DECAF IS A RUMOR!', ouch: 'My cold brew!', fret: 'Is this the crash? This is the crash!', run: 'My legs have their own heartbeat!', yield: 'Okay. I’m going to lie down for a semester.', roles: ['speeder'], car: 'sports', paint: '#ff5f05', look: { likes: ['hoodie'] } },
  { name: 'Captain Spoiler', what: 'races with a dining-tray spoiler', bolt: 'Maximum downforce, baby!', order: 'That tray belongs in the dining hall!', back: 'It’s aerodynamically delicious!', ouch: 'My downforce!', fret: 'The duct tape is singing!', run: 'Deploying emergency sneakers!', yield: 'It was a rental tray. Sort of.', roles: ['speeder'], car: 'sports', paint: '#8fd400', look: { likes: ['cap'] } },
  { name: 'the Honk Maestro', what: 'plays the fight song on a car horn', bolt: 'And a one, and a two, and GO!', order: 'Concert’s over! Pull over!', back: 'You can’t stop the encore!', ouch: 'That was off key!', fret: 'I’m out of sheet music!', run: 'Allegro! Allegro!', yield: 'Thank you, campus. I’ll be here all probation.', roles: ['speeder', 'split'], car: 'sedan', paint: '#e0a000' },
  { name: 'the Goose Whisperer', what: 'taught the geese to jaywalk', bolt: 'Fly, my pretties! I’ll drive!', order: 'Leave the geese out of this!', back: 'The geese have tenure!', ouch: 'Hey! I bruise like a gosling!', fret: 'Where’s my flock when I need them?', run: 'Waddle formation!', yield: 'The geese planned it. I was just the driver.', roles: ['dodger'], car: 'hatchback', paint: '#f2f2f2' },
  { name: 'the Chalk Phantom', what: 'drew 900 fake parking spots', bolt: 'You’ll never find the real spot!', order: 'Hands off the sidewalk chalk!', back: 'Art has no curbs!', ouch: 'My pastels!', fret: 'I should have drawn an exit!', run: 'This is performance art!', yield: 'One good rain and I’m innocent.', roles: ['dodger', 'stakeout'], car: 'hatchback', paint: '#c77dff' },
  { name: 'the Squirrel Lobbyist', what: 'is smuggling acorns across campus', bolt: 'No comment! Squeak!', order: 'Declare those acorns!', back: 'My clients demand privacy!', ouch: 'That’s coming out of the nut budget!', fret: 'The acorn lobby is collapsing!', run: 'To the trees!', yield: 'I want my lawyer. He’s a very smart squirrel.', roles: ['dodger', 'sting'], car: 'hatchback', paint: '#b5651d', look: { likes: ['formal'] } },
  { name: 'the Group Project Ghost', what: 'vanished from six group projects', bolt: 'Sorry, my Wi-Fi cut out!', order: 'Your group wants a word!', back: 'I’ll do the bibliography!', ouch: 'I wasn’t even in the doc!', fret: 'Can we push the deadline?', run: 'Mark me absent!', yield: 'Okay, I’ll make one slide. A small one.', roles: ['dodger'], car: 'hatchback', paint: '#9aa5b1', look: { likes: ['hoodie'] } },
  { name: 'the Pizza Pirate', what: 'commandeered forty dorm pizzas', bolt: 'Yo ho ho and extra cheese!', order: 'Hand over the pepperoni!', back: 'Walk the plank, landlubber!', ouch: 'Arr, my breadsticks!', fret: 'Abandon toppings!', run: 'Abandon ship!', yield: 'Keep the treasure. I only wanted the garlic knots.', roles: ['getaway', 'split'], car: 'van', paint: '#d8324a' },
  { name: 'the Gnome Collector', what: 'relocated every lawn gnome on the block', bolt: 'Field trip, little buddies!', order: 'The gnomes want to go home!', back: 'They’re on sabbatical!', ouch: 'Not Gerald’s hat!', fret: 'The gnomes are unionizing!', run: 'Gnomes, cover me!', yield: 'They saw the stadium. It changed them.', roles: ['getaway'], car: 'pickup', paint: '#2fbf4a' },
  { name: 'the Bubble Bandit', what: 'filled a fountain with bubble bath', bolt: 'Smell ya later! Lavender!', order: 'Bath time is over!', back: 'I’m squeaky clean!', ouch: 'You popped my vibe!', fret: 'This is not relaxing!', run: 'I’m too slippery!', yield: 'In my defense, it smelled incredible.', roles: ['split', 'getaway'], car: 'pickup', paint: '#6fd3ff' },
  { name: 'the Kazoo Smuggler', what: 'is hauling 500 contraband kazoos', bolt: 'Bzzzt! That’s kazoo for bye!', order: 'Surrender the kazoos!', back: 'The band needs us!', ouch: 'Now they’re all playing at once!', fret: 'So. Much. Buzzing.', run: 'Kazoo solo!', yield: 'Take them. I’ve had a headache since Tuesday.', roles: ['split', 'sting'], car: 'sedan', paint: '#ffb000' },
  { name: 'the Syllabus Forger', what: 'sold fake “class cancelled” flyers', bolt: 'Class is cancelled! So am I!', order: 'Class is back in session!', back: 'Check your email!', ouch: 'That voids the warranty!', fret: 'I forged my own alibi wrong!', run: 'Pop quiz! Run!', yield: 'Attendance was mandatory? Since when?', roles: ['stakeout', 'sting'], car: 'sedan', paint: '#34495e', look: { likes: ['glasses'] } },
  { name: 'Professor Mustache', what: 'glued mustaches on every statue', bolt: 'I mustache you to stop following me!', order: 'Peel off and pull over!', back: 'I’m incognito!', ouch: 'My disguise!', fret: 'The glue is failing!', run: 'Nobody recognizes me on foot!', yield: 'The statues looked distinguished and you know it.', roles: ['stakeout'], car: 'suv', paint: '#5d4e6d', look: { likes: ['formal', 'coat'] } },
  { name: 'the Tuba Tycoon', what: 'is fencing rented tubas', bolt: 'Oompah out of my way!', order: 'Put the tuba down!', back: 'This is a brass negotiation!', ouch: 'That dent changes the key!', fret: 'Too much tuba, not enough car!', run: 'Leave the tuba!', yield: 'I only ever learned one note anyway.', roles: ['sting', 'stakeout'], car: 'suv', paint: '#c9a227' },
  { name: 'the Midnight Pancake', what: 'runs an unlicensed 3 a.m. flapjack ring', bolt: 'The griddle is hot! Go go go!', order: 'Flip it over and park!', back: 'You’ll never get the recipe!', ouch: 'Syrup in the vents!', fret: 'I’m toast! I’m pancakes, but toast!', run: 'Short stack sprint!', yield: 'I regret nothing except the blueberries.', roles: ['sting'], car: 'van', paint: '#e8b86d' },
  { name: 'the Fog Machine', what: 'fogged in the entire rec center', bolt: 'Now you see me!', order: 'Clear the air and pull over!', back: 'It’s called ambiance!', ouch: 'Who put that there?', fret: 'I can’t see either!', run: 'Into the mist!', yield: 'It was for one very dramatic treadmill run.', roles: ['sting', 'dodger'], car: 'suv', paint: '#7f8c8d' },
];

export const CAST: Persona[] = [...FIRST, ...MORE];

export const BOSS: Persona = { name: 'the Dean of Pranks', what: 'has been behind every prank this shift', bolt: 'Class dismissed! Forever!', order: 'Office hours are over, Dean!', back: 'See me after my getaway!', ouch: 'That was my tenure bumper!', fret: 'I should have majored in driving!', run: 'Plan B! Cardio!', yield: 'Fine. I resign. Keep the novelty gavel.' };

export interface Scheme {
  who: Persona; car: VehicleKind; paint: string;
    plot: string;
    stash: string;
    lair: string;
  gloat: string; ruse: string; cornered: string; beaten: string;
}

export const BOSSES: Scheme[] = [
  { who: BOSS, car: 'suv', paint: '#13294b', plot: 'is holding a surprise final exam in mischief', stash: 'the master syllabus', lair: 'secret office hours',
    gloat: 'Welcome to Pranking 401. I’m the curve!', ruse: 'Pop quiz! Which car is the real exam?', cornered: 'This will be on the midterm!', beaten: 'You studied. Nobody studies.' },
  { who: { name: 'the Grand Marshal', what: 'has planned a fake homecoming parade', bolt: 'Let the parade begin! Wrong way!', order: 'Your parade permit is expired!', back: 'Permits are for small thinkers!', ouch: 'My ceremonial sash!', fret: 'Where is my marching band?!', run: 'Grand Marshal on foot! Make way!', yield: 'I just wanted one wave from a float.' },
    car: 'sports', paint: '#ff5f05', plot: 'is about to launch an unpermitted parade', stash: 'the golden baton', lair: 'secret parade route',
    gloat: 'Behold the grand marshal of everything!', ruse: 'Floats, scatter! That means you, van!', cornered: 'This is not the parade route!', beaten: 'Fine. You can lead the parade.' },
  { who: { name: 'the Glitter Chancellor', what: 'is plotting the Great Campus Glitter Drop', bolt: 'Shimmer and shine, suckers!', order: 'The glitter stops here!', back: 'Glitter is forever!', ouch: 'You’ll be finding that for years!', fret: 'My sparkle is fading!', run: 'Behold my dazzling sprint!', yield: 'Check your shoes. I’m already legend.' },
    car: 'suv', paint: '#b04dff', plot: 'is counting down to the Great Glitter Drop', stash: 'the glitter cannon keys', lair: 'sparkle bunker',
    gloat: 'Every prank today? Rehearsal, darling.', ruse: 'Two shiny cars! Pick a sparkle!', cornered: 'I refuse to be matte!', beaten: 'Outshone. By campus patrol. Tragic.' },
];

const OLD: Recurring[] = pranksters([...FIRST, BOSS].map((q) => q.name)).map((r) => recurring(r.name === BOSS.name ? { ...r, role: 'ringleader' } : r));
const extra = pranksters([...MORE.map((q) => q.name), ...BOSSES.slice(1).map((b) => b.who.name)]);
const NEW: Recurring[] = extra.map((r, i) => {
  const p = MORE[i];
  return recurring(p ? { ...r, ...(p.paint ? { shirt: p.paint } : {}), ...p.look } : { ...r, role: 'ringleader', age: 'adult', outfit: 'staff', likes: ['formal'], shirt: BOSSES[i - MORE.length + 1].paint });
});
export const ALL: readonly Recurring[] = [...OLD, ...NEW];
const of = (who: Persona): Recurring => ALL.find((t) => t.name === who.name) ?? pranksters([who.name])[0];
for (const p of [...CAST, ...BOSSES.map((b) => b.who)]) {
  const { gender } = recurring(of(p));
  p.gender = gender;
  for (const k of ['what', 'bolt', 'order', 'back', 'ouch', 'fret', 'run', 'yield'] as const) { const t = p[k]; if (t) p[k] = fillPronouns(t, gender); }
}

export function plainLook(who: Persona, look: Appearance): Appearance {
  const r = of(who);
  return castLook(look, { name: who.name, gender: r.gender, role: r.role ?? 'prankster', seed: r.id ?? who.name });
}

export function lookOf(ctx: Ctx, who: Persona, fallback: Appearance): Appearance {
  const r = of(who);
  return lastingLook(ctx.services.characters, r, plainLook(who, fallback), OLD.includes(r) ? OLD : ALL);
}

export const traits = (who: Persona): Prankster => who;
export const schemeOf = (who: Persona): Scheme => BOSSES.find((b) => b.who.name === who.name) ?? BOSSES[0];

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const bare = (s: string) => cap(s.replace(/^the /, ''));

export const WORRY = ['They’re getting away. I will be so disappointed.', 'Moss here. You’re supposed to be closer than that.', 'Catch up before this becomes a campus legend.', 'I’ve seen faster parking enforcement. On foot.', 'That dot is them. Be near the dot.'];
