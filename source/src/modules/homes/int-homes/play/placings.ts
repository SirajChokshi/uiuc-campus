

import type { XZ } from '../../../../core/data.ts';
import type { EstateSpec } from '../../estate.ts';
import { toLocal2 } from '../../fit.ts';
import { obj, point, type P3 } from '../../meta.ts';

export type Shown = 'sleep' | 'desk' | 'fridge';
export const HIGH = 0.4;

export interface Placing {
  act: Shown; target: P3; origin: P3; yaw: number; eye: P3; look: P3;
  left?: boolean;
  aside?: XZ;
  show?: 'seated' | 'resting';
  variant?: 'high' | 'tight';
  ground?: number[];
}

export const PLACINGS: Record<string, Placing[]> = {
  home_healey: [
    { act: 'fridge', target: [-9.16, 1.2, 3.16], origin: [-0.035, 0, -0.785], yaw: 0.262, eye: [-1.184, 1.6, -1.749], look: [-0.061, 1.4, -0.882], ground: [0, 0, 0, 0, 0, 0, 44, 100] },
    { act: 'sleep', target: [-15.987, 0.5, 7.14], origin: [0.06, 0.026, -1.1], yaw: 0, eye: [2.498, 1.9, -1.75], look: [0.42, 0.966, -0.55], left: true, aside: [0.28, 0], ground: [61, 58, 62, 60, 57, 62, 60, 64, 63, 2, 1, 1, 1, 2, 0, 100] },
    { act: 'desk', target: [-16.05, 0.532, 5.325], origin: [-0.15, 0.02, 0.49], yaw: 0, eye: [1.522, 1.55, 0.79], look: [-0.12, 0.92, 0.35], ground: [47, 47, 47, 47, 77, 76, 77, 76, 47, 47, 100] },
    { act: 'sleep', target: [-15.987, 0.5, 10], origin: [0, 0.021, -1.12], yaw: 0, eye: [2.138, 1.9, -1.77], look: [0.06, 0.971, -0.57], left: true, ground: [53, 63, 58, 67, 62, 62, 53, 56, 62, 1, 1, 1, 1, 1, 0, 100] },
    { act: 'desk', target: [-14.3, 0.532, 10.38], origin: [0.14, 0.03, -0.46], yaw: 3.142, eye: [-1.482, 1.55, -0.76], look: [0.16, 0.92, -0.32], ground: [48, 48, 47, 48, 76, 78, 78, 78, 48, 47, 100] },
    { act: 'sleep', target: [-9.963, 0.5, 9.99], origin: [0.01, 0.036, -1.12], yaw: 0, eye: [-1.474, 1.9, -1.984], look: [-0.06, 0.971, -0.57], ground: [53, 62, 60, 69, 62, 70, 63, 60, 63, 1, 1, 1, 1, 1, 0, 100] },
    { act: 'desk', target: [-9.08, 0.532, 8.05], origin: [-0.47, 0.04, 0.17], yaw: -1.571, eye: [-0.77, 1.55, 1.802], look: [-0.33, 0.94, 0.16], ground: [50, 50, 50, 50, 79, 79, 76, 79, 50, 48, 100] },
    { act: 'desk', target: [-9.08, 0.532, 8.05], origin: [-0.47, 0.04, -0.03], yaw: -1.571, eye: [-0.77, 1.55, 1.602], look: [-0.33, 0.94, -0.04], ground: [50, 50, 50, 50, 79, 79, 79, 79, 50, 48, 100] },
  ],
  home_john: [
    { act: 'fridge', target: [3.52, 1.2, 8.51], origin: [0.14, 0, 0.52], yaw: -2.356, eye: [1.617, 1.6, 0.78], look: [0.211, 1.4, 0.591], ground: [0, 0, 0, 0, 0, 0, 51, 100] },
    { act: 'sleep', target: [12.73, 0.6, 15.96], origin: [-1.16, 0.005, -0.02], yaw: 1.571, eye: [-1.85, 2.1, -2.05], look: [-0.3, 0.85, -0.05], left: true, ground: [59, 61, 61, 61, 64, 60, 60, 60, 58, 2, 2, 0, 0, 0, 0, 100] },
    { act: 'sleep', target: [12.48, 0.6, 11.47], origin: [0, 0.019, 1.04], yaw: 3.142, eye: [-1.832, 1.9, 1.53], look: [-0.1, 0.95, 0.53], left: true, show: 'seated', variant: 'tight', ground: [53, 63, 64, 66, 59, 60, 58, 60, 61, 1, 1, 1, 1, 1, 1, 100] },
    { act: 'sleep', target: [12.48, 0.6, 11.47], origin: [-0.05, 0.03, 1.08], yaw: 3.142, eye: [-1.832, 1.9, 1.53], look: [-0.1, 0.95, 0.53], left: true, show: 'seated', ground: [54, 68, 63, 64, 71, 67, 66, 62, 66, 2, 35, 100] },
    { act: 'desk', target: [12.26, 0.88, 13.24], origin: [0, 0.03, -0.35], yaw: 3.142, eye: [-1.642, 1.55, -0.65], look: [0, 0.92, -0.21], ground: [49, 49, 48, 49, 75, 75, 75, 75, 49, 75, 100] },
    { act: 'sleep', target: [12.49, 0.6, 8.58], origin: [0.04, -0.002, 1.1], yaw: 3.142, eye: [-2.098, 1.9, 1.75], look: [-0.02, 0.95, 0.55], left: true, ground: [59, 58, 59, 59, 57, 59, 58, 59, 59, 1, 1, 1, 1, 1, 1, 100] },
  ],
  home_weston: [
    { act: 'sleep', target: [2.482, 3.815, -19.033], origin: [0.82, 0.401, 0], yaw: -1.571, eye: [1.797, 1.9, -1.797], look: [0.1, 1.121, -0.1], show: 'resting', variant: 'high', ground: [98, 98, 100, 101, 98, 103, 98, 99, 98, 2, 2, 2, 2, 2, 2, 100] },
    { act: 'desk', target: [2.334, 3.612, -21.299], origin: [0.39, 0.03, 0.03], yaw: 1.571, eye: [0.69, 1.55, 1.642], look: [0.25, 0.92, 0], ground: [48, 47, 47, 47, 77, 76, 76, 76, 47, 47, 100] },
    { act: 'fridge', target: [3.72, 3.35, -21.23], origin: [-0.1, 0, 0.35], yaw: 2.88, eye: [0.413, 1.6, 1.76], look: [-0.126, 1.4, 0.447], ground: [0, 0, 0, 0, 0, 0, 37, 100] },
    { act: 'fridge', target: [-20.53, 1.2, 16.38], origin: [0.93, 0, 0], yaw: -1.571, eye: [2.159, 1.6, -0.86], look: [1.03, 1.4, 0], ground: [0, 0, 0, 0, 0, 0, 56, 100] },
  ],
};

