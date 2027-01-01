import type { Footprint } from './api.ts';
import { colliderOf } from './build-props.ts';
import type { Solid } from './library.ts';
import type { Model } from './model.ts';
import type { Item } from './props.ts';
import { CHUNK, cellKey } from './util.ts';

const REACH = 16;

export function footprintsNear(M: Model, shape: (it: Item) => Solid[] | undefined, x: number, z: number, r: number): Footprint[] {
  const out: Footprint[] = [], R = r + REACH;
  const add = (kind: string, id: string, px: number, pz: number, yaw: number, w: number, d: number) => {
    if (Math.hypot(px - x, pz - z) <= r + Math.hypot(w, d) / 2) out.push({ kind, id, x: px, z: pz, yaw, w, d });
  };
  for (let i = Math.floor((x - R) / CHUNK); i <= Math.floor((x + R) / CHUNK); i++) for (let j = Math.floor((z - R) / CHUNK); j <= Math.floor((z + R) / CHUNK); j++) {
    for (const it of M.F.byChunk.get(cellKey(i, j)) ?? []) {
      if (it.off || Math.abs(it.x - x) > R || Math.abs(it.z - z) > R) continue;
      const parts = shape(it);
      if (parts) {
        const cs = Math.cos(it.yaw), sn = Math.sin(it.yaw);
        for (const q of parts) if (q.y - q.h / 2 < 2.5) add(it.kind, it.id, it.x + q.x * cs + q.z * sn, it.z - q.x * sn + q.z * cs, it.yaw, q.round ? 2 * q.w : q.w, q.round ? 2 * q.w : q.d);
        continue;
      }
      const c = colliderOf(it);
      if (c) add(it.kind, it.id, it.x, it.z, it.yaw, c.length === 2 ? 2 * c[0] : c[0], c.length === 2 ? 2 * c[0] : c[2]);
    }
  }
  for (const b of M.F.barriers) {
    if (b.off) continue;
    for (let k = 0; k + 1 < b.pts.length; k++) {
      const [ax, az] = b.pts[k], [bx, bz] = b.pts[k + 1];
      if (Math.min(ax, bx) > x + r || Math.max(ax, bx) < x - r || Math.min(az, bz) > z + r || Math.max(az, bz) < z - r) continue;
      const l = Math.hypot(bx - ax, bz - az);
      if (l >= 0.05) add('barrier', b.id, (ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.25, l);
    }
  }
  return out;
}
