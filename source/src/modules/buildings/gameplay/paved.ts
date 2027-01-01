import { inPiece } from '../carve.ts';
import { inMass, type City } from '../model.ts';

export function pavedAt(city: City, skip: ReadonlySet<string>, x: number, y: number, z: number) {
  for (const b of city.geo.buildingsNear(x, z, 0)) {
    const m = city.models.get(b.id);
    if (!m?.detail || x < m.box.minX || x > m.box.maxX || z < m.box.minZ || z > m.box.maxZ || skip.has(m.id)) continue;
    for (let i = 0; i < m.detail.length; i++) {
      const hs = m.detail[i].hollows;
      if (hs) for (const h of hs) if (!h.road && y < h.top && y > h.floor - 2 && h.pieces.some((k) => inPiece(k, x, z)) && inMass(m.masses[i], x, z)) return true;
    }
  }
  return false;
}
