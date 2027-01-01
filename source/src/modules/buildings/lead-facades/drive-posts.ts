
import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable } from '../../../core/geo.ts';
import { knownBrand } from '../../world/fuel/brands.ts';
import { fuelOf } from '../../world/fuel/host.ts';
import { absent } from '../fields.ts';
import { SURF } from '../mesh.ts';
import { inMass, type City, type Colonnade, type Mass, type Model } from '../model.ts';
import { drivesNear } from '../place.ts';
import { distToRing, edgesOf, offsetRing, segDist, simplifyRing } from '../poly.ts';

export const LANE_ROOM = 1.4;
const ROOMY = 1.9, GAP = 2.5, R = 0.125;

const far = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function laneRoom(ways: Road[], x: number, z: number) {
  let d = Infinity;
  for (const w of ways) for (let i = 1; i < w.points.length; i++) d = Math.min(d, segDist(x, z, w.points[i - 1], w.points[i]).d);
  return d;
}

function around(ring: XZ[], step: number): XZ[] {
  const out: XZ[] = [];
  for (const e of edgesOf(ring)) for (let s = 0; s < e.len; s += step) out.push([e.a[0] + e.tx * s, e.a[1] + e.tz * s]);
  return out;
}

function postsFor(city: City, m: Model, q: Mass, top: number, ways: Road[], blocked: (x: number, z: number) => boolean): XZ[] | undefined {
  const outer = simplifyRing(q.poly[0], 1), ring = offsetRing(outer, -0.6);
  if (ring.length < 3) return undefined;
  const drives = [...new Set([...ways.filter(isDrivable), ...drivesNear(city, q.box)])];
  const room = ([x, z]: XZ) => laneRoom(drives, x, z);
  const lost = ring.filter((p) => blocked(p[0], p[1]) && room(p) < 4);
  if (!lost.length) return undefined;
  const cx = (q.box.minX + q.box.maxX) / 2, cz = (q.box.minZ + q.box.maxZ) / 2, reach = Math.hypot(q.box.maxX - cx, q.box.maxZ - cz);
  const hosts = city.near(cx, cz, reach + 4).flatMap((o) => (o.arch === 'canopy' ? [] : o.masses.filter((k, i) => k.grounded && k.y1 > top - 1 && (o !== m || m.detail![i].style.arch !== 'canopy'))));
  const held = ([x, z]: XZ) => hosts.some((k) => x > k.box.minX - 2 && x < k.box.maxX + 2 && z > k.box.minZ - 2 && z < k.box.maxZ + 2 && (inMass(k, x, z) || distToRing(k.poly[0], x, z) < 1.6));
  const posts = ring.filter((p) => !blocked(p[0], p[1]));
  const free = (p: XZ) => inMass(q, p[0], p[1]) && !held(p) && !posts.some((k) => far(k, p) < GAP);
  const edge = around(ring, 0.25), open = lost.filter((p) => !held(p)), left: XZ[] = [];
  const before = posts.length;
  for (const p of open) {
    const spot = edge.filter((c) => far(c, p) <= 4 && free(c) && !blocked(c[0], c[1]) && room(c) >= ROOMY).sort((a, b) => far(a, p) - far(b, p))[0];
    if (spot) posts.push(spot); else left.push(p);
  }
  if (left.length && (posts.length < 3 || left.length > 1)) {
    const walks = ways.filter((w) => !isDrivable(w)), grid: { p: XZ; room: number }[] = [];
    for (let x = q.box.minX + 0.25; x < q.box.maxX; x += 0.25) for (let z = q.box.minZ + 0.25; z < q.box.maxZ; z += 0.25) {
      if (!inPolygon(q.poly, x, z) || distToRing(q.poly[0], x, z) < 0.25 || laneRoom(walks, x, z) < 1.2) continue;
      const d = room([x, z]);
      if (d >= LANE_ROOM) grid.push({ p: [x, z], room: d });
    }
    for (const p of left) {
      let best: XZ | undefined, low = Infinity;
      for (const g of grid) {
        const cost = far(g.p, p) + Math.max(0, ROOMY - g.room) * 6;
        if (cost < low && far(g.p, p) < 6 && free(g.p)) { low = cost; best = g.p; }
      }
      if (best) posts.push(best);
    }
  }
  return posts.length > before ? posts : undefined;
}

export function stepPosts(city: City, m: Model, ways: Road[]) {
  const blocked = m.inWay;
  if (!blocked || !ways.some(isDrivable) || absent(m.b, 'columns') || fuelOf(m.b) || knownBrand(m.b.name)) return;
  const moved = new Set<Mass>();
  m.masses.forEach((q, i) => {
    const d = m.detail![i], wall = d.walls[0];
    if (d.style.arch !== 'canopy' || q.kind === 'porch' || !q.grounded || !wall || m.columns!.some((k) => k.under && k.mass === i)) return;
    const top = q.y1 - (d.roof.faces.length ? 0.15 : 0.4), posts = postsFor(city, m, q, top, ways, blocked);
    if (!posts) return;
    const e = wall.e;
    for (const [x, z] of posts) {
      const dx = x - e.a[0], dz = z - e.a[1], y0 = Math.min(city.groundY(x, z), q.y0);
      if (top - y0 < 1.8) continue;
      const k: Colonnade = { src: { kind: 'pilotis' }, kind: 'pilotis', mass: i, wall, at: [dx * e.tx + dz * e.tz], y0, h: top - y0, r: R, out: dx * e.nx + dz * e.nz, order: 'square', surf: { s: SURF.metal, c: 0x2e3033 }, pediment: false, under: true };
      m.columns!.push(k);
    }
    moved.add(q);
  });
  if (moved.size) m.inWay = (x, z) => blocked(x, z) || [...moved].some((q) => inMass(q, x, z));
}
