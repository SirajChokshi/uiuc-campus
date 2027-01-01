import type { XZ } from '../../../../core/data.ts';
import { dist, edgePoint, Heap, isStreet, type Edge, type RoadGraph, type Snap } from '../../nav.ts';

export interface Wayin { pts: XZ[]; len: number;   dx: number; dz: number }

const price = (e: Edge) => (isStreet(e.road) ? 1 : 2.5);

export class Field {
  private g: RoadGraph;
  private cost = new Map<number, number>();
  private next = new Map<number, Edge>();
  readonly goal: Snap;
  private barred: Set<Edge>;

  constructor(G: RoadGraph, goal: Snap, max: number, barred: Set<Edge> = new Set()) {
    this.g = G; this.goal = goal; this.barred = barred;
    const heap = new Heap(), e = goal.edge;
    const seed = (n: number, c: number) => { if (c < (this.cost.get(n) ?? Infinity)) { this.cost.set(n, c); this.next.delete(n); heap.push(n, c); } };
    seed(e.a, goal.s * price(e)); seed(e.b, (e.len - goal.s) * price(e));
    const done = new Set<number>();
    while (heap.size) {
      const u = heap.pop();
      if (done.has(u)) continue;
      done.add(u);
      const c0 = this.cost.get(u)!;
      for (const o of G.nodes[u].edges) {
        if (o === e || barred.has(o) || o.road.tunnel) continue;
        const v = o.a === u ? o.b : o.a, c = c0 + o.len * price(o);
        if (c > max || c >= (this.cost.get(v) ?? Infinity)) continue;
        this.cost.set(v, c); this.next.set(v, o); heap.push(v, c);
      }
    }
  }

  private start(s: Snap, face?: XZ): { fwd: boolean; c: number } | null {
    const e = s.edge;
    if (this.barred.has(e)) return null;
    const k = price(e), turn = (fwd: boolean) => (face && (s.dx * face[0] + s.dz * face[1]) * (fwd ? 1 : -1) < -0.3 ? 200 : 0);
    let f: number, b: number;
    if (e === this.goal.edge) {
      const d = this.goal.s - s.s;
      f = d >= 0 ? d * k + turn(true) : Infinity; b = d < 0 ? -d * k + turn(false) : Infinity;
    } else {
      f = (e.len - s.s) * k + (this.cost.get(e.b) ?? Infinity) + turn(true);
      b = s.s * k + (this.cost.get(e.a) ?? Infinity) + turn(false);
    }
    if (f === Infinity && b === Infinity) return null;
    return f <= b ? { fwd: true, c: f } : { fwd: false, c: b };
  }

  far(s: Snap, face?: XZ) { return this.start(s, face)?.c ?? Infinity; }

  way(s: Snap, face?: XZ): Wayin | null {
    const st = this.start(s, face);
    if (!st) return null;
    const pts: XZ[] = [[s.x, s.z]], goal = this.goal;
    let len = 0;
    const add = (p: XZ) => { const l = pts[pts.length - 1], d = dist(l[0], l[1], p[0], p[1]); if (d > 0.5) { pts.push(p); len += d; } };
    const run = (e: Edge, a: number, b: number) => {
      if (b >= a) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > a && e.cum[i] < b) add(e.pts[i]); }
      else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < a && e.cum[i] > b) add(e.pts[i]);
      const q = edgePoint(e, b); add([q.x, q.z]);
    };
    if (s.edge === goal.edge) run(s.edge, s.s, goal.s);
    else {
      run(s.edge, s.s, st.fwd ? s.edge.len : 0);
      let n = st.fwd ? s.edge.b : s.edge.a;
      for (let i = 0; i < 400; i++) {
        const o = this.next.get(n);
        if (!o) break;
        run(o, o.a === n ? 0 : o.len, o.a === n ? o.len : 0);
        n = o.a === n ? o.b : o.a;
      }
      run(goal.edge, n === goal.edge.a ? 0 : goal.edge.len, goal.s);
    }
    const k = st.fwd ? 1 : -1;
    return { pts, len, dx: s.dx * k, dz: s.dz * k };
  }

  spots(lo: number, hi: number, step = 30): Snap[] {
    const out: Snap[] = [], put = (e: Edge, s: number) => out.push({ edge: e, s, dist: 0, ...edgePoint(e, s) });
    const ok = (e: Edge) => isStreet(e.road) && !e.road.tunnel && !e.road.bridge && !(e.road.layer ?? 0);
    const g = this.goal;
    if (ok(g.edge)) for (let d = Math.max(lo, 10); d <= hi; d += step) {
      if (g.s + d <= g.edge.len) put(g.edge, g.s + d);
      if (g.s - d >= 0) put(g.edge, g.s - d);
    }
    for (const [n, c] of this.cost) {
      if (c > hi) continue;
      for (const o of this.g.nodes[n].edges) {
        if (o === g.edge || o === this.next.get(n) || this.barred.has(o) || !ok(o)) continue;
        const m = o.a === n ? o.b : o.a;
        if ((this.cost.get(m) ?? Infinity) < c || (this.cost.get(m) === c && m < n)) continue;
        const first = c >= lo ? c + 4 : lo + ((n * 7) % step);
        for (let d = first; d <= hi && d - c <= o.len; d += step) put(o, o.a === n ? d - c : o.len - (d - c));
      }
    }
    return out;
  }
}
