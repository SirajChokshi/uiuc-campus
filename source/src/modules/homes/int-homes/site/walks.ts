import { boundsOf, inPolygon } from '../../../../core/geo.ts';
import type { PedestriansService } from '../../../pedestrians/api.ts';
import type { EstateSpec } from '../../estate.ts';
import { toLocal2, toWorld2, type Frame2 } from '../../fit.ts';

type Site = Pick<EstateSpec, 'origin' | 'yaw' | 'door' | 'floors' | 'rooms' | 'boxes' | 'meshes'>;

export function walksOf(spec: Site) {
  const o: Frame2 = { x: spec.origin[0], z: spec.origin[2], yaw: spec.yaw, w: 0, d: 0 };
  const up = spec.floors.findIndex((f) => f.y > spec.door.p[1] + 0.5), ceiling = up < 0 ? Infinity : spec.floors[up].y - 0.5;
  const low = new Set((up < 0 ? spec.floors : spec.floors.slice(0, up)).map((f) => f.level));
  const v: number[] = [], i: number[] = [];
  const put = (x: number, y: number, z: number) => { const [wx, wz] = toWorld2(o, x, z); v.push(wx, spec.origin[1] + y, wz); };
  for (const m of spec.meshes) {
    const base = v.length / 3;
    for (let k = 0; k + 2 < m.v.length; k += 3) put(m.v[k], m.v[k + 1], m.v[k + 2]);
    for (let t = 0; t + 2 < m.i.length; t += 3) {
      const a = m.i[t], b = m.i[t + 1], c = m.i[t + 2];
      if (Math.max(m.v[a * 3 + 1], m.v[b * 3 + 1], m.v[c * 3 + 1]) < ceiling) i.push(base + a, base + b, base + c);
    }
  }
  for (const { c, s, yaw, kind } of spec.boxes) {
    const y = c[1] + s[1] / 2;
    if (kind !== 'floor' || y >= ceiling) continue;
    const f: Frame2 = { x: c[0], z: c[2], yaw, w: 0, d: 0 }, base = v.length / 3;
    for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = toWorld2(f, (u * s[0]) / 2, (w * s[2]) / 2); put(x, y, z); }
    i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const rooms = spec.rooms.filter((r) => low.has(r.level)).map((r) => ({ poly: r.poly, b: boundsOf(r.poly[0]) }));
  const indoors = (x: number, z: number) => {
    const [u, w] = toLocal2(o, x, z);
    return rooms.some(({ poly, b }) => u >= b.minX && u <= b.maxX && w >= b.minZ && w <= b.maxZ && inPolygon(poly, u, w));
  };
  return { v, i, indoors };
}

export function shareWalks(people: Pick<PedestriansService, 'addFloor'> | undefined, homes: readonly { spec: Site }[]) {
  if (!people?.addFloor) return;
  for (const { spec } of homes) {
    const { v, i, indoors } = walksOf(spec);
    if (i.length) people.addFloor(v, i, indoors);
  }
}
