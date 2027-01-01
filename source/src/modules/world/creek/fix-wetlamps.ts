import type { Prop, WorldData, XZ } from '../../../core/data.ts';
import { bbox, dist, edgeDist, inPoly, segDist } from '../util.ts';

const MOST = 8;
const BANK = 1.2, ROOM = 0.7;

export function landCreekLamps(data: WorldData, _entries: unknown, params: URLSearchParams) {
  if (params.has('raw') || data.manifest?.fixture || !data.areas || !data.props) return;
  const water = data.areas.filter((a) => a?.kind === 'water' && a.polygon?.[0]?.length >= 3).map((a) => ({ a, b: bbox(a.polygon[0]) }));
  const creek = water.filter((w) => /boneyard/i.test(w.a.name ?? ''));
  if (!creek.length) return;
  const moved = new Map<Prop, XZ>(), taken: XZ[] = [];
  for (const { a, b } of creek) for (const q of data.props) {
    if (q?.kind !== 'lamp' || !q.at || q.landmark || moved.has(q)) continue;
    const [x, z] = q.at;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ || !inPoly(a.polygon, x, z)) continue;
    const R = MOST + 10;
    const ways = (data.roads ?? []).filter((r) => r?.points?.some((v, i) => i > 0 && segDist(x, z, r.points[i - 1], v) < R));
    const gap = (r: (typeof ways)[number], X: number, Z: number) => { let g = Infinity; for (let i = 1; i < r.points.length; i++) g = Math.min(g, segDist(X, Z, r.points[i - 1], r.points[i])); return g - r.width / 2; };
    if (ways.some((r) => r.bridge && gap(r, x, z) < 1)) continue;
    const pools = water.filter((w) => x > w.b.minX - R && x < w.b.maxX + R && z > w.b.minZ - R && z < w.b.maxZ + R).map((w) => w.a.polygon);
    const roofs = (data.buildings ?? []).filter((h) => h?.polygon?.[0]?.length >= 3 && h.polygon[0].some((v) => dist(v, q.at) < 60)).map((h) => h.polygon);
    const others = data.props.filter((t) => t !== q && t?.at && Math.abs(t.at[0] - x) < R && Math.abs(t.at[1] - z) < R);
    search: for (let r = 0.5; r <= MOST; r += 0.25) for (let k = 0; k < 32; k++) {
      const X = x + Math.cos((k / 32) * Math.PI * 2) * r, Z = z + Math.sin((k / 32) * Math.PI * 2) * r, at: XZ = [X, Z];
      if (pools.some((p) => inPoly(p, X, Z) || edgeDist(p, X, Z) < BANK)) continue;
      if (ways.some((w) => gap(w, X, Z) < ROOM) || roofs.some((p) => inPoly(p, X, Z))) continue;
      if (others.some((t) => dist(t.at, at) < 1.2 || t.points?.some((v, i) => i > 0 && segDist(X, Z, t.points![i - 1], v) < 0.8))) continue;
      if (taken.some((t) => dist(t, at) < 3)) continue;
      moved.set(q, at); taken.push(at);
      break search;
    }
  }
  if (moved.size) data.props = data.props.map((q) => (moved.has(q) ? { ...q, at: moved.get(q)! } : q));
}
