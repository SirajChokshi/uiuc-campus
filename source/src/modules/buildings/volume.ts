import { isBandTower } from '../../core/band-tower-id.ts';
import { boundsOf, SpatialHash } from '../../core/geo.ts';
import { inPiece } from './carve.ts';
import { isOpen, inMass, type City, type Detail, type Mass, type Model } from './model.ts';

const BODY = 1.2;
const ON_ROOF = 0.6;

const hollowAt = (d: Detail, x: number, z: number) => d.hollows?.find((h) => h.pieces.some((k) => inPiece(k, x, z)));

function recessed(q: Mass, d: Detail, x: number, y: number, z: number) {
  for (const w of d.walls) {
    if (!w.fit?.panels.length) continue;
    const { a, tx, tz, nx, nz } = w.e, dx = x - a[0], dz = z - a[1], s = dx * tx + dz * tz, out = dx * nx + dz * nz;
    if (out > 0.1 || out < -12) continue;
    for (const p of w.fit.panels) {
      if (!p.entered || p.depth >= -0.01 || s < p.s0 - 0.1 || s > p.s1 + 0.1 || out < p.depth - 0.3) continue;
      if (((q.grounded && p.y0 <= q.y0 + 0.01) || y >= p.y0 - ON_ROOF) && y < p.y1) return true;
    }
  }
  return false;
}

export function solidAt(city: City, claimed: ReadonlySet<string>, x: number, y: number, z: number): Model | null {
  for (const b of city.geo.buildingsNear(x, z, 0)) {
    const m = city.models.get(b.id);
    if (m && !claimed.has(m.id) && holds(city, m, x, y, z)) return m;
  }
  for (const m of beyond(city).at(x, z) ?? []) if (!claimed.has(m.id) && holds(city, m, x, y, z)) return m;
  return null;
}

const spills = new WeakMap<City, SpatialHash<Model>>();
function beyond(city: City) {
  let h = spills.get(city);
  if (!h) {
    spills.set(city, (h = new SpatialHash<Model>(64)));
    for (const m of city.models.values()) {
      if (m.masses.length === 1 && m.masses[0].part < 0) continue;
      const o = boundsOf(m.b.polygon[0]), q = m.box;
      if (q.minX < o.minX - 0.1 || q.minZ < o.minZ - 0.1 || q.maxX > o.maxX + 0.1 || q.maxZ > o.maxZ + 0.1) h.insert(m, q);
    }
  }
  return h;
}

function holds(city: City, m: Model, x: number, y: number, z: number) {
  if (x < m.box.minX || x > m.box.maxX || z < m.box.minZ || z > m.box.maxZ || isBandTower(m.id)) return false;
  for (let i = 0; i < m.masses.length; i++) {
    const q = m.masses[i];
    if (isOpen(q) || (!q.grounded && y + BODY < q.y0) || !inMass(q, x, z)) continue;
    const d = city.detail(m)[i];
    if (!d || d.style.arch === 'canopy') continue;
    if (y > Math.min(q.y1, d.roof.eave) - ON_ROOF) {
      const top = d.roof.heightAt(x, z);
      if (!(y < top - ON_ROOF)) continue;
    }
    const h = hollowAt(d, x, z);
    if (h && y < h.top - 0.5) continue;
    if (recessed(q, d, x, y, z)) continue;
    return true;
  }
  return false;
}
