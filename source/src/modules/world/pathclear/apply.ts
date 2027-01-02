
import { BAND_TOWER, blocksBandTower, pinOf } from '../band-tower-approach.ts';
import type { Model } from '../model.ts';
import type { DroppedStalls } from '../terrainfix/bakes/unparked.ts';
import type { Item } from '../props.ts';
import { chunkId, push, type Grid } from '../util.ts';

export type Move = [id: string, x0: number, z0: number, x: number, y: number, z: number, yaw: number, copies: number];

export interface Baked {
  stamp: string;
  moves: Move[][];
  quality: Record<string, number>;
  lanes: string;
  stalls?: DroppedStalls[][];
}

const SAME = 0.3;

function seat(M: Model, it: Item, x: number, y: number, z: number, yaw: number, off: boolean) {
  if (x !== it.x || z !== it.z) {
    const was = chunkId(it.x, it.z), now = chunkId(x, z);
    if (was !== now) { const l = M.F.byChunk.get(was), k = l ? l.indexOf(it) : -1; if (l && k >= 0) l.splice(k, 1); push(M.F.byChunk, now, it); }
    it.x = x; it.z = z; it.room = undefined;
  }
  it.y = y; it.yaw = yaw;
  if (off) it.off = true;
}

const towerOn = (M: Model) => !!M.input?.buildings?.some((b) => b?.id === BAND_TOWER);
const refused = (it: Item, x: number, z: number, yaw: number, off: boolean, tower: boolean) => !!pinOf(it) || (tower && !off && blocksBandTower(it, x, z, yaw));

export function replay(M: Model, list: ArrayLike<number>) {
  const tower = towerOn(M);
  for (let i = 0; i + 5 < list.length; i += 6) { const it = M.F.items[list[i]]; if (it && !refused(it, list[i + 1], list[i + 3], list[i + 4], !!list[i + 5], tower)) seat(M, it, list[i + 1], list[i + 2], list[i + 3], list[i + 4], !!list[i + 5]); }
}

interface Copy { x: number; y: number; z: number; c: number; s: number; owner?: { off?: boolean } }
interface Solid { x: number; z: number }
type Carry = (x: number, y: number, z: number) => [number, number, number];
export interface Laid<C extends Copy, S extends Solid> {
  copies: C[];
  solids: Map<Item, S[]>;
  labels: { o: C; q: { c: number[] } }[];
  anchored: Grid<{ o: C; out?: unknown }>;
}

export function applyMoves<C extends Copy, S extends Solid>(M: Model, moves: readonly Move[], laid?: Laid<C, S>) {
  if (!moves.length) return 0;
  const byId = new Map<string, Move[]>();
  for (const m of moves) push(byId, m[0], m);
  const todo: [number, Item, Move][] = [], tower = towerOn(M);
  M.F.items.forEach((it, i) => {
    if (it.off || it.fixed) return;
    const m = byId.get(it.id)?.find((q) => Math.abs(q[1] - it.x) < SAME && Math.abs(q[2] - it.z) < SAME);
    if (m && !refused(it, m[3], m[5], m[6], m[7] === 0, tower)) todo.push([i, it, m]);
  });
  const owned = new Map<object, C[]>();
  if (laid && todo.length) {
    const want = new Set<object>(todo.map((t) => t[1]));
    for (const o of laid.copies) if (o.owner && want.has(o.owner)) push(owned, o.owner, o);
  }
  const out: number[] = [], gone = new Set<C>(), carried = new Map<C, Carry>();
  for (const [i, it, [, , , x, y, z, yaw, keep]] of todo) {
    const copies = owned.get(it);
    if (laid && copies && keep !== 0) {
      const ox = it.x, oy = it.y, oz = it.z, c0 = Math.cos(it.yaw), s0 = Math.sin(it.yaw), c1 = Math.cos(yaw), s1 = Math.sin(yaw);
      const tc = Math.cos(yaw - it.yaw), ts = Math.sin(yaw - it.yaw);
      const local = (o: C) => [(o.x - ox) * c0 - (o.z - oz) * s0, (o.x - ox) * s0 + (o.z - oz) * c0];
      if ((keep > 0 && copies.length > keep) || keep < -1) {
        const stays = (_: C, k: number) => (keep < -1 ? !((-2 - keep) & (1 << k)) : k < keep);
        const kept = copies.filter(stays).map(local), lost = copies.filter((o, k) => !stays(o, k)).map(local), sol = laid.solids.get(it);
        const d = (q: Solid, l: number[][]) => Math.min(...l.map(([u, v]) => Math.hypot(q.x - u, q.z - v)));
        copies.forEach((o, k) => { if (!stays(o, k)) gone.add(o); });
        if (sol) laid.solids.set(it, sol.filter((q) => d(q, kept) <= d(q, lost)));
      }
      for (const o of copies) {
        if (gone.has(o)) continue;
        const [u, v] = local(o), px = x + u * c1 + v * s1, pz = z - u * s1 + v * c1;
        const dy = Math.hypot(u, v) < 0.01 ? y - oy : M.ground(px, pz, -1e9).y - M.ground(o.x, o.z, -1e9).y;
        carried.set(o, (a, b, c) => { const p = (a - ox) * c0 - (c - oz) * s0, q = (a - ox) * s0 + (c - oz) * c0; return [x + p * c1 + q * s1, b + dy, z - p * s1 + q * c1]; });
        o.x = px; o.y += dy; o.z = pz;
        const c = o.c * tc - o.s * ts; o.s = o.s * tc + o.c * ts; o.c = c;
      }
    }
    seat(M, it, x, y, z, yaw, keep === 0);
    out.push(i, x, y, z, yaw, keep === 0 ? 1 : 0);
  }
  if (laid && out.length) {
    if (gone.size) {
      let k = 0;
      for (const o of laid.copies) if (!gone.has(o)) laid.copies[k++] = o;
      laid.copies.length = k;
      for (const o of gone) o.owner = { off: true };
    }
    for (const { o, q } of laid.labels) { const f = carried.get(o); if (f) for (let i = 0; i < q.c.length; i += 3) [q.c[i], q.c[i + 1], q.c[i + 2]] = f(q.c[i], q.c[i + 1], q.c[i + 2]); }
    const again = new Set<{ o: C; out?: unknown }>();
    for (const l of laid.anchored.cells.values()) for (const a of l) if (carried.has(a.o) || gone.has(a.o)) again.add(a);
    for (const a of again) { a.out = undefined; if (!gone.has(a.o)) laid.anchored.add(a, a.o.x - 4, a.o.z - 4, a.o.x + 4, a.o.z + 4); }
  }
  if (out.length) M.input.cleared = Float64Array.from(out);
  return todo.length;
}
