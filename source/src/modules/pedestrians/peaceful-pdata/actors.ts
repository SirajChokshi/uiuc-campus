import { yawFromDir } from '../../../core/geo.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { led } from '../play-real/post.ts';
import type { Sim } from '../sim.ts';
import { atPost, forgetPost, postStep, seatedPose, to } from './calm.ts';

interface Inner {
  body: Agent; cast: { sim: Sim }; order: { kind: string; replan?: number }; idleAnim: Anim; gait: Anim; moving: boolean;
  hidden: boolean; boarding: number; path: unknown;
  inSlip(): boolean; setPath(r: null): void; step(dt: number, leg: null): void; halt(dt: number): void; turn(dt: number, rate: number): void;
}
const faces = new WeakMap<Agent, { yaw: number; order: object }>();
const strides = new WeakMap<Agent, { x: number; z: number }>();

export function calmActor(actor: object, dt: number): boolean {
  const i = actor as Inner, a = i.body, p = a.position, v = a.velocity, o = i.order;
  const was = faces.get(a);
  if (i.hidden || i.boarding > 0 || o.kind === 'board' || i.inSlip() || led(actor) || seatedPose(i.idleAnim)) {
    if (was) { forgetPost(a); faces.delete(a); }
    return false;
  }
  if (was && was.order !== o && o.kind === 'idle') { forgetPost(a); faces.delete(a); }
  const walks = o.kind !== 'idle';
  let s = strides.get(a);
  if (walks && (!s || a.speed > 0.5) && !atPost(a)) {
    if (!s) strides.set(a, (s = { x: 0, z: 0 }));
    if (a.speed > 0.5) { s.x = v.x; s.z = v.z; }
  }
  if (!postStep(i.cast.sim, a, dt, walks, walks && s ? s.x : 0, walks && s ? s.z : 0)) {
    if (walks) strides.delete(a);
    const f = faces.get(a);
    if (f) {
      faces.delete(a);
      if (!walks) { a.face = f.yaw; i.halt(dt); }
      else { if ((o.kind === 'walk' || o.kind === 'lead') && !(o as { fixed?: boolean }).fixed) i.setPath(null); if (o.kind === 'follow') o.replan = 0; }
      i.gait = 'idle';
    }
    return false;
  }
  if (!faces.has(a) && atPost(a)) faces.set(a, { yaw: a.face, order: o });
  if (to.v > 0) {
    const d = Math.hypot(to.x - p.x, to.z - p.z) || 1, k = Math.min(1, dt * 8);
    v.x += (((to.x - p.x) / d) * to.v - v.x) * k; v.z += (((to.z - p.z) / d) * to.v - v.z) * k;
    i.step(dt, null);
    a.face = yawFromDir(to.x - p.x, to.z - p.z);
    a.anim = i.gait = a.speed > 2.3 ? 'run' : 'walk';
  } else {
    i.halt(dt);
    a.anim = i.gait = 'idle';
    if (to.look) a.face = yawFromDir(to.look.x - p.x, to.look.z - p.z);
  }
  i.moving = false;
  i.turn(dt, 7);
  return true;
}
