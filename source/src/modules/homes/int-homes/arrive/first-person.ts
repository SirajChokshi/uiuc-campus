
import { inPolygon } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Estate, EstateSpec, Place } from '../../estate.ts';
import { obj, type P3 } from '../../meta.ts';

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isP3 = (v: unknown): v is P3 => Array.isArray(v) && v.length === 3 && v.every(num);

const KNOWN: Record<string, Place> = {
  home_weston: { p: [3.654, 2.85, -20.6], yaw: 3.1416 },
};

function read(v: unknown): Place | null {
  const o = obj(v), inner = obj(o.local), p = isP3(o.local) ? o.local : inner.position, yaw = num(o.yaw) ? o.yaw : inner.yaw;
  return isP3(p) && num(yaw) ? { p: [p[0], p[1], p[2]], yaw } : null;
}

function roomAt(spec: EstateSpec, [x, y, z]: P3) {
  const f = [...spec.floors].reverse().find((q) => y > q.y - 0.5);
  if (!f || y > f.y + f.h) return null;
  const r = spec.rooms.find((q) => q.level === f.level && inPolygon(q.poly, x, z));
  return r?.home ? r : null;
}

export const mayArriveApart = (id: string, extra: unknown) => id in KNOWN || !!read(obj(obj(extra).spawn).firstPerson);

export function firstPersonSpot(id: string, extra: unknown, spec: EstateSpec): Place | null {
  const given = read(obj(obj(extra).spawn).firstPerson);
  if (given) return roomAt(spec, given.p) ? given : null;
  const known = KNOWN[id], room = known && roomAt(spec, known.p);
  return room && room === roomAt(spec, spec.spawn.p) ? known : null;
}

export function arrivalIn(ctx: Ctx, e: Estate, fresh = false): Place {
  const S = ctx.services, now = (S.player as { firstPerson?: boolean }).firstPerson;
  if (now === undefined) return e.arrival();
  if (!now && !fresh && e.here && (S.interiors?.inside || S.homes?.current)) return e.arrival();
  return firstPersonSpot(e.entry.id, e.entry.extra, e.spec) ?? e.arrival();
}
