import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { BODY } from '../climb/clear-b-body.ts';
import type { Well } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import { depth, lay, middle, pointOn, turns, type Half } from '../ewperf/inwalk-way.ts';
import type { Plan } from '../plan.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

const SAMPLE = 0.1, EVERY = 0.2, GRADE = 0.8;

export interface Over { o: XZ; u: XZ; len: number; end: number; half: number; y(t: number): number }

export function over(w: Well): Over | null {
  const pad = w.treads[0].r, door = w.exit.door, u = w.face;
  const straight = w.run > 0;
  const ax = Math.abs(door.n[0]) > Math.abs(door.n[1]) ? 0 : 1, s = Math.sign(door.n[ax]);
  const v: XZ = ax ? [0, s] : [s, 0];
  const c0 = ax ? pad.x0 : pad.z0, c1 = ax ? pad.x1 : pad.z1, half = (c1 - c0) / 2 - BODY - 0.05;
  if (half <= 0) return null;
  const c = Math.min(c1 - BODY - 0.1, Math.max(c0 + BODY + 0.1, door.at[1 - ax]));
  const o: XZ = ax ? [c, door.at[1]] : [door.at[0], c];
  const along = (x: number, z: number) => (x - o[0]) * v[0] + (z - o[1]) * v[1];
  const far = (r: typeof pad) => Math.max(along(r.x0, r.z0), along(r.x1, r.z1));
  if (!straight || u[0] !== v[0] || u[1] !== v[1]) {
    const len = Math.min(1.4, far(pad) - 0.4);
    return len < 0.6 ? null : { o, u: v, len, end: -w.drop, half: Math.min(c - c0, c1 - c) - BODY, y: () => -w.drop };
  }
  const first = far(pad), r0 = first - w.tread / 2, len = far(w.treads[w.treads.length - 1].r) + 0.45;
  return { o, u: v, len: Math.max(len, 1.2), end: 0, half: Math.min(c - c0, c1 - c) - BODY, y: (t) => -w.drop * (1 - Math.min(1, Math.max(0, (t - r0) / (w.n * w.tread)))) };
}

const world = (plan: Plan, O: Over) => {
  const [x, z] = plan.frame.toWorld(O.o[0], O.o[1]), [a, b] = plan.frame.toWorld(O.o[0] + O.u[0], O.o[1] + O.u[1]);
  return { x, z, nx: a - x, nz: b - z };
};

export function follow(d: Doorway, plan: Plan, w: Well, floor: number, body: Probe | undefined) {
  const O = over(w);
  if (!O || !d.fitted) return;
  const sill = floor - w.drop, W = world(plan, O), half = Math.max(0.05, Math.min(0.4, O.half));
  const g = d.way.guide;
  if (g) {
    const seam = Math.min(0.35, O.len - 0.1);
    const leg: Leg = { x: W.x, y: sill, z: W.z, nx: W.nx, nz: W.nz, len: O.len, lean: 0, endY: floor + O.end, seam, land: Math.min(O.len, seam + 0.25), half, keep: 0.2,
      floor: Array.from({ length: Math.ceil(O.len / STEP) + 1 }, (_, i) => floor + O.y(i * STEP)) };
    if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
    g.in = leg; d.way.b = onLeg(leg, O.len); d.way.in = O.len;
    d.in = { ...d.in, reach: O.len };
    return;
  }
  const was = d.way;
  const [ex, ez] = plan.frame.toWorld(O.o[0] + O.u[0] * O.len, O.o[1] + O.u[1] * O.len);
  const base: Half = { x: d.in.x, y: floor, z: d.in.z, nx: d.in.nx, nz: d.in.nz, reach: 1 };
  if (d.in.moved !== undefined) base.moved = d.in.moved;
  const reach = -depth(base, ex, ez), lean = (ez - base.z) * base.nx - (ex - base.x) * base.nz;
  const inn: Half = { ...base, reach, ...(Math.abs(lean) > 0.02 && { lean }) };
  const way = lay({ ...d.out, y: floor }, inn, d.half, floor);
  way.halfIn = half; way.half = Math.min(way.half, half); way.pace = Math.min(way.pace, 3.6);
  way.a.y = was.a.y; way.m.y = sill; way.b.y = floor + O.end;
  const inside = (t: number) => {
    if (t >= 0) return sill;
    const p = pointOn(way, t, middle(way, t));
    return floor + O.y((p.x - W.x) * W.nx + (p.z - W.z) * W.nz);
  };
  if (was.levels) {
    const n = Math.max(1, Math.ceil((way.in - 0.2) / EVERY));
    way.levels = { out: was.levels.out, in: { from: -way.in, y: Array.from({ length: n + 1 }, (_, i) => inside(-way.in + i * EVERY)) } };
  } else {
    const wall = Math.max(0, depth(inn, d.out.x, d.out.z)), from = -way.in - 0.3, n = Math.ceil((way.out + 0.3 - from) / SAMPLE) + 1, y = new Array<number>(n);
    let first = n;
    for (let i = 0; i < n; i++) { const t = from + i * SAMPLE; if (t > wall + 0.3) { first = i; break; } y[i] = inside(t); }
    first = Math.min(first, n - 2);
    const out = [sill];
    for (let i = first; i < n; i++) {
      const t = Math.min(way.out, from + i * SAMPLE), p = pointOn(way, t, middle(way, t)), prev = out[out.length - 1];
      const f = body?.floorAt(p.x, prev + 0.5, p.z, 1.2, GROUP.ground | GROUP.static)?.y;
      out.push(f === undefined || Math.abs(f - prev) > 0.45 ? prev : f);
    }
    for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] - GRADE * SAMPLE);
    for (let i = out.length - 2; i >= 0; i--) out[i] = Math.max(out[i], out[i + 1] - GRADE * SAMPLE);
    for (let i = first; i < n; i++) y[i] = out[i - first + 1];
    way.floor = { from, step: SAMPLE, y };
    way.a.y = y[n - 1];
    Object.assign(way, { open: true, mouth: 0.6, catch: 0.5, headroom: 0.4, assist: true });
  }
  d.in = { ...inn, y: floor + O.end };
  d.way = way; d.turn = turns(d.out, way);
}
