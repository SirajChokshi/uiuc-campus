import { yawForward } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Stage } from '../packs/story/stage.ts';

export interface Moving { x: number; z: number; vx: number; vz: number }

const AFTERMATH = 1.5;

export function blameless(me: Moving, other: Moving) {
  const dx = other.x - me.x, dz = other.z - me.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d;
  const mine = me.vx * nx + me.vz * nz, theirs = -(other.vx * nx + other.vz * nz), speed = Math.hypot(me.vx, me.vz);
  if (speed < 2) return true;
  if (mine < -0.6 * speed && theirs > 0) return true;
  return theirs > 3 && mine < Math.min(3, theirs * 0.4);
}

function moving(v: Vehicle): Moving {
  const b = v.body, u = b?.isValid?.() && b.isDynamic() ? b.linvel() : null;
  if (u) return { x: v.position.x, z: v.position.z, vx: u.x, vz: u.z };
  const [fx, fz] = yawForward(v.yaw);
  return { x: v.position.x, z: v.position.z, vx: fx * v.speed, vz: fz * v.speed };
}

const judged = new WeakSet<object>();
export function judgeKnocks(st: Stage) {
  if (!st.onCrash || judged.has(st.onCrash)) return;
  judged.add((st.onCrash = fairKnocks(st, st.onCrash)));
}

export function fairKnocks(st: Stage, hurt: (force: number) => void): (force: number) => void {
  const s = st.s, movers = st.set?.movers;
  if (!s.on || !movers || !s.cleanupStep) return hurt;
  const seen = new Map<Vehicle, Moving>();
  let excused = -Infinity, over = false;
  const watch = () => {
    seen.clear();
    const v = st.car;
    if (!v) return;
    seen.set(v, moving(v));
    for (const o of st.ctx.services.vehicles.near(v.position.x, v.position.z, 30)) if (o !== v && o.driver === 'ai') seen.set(o, moving(o));
  };
  watch();
  movers.add(watch);
  s.on('vehicle:crash', (e) => {
    const v = st.car;
    if (over || !v || s.car !== v || (e.vehicle !== v && e.other !== v) || s.elapsed <= excused) return;
    const other = e.vehicle === v ? e.other : e.vehicle, me = seen.get(v), them = other && seen.get(other);
    if (me && them && blameless(me, them)) { excused = s.elapsed + AFTERMATH; return; }
    hurt(e.force);
  });
  s.cleanupStep(() => { over = true; movers.delete(watch); });
  return () => {};
}
