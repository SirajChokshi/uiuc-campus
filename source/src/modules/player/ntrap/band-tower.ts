import { isBandTower } from '../../../core/band-tower-id.ts';
import { wayDown } from '../../../core/band-tower-walk.ts';
import { GROUP, type Physics, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

export function onBandTower(physics: Physics, x: number, y: number, z: number) {
  const hit = physics.raycast?.({ x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }, 1.2, GROUP.static);
  if (!isBandTower(hit?.tag?.id)) return false;
  return !!hit && physics.raycast({ x, y: hit.point.y, z }, { x: 0, y: -1, z: 0 }, 0.15, GROUP.ground) === null;
}

export function bandTowerSpot(b: { polygon: readonly (readonly (readonly [number, number])[])[]; baseY: number } | undefined, physics: Physics, body: Body, p: V3, away: number): V3 | null {
  const ring = b?.polygon[0];
  if (!b || !ring?.length) return null;
  const xs = ring.map((q) => q[0]), zs = ring.map((q) => q[1]);
  const ox = (Math.min(...xs) + Math.max(...xs)) / 2, oz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const way = wayDown(p.x - ox, p.y - b.baseY, p.z - oz);
  if (!way) return null;
  let walked = 0, nearer: V3 | null = null;
  for (let i = 0; i + 1 < way.length; i++) {
    const a = way[i], c = way[i + 1], l = Math.hypot(c[0] - a[0], c[2] - a[2]);
    const n = Math.max(1, Math.ceil(l / 0.2));
    for (let j = 0; j <= n; j++) {
      const k = j / n;
      const x = ox + a[0] + (c[0] - a[0]) * k, y = b.baseY + a[1] + (c[1] - a[1]) * k, z = oz + a[2] + (c[2] - a[2]) * k;
      const hit = physics.raycast({ x, y: y + 0.3, z }, { x: 0, y: -1, z: 0 }, 0.6, GROUP.static);
      if (!hit || !isBandTower(hit.tag?.id)) continue;
      const up = hit.point.y + 0.2;
      if (!body.free(x, up, z)) continue;
      nearer = { x, y: up, z };
      if (walked + k * l >= away) return nearer;
    }
    walked += l;
  }
  return nearer;
}
