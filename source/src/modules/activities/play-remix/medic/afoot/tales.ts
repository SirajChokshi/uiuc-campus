import type { Anim, Icon, Outfit, Setting } from '../api.ts';

export interface Fit { id: string; at: Setting[]; prefer?: RegExp }

export interface Rover extends Fit {
  title: string; radio: string; outfit: Outfit; tag: string; icon: Icon;
    pace: number;
    pause: Anim;
    skittish: number;
  mutter: string[];
    call: string; lure: string;
  lured: string; bolt: string; calm: string;
  aboard: string; ride: string; thanks: string;
}

export const ROVERS: Rover[] = [
  {
    id: 'jogger', at: ['green', 'sport'], prefer: /quad|park/i, title: 'Wandering jogger', outfit: 'athlete', tag: 'Dizzy', icon: 'dash', pace: 2.2, pause: 'catch_breath', skittish: 0.3,
    radio: '{n} ran out of puff mid-jog near {p} and refuses to stop moving.',
    mutter: ['Just one more lap. Or eleven.', 'My watch says I’m crushing it. My watch lies.', 'If I stop, the cramp wins.'],
    call: 'Offer a sports drink', lure: 'Free sports drink in the back!', lured: 'Is it the blue one? Fine. This counts as cross-training.',
    bolt: 'Is that a pace car? You’ll never catch me!', calm: 'Okay. Cool-down walk. I’m calling it a personal best.',
    aboard: 'Stretching counts as sitting, right?', ride: 'Does this count toward my daily steps?', thanks: 'Same time tomorrow? Kidding. Mostly.',
  },
  {
    id: 'crammer', at: ['study'], prefer: /library/i, title: 'Sleepwalking crammer', outfit: 'student', tag: 'Half asleep', icon: 'book', pace: 1, pause: 'look_up', skittish: 0.35,
    radio: '{n} pulled an all-nighter and is sleepwalking around {p}.',
    mutter: ['The mitochondria is… the snack bar of the cell…', 'Five more minutes, Professor…', 'I object! Wrong class. Still object.'],
    call: 'Announce class is cancelled', lure: 'Attention! All classes are cancelled!', lured: 'Cancelled? Best dream ever. Scoot over.',
    bolt: 'Pop quiz?! Not today, calculus!', calm: 'Oh. Hi. I was dreaming about a bed. Lead on.',
    aboard: 'Is this the night bus? Close enough.', ride: 'Wake me when it’s next semester.', thanks: 'A bed with rails. Luxury.',
  },
  {
    id: 'tourist', at: ['plaza', 'stage', 'study'], prefer: /union|alma|krannert|foellinger|museum|hall/i, title: 'Lost tourist', outfit: 'casual', tag: 'Lost', icon: 'tour', pace: 1.3, pause: 'film', skittish: 0.2,
    radio: '{n} got turned around near {p}, footsore and holding the map upside down.',
    mutter: ['The brochure promised a gift shop.', 'Is this famous? It looks famous.', 'North is whichever way the snacks are.'],
    call: 'Offer a guided tour', lure: 'Hop in! Free campus tour!', lured: 'A tour with flashing lights? I hope this is included.',
    bolt: 'Ooh, a parade! I have to get a photo!', calm: 'Finally, a local. My feet have filed for retirement.',
    aboard: 'Ooh, reclining seats!', ride: 'And on your left, another building I photographed.', thanks: 'Five stars. Would get lost again.',
  },
  {
    id: 'mascot', at: ['sport', 'dorm', 'plaza'], prefer: /stadium|arena|armory|field/i, title: 'Overheated mascot', outfit: 'athlete', tag: 'Toasty', icon: 'collectibles', pace: 1.5, pause: 'dance', skittish: 0.3,
    radio: '{n} spent all day in a foam mascot suit and is wandering around {p}, still in character.',
    mutter: ['Mascots don’t sweat. Mascots glisten.', 'High five? Anyone? The foam hand misses you.', 'I took the head off and now nobody knows me.'],
    call: 'Start a cheer', lure: 'Give me an A! Give me an M!', lured: 'B-U-L-A-N-C-E! That’s too many letters. I’m in.',
    bolt: 'Victory lap! Can’t stop the spirit!', calm: 'Between us, the suit has no air holes. Let’s go.',
    aboard: 'Mind the tail. There is no tail. Habit.', ride: 'Can we do the wave? I’ll start.', thanks: 'Air conditioning. My new favourite team.',
  },
  {
    id: 'spicy', at: ['food', 'shop', 'plaza'], title: 'Hot wing victim', outfit: 'casual', tag: 'On fire', icon: 'food', pace: 2, pause: 'hands_on_hips', skittish: 0.25,
    radio: '{n} took the hot wing challenge near {p} and is pacing it off at speed.',
    mutter: ['Milk. Milk. Where is the milk.', 'They said “mild”. I want that in writing.', 'Walking faster makes a breeze. Science!'],
    call: 'Offer cold milk', lure: 'We’ve got ice-cold milk in here!', lured: 'You had me at cold. Drive, drive, drive.',
    bolt: 'Can’t stop! The breeze is the only thing keeping me going!', calm: 'Please tell me you have yogurt. Any yogurt.',
    aboard: 'Point every vent at my face.', ride: 'I can taste colours now. Mostly red.', thanks: 'From now on, ketchup is my limit.',
  },
];

