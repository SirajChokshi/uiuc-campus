import type { AssetEntry } from '../../../../core/assets.ts';
import { Grid } from '../../../nature/site.ts';
import { glowOf } from '../../build-props.ts';
import type { Model } from '../../model.ts';
import type { Item } from '../../props.ts';

export interface Head { id: string; x: number; y: number; z: number; lamp: boolean }

export interface Surroundings {
  walk(x: number, z: number, y: number): number;
  walkNear(x: number, z: number, r: number): boolean;
  heads(x: number, z: number, r: number): Head[];
  crosses?(ax: number, az: number, bx: number, bz: number): boolean;
  bedded?(x: number, z: number): boolean;
}

export function headIndex(list: readonly Head[]) {
  const g = new Grid<Head>(16);
  for (const h of list) g.add(h, h.x, h.z);
  return (x: number, z: number, r: number) => {
    const out: Head[] = [];
    g.each(x, z, r, (h) => { if ((h.x - x) ** 2 + (h.z - z) ** 2 <= r * r) out.push(h); });
    return out;
  };
}

const PAVED = /sidewalk|paver|brick|stone|concrete/;
const FACE: Record<string, number> = { street_sign: 2.9, crossbuck: 3, notice_board: 1.5, building_sign: 1.5, kiosk: 1.8, transit_kiosk: 1.8, emergency_phone: 2.6 };

export interface Lights { light(it: Item): { at: { x: number; y: number; z: number } } | undefined }

export function headsOf(items: readonly Item[], asset: (id: string) => AssetEntry | undefined, lights?: Lights, hidden?: (it: Item) => boolean): Head[] {
  const out: Head[] = [];
  for (const it of items) {
    if (it.off || it.low || hidden?.(it)) continue;
    const size = it.asset ? asset(it.asset)?.scale?.size_m : undefined;
    if (it.kind === 'post_lamp') {
      const a = lights?.light(it)?.at, g = glowOf(it)!.at;
      let [lx, ly, lz] = a ? [a.x, a.y, a.z] : g;
      if (!a && size) {
        const rec = it.src?.height && it.src.height >= 3 ? Math.min(1.3, Math.max(0.8, it.src.height / size[1])) : 1;
        ly = size[1] * rec - 0.4; lz = 0;
      }
      if (ly < 2.5) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      out.push({ id: it.id, x: it.x + lx * c + lz * s, y: it.y + ly, z: it.z - lx * s + lz * c, lamp: true });
    } else if (FACE[it.kind] || it.kind.endsWith('_sign')) {
      const y = size && it.kind !== 'emergency_phone' ? Math.max(1.2, size[1] - 0.4) : FACE[it.kind] ?? 2.45;
      out.push({ id: it.id, x: it.x, y: it.y + y, z: it.z, lamp: false });
    }
  }
  return out;
}

export function surroundingsOf(M: Model, heads: readonly Head[]): Surroundings {
  const walk = (x: number, z: number, y: number) => {
    const g = M.ground(x, z, y), key = g.key, gy = g.y, cls = g.st?.e.cls;
    if (Math.abs(gy - y) > 1.5) return NaN;
    if (cls === 'walk') return PAVED.test(key) || key === 'asphalt' ? gy : NaN;
    if (!PAVED.test(key)) return NaN;
    if (cls === 'drive') return key === 'concrete' && g.st!.s.key === 'concrete' ? NaN : gy;
    if (cls) return NaN;
    if (M.fronts.lift(x, z) >= 0) return gy;
    return M.zones.at(x, z)?.a.kind === 'plaza' ? gy : NaN;
  };
  const fences = new Grid<number[]>(16);
  for (const b of M.F.barriers) {
    if (b.off || b.kind === 'chain') continue;
    for (let i = 0; i + 1 < b.pts.length; i++) {
      const [ax, az] = b.pts[i], [bx, bz] = b.pts[i + 1];
      fences.add([ax, az, bx, bz], Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
    }
  }
  const turn = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);
  return {
    walk,
    walkNear(x, z, r) {
      if (M.g.near(x, z, r + 14, (e) => !e.hidden && e.cls !== 'rail').some((h) => h.d - h.e.hw < r + (h.e.cls === 'drive' ? 8 : 1))) return true;
      const y = M.t.at(x, z);
      for (let k = 0; k < 8; k++) for (const d of [r * 0.5, r]) if (!Number.isNaN(walk(x + Math.cos(k * 0.785) * d, z + Math.sin(k * 0.785) * d, y))) return true;
      return !Number.isNaN(walk(x, z, y));
    },
    heads: headIndex(heads),
    bedded: (x, z) => [[3, 0], [-3, 0], [0, 3], [0, -3]].filter(([a, b]) => M.zones.at(x + a, z + b)?.a.kind === 'parking').length >= 3,
    crosses(ax, az, bx, bz) {
      let hit = false;
      fences.each((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + 0.5, ([cx, cz, dx, dz]) => {
        if (!hit && turn(ax, az, bx, bz, cx, cz) * turn(ax, az, bx, bz, dx, dz) < 0 && turn(cx, cz, dx, dz, ax, az) * turn(cx, cz, dx, dz, bx, bz) < 0) hit = true;
      });
      return hit;
    },
  };
}
