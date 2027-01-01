import { GROUP } from '../../../core/physics.ts';
import { levelAt, wellOf } from '../climb/sidegrade-well.ts';
import type { Doorway, Probe } from '../ewperf/inwalk-door.ts';
import { depth, lay, middle, pointOn, turns, type Half } from '../ewperf/inwalk-way.ts';
import type { Plan } from '../plan.ts';
import type { Mine } from './walkin-rest-slant2-fit.ts';
import { MOST_TURN, STEP, onLeg, turnOf, type Leg } from './walkin-fit-way.ts';

const ease = (y: number[], d: number) => {
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] - d);
  for (let i = y.length - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - d);
  return y;
};

export function cross(d: Doorway, plan: Plan, y: number, body: Probe | undefined) {
  const w = wellOf(plan, d.exit) as Mine | undefined, c = w?.cross;
  if (!w || !c) return;
  const sill = y - w.drop, end = c.through ? y : sill;
  const under = (x: number, z: number) => { if (!c.through) return sill; const [px, pz] = plan.frame.toLocal(x, z); return y + levelAt(plan, px, pz); };
  const g = d.way.guide;
  if (g) {
    const [ax, az] = w.exit.door.at, [ix, iz] = w.exit.door.n, [x, z] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax + ix, az + iz);
    const seam = Math.min(0.35, c.reach - 0.1);
    const leg: Leg = { x, y: sill, z, nx: ox - x, nz: oz - z, len: c.reach, lean: c.lean, endY: end, seam, land: Math.min(c.reach, seam + 0.25), half: Math.max(0.05, Math.min(0.4, c.half)), keep: 0.2 };
    if (Math.abs(turnOf(g.out, leg)) > MOST_TURN) return;
    const m = Math.ceil(c.reach / STEP);
    leg.floor = ease(Array.from({ length: m + 1 }, (_, i) => { const p = onLeg(leg, i * STEP); return i ? under(p.x, p.z) : sill; }), 0.8 * STEP);
    g.in = leg; d.way.b = onLeg(leg, c.reach); d.way.in = c.reach; d.in = { ...d.in, reach: c.reach };
    return;
  }
  if (Math.abs(d.out.y - sill) > 0.25) return;
  const was = d.way, inn: Half = { ...d.in, y, reach: c.reach };
  if (c.lean) inn.lean = c.lean; else delete inn.lean;
  const way = lay({ ...d.out, y }, inn, d.half, y);
  way.halfIn = Math.max(0.05, Math.min(way.halfIn, c.half)); way.half = Math.min(way.half, way.halfIn); way.pace = Math.min(way.pace, 3.6);
  way.a.y = was.a.y; way.m.y = sill; way.b.y = end;
  const at = (t: number) => { if (t > -0.05) return sill; const p = pointOn(way, t, middle(way, t)); return under(p.x, p.z); };
  if (was.levels) {
    const n = Math.max(1, Math.ceil((way.in - 0.2) / 0.2));
    way.levels = { out: was.levels.out, in: { from: -way.in, y: ease(Array.from({ length: n + 1 }, (_, i) => (i ? at(-way.in + i * 0.2) : end)), 0.16) } };
  } else {
    const wall = Math.max(0, depth(inn, d.out.x, d.out.z)), from = -way.in - 0.3, n = Math.ceil((way.out + 0.3 - from) / 0.1) + 1, ys = new Array<number>(n);
    let i = 0;
    for (; i < n && from + i * 0.1 <= wall + 0.3; i++) ys[i] = from + i * 0.1 < -way.in ? end : at(from + i * 0.1);
    let last = sill;
    for (; i < n; i++) {
      const t = Math.min(way.out, from + i * 0.1), p = pointOn(way, t, middle(way, t)), f = body?.floorAt(p.x, last + 0.5, p.z, 1.2, GROUP.ground | GROUP.static)?.y;
      ys[i] = last = f === undefined || Math.abs(f - last) > 0.45 ? last : f;
    }
    ease(ys, 0.08);
    way.floor = { from, step: 0.1, y: ys };
    way.a.y = ys[n - 1];
    Object.assign(way, { open: true, mouth: 0.6, catch: 0.5, headroom: 0.4, assist: true });
  }
  d.in = { ...inn, y: end };
  d.way = way; d.turn = turns(d.out, way);
}
