import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Act } from '../reactions/mind.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';

const CLOSE = 6;

export const ALARMED = ['Whoa, that\'s definitely not their car.', 'Somebody\'s stealing that car!', 'Okay, I\'m out of here.'];

export function startle(c: Crowd, a: Agent, act: Act, x: number, z: number, loud: boolean) {
  if (coverTheftOff()) return false;
  const d = Math.hypot(a.position.x - x, a.position.z - z);
  if (!loud || d > CLOSE) return false;
  c.flash(act, 'startle', 1.2);
  c.retreat(a, act, x, z, Math.max(1.5, CLOSE + 1 - d), 2.2);
  return true;
}
