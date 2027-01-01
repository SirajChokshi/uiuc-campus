import type { Listed } from '../peaceful-missions/intro.ts';
import { FINISH, GO_BACK, POST, RIDE, TALK, WAIT, WAITING, WALK, WITH, getDown } from './firstday-lines.ts';

const INTRO_ID = /^intro$/;
const keep = (id: string, what: string, match: RegExp): Listed => ({ id, what, match, mission: INTRO_ID, verdict: 'friendly' });
const literal = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const exactly = (...l: string[]) => new RegExp(`^(?:${l.map(literal).join('|')})$`);

const places = new Set([POST, FINISH, RIDE]);
export const allowPlace = (place: string) => { places.add(place); };

const waiting = new RegExp(`^${literal(WAITING)}.+$`);
const named = (t: string) => t.startsWith(WAITING) && places.has(t.slice(WAITING.length));
Object.defineProperty(waiting, 'test', { value: named });
Object.defineProperty(waiting, 'exec', { value: (t: string) => (named(t) ? RegExp.prototype.exec.call(waiting, t) : null) });

export const CASEY_STEPS: Listed[] = [
  keep('casey-talk', 'Talk to Casey', exactly(TALK)),
  keep('casey-wait', 'Ask Casey to wait', exactly(WAIT)),
  keep('casey-walk', 'Walk with Casey again', exactly(WALK)),
  keep('casey-with', 'Casey walks with you', exactly(WITH)),
  keep('casey-waiting', 'Casey waits for you', waiting),
  keep('casey-back', 'Go back to meet Casey', exactly(GO_BACK)),
  keep('casey-down', 'Get down from a ride to meet Casey', exactly(getDown('bike'), getDown('scooter'), getDown('car'))),
];
