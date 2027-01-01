import type { Entrance, Road, XZ } from '../../core/data.ts';
import { isDrivable, yawForward } from '../../core/geo.ts';
import { dist } from './graph.ts';
import type { Sites } from './sites.ts';

const NEAR = 12, VIEW = 24;

function frame(d: Entrance, [x, z]: XZ): [number, number] {
  const [fx, fz] = yawForward(d.yaw ?? 0), dx = x - d.at[0], dz = z - d.at[1];
  return [dx * fx + dz * fz, dz * fx - dx * fz];
}

export function crowdsDoor(d: Entrance, p: XZ) {
  const [ahead, side] = frame(d, p);
  return Math.hypot(ahead, side) < NEAR || (ahead > 0 && ahead < VIEW && Math.abs(side) < 6 + ahead * 0.3);
}

const isPath = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.tunnel && r.tags?.footway !== 'crossing';

const known = new WeakMap<Sites, Entrance[]>();

export function homeDoors(s: Sites): Entrance[] {
  let doors = known.get(s);
  if (!doors) known.set(s, (doors = (Array.isArray(s.data.homes) ? s.data.homes : []).flatMap((h) => {
    const b = h && (s.geo.buildings.get(h.buildingId) ?? (h.spawn?.at && s.geo.buildingAt(h.spawn.at[0], h.spawn.at[1])));
    return b ? s.entrances(b) : [];
  })));
  return doors;
}

export function offDoorstep(s: Sites, p: XZ, free: (q: XZ) => boolean): XZ {
  const doors = homeDoors(s), crowded = (q: XZ) => doors.some((d) => crowdsDoor(d, q));
  const door = doors.filter((d) => crowdsDoor(d, p)).sort((m, n) => dist(m.at, p) - dist(n.at, p))[0];
  if (!door) return p;
  const [fx, fz] = yawForward(door.yaw ?? 0);
  const step: XZ = [door.at[0] + fx * 4, door.at[1] + fz * 4], from = s.blocked(step) ? p : step;
  const crosses = (q: XZ) => {
    const n = Math.ceil(dist(from, q) / 3);
    for (let i = 1; i < n; i++) {
      const x = from[0] + ((q[0] - from[0]) * i) / n, z = from[1] + ((q[1] - from[1]) * i) / n;
      if (s.geo.roadsNear(x, z, 12, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2)) return true;
    }
    return false;
  };
  const others = s.geo.buildingsNear(door.at[0], door.at[1], 60).flatMap((b) => s.entrances(b).map((e) => e.at))
    .concat(s.shops.filter((o) => dist(o.at, door.at) < 70).map((o) => o.at));
  const spots: { q: XZ; cost: number }[] = [];
  for (const [reach, strict] of [[40, true], [70, false]] as const) {
    for (let a = -reach; a <= reach; a += 2) for (let c = -reach; c <= reach; c += 2) {
      const q: XZ = [door.at[0] + fx * a - fz * c, door.at[1] + fz * a + fx * c], d = Math.hypot(a, c);
      if (d > reach || d < NEAR + 1 || crowded(q)) continue;
      spots.push({ q, cost: d + 0.6 * Math.abs(a - 6) + (a < 2 ? 12 : 0) });
    }
    if (!spots.length) continue;
    for (const o of spots) { const h = s.geo.nearestRoad(o.q[0], o.q[1], 12, isPath); o.cost += 1.2 * (h ? h.dist : 12); }
    spots.sort((m, n) => m.cost - n.cost);
    for (const { q } of spots) {
      if (!free(q) || (strict && (others.some((o) => dist(o, q) < 7) || !s.clearLine(from, q))) || s.inVista(q)) continue;
      if (s.geo.roadsNear(q[0], q[1], 16, isDrivable).some((h) => h.dist < h.road.width / 2 + 2) || s.blocked(q, 2)) continue;
      if (strict && (s.fenced(from, q) || crosses(q))) continue;
      return q;
    }
    spots.length = 0;
  }
  return p;
}
