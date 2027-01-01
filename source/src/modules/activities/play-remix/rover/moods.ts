import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import { grade } from '../../missions/career.ts';
import { clamp } from '../../packs/errands/rules.ts';

export type Trick = 'turbo' | 'reverse' | 'feint' | 'fetch' | 'doze';
export type Way = 'chase' | 'cutoff' | 'lure' | 'books';

export interface Mood {
  id: string;
  name: string;
  eyes: number;
  pace: number; stamina: number;
  wary: number;
  rest: number;
  lure: number; come: number;
  every: number; tricks: Trick[];
  spill: number;
  weak: Way;
  bait: string; baitProp: 'book' | 'parcel';
  hello: string; go: string; tip: string;
  zoom: string[]; puff: string[]; lured: string[]; free: string; done: string;
}

export const MOODS: Mood[] = [
  {
    id: 'zoomies', name: 'Zoomies', eyes: 0x7fe7ff, pace: 1.08, stamina: 1.05, wary: 14, rest: 4.5, lure: 22, come: 3.2, every: 12, tricks: ['turbo', 'reverse', 'turbo'], spill: 14, weak: 'chase',
    bait: 'spare battery', baitProp: 'parcel',
    hello: 'Careful. Biscuit has the zoomies today.', go: 'He’s off toward {to}! Wear out his boost!', tip: 'He’s hyper. Chase him till he overheats',
    zoom: ['WHEEE. FREEDOM MODE ENGAGED.', 'BEEP BOOP. NICE LEGS. TOO SLOW.', 'I HAVE READ “RUNNING FOR DUMMIES.”'], puff: ['OVERHEATING. NEED TINY FAN.', 'SYSTEMS TOASTY. PLEASE WAIT.'],
    lured: ['IS THAT… A FRESH BATTERY?', 'COMING. PURELY FOR SCIENCE.'], free: 'STOP BUTTON IS MOSTLY DECORATIVE.', done: 'BATTERY LOW. TELL MY CHARGER I LOVE IT.',
  },
  {
    id: 'shy', name: 'Skittish', eyes: 0xc59bff, pace: 1.05, stamina: 1.6, wary: 20, rest: 3, lure: 45, come: 5, every: 10, tricks: ['reverse', 'turbo', 'reverse'], spill: 16, weak: 'lure',
    bait: 'picture book', baitProp: 'book',
    hello: 'Shh. Biscuit’s feeling skittish. Loud footsteps spook him.', go: 'Oh no, he’s bolting for {to}! Try luring him instead.', tip: 'He’s skittish. Lure him with the picture book',
    zoom: ['PERSON DETECTED. ABORT. ABORT.', 'PLEASE RESPECT MY PERSONAL BUBBLE.', 'I AM NOT READY FOR SOCIALIZING.'], puff: ['TOO MANY FEELINGS. REBOOTING.', 'NEED A MOMENT. AND A HUG.'],
    lured: ['A PICTURE BOOK? FOR ME?', 'APPROACHING. NO SUDDEN MOVES.'], free: 'EEK! BOUNDARIES!', done: 'OKAY. YOU SEEM NICE. MOSTLY.',
  },
  {
    id: 'bookworm', name: 'Bookish', eyes: 0x8dff6a, pace: 1, stamina: 1.6, wary: 13, rest: 3.5, lure: 24, come: 3.4, every: 9, tricks: ['doze', 'fetch', 'fetch'], spill: 8, weak: 'books',
    bait: 'rare first edition', baitProp: 'book',
    hello: 'Biscuit’s in a bookish mood. He won’t let go of a single page.', go: 'He’s headed for {to} to read in peace. Mind the books!', tip: 'He’s bookish. Grab his books or wait by them',
    zoom: ['CAN’T RETURN BOOKS. AM READING THEM.', 'ONE MORE CHAPTER. OR FORTY.', 'NO SPOILERS!'], puff: ['PLOT TWIST. I AM TIRED.', 'BOOKMARKING THIS CHASE.'],
    lured: ['A FIRST EDITION?! HOLD MY PLACE.', 'MUST. SNIFF. PAGES.'], free: 'TO BE CONTINUED!', done: 'THE END. FOUR STARS.',
  },
  {
    id: 'showoff', name: 'Show-off', eyes: 0xff7ad9, pace: 1.06, stamina: 1.6, wary: 12, rest: 3.5, lure: 22, come: 3.2, every: 10, tricks: ['feint', 'turbo', 'feint'], spill: 13, weak: 'cutoff',
    bait: 'trophy', baitProp: 'parcel',
    hello: 'Biscuit’s showing off today. Don’t fall for his tricks.', go: 'He’s parading toward {to}! Cut across and head him off!', tip: 'He’s a show-off. Head him off at the blue ring',
    zoom: ['BEHOLD MY AERODYNAMICS.', 'AUTOGRAPHS AFTER THE RACE.', 'IS ANYONE FILMING THIS?'], puff: ['DRAMATIC PAUSE. NOT TIRED. OKAY, TIRED.', 'MY GOOD SIDE IS OVERHEATING.'],
    lured: ['AN AWARD? FINALLY, RECOGNITION.', 'I PREPARED A SPEECH.'], free: 'ENCORE! ENCORE!', done: 'I’D LIKE TO THANK MY WHEELS.',
  },
];

