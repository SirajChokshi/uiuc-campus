// Reflections that follow tod's light. See r-tod-refl-wgsl.js. No data and no bindings; at 15:45 clear the rows
// are zero and reflections are read as before.
// ctx.shared.rTod.refl = { share, joined, set({ volume, gain, windows, off }) }. Switches: c-r-tod-refl, ?todrefl=0.
import { patchRefl, LOOK } from './r-tod-refl-wgsl.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The two rows for state S. */
export function rowsFor(S, home, { lamps = false, gi = true, user = {} } = {}, out = new Float32Array(8)) {
  if (S.home) return out.fill(0);
  const d = S.dir[0] * home.dir[0] + S.dir[1] * home.dir[1] + S.dir[2] * home.dir[2];
  const lit = lamps ? Math.min(1, S.lamps) : 0;
  const share = Math.max(S.away, lit);
  out[0] = share;
  out[1] = gi ? share * (user.volume ?? LOOK.mix) : 0;
  out[2] = share * Math.max(S.night, S.lamps * 0.8) * (user.windows ?? 1);
  out[3] = lit;
  out[4] = out[5] = out[6] = user.gain ?? 1;
  out[7] = share * smooth(0.9995, 0.94, d);
  return out;
}

export default async (ctx, tod, io) => {
  const E = tod.env;
  if (!E || ctx.Q.get('todrefl') === '0') return null;
  const slot = io.rows, R = slot.data, A = slot.at(0), B = slot.at(1);
  const M = ctx.shared.gi?.source?.meta, cube = M?.outer ?? M?.open ?? null;
  const user = {}, want = new Float32Array(8);
  // Grids that follow rEnv's night themselves fill their override; a scale asked for here goes through it.
  let sent = -1;
  const forward = (v) => {
    const G = ctx.shared.refl;
    if (user.windows === undefined || !G?.tune) return;
    if (sent < 0 && (v < 0 || G.tune({})?.night !== -1)) return;
    if (v === sent || (v >= 0 && sent >= 0 && Math.abs(v - sent) < 0.02)) return;
    sent = v; G.tune({ night: v });
  };
  const api = tod.refl = {
    share: 0, joined: [],
    set(o = {}) { Object.assign(user, o); return api; },
    /** Hook in host.js, over the composed lighting shader. */
    join(code) {
      const r = patchRefl(code, { A, B, open: cube, sky: tod.home.sky });
      if (r.hit.length > api.joined.length) api.joined = r.hit;
      return r.code;
    },
  };
  return {
    begin() {
      const S = tod.state;
      if (io.is() && !user.off) rowsFor(S, tod.home, { lamps: !!tod.hooks.lamps && !!tod.gi, gi: !!cube, user }, want); else { want.fill(0); if (!S.home) want[0] = -1; }
      api.share = want[0];
      forward(want[0] > 0 ? want[2] : -1);
      let moved = false;
      for (let i = 0; i < 8; i++) if (R[i] !== want[i]) { R[i] = want[i]; moved = true; }
      if (moved) slot.flush();
    },
    stats: () => ({ share: +api.share.toFixed(2), joined: api.joined.join('+') || 'none' }),
  };
};
