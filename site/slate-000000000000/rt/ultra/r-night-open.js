// r-night open: night over open farmland. Crops return less light, the sky carries the glow of the towns and haze
// lies over the distance. bake/r-night-open-bake.mjs maps where such land is; elsewhere, and on maps without any,
// nothing changes. It drives r-env's grade, sky and haze through `E.rnOpen` and adds one small `final` hook.
// ?rnoff=open turns it off. ?rnopen=plant:0.5,crop:0.6,sky:0.8 tunes the constants of r-night-open-model.js.
import { OPEN, fieldAt, nightOf, grade, sky, haze } from './r-night-open-model.js';
import { GATE, fieldHook, fixed, patchSky } from './r-night-open-wgsl.js';

export async function part(ctx, N) {
  const M = await N.json('open/open.json');
  if (M?.version !== 1 || !M.data) return null;
  const map = await N.inflate(Uint8Array.from(atob(M.data), (c) => c.charCodeAt(0)));
  if (map.length !== M.w * M.h) return null;
  const E = N.env, K = { ...OPEN };
  for (const kv of (ctx.Q.get('rnopen') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }
  let here = 0, shown = 0, x0 = 1e9, z0 = 1e9, sent = 0;
  const weight = () => (here > 0 ? here * nightOf(E) : 0);

  E.rnOpen = {
    patch: patchSky,
    /** Follows the eye. True when sky and haze want filling again. */
    stale(f, snap) {
      if (!f?.eye || E.sunElev > OPEN.from) return false;
      const x = f.eye[0], z = f.eye[2], aim = fieldAt(M, map, x, z), jump = snap || Math.hypot(x - x0, z - z0) > 150;
      x0 = x; z0 = z;
      here = jump ? aim : here + (aim - here) * (1 - Math.exp(-Math.max(0, f.dt || 0) * 1.5));
      if (Math.abs(aim - here) < 0.004) here = aim;
      if (Math.abs(here - shown) > 0.02 || (here === aim && here !== shown)) { shown = here; return true; }
      return false;
    },
    grade: (o) => grade(o, weight(), K),
    sky: (U) => sky(U, E, weight(), K),
    haze: (U) => haze(U, E, weight(), K),
  };

  const row = N.slot.at(3);
  return {
    hooks: { final: fieldHook(fixed(K), `${row}.x`) },
    gate: GATE,
    begin() {
      const w = Math.fround(N.on ? weight() : 0);
      if (w !== sent) { sent = w; N.slot.data[12] = w; N.slot.flush(); }
    },
    stats: () => ({ field: +here.toFixed(2), w: +weight().toFixed(2) }),
  };
}
