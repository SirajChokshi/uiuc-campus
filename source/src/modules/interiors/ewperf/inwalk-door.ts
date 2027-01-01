import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, type Physics } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorsEntrance } from '../api.ts';
import { BODY, Shell, gapTo, solid, type Solid } from '../climb/clear-b-body.ts';
import { stepOf } from '../hero-site.ts';
import { admitsDoor } from '../hillclimb/walkin-kinds-rules.ts';
import type { Exit, Plan } from '../plan.ts';
import { doorY, doorstepFor } from '../threshold.ts';
import { STEP_AT, levels } from './inwalk-level.ts';
import { aside, depth, lay, middle, onWay, pointAt, pointOn, turns, type Half, type Way } from './inwalk-way.ts';

export const SIDE = 2.5, DEEP = 3, UP = 1.5, DOWN = 1.5;
const SQUARE = 0.9;
const INNER = [1.2, 1.5, 1.8, 2.2, 1.0], OUTER = [1.1, 1.4, 1.8, 2.2, 0.9];
const ROOM = BODY + 0.08;


export function walkable(e: InteriorsEntrance) {
  return !!e?.at && Number.isFinite(e.yaw) && admitsDoor(e)
    && doorY(e) === undefined && !e.level && !stepOf(e);
}
export const walkableKind = (b: Building) => !b.landmark;

export interface Doorway {
  b: Building;
  e: Entrance; door: Entrance;
  exit: Exit;
  out: Half; in: Half;
  half: number;
  width: number;
  way: Way;
  turn: ReturnType<typeof turns>;
  fitted: boolean;
  sill?: number;
}

export interface Face { x: number; z: number; nx: number; nz: number; width: number; y?: number }

export function doorsKnown(ctx: Pick<Ctx, 'services'>, b: Building, e: Entrance) {
  const B = ctx.services.buildings, q = b.entrances?.[0] ?? e;
  try { return !B?.drawsDoor || B.drawsDoor(b.id, q) !== undefined || B.movedDoorstep?.(b.id, q) !== undefined; } catch { return true; }
}

export function faceOf(ctx: Pick<Ctx, 'services'>, b: Building, e: Entrance, at: XZ): Face {
  const S = ctx.services, step = doorstepFor(e);
  let [nx, nz] = yawForward(step?.yaw ?? e.yaw), x = at[0] - nx * 0.5, z = at[1] - nz * 0.5, width = Math.min(e.width ?? 1.4, 2.4);
  const near = (p: XZ, fx: number, fz: number, r: number) => Math.hypot(p[0] - at[0], p[1] - at[1]) < r && fx * nx + fz * nz > 0.8;
  try {
    const l = S.buildings?.drawnLeaves?.(b.id, e.at, at);
    if (l && l.leaf !== 'overhead') {
      const [fx, fz] = yawForward(l.yaw);
      if (near(l.at, fx, fz, 3)) return { x: l.at[0], z: l.at[1], nx: fx, nz: fz, width: l.width, y: l.y };
    }
    let best = 2.5;
    for (const f of S.signage?.forBuilding?.(b.id) ?? []) {
      if (f.mode !== 'full' && f.mode !== 'office') continue;
      const d = f.drawnDoor;
      if (!d?.drawn || !d.at || !Number.isFinite(d.yaw)) continue;
      const [fx, fz] = yawForward(d.yaw), g = Math.hypot(d.at[0] - at[0], d.at[1] - at[1]);
      if (g < best && near(d.at, fx, fz, 2.5)) { best = g; [x, z] = d.at; nx = fx; nz = fz; width = d.width || width; }
    }
  } catch {   }
  return { x, z, nx, nz, width };
}

