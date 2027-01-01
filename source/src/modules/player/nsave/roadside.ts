import { playBounds } from '../../../cutover/build-bounds.ts';
import type { Road } from '../../../core/data.ts';
import { isDrivable, yawForward, type RoadHit } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import { spawnGuard } from '../../../core/spawn-guard.ts';
import type { SavedPosition } from '../../../core/state.ts';
import type { Ctx } from '../../../core/types.ts';

const r2 = (v: number) => Math.round(v * 100) / 100;
const DOWN = { x: 0, y: -1, z: 0 }, ID = { x: 0, y: 0, z: 0, w: 1 };
const SOLID = GROUP.static | GROUP.prop;
const street = (r: Road) => isDrivable(r) && r.kind !== 'service';
const traffic = (r: Road) => isDrivable(r) || r.kind === 'rail';
const half = (r: Road) => (r.width || 6) / 2;
const within = (h: RoadHit, pad: number) => h.dist < half(h.road) + pad;
const PAVED = /sidewalk|paver|concrete|brick|plaza|stone/;
let body: RAPIER.Capsule | undefined;

export function roadside(ctx: Ctx, at: SavedPosition, y: number): SavedPosition {
  try { return beside(ctx, at, y); } catch { return at; }
}

function beside(ctx: Ctx, at: SavedPosition, y: number): SavedPosition {
  const { geo, physics } = ctx, W = ctx.services.world;
  if (!geo?.roadsNear || !W?.surfaceAt) return at;
  const near = geo.roadsNear(at.x, at.z, 45, traffic);
  const on = near.find((h) => street(h.road) && within(h, 0.3));
  if (!on || geo.buildingAt(at.x, at.z)) return at;
  const g0 = W.groundY(at.x, at.z);
  if (near.some((h) => (h.road.bridge || h.road.tunnel || h.road.layer) && within(h, 20)) || Math.abs(g0 - y) > 1.5) return at;

  const carriage = (x: number, z: number) => !!W.concreteRoadAt?.(x, z) || geo.roadsNear(x, z, 25, traffic).some((h) => within(h, 0.8));
  const stalls = W.parkingStalls?.(at.x, at.z, 40) ?? [];
  const guard = spawnGuard(ctx), b = playBounds(ctx.data?.manifest?.bounds);
  const open = (x: number, z: number): number | undefined => {
    if (b && (x < b.minX + 5 || x > b.maxX - 5 || z < b.minZ + 5 || z > b.maxZ - 5)) return undefined;
    if (carriage(x, z) || geo.buildingAt(x, z) || W.cuts?.at(x, z) || stalls.some((s) => Math.hypot(s.x - x, s.z - z) < 2.5)) return undefined;
    const g = W.groundY(x, z);
    if (Math.abs(g - g0) > 1.2 || /water/.test(W.surfaceAt(x, z, g))) return undefined;
    if (!physics) return g;
    const hit = physics.raycast({ x, y: g + 1, z }, DOWN, 2, GROUP.ground | GROUP.static);
    if (!hit || hit.dist <= 0 || Math.abs(hit.normal.y) < 0.8 || Math.abs(hit.point.y - g) > 0.4) return undefined;
    const f = hit.point.y;
    body ??= new RAPIER.Capsule(0.35, 0.45);
    if (physics.world.intersectionWithShape({ x, y: f + 1.15, z }, ID, body, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.player, SOLID))) return undefined;
    const len = Math.hypot(x - at.x, z - at.z) || 1, dir = { x: (x - at.x) / len, y: 0, z: (z - at.z) / len };
    if (physics.raycast({ x: at.x, y: Math.max(g0, f) + 0.5, z: at.z }, dir, len, GROUP.static)) return undefined;
    return guard.inside(x, f, z) ? undefined : f;
  };

  const [fx, fz] = yawForward(at.yaw);
  const rx = -on.dz, rz = on.dx, across = (at.x - on.x) * rx + (at.z - on.z) * rz;
  const first = Math.abs(across) > 0.5 ? Math.sign(across) : rx * -fz + rz * fx >= 0 ? 1 : -1;
  let spare: SavedPosition | undefined;
  for (const side of [first, -first]) {
    for (const along of [0, 4, -4, 9, -9, 16, -16]) {
      for (let d = half(on.road) + 1.2; d <= half(on.road) + 9; d += 0.8) {
        const x = on.x + rx * side * d + on.dx * along, z = on.z + rz * side * d + on.dz * along;
        const paved = PAVED.test(W.surfaceAt(x, z));
        if (!paved && spare) continue;
        if (open(x, z) === undefined) continue;
        const spot = { x: r2(x), z: r2(z), yaw: at.yaw };
        if (paved) return spot;
        spare = spot;
      }
    }
    if (spare) return spare;
  }
  return at;
}
