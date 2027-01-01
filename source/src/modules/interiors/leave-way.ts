
import type { XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import { edgeDist, inRect, segDist } from './geom.ts';
import { gap, levelOf, locate, roomIn, type HeroExit, type HeroLevel, type HeroRoom, type HeroSpec } from './hero-spec.ts';

const NEAR = 2.3;
const SIDE = 1.2, LAND = 1.0, DOOR = 1.6;
const THROUGH = 0.5;
const SURE = 0.5;
const STEP = 0.1;
const BESIDE = 1.6, STAIR = 0.8;

const roomAtHeight: (l: HeroLevel, x: number, z: number, y?: number) => HeroRoom | null = roomIn;

export function leaveAt(x: Pick<HeroExit, 'at' | 'inside'>): XZ {
  const d = gap(x.at.at, x.inside.at), k = d ? Math.min(1, d) / d : 0;
  return [x.at.at[0] + (x.inside.at[0] - x.at.at[0]) * k, x.at.at[1] + (x.inside.at[1] - x.at.at[1]) * k];
}

export const leaveRadius = (x: Pick<HeroExit, 'at' | 'inside'>) => Math.max(NEAR, gap(x.at.at, x.inside.at) - 0.6);

export interface LeaveWay {
  at: XZ;
  radius: number;
  rooms: ReadonlySet<HeroRoom>;
  covers(x: number, z: number, y?: number, pad?: number): boolean;
}

function roomsOn(spec: HeroSpec, x: HeroExit, a: XZ, b: XZ) {
  const l = levelOf(spec, x.at.level), out = new Set<HeroRoom>();
  if (!l) return out;
  const n = Math.max(1, Math.ceil(gap(a, b) / STEP)), run = gap(a, b) / n, seen = new Map<HeroRoom, number>();
  let first: HeroRoom | null = null, last: HeroRoom | null = null;
  for (let i = 0; i <= n; i++) {
    const r = roomAtHeight(l, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, x.at.y + ((x.inside.y - x.at.y) * i) / n);
    if (!r) continue;
    first ??= r; last = r;
    seen.set(r, (seen.get(r) ?? 0) + run);
  }
  for (const [r, d] of seen) if (d >= THROUGH) out.add(r);
  if (first) out.add(first);
  if (last) out.add(last);
  const end = levelOf(spec, x.inside.level);
  const land = end && roomAtHeight(end, b[0], b[1], x.inside.y);
  if (land) out.add(land);
  return out;
}

export const leaveOpen = (w: LeaveWay, x: number, z: number, y?: number) => Math.hypot(x - w.at[0], z - w.at[1]) > w.radius || w.covers(x, z, y);

export function leaveWay(spec: HeroSpec, x: HeroExit, shift: XZ = [0, 0], spread = 0, width = x.width): LeaveWay {
  const a: XZ = [x.at.at[0] + shift[0], x.at.at[1] + shift[1]], b: XZ = [x.inside.at[0], x.inside.at[1]];
  const p = leaveAt(x), at: XZ = [p[0] + shift[0], p[1] + shift[1]], radius = Math.max(leaveRadius(x), gap(at, b) + 0.4);
  const d = gap(a, b), short = gap(x.at.at, x.inside.at) - 0.6 <= NEAR;
  const rooms = roomsOn(spec, x, a, b);
  for (const r of roomsOn(spec, x, x.at.at, b)) rooms.add(r);
  const [fx, fz] = yawForward(x.at.yaw), wide = Math.max(DOOR, Math.min(3.2, width / 2 + 0.3), spread);
  const beside: XZ[] = [...(spec.hops ?? []), ...(spec.stairs ?? [])].flatMap((h) => [h.at, h.to])
    .filter((q) => q && q.level === x.at.level && gap(q.at, at) <= radius + BESIDE && segDist(q.at[0], q.at[1], a, b).d > 0.8).map((q) => q.at);
  const l = levelOf(spec, x.at.level);
  const stairs = (l?.rooms ?? []).filter((q) => !rooms.has(q) && /stair/i.test(q.room.kind) && inRect(q.box, at[0], at[1], radius + 1));
  const roomAt = (u: number, v: number, y?: number) => {
    if (y !== undefined && Number.isFinite(y)) {
      const q = locate(spec, u, y, v, l);
      return q.r && roomIn(q.l, u, v) ? q.r : null;
    }
    return l ? roomAtHeight(l, u, v, x.at.y) : null;
  };
  return {
    at, radius, rooms,
    covers(u, v, y, pad = 0) {
      if (Math.hypot(u - at[0], v - at[1]) > radius + pad) return false;
      const s = segDist(u, v, a, b), inward = (a[0] - u) * fx + (a[1] - v) * fz, aside = Math.abs((u - a[0]) * fz - (v - a[1]) * fx);
      if (!short) {
        const k = Math.min(1, (s.t * d) / 2.5), half = s.t * d > 2.5 ? SIDE + ((LAND - SIDE) * (s.t * d - 2.5)) / Math.max(0.1, d - 2.5) : wide + (SIDE - wide) * k;
        const byDoor = inward > -1.5 && inward < 1.2 && aside <= wide + pad;
        if (s.d > half + pad && !byDoor) return false;
        if (s.d > SURE && (beside.some((q) => Math.hypot(u - q[0], v - q[1]) <= BESIDE) || stairs.some((q) => edgeDist(q.room.polygon, u, v) < STAIR))) return false;
      }
      if (!rooms.size) return true;
      const r = roomAt(u, v, y);
      if (r) return rooms.has(r) || Math.hypot(u - b[0], v - b[1]) <= 0.1;
      if (s.d <= SURE) return true;
      for (const q of rooms) if (edgeDist(q.room.polygon, u, v) <= 0.6 + pad) return true;
      return inward < 0.5 && aside <= wide + pad;
    },
  };
}

export const spareOpen = (spec: HeroSpec, radius: number) => {
  const spare = spareWay(spec, radius), at = spec.spawn.at;
  return (x: number, z: number, y?: number) => Math.hypot(x - at[0], z - at[1]) > radius || spare(x, z, y);
};

export function spareWay(spec: HeroSpec, radius: number) {
  const l = levelOf(spec, spec.spawn.level), at = spec.spawn.at, own = l ? roomAtHeight(l, at[0], at[1], spec.spawn.y) : null;
  return (u: number, v: number, y?: number, pad = 0) => {
    const d = Math.hypot(u - at[0], v - at[1]);
    if (d > radius + pad) return false;
    if (!l || !own || d <= SURE) return true;
    const q = y !== undefined && Number.isFinite(y) ? locate(spec, u, y, v, l) : { l, r: roomAtHeight(l, u, v, spec.spawn.y) };
    const r = q.r && roomIn(q.l, u, v);
    return r ? r === own : edgeDist(own.room.polygon, u, v) <= 0.6 + pad;
  };
}
