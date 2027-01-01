import { Facing } from '../../../core/nprompt/facing.ts';
import type { Ctx } from '../../../core/types.ts';

interface Counter { place: { spot?: { at: readonly [number, number]; look: readonly [number, number] } } }

export function watchFacing(ctx: Ctx) {
  const S = ctx.services, input = ctx.input;
  let spots: { x: number; z: number; to: { x: number; z: number } }[] = [], read = -1;
  const indoors = () => !!S.interiors?.inside && !S.homes?.current;
  ctx.interactions.facing = new Facing({
    yaw: () => { const P = S.player; return P && P.mode === 'foot' && !P.cameraFocused ? P.cameraYaw ?? P.yaw : null; },
    indoors,
    steering: () => Math.abs(input.lookX) > 0 || input.axis('lookLeft', 'lookRight') !== 0 || Math.abs(input.axis('left', 'right')) + Math.abs(input.axis('back', 'forward')) > 0.2,
    aim: (at) => {
      if (!indoors()) return undefined;
      if (ctx.time - read > 1 || ctx.time < read) {
        read = ctx.time;
        const list = (S.activities as { indoorShops?: readonly Counter[] } | undefined)?.indoorShops ?? [];
        spots = list.flatMap(({ place: { spot } }) => (spot ? [{ x: spot.at[0], z: spot.at[1], to: { x: spot.look[0], z: spot.look[1] } }] : []));
      }
      for (const s of spots) if (Math.abs(s.x - at.x) < 0.05 && Math.abs(s.z - at.z) < 0.05) return s.to;
      return undefined;
    },
  });
}
