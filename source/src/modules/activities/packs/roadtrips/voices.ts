import { fillPronouns, nameFor, type Appearance, type Gender, type Recurring } from '../../../characters/api.ts';
import { fits, part, wear, type Look, type Part } from '../jobs/people.ts';
import type { Haul } from './props.ts';
import type { Fault, Move, Wish } from './rules.ts';

type L = readonly string[];
export type Cue = 'arrive' | 'miss' | 'air' | 'shortcut' | 'drift' | 'fast' | 'bump' | 'crash' | 'horn' | 'idle' | 'after' | 'lost' | 'back';

export interface Guest {
  name: string; look: Look; who: Part;
  readonly sex: Gender;
  thrill: boolean;
  part: RegExp;
  pal: Part;
  readonly friend: Gender;
  station: string; genre: string;
  haul: { goal: string; shape: Haul };
  hello: L; again: L; first: L; next: L; bye: L; sour: L;
  chat: L;
  campus: readonly (readonly [string, string])[];
  cues: Record<Cue, L>;
  wishes: Record<Wish, { ask: string; thanks: string }>;
}

const WRITTEN: (Omit<Guest, 'sex' | 'who' | 'look' | 'friend' | 'pal'> & { look: Appearance; role: string; friend: [name: string, role: string] })[] = [
  {
    name: 'Imogen', role: 'prospective student', look: { seed: 3301, outfit: 'student', backpack: false }, part: /denim|student/, thrill: true, friend: ['Chloe', 'cousin'], station: 'synth', genre: 'synthwave',
    haul: { goal: 'Grab club flyers', shape: 'flyer' },
    hello: ['Hi! This is college number nine. Wait, ten. Let’s go before I change my mind!', 'You’re my tour? Amazing. I’m picking a major by lunchtime.', 'Hi, I’m Imogen! Future undecided. Show me everything!'],
    again: ['Okay, take two. Still undecided!'],
    first: ['{TO} first? Totally up to you. You’re the expert.', 'Ooh, {TO}? Or anywhere. I’m open. Famously open.'],
    next: ['Next stop {TO}! Unless you have a vibe.', '{TO} next? I think. Roads are confusing.'],
    bye: ['This is THE one. I’m applying from the back seat.', 'Best tour ever. I’d major in this car.'],
    sour: ['My parents will hear about this. Eventually. When I can stand.'],
    chat: [
      'Is it weird to bring a ring light to a lecture? Asking for me.',
      'My essay is about a sandwich. It’s a metaphor. For what, I’m still deciding.',
      'Every school I’ve toured says “work hard, play hard.” I do neither hard.',
      'Do you think I can double major in napping?',
      'I told my counselor I “thrive in ambiguity.” Hence this road trip.',
      'Every dorm is “cozy.” I looked it up. That means “ha.”',
      'I packed three planners. None of them have a plan in them.',
      'Do absences count if the weather’s really nice?',
    ],
    campus: [['10 minutes apart', 'Ten minutes between some classes? This place is a cardio program.'], ['800 registered', 'More than 800 student groups? I want to join them all. Help.'], ['famously approach', 'Do I adopt a squirrel, or does a squirrel adopt me?']],
    cues: {
      arrive: ['Here! Here! Stop the car!', 'Oh, this one’s going on my vision board.', 'Pull over, this is so aesthetic.'],
      miss: ['Did you thread that on purpose?!', 'I just saw my whole transcript flash by.', 'That was way too close. Do it again.'],
      air: ['We’re flying! Is that a credit?', 'Airborne! Like my GPA hopes.'],
      shortcut: ['Grass route! So interdisciplinary.', 'Cutting across. I already feel like a local.'],
      drift: ['Whoa, sideways learning!', 'My stomach enrolled somewhere else.'],
      fast: ['Faster! Outrun my student loans!', 'This is what early decision feels like!'],
      bump: ['Fine! It’s all part of the process.', 'That’s a teachable moment.'],
      crash: ['My college essays! They’re everywhere!', 'Okay. That one hurt my chances.'],
      horn: ['Hello, future classmates!', 'Love that energy.'],
      idle: ['Are we… contemplating?', 'Is this the thoughtful part of the tour?'],
      after: ['Adding that to the vision board!', 'Obsessed. Next!', 'That just moved up my list.'],
      lost: ['It’s fine. Nobody wanted it. I wanted it.', 'It’s fine. I’m fine. Totally chill.'],
      back: ['You came back! Most tours just leave.'],
    },
    wishes: {
      tune: { ask: 'Can we get something dreamy on? Hit {R}!', thanks: 'Yes. This is my montage music.' },
      honk: { ask: 'My cousin goes here! {She}’s up ahead. Honk ({H}) so {she} knows I’m fun!', thanks: '{She} waved! I’m officially cool.' },
      brisk: { ask: 'Floor it! I want to feel like I have direction!', thanks: 'Woo! Direction achieved!' },
      cruise: { ask: 'Slower for a sec, I’m texting my mom my entire future.', thanks: 'Sent. She replied “k.”' },
      grab: { ask: 'Club flyers on the road! Grab three. I collect commitment.', thanks: 'Three more clubs! I’m president of one now.' },
      swing: { ask: 'Swing through the next turn like you mean it!', thanks: 'Ha! That was a complete 180. Or like 90.' },
    },
  },
  {
    name: 'Uncle Walt', role: 'alumnus', look: { seed: 7720, outfit: 'casual', backpack: false }, part: /older/, thrill: false, friend: ['Hank', 'golf buddy'], station: 'jazz', genre: 'jazz',
    haul: { goal: 'Grab pennants', shape: 'pennant' },
    hello: ['Walt! Retired Tuesday. I now have nowhere to be, and I’m early.', 'Howdy! Forty years in insurance. Let’s not make a claim today.', 'Uncle Walt! First time in town. Got my camera and my thermos.'],
    again: ['Second attempt. I brought more snacks.'],
    first: ['I had a whole itinerary. Laminated. Left it at the motel. {TO}?', 'You’re the captain. I defer. But {TO} looks nice.'],
    next: ['Onward to {TO}. Smoothly, if you please.', 'How about {TO}? No rush. There’s never a rush.'],
    bye: ['Now that’s motoring! I’m putting this car in my will.', 'Splendid trip. My knee approves, and it approves of nothing.'],
    sour: ['I’m going to lie down in a very stationary place.'],
    chat: [
      'I got early-bird dinner at 3:15. I was the only one. It was glorious.',
      'I used to umpire Little League. Very little scares me.',
      'The secret to retirement is a good pair of walking sandals.',
      'I brought eleven chargers and left my phone plugged in at home.',
      'In my day, college cost a firm handshake and a sack of corn.',
      'Is this car always this low or have I shrunk?',
      'My wife says I narrate. I said, “Walt disagrees.”',
      'I once parallel parked in one move. Nobody saw it. It haunts me.',
    ],
    campus: [['throw shade', 'They sank a library to keep shade off the corn. Tremendous priorities.'], ['Shampoo-Banana', '“Shampoo-Banana”! A fellow at the motel taught me that one.'], ['Miles of level', 'Miles of corn and soybeans all around. An ocean you can butter.']],
    cues: {
      arrive: ['Ooh, pull in. I need this for the calendar.', 'Stop here! February’s photo, right there.', 'Hold it. Camera’s warming up. So am I.'],
      miss: ['Good gracious, my thermos!', 'I felt that in my premiums.', 'A little wider, friend. I’m too young to retire twice.'],
      air: ['Wheels belong DOWN!', 'I did not pack for aviation.'],
      shortcut: ['This is somebody’s lawn!', 'Is this a shortcut or a putting green?', 'My chiropractor will hear about this.'],
      drift: ['We’re sliding! Why are we sliding?', 'The thermos has become a centrifuge.'],
      fast: ['Easy! I’ve got a pie in the trunk!', 'Slow down, the scenery’s getting smear-y.'],
      bump: ['Just a love tap. I hope.', 'That’ll buff out. Probably.'],
      crash: ['My lumbar!', 'I know a guy for that. Several guys.'],
      horn: ['Toot toot to you too.', 'Must we announce ourselves?'],
      idle: ['Lovely spot to sit. Any reason?', 'Taking in the asphalt, are we?'],
      after: ['Thumbs up! Well, thumb in frame. Close enough.', 'Got it. Slightly blurry. Artistic.', 'That’s one for the newsletter.'],
      lost: ['Ah well. I’ve lost bigger things. A boat.', 'No matter. I’ll mention it at dinner.'],
      back: ['There you are. I guarded the snacks.'],
    },
    wishes: {
      tune: { ask: 'Put on a little jazz, would you? Tap {R}.', thanks: 'Ahh. Smooth as freshly poured asphalt.' },
      honk: { ask: 'That’s my old golf buddy ahead! Give {him} a toot ({H}).', thanks: 'Ha! Still owes me twenty bucks.' },
      brisk: { ask: 'Go on, open her up a little. Don’t tell your aunt.', thanks: 'Whoo-ee! My cardiologist never needs to know.' },
      cruise: { ask: 'Gentle for a bit. I’m pouring coffee from the thermos.', thanks: 'Not a drop. A triumph of engineering.' },
      grab: { ask: 'Souvenir pennants! Snag three. The grandkids expect tribute.', thanks: 'Fine haul! Grandpa delivers.' },
      swing: { ask: 'Take a corner with some gusto. My personal suspension needs testing.', thanks: 'Still assembled! Remarkable.' },
    },
  },
  {
    name: 'Rosalind', role: 'critic', look: { seed: 5190, outfit: 'casual', backpack: false }, part: /professor/, thrill: false, friend: ['Vera', 'rival critic'], station: 'folk', genre: 'folk',
    haul: { goal: 'Grab postcards', shape: 'postcard' },
    hello: ['Darling! I’m reviewing architecture for a magazine I started this morning.', 'Rosalind. Critic. Visionary. Please don’t brake near my scarf.', 'Rosalind. Foreign correspondent. Well, from two towns over. Inspire me.'],
    again: ['A second viewing. How avant-garde.'],
    first: ['Begin with {TO}. Or defy me. Defiance is chic.', 'Take me to {TO}. I sense important masonry.'],
    next: ['Now {TO}. The muse insists.', 'I require {TO}. Immediately. Gently.'],
    bye: ['Transcendent. Five stars and a single tear.', 'Divine. You’ve earned a mention in issue one.'],
    sour: ['My review is one word: nausea.'],
    chat: [
      'Every window is an opinion. Most of them are wrong.',
      'I once wept at a parking garage. The lines, darling.',
      'Brick is just clay that believed in itself.',
      'Circulation of my magazine is up forty percent. We have seven readers.',
      'I don’t eat lunch. I experience cheese.',
      'Notice the negative space. That’s where my ex used to sit.',
      'Beige paint is a cry for help. That’s the lead story in issue two.',
      'My scarf is load-bearing. Don’t ask.',
    ],
    campus: [['Miles of level', 'A whole town encircled by corn and soybeans. Bold staging.'], ['famously approach', 'Squirrels that stroll right up to people. I respect the confidence.'], ['sunk below ground', 'A library sunk underground? Architecture with stage fright. I adore it.']],
    cues: {
      arrive: ['Stop! The light! The facade!', 'Halt. This building is speaking to me.', 'Pull over before the moment curdles.'],
      miss: ['Proximity is not a style!', 'My scarf flinched.'],
      air: ['Darling, I’m an art critic, not a chandelier!'],
      shortcut: ['Darling, landscaping is also art!', 'We are vandalizing a meadow.'],
      drift: ['Compositionally chaotic!', 'I’m sliding across my own upholstery.'],
      fast: ['Slower! Art cannot be blurred!', 'This pace has no subtext.'],
      bump: ['A bold choice. Incorrect, but bold.', 'Brutalism is a style, not an instruction.'],
      crash: ['My monocle! I don’t even own one!', 'Catastrophe. Derivative catastrophe.'],
      horn: ['So gauche.', 'Announce less, darling.'],
      idle: ['Are we paused for effect?', 'Stillness is powerful. For about five seconds.'],
      after: ['Framed. Hung. Sold.', 'Provocative. Onward.', 'Nine out of ten. I never give ten.'],
      lost: ['Disappointing. Like most sequels.', 'Denied. I’ll process this in an editorial.'],
      back: ['You return. Like an unfashionable trim.'],
    },
    wishes: {
      tune: { ask: 'Folk music, please. Something with yearning. Press {R}.', thanks: 'Mm. Acoustic integrity.' },
      honk: { ask: 'A rival critic ahead! Honk ({H}), tastefully.', thanks: '{She} looked rattled. Perfection.' },
      brisk: { ask: 'A burst of speed, darling. I need catharsis.', thanks: 'Cleansed! Absolutely cleansed.' },
      cruise: { ask: 'Slow down. Let the streetscape breathe.', thanks: 'Exquisite pacing.' },
      grab: { ask: 'Postcards adrift on the road! Rescue three. For the archive.', thanks: 'Archived. History thanks you.' },
      swing: { ask: 'Give me swooping curves. Baroque ones!', thanks: 'Such movement! Such drama!' },
    },
  },
  {
    name: 'Bram', role: 'vlogger', look: { seed: 9044, outfit: 'casual', backpack: false }, part: /grad_student/, thrill: true, friend: ['Riley', 'superfan'], station: 'rock', genre: 'rock',
    haul: { goal: 'Grab snack bags', shape: 'snack' },
    hello: ['What is UP. Welcome to Bram’s Road Bites. Huge day for the channel.', 'Yo! I’m filming “One Tank, No Plan.” You’re the plan.', 'Bram here. And we’re live! Technically recording. Anyway, hi!'],
    again: ['Bloopers happen, chat. Rolling again!'],
    first: ['{TO} looks snack-adjacent. Let’s roll!', 'Chat says {TO}. Chat is my brother. Let’s go.'],
    next: ['Next up: {TO}. Or whatever. It’s content.', '{TO}! I can smell the engagement.'],
    bye: ['Chat, we did numbers today. Four likes!', 'Legendary episode. You’re getting a shout-out AND half a pretzel.'],
    sour: ['I’m gonna need to edit that whole episode out.'],
    chat: [
      'My brand is “guy in car.” It’s a crowded space.',
      'I reviewed a gas station burrito for nine minutes. Art takes time.',
      'Smash that like button. Not literally. Please don’t smash.',
      'I got sponsored once. By my mom. Exposure plus lasagna.',
      'Today’s thumbnail face is going to be unhinged.',
      'People ask how I stay humble. The view count helps.',
      'I tried mukbang in a lecture hall once. Security was not a fan.',
      'Every road is a runway if your standards are low enough.',
    ],
    campus: [['Miles of level', 'Surrounded by miles of cornfields. Infinite snacks, chat.'], ['around 1900 to add charm', 'Squirrels brought in around 1900 for charm. Elite content strategy.'], ['buses at no charge', 'Bus rides free with an i-card? Don’t tell my sponsors. I have no sponsors.']],
    cues: {
      arrive: ['Yo, pull over, pull over!', 'Content spotted! Hit the brakes!', 'Stop! This is the thumbnail!'],
      miss: ['CLIP IT! Somebody clip that!', 'Inches, chat! Inches!', 'That deserves slow motion.'],
      air: ['AIRTIME! We’re gonna go viral!', 'Hang time! Huge hang time!'],
      shortcut: ['Off-road arc! Let’s go!', 'Shortcut speedrun, any percent!', 'The grass is just a suggestion, chat.'],
      drift: ['Drift check! How are we looking?', 'Sideways is a direction!'],
      fast: ['Send it! SEND IT!', 'This is the cold open right here!'],
      bump: ['We’ll cut that.', 'Practical effects, baby.'],
      crash: ['My gimbal! My beautiful gimbal!', 'Okay, that one’s too real.'],
      horn: ['Honk if you subscribe!', 'Say hi to the fans!'],
      idle: ['Chat, is the stream frozen?', 'Dead air, dude. Dead air.'],
      after: ['Banger shot. Moving on!', 'That’s going in the sizzle reel.', 'Golden. Next location!'],
      lost: ['Oof. Unsubscribes incoming.', 'That’s a cut for sure.'],
      back: ['The driver returns! Character development.'],
    },
    wishes: {
      tune: { ask: 'Need a rock soundtrack! Hit {R}!', thanks: 'Now THIS is an intro.' },
      honk: { ask: 'That’s my one superfan ahead! Honk with {H}!', thanks: 'Fan interaction! Wholesome!' },
      brisk: { ask: 'Punch it! We need a speed segment!', thanks: 'Certified zoomies!' },
      cruise: { ask: 'Ease off a sec, I’m doing a voiceover.', thanks: 'Nailed it in one take. Rare.' },
      grab: { ask: 'Snack bags in the road! Grab three. Don’t ask why they’re there.', thanks: 'Fully stocked! Snack security!' },
      swing: { ask: 'Whip through a few turns for the vlog!', thanks: 'Cinematic! I’m carsick and grateful.' },
    },
  },
];

