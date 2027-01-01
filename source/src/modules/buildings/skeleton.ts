import type { Polygon, XZ } from '../../core/data.ts';
import { polyArea } from './poly.ts';

export interface Sweep { edge: number; pts: [number, number, number][] }
export interface SkelEdge { nx: number; nz: number; c: number; w: number }

interface V { x: number; y: number; vx: number; vy: number; l: number; r: number; prev: V; next: V; reflex: boolean; dead: boolean }

export function skeleton(poly: Polygon, weight: (i: number) => number = () => 1, maxT = Infinity): { sweeps: Sweep[]; edges: SkelEdge[]; top: number; cap: XZ[][] } | null {
  const [ox, oz] = poly[0][0];
  const edges: SkelEdge[] = [];
  let verts: V[] = [];
  const mk = (x: number, y: number, l: number, r: number, t: number): V => {
    const L = edges[l], R = edges[r];
    const det = L.nx * R.nz - L.nz * R.nx;
    let vx: number, vy: number;
    if (Math.abs(det) < 1e-4) {
      if (L.nx * R.nx + L.nz * R.nz > 0) { const w = (L.w + R.w) / 2; vx = L.nx * w; vy = L.nz * w; }
      else { vx = 0; vy = 0; }
    } else {
      vx = (L.w * R.nz - R.w * L.nz) / det; vy = (L.nx * R.w - R.nx * L.w) / det;
      const cl = L.c + L.w * t, cr = R.c + R.w * t;
      const px = (cl * R.nz - cr * L.nz) / det, py = (L.nx * cr - R.nx * cl) / det;
      if (Math.hypot(px - x, py - y) < 0.05) { x = px; y = py; }
    }
    const v = { x, y, vx, vy, l, r, reflex: det > 1e-6, dead: false } as V;
    return v;
  };
  for (const ring of poly) {
    const base = edges.length, n = ring.length;
    for (let i = 0; i < n; i++) {
      const a: XZ = [ring[i][0] - ox, ring[i][1] - oz], b: XZ = [ring[(i + 1) % n][0] - ox, ring[(i + 1) % n][1] - oz];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len;
      const nx = tz, nz = -tx;
      edges.push({ nx, nz, c: nx * a[0] + nz * a[1], w: weight(base + i) });
    }
    const vs = ring.map((p, i) => mk(p[0] - ox, p[1] - oz, base + ((i + n - 1) % n), base + i, 0));
    vs.forEach((v, i) => { v.next = vs[(i + 1) % n]; v.prev = vs[(i + n - 1) % n]; });
    verts.push(...vs);
  }
  if (edges.length > 160) return null;
  const sweeps: Sweep[] = [];
  let t = 0, area = 0;
  const P = (v: V, dt: number): [number, number] => [v.x + v.vx * dt, v.y + v.vy * dt];
  const last: (Sweep | undefined)[] = [];
  const same = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 1e-6;
  const straight = (a: number[], b: number[], c: number[]) => {
    const k = (b[2] - a[2]) / (c[2] - a[2]);
    return Math.abs(a[0] + (c[0] - a[0]) * k - b[0]) + Math.abs(a[1] + (c[1] - a[1]) * k - b[1]) < 1e-4;
  };
  const emit = (edge: number, q: [number, number, number][]) => {
    let s = 0;
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - b[0] * a[1]; }
    if (Math.abs(s) < 1e-7) return;
    area -= s / 2;
    for (const p of q) { p[0] += ox; p[1] += oz; }
    const o = last[edge]?.pts;
    if (o && same(o[3], q[0]) && same(o[2], q[1]) && straight(o[0], q[0], q[3]) && straight(o[1], q[1], q[2])) { o[2] = q[2]; o[3] = q[3]; return; }
    sweeps.push((last[edge] = { edge, pts: q }));
  };
  const advance = (dt: number) => {
    if (dt <= 0) return;
    for (const v of verts) {
      const u = v.next, [ax, ay] = P(v, dt), [bx, by] = P(u, dt);
      emit(v.r, [[v.x, v.y, t], [u.x, u.y, t], [bx, by, t + dt], [ax, ay, t + dt]]);
    }
    for (const v of verts) { v.x += v.vx * dt; v.y += v.vy * dt; }
    t += dt;
  };
  const loop = (v: V) => { const o = [v]; for (let u = v.next; u !== v && o.length < 1000; u = u.next) o.push(u); return o; };
  const prune = (v: V) => {
    if (v.dead) return;
    const L = loop(v);
    let s = 0;
    for (const u of L) s += u.x * u.next.y - u.next.x * u.y;
    if (L.length < 3 || -s / 2 < 1e-3) for (const u of L) u.dead = true;
  };
  const collapse = (v: V) => {
    const u = v.next;
    if (u.next === v || u.next.next === v) { for (const q of loop(v)) q.dead = true; return; }
    const m = mk((v.x + u.x) / 2, (v.y + u.y) / 2, v.l, u.r, t);
    m.prev = v.prev; m.next = u.next; v.prev.next = m; u.next.prev = m;
    v.dead = u.dead = true; verts.push(m); prune(m);
  };
  const EPS = 1e-7;
  const cap: XZ[][] = [];
  for (let iter = 0; ; iter++) {
    if (iter > edges.length * 4 + 20) return null;
    let again = true;
    while (again) {
      again = false;
      for (const v of verts) if (!v.dead) {
        const u = v.next, e = edges[v.r], dx = -e.nz, dy = e.nx;
        const len = (u.x - v.x) * dx + (u.y - v.y) * dy;
        const rate = (u.vx - v.vx) * dx + (u.vy - v.vy) * dy;
        if (len < 1e-5 && rate <= 1e-9 || len < -1e-3) { collapse(v); again = true; }
      }
    }
    verts = verts.filter((v) => !v.dead);
    if (!verts.length) break;
    let best = Infinity, ev: V | null = null, hit: V | null = null;
    for (const v of verts) {
      const u = v.next, e = edges[v.r], dx = -e.nz, dy = e.nx;
      const len = (u.x - v.x) * dx + (u.y - v.y) * dy, rate = (u.vx - v.vx) * dx + (u.vy - v.vy) * dy;
      if (rate < -EPS) { const dt = Math.max(0, len / -rate); if (dt < best) { best = dt; ev = v; hit = null; } }
    }
    for (const v of verts) {
      if (!v.reflex) continue;
      for (const u of verts) {
        const k = u.r;
        if (k === v.l || k === v.r || u === v || u.next === v) continue;
        const e = edges[k];
        const d = e.nx * v.x + e.nz * v.y - e.c - e.w * t;
        const rate = e.nx * v.vx + e.nz * v.vy - e.w;
        if (rate > -EPS || d < -1e-4) continue;
        const dt = Math.max(0, d / -rate);
        if (dt >= best) continue;
        const [px, py] = P(v, dt), [ax, ay] = P(u, dt), [bx, by] = P(u.next, dt);
        const dx = -e.nz, dy = e.nx, s = (px - ax) * dx + (py - ay) * dy, L = (bx - ax) * dx + (by - ay) * dy;
        if (s < -1e-4 || s > L + 1e-4) continue;
        best = dt; ev = v; hit = u;
      }
    }
    if (t + best >= maxT) {
      advance(maxT - t);
      const seen = new Set<V>();
      for (const v of verts) if (!seen.has(v)) { const L = loop(v); L.forEach((q) => seen.add(q)); cap.push(L.map((q) => [q.x + ox, q.y + oz])); }
      break;
    }
    if (!ev || !Number.isFinite(best) || t + best > 1e4) return null;
    advance(best);
    if (!hit) { collapse(ev); continue; }
    const a = hit, b = hit.next, k = a.r;
    const v1 = mk(ev.x, ev.y, ev.l, k, t), v2 = mk(ev.x, ev.y, k, ev.r, t);
    v1.prev = ev.prev; ev.prev.next = v1; v1.next = b; b.prev = v1;
    v2.next = ev.next; ev.next.prev = v2; v2.prev = a; a.next = v2;
    ev.dead = true; verts.push(v1, v2);
    prune(v1); prune(v2);
  }
  let capA = 0;
  for (const r of cap) for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; capA -= ((p[0] - ox) * (q[1] - oz) - (q[0] - ox) * (p[1] - oz)) / 2; }
  const want = polyArea(poly);
  if (Math.abs(area + capA - want) > want * 0.02 + 0.5) return null;
  for (const e of edges) e.c += e.nx * ox + e.nz * oz;
  return { sweeps, edges, top: t, cap };
}
