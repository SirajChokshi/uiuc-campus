import type { XZ } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { SpawnSpot, Vehicle } from '../../vehicles/api.ts';
import { dist } from '../util.ts';

const FREE = new Set(['vehicles', 'traffic', 'garage']);
const REACH = 220;
const TELL = 20;

const carried = new WeakSet<Vehicle>();
export const inTransit = (v: Vehicle) => carried.has(v);

const small = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

export function arrivalHour(ctx: Ctx, metres: number): number | undefined {
  const S = ctx.services, env = S.env;
  if (!env?.setTime || !(env.timeScale > 0) || !(metres > 0)) return undefined;
  const sec = metres / (S.player?.mode === 'drive' ? 9 : 4);
  return (env.time + Math.min(1, (sec * env.timeScale) / 7200)) % 24;
}

export interface Trip { v: Vehicle | null; hour: number | undefined }

export function setOut(ctx: Ctx, to: XZ, timed = true): Trip {
  const S = ctx.services, P = S.player, v = P.vehicle;
  const hour = timed ? arrivalHour(ctx, dist([P.position.x, P.position.z], to)) : undefined;
  const st = v && S.vehicles?.status?.(v);
  const ok = !!v && P.mode === 'drive' && v.driver === 'player' && FREE.has(v.owner) && v.health > 0 && (!st || (st.drivable && !st.locked)) && !!S.vehicles?.findSpawnSpot;
  if (ok) carried.add(v!);
  return { v: ok ? v : null, hour };
}

function spotFor(ctx: Ctx, v: Vehicle, [x, z]: XZ): SpawnSpot | null {
  const S = ctx.services, vs = S.vehicles, yaw = Math.atan2(v.position.x - x, v.position.z - z);
  if (small(v)) {
    const f = S.player.yaw, [fx, fz] = yawForward(f), W = S.world;
    const top = (px: number, pz: number, g: number) => ctx.physics?.raycast({ x: px, y: g + 1.5, z: pz }, { x: 0, y: -1, z: 0 }, 3, GROUP.ground | GROUP.static)?.point.y ?? g;
    for (const back of [3, 5, 7, 10, 14]) for (const side of [2.5, -2.5, 4, -4]) {
      const bx = x - fx * back - fz * side, bz = z - fz * back + fx * side;
      const s = vs.findSpawnSpot!(v.kind, bx, bz, { radius: 5, where: 'any', yaw: f + Math.PI / 2 });
      if (!s || Math.hypot(s.x - bx, s.z - bz) > 0.1) continue;
      const g = W?.groundY(bx, bz) ?? s.y;
      if (s.y - g > 0.3 || ctx.geo.roadsNear(bx, bz, 12, (r) => isDrivable(r) && r.kind !== 'service').some((h) => h.dist < h.road.width / 2 + 1)) continue;
      if ([[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].every(([a, b]) => Math.abs(top(bx + a, bz + b, g) - s.y) < 0.15)) return s;
    }
    return vs.findSpawnSpot!(v.kind, x, z, { radius: 80, where: 'curb', yaw });
  }
  const road = ctx.geo.nearestRoad(x, z, REACH, (r) => isDrivable(r) && !r.tunnel);
  const lot = S.world?.parkingStalls?.(x, z, 80)?.length;
  if (!road && !lot) return null;
  return vs.findSpawnSpot!(v.kind, x, z, { radius: REACH, where: 'curb', yaw });
}

let unmark: (() => void) | undefined;

export function setDown(ctx: Ctx, t: Trip, fmt: (m: number) => string = (m) => `${Math.round(m)} m`): string {
  const S = ctx.services, { v } = t;
  if (t.hour !== undefined) S.env?.setTime(t.hour);
  if (!v) return '';
  carried.delete(v);
  try { return park(ctx, v, fmt); } catch (e) { console.warn('[hud] travel with vehicle', e); return ''; }
}

function park(ctx: Ctx, v: Vehicle, fmt: (m: number) => string): string {
  const S = ctx.services;
  const vs = S.vehicles;
  if (!vs.all.includes(v) || v.driver !== 'none' || S.player.dead) return '';
  const here: XZ = [S.player.position.x, S.player.position.z], s = spotFor(ctx, v, here);
  if (!s) return '';
  v.place(s.x, s.y, s.z, s.yaw, 0);
  const d = dist(here, [s.x, s.z]);
  if (d < TELL) return '';
  if (v.owner !== 'garage') mark(ctx, v);
  return `${small(v) ? 'Your ride' : 'Your car'} is parked ${s.street ? `on ${s.street}, ` : ''}${fmt(d)} away`;
}

export function abandon(t: Trip | undefined) { if (t?.v) carried.delete(t.v); }

function mark(ctx: Ctx, v: Vehicle) {
  unmark?.();
  const S = ctx.services, at: XZ = [0, 0];
  const off = S.hud?.addMarker({ id: 'hud:parked', kind: 'car', icon: small(v) ? 'bike' : 'car', color: '#9fc4e8', label: small(v) ? 'Parked ride' : 'Parked car',
    at: () => { at[0] = v.position.x; at[1] = v.position.z; return at; } });
  const stops = [
    ctx.events.on('vehicle:enter', () => unmark?.()),
    ctx.events.on('player:teleport', (p) => { if (Math.hypot(p.x - v.position.x, p.z - v.position.z) > 300 || !S.vehicles.all.includes(v)) unmark?.(); }),
  ];
  unmark = () => { off?.(); stops.forEach((f) => f()); unmark = undefined; };
}