const CAST: Record<string, Partial<Recurring>> = {
  Imogen: { likes: ['denim', 'student'] },
  'Uncle Walt': { age: 'older', likes: ['older'] },
  Rosalind: { age: 'adult', jobs: ['professor'], likes: ['professor'] },
  Bram: { jobs: ['grad_student'], likes: ['grad'] },
};

export const GUESTS: Guest[] = WRITTEN.map(({ role, look: plain, friend: [pal, what], ...g }) => {
  const friend = part({ name: pal, id: `trip:${g.name}:${pal}`, backpack: false }, what);
  const who = part({ name: g.name, id: `trip:${g.name}`, outfit: plain.outfit === 'student' ? 'student' : 'casual', backpack: false, ...CAST[g.name] }, role), look = wear(plain, { name: g.name, role: who.role, gender: who.gender });
  const { ask, thanks } = g.wishes.honk;
  return { ...g, name: who.name, look, who, sex: look.gender, pal: friend, friend: friend.gender, wishes: { ...g.wishes, honk: { ask: fillPronouns(ask, friend.gender), thanks: fillPronouns(thanks, friend.gender) } } };
});

export function renamed(text: string, names: ReadonlyMap<string, string>) {
  for (const [a, b] of names) text = text.replace(new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), b);
  return text;
}

