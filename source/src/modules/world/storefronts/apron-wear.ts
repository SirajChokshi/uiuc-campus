import type { XZ } from '../../../core/data.ts';
import type { DecalKind } from '../../decals/api.ts';
import { APRON_LIFT } from '../fuel/ground.ts';
import { place, type Station } from '../fuel/plan.ts';
import type { PartView } from '../infra/view.ts';
import { bbox, edgeDist, hashStr, inRing, rng } from '../util.ts';

export interface Mark { kind: DecalKind; at: XZ; size: number; long: number; yaw: number; opacity: number }

export function wearOf(s: Station): Mark[] {
  const R = rng(hashStr(s.id) + 11), out: Mark[] = [], between = (a: number, b: number) => a + (b - a) * R();
  const clear = ([x, z]: XZ, r: number) => inRing(s.apron, x, z) && edgeDist([s.apron], x, z) > r && s.islands.every((i) => {
    const dx = x - i.at[0], dz = z - i.at[1], c = Math.cos(i.yaw), n = Math.sin(i.yaw);
    return Math.abs(dx * c - dz * n) > i.hw + r || Math.abs(dx * n + dz * c) > i.hl + r;
  });
  const add = (kind: DecalKind, at: XZ, size: number, opacity: number, yaw = R() * 6.28, long = 1) => {
    if (clear(at, size * 0.3)) out.push({ kind, at, size, long, yaw, opacity });
  };
  for (const i of s.islands) {
    const head = i.yaw + Math.PI;
    for (const side of [-1, 1]) {
      add('tyre_wear', place(i, side * (i.hw + between(1.7, 2.1)), between(-1, 1)), 2.2, between(0.35, 0.6), head, (i.hl * 2 + 6) / 2.2);
      for (const p of i.pumps) {
        const at = (x: number, z: number) => place(i, side * (i.hw + x), p + z);
        add('stain_oil', at(between(1.6, 2.1), between(-1.6, 1.6)), between(1.1, 1.7), between(0.7, 1), head + between(-0.4, 0.4), 1.5);
        if (R() < 0.7) add('stain_oil', at(between(1.5, 2.3), between(-2.2, 2.2)), between(0.6, 1), between(0.5, 0.8));
        add('stain', at(between(0.7, 1.1), between(-0.8, 0.8)), between(0.9, 1.4), between(0.5, 0.8));
        if (R() < 0.5) add('gum', at(between(0.6, 1), between(-1, 1)), 1.1, 0.6);
      }
    }
  }
  for (const { from, to, count, depth, skew = 0 } of s.stalls) {
    const len = Math.hypot(to[0] - from[0], to[1] - from[1]), tx = (to[0] - from[0]) / len, tz = (to[1] - from[1]) / len;
    const ax = -tz * depth + tx * skew, az = tx * depth + tz * skew, yaw = Math.atan2(-ax, -az);
    for (let k = 0; k < count; k++) {
      if (R() < 0.3) continue;
      const u = (len * (k + between(0.4, 0.6))) / count, v = between(0.25, 0.45);
      add('stain_oil', [from[0] + tx * u + ax * v, from[1] + tz * u + az * v], between(0.9, 1.3), between(0.5, 0.9), yaw, 1.3);
    }
  }
  for (const f of s.fixtures) add('stain_oil', place(f, 0, 2.6), 1.2, 0.6, f.yaw + Math.PI, 1.3);
  const b = bbox(s.apron), n = Math.round(((b.maxX - b.minX) * (b.maxZ - b.minZ)) / 220);
  for (let k = 0; k < n; k++) {
    const at: XZ = [between(b.minX, b.maxX), between(b.minZ, b.maxZ)], u = R();
    if (u < 0.45) add('stain_dirt', at, between(2.5, 4.5), between(0.25, 0.4));
    else if (u < 0.8) add('stain', at, between(0.8, 1.6), between(0.35, 0.6));
    else if (u < 0.92) add('stain_oil', at, between(0.7, 1.1), 0.5);
    else add('tyre_curve', at, between(4, 5.5), 0.3);
  }
  return out;
}

export const view: PartView = ({ ctx, M }) => {
  const decals = ctx.services.decals;
  if (!decals?.available) return;
  const height = (x: number, z: number) => M.t.at(x, z) + APRON_LIFT;
  for (const s of M.input.fuel ?? []) {
    const set = decals.group();
    for (const m of wearOf(s)) {
      if (m.kind === 'tyre_wear') {
        const h = (m.size * m.long) / 2, dx = Math.sin(m.yaw) * h, dz = Math.cos(m.yaw) * h;
        set.track(m.kind, [[m.at[0] - dx, m.at[1] - dz], [m.at[0] + dx, m.at[1] + dz]], { gauge: 1.55, width: 0.7, opacity: m.opacity, height });
        continue;
      }
      set.ground(m.kind, m.at[0], m.at[1], { size: [m.size, m.size * m.long], yaw: m.yaw, opacity: m.opacity, height, on: s.surface, anchor: 'center' });
    }
  }
};
