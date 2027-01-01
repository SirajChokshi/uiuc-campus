import { Vector3 } from 'three/webgpu';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { shielded } from '../actors/cover.ts';
import type { Sim } from '../sim.ts';
import type { Sight } from './doorways.ts';

export function cameraSight(ctx: Ctx, sim: Sim): Sight {
  const v = new Vector3(), cam = ctx.camera, o = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: 0 };
  const blocked = (x: number, y: number, z: number, flat: number) => {
    const dy = y - o.y, l = Math.hypot(flat, dy);
    dir.x = (x - o.x) / l; dir.y = dy / l; dir.z = (z - o.z) / l;
    return !!ctx.physics.raycast(o, dir, l - 0.5, GROUP.static);
  };
  return (x, y, z, margin = 0) => {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, k = cam.projectionMatrix.elements;
    o.x = e[12]; o.y = e[13]; o.z = e[14];
    const grow = 0.4 + margin;
    let framed = false;
    for (let i = 0; i < 3 && !framed; i++) {
      v.set(x, y + 0.15 + i * 0.8, z).applyMatrix4(cam.matrixWorldInverse);
      const d = -v.z;
      if (d < 0.05 - margin) continue;
      framed = Math.abs(v.x) * k[0] < Math.max(0, d) * 1.08 + grow * k[0] && Math.abs(v.y) * k[5] < Math.max(0, d) * 1.15 + grow * k[5];
    }
    if (!framed) return false;
    const flat = Math.hypot(x - o.x, z - o.z);
    if (flat < 6 || (margin > 0 && flat < 20)) return true;
    return !((sim.focus.inside || shielded(sim, o.x, o.z, x, z)) && blocked(x, y + 1.7, z, flat) && blocked(x, y + 1, z, flat));
  };
}
