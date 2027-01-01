import type { Polygon } from '../../../core/data.ts';
import { inPoly, rectOf, rPoly, type Rect } from '../geom.ts';
import type { HeroRoom, HeroSpec } from '../hero-spec.ts';

const RIM = 0.1;
const JOIN = 1.2;
const BELOW = 0.5;

export interface SkyWell { r: HeroRoom; level: number; lo: number; hi: number }
type Spec = Pick<HeroSpec, 'levels'> & { windows?: HeroSpec['windows'] };
const wells = new WeakMap<object, SkyWell[]>();

function join(list: Rect[]): Rect[] {
  const out = list.slice();
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
    const a = out[i], b = out[j];
    const gx = Math.max(a.x0 - b.x1, b.x0 - a.x1), gz = Math.max(a.z0 - b.z1, b.z0 - a.z1);
    if (gx > JOIN || gz > JOIN || (gx > 0 && gz > 0)) continue;
    out[i] = { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) };
    out.splice(j, 1);
    i = -1;
    break;
  }
  return out;
}

export function skyWells(spec: Spec): SkyWell[] {
  const had = wells.get(spec);
  if (had) return had;
  const rooms = spec.levels.flatMap((l) => l.rooms), groups = new Map<string, { r: HeroRoom; y: number; rects: Rect[] }>();
  for (const w of spec.windows ?? []) {
    if (w.n || !Number.isFinite(w.y)) continue;
    const r = rooms.find((q) => q.room.id === w.room) ?? rooms.filter((q) => q.y < w.y && inPoly(q.room.polygon, ...w.at)).sort((a, b) => b.y - a.y)[0];
    if (!r) continue;
    const key = `${r.room.id}|${Math.round(w.y * 2)}`, g = groups.get(key) ?? { r, y: w.y, rects: [] };
    g.y = Math.min(g.y, w.y);
    g.rects.push({ x0: w.at[0] - w.w / 2 - RIM, x1: w.at[0] + w.w / 2 + RIM, z0: w.at[1] - w.h / 2 - RIM, z1: w.at[1] + w.h / 2 + RIM });
    groups.set(key, g);
  }
  const out: SkyWell[] = [];
  for (const { r, y, rects } of groups.values()) join(rects).forEach((q, n) => {
    const polygon: Polygon = rPoly(q), x = (q.x0 + q.x1) / 2, z = (q.z0 + q.z1) / 2;
    const over = rooms.filter((o) => o !== r && o.y > y + BELOW && inPoly(o.room.polygon, x, z)).map((o) => o.y);
    const id = `skylight-${r.room.id}${n ? `-${n + 1}` : ''}`, hi = Math.min(y + 200, ...over);
    out.push({
      r: { ...r, room: { id, kind: 'atrium', name: `skylight of ${r.room.name || r.room.kind}`, polygon }, box: rectOf(polygon[0]), area: (q.x1 - q.x0) * (q.z1 - q.z0), y, h: hi - y, spot: { ...r.spot, at: [x, z], y } },
      level: r.level, lo: y, hi,
    });
  });
  wells.set(spec, out);
  return out;
}

export function skyOn(spec: Spec, level: number, y: number, h: number, gen: (n: number) => number) {
  return skyWells(spec).filter((w) => {
    if (y >= w.hi - 0.05 || y + h + BELOW <= w.lo || level < gen(w.level)) return false;
    if (gen(w.level) !== level) return true;
    if (w.lo > y + 1) return false;
    const own = spec.levels.find((l) => l.level === w.level)?.rooms ?? [];
    return !own.some((o) => w.r.room.polygon[0].every(([x, z]) => inPoly(o.room.polygon, x + (w.r.spot.at[0] - x) * 0.2, z + (w.r.spot.at[1] - z) * 0.2)));
  });
}
