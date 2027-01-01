import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, edgePoint, isStreet, Path, type Edge, type RoadGraph, type Snap } from '../../nav.ts';

export interface Walk { pts: XZ[]; edges: Edge[]; len: number; end: Snap & { fwd: boolean };   nodes: { n: number; len: number; e: Edge; dx: number; dz: number }[] }

const usable = (e: Edge) => isStreet(e.road) && !e.road.tunnel;

export function leaving(e: Edge, n: number): XZ {
  const k = e.a === n ? 1 : -1, q = edgePoint(e, k > 0 ? Math.min(8, e.len / 2) : Math.max(e.len - 8, e.len / 2));
  return [q.dx * k, q.dz * k];
}

export const start = (e: Edge, n: number): Snap & { fwd: boolean } => { const fwd = e.a === n, s = fwd ? 0 : e.len; return { edge: e, s, dist: 0, fwd, ...edgePoint(e, s) }; };

export function walk(g: RoadGraph, from: Snap, fwd: boolean, len: number, bend = 0.7): Walk {
  let e = from.edge, s = from.s, f = fwd, run = 0;
  const pts: XZ[] = [[from.x, from.z]], edges: Edge[] = [], nodes: Walk['nodes'] = [], used = new Set<Edge>();
  for (let i = 0; i < 50; i++) {
    used.add(e); edges.push(e);
    const rem = f ? e.len - s : s, go = Math.min(rem, len - run), to = f ? s + go : s - go;
    if (f) { for (let j = 0; j < e.pts.length; j++) if (e.cum[j] > s + 0.3 && e.cum[j] < to - 0.3) pts.push(e.pts[j]); }
    else for (let j = e.pts.length - 1; j >= 0; j--) if (e.cum[j] < s - 0.3 && e.cum[j] > to + 0.3) pts.push(e.pts[j]);
    const q = edgePoint(e, to);
    if (go > 0.3) pts.push([q.x, q.z]);
    run += go; s = to;
    if (run >= len - 0.01) break;
    const n = f ? e.b : e.a, k = f ? 1 : -1, back = edgePoint(e, f ? Math.max(0, e.len - 6) : Math.min(e.len, 6));
    const hx = back.dx * k, hz = back.dz * k;
    nodes.push({ n, len: run, e, dx: hx, dz: hz });
    let best: Edge | null = null, top = bend;
    for (const o of g.nodes[n].edges) {
      if (used.has(o) || !usable(o)) continue;
      const [ox, oz] = leaving(o, n), d = ox * hx + oz * hz + (o.road.name && o.road.name === e.road.name ? 0.15 : 0);
      if (d > top) { top = d; best = o; }
    }
    if (!best) break;
    e = best; f = e.a === n; s = f ? 0 : e.len;
  }
  return { pts, edges, len: run, end: { edge: e, s, dist: 0, fwd: f, ...edgePoint(e, s) }, nodes };
}

export const join = (a: XZ[], b: XZ[]): XZ[] => {
  const out = a.slice();
  for (const p of b) { const l = out[out.length - 1]; if (!l || dist(l[0], l[1], p[0], p[1]) > 0.5) out.push(p); }
  return out;
};

export interface Lane {
  side: number;
  off: number;
  pts: XZ[];
  on: number;
  end: Snap & { fwd: boolean };
  name?: string;
}

export interface LaneRules { near: number; far: number; run: number; legal: boolean }

export function beside(g: RoadGraph, x: number, z: number, fx: number, fz: number, side: number, along: number, R: LaneRules, comp: number): (Snap & { fwd: boolean; off: number }) | null {
  const cx = x + fx * along, cz = z + fz * along;
  const ok = (e: Edge) => usable(e) && e.road.width >= 6 && g.comp(e) === comp;
  for (let r = R.near; r <= R.far; r += 30) {
    const px = cx - fz * r * side, pz = cz + fx * r * side;
    const s = g.snap(px, pz, 24, ok);
    if (!s) continue;
    const k = s.dx * fx + s.dz * fz, off = (-(s.x - x) * fz + (s.z - z) * fx) * side;
    if (Math.abs(k) < 0.85 || off < R.near || off > R.far || (R.legal && s.edge.road.oneway && k < 0)) continue;
    return { ...s, fwd: k > 0, off };
  }
  return null;
}

export function stretchBeside(g: RoadGraph, s: Snap & { fwd: boolean }, x: number, z: number, fx: number, fz: number, side: number, R: LaneRules, len: number): Walk | null {
  const w = walk(g, s, s.fwd, len);
  const off = (-(w.end.x - x) * fz + (w.end.z - z) * fx) * side;
  return w.len >= R.run * 0.6 && (w.end.x - s.x) * fx + (w.end.z - s.z) * fz > w.len * 0.75 && off > R.near * 0.7 && off < R.far * 1.4 ? w : null;
}

