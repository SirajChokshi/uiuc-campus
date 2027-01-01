import type { Polygon, XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import type { P3 } from '../mesh.ts';
import { clip, distToRing, edgesOf, triangulate, type Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';



const SLACK = 0.4;

interface Face { pts: P3[]; y: (x: number, z: number) => number; sides: ((p: number[]) => number)[] }

const cross = (a: number[], b: number[], x: number, z: number) => (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
const area = (p: number[][]) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

function faceOf(pts: P3[]): Face {
  const [A, B, C] = pts, ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const ring = pts.map((p) => [p[0], p[2]]), sg = Math.sign(area(ring)) || 1;
  const sides = ring.map((a, i) => { const b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return (p: number[]) => (sg * cross(a, b, p[0], p[1])) / L; });
  return { pts, sides, y: (x, z) => A[1] - (nx * (x - A[0]) + nz * (z - A[2])) / ny };
}

function hangs(plan: RoofPlan, poly: Polygon) {
  for (const { e, pts } of plan.walls) {
    const t = pts.map((p) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz), s0 = Math.min(...t), s1 = Math.max(...t), n = Math.max(4, Math.ceil((s1 - s0) / 0.5));
    for (let i = 0; i < n; i++) {
      const s = s0 + ((s1 - s0) * (i + 0.5)) / n, x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s;
      if (plan.heightAt(x, z) - plan.eave > 0.3 && distToRing(poly[0], x, z) > SLACK) return true;
    }
  }
  return false;
}

function within(f: Face, a: XZ, b: XZ): [number, number] | undefined {
  let t0 = 0, t1 = 1;
  for (const side of f.sides) {
    const u = side(a), v = side(b);
    if (u < -1e-6 && v < -1e-6) return undefined;
    if (u < 0 && v > 0) t0 = Math.max(t0, u / (u - v));
    else if (v < 0 && u > 0) t1 = Math.min(t1, u / (u - v));
  }
  return t1 - t0 > 1e-5 ? [t0, t1] : undefined;
}

export function seatGables(plan: RoofPlan, poly: Polygon, over: number): RoofPlan {
  if (!hangs(plan, poly)) return plan;
  const faces = plan.faces.filter((f) => Math.abs(area(f.map((p) => [p[0], p[2]]))) > 1e-4).map(faceOf), y0 = plan.eave;

  const cut: P3[][] = [];
  const tris = triangulate(poly);
  for (const f of faces) for (const t of tris) {
    let c: number[][] = t;
    for (const side of f.sides) { c = clip(c, side); if (c.length < 3) break; }
    if (c.length >= 3 && Math.abs(area(c)) > 1e-4) cut.push(c.map(([x, z]): P3 => [x, f.y(x, z), z]));
  }

  const walls: RoofPlan['walls'] = [], eaves: RoofPlan['eaves'] = [];
  const drop = plan.eaves.length ? y0 - plan.eaves[0].q[2][1] : 0;
  for (const e of edgesOf(poly[0])) {
    const P = (s: number, y: number, o = 0): P3 => [e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o];
    const a: XZ = [e.a[0] - e.nx * 1e-3, e.a[1] - e.nz * 1e-3], b: XZ = [e.b[0] - e.nx * 1e-3, e.b[1] - e.nz * 1e-3];
    const segs: { s0: number; s1: number; h0: number; h1: number }[] = [];
    for (const f of faces) {
      const w = within(f, a, b);
      if (!w) continue;
      const s0 = w[0] * e.len, s1 = w[1] * e.len, p = P(s0, 0), q = P(s1, 0);
      segs.push({ s0, s1, h0: Math.max(0, f.y(p[0], p[2]) - y0), h1: Math.max(0, f.y(q[0], q[2]) - y0) });
    }
    segs.sort((u, v) => u.s0 - v.s0);
    for (const g of segs) {
      if (g.h0 < 0.01 && g.h1 < 0.01 && over > 0 && plan.eaves.length && g.s1 - g.s0 > 0.1) eaves.push({ q: [P(g.s0, y0), P(g.s1, y0), P(g.s1, y0 - drop, over), P(g.s0, y0 - drop, over)], rake: false });
    }
    fill(walls, e, segs.filter((g) => g.h0 >= 0.01 || g.h1 >= 0.01), (s, h) => P(s, y0 + h));
  }

  const ridges: RoofPlan['ridges'] = [];
  for (const [A, B] of plan.ridges) {
    const dx = B[0] - A[0], dz = B[2] - A[2], ts = [0, 1], r = poly[0];
    for (let i = 0; i < r.length; i++) {
      const c = r[i], d = r[(i + 1) % r.length], ex = d[0] - c[0], ez = d[1] - c[1], den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((c[0] - A[0]) * ez - (c[1] - A[2]) * ex) / den, u = ((c[0] - A[0]) * dz - (c[1] - A[2]) * dx) / den;
      if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
    }
    ts.sort((u, v) => u - v);
    const at = (t: number): P3 => [A[0] + dx * t, A[1], A[2] + dz * t];
    let from = -1;
    for (let i = 0; i < ts.length; i++) {
      const mid = i < ts.length - 1 ? at((ts[i] + ts[i + 1]) / 2) : undefined, on = !!mid && inPolygon(poly, mid[0], mid[2]);
      if (on && from < 0) from = ts[i];
      if (!on && from >= 0) { if ((ts[i] - from) * Math.hypot(dx, dz) > 0.3) ridges.push([at(from), at(ts[i])]); from = -1; }
    }
  }

  plan.faces = cut; plan.walls = walls; plan.eaves = eaves; plan.ridges = ridges;
  return plan;
}

type Seg = { s0: number; s1: number; h0: number; h1: number };

function fill(out: RoofPlan['walls'], e: Edge, segs: Seg[], P: (s: number, h: number) => P3) {
  for (let i = 0; i < segs.length;) {
    let j = i + 1;
    while (j < segs.length && segs[j].s0 - segs[j - 1].s1 < 0.01) {
      const p = segs[j - 1], q = segs[j];
      if ((q.h1 - q.h0) / (q.s1 - q.s0) > (p.h1 - p.h0) / (p.s1 - p.s0) + 1e-4) break;
      j++;
    }
    const run = segs.slice(i, j), first = run[0], last = run[run.length - 1];
    const pts = [P(first.s0, 0), P(last.s1, 0)];
    if (last.h1 > 1e-3) pts.push(P(last.s1, last.h1));
    for (let k = run.length - 1; k > 0; k--) pts.push(P(run[k].s0, run[k].h0));
    if (first.h0 > 1e-3) pts.push(P(first.s0, first.h0));
    out.push({ e, pts });
    i = j;
  }
}