export function guestBack(g: Guest): Guest {
  if (!g.who || !g.pal) return g;
  const look = wear(g.look, { name: g.name, role: g.look.role || g.who.role });
  const pal = part(g.pal, g.pal.role);
  if (fits(g.name, look.gender) && look.gender === g.sex && pal.name === g.pal.name && pal.gender === g.friend) return g;
  const name = nameFor(look.gender, look.seed ?? 0, g.name), names = new Map(name === g.name ? [] : [[g.name, name]]);
  const say = (l: readonly string[]) => l.map((t) => renamed(t, names));
  const cues = { ...g.cues };
  for (const k of Object.keys(cues) as Cue[]) cues[k] = say(cues[k]);
  const wishes = Object.fromEntries(Object.entries(g.wishes).map(([k, w]) => [k, { ask: renamed(w.ask, names), thanks: renamed(w.thanks, names) }])) as Guest['wishes'];
  const honk = WRITTEN.find((w) => w.name === g.name || `trip:${w.name}` === g.who.id)?.wishes.honk ?? wishes.honk;
  wishes.honk = { ask: fillPronouns(honk.ask, pal.gender), thanks: fillPronouns(honk.thanks, pal.gender) };
  const who = part({ ...g.who, name, gender: look.gender, role: look.role }, look.role);
  return { ...g, name, look, who, sex: look.gender, pal, friend: pal.gender, cues, wishes, hello: say(g.hello), again: say(g.again), first: say(g.first), next: say(g.next),
    bye: say(g.bye), sour: say(g.sour), chat: say(g.chat), campus: g.campus.map(([a, b]) => [a, renamed(b, names)] as const) };
}

