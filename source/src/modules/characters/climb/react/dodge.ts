import type { Anim, Character } from '../../api.ts';
import type { Animator } from '../../motion.ts';

const dodging = new WeakMap<Character, { yaw: number; from: number; at: number; after: number }>();
const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const MOST = 0.9, RATE = 4.5;
const STRIDE = 3.6;

export function showDodge(c: Character, on: boolean, left: number, now = 0) {
  if (on) {
    const a = (c as { member?: { anim?: Animator } }).member?.anim;
    if (a) { a.speed = Math.min(a.speed, STRIDE * Math.min(1, 0.5 + Math.max(0, 0.75 - left) * 3)); a.vel = Math.min(a.vel, a.speed); }
  }
  let d = dodging.get(c);
  const r = c.object?.rotation;
  if (!d) {
    if (!on) return;
    dodging.set(c, (d = { yaw: r?.y ?? 0, from: r?.y ?? 0, at: now, after: 0 }));
    c.oneShot?.('react_dodge' as Anim, { upper: true, seconds: Math.max(left, 0.4) });
    return;
  }
  if (!r) { if (!on) dodging.delete(c); return; }
  const dt = Math.min(Math.max(now - d.at, 0), 0.1);
  d.at = now;
  let goal = r.y;
  if (on) {
    d.after = 0;
    goal = d.from + Math.max(-MOST, Math.min(MOST, wrap(r.y - d.from)));
  } else if (Math.abs(wrap(goal - d.yaw)) < 0.02 || (d.after += dt) > 3) { dodging.delete(c); return; }
  const most = RATE * (1 + Math.max(0, d.after - 1.5) * 4);
  const gap = wrap(goal - d.yaw), step = Math.min(Math.abs(gap) * (1 - Math.exp(-dt * 8)), most * dt);
  d.yaw += Math.sign(gap) * step;
  r.y = d.yaw;
}
