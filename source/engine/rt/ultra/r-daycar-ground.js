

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
