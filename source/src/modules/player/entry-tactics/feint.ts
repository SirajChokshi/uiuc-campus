import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { BrawlMove, BrawlPose } from '../../characters/api.ts';
import { turnBy } from '../../characters/motionfx/additive.ts';
import { CHEST, HEAD, SPINE, foot, hand, thigh, upper, type Rig } from '../../characters/rig.ts';
import type { Layer } from '../brawl/layers.ts';

export const FEINT = 0.5;
interface Feint extends BrawlMove { rear?: boolean; side?: number }
export const feintMove = (rear: boolean): Feint => ({ clip: 'guard', take: 'feint', seconds: FEINT, rear });

const q = new Quaternion(), e = new Euler(), v = new Vector3();
const at = [new Vector3(), new Vector3()], rot = [new Quaternion(), new Quaternion()];
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const turn = (r: Rig, b: number, x: number, y: number, z: number) => turnBy(r, b, q.setFromEuler(e.set(x, y, z, 'YXZ')));

export const feintLayer: Layer = (r, f) => {
  const m: Feint | null = f.move;
  if (m?.take !== 'feint' || (f.who as Partial<BrawlPose>).has?.('feint')) return;
  const u = f.t / m.seconds, k = ease(0, 0.32, u) * (1 - ease(0.45, 1, u));
  if (k <= 0.001) return;
  const lead = r.at[hand(0)].z < r.at[hand(1)].z ? 0 : 1, s = (m.side ??= m.rear ? 1 - lead : lead), sx = s ? 1 : -1;
  for (let i = 0; i < 2; i++) { at[i].copy(r.at[foot(i)]); rot[i].copy(r.world[foot(i)]); }
  r.root.z -= 0.09 * k; r.root.y -= 0.06 * k; r.root.x += sx * 0.03 * k;
  r.fk();
  for (let i = 0; i < 2; i++) { r.reach(thigh(i), at[i], 0.05); r.turnTo(foot(i), rot[i]); }
  turn(r, SPINE, -0.2 * k, sx * 0.15 * k, 0);
  turn(r, CHEST, -0.08 * k, sx * 0.3 * k, 0);
  turn(r, HEAD, 0.22 * k, -sx * 0.35 * k, 0);
  v.copy(r.at[hand(s)]); v.z -= 0.22 * k; v.y += 0.12 * k; v.x -= sx * 0.04 * k;
  r.reach(upper(s), v, 0);
  r.fk();
};