export function innerHalf(plan: Plan, x: Exit, y: number, shell = new Shell(plan)): Half | null {
  const d = x.door, [ax, az] = d.at, [ix, iz] = d.n;
  if (d.w < 0.8) return null;
  const props: Solid[] = [];
  for (const it of plan.items) {
    if (!it.solid || it.y > 1.7 || Math.hypot(it.x - ax, it.z - az) > 3 + Math.max(it.w, it.d)) continue;
    if (it.parts) { const c = Math.cos(it.yaw), s = Math.sin(it.yaw); for (const [px, pz, w, h, dd] of it.parts) if (it.y + h > 0.3) props.push(solid(it.x + px * c + pz * s, it.z - px * s + pz * c, w, dd, it.yaw)); }
    else props.push(solid(it.x, it.z, it.w, it.d, it.yaw));
  }
  const at = (r: number, o: number): XZ => [ax + ix * r + iz * o, az + iz * r - ix * o];
  const room = (r: number, o: number) => {
    const [px, pz] = at(r, o);
    let m = shell.room(px, pz, 1);
    for (const p of props) m = Math.min(m, gapTo(p, px, pz));
    return m;
  };
  for (const o of [0, 0.4, -0.4, 0.8, -0.8]) for (const r of INNER) {
    const k = plan.grid.idx(...at(r, o));
    if (k < 0 || plan.cellRoom[k] < 0 || !plan.reach[k] || room(r, o) < ROOM) continue;
    let clear = true;
    for (let q = 0.65; q < r && clear; q += 0.15) clear = room(q, (o * q) / r) >= BODY;
    if (!clear) continue;
    const [wx, wz] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax - ix, az - iz), n = Math.hypot(ox - wx, oz - wz) || 1;
    const moved = (plan.floor as { seated?: { by: number } } | undefined)?.seated?.by;
    return { x: wx, y, z: wz, nx: (ox - wx) / n, nz: (oz - wz) / n, reach: r, ...(o && { lean: o }), ...(moved && { moved }) };
  }
  return null;
}

export const climbs = (rise: number, moved = 0): boolean => (rise <= UP && rise >= -DOWN) || (!!moved && Math.abs(rise) <= UP && climbs(rise - moved));

export function meets(out: Half, inn: Half) {
  if (out.nx * inn.nx + out.nz * inn.nz < SQUARE) return false;
  const rise = inn.y - out.y;
  return Math.abs(aside(inn, out.x, out.z)) <= SIDE && Math.abs(depth(inn, out.x, out.z)) <= DEEP && climbs(rise, inn.moved);
}

export function doorway(b: Building, e: Entrance, door: Entrance, exit: Exit, face: Face, inn: Half, ground: number): Doorway | null {
  const out: Half = { x: face.x, y: face.y ?? ground, z: face.z, nx: face.nx, nz: face.nz, reach: 1.2 };
  if (!meets(out, inn)) return null;
  const width = Math.max(0.9, Math.min(face.width, exit.door.w)), half = Math.max(0.1, Math.min(0.6, width / 2 - BODY - 0.05)), way = lay(out, inn, half, ground);
  return { b, e, door, exit, out, in: inn, half, width, way, turn: turns(out, way), fitted: false };
}

export interface Probe {
  floorAt(x: number, top: number, z: number, depth: number, mask?: number): { y: number } | null;
  free(x: number, y: number, z: number): boolean;
}

const SOLID = GROUP.ground | GROUP.static;

export function fitOutside(d: Doorway, body: Probe, physics: Pick<Physics, 'raycast'> | null, ground: (x: number, z: number) => number): boolean {
  const o: Half = { ...d.out };
  const g = ground(o.x + o.nx * 1.5, o.z + o.nz * 1.5), base = Math.max(g, Math.min(o.y, g + 2.5));
  if (physics) {
    const hit = physics.raycast(pointAt(o, 2.2, base + 1.2), { x: -o.nx, y: 0, z: -o.nz }, 4, GROUP.static);
    if (hit) {
      const t = 2.2 - hit.dist;
      if (t > 1.2) return false;
      if (t > 0.05 || t < -0.4) { o.x += o.nx * t; o.z += o.nz * t; }
    }
  }
  const floor = (t: number) => { const p = pointAt(o, t); return body.floorAt(p.x, base + 0.9, p.z, 2.4, SOLID)?.y; };
  const sill = floor(0.35) ?? floor(0.6);
  if (sill === undefined) return false;
  o.y = sill;
  if (!meets(o, d.in)) return false;
  const stepped = Math.abs(d.in.y - sill) >= STEP_AT, skew = Math.abs(aside(d.in, o.x, o.z)) + (stepped ? 0 : Math.abs(d.in.y - sill));
  const back = Math.max(0, -depth(d.in, o.x, o.z));
  for (const r0 of skew > 1 ? [1.6, 2.0, 2.4, 1.2] : OUTER) {
    const r = r0 + back;
    const p = pointAt(o, r), y = floor(r);
    if (y === undefined || Math.abs(y - sill) > 0.8 || !body.free(p.x, y, p.z)) continue;
    if (depth(d.in, p.x, p.z) < 0.9) continue;
    o.reach = r;
    const w = lay(o, d.in, d.half, y, stepped);
    if (stepped) w.levels = { out: levels(body, (t) => pointOn(w, t, middle(w, t)), Math.min(w.out - 0.2, onWay(w, o.x, o.z).t + 0.3), w.out, y) };
    d.out = o; d.way = w; d.turn = turns(o, w); d.fitted = true;
    return true;
  }
  return false;
}
