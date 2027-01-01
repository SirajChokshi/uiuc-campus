import type { Area, Building, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, yawForward, type RoadHit } from '../../../core/geo.ts';
import { dist, Path } from '../graph.ts';
import { openRoad, roomy } from '../packs/garage/lots.ts';
import { isCarRoad, type Sites } from '../sites.ts';

export interface Bay { at: XZ; yaw: number; desk: XZ;   weak?: boolean }

const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';
const drive = (r: Road) => openRoad(r) && r.kind === 'service' && r.width >= 5 && r.tags?.access !== 'private' && !/alley/.test(r.tags?.service ?? '');
const off = (p: XZ, x: number, z: number, d: number): XZ => [p[0] + x * d, p[1] + z * d];
const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

function edge(ring: XZ[], p: XZ): { at: XZ; d: number } {
  let at = ring[0], d = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)), q: XZ = [a[0] + dx * t, a[1] + dz * t], e = dist(p, q);
    if (e < d) { d = e; at = q; }
  }
  return { at, d };
}

export function fromStreet(sites: Sites, p: XZ, r = 40) {
  let d = r;
  for (const h of sites.geo.roadsNear(p[0], p[1], r + 12, street)) d = Math.min(d, h.dist - h.road.width / 2);
  return d;
}

function across(sites: Sites, a: XZ, b: XZ) {
  const n = Math.ceil(dist(a, b) / 3);
  for (let i = 1; i <= n; i++) if (fromStreet(sites, [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], 4) < 0) return true;
  return false;
}

const boxes = new WeakMap<Area, ReturnType<typeof boundsOf>>();
const boxOf = (a: Area) => { let q = boxes.get(a); if (!q) boxes.set(a, (q = boundsOf(a.polygon[0]))); return q; };

