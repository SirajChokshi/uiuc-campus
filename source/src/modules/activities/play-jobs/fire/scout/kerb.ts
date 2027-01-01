import type { XZ } from '../../../../../core/data.ts';
import { isDrivable, yawFromDir, type RoadHit } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { local, type Stop } from '../../../packs/jobs/roads.ts';
import type { Sites } from '../../../sites.ts';
import { handy, TAP_REACH, tapOffsets } from '../hard-fire-scout/tap.ts';
import { groundOf, liveOf, nearStop, safely, thingsNear, touches, type Thing } from './ground.ts';
import type { Bay } from './lots.ts';
import { alongStreet, isStreet, junctionGap, segAt, stopOn } from './streets.ts';

const GAP = 6.4, ENGINE = 1.25;

const cut = (sites: Sites, p: XZ, r = 2.5) => sites.geo.roadsNear(p[0], p[1], 8, (q) => (q.kind === 'service' || q.kind === 'rail' || q.kind === 'busway') && !q.tunnel).some((h) => h.dist < h.road.width / 2 + r);
const crossing = (sites: Sites, p: XZ, r: number) => groundOf(sites).crossings.query(p[0], p[1], r).some((c) => dist(c, p) < r);

export interface Kerb { stop: Stop; bays: Bay[] }

export function kerbAt(sites: Sites, h: RoadHit, via: XZ, n: number, lax = false): Kerb | null {
  const w = h.road.width, half = w / 2;
  if (w < (lax ? 6.4 : 7.5) || (!lax && h.road.kind === 'primary')) return null;
  const stop = stopOn(sites, h, via), fwd = Math.cos(stop.yaw - yawFromDir(h.dx, h.dz)) > 0 ? 1 : -1;
  const edge = half - 1.15;
  const roomy = edge - 1 - ENGINE >= 0.8, lead = roomy ? -1 : 8.5;
  const tail = lead + (n - 1) * GAP;
  if (tail > 26) return null;
  const side = fwd > 0 ? 'right' : 'left';
  const tags = h.road.tags ?? {}, parks = tags[`parking:${side}`];
  if (!lax && (parks === 'no' || (!parks && /lane|track/.test(tags[`cycleway:${side}`] ?? '')))) return null;
  const clearJ = lax ? 12 : 20;
  if (junctionGap(sites, stop.center, clearJ + 6) < clearJ) return null;
  const bays: Bay[] = [];
  for (let k = -1; k < n; k++) {
    const u = k < 0 ? -6 : lead + k * GAP, q = alongStreet(sites, h, u * fwd);
    if (!q || Math.abs(q.dx * h.dx + q.dz * h.dz) < 0.97 || Math.abs(q.road.width - w) > 1.5) return null;
    const c: XZ = [q.x, q.z];
    if (junctionGap(sites, c, clearJ) < clearJ - 4) return null;
    if (k < 0) continue;
    const at = local(c, stop.yaw, 0, q.road.width / 2 - 1.15), verge = local(c, stop.yaw, 0, q.road.width / 2 + 1);
    if (nearStop(sites, at, lax ? 12 : 22) || (!lax && (cut(sites, verge) || crossing(sites, c, 8)))) return null;
    if (sites.solidAt(at[0], at[1])) return null;
    bays.push({ at, yaw: stop.yaw });
  }
  if (nearStop(sites, stop.center, lax ? 10 : 18)) return null;
  const lane = Math.max(-(half - ENGINE - 0.4), Math.min(half * 0.3, edge - 1 - ENGINE - 1.8));
  stop.lane = local(stop.center, stop.yaw, 0, lane);
  const curb = local(stop.center, stop.yaw, -3, -(half + 2));
  if (!sites.blocked(curb, 0.6) && !sites.onRoadway(curb)) stop.curb = curb;
  return { stop, bays };
}

export interface Scene { bays?: Bay[]; center: XZ }
export const scenes = new WeakMap<Stop, Scene>();

export interface Tap { at: XZ; yaw: number; hookup: XZ;   mapped?: boolean }

