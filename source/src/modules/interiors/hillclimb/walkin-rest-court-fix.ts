
import type { XZ } from '../../../core/data.ts';
import { wellOf } from '../climb/sidegrade-well.ts';
import { groundOf, sillsOf } from '../ewperf/cause-seat.ts';
import { groundFloor, type Cut, type Door, type Plan } from '../plan.ts';
import type { RestFix } from './walkin-rest.ts';
import { addCourtFloor, COURTS, isCourtFloor, STOREY, type Court } from './walkin-rest-court-floor.ts';

const SILL = 0.8, HEAD = 0.3;

export function glaze(c: Court, plan: Plan) {
  for (const [x, width, id] of c.windows) {
    const r = plan.rooms.find((q) => q.src.id === id);
    if (!r) continue;
    const [px, pz] = plan.frame.toLocal(x, c.wall);
    for (const w of r.walls) {
      if ((w.left < 0) === (w.right < 0)) continue;
      const t = (px - w.a[0]) * w.dx + (pz - w.a[1]) * w.dz, off = Math.abs((pz - w.a[1]) * w.dx - (px - w.a[0]) * w.dz);
      const t0 = t - width / 2, t1 = t + width / 2;
      if (off > 0.5 || t0 < 0.3 || t1 > w.len - 0.3 || w.cuts.some((k) => k.t0 < t1 + 0.3 && k.t1 > t0 - 0.3)) continue;
      const sg = w.left >= 0 ? 1 : -1, cut: Cut = { t0, t1, y0: SILL, y1: r.h - HEAD, kind: 'window' };
      const at: XZ = [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
      const d: Door = { at, n: [-w.dz * sg, w.dx * sg], w: width, h: cut.y1 - cut.y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
      w.cuts.push(cut); plan.windows.push(d); r.windows.push(d);
      break;
    }
  }
}

const fix: RestFix = {
  only: Object.keys(COURTS),
  ready({ ctx, host, b, L, generated, base }) {
    const c = COURTS[b.id], doors = sillsOf(L);
    if (c && doors && !generated && L.floors?.length && !host.editors?.has(b.id)) addCourtFloor(c, L, doors, base, groundOf(ctx));
  },
  plan({ R, f, plan }) {
    const c = COURTS[R.b.id];
    if (c && isCourtFloor(c, f)) glaze(c, plan);
  },
  paired({ R, f, st }, doors) {
    const c = COURTS[R.b.id];
    if (!c || f !== groundFloor(R.L)) return;
    const deep = (d: (typeof doors)[number]) => st.y - d.out.y > STOREY && !wellOf(st.plan, d.exit) && c.doors.some((p) => Math.hypot(p[0] - d.door.at[0], p[1] - d.door.at[1]) < 1);
    return doors.some(deep) ? doors.filter((d) => !deep(d)) : undefined;
  },
};
export default fix;
