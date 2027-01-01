
import { depthOf, sideOf, type Passage } from '../../../core/hillclimb/walkin-folk-reach.ts';
import { hostsOf } from '../../../core/indoor-resume.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';

export function clearOfDoor(d: Passage, p: V3, free: (p: V3) => boolean): V3 {
  const k = depthOf(d, p.x, p.z), inner = depthOf(d, d.in.x, d.in.z);
  if (Math.abs(sideOf(d, p.x, p.z)) > d.width / 2 + 0.8 || k > 1.5 || k < inner - 0.6 || Math.abs(p.y - d.at.y) > 1.5) return p;
  if (k < inner && free(p)) return p;
  return { x: d.in.x, y: d.in.y, z: d.in.z };
}

export function saveClear(ctx: Ctx, door: () => Passage | null, free: (p: V3) => boolean) {
  for (const h of hostsOf(ctx)) {
    const here = h.here.bind(h);
    h.here = () => {
      const o = here(), d = o && o.where.kind === 'hero' ? door() : null;
      if (!o || !d || o.where.id !== d.hero) return o;
      const settle = o.settle;
      return { ...o, settle: (p) => settle(clearOfDoor(d, p, free)) };
    };
  }
}
