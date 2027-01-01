import type { Road } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir, type RoadHit } from '../../../core/geo.ts';

interface Spot { x: number; z: number; yaw: number }
interface Fit { hw: number; hl: number; near?: number; pad?: number }
export interface Banks {
  y(x: number, z: number, near?: number): number;
  floor(x: number, z: number, near?: number): number;
  wet(x: number, z: number, near?: number): boolean;
  fits(x: number, z: number, yaw: number, f: Fit): boolean;
}
type Ways = { roadsNear(x: number, z: number, r: number, filter: (r: Road) => boolean): RoadHit[] };

const RAYS = 16, REACH = 60;
const AHEAD = 10;
const rideable = (r: Road) => (r.kind === 'cycleway' || r.kind === 'footway' || r.kind === 'path') && !r.bridge && !r.tunnel && !r.layer && r.tags?.indoor !== 'yes';

function sound(g: Banks, x: number, z: number, yaw: number, f: Fit, from: number) {
  const y = g.y(x, z, from), [fx, fz] = yawForward(yaw);
  for (let i = 0; i < 8; i++) {
    const px = x + Math.cos((i * Math.PI) / 4) * 2, pz = z + Math.sin((i * Math.PI) / 4) * 2;
    if (g.wet(px, pz, g.y(px, pz, y))) return false;
  }
  if (Math.abs(g.floor(x, z, y) - y) > 0.4) return false;
  const ax = x + fx * 3, az = z + fz * 3;
  if (g.wet(ax, az, g.y(ax, az, y)) || Math.abs(g.y(ax, az, y) - y) > 1 || Math.abs(g.y(x - fx * 1.5, z - fz * 1.5, y) - y) > 0.6) return false;
  return g.fits(x, z, yaw, { ...f, near: y }) && g.fits(ax, az, yaw, { ...f, near: y, pad: 0 });
}

export function ashore(g: Banks, ways: Ways, x: number, z: number, yaw: number, y: number, f: Fit, ok: (x: number, z: number, yaw: number) => boolean): Spot | null {
  const back = wrapAngle(yaw + Math.PI), fit = { ...f, pad: 0.4 };
  const rays: { dx: number; dz: number; d: number; cost: number }[] = [];
  for (let i = 0; i < RAYS; i++) {
    const turn = (i * 2 * Math.PI) / RAYS, [dx, dz] = yawForward(back + turn);
    let d = 1;
    while (d < REACH && g.wet(x + dx * d, z + dz * d, g.y(x + dx * d, z + dz * d, y))) d += 1;
    if (d < REACH) rays.push({ dx, dz, d, cost: d + (AHEAD * Math.abs(wrapAngle(turn))) / Math.PI });
  }
  rays.sort((a, b) => a.cost - b.cost);
  for (const { dx, dz, d } of rays.slice(0, 6)) {
    const out = yawFromDir(dx, dz);
    for (const on of [2.5, 4, 6]) {
      const px = x + dx * (d + on), pz = z + dz * (d + on);
      if (g.wet(px, pz, g.y(px, pz, y))) break;
      for (const h of ways.roadsNear(px, pz, 8, rideable).slice(0, 2)) {
        const k = h.dx * dx + h.dz * dz < 0 ? -1 : 1, a = yawFromDir(h.dx * k, h.dz * k);
        let dry = true;
        for (let t = 1; t < h.dist && dry; t += 1) { const qx = px + ((h.x - px) * t) / h.dist, qz = pz + ((h.z - pz) * t) / h.dist; dry = !g.wet(qx, qz, g.y(qx, qz, y)); }
        if (dry && ok(h.x, h.z, a) && sound(g, h.x, h.z, a, fit, y)) return { x: h.x, z: h.z, yaw: a };
      }
      for (const turn of [0, 0.8, -0.8, 1.57, -1.57]) {
        const a = wrapAngle(out + turn);
        if (ok(px, pz, a) && sound(g, px, pz, a, fit, y)) return { x: px, z: pz, yaw: a };
      }
    }
  }
  return null;
}
