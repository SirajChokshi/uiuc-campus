import { notice, Patience, ramp, Voice, type Felt, type Mood } from '../../play-patience/patience.ts';
import type { Offence } from '../../play-real/api.ts';
import type { Host } from './api.ts';

type Blow = Pick<Offence, 'cause' | 'force'> & Partial<Pick<Offence, 'speed' | 'down' | 'ko'>>;

export function severity(o: Blow) {
  const force = Number.isFinite(o.force) ? o.force : 0.5;
  if (o.cause === 'shove') return ramp(force, 0, 1, 0.02, 0.1);
  if (o.cause === 'punch') return ramp(force, 0.3, 0.9, 0.45, 0.8) + (o.ko ? 0.15 : 0);
  const s = Math.abs(o.speed ?? NaN), k = Number.isFinite(s) ? ramp(s, 2, 16, 0.1, 1) : ramp(force, 0, 1, 0.1, 0.9);
  const fell = o.ko || o.down || (o.down === undefined && s >= 4.5);
  return fell ? Math.min(1, k + (o.ko ? 0.2 : 0.1)) : Math.min(k, 0.25);
}

export const sting = (k: number, most: number) => most * ramp(k, 0.05, 0.9, 0.15, 1);

const RATTLED = 90;

export interface Knock extends Felt { k: number }

export class Crowd {
  p: Patience;
  private last = -9; private worst = 0; private ends: boolean;
  constructor(ends = true) { this.ends = ends; this.p = new Patience({ settle: 6, recover: 1.6 }); }
  mood(now: number) { return this.p.mood(now); }
  knock(o: Blow, now: number, seen = 1): Knock | null {
    const k = severity(o), same = now - this.last < 2.5;
    const fresh = same ? Math.max(0, k - this.worst) + k * 0.1 : k;
    this.worst = same ? Math.max(this.worst, k) : k;
    if (!same) this.last = now;
    const grave = this.ends && (k >= 0.7 || o.cause === 'punch');
    const felt = this.p.note(ramp(fresh, 0, 1, 0, 40) + (same ? 0 : 2), now, seen, grave ? 100 : RATTLED);
    return same && fresh < 0.15 && felt.mood !== 'done' ? null : { ...felt, k: same ? fresh : k };
  }
  calm(points: number, now: number) { this.p.soothe(points, now); }
}

export function witnessed(from: readonly [number, number], yaw: number, at: { x: number; z: number } | undefined, k: number) {
  if (!at) return 1;
  return 0.6 + 0.4 * notice({ x: from[0], z: from[1] }, yaw, at, 0.3 + k * 0.7, 60);
}

type Lines = Record<Mood, string[]>;
export const FANS_SAY: Lines = {
  easy: ['Whoa! I’m okay. My pom-pom isn’t.', 'Oof. Still love the parade!', 'Little close there, friend!'],
  sore: ['Hey! The sidewalk is for feet!', 'Is the escort supposed to do that?', 'Ow. I’m cheering a lot quieter now.'],
  cross: ['What is wrong with this driver?!', 'I’m watching from behind a tree.', 'Somebody take their keys!'],
  done: ['That’s it. We’re going home.', 'Parade’s over for us. Come on, everyone.'],
};
export const MARSHAL_SAYS: Lines = {
  easy: ['Mind the fans! They’re mostly made of enthusiasm.', 'Gently round the kerb, please.'],
  sore: ['The crowd’s getting jumpy. Ease off a little.', 'Those are our fans, not slalom poles!'],
  cross: ['People are packing up their lawn chairs! Slow down!', 'I’m running out of ways to apologise for you.'],
  done: ['The crowd has had enough of your driving'],
};
export const BUMPS: Lines = {
  easy: ['Just a love tap. I hope.', 'Easy! It’s a parade, not a derby.'],
  sore: ['Careful, half of this is papier-mâché.', 'Wave with your hand, not your bumper!'],
  cross: ['My floats have feelings! And dents!', 'The tuba section is filing a complaint.'],
  done: ['I’m going to pretend I’m with another parade.'],
};
export const CREW_SAYS: Lines = {
  easy: ['We’re following, we’re following!', 'Boop. Hello to you too.'],
  sore: ['Lead us, don’t shove us!', 'Hey, the glitter’s coming off!'],
  cross: ['We were safer lost!', 'Stop ramming the float you’re rescuing!'],
  done: ['We were safer lost!'],
};
export const voice = new Voice();
export const speak = (lines: Lines, m: Mood) => voice.say(lines[m]);

const groups = new WeakMap<Host, Crowd>();
export function groupOf(h: Host) {
  let g = groups.get(h);
  if (!g) groups.set(h, (g = new Crowd(false)));
  return g;
}

export function jostle(h: Host, o: Offence, most: number, who = 'Parade fan', lines: Lines = FANS_SAY): Knock | null {
  const lead = h.lead, k = severity(o);
  const q = groupOf(h).knock(o, h.age, lead?.at ? witnessed(lead.at, lead.yaw ?? 0, o.at, k) : 1);
  if (!q) return null;
  h.mood(-sting(q.k, most));
  const line = speak(lines, q.mood);
  if (q.mood === 'easy') h.sh.chat?.(who, line, 1); else h.sh.say?.(who, line);
  return q;
}
