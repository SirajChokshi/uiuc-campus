import type { Building, Entrance, XZ } from '../../core/data.ts';
import { isDrivable, yawFromDir, type Geo } from '../../core/geo.ts';
import { frontPoint, type Frontage } from './layout.ts';
import type { Obstacle } from './trucks.ts';

export type Filled = (x: number, z: number, yaw: number, hw: number, hd: number, lo: number, hi: number) => boolean;

export interface Surroundings {
  geo: Geo;
  ground(x: number, z: number): number;
  filled: Filled;
  entrances?(b: Building): Entrance[];
  modelled?(b: Building): boolean;
  obstacles?(x: number, z: number, r: number): Obstacle[];
}

const STEP = 0.2;
const SIDE = 0.5, AHEAD = 1.5;
const REACH = 20;

export function openGround(s: Surroundings, f: Pick<Frontage, 'tx' | 'tz' | 'nx' | 'nz' | 'width'>, x: number, z: number, height: number) {
  const y = s.ground(x, z), hw = f.width / 2 + SIDE, hd = (SIDE + AHEAD) / 2, shift = (AHEAD - SIDE) / 2;
  for (const u of [-hw, hw]) for (const d of [-SIDE, AHEAD]) if (Math.abs(s.ground(x + f.tx * u + f.nx * d, z + f.tz * u + f.nz * d) - y) > 0.6) return false;
  return !s.filled(x + f.nx * shift, z + f.nz * shift, yawFromDir(f.nx, f.nz), hw, hd, y + STEP, y + height);
}

const MOVES: XZ[] = (() => {
  const out: XZ[] = [];
  for (let u = -REACH; u <= REACH; u += 1) for (let d = -4; d <= 14; d += 1) if (u || d) out.push([u, d]);
  const cost = ([u, d]: XZ) => Math.hypot(u, d * (d < 0 ? 2 : 1.2));
  return out.sort((a, b) => cost(a) - cost(b));
})();

export function leaveTerraces(fronts: readonly Frontage[], s: Surroundings): number {
  const boards = new Map<string, Frontage[]>();
  for (const f of fronts) if (f.stand && f.building) {
    const k = `${f.building.id}:${f.ox}:${f.oz}`, l = boards.get(k);
    if (l) l.push(f); else boards.set(k, [f]);
  }
  const all = [...boards.values()].map((l) => l.sort((a, b) => a.y - b.y));
  const mids = all.map((l) => frontPoint(l[0], l[0].width / 2, 0.1));
  let moved = 0;
  all.forEach((list, i) => {
    const f = list[0], top = list[list.length - 1], height = top.y + top.top - f.lowY, [x0, z0] = mids[i];
    if (openGround(s, f, x0, z0, height)) return;
    const b = f.building!;
    let doors: Entrance[] = [], things: Obstacle[] = [];
    try { doors = (s.entrances?.(b) ?? b.entrances ?? []).filter((e) => e?.at); } catch {   }
    try { things = s.obstacles?.(x0, z0, REACH + 6) ?? []; } catch {   }
    const fits = (x: number, z: number, paths: boolean) => {
      if (mids.some((m, j) => j !== i && Math.hypot(m[0] - x, m[1] - z) < f.width + 1)) return false;
      if (doors.some((e) => { const dx = x - e.at[0], dz = z - e.at[1]; return Math.abs(dx * f.tx + dz * f.tz) < 2.6 && Math.abs(dx * f.nx + dz * f.nz) < 8; })) return false;
      if (things.some((o) => { const dx = o.x - x, dz = o.z - z; return Math.hypot(Math.max(0, Math.abs(dx * f.tx + dz * f.tz) - f.width / 2), Math.max(0, Math.abs(dx * f.nx + dz * f.nz) - 0.25)) < o.r + 0.6; })) return false;
      if (s.geo.roadsNear(x, z, 12).some((r) => !r.road.tunnel && r.dist < r.road.width / 2 + (isDrivable(r.road) ? 1.5 : paths ? -Infinity : 0.8))) return false;
      if (s.geo.buildingAt(x, z) || Math.abs(s.ground(x, z) - f.lowY) > 2) return false;
      return openGround(s, f, x, z, height);
    };
    for (const paths of [false, true]) for (const [u, d] of MOVES) {
      const dx = f.tx * u + f.nx * d, dz = f.tz * u + f.nz * d;
      if (!fits(x0 + dx, z0 + dz, paths)) continue;
      const lift = s.ground(x0 + dx, z0 + dz) - f.lowY;
      for (const q of list) { q.ox += dx; q.oz += dz; q.y += lift; q.lowY += lift; }
      mids[i] = [x0 + dx, z0 + dz];
      moved++;
      return;
    }
  });
  for (const f of fronts) {
    if (!f.post || f.ctl?.postAt || f.replacedPost || !f.building || !s.modelled?.(f.building)) continue;
    const [u0, d0] = f.post, sign = { ...f, width: 3 }, open = (u: number, d: number) => openGround(s, sign, ...frontPoint(f, u, d), 2);
    if (open(u0, d0)) continue;
    const to = MOVES.map(([u, d]): XZ => [u0 + u, d0 + d]).find(([u, d]) => u >= 1.6 && u <= f.width - 1.6 && d >= 1.5 && d <= Math.max(d0, f.clear - 1.5) && open(u, d) && !s.geo.buildingAt(...frontPoint(f, u, d)));
    if (to) { f.post = to; moved++; }
  }
  return moved;
}