export const TRICKS: Record<Trick, { say: string[]; toast: string }> = {
  turbo: { say: ['EMERGENCY ESPRESSO PROTOCOL!', 'TURBO TURBO!'], toast: 'Second wind! Biscuit found more boost' },
  reverse: { say: ['PLOT TWIST: REVERSE!', 'PSYCH! OTHER WAY!'], toast: 'Biscuit doubled back!' },
  feint: { say: ['OH NO. SO TIRED. COME CLOSER.', 'I SURRENDER. DEFINITELY.'], toast: '' },
  fetch: { say: ['WAIT. MY BOOK!', 'LEFT A CHAPTER BEHIND!'], toast: 'Biscuit’s going back for his books!' },
  doze: { say: ['OOH. THIS PART IS GOOD.', 'READING BREAK. DO NOT DISTURB.'], toast: 'Biscuit stopped to read. Sneak up!' },
};

export type State = 'cruise' | 'boost' | 'tired' | 'blocked' | 'fake' | 'read' | 'fetch' | 'come' | 'charmed';

export interface Brain {
  state: State; t: number; charge: number; speed: number;
  calm: number; flee: number; seen: number;
  next: number;
  want: number;
  why: Way;
}

export const DRIVE = { cruise: 5.4, far: 3, boost: 8.2, tired: 2.2, reach: 2.8, front: 5.5 };

export const newBrain = (m: Mood): Brain => ({ state: 'cruise', t: 0, charge: 1, speed: 0, calm: 0, flee: 0, seen: 0, next: 2.5, want: 0, why: 'chase' });

export function enter(b: Brain, s: State, why?: Way) { b.state = s; b.t = 0; b.seen = 0; if (why) b.why = why; }

export function bolt(b: Brain, secs: number) { enter(b, 'boost'); b.charge = 1; b.speed = Math.max(b.speed, 4); b.flee = secs; b.next = Math.max(b.next, 2); }

export const catchable = (b: Brain) => b.flee <= 0 && (b.state === 'tired' || b.state === 'blocked' || b.state === 'charmed' || b.state === 'read');
export const roaming = (b: Brain) => b.state === 'cruise' || b.state === 'boost';

