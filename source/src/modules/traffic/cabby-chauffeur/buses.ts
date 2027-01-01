import type { Edge } from '../graph.ts';
import { Path, sample } from '../path.ts';
import type { Body } from '../sim.ts';

const P = sample(), Q = sample();
const shapes = new WeakMap<object, Path>();
const pathOf = (s: readonly (readonly [number, number])[]) => { let p = shapes.get(s); if (!p) shapes.set(s, (p = new Path(s.flatMap((q) => [q[0], q[1]])))); return p; };

const DRAG = 0.12;

export const isBus = (b: Body) => b.kind === 'vehicle' && !!b.ai && b.hl > 4 && !!b.guide?.shapes.length;

function routeOf(b: Body) {
  let best: { p: Path; s: number } | null = null, low = 25;
  for (const sh of b.guide!.shapes) {
    if (sh.length < 2) continue;
    const p = pathOf(sh), h = p.project(b.x, b.z);
    if (h.dist >= low) continue;
    p.at(h.s, Q);
    if (Q.dx * b.dx + Q.dz * b.dz < 0.5) continue;
    low = h.dist; best = { p, s: h.s };
  }
  return best;
}

export function behindBuses(bodies: readonly Body[], edges: readonly Edge[], s: number, x: number, z: number): { avoid: Map<Edge, number>; cost: number } | null {
  let avoid: Map<Edge, number> | null = null, cost = 0;
  for (const b of bodies) {
    if (!isBus(b) || Math.abs(b.x - x) > 250 || Math.abs(b.z - z) > 250) continue;
    let d = -s, i = 0, at = -1;
    for (; i < edges.length && d < 160; i++) {
      const e = edges[i], h = e.center.project(b.x, b.z);
      if (h.dist < e.width / 2 + 2 && d + h.s > 0) { e.center.at(h.s, P); if (P.dx * b.dx + P.dz * b.dz > 0.6) { at = d + h.s; break; } }
      d += e.center.len;
    }
    if (at < 0) continue;
    const r = routeOf(b);
    if (!r) continue;
    let shared = 0;
    for (let k = i; k < edges.length && shared < 700; k++) {
      const e = edges[k], mid = k === i ? e.center.project(b.x, b.z).s : e.center.len / 2;
      e.center.at(mid, P);
      const h = r.p.project(P.x, P.z);
      if (h.dist > 14) break;
      r.p.at(h.s, Q);
      if (Q.dx * P.dx + Q.dz * P.dz < 0.5) break;
      const len = k === i ? e.center.len - mid : e.center.len;
      shared += len;
      if (e.lanes.length > 1) continue;
      const c = len * DRAG + (k === i && (b.dwelling || Math.hypot(b.vx, b.vz) < 1) ? 8 : 0) + (e.control === 'signal' && k < edges.length - 1 ? 12 : 0);
      (avoid ??= new Map()).set(e, c);
      cost += c;
    }
  }
  return avoid && cost > 8 ? { avoid, cost } : null;
}

export function busAhead(bodies: readonly Body[], x: number, z: number, dx: number, dz: number, most: number): Body | null {
  let best: Body | null = null;
  for (const b of bodies) {
    if (b.hl < 4 || !isBus(b)) continue;
    const rx = b.x - x, rz = b.z - z, lon = rx * dx + rz * dz;
    if (lon < 0 || lon > most || Math.abs(rz * dx - rx * dz) > 2.5 || b.dx * dx + b.dz * dz < 0.8) continue;
    most = lon; best = b;
  }
  return best;
}
