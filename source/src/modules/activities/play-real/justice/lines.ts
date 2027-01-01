import type { Mood, Voice } from '../../play-patience/patience.ts';
import { fillPronouns } from '../../../characters/api.ts';
import { shownGender } from '../../play-story/people.ts';
import type { Offence, Person, Thing } from '../api.ts';

type Pick = () => number;
const one = <T>(l: readonly T[], pick: Pick) => l[Math.min(l.length - 1, Math.floor(pick() * l.length))];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const CLIENT: Record<string, string> = { delivery: 'your customer', taxi: 'your passenger', tour: 'your guide', photo: 'your subject', intro: 'Casey' };

export function who(p: Person, kind: string) {
  const name = p.name?.trim();
  if (name) return name;
  if (p.role === 'ally') return 'your teammate';
  if (p.role === 'extra') return 'a bystander';
  return CLIENT[kind] ?? (p.role === 'host' ? 'your host' : 'the person you’re helping');
}

export function failed(w: string, o: Offence, pick: Pick) {
  const W = cap(w === 'a bystander' ? 'that bystander' : w);
  if (o.cause === 'vehicle') return one([
    `You ran into ${w}. They want a word with your insurance`,
    `You flattened ${w}. Parallel parking was never the problem`,
    `${W} met your bumper and called the whole thing off`,
    `You bowled ${w} over. That was not a strike`,
  ], pick);
  if (o.cause === 'knock') return one([`You knocked ${w} flat. Deal’s off`, `${W} is done being your crash mat`], pick);
  if (o.activity?.kind === 'delivery') return one([`You punched ${w}. That’s a zero-star review`, `${W} ordered lunch, not a knuckle sandwich`], pick);
  if (o.activity?.kind === 'taxi') return one([`You punched ${w}. They’ll take the bus`, `${W} cancelled the ride. And the tip`], pick);
  return one([
    `You punched ${w}. They’re taking their business elsewhere`,
    `${W} asked for help, not a haymaker`,
    `You decked ${w}. That’s going in the group chat`,
    `${W} has unfriended you. The job’s off`,
    `You slugged ${w}. Teamwork needs work`,
  ], pick);
}

export type Slight = 'shove' | 'bump' | 'stray' | 'blow' | 'car';
type Grade = Record<Exclude<Mood, 'done'>, readonly string[]>;
interface Tongue extends Grade { stray?: readonly string[]; seen?: readonly string[]; gear?: readonly string[]; off?: string }

