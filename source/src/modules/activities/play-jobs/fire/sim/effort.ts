import type { XZ } from '../../../../../core/data.ts';
import type { Recipe, SpotSpec } from '../api.ts';
import { mechanicsOf, num, Wind } from './mechanics.ts';
import { SOAK } from './rules.ts';

const ASIDE = SOAK + 0.3;

const TANK = 24, REFILL = 4;
const all = <T>(v: readonly T[] | undefined): readonly T[] => (Array.isArray(v) ? v : []);

export function effortOf(r: Recipe) {
  const spots = all(r.spots), m = mechanicsOf(r);
  const tough = (s: SpotSpec) => (Number.isFinite(s.tough) && s.tough > 0 ? s.tough : 4);
  const work = (i: number) => { const s = spots[i]; return s && !s.hazard && (s.lit || s.wave) ? tough(s) * (num(s.lit, 0, 0, 1) || 1) : 0; };
  let t = spots.reduce((sum, _, i) => sum + work(i), 0);

  const wind = m.wind && typeof m.wind === 'object' ? new Wind({ ...m.wind, shifts: [] }) : null;
  const push = wind ? 1 + wind.strength * 0.5 : 1;
  t += ASIDE * 1.5 * all(r.chains).length * push;

  t += ASIDE * all(r.hazards).length;

  for (const w of all(m.webs)) if (all(w?.links).length) t += ASIDE * 1.5 * Math.round(num(w.fronts, 1, 1, 3)) * push;
  for (const f of all(m.flares)) for (const i of all(f?.at)) if (spots[i] && !spots[i].hazard) t += ASIDE * Math.round(num(f.times, 1, 1, 3));

  if (t > TANK) t += REFILL * Math.floor((t - 0.01) / TANK);
  const posts: XZ[] = [];
  for (const s of spots) if (s.post && !posts.some((p) => Math.hypot(p[0] - s.post![0], p[1] - s.post![1]) < 15)) posts.push(s.post);
  for (let i = 1; i < posts.length; i++) t += 2 + Math.hypot(posts[i][0] - posts[i - 1][0], posts[i][1] - posts[i - 1][1]) / 16;
  return t;
}
