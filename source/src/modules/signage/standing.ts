import type { Prop, XZ } from '../../core/data.ts';
import type { Obstacle } from './trucks.ts';

export const ROOM = 1.5;
const VIEW = 4, BEHIND = 3.5;
const DEEP = 0.25;

export interface Standing extends Obstacle { tall?: boolean; tree?: boolean }

export function cover(x: number, z: number, yaw: number, w: number, d: number, tall = false): Standing[] {
  const long = Math.max(w, d), short = Math.min(w, d), r = Math.max(0.2, short / 2);
  const ux = w >= d ? Math.cos(yaw) : Math.sin(yaw), uz = w >= d ? -Math.sin(yaw) : Math.cos(yaw);
  const run = Math.max(0, long - 2 * r), n = Math.min(200, Math.ceil(run / Math.max(r, 0.6)));
  const out: Standing[] = [];
  for (let i = 0; i <= n; i++) {
    const u = n ? (i / n - 0.5) * run : 0;
    out.push({ x: x + ux * u, z: z + uz * u, r, tall });
  }
  return out;
}

const FLAT = /manhole|crossing|crosswalk|marking|decal|drain|power_line|cable/;
export const flat = (kind: string) => FLAT.test(kind);

export const mapped = (p: Prop): Standing[] => (flat(p.kind) ? [] : [{ x: p.at[0], z: p.at[1], r: Math.min(p.radius ?? (/tree/.test(p.kind) ? 0.3 : /bench|rack/.test(p.kind) ? 1 : 0.3), 6), tall: /tree/.test(p.kind), tree: /tree/.test(p.kind) }]);

interface Frame { tx: number; tz: number; nx: number; nz: number }

export function clearAround(things: readonly Standing[], f: Frame, [x, z]: XZ, half: number, room = ROOM): boolean {
  for (const o of things) {
    const dx = o.x - x, dz = o.z - z, u = Math.max(0, Math.abs(dx * f.tx + dz * f.tz) - half), d = dx * f.nx + dz * f.nz;
    if (Math.hypot(u, Math.max(0, Math.abs(d) - DEEP)) < o.r + room) return false;
    if (o.tall && d > 0 && d < VIEW && u < o.r + 0.3) return false;
    if (o.tree && d <= 0 && d > -BEHIND && u < o.r + 0.3) return false;
  }
  return true;
}

export function wider(): [number, number][] {
  const out: [number, number][] = [];
  for (let i = -12; i <= 12; i++) for (const o of [2, 3, 4.5, 6, 7.5, 9, 11]) out.push([i * 1.3, o]);
  const cost = ([u, o]: [number, number]) => Math.abs(u) + Math.abs(o - 3) * 1.5;
  return out.sort((a, b) => cost(a) - cost(b));
}
