import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Authored } from '../tightrooms/authored.ts';
import { planOf } from '../tightrooms/plan.ts';
import { RoomShot, type Surroundings } from './shot.ts';
import type { Cast, P3 } from './survey.ts';

const MASK = groups(GROUP.all, GROUP.static | GROUP.prop);
const NS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const UNREAD = 2.4;
const shots = new WeakMap<object, RoomShot>();

export const shotOf = (fight: object) => shots.get(fight);

interface Rig { readonly pos: P3; clear: Cast; doorway: Cast; readonly tight: { drawn: Surroundings['drawn'] }; bout: RoomShot | null }
interface Input { at: P3; yaw: number; pitch: number; zoom: number; half: number; tall?: number; ceiling: number }

const links = new WeakMap<object, Surroundings>();

function link(ctx: Ctx, rig: Rig): Surroundings {
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  const sight: Cast = (from, dir, dist) => {
    const plan = planOf(ctx.services.interiors?.clearance, from);
    if (plan) return plan.cast(from, dir, dist);
    ray.origin.x = from.x; ray.origin.y = from.y; ray.origin.z = from.z; ray.dir.x = dir.x; ray.dir.y = dir.y; ray.dir.z = dir.z;
    return ctx.physics.world.castRay(ray, dist, false, NS, MASK)?.timeOfImpact ?? dist;
  };
  return { at: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, zoom: 0, half: 0.9, tall: 0.58, ceiling: 0, clear: rig.clear, sight, door: rig.doorway, drawn: null };
}

export function frameIndoors(ctx: Ctx, fight: object | undefined, rig: Rig, I: Input, made: Authored, calm: boolean, dt: number, snap: boolean) {
  if (!fight) return;
  let shot = shots.get(fight), S = links.get(rig);
  if (!shot) shots.set(fight, (shot = new RoomShot()));
  if (!S) links.set(rig, (S = link(ctx, rig)));
  if (shot.idle) { rig.bout = null; return; }
  S.at = I.at; S.yaw = I.yaw; S.pitch = I.pitch; S.zoom = I.zoom; S.half = I.half; S.tall = I.tall; S.clear = rig.clear;
  S.drawn = rig.tight.drawn; S.door = made.on ? made.exit : rig.doorway;
  S.ceiling = I.ceiling;
  if (made.on) S.ceiling = Math.min(I.ceiling, made.top(I.at), S.drawn ? Infinity : I.at.y + UNREAD);
  shot.update(dt, S, rig.pos, calm && !ctx.services.player?.cameraShotActive, snap);
  rig.bout = shot.idle ? null : shot;
}
