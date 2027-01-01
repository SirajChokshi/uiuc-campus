import type { Road } from '../../../core/data.ts';
import { yawForward, type Geo } from '../../../core/geo.ts';

type Free = (x: number, z: number, yaw: number) => boolean;
interface Size { w: number; l: number; h?: number }
interface Outline { x: number; z: number; yaw: number; w: number; d: number; h: number }
type Kind = 'parked';
interface Rule { check(f: Outline, kind: Kind): string | null; walkGap?(x: number, z: number, max?: number): number }

const REFUSALS = 400;

export function ruleOf(world: object | undefined): Rule | null {
  const p = (world as { placement?: Partial<Rule> } | undefined)?.placement;
  return typeof p?.check === 'function' ? (p as Rule) : null;
}

const outline = (s: Size, x: number, z: number, yaw: number): Outline => ({ x, z, yaw, w: s.w, d: s.l, h: s.h ?? 1.5 });

export function sited<T>(world: object | undefined, size: Size, free: Free, find: (free: Free) => T | null): T | null {
  const rule = ruleOf(world);
  if (!rule) return find(free);
  let refused = 0;
  const at = find((x, z, yaw) => {
    if (refused >= REFUSALS) return false;
    if (!free(x, z, yaw)) return false;
    if (!rule.check(outline(size, x, z, yaw), 'parked')) return true;
    refused++;
    return false;
  });
  return at ?? (refused ? find(free) : null);
}

const FOOTING = /sidewalk|paver|brick|limestone/;
const CLEAR = 0.25;

export function sitedBike<T>(world: object | undefined, size: Size, free: Free, find: (free: Free) => T | null): T | null {
  const rule = ruleOf(world);
  if (!rule) return find(free);
  const ground = (world as { surfaceAt?(x: number, z: number): string }).surfaceAt;
  const keep = size.w / 2 + CLEAR, reach = Math.max(0, size.l / 2 - size.w / 2);
  const off = (x: number, z: number) => {
    const g = rule.walkGap?.(x, z, keep + 0.1);
    return !(g !== undefined && g < keep) && !FOOTING.test(ground?.call(world, x, z) ?? '');
  };
  let refused = 0;
  const at = find((x, z, yaw) => {
    if (refused >= REFUSALS) return false;
    const fx = -Math.sin(yaw) * reach, fz = -Math.cos(yaw) * reach;
    if (off(x, z) && off(x + fx, z + fz) && off(x - fx, z - fz)) {
      if (!free(x, z, yaw)) return false;
      if (!rule.check(outline(size, x, z, yaw), 'parked')) return true;
    }
    refused++;
    return false;
  });
  return at ?? sited(world, size, free, find);
}

type Ways = Pick<Geo, 'roadsNear' | 'height'>;
interface Ground { surfaceAt?(x: number, z: number, nearY?: number): string }

const isWalk = (r: Road) => (r.kind === 'footway' || r.kind === 'path' || r.kind === 'steps' || r.kind === 'cycleway') && !r.tunnel && !r.bridge;
const WIDE = 6, SPAN = 24;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function siteGround(world: Ground | undefined, geo: Ways): object | undefined {
  if (!world || ruleOf(world)) return world;
  const surfaceAt = (x: number, z: number) => world.surfaceAt?.(x, z, geo.height(x, z)) ?? '';
  let cx = Infinity, cz = Infinity;
  const segs: number[] = [];
  const rim = (x: number, z: number) => {
    if (Math.hypot(x - cx, z - cz) > SPAN) {
      cx = x; cz = z; segs.length = 0;
      const reach = SPAN + WIDE + 4;
      for (const { road } of geo.roadsNear(x, z, reach, isWalk)) for (let i = 0; i + 1 < road.points.length; i++) {
        const [ax, az] = road.points[i], dx = road.points[i + 1][0] - ax, dz = road.points[i + 1][1] - az;
        if (Math.hypot(ax + dx / 2 - x, az + dz / 2 - z) < reach + Math.hypot(dx, dz) / 2) segs.push(ax, az, dx, dz, road.width / 2);
      }
    }
    let best = Infinity;
    for (let i = 0; i < segs.length; i += 5) {
      const ox = x - segs[i], oz = z - segs[i + 1], dx = segs[i + 2], dz = segs[i + 3];
      const t = Math.max(0, Math.min(1, (ox * dx + oz * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(ox - dx * t, oz - dz * t) - segs[i + 4]);
    }
    return best;
  };
  const walkGap = (x: number, z: number, max = 2) => {
    const g = Math.max(0, Math.min(max, rim(x, z))), near = Math.min(max, 1) * 0.8;
    if (g < 0.2) return g;
    for (const [a, b] of AROUND) if (surfaceAt(x + a * near, z + b * near) === 'sidewalk') return 0;
    return g;
  };
  const check = ({ x, z, yaw, w, d }: Outline) => {
    const near = rim(x, z) < Math.hypot(w, d) / 2, [fx, fz] = yawForward(yaw), n = Math.max(2, Math.ceil(d));
    for (let i = 0; i <= n; i++) for (let k = -1; k <= 1; k++) {
      const u = (k * w) / 2, v = (i / n - 0.5) * d, px = x + fx * v - fz * u, pz = z + fz * v + fx * u;
      if ((near && rim(px, pz) < -0.3) || surfaceAt(px, pz) === 'sidewalk') return 'walk';
    }
    return null;
  };
  return { placement: { check, walkGap }, surfaceAt };
}
