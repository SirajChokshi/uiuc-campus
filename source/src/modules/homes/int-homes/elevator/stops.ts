import type { Polygon, XZ } from '../../../../core/data.ts';
import { inPolygon, ringArea, yawForward } from '../../../../core/geo.ts';
import { withElevators } from '../../../interiors/int-interiors/elevator-links.ts';

export interface HomeStop {
  shaft: string; level: number;
  at: XZ;
  y: number;
  yaw: number;
  width: number;
  land: XZ;
  room: string;
  cab?: { width: number; depth: number; height: number; panels: string[] };
}

export const boardAt = (s: HomeStop): XZ => (s.cab ? [s.at[0] + Math.sin(s.yaw) * s.cab.depth / 2, s.at[1] + Math.cos(s.yaw) * s.cab.depth / 2] : s.land);

export function inHomeCab(s: HomeStop, x: number, z: number) {
  if (!s.cab) return false;
  const [ox, oz] = yawForward(s.yaw), dx = x - s.at[0], dz = z - s.at[1], d = -(dx * ox + dz * oz);
  return d > -0.15 && d < s.cab.depth + 0.15 && Math.abs(dz * ox - dx * oz) < s.cab.width / 2 + 0.15;
}

const OUT = 0.9, BODY = 0.35;
const TRIES: readonly XZ[] = [[OUT, 0], [1.1, 0], [0.75, 0], [OUT, 0.25], [OUT, -0.25], [1.3, 0], [1.2, 0.4], [1.2, -0.4], [1.5, 0]];

const EAST = -Math.PI / 2;
const KNOWN: Record<string, readonly { shaft: string; level: number; at: XZ; yaw: number; width: number }[]> = {
  weston: [
    { shaft: 'weston', level: 0, at: [-28.89, 15.9], yaw: EAST, width: 1.1 },
    { shaft: 'weston', level: 1, at: [-28.99, 15.75], yaw: EAST, width: 1.07 },
    { shaft: 'weston', level: 2, at: [-28.99, 15.75], yaw: EAST, width: 1.07 },
    { shaft: 'weston', level: 3, at: [-28.99, 15.75], yaw: EAST, width: 1.07 },
  ],
};

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? v as Obj : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.slice(0, n).every(fin);

export function homeStops(extra: unknown): HomeStop[] {
  const x = obj(extra), raw: readonly Obj[] = Array.isArray(x.elevators) ? list(x.elevators) : KNOWN[String(x.homeId)] ?? [];
  if (raw.length < 2) return [];
  const floors = new Map(list(x.floors).filter((f) => fin(f.level)).map((f) => [f.level as number, fin(f.y) ? f.y : 0]));
  const area = (r: Obj) => Math.abs(ringArea((r.polygon as Polygon)[0]));
  const rooms = list(x.rooms).filter((r) => Array.isArray(r.polygon) && Array.isArray(r.polygon[0])).sort((a, b) => area(a) - area(b));
  const boxes = [obj(obj(x.collision).outside), ...list(obj(x.collision).floors)].flatMap((g) => list(g.boxes))
    .filter((b) => nums(b.center, 3) && nums(b.size, 3) && b.kind !== 'ceiling')
    .map((b) => ({ c: b.center as number[], s: b.size as number[], yaw: fin(b.yaw) ? b.yaw : 0 }));
  const doors = list(x.doors).map((d) => d.hinge).filter((h): h is number[] => nums(h, 3));
  const clear = (u: number, y: number, v: number) => !doors.some((d) => Math.abs(d[1] - y) < 1 && Math.hypot(d[0] - u, d[2] - v) < 1.2)
    && !boxes.some(({ c, s, yaw }) => {
      if (c[1] + s[1] / 2 < y + 0.2 || c[1] - s[1] / 2 > y + 1.8) return false;
      const cs = Math.cos(yaw), sn = Math.sin(yaw), dx = u - c[0], dz = v - c[2];
      return Math.hypot(Math.max(0, Math.abs(dx * cs - dz * sn) - s[0] / 2), Math.max(0, Math.abs(dx * sn + dz * cs) - s[2] / 2)) < BODY;
    });

  const out: HomeStop[] = [];
  for (const o of raw) {
    const shaft = String(o.shaft ?? ''), level = o.level;
    if (!shaft || !fin(level) || !fin(o.yaw) || !nums(o.at, 2) || !floors.has(level)) continue;
    if (out.some((s) => s.shaft === shaft && s.level === level)) continue;
    const at: XZ = [o.at[0], o.at[1]], y = fin(o.y) ? o.y : floors.get(level)!, [ox, oz] = yawForward(o.yaw);
    const here = rooms.filter((r) => (fin(r.level) ? r.level : 0) === level);
    const roomAt = (u: number, v: number) => here.find((r) => inPolygon(r.polygon as Polygon, u, v));
    const room = roomAt(at[0] + ox * OUT, at[1] + oz * OUT);
    if (!room) continue;
    const land = TRIES.map(([d, a]): XZ => [at[0] + ox * d - oz * a, at[1] + oz * d + ox * a])
      .find(([u, v]) => inPolygon(room.polygon as Polygon, u, v) && clear(u, y, v));
    const panels = Array.isArray(o.panels) ? o.panels.filter((n): n is string => typeof n === 'string' && !!n) : [];
    const cab = panels.length && fin(o.cabWidth) && fin(o.cabDepth) && fin(o.height) ? { width: o.cabWidth, depth: o.cabDepth, height: o.height, panels } : undefined;
    if (land) out.push({ shaft, level, at, y, yaw: o.yaw, width: fin(o.width) ? o.width : 1.1, land, room: String(room.id), ...(cab && { cab }) });
  }
  return out.filter((s) => out.some((q) => q !== s && q.shaft === s.shaft)).sort((a, b) => a.y - b.y);
}

export function stopsFrom(stops: readonly HomeStop[], s: HomeStop): number[] {
  const reached = new Set([s.level]);
  for (const k of withElevators({ elevators: stops.filter((q) => q.shaft === s.shaft) })) { reached.add(k.from as number); reached.add(k.to as number); }
  reached.delete(s.level);
  return [...reached].sort((a, b) => a - b);
}
