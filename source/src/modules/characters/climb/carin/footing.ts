import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../../motion.ts';
import { fittedToCar } from './hands.ts';
import { foot, shin, thigh, type Rig } from '../../rig.ts';

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const to = new Vector3(), sole = new Quaternion();
const MOST = 0.3;

const roads = new WeakMap<Animator, number>();
export const climbFrom = (a: Animator, road: number | null) => { if (road === null) roads.delete(a); else roads.set(a, road); };

export function keepFootDown(a: Animator, r: Rig, y: number, size: number) {
  const c = a.cur.clip;
  if (!c.door || fittedToCar(a)) return;
  const road = roads.get(a);
  if (road === undefined) return;
  const lift = y - road;
  if (lift < 0.02 || lift > 1) return;
  const s = size > 0 ? size : 1, rest = r.rest[foot(0)].y;
  for (let i = 0; i < 2; i++) {
    const f = r.at[foot(i)];
    const out = (f.x * c.door[0] + f.z * c.door[2]) / (c.door[0] ** 2 + c.door[2] ** 2 || 1);
    const w = (1 - ease(0.03, 0.14, f.y - rest)) * ease(0.5, 0.65, out);
    if (w < 0.01) continue;
    const hip = r.at[thigh(i)], len = (r.len(thigh(i), shin(i)) + r.len(shin(i), foot(i))) * 0.98;
    const flat = Math.hypot(f.x - hip.x, f.z - hip.z), room = hip.y - f.y, most = Math.sqrt(Math.max(0, len * len - flat * flat)) - room;
    const by = Math.min((Math.min(lift, MOST) / s) * w, Math.max(0, most));
    if (by < 0.005) continue;
    to.copy(f); to.y -= by; sole.copy(r.world[foot(i)]);
    r.reach(thigh(i), to, 0.05);
    r.turnTo(foot(i), sole);
  }
}
