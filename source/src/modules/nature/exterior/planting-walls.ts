import type { Bounds, Building, WorldData, XZ } from '../../../core/data.ts';
import { boundsOf, ringArea } from '../../../core/geo.ts';
import { homeApproach } from '../../homes/approach.ts';
import type { Plant } from '../layout.ts';
import { hash2, hashStr, ringDist, type Site } from '../site.ts';

export interface Wall {
    nx: number; nz: number;
    seen: boolean;
    pieces: Plant[];
}
export interface Owner { b: Building; seed: number; walls: Wall[]; of: Map<Plant, Wall> }

const owners = new WeakMap<Plant, Owner>();
export const ownerOf = (p: Plant) => owners.get(p);

interface Homes { ids: Set<string>; rings: { ring: XZ[]; b: Bounds }[]; bare: (x: number, z: number, r?: number) => boolean; kept: Set<string> }
const homes = new WeakMap<WorldData, Homes>();
const YARD = 12;

function homesOf(data: WorldData, site: Site): Homes {
  let h = homes.get(data);
  if (h) return h;
  const ids = new Set((data.homes ?? []).map((q) => q.buildingId.split('#')[0]));
  const rings = ids.size ? data.buildings.filter((b) => ids.has(b.id.split('#')[0]) && b.polygon?.[0]?.length).map((b) => ({ ring: b.polygon[0], b: boundsOf(b.polygon[0]) })) : [];
  const kept = new Set((site.grounds?.reports ?? []).map((r) => r.building.split('#')[0]));
  homes.set(data, (h = { ids, rings, bare: homeApproach(data), kept }));
  return h;
}
const onHomeGrounds = (h: Homes, x: number, z: number) => h.bare(x, z, 2)
  || h.rings.some(({ ring, b }) => x > b.minX - YARD && x < b.maxX + YARD && z > b.minZ - YARD && z < b.maxZ + YARD && ringDist(ring, x, z, YARD) < YARD);

export const isStrip = (p: Plant) => {
  const b = p.bed;
  return !!b && !p.use && !p.skin && b.ends === undefined && b.sx === 2.4 && b.sy === 0.04 && (p.kind === 'shrub' || p.kind === 'hedge' || p.kind === 'grasses');
};

export function facesStreet(site: Pick<Site, 'roadGap' | 'wallGap'>, x: number, z: number, nx: number, nz: number) {
  for (let d = 3; d <= 33; d += 6) {
    const px = x + nx * d, pz = z + nz * d;
    if (site.wallGap(px, pz) <= 0) return false;
    if (site.roadGap(px, pz, false, true) < 6) return true;
    if (d <= 15 && site.roadGap(px, pz) < 4) return true;
  }
  return false;
}

const LOOSENED = 0.7;

export function ownWalls(data: WorldData, site: Site, seed: number, b: Building, list: Plant[], heroes?: Set<string>) {
  const strips = list.filter(isStrip);
  if (!strips.length) return list;
  const h = homesOf(data, site), id = b.id.split('#')[0];
  if (h.ids.has(id) || strips.some((p) => onHomeGrounds(h, p.x, p.z))) return list;
  const ring = b.polygon[0], sgn = ringArea(ring) > 0 ? 1 : -1;
  const o: Owner = { b, seed: hashStr(b.id) ^ seed, walls: [], of: new Map() };
  let wall: Wall | undefined, last: Plant | undefined;
  for (const p of strips) {
    const e = p.bed!;
    if (!wall || !last || last.yaw !== e.yaw || last.sz !== e.sz || Math.abs((e.x - last.x) * Math.cos(e.yaw) - (e.z - last.z) * Math.sin(e.yaw)) > 0.1) {
      const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
      let nx = c, nz = -s;
      const k = ring.findIndex((a, i) => {
        const q = ring[(i + 1) % ring.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]);
        if (len < 5) return false;
        const dx = (q[0] - a[0]) / len, dz = (q[1] - a[1]) / len, t = (e.x - a[0]) * dx + (e.z - a[1]) * dz, off = ((e.x - a[0]) * dz - (e.z - a[1]) * dx) * sgn;
        return t > 0 && t < len && off > 1.3 && off < 1.6 && Math.abs(dx * s + dz * c) > 0.99;
      });
      if (k >= 0) {
        const a = ring[k], q = ring[(k + 1) % ring.length], len = Math.hypot(q[0] - a[0], q[1] - a[1]);
        nx = ((q[1] - a[1]) / len) * sgn; nz = (-(q[0] - a[0]) / len) * sgn;
      } else if (site.wallGap(e.x + c, e.z - s) < site.wallGap(e.x - c, e.z + s)) { nx = -c; nz = s; }
      o.walls.push((wall = { nx, nz, seen: false, pieces: [] }));
    }
    wall.pieces.push(p); o.of.set(p, wall); o.of.set(e, wall);
    owners.set(p, o); owners.set(e, o);
    last = e;
  }
  const loosen = !b.landmark && !heroes?.has(b.id) && !h.kept.has(id) && hash2(o.seed, 7, 3) < LOOSENED;
  for (const w of o.walls) {
    const m = w.pieces[w.pieces.length >> 1];
    w.seen = facesStreet(site, m.x, m.z, w.nx, w.nz);
    if (!loosen || !w.seen) continue;
    for (const p of w.pieces) if (p.kind === 'hedge') {
      const v = 0.9 + hash2((p.seed * 1e6) | 0, 1, 5) * 0.2;
      Object.assign(p, { kind: 'shrub', yaw: p.seed * 6.28, sx: 1.5 * v, sz: 1.5 * v, sy: p.sy * v });
    }
  }
  return list;
}
