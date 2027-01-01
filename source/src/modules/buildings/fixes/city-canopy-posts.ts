import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable } from '../../../core/geo.ts';
import { absent } from '../fields.ts';
import { SURF, type Surf } from '../mesh.ts';
import type { City, Colonnade, Model } from '../model.ts';
import { edgesOf, offsetRing, segDist, simplifyRing } from '../poly.ts';

interface Look { r?: number; gap?: number; surf?: Surf;   spine?: boolean }

const steel = (c: number): Surf => ({ s: SURF.metal, c });
const timber: Look = { r: 0.15, gap: 6, surf: { s: SURF.wood, c: 0x7a5c42 } };
const brick: Look = { r: 0.3, gap: 9, surf: { s: SURF.brick, c: 0x8f5440 } };
const pale: Look = { r: 0.2, gap: 8, surf: { s: SURF.concrete, c: 0xd8d2c6 } };

const CANOPIES: Record<string, Look> = {
  'osm:way/1080606061': { r: 0.15, gap: 5.5, surf: steel(0xd9d8d2), spine: true },
  'osm:way/1080606063': { r: 0.15, gap: 6, surf: steel(0xb5ab9f), spine: true },
  'osm:way/609763806': timber,
  'osm:way/1320014881': timber,
  'osm:way/234138352': brick,
  'osm:way/1530708976': { r: 0.18, gap: 5, surf: { s: SURF.plain, c: 0xe8e6e0 } },
  'osm:way/563149315': { r: 0.2, gap: 8 },
  'osm:way/234138355': {},
};
export const POSTED_CANOPIES = Object.keys(CANOPIES);

const DARK = steel(0x2e3033);
const walk = (r: Road) => r.kind === 'footway' || r.kind === 'cycleway' || r.kind === 'path' || r.kind === 'steps';

export function postCanopy(city: City, m: Model) {
  const look = CANOPIES[m.id];
  if (!look || m.arch !== 'canopy' || m.masses.length !== 1 || m.columns!.length || m.b.columns || absent(m.b, 'columns')) return;
  if (m.b.provenance?.overridden?.some((f) => /^(kind|parts|columns)/.test(f))) return;
  const q = m.masses[0], d = m.detail![0], wall = d.walls[0];
  if (!wall) return;
  const r = look.r ?? 0.14, gap = look.gap ?? 7.5, inset = Math.max(0.6, r + 0.4);
  const top = q.y1 - (d.roof.faces.length ? 0.15 : 0.4);
  const R = Math.hypot(q.box.maxX - q.box.minX, q.box.maxZ - q.box.minZ) / 2;
  const hosts = city.near(m.c[0], m.c[1], R + 4).filter((o) => o !== m && o.arch !== 'canopy').flatMap((o) => o.masses.filter((k) => k.grounded && k.y1 > top - 1));
  const held = (x: number, z: number) => hosts.some((k) => {
    if (x < k.box.minX - 2 || x > k.box.maxX + 2 || z < k.box.minZ - 2 || z > k.box.maxZ + 2) return false;
    const ring = k.poly[0];
    return inPolygon(k.poly, x, z) || ring.some((p, i) => segDist(x, z, p, ring[(i + 1) % ring.length]).d < 1.6);
  });
  const clear = (x: number, z: number) => {
    if (!inPolygon(q.poly, x, z)) return false;
    if (look.spine) return true;
    if (m.inWay?.(x, z)) return false;
    for (const h of city.geo.roadsNear(x, z, 12)) {
      if (h.road.bridge || h.road.tunnel) continue;
      const W = h.road.width > 0 ? h.road.width : 2;
      if (isDrivable(h.road) && h.dist < Math.min(W / 2, 3) + r) return false;
      if (walk(h.road) && h.dist < Math.min(W / 2, 1) + r) return false;
    }
    return true;
  };

  const outer = simplifyRing(q.poly[0], 1), spots: XZ[] = [];
  const put = (x: number, z: number, tx: number, tz: number) => {
    if (!look.spine && held(x, z)) return;
    for (const k of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4]) {
      const px = x + tx * k, pz = z + tz * k;
      if (!clear(px, pz)) continue;
      if (!spots.some(([a, b]) => Math.hypot(a - px, b - pz) < 2.2)) spots.push([px, pz]);
      return;
    }
  };

  if (look.spine) {
    for (const e of edgesOf(outer).sort((a, b) => b.len - a.len)) {
      if (e.len < 6) break;
      const n = Math.max(1, Math.round((e.len - 3) / gap));
      for (let i = 0; i <= n; i++) {
        const s = 1.5 + ((e.len - 3) * i) / n, x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
        let w = 0.5;
        while (w < 8 && inPolygon(q.poly, x - e.nx * w, z - e.nz * w)) w += 0.25;
        if (w >= 8) continue;
        const px = x - (e.nx * w) / 2, pz = z - (e.nz * w) / 2;
        if (spots.some(([a, b]) => Math.hypot(a - px, b - pz) < gap * 0.6)) continue;
        put(px, pz, e.tx, e.tz);
      }
    }
  } else {
    const edges = edgesOf(offsetRing(outer, -inset));
    for (const e of edges) {
      const n = Math.max(1, Math.ceil(e.len / (gap * 1.15)));
      for (let i = 0; i < n; i++) put(e.a[0] + (e.tx * e.len * i) / n, e.a[1] + (e.tz * e.len * i) / n, e.tx, e.tz);
    }
  }
  if (spots.length < 2) return;

  const e = wall.e;
  for (const [x, z] of spots) {
    const dx = x - e.a[0], dz = z - e.a[1], y0 = Math.min(city.groundY(x, z), q.y0);
    if (top - y0 < 1.8) continue;
    const k: Colonnade = { src: { kind: 'pilotis' }, kind: 'pilotis', mass: 0, wall, at: [dx * e.tx + dz * e.tz], y0, h: top - y0, r, out: dx * e.nx + dz * e.nz, order: 'square', surf: look.surf ?? DARK, pediment: false, under: true };
    m.columns!.push(k);
  }
  if (m.columns!.length) m.inWay = () => true;
}
