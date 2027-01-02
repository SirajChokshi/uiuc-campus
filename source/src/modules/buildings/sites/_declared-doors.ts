import { yawFromDir } from '../../../core/geo.ts';
import { pt2, type Door, type Model, type XZ } from './_api.ts';

export interface DeclaredExit { id: string; at: XZ; off: number; width?: number; height?: number; leaves?: number; y?: number; hinge?: -1 | 1; color?: number; material?: string; offsets?: number[] }

export function doorAt(m: Model, at: XZ, reach = 1): Door | undefined {
  let best: Door | undefined, least = reach;
  for (const o of m.doors ?? []) {
    const g = Math.hypot(o.src.at[0] - at[0], o.src.at[1] - at[1]);
    if (g < least) { least = g; best = o; }
  }
  return best;
}

export function declareExits(m: Model, exits: DeclaredExit[]) {
  for (const x of exits) {
    const o = doorAt(m, x.at);
    if (!o) continue;
    const e = o.wall.e, width = x.width ?? o.w;
    o.declared = {
      id: x.id, at: pt2(e, o.s, x.off), y: x.y ?? o.ground + o.rise, yaw: yawFromDir(e.nx, e.nz), width, height: x.height ?? o.h,
      leaves: x.leaves ?? (width < 1.5 ? 1 : 2), leaf: o.leaf, material: x.material ?? (o.leaf === 'metal' || o.leaf === 'overhead' ? 'steel' : o.leaf),
      color: x.color ?? o.color, hinge: x.hinge ?? -1, ...(x.offsets && { offsets: x.offsets }),
    };
  }
}
