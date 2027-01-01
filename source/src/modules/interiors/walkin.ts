import type { Floor, Polygon, Room, XZ } from '../../core/data.ts';
import type { WalkInBuilding, WalkInState } from '../homes/api.ts';
import type { Spot } from './api.ts';
import { inPoly, polyArea, rCenter, rectOf } from './geom.ts';
import { nearestFloor } from './prepare.ts';

const has = (p: Polygon | undefined, at: XZ) => !!p?.[0]?.length && inPoly(p, at[0], at[1]);
const floorsOf = (w: WalkInBuilding) => (w.interior.floors ?? []).filter(Boolean);
const roomsOf = (f: Floor | undefined) => (f?.rooms ?? []).filter((r) => r?.polygon?.[0]?.length);
const ok = (at?: XZ): at is XZ => !!at && Number.isFinite(at[0] + at[1]);

export const roomAt = (f: Floor | undefined, at: XZ): Room | null => roomsOf(f).find((r) => has(r.polygon, at)) ?? null;

function floorUnder(w: WalkInBuilding, base: number, s: Spot): Floor | undefined {
  const up = floorsOf(w).slice().sort((a, b) => a.y - b.y);
  const below = up.filter((f) => base + f.y <= s.y + 1);
  const top = below.at(-1) ?? up[0];
  if (!top || roomAt(top, s.at)) return top;
  return below.reverse().find((f) => roomAt(f, s.at) && s.y < base + f.y + f.height) ?? top;
}

export function pointOn(f: Floor | undefined, at?: XZ): XZ | null {
  const rooms = roomsOf(f);
  if (ok(at) && (!rooms.length || roomAt(f, at) || has(f?.outline, at))) return [at[0], at[1]];
  const r = rooms.reduce<Room | undefined>((a, q) => (!a || polyArea(q.polygon) > polyArea(a.polygon) ? q : a), undefined);
  return r ? inside(r.polygon) : null;
}

export function inside(p: Polygon): XZ {
  const b = rectOf(p[0]), c = rCenter(b);
  if (has(p, c)) return c;
  let best = c, bd = Infinity;
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const q: XZ = [b.x0 + ((b.x1 - b.x0) * i) / 16, b.z0 + ((b.z1 - b.z0) * j) / 16], d = Math.hypot(q[0] - c[0], q[1] - c[1]);
    if (d < bd && has(p, q)) { best = q; bd = d; }
  }
  return best;
}

export function walkInTarget(w: WalkInBuilding, base: number, o: { level?: number; at?: XZ; yaw?: number }, here?: XZ, staying?: number): { spot: Spot; state: WalkInState } {
  const entry = floorUnder(w, base, w.inside);
  const f = entry && o.level !== undefined && Number.isFinite(o.level) ? nearestFloor({ ...w.interior, floors: floorsOf(w) }, o.level) : entry;
  const home = f === entry, floorY = f ? base + f.y : w.inside.y;
  const fits = ok(o.at) && (!f || !roomsOf(f).length || !!roomAt(f, o.at) || has(f.outline, o.at));
  const stay = !fits && !!here && f?.level === staying;
  const given = home && !fits && !stay;
  const at = fits ? o.at! : stay ? here : home ? w.inside.at : pointOn(f, here ?? w.inside.at) ?? here ?? w.inside.at;
  const yaw = o.yaw !== undefined && Number.isFinite(o.yaw) ? o.yaw : w.inside.yaw;
  return {
    spot: { at: [at[0], at[1]], y: given ? w.inside.y : floorY, yaw },
    state: { buildingId: w.buildingId, level: f?.level ?? 0, roomId: roomAt(f, at)?.id ?? null, floorY, height: f && f.height > 0 ? f.height : 2.7 },
  };
}
