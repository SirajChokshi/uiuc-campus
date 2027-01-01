import type { XZ } from '../../core/data.ts';
import type { Zones } from './areas.ts';
import { other, outDir, type Edge, type GNode, type Graph } from './graph.ts';
import { wayOf } from './tags.ts';
import { dist } from './util.ts';

const REACH = 4.5, AROUND = 170;

function toLawn(Z: Zones, e: Edge, s: number, d: number) {
  const [x, z, dx, dz] = e.line.at(s), at = (o: number) => !!Z.has(x - dz * d * o, z + dx * d * o, 'grass');
  for (let o = 0.5; o <= REACH; o += 0.5) {
    if (!at(o)) continue;
    let lo = o - 0.5;
    for (let k = 0.25; k > 0.05; k /= 2) if (!at(lo + k)) lo += k;
    return lo;
  }
  return 0;
}

export function fitWalks(g: Graph, Z: Zones, quads: XZ[]) {
  if (!quads.length) return;
  const walks = g.edges.filter((e) => e.cls === 'walk' && (e.kind === 'footway' || e.kind === 'cycleway') && !e.hidden && !e.bridge && !!e.tags.inferred?.includes('width') && !wayOf(e.tags) && quads.some((q) => dist(q, e.line.pt(e.line.len / 2)) < AROUND));
  const open = new Set(walks), seen = new Set<Edge>();
  const onward = (e: Edge, n: GNode) => {
    const [ux, uz] = outDir(e, n, 5);
    let best: Edge | undefined, bd = -0.96;
    for (const o of n.edges) {
      if (o === e || !open.has(o) || o.kind !== e.kind || o.road.surface !== e.road.surface) continue;
      const [vx, vz] = outDir(o, n, 5), d = ux * vx + uz * vz;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  };
  for (const e0 of walks) {
    if (seen.has(e0)) continue;
    const run = [e0];
    seen.add(e0);
    for (const n0 of [e0.a, e0.b]) for (let e: Edge | undefined = e0, n = n0; (e = onward(e, n)) && !seen.has(e); n = other(e, n)) { seen.add(e); run.push(e); }
    const len = run.reduce((t, e) => t + e.line.len, 0), gaps: number[] = [];
    let count = 0;
    for (const e of run) {
      const k = Math.max(1, Math.round(e.line.len / 6));
      for (let i = 0; i < k; i++) {
        const s = (e.line.len * (i + 0.5)) / k, [x, z] = e.line.at(s);
        count++;
        if (Z.has(x, z, 'grass')) continue;
        const l = toLawn(Z, e, s, -1), r = l && toLawn(Z, e, s, 1);
        if (!l || !r || Math.abs(l - r) > 2) continue;
        const shared = g.near(x, z, Math.max(l, r)).some((h) => h.e !== e && !h.e.hidden && !run.includes(h.e) && (h.off < 0 ? h.d < r : h.d < l));
        if (!shared) gaps.push(l + r);
      }
    }
    const main = run.some((e) => e.tags.bicycle === 'dismount') && len > 40;
    let w = 0;
    if (len >= 12 && gaps.length >= Math.max(1, count * 0.3)) w = gaps.sort((a, b) => a - b)[Math.floor(gaps.length * 0.4)];
    else if (main) w = 4;
    w = Math.round(Math.min(w, 6) * 2) / 2;
    if (w > e0.hw * 2 + 0.1) for (const e of run) e.hw = w / 2;
  }
}
