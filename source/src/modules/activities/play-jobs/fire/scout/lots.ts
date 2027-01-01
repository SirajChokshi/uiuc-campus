import type { Area, XZ } from '../../../../../core/data.ts';
import { inPolygon, isDrivable, wrapAngle, yawFromDir, type RoadHit } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { isCarRoad, type Sites } from '../../../sites.ts';
import { REACH } from '../api.ts';
import { openLine, shade } from './facade.ts';
import { liveOf, safely, thingsNear, touches, type Thing } from './ground.ts';
import { isStreet, junctionGap, segAt } from './streets.ts';
import { sidesOf } from './walls.ts';

export interface Bay { at: XZ; yaw: number }
interface Stall extends Bay { w: number; l: number }
export interface Row { bays: Bay[]; hit: RoadHit; score: number }

const PITCH = 2.9, DEPTH = 5.4;

function layOut(sites: Sites, a: Area, around: XZ, r: number): Stall[] {
  const out: Stall[] = [];
  const ways = sites.geo.roadsNear(around[0], around[1], r + 10, (q) => isDrivable(q) && !q.tunnel).map((h) => h.road);
  const free = (p: XZ, yaw: number) => {
    for (const [f, s] of [[0, 0], [2.4, 1.2], [2.4, -1.2], [-2.4, 1.2], [-2.4, -1.2]]) {
      const q = local(p, yaw, f, s);
      if (!inPolygon(a.polygon, q[0], q[1])) return false;
    }
    if (sites.geo.roadsNear(p[0], p[1], 14, (q) => isDrivable(q) && !q.tunnel).some((h) => h.dist < h.road.width / 2 + 2.3)) return false;
    return !out.some((o) => Math.abs(o.at[0] - p[0]) < 5 && Math.abs(o.at[1] - p[1]) < 5 && (dist(o.at, p) < PITCH - 0.2 || (Math.abs(wrapAngle(o.yaw - yaw)) > 0.3 && dist(o.at, p) < 5)));
  };
  const row = (A: XZ, B: XZ, off: number, step: XZ, into: XZ) => {
    const L = dist(A, B);
    if (L < PITCH * 2) return;
    const ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, n = Math.floor(L / PITCH), yaw = yawFromDir(into[0], into[1]);
    for (let i = 0; i < n; i++) {
      const s = (L - n * PITCH) / 2 + (i + 0.5) * PITCH, p: XZ = [A[0] + ux * s + step[0] * off, A[1] + uz * s + step[1] * off];
      if (dist(p, around) < r && free(p, yaw)) out.push({ at: p, yaw, w: PITCH, l: DEPTH });
    }
  };
  for (const w of ways) if (w.kind === 'service') for (let i = 1; i < w.points.length; i++) {
    const A = w.points[i - 1], B = w.points[i], L = dist(A, B);
    if (L < 8) continue;
    const nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L;
    for (const k of [1, -1]) row(A, B, w.width / 2 + DEPTH / 2, [nx * k, nz * k], [nx * k, nz * k]);
  }
  for (const s of sidesOf(a.polygon[0], 0.6).sort((p, q) => dist(q.a, q.b) - dist(p.a, p.b))) row(s.a, s.b, DEPTH / 2 + 0.4, [-s.out[0], -s.out[1]], s.out);
  return out;
}

function stallsNear(sites: Sites, a: Area, p: XZ, r: number): Stall[] {
  const W = liveOf(sites)?.world;
  if (W?.parkingStalls) {
    const got = safely(() => W.parkingStalls!(p[0], p[1], r), null);
    if (got) return got.filter((s) => s.areaId === a.id || inPolygon(a.polygon, s.x, s.z)).map((s) => ({ at: [s.x, s.z] as XZ, yaw: s.yaw, w: s.width, l: s.length }));
  }
  return layOut(sites, a, p, r);
}

