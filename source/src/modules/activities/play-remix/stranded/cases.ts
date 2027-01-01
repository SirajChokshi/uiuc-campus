
export type Prop = 'toolbox' | 'bottle' | 'lunch' | 'books' | 'duffel' | 'keys';
export type Where = 'hood' | 'wheel' | 'trunk' | 'driver';

export interface Job { text: string; at: Where; tasks: string[]; hard?: boolean; say: string; hit: string; miss: string; fx?: 'steam' | 'sparks' | 'splash' | 'smoke'; talk?: boolean }

interface Common {
  id: string;
  title: string;
  deal: string;
  say: string;
  end: string;
  tip: number;
  fixed: boolean;
}

export type Way = Common & (
  | { how: 'bodge'; grab: string; prop: Prop; job: Job }
  | { how: 'fetch'; grab: string; prop: Prop; friend?: boolean; shop?: RegExp; job?: Job; give?: string }
  | { how: 'coach'; calm: Job; job: Job }
  | { how: 'hunt'; grab: string; give: string }
  | { how: 'escort'; grab: string; walk: string; chat: string[] }
  | { how: 'summon'; grab: string; ask: string; reply: string; back: string }
  | { how: 'jump'; job: Job }
  | { how: 'haul'; grab: string; back: string; chat?: string[] }
  | { how: 'lift'; chat: string[] }
);

export interface Case {
  id: string; name: string; drive?: boolean;
  call: string[]; ask: string; bye: string;
  steam?: boolean;
  pose: 'phone' | 'hands_on_hips' | 'angry' | 'cower' | 'look_around';
  nice: string[]; oops: string[];
  ways: [Way, Way];
}

const FOOD = /coffee|tea|convenience|grocery|bakery|dining|fresh|fast/;
const OOPS = ['That noise was new!', 'Is it supposed to hiss?', 'Gentle! It has feelings!'];
const NICE = ['Ooh, professional!', 'Look at you go!', 'Keep going, I smell victory.'];

