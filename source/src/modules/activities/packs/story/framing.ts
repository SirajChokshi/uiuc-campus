import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { isCarRoad } from '../../sites.ts';
import type { Stop } from './atlas.ts';
import { pos } from './driver.ts';
import { attempt } from './hooks.ts';
import { clamp, segDist } from './rules.ts';
import type { Stage } from './stage.ts';

const SOLID = GROUP.static | GROUP.prop;

const rel = (c: XZ, fx: number, fz: number, f: number, r: number): XZ => [c[0] + fx * f - fz * r, c[1] + fz * f + fx * r];
export const rightOf = (c: XZ, fx: number, fz: number, p: XZ) => (p[0] - c[0]) * -fz + (p[1] - c[1]) * fx;

export const waitingSpot = (s: Stop, [dx, dz]: XZ, d: number, side = 1, out = 2.5): XZ => rel(s.center, dx, dz, d, side * (s.width / 2 + out));

function sightline(ctx: Ctx, a: V3, b: V3, mask: number = SOLID) {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, d = Math.hypot(x, y, z);
  return d < 0.3 || !attempt(() => ctx.physics.raycast(a, { x: x / d, y: y / d, z: z / d }, d - 0.2, mask));
}

const LOW = new Set(['manhole', 'crossing', 'power_line', 'parking_entrance', 'hydrant', 'bollard', 'mural']);
function furniture(st: Stage, c: XZ, r = 35): XZ[] {
  return (st.s.sites.data.props ?? []).filter((q) => q.at && Math.abs(q.at[0] - c[0]) < r && Math.abs(q.at[1] - c[1]) < r && !LOW.has(q.kind)).map((q) => q.at);
}
const cluttered = (things: XZ[], eye: XZ, p: XZ) => things.some((t) => segDist(t, eye, p) < 0.7 + 0.5 * (1 - clamp(dist(eye, t) / (dist(eye, p) || 1), 0, 1)));

export function doorShot(st: Stage, v: Vehicle, side: number, subject: () => XZ) {
  const S = st.s.sites, [fx, fz] = yawForward(v.yaw), c = pos(v), door = rel(c, fx, fz, -0.6, side * (v.size.x / 2 + 0.9));
  const g = (p: XZ, h: number) => st.s.ground(p, h), things = furniture(st, c);
  let seen = door;
  const where = (): XZ => { const q = subject(); if (dist(q, c) > v.size.x / 2) seen = rightOf(c, fx, fz, q) * side > 0 && dist(q, door) < 18 ? q : door; return seen; };
  const start = where(), mid: XZ = [(door[0] + start[0]) / 2, (door[1] + start[1]) / 2];
  const along = (start[0] - door[0]) * fx + (start[1] - door[1]) * fz, way = along < -4 ? -1 : 1, room = clamp(dist(start, door) * 0.35, 0, 3);
  let pick: XZ | null = null, low = Infinity;
  const base: XZ = [(door[0] + mid[0]) / 2, (door[1] + mid[1]) / 2];
  [[5.5, 3.4], [6.5, 2.6], [4.5, 5], [3.5, 6.5], [7.5, 4.5], [-5.5, 3.6], [-4.5, 5.5], [8, 2], [0.5, 7]].forEach(([f, r], i) => {
    let cost = i * 0.5;
    if (cost >= low) return;
    const eye = rel(base, fx, fz, way * f, side * (r + room * 0.6));
    if (S.solidAt(eye[0], eye[1]) || S.fenced(eye, door) || st.ctx.services.vehicles.near(eye[0], eye[1], 2.4).some((o) => o !== v)) return;
    if (!sightline(st.ctx, g(eye, 1.8), g(door, 1.2), GROUP.static)) return;
    const d = dist(eye, mid), ux = (mid[0] - eye[0]) / d, uz = (mid[1] - eye[1]) / d;
    for (const t of things) { const near = (t[0] - eye[0]) * ux + (t[1] - eye[1]) * uz; if (near > -0.5 && near < d && Math.abs(rightOf(eye, ux, uz, t)) < 0.8 + near * 0.6) cost += 6; }
    for (const q of [door, start]) { if (cluttered(things, eye, q)) cost += 6; if (!sightline(st.ctx, g(eye, 1.8), g(q, 1.2))) cost += 10; }
    if (cost < low) { low = cost; pick = eye; }
  });
  if (!pick) return false;
  const from = g(pick, 1.8);
  return st.shoot({ from, fov: 52 + room * 2, at: () => { const q = where(); return g([(door[0] + q[0]) / 2, (door[1] + q[1]) / 2], 1.05); } }, 0.7);
}

export interface Gathering { mid: XZ; eye: XZ; spots: XZ[];   back: XZ }

