import type { Polygon, XZ } from '../../../core/data.ts';
import type { P3 } from '../mesh.ts';
import { distToRing, edgesOf, obbLocal, rectRing, simplifyRing, type Edge, type OBB } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';



const REACH = 0.6;

export function flushGables(plan: RoofPlan, o: OBB, poly: Polygon): RoofPlan {
  const ring = poly[0], quad = simplifyRing(ring, 0.01);
  if (quad.length !== 4) return plan;
  const { hl, hw } = o, box = rectRing(o, -hl, -hw, hl, hw);
  const shift = box.map((c): XZ => {
    const p = quad.reduce((a, b) => (Math.hypot(b[0] - c[0], b[1] - c[1]) < Math.hypot(a[0] - c[0], a[1] - c[1]) ? b : a));
    return [p[0] - c[0], p[1] - c[1]];
  });
  const far = Math.max(...shift.map(([x, z]) => Math.hypot(x, z)));
  if (far < 1e-4 || far > REACH) return plan;
  const off = (a: number, b: number): XZ => {
    const u = (a + hl) / (2 * hl), v = (b + hw) / (2 * hw), w = [(1 - u) * (1 - v), (1 - u) * v, u * v, u * (1 - v)];
    return [0, 1].map((k) => shift.reduce((s, d, i) => s + d[k] * w[i], 0)) as XZ;
  };
  const move = (x: number, z: number): XZ => { const [a, b] = obbLocal(o, [x, z]), [dx, dz] = off(a, b); return [x + dx, z + dz]; };
  for (const e of edgesOf(box)) for (let i = 0; i <= 8; i++) {
    const t = i / 8, [x, z] = move(e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t);
    if (distToRing(ring, x, z) > 0.01) return plan;
  }
  const P = (p: P3): P3 => { const [x, z] = move(p[0], p[2]); return [x, p[1], z]; };
  const edges = new Map<Edge, Edge>();
  plan.faces = plan.faces.map((f) => f.map(P));
  plan.walls = plan.walls.map((w) => {
    let e = edges.get(w.e);
    if (!e) edges.set(w.e, (e = edgesOf([move(...w.e.a), move(...w.e.b)])[0]));
    return { ...w, e, pts: w.pts.map(P) };
  });
  plan.eaves = plan.eaves.map((v) => ({ ...v, q: v.q.map(P) }));
  plan.ridges = plan.ridges.map(([a, b]) => [P(a), P(b)]);
  const H = plan.heightAt;
  plan.heightAt = (x, z) => {
    const [a, b] = obbLocal(o, [x, z]), [dx, dz] = off(a, b);
    return H(x - dx, z - dz);
  };
  return plan;
}
