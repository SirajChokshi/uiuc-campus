import type { Building, Place } from '../../core/data.ts';
import { districtTag, type Setting } from './models.ts';
import type { Model } from './model.ts';
import { Grid, area, bbox, cellKey } from './util.ts';

export function settings(M: Model, places: Place[], buildings: Building[]) {
  const districts = places.filter((p) => p.kind === 'district' && p.at && p.name);
  const quads = places.filter((p) => p.kind === 'quad' && p.at && p.name);
  const near = (re: RegExp, pad: number, pick = (_b: Building) => true) => {
    const g = new Grid<{ x0: number; z0: number; x1: number; z1: number; r: number }>(64);
    for (const b of buildings) {
      if (!re.test(b.kind) || !b.polygon?.[0]?.length || !pick(b)) continue;
      const q = bbox(b.polygon[0]);
      g.addB({ x0: q.minX, z0: q.minZ, x1: q.maxX, z1: q.maxZ, r: pad }, q, pad);
    }
    return (x: number, z: number) => g.at(x, z).some((q) => Math.hypot(Math.max(q.x0 - x, 0, x - q.x1), Math.max(q.z0 - z, 0, z - q.z1)) < q.r);
  };
  const venue = near(/stadium|arena/, 120, (b) => Math.abs(area(b.polygon[0])) > 2500), modern = near(/academic|dorm|library/, 35, (b) => (b.yearBuilt ?? 0) >= 1995);
  const cells = new Map<number, Setting>();
  const at = (x: number, z: number): Setting => {
    const i = Math.floor(x / 60), j = Math.floor(z / 60), k = cellKey(i, j);
    let v = cells.get(k);
    if (!v) {
      const cx = i * 60 + 30, cz = j * 60 + 30, d = (p: Place) => Math.hypot(p.at[0] - cx, p.at[1] - cz);
      const close = districts.filter((p) => d(p) < 380).sort((a, b) => d(a) - d(b))[0];
      const q = quads.filter((p) => d(p) < 220).sort((a, b) => d(a) - d(b))[0];
      const place: string[] = [];
      if (q && /engineer/i.test(q.name)) place.push('modern');
      else if (q && d(q) < 170) place.push('quad');
      else if (modern(cx, cz)) place.push('modern');
      if (venue(cx, cz)) place.push('stadium');
      cells.set(k, (v = { campus: M.F.onCampus(cx, cz), district: close && districtTag(close.name), place }));
    }
    const zn = M.zones.at(x, z), key = M.ground(x, z, -1e9).key, lawn = key === 'grass';
    return { campus: v.campus, district: v.district, lawn, paved: !lawn, place: zn?.a.kind === 'plaza' ? [...v.place!, 'plaza'] : v.place };
  };
  return { at, districts: new Set(districts.map((p) => districtTag(p.name))) };
}