export const CAST: Record<string, Tongue> = {
  Junie: {
    easy: ['Whoa! Save that energy for the club!', 'Oof! Enthusiasm noted.'],
    sore: ['Hey! That’s not in the bylaws!', 'Ow! I’m your president!'],
    cross: ['I am this close to calling an emergency meeting!', 'Stop it! Clubs are supposed to be fun!'],
    stray: ['Wrong way! Fight them, not me!', 'Eep! I’m on your side!'],
    seen: ['Hey! We help people here!', 'What was that?! Be nice!'],
    gear: ['Careful! The club can’t afford another!', 'Nooo, we just found that!'],
    off: 'Junie has revoked your membership',
  },
  Arlo: {
    easy: ['Mind the backpack. Receipts in there.', 'That was an unplanned expense.'],
    sore: ['Ow. That’s going in the ledger.', 'I’m itemizing that under damages.'],
    cross: ['My patience is overdrawn!', 'This is costing more than the whole budget!'],
    stray: ['Misallocated punch!', 'Wrong account! Wrong account!'],
    seen: ['That’s a liability! A walking liability!', 'We are not insured for this!'],
    gear: ['Do you know what that cost? I do. Exactly.', 'I’m writing that off. In red.'],
    off: 'Arlo has closed your account',
  },
  Bea: {
    easy: ['Darling, the hair!', 'Careful, this is my good side.'],
    sore: ['Excuse me! I bruise photogenically!', 'That is terrible press!'],
    cross: ['This is a scandal and I am the victim!', 'I will not be treated like an extra!'],
    stray: ['Stage left! The villain is stage left!', 'Darling! I’m the love interest!'],
    seen: ['In public?! People have phones!', 'Oh, that is going to trend. Badly.'],
    gear: ['My set! My beautiful set!', 'That was curated!'],
    off: 'Bea stormed off to do damage control',
  },
  Sal: {
    easy: ['Mm. Rude.', 'Easy. I was half asleep.'],
    sore: ['Ow. Okay. I’m awake and annoyed.', 'Dude. My whole vibe.'],
    cross: ['I’m a chill {gal|guy}. Was. Past tense.', 'Seriously. Knock it off, man.'],
    stray: ['Whoa. Friendly. Very friendly.', 'Other guy. Hit the other guy.'],
    seen: ['Not cool. Deeply not cool.', 'Hey, what did they do to you?'],
    gear: ['Mm. That was load-bearing.', 'I’m not picking that up.'],
    off: 'Sal went home for a long nap',
  },
  Chip: {
    easy: ['Bold move! Very disruptive.', 'Ha! Aggressive networking.'],
    sore: ['Ow! This blazer is an investment!', 'That’s not very synergistic!'],
    cross: ['My legal team is going to love this!', 'I am reconsidering this partnership!'],
    stray: ['Friendly fire! Pivot! Pivot!', 'I’m a stakeholder!'],
    seen: ['Yikes. Bad for the brand.', 'Optics! Think of the optics!'],
    gear: ['That’s coming out of your equity.', 'Wow. Property damage. Disruptive.'],
    off: 'Chip pulled out of the deal',
  },
  Casey: {
    easy: ['Whoa, easy! Big campus, lots of room.', 'Ha, first-day jitters?'],
    sore: ['Hey! That’s not how we say hi here.', 'Ow! I’m trying to show you around!'],
    cross: ['Okay, this tour is going really badly.', 'Please stop. I mean it.'],
    stray: ['Not me! I’m the guide!'],
    seen: ['Hey! We don’t do that here!', 'What are you doing?!'],
    gear: ['Careful with that!'],
    off: 'Casey cut the welcome tour short',
  },
};

const ALLY: Tongue = {
  easy: ['Whoa, easy there!', 'Hey, watch it!', 'Oof. You good?', 'Little close, huh?'],
  sore: ['Ow! Same team, remember?', 'What was that for?!', 'Hey! That actually hurt!', 'Cut it out!'],
  cross: ['I’m about done with you!', 'Back off! I mean it!', 'Keep your hands to yourself!', 'I can’t work like this!'],
  stray: ['Not me! Them!', 'Wrong target!', 'Hey, I’m helping!'],
  seen: ['Hey! Leave them alone!', 'What are you doing?!', 'Was that really necessary?'],
  gear: ['Careful with that!', 'Hey, we need that!', 'Ugh, I just set that up.'],
};
const BOSS: Tongue = {
  easy: ['Whoa! Careful there.', 'Excuse me!', 'Mind where you’re going.'],
  sore: ['Watch yourself!', 'Do you mind?!', 'I’m starting to regret this.'],
  cross: ['I’m losing patience with you.', 'This is getting ridiculous!', 'I can find somebody else, you know!'],
  stray: ['Hey! I’m the one paying you!', 'Point that somewhere else!'],
  seen: ['Is that how you treat people?!', 'Hey! I saw that!', 'Absolutely not. Stop that!'],
  gear: ['That’s coming out of your pay.', 'You’re paying for that!', 'Unbelievable. That was expensive.'],
};
const EXTRA: Tongue = {
  easy: ['Hey!', 'Watch it!', 'Whoa, personal space!', 'Excuse you!'],
  sore: ['Ow! What’s your problem?', 'Are you serious?!', 'Get away from me!'],
  cross: ['Somebody help!', 'Leave me alone!', 'I’m calling someone!'],
  stray: ['I’m not even in this!', 'Leave me out of it!'],
};
const COP: Tongue = {
  easy: ['Easy, partner.', 'Watch your spacing.', 'Mind the uniform.'],
  sore: ['Same side! Same side!', 'Check your target!', 'What are you doing?!'],
  cross: ['Stand down before I bench you!', 'I’m about to pull you off this!'],
  stray: ['Check your swing!', 'Friendly! Friendly!'],
  seen: ['Hey! Civilians are off limits!', 'Stand down! Now!'],
  gear: ['That’s department property!'],
};
const MEDIC: Tongue = {
  easy: ['Careful, I’m fragile enough.', 'Gently, please!'],
  sore: ['Ow! You’re supposed to help!', 'I came here to get better!'],
  cross: ['I need a different medic!', 'You’re making it worse!'],
  seen: ['Hey! Don’t make more patients!'],
  gear: ['Careful! That looked important.'],
};
const SPORT: Tongue = {
  easy: ['Hey, watch the footwork!', 'Oof! Good hustle, bad aim.'],
  sore: ['That’s a foul!', 'Play fair!', 'Ref! Where’s the ref?'],
  cross: ['I’m about to walk off!', 'Play like that and I’m done!'],
  seen: ['Hey! Keep it clean!'],
  gear: ['Watch the gear!'],
};
const CAR: Record<'easy' | 'sore' | 'cross', readonly string[]> = {
  easy: ['Whoa, brakes!', 'Hey, I’m standing here!', 'Easy on the gas!'],
  sore: ['Learn to drive!', 'You nearly ran me over!', 'My legs! Watch the road!'],
  cross: ['Get that thing away from me!', 'Are you trying to flatten me?!'],
};
const SHOVE: readonly string[] = ['Hey, excuse you!', '“Excuse me” works too.', 'Plenty of room, buddy.', 'Oof! Rude.'];

