import type { CabinHelm } from '../../characters/api.ts';
import { RIG, SECTION, type Rig } from '../mesh.ts';

interface Helm extends CabinHelm { angle: number; turned: number;   ratio?: number;   held?: number }

export const HELM_MID = 0.8, HELM_SPREAD = 0.5;

export function helmRig(at: ArrayLike<number>, axis: ArrayLike<number>): Rig {
  const tilt = Math.min(1.57, Math.max(0.03, Math.atan2(axis[2], axis[1])));
  return [at[0], at[1], at[2], RIG.helm + (tilt - HELM_MID) * HELM_SPREAD];
}

export const heldHelm = (e: ArrayLike<number>): Rig => { const k = e[2] < 0 ? -1 : 1; return helmRig([e[12], e[13], e[14]], [0, e[1] * k, e[2] * k]); };

export const HELM_PENDING: Rig = [0, 0, 0, RIG.helm];

export function settleHelm(parts: readonly { geo: { attributes: Record<string, { array: ArrayLike<number> }> } }[], rig: Rig) {
  for (const { geo } of parts) {
    const b = geo.attributes.position.array as Float32Array;
    for (let o = 15; o < b.length; o += 19) {
      const section = Math.floor((b[o + 3] + 0.5) / SECTION) * SECTION;
      if (b[o + 3] - section === RIG.helm) { b[o] = rig[0]; b[o + 1] = rig[1]; b[o + 2] = rig[2]; b[o + 3] = section + rig[3]; }
    }
  }
}

const helms = new WeakMap<object, Helm>();

export function helmOfCar(v: object): Helm {
  let h = helms.get(v);
  if (!h) helms.set(v, (h = { angle: 0, turned: 0, range: 0.3 }));
  return h;
}

export function turnHelm(v: { steer: number }, dt: number, d: Float32Array, bending: boolean) {
  let h = helms.get(v);
  if (!h) { if (!v.steer) { if (bending) d[16] = 0; return; } h = helmOfCar(v); }
  if (h.held !== undefined) { h.angle = h.held; h.turned = Math.abs(h.angle) > 0.004 ? h.angle : 0; d[bending ? 16 : 9] = h.turned; return; }
  const goal = Math.max(-h.range, Math.min(h.range, v.steer * (h.ratio ?? 2.5)));
  const by = (goal - h.angle) * (1 - Math.exp(-dt * 10));
  h.angle += h.ratio ? Math.max(-4.5 * dt, Math.min(4.5 * dt, by)) : by;
  h.turned = Math.abs(h.angle) > 0.004 ? h.angle : 0;
  d[bending ? 16 : 9] = h.turned;
}
