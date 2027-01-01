import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Doorstep } from '../api.ts';
import { pt2 } from '../mesh.ts';
import type { City, Door } from '../model.ts';

const STEP = 0.5;
export const ADRIFT = 1.5;
const TURNED = 0.5;

const HOMES = new Set(['residential', 'house', 'dorm', 'greek_house']);

const known = new WeakMap<Door, Doorstep | null>();

export function doorstepOf(o: Door): Doorstep | null {
  const had = known.get(o);
  if (had !== undefined) return had;
  const s = settle(o);
  known.set(o, s);
  return s;
}

function settle({ src, wall, s, w, kind, leaf, seat = 0 }: Door): Doorstep | null {
  if (/storefront/i.test(src.kind ?? '') || kind === 'store' || kind === 'garage' || leaf === 'overhead' || leaf === 'open' || !Number.isFinite(src.yaw)) return null;
  const e = wall.e;
  const at: XZ = pt2(e, s, seat + Math.max(STEP, -seat / 2 + STEP / 2));
  const dx = src.at[0] - at[0], dz = src.at[1] - at[1];
  const along = Math.max(0, Math.abs(dx * e.tx + dz * e.tz) - Math.max(0, w / 2 - 1.2)), out = dx * e.nx + dz * e.nz;
  const [fx, fz] = yawForward(src.yaw);
  if (Math.hypot(along, out) < ADRIFT && fx * e.nx + fz * e.nz > TURNED) return null;
  return { at, yaw: yawFromDir(e.nx, e.nz) };
}

export function movedDoorstep(city: City, id: string, e: Entrance, now = false): Doorstep | null | undefined {
  const m = city.models.get(id);
  if (!m || !HOMES.has(m.b.kind)) return null;
  if (!m.detail || m.finish || !m.doors) {
    if (!now) return undefined;
    try { city.detail(m); } catch { return null; }
  }
  for (const o of m.doors ?? []) if (o.src === e) return doorstepOf(o);
  return null;
}
