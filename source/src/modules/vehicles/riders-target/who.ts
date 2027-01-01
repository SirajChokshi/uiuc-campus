import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import { manned } from '../bugseat/shaken.ts';
import { canKnockOff, ownerOf, type RiderOwner } from '../riders-shared/punch.ts';
import type { Car } from '../vehicle.ts';

export const drawnRider = (v: Car, owner: RiderOwner | null): Character | null => owner?.body?.(v) ?? v.rider ?? null;

const isPlayers = (ctx: Ctx, v: Car) => v.driver === 'player' || ctx.services.player?.vehicle === v || ctx.services.vehicles?.current === v;

function isPlayer(ctx: Ctx, v: Car, who: Character | null) {
  if (!who) return false;
  const me = ctx.services.player?.character;
  return who === me || (!!me && who.object === me.object) || (who === v.rider && v.riderMine);
}

function listedOfficer(ctx: Ctx, v: Car, who: Character | null, x: number, z: number) {
  const officers = ctx.services.police?.officers;
  if (!officers) return false;
  for (let i = 0; i < officers.length; i++) {
    const c = officers[i] as (typeof officers)[number] & { ch?: Character | null };
    if (c.ch && who) { if (c.ch === who || c.ch.object === who.object) return true; continue; }
    const p = c.position;
    if (Math.abs(p.y - v.position.y) < 1.5 && (Math.hypot(p.x - x, p.z - z) < 0.6 || Math.hypot(p.x - v.position.x, p.z - v.position.z) < 0.5)) return true;
  }
  return false;
}

export function punchable(ctx: Ctx, v: Car) {
  if (!v.alive || !v.spec?.two || v.sheltered) return false;
  const owner = ownerOf(v);
  if (!canKnockOff(ctx, v)) return false;
  const who = drawnRider(v, owner);
  if (isPlayer(ctx, v, who)) return false;
  if (owner) {
    if (!who && !owner.actor?.(v) && isPlayers(ctx, v)) return false;
  } else if (isPlayers(ctx, v) || v.unoccupied || !manned(v) || Math.abs(v.roll) > 1) return false;
  let x = v.position.x, z = v.position.z;
  if (who?.object) { const e = who.object.matrixWorld.elements; x = e[12]; z = e[14]; }
  return !listedOfficer(ctx, v, who, x, z);
}