export function parallel(g: RoadGraph, me: Snap, ux: number, uz: number, x: number, z: number, fx: number, fz: number, side: number, R: LaneRules): Lane | null {
  const ok = (e: Edge, f: boolean) => e.road.width >= 6 && !(R.legal && e.road.oneway && !f);
  const lat = (px: number, pz: number) => (-(px - x) * fz + (pz - z) * fx) * side;
  const along = (px: number, pz: number) => (px - x) * fx + (pz - z) * fz;
  const k = me.dx * fx + me.dz * fz, out = lat(me.x, me.z), f = k > 0, facing = (me.dx * ux + me.dz * uz) * k > 0;
  if (Math.abs(k) > 0.8 && out > R.near * 0.8 && out < R.far * 1.2 && facing && ok(me.edge, f)) {
    const w = stretchBeside(g, { ...me, fwd: f }, x, z, fx, fz, side, R, R.run + 120);
    if (w) return { side, off: out, pts: w.pts, on: 0, end: w.end, name: me.edge.road.name };
  }
  if (Math.abs(k) < 0.7 || Math.abs(out) > 25) {
    if (out < 25) return null;
    const s = beside(g, x, z, fx, fz, side, clamp(along(me.x, me.z) + 30, 0, 110), R, g.comp(me.edge));
    const w = s && stretchBeside(g, s, x, z, fx, fz, side, R, R.run + 100);
    if (!s || !w) return null;
    const head = g.route(me, s, { heading: [ux, uz] });
    if (head.length < 2) return null;
    const H = new Path(head), e = H.at(H.len - 2);
    if (H.len > 200 || (H.len > 5 && e.dx * fx + e.dz * fz < -0.3)) return null;
    return { side, off: s.off, pts: join(head, w.pts), on: H.len, end: w.end, name: s.edge.road.name };
  }
  if (!facing) return null;
  const lead = walk(g, me, f, 200);
  const whole = new Path(lead.pts);
  let tries = 0;
  for (const j of lead.nodes) {
    if (j.len < 12) continue;
    for (const o of g.nodes[j.n].edges) {
      if (o === j.e || lead.edges.includes(o) || !usable(o) || !ok(o, o.a === j.n)) continue;
      const [ox, oz] = leaving(o, j.n);
      if ((-ox * fz + oz * fx) * side < 0.6) continue;
      if (++tries > 4) return null;
      const arm = walk(g, start(o, j.n), o.a === j.n, R.far + 20, 0.6);
      for (const c of arm.nodes) {
        const N = g.nodes[c.n], off = lat(N.x, N.z);
        if (off < R.near || off > R.far) continue;
        for (const p of g.nodes[c.n].edges) {
          if (arm.edges.includes(p) || !usable(p) || !ok(p, p.a === c.n)) continue;
          const [px, pz] = leaving(p, c.n);
          if (px * fx + pz * fz < 0.8) continue;
          const w = stretchBeside(g, start(p, c.n), x, z, fx, fz, side, R, R.run + 120);
          if (!w) continue;
          const head = join(cut(whole, j.len), cut(new Path(arm.pts), c.len));
          return { side, off, pts: join(head, w.pts), on: new Path(head).len, end: w.end, name: p.road.name };
        }
      }
    }
  }
  return null;
}

function cut(p: Path, len: number): XZ[] {
  const out = p.pts.filter((_, i) => p.cum[i] < len - 0.5), q = p.at(len);
  out.push([q.x, q.z]);
  return out;
}

export interface Way { path: Path; weight: number;   fork: number; at?: XZ; name?: string }

export function ways(g: RoadGraph, at: XZ, vel: XZ, len = 260): Way[] {
  const sp = Math.hypot(vel[0], vel[1]);
  if (sp < 3) return [];
  const fx = vel[0] / sp, fz = vel[1] / sp;
  const s = g.snap(at[0], at[1], 20, (e) => usable(e) && g.comp(e) === g.main);
  if (!s) return [];
  const k = s.dx * fx + s.dz * fz, f = k > 0;
  const main = walk(g, s, f, len, -0.3);
  if (main.len < 30) return [];
  const whole = new Path(main.pts), out: Way[] = [{ path: whole, weight: 0.5, fork: 0, name: main.end.edge.road.name }];
  const sides = [0, 0];
  const add = (n: number, fork: number, hx: number, hz: number, skip: Edge[], w: number) => {
    for (const o of g.nodes[n].edges) {
      if (skip.includes(o) || !usable(o)) continue;
      const [ox, oz] = leaving(o, n);
      if (Math.abs(ox * hx + oz * hz) > 0.7) continue;
      const b = walk(g, start(o, n), o.a === n, Math.max(120, len - fork), 0.3);
      if (b.len < 60) continue;
      const i = -ox * hz + oz * hx > 0 ? 1 : 0;
      const weight = w * (sides[i]++ ? 0.6 : 1) * (o.road.kind === 'residential' ? 0.85 : 1) * (o.road.oneway && o.a !== n ? 0.6 : 1);
      out.push({ path: new Path(join(cut(whole, fork), b.pts)), weight, fork, name: b.end.edge.road.name });
    }
  };
  const behind = f ? s.s : s.edge.len - s.s;
  if (behind < 25) add(f ? s.edge.a : s.edge.b, 0, fx, fz, [s.edge], 0.35);
  for (const j of main.nodes) {
    if (j.len > 180 || out.length > 6) break;
    add(j.n, j.len, j.dx, j.dz, main.edges, 0.4 * clamp(1 - j.len / 300, 0.4, 1));
  }
  const [first, ...rest] = out;
  return [first, ...rest.sort((a, b) => b.weight - a.weight)];
}
