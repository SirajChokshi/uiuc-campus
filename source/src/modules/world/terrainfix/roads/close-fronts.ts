
import type { Front } from '../../fronts.ts';
import { CURB_W, hwAt } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { Grid } from '../../util.ts';

const CLOSE = 3;
const KINDS = /^(commercial|office|hotel)$/;

export const CLOSE_FRONT = 'close:';

export function withCloseFronts(M: Model, fronts: Front[] = []): Front[] {
  if (!fronts.length) return fronts;
  const have = new Grid<Front>(16);
  for (const f of fronts) have.add(f, f.at[0], f.at[1]);
  const more: Front[] = [];
  for (const b of M.input.buildings) {
    if (!b?.entrances?.length || b.landmark || !KINDS.test(b.kind)) continue;
    for (const e of b.entrances) {
      if (!e?.at || !Number.isFinite(e.yaw) || e.kind === 'garage' || e.kind === 'service') continue;
      const [x, z] = e.at, fx = -Math.sin(e.yaw!), fz = -Math.cos(e.yaw!);
      const h = M.g.near(x, z, 16, (q) => q.cls === 'drive' && q.rank > 1 && !q.hidden && !q.bridge && !M.L.streets[q.i].prof)[0];
      if (!h) continue;
      const st = M.L.streets[h.e.i], sg = h.off > 0 ? 1 : -1, sd = st.side[sg > 0 ? 1 : 0];
      if (!sd.curb || sd.walk || sd.verge) continue;
      const gap = h.d - hwAt(st, h.s) - CURB_W, facing = (h.dz * fx - h.dx * fz) * sg;
      if (gap < -0.5 || gap > CLOSE || facing < 0.7) continue;
      if (have.some(x, z, 12, (f) => f.b === b.id && !f.soft && Math.hypot(f.at[0] - x, f.at[1] - z) < 12)) continue;
      more.push({ id: `${CLOSE_FRONT}${b.id}:${more.length}`, b: b.id, at: [x, z], yaw: e.yaw!, w: 0, whole: true, soft: false, look: 'concrete' });
      break;
    }
  }
  return more.length ? [...fronts, ...more] : fronts;
}