const host = (name: string, role: string, plain: Appearance, more: Partial<Recurring>) => {
  const who = part({ name, id: `trip:${name}`, outfit: 'casual', shirt: plain.shirt, backpack: false, ...more }, role);
  return { name: who.name, who, look: wear(plain, { name, role: who.role, gender: who.gender }) };
};
export const EXAMINER = host('Mr. Okafor', 'driving examiner', { seed: 8123, outfit: 'casual', shirt: '#5a6b7d', backpack: false }, { age: 'older', jobs: ['professor'] });
export const COACH = host('Coach Vega', 'parking coach', { seed: 4410, outfit: 'casual', shirt: '#2f7fe0', backpack: false }, { gender: 'female', outfit: 'athlete', jobs: ['jogger'], likes: ['jogger', 'athlete'] });
export const TRIP_CAST: readonly Part[] = [...GUESTS.map((g) => g.who), EXAMINER.who, COACH.who];
export const hostOf = (seed?: number) => [...GUESTS, EXAMINER, COACH].find((h) => h.look.seed === seed)?.who;

export const SIGHTS: { lore: RegExp; say: string }[] = [
  { lore: /basement with bowling/, say: 'The Union! Food court, hotel, AND bowling in the basement. You could just never leave.' },
  { lore: /pineapple finial/, say: 'Foellinger’s dome: 396 bulbs and a pineapple on top. Somebody fought for that pineapple.' },
  { lore: /turned 100 in 2024/, say: 'Main Library, over a hundred years old. I suddenly feel behind on my reading.' },
  { lore: /Stage 5/, say: 'Free concerts right in the Krannert lobby. Culture, no cover charge.' },
  { lore: /four touchdowns/, say: 'Four touchdowns in twelve minutes back in 1924. I need longer than that to find parking.' },
  { lore: /spaceship-shaped/, say: 'Opened in 1963 and it still looks like a spaceship ready for liftoff.' },
  { lore: /best date spot/, say: 'Japan House. Voted best date spot. This isn’t a date. This is a tour.' },
  { lore: /Grainger Bob/, say: 'The engineering library has a persona, Grainger Bob. Students vote on his Halloween costume.' },
  { lore: /measured starlight electrically/, say: 'They measured starlight with electricity in there. I struggle with a phone charger.' },
  { lore: /50,000 objects/, say: 'Over 50,000 objects from six continents, and it’s free. Free!' },
  { lore: /link campus stops at the Armory/, say: 'Coaches to Chicago leave from here. Nice try, but I’m having more fun.' },
  { lore: /garage space for builders/, say: 'Glass walls and a maker garage. Finally, a building that gets cars.' },
];

