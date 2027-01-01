import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { Host } from '../reactions/host.ts';
import type { Act } from '../reactions/mind.ts';

export const SHORT = 2.6;
export const PACE = 2;
const KEPT = new Set<Anim>(['angry', 'calm_down', 'guard', 'phone_call', 'film']);

const backing = new WeakMap<Act, { x: number; z: number }>();

export const backingOff = (act: Act) => !!act.go && backing.get(act) === act.go;

export function backOff(a: Agent, act: Act, x: number, z: number, now: number) {
  const to = act.go, p = a.position, m = a.mind;
  if (!to || !m || m.rider) return;
  const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz), ox = p.x - x, oz = p.z - z, o = Math.hypot(ox, oz);
  if (d > SHORT + 1e-6 || d < 1e-3 || o < 1e-3 || (dx * ox + dz * oz) / (d * o) < 0.6) return;
  const view = a.view as { full?: unknown } | null | undefined;
  if (view && !view.full) return;
  backing.set(act, to);
  act.speed = Math.min(act.speed, PACE);
  if (!act.look && Math.hypot(act.lx - x, act.lz - z) > 2) { act.lx = x; act.lz = z; }
  const secs = d / act.speed;
  if (act.poseUntil > now) {
    m.cue = { anim: act.flash, at: now, k: 0 };
    act.poseUntil = 0;
  } else if (!m.cue || m.cue.at < now - 0.1) {
    if (KEPT.has(act.pose)) m.cue = { anim: act.pose, at: now, k: Math.max(0.6, secs) };
    else if (act.t < 0.1) m.cue = { anim: 'flinch', at: now, k: 0 };
  }
  a.face = yawFromDir(-ox, -oz);
}

export function stepBack(host: Pick<Host, 'steer' | 'halt'>, a: Agent, act: Act, dt: number, now: number) {
  if (!backingOff(act)) return false;
  const p = a.position, to = act.go!, d = Math.hypot(to.x - p.x, to.z - p.z);
  const face = yawFromDir(act.lx - p.x, act.lz - p.z);
  if (d < 0.3 || act.stuck > 1.5) {
    act.go = null; backing.delete(act);
    host.halt(a, dt);
    a.anim = act.poseUntil > now ? act.flash : act.pose;
  } else if (Math.abs(wrapAngle(face - a.yaw)) > 1.3 && act.t < 0.5) {
    host.halt(a, dt);
    a.anim = act.pose;
  } else {
    const sp = Math.min(act.speed, 0.7 + d * 1.5);
    host.steer(a, to.x, to.z, sp, dt);
    act.stuck = a.speed < sp * 0.25 && act.t > 0.4 ? act.stuck + dt : Math.max(0, act.stuck - dt);
    a.anim = a.speed < 0.1 && act.stuck > 0.3 ? act.pose : 'walk';
  }
  a.face = face;
  return true;
}
