import type { HeroSpec } from '../modules/interiors/hero-spec.ts';
import type { Any } from './api.ts';

interface V3 { x: number; y: number; z: number }
interface Way { spec: HeroSpec; at: V3; nx: number; nz: number }

export interface Out { x: number; y: number | null; z: number; far: number; interior: string; building: string }

const STEP = 2;
export const NEAR = 30, FAR = 45;
const STICK = 6;

const spot = (x: number, y: number | null, z: number, nx: number, nz: number, far: number, interior: string, building: string): Out =>
  ({ x: x + nx * STEP, y: y === null ? null : y + 1.7, z: z + nz * STEP, far, interior, building });
const ofWay = (d: Way, p: V3) => spot(d.at.x, d.at.y, d.at.z, d.nx, d.nz, Math.hypot(d.at.x - p.x, d.at.z - p.z), d.spec.id, d.spec.b?.id ?? '');

export function wayOut(I: Any, p: V3, was: Out | null = null): Out | null {
  if (!I) return null;
  const W = I.walkIn, now: Way | undefined = W?.now?.door;
  if (now?.spec && now.at) return ofWay(now, p);
  const spec: HeroSpec | undefined = I.hero?.spec;
  if (spec?.exits?.length) {
    let best: Out | null = null, low = Infinity;
    for (const x of spec.exits) {
      const far = Math.hypot(x.inside.at[0] - p.x, x.inside.at[1] - p.z) + Math.abs(x.inside.y - p.y) * 2;
      const o = spot(x.at.at[0], x.at.y, x.at.at[1], -Math.sin(x.at.yaw), -Math.cos(x.at.yaw), far, spec.id, spec.b?.id ?? '');
      const cost = far - (was && Math.hypot(was.x - o.x, was.z - o.z) < 3 ? STICK : 0);
      if (cost < low) { low = cost; best = o; }
    }
    return best;
  }
  const e = I.from, b = I.inside?.building?.id;
  if (!b || !e?.at || !Number.isFinite(e.at[0] + e.at[1])) return null;
  const yaw = Number.isFinite(e.yaw) ? e.yaw : 0;
  return spot(e.at[0], Number.isFinite(e.doorY) ? e.doorY : null, e.at[1], -Math.sin(yaw), -Math.cos(yaw), Math.hypot(e.at[0] - p.x, e.at[1] - p.z), '', b);
}
