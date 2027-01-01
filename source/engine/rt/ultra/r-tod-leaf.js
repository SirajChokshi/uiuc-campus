
import { crownWGSL, patchCrown, scatterAt } from './r-tod-leaf-crown.js';
import { following, weightOf } from './r-tod-leaf-dapple.js';
import { target } from './r-tod-shadow.js';

export default async (ctx, tod, io) => {
  const { Q } = ctx, E = tod.env;
  if (!E || Q.get('todleaf') === '0') return null;
  const rows = io.rows, row = rows.at(0), R = rows.data;
  const user = { crown: 1, scatter: 1 };
  let crown = false, stream = false;
  const want = {};

  const api = tod.leaf = {
    crown: 0, scatter: 0, layout: null,
    set(o = {}) { Object.assign(user, o); return api; },
    trees(code) { const c = patchCrown(code); crown ||= !!c; return c ? c + crownWGSL(`${row}.x`, undefined, `${row}.y`) : code; },
    window(c, M, reach, half) {
      stream = true;
      const weight = () => weightOf(E.keyDir, E.moon, target(E, tod.hooks.overcast?.amount, want).strength);
      const w = following(c, M, reach, half, { step: +Q.get('todstep') || undefined, home: () => (E.live ? null : M.sun), sun: () => E.keyDir, weight });
      api.layout = w.L;
      return w;
    },
  };
  return {
    begin() {
      api.crown = io.is() && !tod.state.home ? user.crown : 0;
      const S = tod.state;
      api.scatter = api.crown > 0 && !S.moon ? user.scatter * scatterAt(E.sunElev, (E.direct ?? 1) * (1 - S.overcast)) : 0;
      if (R[0] !== Math.fround(api.crown) || R[1] !== Math.fround(api.scatter)) { R[0] = api.crown; R[1] = api.scatter; rows.flush(); }
    },
    stats: () => ({ crown: crown ? api.crown : 'none', scatter: +api.scatter.toFixed(2), dapple: stream ? ctx.app.plug?.stats().dapple : 'fixed' }),
  };
};
