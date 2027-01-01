import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { drawLiftFront } from '../../../interiors/fix/cores-liftfront.ts';

type Any = any;
export interface Button { at: THREE.Vector3; n: THREE.Vector3; follow?: (at: THREE.Vector3, n: THREE.Vector3) => boolean }

const known = new WeakMap<object, Button[]>();

function liftButtons(plan: Any, y: number): Button[] {
  let list = known.get(plan);
  if (list) return list;
  list = [];
  let ox = 0, oz = 0, c = 1, s = 0;
  const out = list;
  const M: Any = {
    place(x = 0, _y = 0, z = 0, yaw = 0) { ox = x; oz = z; c = Math.cos(yaw); s = Math.sin(yaw); return M; },
    box() { return M; },
    quad(m: string, _c: number, p: number[], e1: number[], e2: number[]) {
      if (m !== 'glow') return M;
      const x = p[0] + e1[0] / 2 + e2[0] / 2, h = p[1] + e1[1] / 2 + e2[1] / 2, z = p[2] + e1[2] / 2 + e2[2] / 2;
      const wx = ox + x * c + z * s, wz = oz - x * s + z * c;
      const a = plan.frame.toWorld(wx, wz), b = plan.frame.toWorld(wx - s, wz - c);
      out.push({ at: new THREE.Vector3(a[0], y + h, a[1]), n: new THREE.Vector3(b[0] - a[0], 0, b[1] - a[1]).normalize() });
      return M;
    },
  };
  try { for (const l of plan.links ?? []) if (l.kind === 'elevator') drawLiftFront(M, l, () => [0, 0, 1, 1], () => {}); } catch {   }
  known.set(plan, list);
  return list;
}

export function buttonFor(ctx: Ctx, label: string): Button | null {
  const S = ctx.services as Any, p = ctx.services.player.position;
  if (/stop button/i.test(label)) {
    const g: THREE.Object3D | undefined = S.activities?.run?.session?.data?.errand?.bot?.g;
    if (!g?.isObject3D) return null;
    const follow = (at: THREE.Vector3, n: THREE.Vector3) => { g.updateWorldMatrix(true, false); at.set(0, 0.765, 0.41).applyMatrix4(g.matrixWorld); n.set(0, 1, 0.3).transformDirection(g.matrixWorld); return !!g.parent; };
    const b = { at: new THREE.Vector3(), n: new THREE.Vector3(), follow };
    follow(b.at, b.n);
    return b;
  }
  const live = S.interiors?.live;
  if (!live?.plan?.frame || !/elevator|lift|floor|button/i.test(label)) return null;
  let best: Button | null = null, low = 3;
  for (const b of liftButtons(live.plan, live.y)) {
    const d = Math.hypot(b.at.x - p.x, b.at.z - p.z);
    if (d < low) { low = d; best = b; }
  }
  return best;
}
