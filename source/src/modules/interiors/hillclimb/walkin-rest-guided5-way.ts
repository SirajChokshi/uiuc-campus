
import type { XZ } from '../../../core/data.ts';
import { BODY, Shell } from '../climb/clear-b-body.ts';
import { guarded, levelAt, wellAt, wellsOf, type Well } from '../climb/sidegrade-well.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { Stair } from '../furnish.ts';
import { clamp, type Rect } from '../geom.ts';
import type { Plan } from '../plan.ts';
import { Around } from './walkin-fit-inside.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

const SEAM = 0.35, PAST = 0.25;
const ONWARD = 0.3;

const span = (r: Rect, u: XZ): [number, number] => {
  const a = r.x0 * u[0] + r.z0 * u[1], b = r.x1 * u[0] + r.z1 * u[1];
  return [Math.min(a, b), Math.max(a, b)];
};
const dot = (p: XZ, u: XZ) => p[0] * u[0] + p[1] * u[1];

export class Ground {
  readonly A: Around;
  private plan: Plan;
  constructor(plan: Plan, w: Well, stairs: readonly Stair[] = []) {
    this.plan = plan;
    this.A = new Around(plan, new Shell(plan), stairs, w.exit.door.at);
  }
  room(x: number, z: number) {
    let m = this.A.room(x, z, 1);
    for (const w of wellsOf(this.plan)) {
      if (!guarded(w) || !wellAt(this.plan, x, z, 0.6)) continue;
      for (const e of w.rims) {
        if (e.walled || e.head || e.door) continue;
        const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = dx * dx + dz * dz || 1, t = clamp(((x - e.a[0]) * dx + (z - e.a[1]) * dz) / l, 0, 1);
        m = Math.min(m, Math.hypot(x - e.a[0] - dx * t, z - e.a[1] - dz * t) - 0.05);
      }
    }
    return m;
  }
  run(o: XZ, u: XZ, from: number, most: number) {
    let t = from;
    while (t < most) {
      const x = o[0] + u[0] * (t + 0.05), z = o[1] + u[1] * (t + 0.05);
      if (this.plan.roomAt(x, z) < 0 || this.room(x, z) < BODY) break;
      t += 0.05;
    }
    return t;
  }
}

function profile(plan: Plan, o: XZ, u: XZ, len: number) {
  const n = Math.ceil(len / STEP) + 1, y: number[] = [];
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (const k of [-0.15, -0.075, 0, 0.075, 0.15]) { const t = Math.max(0.05, i * STEP + k); s += levelAt(plan, o[0] + u[0] * t, o[1] + u[1] * t); }
    y.push(s / 5);
  }
  y[0] = levelAt(plan, o[0] + u[0] * 0.05, o[1] + u[1] * 0.05);
  y[n - 1] = levelAt(plan, o[0] + u[0] * len, o[1] + u[1] * len);
  return y;
}

interface Try { o: XZ; u: XZ; len: number; half: number;   cramped?: boolean }