function hookup(sites: Sites, p: XZ, stop: Stop, scene?: Scene): { at: XZ; yaw: number } | null {
  const h = sites.geo.nearestRoad(p[0], p[1], 22, isStreet);
  if (!h || h.dist < h.road.width / 2 - 0.5 || h.dist > h.road.width / 2 + 7) return null;
  const c: XZ = [h.x, h.z], d = h.dist || 1, ux = (p[0] - c[0]) / d, uz = (p[1] - c[1]) / d;
  if (!segAt(sites, c, 4) || junctionGap(sites, c, 10) < 9) return null;
  let at: XZ = [c[0] + ux * h.road.width * 0.2, c[1] + uz * h.road.width * 0.2];
  if (scene?.bays?.some((b) => dist(b.at, at) < 9)) {
    at = [c[0] - ux * h.road.width * 0.15, c[1] - uz * h.road.width * 0.15];
    if (scene.bays.some((b) => dist(b.at, at) < 6)) return null;
  }
  if (dist(at, stop.center) > 70) return null;
  return { at, yaw: yawFromDir(-ux, -uz) };
}

function mapped(sites: Sites, p: XZ, r: number): Thing[] {
  const W = liveOf(sites)?.world;
  if (W?.propsNear) {
    const got = safely(() => W.propsNear!(p[0], p[1], r), null);
    if (got) return got.filter((q) => /hydrant/.test(q.kind)).map((q) => ({ x: q.x, z: q.z, r: 0.3, kind: 'hydrant', yaw: q.yaw }));
  }
  return groundOf(sites).hydrants.filter((t) => Math.abs(t.x - p[0]) < r && Math.hypot(t.x - p[0], t.z - p[1]) < r);
}

export function tapFor(sites: Sites, stop: Stop): Tap {
  const scene = scenes.get(stop), c = stop.center;
  const crowdSide = scene ? ((scene.center[0] - c[0]) * Math.cos(stop.yaw) - (scene.center[1] - c[1]) * Math.sin(stop.yaw) >= 0 ? -1 : 1) : 0;
  let best: Tap | null = null, low = Infinity;
  for (const t of mapped(sites, c, TAP_REACH + 12)) {
    const p: XZ = [t.x, t.z], k = hookup(sites, p, stop, scene);
    if (!k || !handy(sites, stop, k.at)) continue;
    const d = dist(k.at, c), score = Math.abs(d - 16) + (d < 6 ? 10 : 0);
    if (score < low && !sites.fenced(p, k.at)) { low = score; best = { at: p, yaw: t.yaw ?? k.yaw, hookup: k.at, mapped: true }; }
  }
  if (best) return best;

  const things = thingsNear(sites, c, 45), h = sites.geo.nearestRoad(c[0], c[1], 6, isStreet);
  const fwd = h && Math.cos(stop.yaw - yawFromDir(h.dx, h.dz)) < 0 ? -1 : 1;
  const sides = crowdSide ? [-crowdSide, crowdSide] : [1, -1];
  for (const strict of [true, false]) for (const u of tapOffsets(stop, [-14, 14, -18, 18, -24, 24, -10, 10, -30, 30])) for (const side of sides) {
    const q = h ? alongStreet(sites, h, u * fwd) : null;
    if (h && !q && strict) continue;
    const m: XZ = q ? [q.x, q.z] : local(c, stop.yaw, u), yaw = q ? yawFromDir(q.dx * fwd, q.dz * fwd) : stop.yaw, w = q?.road.width ?? stop.width;
    const at = local(m, yaw, 0, side * (w / 2 + 1.1)), hook = local(m, yaw, 0, side * w * 0.2);
    if (touches(things, at, 0.6) || sites.blocked(at, 0.4)) continue;
    if (scene?.bays?.some((b) => dist(b.at, hook) < 8 || dist(b.at, at) < 5)) continue;
    if (side === crowdSide && Math.abs(u) < 13) continue;
    if (strict && (junctionGap(sites, m, 12) < 12 || cut(sites, at, 1.5) || nearStop(sites, at, 8) || crossing(sites, m, 5)
      || sites.geo.roadsNear(at[0], at[1], 14, isDrivable).some((o) => o.dist < o.road.width / 2 + 0.5))) continue;
    return { at, yaw: yaw + (side * Math.PI) / 2, hookup: hook };
  }
  return { at: stop.curb, yaw: stop.yaw, hookup: stop.center };
}
