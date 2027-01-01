import { crossesDoor } from '../../characters/animcarin/handoff.ts';
import { standsAlone } from '../../characters/animcarin/relay.ts';
import type { Animator } from '../../characters/motion.ts';

const leaving = new WeakSet<object>();

export const climbsOut = (body: object) => { leaving.add(body); };

export function stepsOff(o: { parent: unknown }, a: Animator) {
  const was = a.leaving;
  if (!was?.clip.door || !crossesDoor(was, a.cur) || !leaving.delete(o)) return false;
  a.cutIn();
  standsAlone(o);
  return true;
}
