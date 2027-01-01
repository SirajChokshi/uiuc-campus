
import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { InsetCut, type InsetVolume } from '../../../core/insets.ts';

export const SILL = 0.25;
const LANDING = 1.5, RISE = 0.45;
const NEAR_DOOR = 0.3;
const NEAR_FLOOR = 6;

interface Door { at: XZ; doorY?: number }

type Raw = Record<string, unknown>;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const vec = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.slice(0, n).every(num);

function gap(r: readonly XZ[], [x, z]: XZ) {
  if (inPolygon([r as XZ[]], x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], dx = r[i][0] - ax, dz = r[i][1] - az, l = dx * dx + dz * dz;
    const k = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(x - ax - k * dx, z - az - k * dz));
  }
  return best;
}
export const touch = (a: InsetVolume, b: InsetVolume) => a.polygon.some((p) => gap(b.polygon, p) < 0.1) || b.polygon.some((p) => gap(a.polygon, p) < 0.1);

const portalsOf = (x: Raw) => ((Array.isArray(x.portals) ? x.portals : x.portals ? [x.portals] : []) as (Raw | null)[]).flatMap((q) => (q && vec(q.at, 3) ? [q.at] : []));

export function placedDoors(extra: Raw): XZ[] {
  const x = (extra.storefront ?? {}) as Raw, p = Array.isArray(extra.placements) ? (extra.placements[0] as Raw | null) : null;
  if (!p || !vec(p.at, 2) || !num(p.yaw)) return [];
  const [ox, , oz] = vec(x.pivot, 3) ? x.pivot : [0, 0, 0], at = portalsOf(x);
  if (!at.length && num(x.door_x)) at.push([x.door_x, 0, oz]);
  const co = Math.cos(p.yaw), si = Math.sin(p.yaw), [px, pz] = p.at;
  return at.map(([mx, , mz]) => { const u = mx - ox, w = mz - oz; return [px + u * co + w * si, pz - u * si + w * co]; });
}

function doorsOf(extra: Raw, entrances: readonly Door[]): XZ[] {
  const placed = placedDoors(extra);
  if (placed.length) return placed;
  const x = (extra.storefront ?? {}) as Raw, p = Array.isArray(extra.placements) ? (extra.placements[0] as Raw | null) : null;
  const oy = vec(x.pivot, 3) ? x.pivot[1] : 0, at = portalsOf(x);
  if (!(p && vec(p.at, 2) && num(p.yaw)) && at.length && at.every((q) => q[1] - oy <= SILL)) return [];
  return entrances.map((e) => e.at);
}

const FLUSH = 0.15;

export function doorsOnWall(extra: Raw): boolean {
  const x = (extra.storefront ?? {}) as Raw, oz = vec(x.pivot, 3) ? x.pivot[2] : 0, at = portalsOf(x);
  return at.length > 0 && at.every((q) => q[2] - oz < FLUSH);
}

export function said(extra: Raw, volumes: readonly InsetVolume[], field: 'walk' | 'door' = 'walk'): (boolean | undefined)[] {
  const given = (((extra.storefront as Raw).wall_cut as Raw).volumes as (Raw | null)[]).filter((q): q is Raw => !!q && typeof q[field] === 'boolean' && Array.isArray(q.polygon) && vec(q.polygon[0], 2));
  return volumes.map((v) => given.find((q) => q.bottom === v.bottom && q.top === v.top && gap(v.polygon, (q.polygon as XZ[])[0]) < 1e-3)?.[field] as boolean | undefined);
}

export function walkable(volumes: readonly InsetVolume[], ground: (x: number, z: number) => number, doors: readonly XZ[], walk: readonly (boolean | undefined)[] = [], floors: readonly Door[] = []): InsetVolume[] {

  const floor = (v: InsetVolume) => Math.max(...v.polygon.map(([x, z]) => ground(x, z)), ...floors.filter((d) => num(d.doorY) && d.doorY < v.top - 1.5 && gap(v.polygon, d.at) <= NEAR_FLOOR).map((d) => d.doorY!));
  const rise = volumes.map((v) => v.bottom - floor(v));
  const open = volumes.map((v, i) => walk[i] ?? (rise[i] <= SILL || (rise[i] <= LANDING && doors.some((d) => gap(v.polygon, d) <= NEAR_DOOR))));
  for (let more = true; more;) {
    more = false;
    volumes.forEach((v, i) => {
      if (open[i] || walk[i] === false) return;
      if (volumes.some((o, j) => open[j] && v.bottom - o.bottom <= RISE && v.top > o.bottom && touch(v, o))) open[i] = more = true;
    });
  }
  return volumes.filter((_, i) => open[i]);
}

const ways = new WeakMap<InsetCut, InsetCut | null>();

export function settleWays(cut: InsetCut, extra: Raw, ground: ((x: number, z: number) => number) | undefined, entrances: readonly Door[] = []) {
  if (!ground) return;
  const p = Array.isArray(extra.placements) ? (extra.placements[0] as Raw | null) : null, lift = p && num(p.y_offset) ? Math.max(0, p.y_offset) : 0;
  const kept = walkable(cut.volumes, (x, z) => ground(x, z) + lift, doorsOf(extra, entrances), said(extra, cut.volumes), entrances);
  if (kept.length === cut.volumes.length) return;
  ways.set(cut, kept.length ? new InsetCut(cut.id, { building: cut.building, host: null, volumes: kept }, [0, 0, 0], [], true) : null);
}

export const wayOf = (cut: InsetCut): InsetCut | null => (ways.has(cut) ? ways.get(cut)! : cut);
