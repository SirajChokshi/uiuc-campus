import type { Agent } from '../agent.ts';
import { clamp } from '../util.ts';

const ready = new WeakMap<Agent, { at: number; seen: number }>();

const own = (id: number, salt: number) => {
  let h = Math.imul(id ^ salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};

export function hesitation(a: Agent) {
  const c = a.next!, e = a.edge!, n = a.dir > 0 ? e.b : e.a, m = c.a === n ? c.b : c.a;
  const l = Math.hypot(m.x - n.x, m.z - n.z) || 1, back = -((a.position.x - n.x) * (m.x - n.x) + (a.position.z - n.z) * (m.z - n.z)) / l;
  if (a.timer < 1.5) return 0.1 * own(a.id, 11);
  const keen = a.jogger ? 0.4 : 1;
  return keen * (0.1 + 1.4 * own(a.id, 11) + clamp(back - 0.8, 0, 2.5) * 0.2 + (a.id % 6 === 0 ? 0.4 : 0));
}

export function setsOff(a: Agent, now: number) {
  let r = ready.get(a);
  if (!r || now - r.seen > 1 || now < r.seen) ready.set(a, (r = { at: now + hesitation(a), seen: now }));
  r.seen = now;
  if (now < r.at) return false;
  ready.delete(a);
  return true;
}

export function crossingPace(a: Agent, speed: number) {
  if (speed > 2.6) return speed;
  return Math.max(1.5, speed * (0.93 + 0.2 * own((a.group?.leader ?? a).id, 29)));
}