export function drive(b: Brain, m: Mood, gap: number, ahead: number, side: number, dt: number, o: { heat?: number; ambush?: boolean; mine?: number } = {}): State | null {
  const was = b.state, heat = (o.heat ?? 1) * m.pace;
  b.t += dt; b.calm -= dt; b.flee -= dt;
  if (roaming(b) && b.flee <= 0) b.next -= dt;
  const front = o.ambush ? 8 : DRIVE.front, wide = o.ambush ? 4 : 2, bars = o.ambush || m.weak === 'cutoff';
  const barring = bars && b.flee <= 0 && b.calm <= 0 && ahead > 0.5 && ahead < front && Math.abs(side) < wide;
  switch (b.state) {
    case 'cruise':
      b.charge = clamp(b.charge + dt * 0.3);
      if (barring) enter(b, 'blocked', 'cutoff');
      else if (gap < m.wary && b.calm <= 0 && b.charge > 0.6) enter(b, 'boost');
      break;
    case 'boost':
      if (b.flee <= 0) b.charge = clamp(b.charge - (dt / (5.5 * m.stamina)) * (gap < 10 ? 1.3 : gap < 25 ? 1.1 : 0.9));
      if (barring) enter(b, 'blocked', 'cutoff');
      else if (b.charge <= 0) enter(b, 'tired', 'chase');
      else if (gap > 55 && b.t > 1 && b.flee <= 0) enter(b, 'cruise');
      break;
    case 'tired':
      if (gap < DRIVE.reach + 4) b.seen += dt;
      b.charge = clamp((b.seen / m.rest) * 0.6);
      if (barring) enter(b, 'blocked', 'cutoff');
      else if (b.seen > m.rest || b.t > 18) { b.charge = 0.6; enter(b, 'boost'); }
      break;
    case 'blocked':
      if (b.t > m.rest + 1) { enter(b, 'cruise'); b.calm = 3; }
      break;
    case 'fake':
      if (barring) enter(b, 'blocked', 'cutoff');
      else if (gap < 5.5 || b.t > 7) { b.charge = 0.7; enter(b, 'boost'); b.flee = 0.8; }
      break;
    case 'read':
      if (gap < 9 && (o.mine ?? 0) > 6 && b.t > 0.3) { b.charge = 0.7; enter(b, 'boost'); b.flee = 0.6; }
      else if (b.t > 11) { enter(b, 'cruise'); b.calm = 1; }
      break;
    case 'fetch':
      if (barring && b.speed > 2) enter(b, 'blocked', 'cutoff');
      else if (b.t > 14) { enter(b, 'cruise'); b.calm = 1; }
      break;
    case 'come':
      if (b.t > 16) { enter(b, 'cruise'); b.calm = 1; }
      break;
    case 'charmed':
      if (b.t > 6) { enter(b, 'cruise'); b.calm = 2; }
      break;
    default: { const never: never = b.state; return never; }
  }
  const leash = clamp((gap - 12) / 16);
  const top = b.state === 'boost' ? (b.flee > 0 ? DRIVE.boost : DRIVE.boost + (4 - DRIVE.boost) * leash) * heat
    : b.state === 'tired' ? (gap < DRIVE.reach + 0.5 ? 0 : DRIVE.tired * (1 - 0.8 * leash))
    : b.state === 'fake' ? 1
    : b.state === 'fetch' || b.state === 'come' ? b.want
    : b.state === 'cruise' ? (o.ambush ? 6 : (DRIVE.cruise + (DRIVE.far - DRIVE.cruise) * clamp((gap - 14) / 14)) * heat)
    : 0;
  const acc = top < b.speed ? (top === 0 ? 14 : 6) : 9;
  b.speed += clamp(top - b.speed, -acc * dt, acc * dt);
  return b.state === was ? null : b.state;
}

export function pickTrick(b: Brain, m: Mood, gap: number, books: boolean, last: Trick | null, rng: () => number): Trick | null {
  if (!roaming(b) || b.flee > 0 || b.next > 0) return null;
  const fits = (t: Trick) => {
    switch (t) {
      case 'turbo': return b.state === 'boost' && b.charge < 0.6 && gap < 18;
      case 'reverse': return gap > 7 && gap < 20;
      case 'feint': return gap > 10 && gap < 30;
      case 'fetch': return books;
      case 'doze': return gap > 16 && gap < 45;
      default: { const never: never = t; return never; }
    }
  };
  const pool = m.tricks.filter((t) => fits(t) && variantAllowed('errands-rover', t) && (t !== last || new Set(m.tricks).size === 1 || t === 'fetch'));
  return pool.length ? pool[Math.floor(rng() * pool.length)] : null;
}

export function worth(way: Way, weak?: Way) { return (way === 'chase' ? 1 : 2) + (way === weak ? 1 : 0); }

export function taste(m: Mood) {
  const w = m.weak;
  return {
    lures: w === 'lure' ? 3 : 1, baitIn: w === 'lure' ? 3 : 14, baitAgain: 6, baitAt: w === 'lure' ? 14 : 24,
    ambushIn: w === 'cutoff' ? 1 : 10, ambushAgain: w === 'cutoff' ? 2 : 20,
    fetch: w === 'books' ? 0.006 : 0.0015,
  };
}

export const creditFor = (way: Way, weak: Way) => (way === 'chase' ? 0 : CREDIT.clever) + (way === weak ? CREDIT.weak : 0);

export const WAY_NOTE: Record<Way, string> = { chase: 'Worn out', cutoff: 'Headed off', lure: 'Lured in', books: 'Caught at his books' };

export const CREDIT = { clever: 2, weak: 12, book: 3 };

export function scoreOf(seconds: number, credit: number, par: number) { return grade(seconds - credit, par * 2, par); }

export const SLIP = { hesitate: 0.6, drag: 10, missed: 6, startle: 6, lag: 1, lagAt: 30, most: 30 };

export const parOf = (m: Mood, par: number) => (m.weak === 'chase' ? par - 14 : m.weak === 'books' ? par - 12 : par);
export const capOf = (m: Mood) => (m.weak === 'chase' ? 12 : m.weak === 'books' ? 16 : Infinity);
