import type { Icon } from '../../../icons.ts';
import type { Setting } from '../contract.ts';
import type { Grumbles } from '../temper.ts';

export type Mood = 'errands' | 'showoff' | 'queasy';
export type StopKind = 'errand' | 'show' | 'breather';
export type StyleKind = 'smooth' | 'brisk' | 'calm';

export interface StopLines { what: string; ask: string; thanks: string; icon: Icon }
export interface StyleLines { label: string; hint: string; ask: string; thanks: string; miss: string; nag: string[] }

export const RIDERS: Record<Mood, {
  title: string; pitch: string; gold: string; like: Setting[]; stops: Setting[];
  intro: string; handover: string[]; no: string[]; ouch: Grumbles; idle: string[]; bye: [string, string];
}> = {
  errands: {
    title: 'Errand chauffeur', pitch: 'the owner rides along with a to-do list', gold: 'grant requests without dawdling',
    like: ['dorm', 'home', 'library', 'office', 'class'], stops: ['cafe', 'food', 'shop', 'library', 'dorm'],
    intro: '{c} wants to ride along to the shop. Fair warning: {c} has a list.',
    handover: ['Shotgun! I have a few tiny requests. Medium requests.', 'A chauffeur! I made a list. It’s double-sided.'],
    no: ['Fine. I’ll survive. Dramatically.', 'Crossing that off. In angry pen.', 'Okay, okay. You’re the boss of my car.'],
    ouch: { easy: ['Was that on the itinerary?', 'Oops. I do that every Tuesday.'], sore: ['That was my favorite bumper!', 'Add “bumper” to the list.'], cross: ['I’m adding “find another driver” to the list.', 'My to-do list now has a dent in it. So does the car.'] },
    idle: ['You drive like someone who reads manuals.', 'Dez said you were reliable. Dez also said that about this car.', 'I usually take the bus. This has fewer accordions.'],
    bye: ['Five stars. I’d ride with you anywhere.', 'We got here. Technically a success.'],
  },
  showoff: {
    title: 'Victory lap', pitch: 'the owner wants one last grand tour', gold: 'put on a show and keep the paint on',
    like: ['greek', 'sport', 'arts', 'food'], stops: ['greek', 'dorm', 'sport', 'food', 'arts'],
    intro: '{c} is coming along and wants the whole campus to see it happen.',
    handover: ['Before the shop gets her, she deserves a farewell tour!', 'Windows down! Let campus know we’re here.'],
    no: ['Wow. No sense of occasion.', 'My fans will hear about this.', 'Straight to the shop? Like a dentist?'],
    ouch: { easy: ['Tell me nobody filmed that.', 'That was choreography. Obviously.'], sore: ['Not the dramatic entrance I meant!', 'My public saw that!'], cross: ['This is a farewell tour, not a demolition derby!', 'I’m slouching so my fans can’t see me.'] },
    idle: ['Did you see them look? They looked.', 'I’m going to miss this car for at least a weekend.', 'Pretend you’re my bodyguard. Nod slowly.'],
    bye: ['Legendary. People will talk about this for days.', 'That had all the flair of a dentist’s waiting room.'],
  },
  queasy: {
    title: 'Nervous passenger', pitch: 'a carsick owner who needs a soft ride', gold: 'a smooth ride that still gets there',
    like: ['lab', 'cafe', 'green', 'shop', 'class'], stops: ['green', 'cafe', 'library', 'arts'],
    intro: '{c} gets carsick and still insists on coming along. Easy on the pedals.',
    handover: ['I get a little carsick. A lot carsick. No sudden moves.', 'Please drive like there’s soup on the dashboard.'],
    no: ['I’ll just stare at the horizon. Intensely.', 'No break? Bold choice. For both of us.', 'Okay. Breathing. I’m breathing.'],
    ouch: { easy: ['Was that supposed to happen? Say yes.', 'Eep. I’m fine. Mostly fine.'], sore: ['My stomach is filing a complaint.', 'Where’s the paper bag? Where is it?'], cross: ['I knew it! I knew cars were a mistake!', 'I’m walking everywhere forever. Starting in my head.'] },
    idle: ['This is nice. Suspiciously nice.', 'I counted every stop sign. We’re doing great.', 'Ginger candy? No? More for me.'],
    bye: ['I didn’t even need the paper bag!', 'Solid ground. I love you, solid ground.'],
  },
};

