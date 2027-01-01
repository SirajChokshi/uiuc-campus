import type { Hull } from '../../../nature/canopy.ts';
import { EASE, giveOf } from '../../../nature/fit.ts';
import type { Tree } from '../../../nature/layout.ts';
import { scaleOf, type Kind } from '../../../nature/roadside.ts';
import { SPECIES, isConifer } from '../../../nature/species.ts';

export type Model = Kind & { hull?: Hull };

export const SQUEEZE = 0.42;
export const SQUEEZE_CONE = 0.35;

export function squeezeOf(f: ArrayLike<number>, o = 0) {
  if (!f[o + 7] && !f[o + 4] && !f[o + 5]) return 0;
  return Math.max(giveOf(f[o]), giveOf(f[o + 1]), giveOf(f[o + 2]), giveOf(f[o + 3]));
}

export function strainOf(f: ArrayLike<number>, h: Hull, tall: number) {
  if (!f[7]) return 0;
  const g0 = giveOf(f[0]), g1 = giveOf(f[1]), g2 = giveOf(f[2]), g3 = giveOf(f[3]);
  const s = Math.max(Math.max(g0, g1) + 0.25 * Math.min(g0, g1), Math.max(g2, g3) + 0.25 * Math.min(g2, g3));
  const top = h.top * tall, foot = h.foot * tall;
  if (!s || f[6] >= top) return s;
  const held = Math.max(0, Math.min(1, (f[6] + EASE * 0.5 - foot) / Math.max(1, top - foot)));
  return s * Math.min(1, 0.7 + held * 0.6);
}

export interface Wear { model: number; sp: number; wide: number; tall: number; cost: number }

const spread = (m: Model) => (m.hull ? m.hull.reach / m.hull.top : m.radius / m.height);

export function standIns(t: Tree, own: number, models: readonly Model[], bySpecies: readonly number[][], most = 3): Wear[] {
  const m0 = models[own], [w0, t0] = scaleOf(t, m0), r0 = (m0.hull?.reach ?? m0.radius) * w0;
  const cone = isConifer(SPECIES[t.sp].id), out: (Wear & { r: number })[] = [];
  bySpecies.forEach((list, sp) => {
    const other = sp !== t.sp, S = SPECIES[sp];
    if (other && (t.taxon || cone || isConifer(S.id) || S.id === 'redbud' || t.height > S.height[1] * 1.5 || t.height < S.height[0] * 0.6)) return;
    for (const k of list) {
      const m = models[k];
      if (k === own || !m.hull || !!m.authored !== !!m0.authored || spread(m) > spread(m0) * 0.95) continue;
      const off = Math.abs(Math.log(t.height / m.height));
      if (off > Math.max(0.55, Math.abs(Math.log(t0)) + 0.1)) continue;
      const [wide, tall] = scaleOf(t, m), r = m.hull.reach * wide;
      if (r > r0 * 0.92) continue;
      out.push({ model: k, sp, wide, tall, cost: (other ? 0.08 : 0.03) + off * 0.05, r });
    }
  });
  out.sort((a, b) => a.cost - b.cost || a.r - b.r);
  const pick = out.slice(0, most - 1), slim = out.reduce<(typeof out)[number] | undefined>((a, b) => (!a || b.r < a.r ? b : a), undefined);
  if (slim && !pick.includes(slim)) pick.push(slim);
  else if (out[most - 1]) pick.push(out[most - 1]);
  return pick;
}

export function leanSeed(ax: number, az: number) {
  const want = (((Math.atan2(az, ax) / (2 * Math.PI)) % 1) + 1) % 1;
  let best = want, score = -Infinity;
  for (let d = -0.07; d <= 0.07; d += 0.005) {
    const s = (((want + d) % 1) + 1) % 1, g = s * 7.3, v = (g - Math.floor(g)) * Math.cos(d * 2 * Math.PI);
    if (v > score) { score = v; best = s; }
  }
  return best;
}
