import { steady, steadyOf } from '../../animcrowd/steady.ts';
import { cuesOf } from '../../express/driver.ts';

export function passOn(was: { hero: boolean }, next: { hero: boolean }) {
  if (was === next || next.hero) return;
  const a = cuesOf(was), b = cuesOf(next);
  b.saying = a.saying; b.tone = a.tone; b.since = a.since; b.jolt = a.jolt; b.startled = a.startled;
  b.looking = a.looking; b.look.x = a.look.x; b.look.y = a.look.y; b.look.z = a.look.z;
  b.fighting = a.fighting; b.move = a.move; b.weary = a.weary; b.pose = a.pose; b.posed = a.posed;
  const s = steadyOf(was);
  if (s) Object.assign(steady(next), s);
}
