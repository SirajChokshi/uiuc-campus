
import { yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import { toWorld2, type Frame2 } from '../../fit.ts';
import { obj, point } from '../../meta.ts';

export interface OutdoorSeat { stand: V3; top: V3; yaw: number }

const USUAL = 0.45;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const isOutdoorSeat = (v: unknown) => { const i = obj(v); return i.act === 'sit' && i.outdoor === true; };

export const indoorOnly = <T>(list: T[]) => list.filter((i) => !isOutdoorSeat(i));

export function outdoorSeat(extra: unknown, entry: unknown): OutdoorSeat | null {
  const pl = obj(obj(extra).placement), o = point(pl.position), i = obj(entry), top = point(i.target);
  if (!o || !top || !isOutdoorSeat(i)) return null;
  const f: Frame2 = { x: o[0], z: o[2], yaw: isNum(pl.yaw) ? pl.yaw : 0, w: 0, d: 0 };
  const l = point(i.local), w = l ? toWorld2(f, l[0], l[2]) : null, p = l && w ? [w[0], o[1] + l[1], w[1]] : point(i.position);
  if (!p) return null;
  const stand = { x: p[0], y: p[1], z: p[2] };
  const yaw = isNum(i.seatYaw) ? i.seatYaw : isNum(i.yaw) ? i.yaw : yawFromDir(stand.x - top[0], stand.z - top[2]);
  return { stand, top: { x: top[0], y: top[1] - stand.y < 0.15 ? stand.y + USUAL : top[1], z: top[2] }, yaw };
}

export function outdoorSeats(extra: unknown): OutdoorSeat[] {
  const list = obj(extra).interactions;
  return (Array.isArray(list) ? list : []).flatMap((i) => outdoorSeat(extra, i) ?? []);
}