export function gathering(st: Stage, v: Vehicle, n: number, host?: XZ): Gathering {
  const S = st.s.sites, geo = st.ctx.geo, cars = st.ctx.services.vehicles, [cx, cz] = yawForward(v.yaw), c = pos(v);
  const hit = geo.nearestRoad(c[0], c[1], 20, (r) => isCarRoad(r) && r.kind !== 'service') ?? geo.nearestRoad(c[0], c[1], 20, isCarRoad);
  const [fx, fz] = hit ? (hit.dx * cx + hit.dz * cz < 0 ? [-hit.dx, -hit.dz] : [hit.dx, hit.dz]) : [cx, cz];
  const foot: XZ = hit ? [hit.x, hit.z] : c, edge = hit ? hit.road.width / 2 : 2.5;
  const [ex, ez] = [v.size.x / 2, v.size.z / 2], body = [-0.7, -0.35, 0, 0.35, 0.7].map((k) => rel(c, cx, cz, k * ez, 0));
  const hides = (eye: XZ, p: XZ) => body.some((b) => segDist(b, eye, p) < ex + 0.3);
  const others = cars.near(c[0], c[1], 40).filter((o) => o !== v).map((o) => ({ at: pos(o), r: (o.size?.x ?? 2) / 2 + 1 }));
  const blockedBy = (eye: XZ, p: XZ) => others.some((o) => segDist(o.at, eye, p) < o.r), things = furniture(st, c, 45);
  const free = (p: XZ) => !S.blocked(p, 0.5) && !things.some((t) => dist(t, p) < 1.1) && !S.onRoadway(p) && ![[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]].some(([x, z]) => S.onRoadway([p[0] + x, p[1] + z]));
  const gap = 1.3, rows = n > 3 ? 2 : 1, front = Math.ceil(n / rows);
  const door = rel(c, cx, cz, 0, ex + 0.8), hostSide = host ? Math.sign(rightOf(foot, fx, fz, host)) : 0;
  const cost = (side: number) => dist(door, rel(foot, fx, fz, 0, side * (edge + 3))) - (side === hostSide ? 2 : 0);
  let spare: Gathering | null = null, tries = 0;
  const g = (p: XZ, h: number) => st.s.ground(p, h), reach = 4.6 + front * 0.55;
  for (const side of [1, -1].sort((a, b) => cost(a) - cost(b))) for (const d of [3, 5.5, 0.5, 8.5, -3, -6]) for (const out of [3.4, 4.6, 6.5, 9]) {
    const mid = rel(foot, fx, fz, d, side * (Math.max(edge, side * rightOf(foot, fx, fz, c) + 1.2) + out));
    if (!free(mid) || S.blocked(mid, 1) || S.fenced(door, mid)) continue;
    for (const [f, r] of [[1, 0.3], [1, 0.05], [1, 0.7], [-1, 0.3], [-1, 0.7], [1, -0.25], [0.5, -1]]) {
      const l = Math.hypot(f, r), ux = (fx * f - fz * r * side) / l, uz = (fz * f + fx * r * side) / l;
      const eye = rel(mid, ux, uz, reach, 0);
      if (S.blocked(eye) || !S.clearLine(eye, mid) || hides(eye, mid) || blockedBy(eye, mid) || dist(eye, c) < ez + 1 || cars.near(eye[0], eye[1], 2.6).length) continue;
      const spots = Array.from({ length: n }, (_, i): XZ => {
        const row = i < front ? 0 : 1, per = row ? n - front : front, o = ((row ? i - front : i) - (per - 1) / 2) * gap + row * 0.6;
        return rel(mid, ux, uz, Math.abs(o) * 0.25 - row * 1.2, o);
      });
      if (!spots.every((q) => free(q) && !hides(eye, q) && !blockedBy(eye, q) && S.clearLine(mid, q)) || S.fenced(mid, eye)) continue;
      const back = [[-2.4, 1.2], [-2.4, -1.2], [-3, 0], [-1, -3.2], [-1, 3.2]].map(([a, b]) => rel(mid, ux, uz, a, b)).find(free) ?? S.open(rel(mid, ux, uz, -3, 0), 8, 0.8);
      const got = { mid, eye, spots, back };
      if (!cluttered(things, eye, mid) && spots.every((q) => !cluttered(things, eye, q) && sightline(st.ctx, g(eye, 1.6), g(q, 1.2)))) return got;
      spare ??= got;
      if (++tries >= 40) return spare;
    }
  }
  if (spare) return spare;
  const mid = S.open(rel(c, cx, cz, 1, 6), 40, 1), l = dist(c, mid) || 1, ux = (c[0] - mid[0]) / l, uz = (c[1] - mid[1]) / l;
  return { mid, eye: rel(mid, ux, uz, clamp(l - 3, 3, 6), 1.5), spots: Array.from({ length: n }, (_, i) => (i ? S.nearby(mid, 1.4, 3, i * 1.7) : mid)), back: S.nearby(mid, 2.5, 3.5, 4) };
}

export function gatherShot(st: Stage, { mid, eye }: Gathering) {
  let t = 0;
  const from = st.s.ground(eye, 1.65), at = st.s.ground(mid, 1.15);
  return st.shoot({ from, at: () => at, fov: 50 }, 1.2, (dt) => { const k = (dt / 60) * clamp(1.2 - (t += dt) / 10, 0, 1); from.x += (at.x - from.x) * k; from.z += (at.z - from.z) * k; });
}