function tries(G: Ground, w: Well): Try[] {
  const door = w.exit.door, n = door.n, pad = w.treads[0].r, out: Try[] = [], late: Try[] = [];
  const across: XZ = [-n[1], n[0]];
  const p1 = span(pad, n)[1], [c0, c1] = span(pad, across), at = dot(door.at, n);
  const o = (c: number): XZ => [n[0] * at + across[0] * c, n[1] * at + across[1] * c];
  const mid = clamp(dot(door.at, across), c0 + Math.min(0.4, (c1 - c0) / 2), c1 - Math.min(0.4, (c1 - c0) / 2));
  const next: Well['treads'][number] | undefined = w.treads[1];
  const last = w.treads[w.treads.length - 1];
  const past = (b: XZ, v: XZ, end: number, half: number, into: Try[]) => {
    const want = Math.max(end + 0.45, 1.0), got = G.run(b, v, 0.35, Math.max(want, end + 0.3) + ONWARD);
    if (got >= end + 0.3 + ONWARD - 0.06 && got >= 0.9) into.push({ o: b, u: v, len: Math.min(want, got - 0.1), half });
  };

  const straight = w.run > 0;
  if (straight) {
    const fl = next ? span(next.r, across) : [c0, c1];
    const c = clamp(mid, fl[0] + 0.35, Math.max(fl[0] + 0.35, fl[1] - 0.35));
    past(o(c), n, span(last.r, n)[1] - at, Math.min(c - fl[0], fl[1] - c) - BODY, out);
    if (out.length) return out;
  }
  const ways: XZ[] = [next ? next.up : last.up];
  if (!guarded(w)) for (const v of [across, [-across[0], -across[1]] as XZ]) if (!ways.some((q) => dot(q, v) > 0.9)) ways.push(v);
  for (const v of ways) {
    if (straight && dot(v, n) > 0.9) continue;
    const side: XZ = [-v[1], v[0]], [q0, q1] = span(pad, v), inline = !!next && dot(next.up, v) > 0.9;
    const [e0, e1] = span(inline ? next.r : pad, side), c = (e0 + e1) / 2;
    const start = Math.max(q0, Math.min(q1 - 0.9, dot(door.at, v) - 0.5)), half = (e1 - e0) / 2 - BODY;
    const b: XZ = [v[0] * start + side[0] * c, v[1] * start + side[1] * c];
    let end = q1 - start;
    if (inline) {
      let k = 1;
      while (k < w.treads.length && dot(w.treads[k].up, v) > 0.9) k++;
      end = span(w.treads[k - 1].r, v)[1] - start;
      if (k < w.treads.length) {
        const r = G.run(b, v, 0.35, end - BODY - 0.05);
        if (r >= 0.65) late.push({ o: b, u: v, len: r, half, cramped: true });
        continue;
      }
    }
    past(b, v, end, half, out);
  }
  const s = o(mid), got = G.run(s, n, 0.35, Math.min(p1 - at - BODY - 0.05, 1.8));
  if (got >= 0.6 + ONWARD) late.unshift({ o: s, u: n, len: got - ONWARD, half: Math.min(mid - c0, c1 - mid) - BODY, cramped: true });
  return [...out, ...late];
}

const world = (plan: Plan, u: XZ): XZ => [u[0] * plan.frame.c + u[1] * plan.frame.s, -u[0] * plan.frame.s + u[1] * plan.frame.c];

export function walkable(plan: Plan, w: Well, stairs: readonly Stair[] = [], nx?: number, nz?: number) {
  let best = 0;
  for (const t of tries(new Ground(plan, w, stairs), w)) {
    if (nx !== undefined && nz !== undefined) {
      const [ux, uz] = world(plan, t.u);
      if (Math.acos(clamp(ux * nx + uz * nz, -1, 1)) > MOST_TURN - 0.1) continue;
    }
    best = Math.max(best, t.cramped ? 1 : 2);
  }
  return best;
}

export function overWell(d: Doorway, plan: Plan, w: Well, y: number, stairs: readonly Stair[] = []) {
  const g = d.way.guide;
  if (!g) return false;
  for (const t of tries(new Ground(plan, w, stairs), w)) {
    const [x, z] = plan.frame.toWorld(t.o[0], t.o[1]), [ux, uz] = world(plan, t.u);
    const floor = profile(plan, t.o, t.u, t.len).map((v) => y + v), seam = Math.min(SEAM, t.len - 0.2);
    const leg: Leg = { x, y: floor[0], z, nx: ux, nz: uz, len: t.len, lean: 0, endY: floor[floor.length - 1], seam, land: Math.min(t.len, seam + PAST), half: clamp(t.half, 0.05, 0.35), keep: 0.1, floor };
    if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) continue;
    g.in = leg;
    d.way.b = onLeg(leg, t.len); d.way.in = t.len;
    d.in = { ...d.in, reach: t.len };
    return true;
  }
  return false;
}
