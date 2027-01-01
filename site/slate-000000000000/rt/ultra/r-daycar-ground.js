// r-daycar-ground: makes the sunlight share in the surface tags count all of the sun's light.
// The stock tag counts only the diffuse part. Where a direct hook runs, the specular part is folded into it, but
// r-mat's shared response keeps that part apart, so on roads the tag held about 0.5 where 0.8 of the light is sun.
// The game's composer (src/cutover/r-daycar-ground.ts) reads the tag to lay the shadows of cars and people.
import { cost } from './r-cost.js';

const WAS = 'let share = shLum(dd) / max(shLum(col), 1e-4);';

export default async (ctx) => {
  const C = cost(ctx, []);
  const state = (ctx.shared.daycarGround = { whole: false });
  return C.wrap({
    patch(code) {
      if (!code.includes(WAS)) return code;
      state.whole = true;
      return code.replace(WAS, `let share = shLum(select(dd, dd + ds, ${C.on('all')})) / max(shLum(col), 1e-4);`);
    },
    stats: () => ({ whole: state.whole && C.is('all') }),
  });
};
