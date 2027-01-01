import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { itemRect, type Item, type Npc } from '../furnish.ts';
import { FIX, type Fixture } from '../gen/brands-fixtures.ts';
import { inPoly, overlaps, rectOf, type Rect } from '../geom.ts';
import type { Plan, Wall } from '../plan.ts';

const AISLE = 1.1, DOORWAY = 2.2, MOST = 16;

export const closedWalls = new WeakMap<Plan, Set<Wall>>();

const along = (w: Wall, x: number, z: number) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
const inward = (w: Wall, i: number): XZ => (w.left === i ? [-w.dz, w.dx] : [w.dz, -w.dx]);
const off = (w: Wall, n: XZ, x: number, z: number) => (x - w.a[0]) * n[0] + (z - w.a[1]) * n[1];

export function shelveClosedWalls(plan: Plan, laid: { items: Item[]; npcs: Npc[] }, keep: XZ[] = []) {
  const closed = closedWalls.get(plan);
  if (!closed) return;
  const byRoom = new Map<number, Wall[]>();
  for (const w of closed) { const i = Math.max(w.left, w.right); byRoom.set(i, [...(byRoom.get(i) ?? []), w]); }
  for (const [i, walls] of byRoom) {
    const r = plan.rooms[i];
    if (r?.kind !== 'shop' || r.area < 60 || r.src.furniture?.length) continue;
    const mine = laid.items.filter((it) => it.room === i), people = laid.npcs.filter((p) => p.room === i);
    const backed = (it: Item) => {
      const [fx, fz] = yawForward(it.yaw);
      return r.walls.some((w) => { const n = inward(w, i), t = along(w, it.x, it.z), d = off(w, n, it.x, it.z); return n[0] * fx + n[1] * fz > 0.95 && t > 0 && t < w.len && d > 0 && d < it.d / 2 + 0.5; });
    };
    const stock = mine.filter((it) => it.solid && it.y < 0.1 && it.h > 1.4 && it.w >= 1 && it.w <= 4 && it.d <= 1 && /wall_shelf|bookshelf|cooler/.test(it.kind) && backed(it));
    const like = stock.filter((it) => it.kind !== 'cooler');
    const brand = stock.map((it: Fixture) => it.fix).find((k) => k?.startsWith('cold@'))?.slice(5);
    const shelf = FIX.wallshelf;
    const models: Fixture[] = like.length ? like : brand && shelf ? [0, 1, 2, 3].map((tint) => ({ kind: shelf.k, x: 0, z: 0, y: 0, yaw: 0, w: shelf.s[0], h: shelf.s[1], d: shelf.s[2], solid: true, tint, room: i, fix: `wallshelf@${brand}` })) : [];
    if (!models.length) continue;
    const taken: Rect[] = mine.filter((it) => it.y < 2.2).map(itemRect);
    let added = 0;
    for (const w of walls.sort((a, b) => b.len - a.len)) {
      const n = inward(w, i), yaw = yawFromDir(n[0], n[1]);
      const at = (t: number, d: number): XZ => [w.a[0] + w.dx * t + n[0] * d, w.a[1] + w.dz * t + n[1] * d];
      if (stock.filter((it) => { const t = along(w, it.x, it.z), d = off(w, n, it.x, it.z); return t > 0 && t < w.len && d > 0 && d < 1.2; }).reduce((m, it) => m + it.w, 0) > w.len * 0.3) continue;
      for (let t = 0.8; added < MOST;) {
        const m = models[added % models.length];
        if (t + m.w > w.len - 0.8) break;
        const [x, z] = at(t + m.w / 2, m.d / 2 + 0.1), it: Item = { ...m, x, z, yaw };
        const body = itemRect(it), room = rectOf([at(t, 0.1), at(t + m.w, m.d + 0.12 + AISLE)]);
        const free = !w.cuts.some((c) => c.t0 < t + m.w + 0.5 && c.t1 > t - 0.5)
          && [at(t, 0.1), at(t + m.w, 0.1), at(t, m.d + AISLE), at(t + m.w, m.d + AISLE)].every((p) => inPoly(r.poly, p[0], p[1]))
          && !taken.some((q) => overlaps(q, room))
          && !r.doors.some((d) => Math.hypot(d.at[0] - x, d.at[1] - z) < DOORWAY + (d.w + m.w) / 2)
          && !people.some((p) => Math.hypot(p.x - x, p.z - z) < m.w / 2 + 0.6)
          && !keep.some((p) => Math.hypot(p[0] - x, p[1] - z) < m.w / 2 + 1)
          && !plan.links.some((l) => Math.hypot(l.at[0] - x, l.at[1] - z) < 5);
        if (!free) { t += 0.4; continue; }
        laid.items.push(it); taken.push(body); added++;
        t += m.w + 0.02;
      }
    }
  }
}
