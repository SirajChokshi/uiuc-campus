
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';

interface Course { points: readonly { at: XZ; width?: number }[]; length: number; project(p: XZ): { s: number; d: number } }
interface Staged {
  run?: {
    a: { kind: string }; approach?: boolean;
    zoned?: boolean;
    plan: { course?: Course; script?: { traffic?: number } };
    session?: { data?: { shift?: { path?: Course } } };
  } | null;
}
export interface Patrol { d: { x: number; z: number; yaw: number; speed: number }; mode: string }

const AHEAD = [0, 25, 50];

export function closedCourse(ctx: Ctx): Course | null {
  const r = (ctx.services.activities as unknown as Staged | undefined)?.run;
  if (!r || r.approach) return null;
  const t = r.plan.script?.traffic;
  if (!(t !== undefined ? t === 0 : r.a.kind === 'street_race')) return null;
  const course = r.plan.course ?? r.session?.data?.shift?.path;
  return course?.points?.length && typeof course.project === 'function' ? course : null;
}

export function intrudes(course: Course, d: Patrol['d']) {
  let wide = 0;
  for (const q of course.points) wide = Math.max(wide, q.width || 0);
  const r = Math.min(14, Math.max(8, wide / 2 + 3)), [fx, fz] = yawForward(d.yaw);
  for (const k of AHEAD) if ((k === 0 || d.speed > 1) && course.project([d.x + fx * k, d.z + fz * k]).d < r) return true;
  return false;
}

const cleared = new WeakSet<object>();

export function keepOff<C extends Patrol>(ctx: Ctx, cars: readonly C[], seen: (x: number, z: number) => boolean, drop: (c: C) => void) {
  const course = closedCourse(ctx), run = (ctx.services.activities as unknown as Staged | undefined)?.run;
  if (!course || !run) return;
  const opening = !cleared.has(run) && !run.zoned;
  cleared.add(run);
  if (!cars.length) return;
  for (const c of cars.slice()) if ((c.mode === 'patrol' || c.mode === 'leave') && intrudes(course, c.d) && (opening || !seen(c.d.x, c.d.z))) drop(c);
}
