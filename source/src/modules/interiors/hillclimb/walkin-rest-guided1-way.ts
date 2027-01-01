
import type { XZ } from '../../../core/data.ts';
import { BODY, Shell } from '../climb/clear-b-body.ts';
import { levelAt, wellOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Staged } from '../ewperf/inwalk-hold.ts';
import { slopeAt } from '../ewperf/raised-steps-way.ts';
import { clamp, rCenter, type Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { Around } from './walkin-fit-inside.ts';
import { STEP, onLeg, type Leg } from './walkin-fit-way.ts';

const SEAM = 0.35, PAST = 0.25;

export function clearRun(A: Around, plan: Plan, o: XZ, u: XZ, from: number, most: number) {
  let r = from;
  for (; r < most; r += 0.05) {
    const x = o[0] + u[0] * (r + 0.05), z = o[1] + u[1] * (r + 0.05), k = plan.roomAt(x, z);
    if (k < 0 || plan.rooms[k].kind === 'stairs' || plan.rooms[k].kind === 'elevator' || A.room(x, z, BODY) < BODY - 0.02) return r;
  }
  return most;
}

export function stretchOver(w: Well) {
  const [ax, az] = w.exit.door.at, [ix, iz] = w.exit.door.n;
  const along = (x: number, z: number) => (x - ax) * ix + (z - az) * iz, side = (x: number, z: number) => -(x - ax) * iz + (z - az) * ix;
  const span = (r: Rect) => { const a = side(r.x0, r.z0), b = side(r.x1, r.z1); return [Math.min(a, b), Math.max(a, b)]; };
  const deep = (r: Rect) => Math.max(along(r.x0, r.z0), along(r.x1, r.z1));
  const pad = w.treads[0].r, through = !!w.run, rs = through ? w.treads.map((t) => span(t.r)) : [span(pad)];
  const s0 = Math.max(...rs.map((q) => q[0])), s1 = Math.min(...rs.map((q) => q[1])), m = (s1 - s0) / 2;
  const off = clamp(0, Math.min(m, s0 + BODY + 0.1), Math.max(m, s1 - BODY - 0.1)), c = rCenter(pad);
  const len = through ? Math.max(w.run + 0.45, 1.2) : clamp(deep(pad) - 0.4, Math.min(0.6, deep(pad) - 0.25), Math.max(1.2, Math.min(along(c[0], c[1]), 2)));
  return { off, len, half: (s1 - s0) / 2 - Math.abs(off - m) - BODY, through };
}

export function overSteps(d: Doorway, st: Pick<Staged, 'plan' | 'y' | 'stairs'>) {
  const g = d.way.guide, { plan, y } = st, w = g && wellOf(plan, d.exit);
  if (!g || !w) return;
  const [ax, az] = w.exit.door.at, [ix, iz] = w.exit.door.n, A = new Around(plan, new Shell(plan), st.stairs ?? [], w.exit.door.at);
  const S = stretchOver(w), had = g.in.floor ? g.in : null;
  const o: XZ = had ? plan.frame.toLocal(had.x, had.z) : [ax - iz * S.off, az + ix * S.off], want = had ? had.len : S.len;
  const len = clearRun(A, plan, o, [ix, iz], Math.min(want, 0.5), want);
  if (had && len >= want - 1e-6) return;
  const [x, z] = plan.frame.toWorld(o[0], o[1]), [ox, oz] = plan.frame.toWorld(o[0] + ix, o[1] + iz);
  const sill = y - w.drop, seam = Math.max(0.2, Math.min(SEAM, len - 0.3));
  const at = (r: number) => (S.through ? y + slopeAt(w, r) : y + levelAt(plan, o[0] + ix * clamp(r, 0.05, len), o[1] + iz * clamp(r, 0.05, len)));
  const leg: Leg = { x, y: sill, z, nx: ox - x, nz: oz - z, len, lean: 0, endY: at(len), seam, land: Math.min(len, seam + PAST),
    half: had ? had.half : clamp(S.half, 0.05, 0.4), keep: 0.2, floor: Array.from({ length: Math.ceil(len / STEP) + 1 }, (_, i) => at(i * STEP)) };
  g.in = leg;
  d.way.b = onLeg(leg, len); d.way.in = len;
  d.in = { ...d.in, reach: len };
}
