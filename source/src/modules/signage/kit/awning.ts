import { depthOf, heightOf, modules, widthOf, type Face, type Fixture } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { clamp } from '../util.ts';


export const chosenFor = (fx: Fixture | undefined, f: Frontage) => !!fx && fx.scope.hifi && !fx.oneOff && fx.scope.businesses.includes(f.id);

export function fitAwning<I>(fx: Fixture, f: Frontage, flat: boolean, u0: number, u1: number, head: number, depth: number, asked: boolean, front: I | undefined, slope: I | undefined) {
  const h = heightOf(fx), dep = depthOf(fx), mine = chosenFor(fx, f);
  const faces = fx.scope.hifi ? fx.faces.filter((q) => Math.abs(q.yaw) < 0.1 && !q.round) : [];
  const tilted = faces.find((q) => q.tilt > 0.2), upright = faces.find((q) => q.tilt <= 0.2);
  const ink: [I, Face][] = [];
  if (front || slope) {
    const onSlope = slope && tilted, onFront = front && upright;
    if ((slope && !onSlope) || (front && !onFront)) return;
    if (slope) ink.push([slope, onSlope!]);
    if (front) ink.push([front, onFront!]);
  }
  const stiff = ink.some(([, q]) => q.tilt > 0.2);
  if (stiff && f.height !== undefined && !f.ctl?.sized && head + 0.02 - h < 2.2) { const sy = clamp((head + 0.02 - 2.1) / h, 0.7, 1); return { v: Math.max(2.1, head + 0.02 - h * sy), sy, sz: 1, ink }; }
  if (stiff) return { v: Math.max(2.2, head + 0.02 - h), sy: 1, sz: 1, ink };
  const sz = asked && mine ? clamp(depth / dep, 0.7, 1.4) : Math.min(1, Math.max(depth, Math.min(f.clear + 0.4, 1.6)) / dep);
  return { v: flat ? head - 0.1 : Math.max(2.2, head + 0.02 - h), sy: flat || ink.length && mine ? 1 : clamp((head + 0.02 - 2.2) / h, 0.7, 1), sz, ink };
}

export function across(fx: Fixture, q: Face, u0: number, u1: number, want: number, spot: number | undefined) {
  const m = fx.module ?? widthOf(fx), half = Math.max(0, (modules(u1 - u0, m, !!fx.module).k * (m - q.size[0])) / 2), room = u1 - u0 - 2 * half;
  const w = Math.min(room, want, 12);
  const c = clamp(spot ?? (u0 + u1) / 2, u0 + half + w / 2, Math.max(u0 + half + w / 2, u1 - half - w / 2));
  return { c, face: { ...q, center: [0, q.center[1], q.center[2]] as Face['center'], size: [w, q.size[1]] as Face['size'] } };
}