function tongue(p: Person, kind: string): Tongue {
  const own = CAST[p.name?.trim() ?? ''];
  if (own) return own;
  if (p.look?.outfit === 'police' || /patrol|pursuit|police/.test(kind)) return p.role === 'extra' ? EXTRA : COP;
  if (/medic|ambulance/.test(kind) && p.role === 'client') return MEDIC;
  if (p.role === 'extra') return EXTRA;
  if (p.look?.outfit === 'athlete' || p.source === 'pastimes' || /race|sprint/.test(kind)) return SPORT;
  return p.role === 'ally' ? ALLY : BOSS;
}

export function react(p: Person, kind: string, how: Slight, mood: Mood, v: Voice) {
  const t = tongue(p, kind), m = mood === 'done' ? 'cross' : mood;
  if (how === 'stray' && m !== 'cross' && t.stray) return v.say(t.stray);
  if (!CAST[p.name?.trim() ?? '']) {
    if (how === 'shove' && m === 'easy') return v.say(SHOVE);
    if ((how === 'bump' || how === 'car') && t !== COP && t !== MEDIC) return v.say(CAR[m]);
  }
  return fillPronouns(v.say(t[m]), shownGender(p));
}

export const saw = (p: Person, kind: string, v: Voice) => v.say(tongue(p, kind).seen ?? ALLY.seen!);
export const minded = (p: Person, kind: string, v: Voice) => v.say(tongue(p, kind).gear ?? ALLY.gear!);

export function speaker(p: Person, kind: string) {
  if (!p.name?.trim() && p.look?.outfit === 'police') return 'Officer';
  return cap(who(p, kind).replace(/^(your|a|the) /, ''));
}

export function enough(p: Person, o: Offence, sudden: boolean, pick: Pick) {
  const own = CAST[p.name?.trim() ?? '']?.off, w = who(p, o.activity?.kind ?? '');
  if (own) return own;
  if (sudden) return failed(w, o, pick);
  if (p.role === 'extra') return one(['Everyone saw how you treat people. The job’s off', 'Word got around about those fists. You’re off the job'], pick);
  return one([`${cap(w)} has had enough of you`, `${cap(w)} walked away from the whole thing`, `${cap(w)} is done putting up with you`], pick);
}

export function what(t: Thing) {
  const n = (t.name || t.opts.what || '').replace(/[_-]+/g, ' ').trim();
  return n && n.length < 28 && !/\d/.test(n) ? `the ${n.replace(/^the /i, '')}` : 'the equipment';
}

export const toppled = (w: string, pick: Pick) => one([`You knocked over ${w}`, `Timber! Down goes ${w}`, `${cap(w)} wasn’t meant to lie down`], pick);

export const HOST_OFF = ['That’s it, I’m on my break!', 'Rude! I’m telling campus safety!', 'Nope. Find your own job!', 'I need a minute. Or ten.'];
export const hostOff = (pick: Pick) => one(HOST_OFF, pick);