export const ERRANDS: Partial<Record<Setting, StopLines>> = {
  cafe: { what: 'a coffee', ask: 'Can we stop at {p}? I run on espresso and spite.', thanks: 'Ahh. I can see colors again.', icon: 'coffee' },
  food: { what: 'a snack', ask: '{p} is basically on the way. Snack run?', thanks: 'I got you fries. I ate your fries.', icon: 'food' },
  library: { what: 'a book drop', ask: 'My book is due at {p}. The fines are getting personal.', thanks: 'Returned! The librarian almost smiled.', icon: 'book' },
  dorm: { what: 'a friend’s notes', ask: 'My friend at {p} owes me notes. Quick stop?', thanks: 'Notes acquired. They’re mostly doodles.', icon: 'book' },
  home: { what: 'a borrowed jacket', ask: 'My roommate left my jacket at {p}. Swing by?', thanks: 'My jacket! It smells like someone else’s cologne.', icon: 'bag' },
  greek: { what: 'a borrowed speaker', ask: 'Someone at {p} has had my speaker since August.', thanks: 'Reunited with my speaker at last.', icon: 'bag' },
  class: { what: 'a form drop-off', ask: 'I need to hand in a form at {p}. It’s due-ish.', thanks: 'Handed in. Bureaucracy trembles.', icon: 'book' },
  lab: { what: 'a charger', ask: 'I left my charger at {p}. It’s my emotional support charger.', thanks: 'Got it. I feel whole.', icon: 'bolt' },
  arts: { what: 'a ticket pickup', ask: 'My tickets are waiting at {p}. Front row! Ish.', thanks: 'Row F. Basically front row.', icon: 'bag' },
  sport: { what: 'a water bottle', ask: 'My lucky water bottle is at {p}. Please?', thanks: 'Lucky bottle secured. Luck is back.', icon: 'bag' },
  green: { what: 'a lost frisbee', ask: 'I think my frisbee is by {p}. Humor me?', thanks: 'Found a frisbee. Not mine. Better.', icon: 'bag' },
  shop: { what: 'a pickup order', ask: 'My order at {p} is ready. It’ll take one second.', thanks: 'That took four seconds. Worth it.', icon: 'bag' },
};

export const SHOWS: StopLines[] = [
  { what: 'show off', ask: 'My friends are outside {p}. Pull up and honk. Make it iconic.', thanks: 'Did you see their faces? Iconic.', icon: 'photo' },
  { what: 'a photo op', ask: '{p}! Perfect backdrop. Stop there and give them a honk.', thanks: 'That one’s going straight to my profile.', icon: 'photo' },
  { what: 'a grand entrance', ask: 'My club meets at {p}. Let’s arrive like celebrities.', thanks: 'They cheered! One of them definitely cheered.', icon: 'photo' },
];

export const BREATHERS: Partial<Record<Setting, StopLines>> = {
  green: { what: 'fresh air', ask: 'Could we pause by {p}? I need to look at a tree.', thanks: 'Good tree. Very grounding tree.', icon: 'tour' },
  cafe: { what: 'ginger tea', ask: '{p} has ginger tea. My stomach is begging.', thanks: 'Ginger. Nature’s seatbelt.', icon: 'coffee' },
  library: { what: 'a quiet minute', ask: 'Can we sit by {p} for a second? Libraries calm me down.', thanks: 'Shh. I feel better already.', icon: 'book' },
  arts: { what: 'a breather', ask: 'Let’s stop by {p}. I want to admire something that isn’t moving.', thanks: 'Culture really settles the stomach.', icon: 'tour' },
};
export const BREATHER: StopLines = { what: 'a breather', ask: 'Can we pull over by {p}? The world is wobbling.', thanks: 'Okay. The horizon is back where it lives.', icon: 'tour' };

export const STYLES: Record<Mood, Partial<Record<StyleKind, StyleLines>>> = {
  errands: {
    smooth: { label: 'Steady hands', hint: 'Keep it steady and unhurried', ask: 'Keep it steady a moment. I’m texting my professor.', thanks: 'Sent. Zero typos. You’re a saint.', miss: 'I just called my professor “dude”.', nag: ['Easy! Autocorrect is winning!', 'Steady, please!'] },
    brisk: { label: 'Pick it up', hint: 'Speed up for a stretch', ask: 'We’re behind schedule. Can you hustle a little?', thanks: 'Now that’s efficiency.', miss: 'My grandma walks faster. She has a scooter, but still.', nag: ['A bit more pep?', 'The schedule! Think of the schedule!'] },
  },
  showoff: {
    brisk: { label: 'Open it up', hint: 'Give them a fast stretch', ask: 'Open her up! I want to feel the wind in my eyebrows.', thanks: 'WOO! My eyebrows have never felt so alive.', miss: 'That was a parade. A slow parade.', nag: ['Faster! The eyebrows demand it!', 'Come on, she’s got more in her!'] },
    calm: { label: 'Cruise cool', hint: 'Roll along slowly and look cool', ask: 'Slow cruise for a bit. Cool people never rush.', thanks: 'Effortless. We looked so effortless.', miss: 'Nobody saw us. We were a blur.', nag: ['Slower! Cool is a pace!', 'Ease off, let them look!'] },
  },
  queasy: {
    smooth: { label: 'Gentle now', hint: 'Keep it steady: no rushing, no hard turns', ask: 'Gently for a little while. My lunch is reconsidering.', thanks: 'Smooth as pudding. Thank you.', miss: 'I need a moment. And a mint.', nag: ['Whoa, gently!', 'Corners! Corners are my enemy!'] },
    calm: { label: 'Take it slow', hint: 'Keep the speed down for a while', ask: 'Could we go slower for a bit? The trees are going by too fast.', thanks: 'Much better. The trees are trees again.', miss: 'So many trees. So fast.', nag: ['Too fast, too fast!', 'Slower, please!'] },
  },
};