const gap = (a: P3, b: P3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(num);

export function placingsFor(id: string, act: string, target: P3): Placing[] {
  return (Object.hasOwn(PLACINGS, id) ? PLACINGS[id] : []).filter((s) => s.act === act && gap(s.target, target) < 0.05);
}

export function authored(extra: unknown, spec: EstateSpec, spot: { act: string; p: P3 }): unknown {
  const list = obj(extra).interactions, f = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  for (const v of Array.isArray(list) ? list : []) {
    const i = obj(v);
    if (i.act !== spot.act) continue;
    const w = point(i.position), [x, z] = w ? toLocal2(f, w[0], w[2]) : [0, 0];
    const p: P3 | null = point(i.local) ?? (w && [x, w[1] - spec.origin[1], z]);
    if (p && gap(p, spot.p) < 0.05) return i.scene;
  }
  return undefined;
}

export function given(v: unknown, act: Shown, target: P3, floor: number): Placing | null {
  const o = obj(v), { origin, yaw, eye, look, left, aside, show, variant } = o;
  if (!nums(origin, 3) || !num(yaw) || !nums(eye, 3) || !nums(look, 3)) return null;
  const off = (q: number[]): P3 => [q[0] - target[0], q[1] - floor, q[2] - target[2]];
  const p: Placing = { act, target, origin: off(origin), yaw, eye: off(eye), look: off(look) };
  if ([p.origin, p.eye, p.look].some((q) => Math.hypot(q[0], q[2]) > 6 || q[1] < -0.5 || q[1] > 4) || gap(p.eye, p.look) < 0.1) return null;
  if (act !== 'sleep') return p;
  if (left !== undefined && typeof left !== 'boolean') return null;
  if (left) p.left = true;
  if (aside !== undefined) { if (!nums(aside, 2) || Math.hypot(aside[0], aside[1]) > 1) return null; p.aside = [aside[0], aside[1]]; }
  if (show !== undefined) { if (show !== 'seated' && show !== 'resting') return null; p.show = show; }
  if (variant !== undefined) {
    if (variant !== 'high' && variant !== 'tight') return null;
    p.variant = variant;
    if (variant === 'high') { p.origin[1] += HIGH; p.show ??= 'resting'; }
  }
  return p;
}