export const NAMED: Record<string, { lore: RegExp; say: string }> = {
  'Altgeld Hall': { lore: /Altgeld Chimes/, say: 'The Altgeld Chimes live up there. Generations have heard them play the fight song.' },
  'Business Instructional Facility': { lore: /"BIF"/, say: 'Everyone just calls it the BIF. Excellent nickname. No notes.' },
};

export const ROADSIDE: { lore: RegExp; say: string }[] = [
  { lore: /heart of Campustown/, say: 'Green Street, the heart of Campustown! Everybody’s out.' },
  { lore: /rub Lincoln's nose/, say: 'That’s Lincoln Hall, where students rub Abe’s nose for exam luck.' },
  { lore: /test plots since 1876/, say: 'They’ve grown test crops in those plots since 1876. That’s commitment.' },
  { lore: /lamp post on a timer/, say: 'Kiss under the Eternal Flame on the Quad and it’s forever. The flame’s a lamp on a timer.' },
  { lore: /ghost in the English Building/, say: 'Legend says the English Building has a ghost. Drive on. Briskly.' },
  { lore: /dorm-room|REO Speedwagon met/, say: 'A rock band got its start jamming in those dorms in the sixties.' },
  { lore: /circular dairy barns/, say: 'Round barns! No corners for a cow to hide in.' },
  { lore: /engineered creek/, say: 'Boneyard Creek! Spooky name, tasteful terraces.' },
  { lore: /steam tunnels under campus/, say: 'All the steam tunnels under campus lead back to that power plant. Creepy. I love it.' },
];

export const COMMON = {
  bus: ['Big bus energy.', 'That bus has seen things.', 'Everyone on that bus is judging us.'],
  rain: ['Great. Cinematic weather.', 'The wipers are doing their best.'],
  snow: ['Snow day! I hope somebody plowed.', 'Look at that snow. Very greeting card.'],
  night: ['Night tour! Spooky and exclusive.', 'Everything looks more expensive at night.'],
  classChange: ['Class change! Where did all these people come from?'],
  startle: ['Easy! You made somebody jump.', 'Watch out for people on foot!'],
};

export const OAK = {
  hello: ['I’m Mr. Okafor. This clipboard is Deborah. {E} signals your turns. Impress Deborah.', 'Thirty years examining. Press {E} to signal. Don’t show me anything new.'],
  again: ['Back again. I’ve sharpened a fresh pencil.', 'Attempt two. Or five. I’ve stopped counting.'],
  turn: ['Coming up, {TURN}.', 'Take a {TURN}, if you would.', 'Next, {TURN}.', 'Brace yourself. {TURN}.'],
  nice: ['Adequate. High praise.', 'My pencil is pleased.', 'Textbook. I wrote the textbook.', 'Competent! How refreshing.', 'I may frame this maneuver.'],
  streak: ['Flawless so far. I’m suspicious.', 'Not a single mark. Are you a driving instructor?', 'My pencil is getting bored. Wonderful.'],
  chat: [
    'My clipboard’s name is Deborah. Deborah sees all.',
    'My last pupil waved at every dog. Both hands. Failed.',
    'I drive exactly the speed limit. Even in my dreams.',
    'People think examiners enjoy this. We enjoy it a little.',
    'Check your mirrors. Now check your conscience.',
    'This car has a second brake pedal. For my peace of mind.',
    'I once failed a man for humming off-key. I’m kidding. Mostly.',
  ],
  cruise: ['Cruise control. The thinking driver’s choice.', 'Engaging serenity.'],
  wait: ['A red light. Time to reflect.', 'Patience. The rarest driving skill.', 'We wait. Like civilized people.'],
  idle: ['The car moves when you press the pedal.', 'Is this a protest?'],
  lost: ['That is not our route. That is an adventure.', 'Wrong way! My clipboard is alarmed.'],
  edge: ['My pen is running out of ink and I am running out of patience.', 'You are on thin, thin asphalt.'],
  horn: ['Was that honk for me?', 'The horn is for emergencies. Not greetings.'],
  victim: ['Not your fault. I’m noting THEIR plate.'],
  twist: ['Surprise check! One honk ({H}) to test the horn.', 'Pop quiz! Test the horn. {H}, once.'],
  twistOk: ['Horn functional. Ears ringing.', 'Loud and lawful.'],
  twistMiss: ['Horn untested. No penalty. Only sighs.'],
  near: ['That was close enough to read their bumper sticker.', 'Give them room. Give ME room.'],
  finish: ['Pull over ahead and stop. Soft as setting down soup.'],
  fail: 'That’s enough. Engine off. My clipboard and I need a moment.',
  great: ['Passed! Immaculate. Even my clipboard is blushing.', 'Superb. You’ve passed. I must sit with my feelings.'],
  fine: ['You’ve passed. A few wobbles, but you’ve passed.', 'A pass! My pencil and I will allow it.'],
  scrape: ['You passed. Barely. I need a lie-down.'],
  scrapeSpeed: ['You passed. Barely. Make friends with that speedometer.'],
};
export const QUIPS: Record<Fault, L> = {
  speed: ['Nobody is chasing us!', 'The limit is a number. Obey the number.', 'Slow down or I’ll start sighing audibly.'],
  stop: ['That was a rolling suggestion of a stop.', 'Stop means the wheels cease. All of them.'],
  over: ['We have overshot. Emotionally and physically.'],
  red: ['Red! The angriest color!', 'That light and I are both very disappointed.'],
  signal: ['No signal? Am I meant to read minds?', 'The blinker is free. Use the blinker.'],
  late: ['A late signal is just a confession.'],
  lane: ['Wrong side! Those cars have faces!', 'Our lane is the other one.'],
  curb: ['The lawn is not a lane.', 'We’ve gone agricultural.'],
  crash: ['My clipboard felt that.', 'That will come out of someone’s afternoon.'],
  bump: ['A love tap on my permanent record.', 'We touched it. Why did we touch it?'],
  ped: ['People! Those are people!'],
  route: ['Lost, are we? I’ll allow a mulligan. A costly one.'],
  horn: ['Excessive honking. Noted in ink.'],
  drift: ['No stunts! My pension!'],
};

export const VEGA = {
  hello: ['Welcome to Parking Bootcamp! I’ve limited your speed. You’re welcome.', 'Rookie! Into the box and hold still. Believe in yourself.'],
  up: ['{LEVEL} course! Tighter spots. Bigger dreams.', 'Welcome back, champ. {LEVEL} course today.'],
  again: ['Run it back! Legends are made in lot drills.'],
  moves: {
    either: ['Any way you like. Surprise me.', 'Freestyle! Just get it in there.'],
    nose: ['Nose in! Swing wide like you mean it.', 'Front first. Commit!'],
    back: ['Back it in! Stop on the blue outline first.', 'Reverse entry. This is where heroes park.'],
    parallel: ['Parallel parking. Pull up beside the front car!', 'Parallel time. Your ancestors are watching.'],
  } as Record<Move, L>,
  praise: ['I could cry. I am crying.', 'Put that park in a museum!', 'Textbook! Somebody call your mother!', 'Chef’s kiss. From a parking coach.'],
  meh: ['Inside-ish. I’ll take it.', 'It’s parked. Legally, probably.', 'We move on and never speak of it.'],
  ouch: ['That’s somebody’s bumper, champ!', 'Rubbing is NOT parking!', 'Feel the pain. Then feel the brake.'],
  cone: ['The cone! It had a family!', 'Cone down! We have a cone down!', 'That cone believed in you.'],
  okay: ['Solid! I’d park near that.', 'Good hustle, champ!', 'Respectable angles!'],
  streak: ['Two beauties in a row! You’re on fire!', 'Nobody parks like that at the grocery store!'],
  slow: ['Tangled up? {E} sets you back at the start.', 'I’ve seen glaciers park faster. {E} for a fresh try!'],
  shifts: ['Pick a gear and love it!', 'Forward, back! This isn’t a rowing machine!'],
  wrongBack: ['Other way! Reverse means the back goes first!'],
  wrongIn: ['You got it in backwards. Bold. Wrong.'],
  messy: ['You flattened half my cones. They’re family.', 'My cones will need time to heal.'],
  top: ['Flawless. I have nothing left to teach you.', 'A parking prodigy! I’m putting you on the fridge.'],
  grad: ['You scraped through. Next time the spaces shrink!', 'Done is done! Tighter spaces next time.'],
  okayEnd: ['Solid work, pro. Come chase a cleaner run.'],
};
