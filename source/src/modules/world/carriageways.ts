import type { XZ } from '../../core/data.ts';
import type { Carriageways, Driveway } from './api.ts';
import { taper } from './layout.ts';
import type { Model } from './model.ts';

export function carriageways(M: Model): Carriageways {
  const ways: Driveway[] = [];
  for (const st of M.L.streets) {
    const e = st.e;
    if (e.cls !== 'drive' || e.hidden) continue;
    const len = e.line.len, lanes = (n: number) => Math.min(e.hw, st.center + n * st.laneW);
    const full = st.minor || st.inLot, each = e.oneway ? lanes(st.nF / 2) : 0;
    const base = { minor: full, left: full ? e.hw : st.mid * -1 + (each || lanes(st.nB)), right: full ? e.hw : st.mid + (each || lanes(st.nF)) };
    const put = (points: XZ[], half: number) => ways.push({ ...base, points, half, deck: st.prof ? points.map(([x, z]) => M.L.deck(st, e.line.project(x, z)[0])) : undefined });
    put(e.line.p, e.hw);
    for (const k of [0, 1]) {
      const j = st.end[k].joinHw, T = taper(st, k);
      if (j === undefined || j < e.hw + 0.02 || T <= 0) continue;
      for (let i = 0; i < 3; i++) {
        const a = (T * i) / 3, b = (T * (i + 1)) / 3;
        put(k ? e.line.slice(len - b, len - a) : e.line.slice(a, b), j - ((j - e.hw) * i) / 3);
      }
    }
  }
  return { ways, junctions: M.L.junctions.flatMap((j) => (j.fills ? [j, ...j.fills] : [j])).filter((j) => j.ring.length > 2).map((j) => ({ ring: j.ring, deck: j.y, minor: j.arms.every((a) => a.st.minor || a.st.inLot) })) };
}