function fronts(sites: Sites, a: Area, reach: number): RoadHit[] {
  const out: RoadHit[] = [];
  for (const s of sidesOf(a.polygon[0], 1)) {
    const L = dist(s.a, s.b);
    if (L < 8) continue;
    const n = Math.max(1, Math.min(6, Math.floor(L / 35)));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n, p: XZ = [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k];
      const h = sites.geo.nearestRoad(p[0], p[1], reach - 3, isStreet);
      if (!h || ((h.x - p[0]) * s.out[0] + (h.z - p[1]) * s.out[1]) < h.dist * 0.6) continue;
      if (out.some((o) => Math.hypot(o.x - h.x, o.z - h.z) < 20) || !segAt(sites, [h.x, h.z], 4)) continue;
      out.push({ ...h });
    }
  }
  return out.sort((p, q) => p.dist - q.dist).slice(0, 5);
}

function usable(sites: Sites, s: Stall, things: Thing[]) {
  if (touches(things, s.at, 1.3) || touches(things, local(s.at, s.yaw, 1.6), 1) || touches(things, local(s.at, s.yaw, -1.6), 1)) return false;
  if (sites.blocked(s.at, 1.2)) return false;
  return !sites.geo.roadsNear(s.at[0], s.at[1], 16, (q) => isCarRoad(q) && q.kind !== 'service').some((h) => h.dist < h.road.width / 2 + 2);
}

export function rowIn(sites: Sites, a: Area, n: number, ok: (p: XZ) => boolean = () => true): Row | null {
  const reach = sites.data.manifest.fixture ? 40 : REACH + 2;
  let best: Row | null = null;
  for (const f of fronts(sites, a, reach)) {
    const c: XZ = [f.x, f.z], stalls = stallsNear(sites, a, c, reach + n * 2).filter((s) => s.w >= 2.3);
    if (stalls.length < n) continue;
    const things = thingsNear(sites, c, reach + n * 2 + 4), trees = things.filter((t) => t.crown);
    const good = new Map<Stall, boolean>();
    const fine = (s: Stall) => { let g = good.get(s); if (g === undefined) good.set(s, (g = usable(sites, s, things))); return g; };
    stalls.sort((p, q) => dist(p.at, c) - dist(q.at, c));
    const done = new Set<Stall>();
    for (const s of stalls) {
      if (done.has(s) || dist(s.at, c) > reach) continue;
      const rx = Math.cos(s.yaw), rz = -Math.sin(s.yaw);
      const line = stalls.map((o) => ({ o, u: (o.at[0] - s.at[0]) * rx + (o.at[1] - s.at[1]) * rz, v: (o.at[0] - s.at[0]) * rz - (o.at[1] - s.at[1]) * rx }))
        .filter((q) => Math.abs(q.v) < 0.8 && Math.abs(wrapAngle(q.o.yaw - s.yaw)) < 0.15).sort((p, q) => p.u - q.u);
      for (const q of line) done.add(q.o);
      let run: Stall[] = [];
      const flush = () => {
        for (let i = 0; i + n <= run.length; i++) {
          const bays = run.slice(i, i + n), mid: XZ = [(bays[0].at[0] + bays[n - 1].at[0]) / 2, (bays[0].at[1] + bays[n - 1].at[1]) / 2];
          const h = sites.geo.nearestRoad(mid[0], mid[1], reach, isStreet);
          if (!h) continue;
          const at: XZ = [h.x, h.z], far = Math.max(dist(at, bays[0].at), dist(at, bays[n - 1].at));
          if (far > reach + 3) continue;
          const gap = junctionGap(sites, at, 22);
          const across = Math.abs(h.dx * rx + h.dz * rz);
          const hidden = (shade(trees, bays[0].at, at) + shade(trees, mid, at) + shade(trees, bays[n - 1].at, at)) / 3;
          const score = far + (1 - across) * 5 + (22 - gap) * 0.8 + hidden * 18;
          if (best && score >= best.score) continue;
          if (!segAt(sites, at, 4) || !openLine(sites, mid, at) || !ok(at)) continue;
          best = { bays: bays.map((b) => ({ at: b.at, yaw: b.yaw })), hit: h, score };
        }
        run = [];
      };
      for (const { o } of line) {
        if (!fine(o)) { flush(); continue; }
        if (run.length && dist(run[run.length - 1].at, o.at) > o.w + 0.8) flush();
        run.push(o);
      }
      flush();
    }
    if (best && (best as Row).score < 18) break;
  }
  return best;
}
