import type { XZ } from '../../../core/data.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { chunkId, dist, inPoly, lerp, push, segDist } from '../util.ts';

const CLIMBABLE = 2.2;
const GATE = 2.4, PASS = 1;

export function matchDrawnHeight(M: Model, fences: Map<Barrier, { h: number }>) {
  const byId = new Map<string, Barrier[]>();
  for (const [b, look] of fences) if (!b.asset && look.h !== b.h) push(byId, b.id, b);
  for (const [id, list] of byId) {
    const h = fences.get(list[0])!.h;
    if (h > CLIMBABLE && list[0].h <= CLIMBABLE) {
      const all = M.F.barriers.filter((b) => b.id === id && !b.off), ring = ringOf(all);
      if (ring && !openGate(M, all, ring, fences)) continue;
    }
    for (const b of list) b.h = h;
  }
}

const end = (b: Barrier) => b.pts[b.pts.length - 1];

function ringOf(list: Barrier[]): XZ[] | null {
  if (!list.length || dist(list[0].pts[0], end(list[list.length - 1])) > PASS) return null;
  for (let i = 1; i < list.length; i++) if (dist(end(list[i - 1]), list[i].pts[0]) > PASS) return null;
  const ring = list.flatMap((b) => b.pts);
  return ring.length > 3 ? ring : null;
}

function openGate(M: Model, list: Barrier[], ring: XZ[], fences: Map<Barrier, { h: number }>) {
  const others = M.F.barriers.filter((b) => !b.off && b.id !== list[0].id && b.pts.some((p) => ring.some((q) => dist(p, q) < 30)));
  const clear = (x: number, z: number) => !M.F.inBuilding(x, z, 0.8) && !M.L.onRoad(x, z, 0.5)
    && !others.some((b) => b.pts.some((p, i) => i > 0 && segDist(x, z, b.pts[i - 1], p) < 1.2))
    && !(M.F.byChunk.get(chunkId(x, z)) ?? []).some((it) => !it.off && it.kind !== 'manhole' && Math.hypot(it.x - x, it.z - z) < 1.6);
  let best: { b: Barrier; k: number; t: number; cost: number } | null = null;
  for (const b of list) for (let k = 1; k < b.pts.length; k++) {
    const a = b.pts[k - 1], c = b.pts[k], l = dist(a, c);
    if (l < GATE + 1) continue;
    const nx = -(c[1] - a[1]) / l, nz = (c[0] - a[0]) / l, n = Math.floor((l - GATE - 1) / 3);
    for (let i = -n; i <= n; i++) {
      const t = l / 2 + i * 1.5, x = lerp(a[0], c[0], t / l), z = lerp(a[1], c[1], t / l);
      const out = inPoly([ring], x + nx * 0.5, z + nz * 0.5) ? -1 : 1;
      const way = M.g.near(x + nx * out * 2, z + nz * out * 2, 30, (e) => e.cls === 'walk' && !e.hidden && !e.bridge)[0];
      const paved = M.zones.has(x - nx * out * 1.5, z - nz * out * 1.5, 'plaza');
      const cost = (way ? way.d : 30) - (paved ? 20 : 0) + Math.abs(i) * 0.3;
      if (best && cost >= best.cost) continue;
      if (![-2.5, -1.2, 1.2, 2.5].every((o) => clear(x + nx * o, z + nz * o))) continue;
      best = { b, k, t, cost };
    }
  }
  if (!best) return false;
  const { b, k, t } = best, a = b.pts[k - 1], c = b.pts[k], l = dist(a, c);
  const P = (s: number): XZ => [lerp(a[0], c[0], s / l), lerp(a[1], c[1], s / l)];
  const before = [...b.pts.slice(0, k), P(t - GATE / 2)], after = [P(t + GATE / 2), ...b.pts.slice(k)];
  if (list.length === 1) { b.pts = [...after, ...before.slice(1)]; return true; }
  const rest: Barrier = { ...b, pts: after, h: fences.get(b)!.h };
  b.pts = before;
  M.F.barriers.push(rest); push(M.F.barByChunk, chunkId(after[0][0], after[0][1]), rest);
  fences.set(rest, fences.get(b)!);
  return true;
}
