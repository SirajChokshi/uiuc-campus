import type { Picture } from '../../kit.ts';
import { PRAIRIE, RIBBONS } from './art.ts';
import { yawTo, type Planner } from './place.ts';

function onWall(p: Planner, id: string, a: [number, number], b: [number, number], y: number, w: number, h: number, art: Picture) {
  const s = p.s;
  if (!s.building(id) || s.services.heroes?.get(id) || s.services.landmarks?.get(id)) return;
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  if (s.services.signage?.near(x, z, 20).some((f) => f.buildingId === id && Math.hypot(f.center[0] - x, f.center[1] - z) < (w + f.width) / 2)) return;
  p.free('mural', x, z, yawTo(x, z, x - dz / l, z + dx / l), (k) => k.picture(art, 0, y, -0.08, w, h), { footing: 'wall', host: id });
}

export function murals(p: Planner) {
  if (p.legendsModelled) return;
  onWall(p, 'osm:way/742693634', [-334.3, -349.8], [-341.7, -349.71], 1.95, 5.4, 2.7, PRAIRIE);
  onWall(p, 'osm:way/742693634', [-342.22, -351], [-342.38, -360.2], 1.85, 8, 3, RIBBONS);
}