export const CASES: Case[] = [
  {
    id: 'overheat', name: 'Overheated engine', steam: true, pose: 'hands_on_hips',
    call: ['Come on, Gerald! You promised!', 'My car’s making soup noises! Anybody?'],
    ask: 'Engine’s boiling. There’s coolant {p}, or duct tape in my trunk.',
    bye: 'Fine. It’s lawn art now.', nice: NICE, oops: OOPS,
    ways: [
      { id: 'coolant', how: 'fetch', title: 'Fetch coolant', deal: 'A quick run, an easy fix', prop: 'bottle', shop: FOOD, tip: 10, fixed: true,
        grab: 'Grab the coolant', say: 'Bless you. Gerald runs hot. Like me.',
        job: { text: 'Top up the coolant', at: 'hood', tasks: ['Let off the steam', 'Pour it in slowly', 'Screw the cap on'], say: 'Slowly! Gerald startles easily.', hit: 'splash', miss: 'steam', fx: 'splash' },
        end: 'Listen to that purr. That’s a healthy rattle.' },
      { id: 'tape', how: 'bodge', title: 'Tape the hose', deal: 'No running, fiddly work', prop: 'toolbox', tip: 20, fixed: true,
        grab: 'Dig the duct tape out of the trunk', say: 'The tape! My grandfather swore by it.',
        job: { text: 'Tape up the hose', at: 'hood', hard: true, tasks: ['Jam the hose on', 'Bury it in duct tape', 'Add more duct tape', 'Whack with confidence'], say: 'You fix. I’ll supervise from a safe distance.', hit: 'impact_metal', miss: 'engine_misfire', fx: 'steam' },
        end: 'It lives! I knew duct tape and hope would work!' },
    ],
  },
  {
    id: 'flat', name: 'Flat tire', pose: 'angry',
    call: ['My tire’s flatter than my singing!', 'Anybody know which end of a jack is up?'],
    ask: 'Flat tire. {f} has a proper jack {p}, or we bodge it with my can of foam.',
    bye: 'Three wheels is probably fine.', nice: ['Textbook!', 'You’re a natural!', 'Pit crew material!'], oops: ['Wrong way! I think.', 'That was my good hubcap.'],
    ways: [
      { id: 'jack', how: 'fetch', title: 'Borrow {f}’s jack', deal: 'A run there and back, an easy swap', prop: 'toolbox', friend: true, tip: 10, fixed: true,
        grab: 'Borrow {f}’s jack', say: '{f} owes me one. Several, actually.',
        job: { text: 'Swap on the spare', at: 'wheel', tasks: ['Crank up the jack', 'Heave on the spare', 'Tighten the nuts'], say: 'Righty tighty. Or is it lefty?', hit: 'impact_metal', miss: 'impact_metal' },
        end: 'Four round wheels! What a concept. Thank you!' },
      { id: 'foam', how: 'bodge', title: 'Bodge it with foam', deal: 'No running, fiddly work', prop: 'toolbox', tip: 20, fixed: true,
        grab: 'Find the foam can in the trunk', say: 'It expired in 2019. Foam doesn’t expire. Right?',
        job: { text: 'Foam up the flat', at: 'wheel', hard: true, tasks: ['Shake the can', 'Shake it harder', 'Aim for the valve', 'Pray it holds'], say: 'Aim for the tire, not my shoes.', hit: 'steam', miss: 'tire_chirp', fx: 'steam' },
        end: 'It’s holding! I’ll drive home very, very optimistically.' },
    ],
  },
  {
    id: 'nervous', name: 'Nervous driver', pose: 'cower',
    call: ['I stalled! Again! Is everyone looking?', 'Help! My car and I aren’t speaking!'],
    ask: 'I only passed my test on Tuesday and I stalled. Talk me through it, or grab my manual {p}?',
    bye: 'I’ll just live here now.', nice: ['Okay. Okay, I can do this.', 'My hands stopped shaking!', 'You’re better than my instructor.'], oops: ['Too much! Too much!', 'Which pedal?!', 'I’m panicking politely!'],
    ways: [
      { id: 'coach', how: 'coach', title: 'Talk them through it', deal: 'Stay calm and time your cues', tip: 20, fixed: true,
        say: 'Okay. Be gentle. I bruise emotionally.',
        calm: { text: 'Calm {w} down', at: 'driver', talk: true, tasks: ['Breathe in…', '…and breathe out', 'Loosen your grip'], say: 'Breathing. I used to be good at that.', hit: 'click', miss: 'gasp' },
        job: { text: 'Coach {w} through the restart', at: 'driver', talk: true, hard: true, tasks: ['Clutch in', 'Turn the key', 'Ease off gently'], say: 'Tell me when. Not too loud.', hit: 'light_switch', miss: 'engine_misfire' },
        end: 'I did it! I’m a real driver! Mostly!' },
      { id: 'manual', how: 'fetch', title: 'Fetch the manual', deal: 'A run for the book, then an easy restart', prop: 'books', tip: 10, fixed: true,
        grab: 'Grab the driver’s manual', say: 'It’s got my sticky notes in it. All four hundred.',
        job: { text: 'Read {w} the steps', at: 'driver', talk: true, tasks: ['Page 12: clutch in', 'Page 13: turn the key'], say: 'Oh, the manual. My old friend.', hit: 'paper', miss: 'engine_misfire' },
        end: 'Page 13 never lets me down. Neither do you!' },
    ],
  },
  {
    id: 'dead', name: 'Dead for good', steam: true, pose: 'phone',
    call: ['My car has retired. Effective immediately.', 'I’m so late! Can anyone help?'],
    ask: 'This car’s done and I’m late. Walk me to {p}, or find {f}? {f} can give me a ride.',
    bye: 'Guess I’ll send my regards by pigeon.', nice: NICE, oops: OOPS,
    ways: [
      { id: 'escort', how: 'escort', title: 'Walk them to {p}', deal: 'Carry the bags and keep them close', tip: 15, fixed: false,
        grab: 'Grab {w}’s bag from the trunk', walk: 'Walk {w} to {p}', say: 'Goodbye, sweet car. You were adequate.',
        chat: ['I think that bag has my whole life in it.', 'Is walking always this much walking?', 'Don’t wait up. No, do wait up.'],
        end: 'Made it! You’re a lifesaver with excellent calves.' },
      { id: 'friend', how: 'summon', title: 'Find {f} for a ride', deal: 'A longer run, {f} does the rest', tip: 15, fixed: false,
        grab: 'Find {f}', ask: 'Ask {f} for a favor', reply: '{w}’s car died again? I’m coming!', back: 'Bring {f} back to {w}',
        say: '{f} never answers the phone. Go be charming.',
        end: '{f}, my hero! And you, my other hero!' },
    ],
  },
  {
    id: 'lockout', name: 'Locked out', pose: 'look_around',
    call: ['Has anyone seen a car key? Asking for me.', 'I had my keys a second ago!'],
    ask: 'Dropped my key fob {p}. It beeps. Or my roommate {f} has the spare.',
    bye: 'I’ll climb in through the sunroof. Somehow.', nice: NICE, oops: OOPS,
    ways: [
      { id: 'hunt', how: 'hunt', title: 'Hunt for the fob', deal: 'Follow the beeping, could be quick', tip: 20, fixed: true,
        grab: 'Listen for the beeping fob', give: 'Give {w} the key fob', say: 'I pressed the panic button on the app. Fitting.',
        end: 'My keys! I’m gluing them to my hand.' },
      { id: 'spare', how: 'fetch', title: 'Get {f}’s spare', deal: 'A sure thing, a bit farther', prop: 'keys', friend: true, tip: 10, fixed: true,
        grab: 'Get the spare key from {f}', give: 'Give {w} the spare key', say: 'Tell {f} this is the last time. Again.',
        end: 'The spare! {f} is never letting me forget this.' },
    ],
  },
  {
    id: 'battery', name: 'Dead battery', drive: true, pose: 'phone',
    call: ['My battery’s dead and so is my will. Got cables?', 'Psst! Can I borrow some electricity?'],
    ask: 'Battery’s flat. Jump-start me, or give me a lift to {p}?',
    bye: 'Fine. It’s lawn art now.', nice: NICE, oops: ['Sparks! Why sparks?', 'Other way round!', 'My hair’s standing up.'],
    ways: [
      { id: 'jump', how: 'jump', title: 'Jump-start the car', deal: 'Quick, if your timing’s good', tip: 10, fixed: true, say: 'Bless you! Pull in close.',
        job: { text: 'Jump-start it', at: 'hood', tasks: ['Red clamp on red', 'Black clamp on black', 'Plead with the engine'], say: 'Red to red, and try not to glow.', hit: 'light_switch', miss: 'impact_metal', fx: 'sparks' },
        end: 'She purrs! Well, she coughs in rhythm. Thanks!' },
      { id: 'lift', how: 'lift', title: 'Give them a lift', deal: 'A short drive, pays more', tip: 20, fixed: false, say: 'You’re a saint. I’ll deal with the car tomorrow.',
        chat: ['Your car smells like it works.', 'I left the headlights on. For ambience.', 'Smooth driving. I’m taking notes.'],
        end: 'Door to door! Five stars. I’d tip in exposure.' },
    ],
  },
  {
    id: 'fuel', name: 'Out of gas', drive: true, pose: 'hands_on_hips',
    call: ['The E stands for “eventually”, right?', 'I’m running on fumes! Well, not running!'],
    ask: 'Out of gas. Could you fetch my spare can from {p}? Or just drive me where I was going.',
    bye: 'I’ll push. How hard can it be?', nice: NICE, oops: OOPS,
    ways: [
      { id: 'gas', how: 'haul', title: 'Fetch the gas can', deal: 'Short round trip, saves the car, pays more', tip: 20, fixed: true,
        grab: 'Drive to {p} for the gas can', back: 'Drive the gas back to {w}',
        chat: ['It’s the red can. Or the other red can.', 'My roommate swore he’d guard it with his life.', 'Halfway! I can smell the octane from here.'], say: 'The gauge has been lying to me for years.',
        end: 'Sweet, sweet fuel. I’ll check the gauge from now on. Weekly.' },
      { id: 'lift', how: 'lift', title: 'Give them a lift', deal: 'One way only, no return trip', tip: 10, fixed: false, say: 'Honestly? The car can think about what it did.',
        chat: ['In my defense, gas stations are sneaky.', 'Does your car have a full tank? Show-off.', 'I’ll name my next car after you.'],
        end: 'Right on time, and not a drop of gas spent. By me.' },
    ],
  },
];

export const fill = (t: string, w: Record<string, string>) => t.replace(/\{(\w)\}/g, (m, k: string) => w[k] ?? m);