export function shopBay(sites: Sites, home: XZ, taken: readonly XZ[], b: Building, max = 45): Bay | null {
  const ring = b.polygon?.[0];
  if (!ring?.length) return null;
  const geo = sites.geo, bb = boundsOf(ring), g = sites.graph('legal');
  const lots = (sites.data.areas ?? []).filter((a) => {
    if (a.kind !== 'parking' || !(a.polygon?.[0]?.length > 2) || a.tags?.lot || a.tags?.parking === 'multi-storey' || a.tags?.parking === 'underground') return false;
    const q = boxOf(a);
    return q.maxX > bb.minX - 20 && q.minX < bb.maxX + 20 && q.maxZ > bb.minZ - 20 && q.minZ < bb.maxZ + 20;
  });
  const inLot = (p: XZ) => lots.some((a) => inPolygon(a.polygon, p[0], p[1]));
  const onDrive = (p: XZ, slack = 0) => geo.roadsNear(p[0], p[1], 10, drive).some((h) => h.dist < h.road.width / 2 + slack);
  const paved = (p: XZ) => inLot(p) || onDrive(p, 0.3);
  const doors = (b.entrances ?? []).filter((e) => e?.at);
  const bays = doors.filter((e) => e.kind === 'garage');
  const walks = geo.buildingsNear(home[0], home[1], 80).flatMap((q) => sites.entrances(q)).filter((e) => e.kind !== 'garage').map((e) => e.at);
  const shops = sites.shops.filter((s) => dist(s.at, home) < 110).map((s) => s.at);
  const props = (sites.data.props ?? []).filter((q) => q?.at && Math.abs(q.at[0] - home[0]) < 90 && Math.abs(q.at[1] - home[1]) < 90 && !/manhole|crossing|power_line|mural/.test(q.kind)).map((q) => q.at);
  const gates = (sites.data.props ?? []).filter((q) => q?.at && /gate|chain/.test(q.kind) && dist(q.at, home) < 90).map((q) => q.at);

  const cands: { at: XZ; yaw: number; cost: number; back: XZ; weak: boolean }[] = [];
  const add = (at: XZ, yaw: number, bias: number, back: XZ, weak = false) => {
    const wall = edge(ring, at), d = dist(at, home);
    if (d > max || wall.d > 20) return;
    const door = bays.length ? Math.min(...bays.map((e) => dist(e.at, at))) : 20;
    cands.push({ at, yaw, back, weak, cost: wall.d + Math.min(door, 30) * 0.5 + d * 0.25 + bias });
  };

  for (const e of bays) {
    const [fx, fz] = yawForward(e.yaw);
    for (const k of [5, 6.5, 8]) {
      const at = off(e.at, fx, fz, k), back = off(at, fx, fz, 7);
      if (paved(back)) add(at, yawOf(-fx, -fz), -8, back);
    }
  }
  const seenRoads = new Set<Road>();
  const reach = Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + 22, mid: XZ = [(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2];
  for (const h of geo.roadsNear(mid[0], mid[1], reach, drive)) {
    const r = h.road;
    if (seenRoads.has(r) || r.points.length < 2) continue;
    seenRoads.add(r);
    const path = new Path(r.points.map((at) => ({ at, width: r.width })));
    for (let s = 4; s <= path.length - 4; s += 3) {
      const q = path.sample(s);
      if (dist(q.at, home) > max) continue;
      const flip = !r.oneway && (mid[0] - q.at[0]) * -q.dz + (mid[1] - q.at[1]) * q.dx < 0 ? -1 : 1;
      const dx = q.dx * flip, dz = q.dz * flip;
      const a = path.sample(Math.max(0, s - 6)), c = path.sample(Math.min(path.length, s + 6));
      if (a.dx * c.dx + a.dz * c.dz < 0.95) continue;
      if (geo.roadsNear(q.at[0], q.at[1], 8, isCarRoad).some((o: RoadHit) => o.road !== r && Math.abs(o.dx * q.dx + o.dz * q.dz) < 0.8 && o.dist < 7)) continue;
      const lot = inLot(q.at);
      add(q.at, yawOf(dx, dz), lot ? 0 : 10, off(q.at, -dx, -dz, 6), !lot && path.length > 70);
    }
  }
  cands.sort((x, y) => x.cost - y.cost);

  for (const { at, yaw, back, weak } of cands) {
    const [fx, fz] = yawForward(yaw), rx = -fz, rz = fx;
    if (fromStreet(sites, at) < 10 || taken.some((t) => dist(t, at) < 24) || gates.some((t) => dist(t, at) < 15)) continue;
    if (![-3.2, 0, 3.2].every((f) => [-1.4, 1.4].every((s) => paved(off(off(at, fx, fz, f), rx, rz, s))))) continue;
    if (!roomy(sites, at, yaw) || sites.inVista(at) || props.some((p) => dist(p, at) < 4)) continue;
    const wall = edge(ring, at), face = off(wall.at, (at[0] - wall.at[0]) / (wall.d || 1), (at[1] - wall.at[1]) / (wall.d || 1), 1);
    if (across(sites, face, at) || !sites.clearLine(face, at) || sites.fenced(face, at)) continue;
    if (geo.buildingsNear(at[0], at[1], wall.d).some((o) => o !== b && o.polygon?.[0]?.length && edge(o.polygon[0], at).d < wall.d * 0.6)) continue;
    const n = g.nearest(back);
    if (n < 0 || dist(g.nodes[n].at, back) > 80) continue;
    const toward = (face[0] - at[0]) * rx + (face[1] - at[1]) * rz >= 0 ? 1 : -1;
    for (const sgn of [toward, -toward]) for (const out of [4.2, 5, 6, 7.5]) for (const along of [0, 3, -3, 6, -6]) {
      const w = off(off(at, rx * sgn, rz * sgn, out), fx, fz, along);
      if (sites.blocked(w, 1.2) || sites.fenced(at, w) || sites.inVista(w) || fromStreet(sites, w) < 3) continue;
      if (geo.roadsNear(w[0], w[1], 8, drive).some((o) => o.dist < 3)) continue;
      if (walks.some((e) => dist(e, w) < 4) || shops.some((e) => dist(e, w) < 5) || props.some((p) => dist(p, w) < 1.5)) continue;
      if (![-5, 5].some((k) => { const q = off(w, fx, fz, k); return !sites.blocked(q, 1) && sites.clearLine(q, w) && !sites.fenced(q, w); })) continue;
      return weak ? { at, yaw, desk: w, weak } : { at, yaw, desk: w };
    }
  }
  return null;
}
