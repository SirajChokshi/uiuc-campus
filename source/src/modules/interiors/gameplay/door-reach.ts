
import type { Building, Entrance } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { drawnDoors, type DrawnDoor } from '../../../core/reach.ts';
import type { Ctx } from '../../../core/types.ts';
import { doorY } from '../threshold.ts';

const STEP = 0.5;

export function doorReach(ctx: Ctx, b: Building, e: Entrance, at: V3): V3 {
  if (doorY(e) !== undefined) return at;
  let known: DrawnDoor | null | undefined;
  drawnDoors.set(at, () => {
    if (known !== undefined) return known;
    const s = ctx.services.buildings?.doorSill?.(b.id, e);
    if (s === undefined) return null;
    known = s && { at: { x: s.at[0] + s.face[0] * STEP, y: s.y, z: s.at[1] + s.face[1] * STEP }, reach: { face: s.face, half: s.width / 2 } };
    return known;
  });
  return at;
}

 