export interface Stranded extends Fit {
  title: string; radio: string; outfit: Outfit; tag: string; icon: Icon; pose: Anim;
    pace: number;
    prop?: string;
  hello: string; go: string; patch: string; mended: string; ride: string; thanks: string;
  item?: { name: string; icon: Icon; ask: string; got: string };
}

export const STRANDED: Stranded[] = [
  {
    id: 'cramp', at: ['sport', 'green'], prefer: /field|quad|park/i, title: 'Mid-field cramp', outfit: 'athlete', tag: 'Cramp', icon: 'cross', pose: 'sit_ground', pace: 3, prop: 'prop_traffic_cone',
    radio: '{n} pulled a calf muscle showing off in the middle of {p}. You’ll have to walk out there.',
    hello: 'I was going for a bicycle kick. I don’t even own a bicycle.', go: 'Carry me? No? Walking it is. Slowly.',
    patch: 'Stretch it out', mended: 'Look at that! I’m back in the game. As a spectator.',
    ride: 'Put me in, coach. Actually, don’t.', thanks: 'Tell the team I scored. Emotionally.',
    item: { name: 'lucky frisbee', icon: 'collectibles', ask: 'My lucky frisbee is out there somewhere, if you have a sec.', got: 'Lucky! I knew you’d come back. Well, I hoped.' },
  },
  {
    id: 'sunbather', at: ['green', 'plaza'], prefer: /quad/i, title: 'Sunbaked napper', outfit: 'student', tag: 'Sunbaked', icon: 'cross', pose: 'sit_ground', pace: 3.2, prop: 'prop_chair_adirondack',
    radio: '{n} fell asleep sunbathing at {p} and woke up the colour of a tomato.',
    hello: 'I closed my eyes for one minute. What month is it?', go: 'Shade. Beautiful, beautiful shade on wheels.',
    patch: 'Cool them down', mended: 'Aloe vera. Sweet nectar of the gods.',
    ride: 'I have a tan line in the shape of my textbook.', thanks: 'Next time I’m napping in a basement.',
  },
  {
    id: 'trip', at: ['study'], prefer: /library/i, title: 'Tumble on the lawn', outfit: 'student', tag: 'Sore ankle', icon: 'book', pose: 'sit_ground', pace: 3,
    radio: '{n} tripped while reading and walking on the lawn by {p}.',
    hello: 'In my defense, it was a cliffhanger.', go: 'I’ll lean on you. Spiritually.',
    patch: 'Tape the ankle', mended: 'Good as new. From now on I read sitting down.',
    ride: 'Do you have the sequel in here?', thanks: 'And they all lived happily ever after. The end.',
    item: { name: 'reading glasses', icon: 'book', ask: 'Have you seen my glasses? I can’t finish chapter nine without them.', got: 'I can see! You have a face and everything.' },
  },
  {
    id: 'hammock', at: ['dorm', 'green'], prefer: /hall|house|quad/i, title: 'Hammock spill', outfit: 'casual', tag: 'Stiff back', icon: 'cross', pose: 'sit_ground', pace: 3,
    radio: '{n} got flipped out of a hammock behind {p} and has decided to live on the grass.',
    hello: 'The hammock and I had a disagreement.', go: 'Help me up. Gently. I’m ninety percent noodle.',
    patch: 'Loosen their back', mended: 'That crack was either very good or very bad. I feel great!',
    ride: 'This stretcher is way more stable. Ten out of ten.', thanks: 'I’m switching to chairs. Chairs have never betrayed me.',
  },
  {
    id: 'picnic', at: ['green', 'food', 'plaza'], prefer: /park|quad/i, title: 'Picnic overload', outfit: 'casual', tag: 'Stuffed', icon: 'food', pose: 'sit_ground', pace: 2.8, prop: 'prop_table_picnic_wood',
    radio: '{n} ate an entire party sub at {p} and can’t get up off the grass.',
    hello: 'It was six feet of sandwich. I saw it as a dare.', go: 'Roll me if you have to.',
    patch: 'Settle their stomach', mended: 'Much better. Is there dessert? No. No dessert.',
    ride: 'Avoid potholes. For both our sakes.', thanks: 'I’m never eating again. What’s for dinner?',
    item: { name: 'lucky sandwich coupon', icon: 'food', ask: 'The wind took my coupon! One more stamp and the sub is free.', got: 'My coupon! I’m framing it. Then using it.' },
  },
];
