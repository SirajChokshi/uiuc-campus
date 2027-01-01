

import { patchWall } from './r-tod-wall-wgsl.js';
import { target } from './r-tod-shadow.js';

export const TUNE = {
  turn: [0.5, 8],
  moon: 0.3,
  veil: 0.25,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const want = {}, OFF = { off: true };

export function lanesFor(S, E, home, user = {}, out = [0, 0]) {
  out[0] = out[1] = 0;
  if (S.home || user.off) return out;
  const d = S.dir[0] * home.dir[0] + S.dir[1] * home.dir[1] + S.dir[2] * home.dir[2];
  const deg = (Math.acos(Math.min(1, Math.max(-1, d))) * 180) / Math.PI;
  const cast = target(E, S.overcast, want).strength;
  const strength = cast * (S.moon ? TUNE.moon : 1) * Math.max(0, Math.min(1.5, user.strength ?? 1));
  out[0] = Math.max(smooth(TUNE.turn[0], TUNE.turn[1], deg), Math.min(1, Math.abs(1 - strength) / TUNE.veil));
  out[1] = out[0] > 0 ? strength : 0;
  return out;
}

export default async (ctx, tod, io) => {
  const E = tod.env;
  if (!E || ctx.Q.get('todwall') === '0') return null;
  const rows = io.rows, R = rows.data, row = rows.at(0);
  const user = {}, lanes = [0, 0];
  const api = tod.wall = {
    share: 0, strength: 1, joined: [],
    set(o = {}) { Object.assign(user, o); return api; },
    join(code) {
      const r = patchWall(code, { row });
      if (r.hit.length > api.joined.length) api.joined = r.hit;
      return r.code;
    },
  };
  return {
    begin() {
      lanesFor(tod.state, E, tod.home, io.is() ? user : OFF, lanes);
      api.share = lanes[0]; api.strength = lanes[0] > 0 ? lanes[1] : 1;
      const z = Math.fround(lanes[0]), w = Math.fround(lanes[1]);
      if (R[2] !== z || R[3] !== w) { R[2] = z; R[3] = w; rows.flush(); }
    },
    stats: () => ({ share: +api.share.toFixed(2), strength: +api.strength.toFixed(2), joined: api.joined.join('+') || 'none' }),
  };
};
