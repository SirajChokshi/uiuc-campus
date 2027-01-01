import type { Building, Entrance } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import type { Wall } from './layout.ts';

type Door = NonNullable<Wall['doors']>[number];

function misfit(w: Wall, e: Entrance) {
  const dx = e.at[0] - w.ox, dz = e.at[1] - w.oz, u = dx * w.tx + dz * w.tz, [fx, fz] = Number.isFinite(e.yaw) ? yawForward(e.yaw) : [w.nx, w.nz];
  const facing = fx * w.nx + fz * w.nz;
  return Math.hypot(u - Math.min(w.len, Math.max(0, u)), dx * w.nx + dz * w.nz) + (1 - facing) * 3 + (facing < 0.5 ? 3 : 0);
}

export function oneWallEach(walls: Wall[]) {
  const home = new Map<Entrance, Wall>();
  for (const w of walls) for (const d of w.doors ?? []) {
    const had = home.get(d.e);
    if (!had || misfit(w, d.e) < misfit(had, d.e)) home.set(d.e, w);
  }
  for (const w of walls) {
    if (!w.doors?.some((d) => home.get(d.e) !== w)) continue;
    if (w.doors.some((d) => d.at === w.main && home.get(d.e) !== w)) w.main = undefined;
    w.doors = w.doors.filter((d) => home.get(d.e) === w);
    w.entrances = w.doors.map((d) => d.at);
    if (!w.doors.length) { w.doors = undefined; w.score -= 1.5; }
  }
}

export function adoptable(b: Building, w: Wall, d: Door) {
  return d.at === w.main && !!d.e.inferred && d.kind === 'flush' && !d.e.kind && !d.e.canopy && !d.e.name && !b.signs?.length && !b.canopies?.length
    && !w.doors!.some((o) => o !== d && o.keep > 0);
}

export function entranceWall(walls: Wall[], chosen: Wall): Wall | undefined {
  const w = walls.find((q) => q.main !== undefined && q.doors?.some((d) => d.at === q.main && d.e.inferred && (d.taken || d.keep <= 0) && d.kind !== 'garage'));
  if (!w || w === chosen || w.len < 5 || w.nx * chosen.nx + w.nz * chosen.nz < 0.95) return;
  const x = w.ox + w.tx * w.main! - chosen.ox, z = w.oz + w.tz * w.main! - chosen.oz, u = x * chosen.tx + z * chosen.tz;
  return Math.abs(x * chosen.nx + z * chosen.nz) < 4 && Math.max(-u, u - chosen.len) < 6 ? w : undefined;
}