export const CROWD = ['Looking good!', 'Nice ride!', 'Over here!', 'Work it!'];


export interface Load { what: string; ask: string; ouch: string[]; sound: string; done: string }
export const RATTLED: Grumbles = {
  easy: ['My car just sent me a little alert. All good back there?', 'Felt that in my soul. Probably nothing.'],
  sore: [],
  cross: ['My phone keeps buzzing. Please tell me that’s not my cargo.', 'I packed that with love! Love and some newspaper!'],
};
export const LOADS: Partial<Record<Setting, Load>> = {
  cafe: { what: 'a three-tier cake', ask: 'There’s a three-tier cake in the back for Dez’s birthday. Don’t tell Dez.', ouch: ['The frosting!', 'Tier three is leaning!'], sound: 'impact_soft', done: 'Is that a cake? Nobody tell me anything.' },
  food: { what: 'a vat of chili', ask: 'The chili cook-off entry is in the trunk. The lid is more of a suggestion.', ouch: ['I smell chili. That’s bad.', 'The vat is sloshing!'], sound: 'impact_metal', done: 'Why does the whole shop smell incredible?' },
  lab: { what: 'a crate of glassware', ask: 'My lab’s glassware is in the back. Each beaker costs more than my rent.', ouch: ['I heard clinking. Clinking is bad.', 'Not the beakers!'], sound: 'dishes', done: 'Glassware’s all here. Science owes you one.' },
  arts: { what: 'a clay sculpture', ask: 'My ceramics final is on the back seat. It’s a swan. It’s still wet.', ouch: ['The swan’s neck!', 'My swan is becoming abstract!'], sound: 'impact_soft', done: 'That swan looks majestic. Slightly damp, but majestic.' },
  class: { what: 'a model bridge', ask: 'My spaghetti bridge project is in the back. Two hundred strands of hope.', ouch: ['Was that a crunch?', 'The spaghetti can’t take this!'], sound: 'impact_wood', done: 'A bridge made of pasta, and it survived. Impressive.' },
  library: { what: 'a tower of old books', ask: 'There are forty antique books stacked in the back. They predate brakes.', ouch: ['The first editions!', 'Pages are fluttering!'], sound: 'paper', done: 'Not a page bent. The archivists will weep.' },
  green: { what: 'trays of seedlings', ask: 'The garden club’s seedlings are in the back. They’re shy.', ouch: ['Soil everywhere!', 'The tomatoes are scared!'], sound: 'impact_soft', done: 'Every seedling accounted for. Green thumb, soft foot.' },
  dorm: { what: 'a gelatin sculpture', ask: 'Our floor made a gelatin mascot. It’s in the back. It wobbles.', ouch: ['It’s wobbling too much!', 'The mascot is jiggling ominously!'], sound: 'impact_soft', done: 'Wobbly, but intact. I’ll take it.' },
  shop: { what: 'a box of snow globes', ask: 'I’ve got two dozen snow globes back there. They’re for my aunt. All of them.', ouch: ['It’s snowing in all of them!', 'Aunt Linda will know!'], sound: 'dishes', done: 'Two dozen snow globes, zero blizzards.' },
};

export const HOT = {
  ouch: ['She’s getting toasty. Ease off!', 'The gauge only goes so high!', 'I can smell ambition. And coolant.'],
  knock: { easy: ['Did she hiccup? She does that.', 'That radiator’s held on with hope, you know.'], sore: ['Every knock makes her hotter!', 'I can smell ambition. And coolant.'], cross: ['You’re cooking her! Literally cooking her!', 'I can see the steam from my kitchen window.'] } satisfies Grumbles,
  boil: 'She’s boiling over! Give her a second.',
  stop: '{f} keeps cold water by {p}. Top her up there, or just take it easy.',
  thanks: 'Cooled right down. Drive like you mean it for a while.',
  skip: 'Going without water? Keep a light foot, then.',
};
export const OLD = {
  names: ['Bessie', 'Old Gus', 'Duchess', 'Captain Clunk', 'Mabel'],
  ouch: ['{n} hates being rushed!', 'Gently! {n} holds grudges.', '{n} is making the noise. Not the noise!'],
  knock: { easy: ['{n} felt that. {n} feels everything.', 'Did you just bump {n}? Apologize out loud.'], sore: ['Gently! {n} holds grudges.', '{n} is making the noise. Not the noise!'], cross: ['{n} is going to remember your face.', 'You’re bruising a classic! {n} has a fan club!'] } satisfies Grumbles,
  fuss: ['{n} is sulking. This happens. Give it a moment.', 'There goes {n}’s mood. Talk softly about carburetors.'],
  calm: ['Hear that? {n} is purring again.', '{n} has had a little think and is ready to roll.'],
  stop: '{f} at {p} knows {n}’s secret. A quick tweak and {n} behaves. Or nurse {n} straight there.',
  thanks: 'Listen to that purr. {f} is a wizard.',
  skip: 'No tweak? Then sweet-talk {n} the whole way.',
};
