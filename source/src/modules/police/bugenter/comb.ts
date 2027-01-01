
import type { XZ } from '../../../core/data.ts';
import { clamp, dist, edgePoint, Heap, isStreet, type Edge, type RoadGraph, type Snap } from '../nav.ts';

export type Role = 'lead' | 'flank' | 'back';

export interface Heading { e: Edge; s: number; fwd: boolean }

interface Stretch {
  e: Edge;
  far: number;
  along: number;
  back: boolean;
  left: number;
  claimed: number;
  mid: XZ;
}

export interface Leg { e: Edge; fwd: boolean; s0: number; s1: number }
export interface Plan { legs: Leg[]; pts: XZ[]; len: number; end: Heading; gain: number; dead: boolean;   lanes: number }

const TURN = 160;
const backLane = (e: Edge) => !isStreet(e.road);
const usable = (e: Edge) => isStreet(e.road) || (e.road.kind === 'service' && e.road.width >= 4.5 && !e.road.bridge);

function leaving(e: Edge, fwd: boolean): XZ { const q = edgePoint(e, fwd ? e.len : 0); return fwd ? [q.dx, q.dz] : [-q.dx, -q.dz]; }
function entering(e: Edge, fwd: boolean): XZ { const q = edgePoint(e, fwd ? 0 : e.len); return fwd ? [q.dx, q.dz] : [-q.dx, -q.dz]; }

function cut(l: Leg, out: XZ[]) {
  const { e, s0, s1 } = l, put = (p: XZ) => { const q = out[out.length - 1]; if (!q || dist(q[0], q[1], p[0], p[1]) > 0.5) out.push(p); };
  const a = edgePoint(e, s0), b = edgePoint(e, s1);
  put([a.x, a.z]);
  if (l.fwd) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0 && e.cum[i] < s1) put(e.pts[i]); }
  else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < s0 && e.cum[i] > s1) put(e.pts[i]);
  put([b.x, b.z]);
}

export function headingOf(g: RoadGraph, x: number, z: number, fx: number, fz: number, comp: number): (Heading & { off: number }) | null {
  let best: Snap | null = null, bc = Infinity;
  const tried = new Set<Edge>();
  for (let i = 0; i < 4; i++) {
    const s = g.snap(x, z, 14, (e) => !tried.has(e) && g.comp(e) === comp);
    if (!s) break;
    tried.add(s.edge);
    const c = s.dist + (1 - Math.abs(s.dx * fx + s.dz * fz)) * 12 + (backLane(s.edge) ? 3 : 0);
    if (c < bc) { bc = c; best = s; }
  }
  return best && { e: best.edge, s: best.s, fwd: best.dx * fx + best.dz * fz >= 0, off: best.dist - best.edge.road.width / 2 };
}

export class Net {
  readonly at: XZ;
  readonly radius: number;
  readonly comp: number;
  readonly from: Snap;
  private g: RoadGraph;
  private map = new Map<Edge, Stretch>();
  private ends: XZ[] = [];
  private lanes: boolean;
  private jams = new Set<Edge>();
  private wrong: number;
  bias: ((e: Edge) => number) | null = null;

  static around(g: RoadGraph, x: number, z: number, dir: XZ, radius: number, wrong = 1.5, inside: (x: number, z: number) => boolean = () => true) {
    const s = g.snap(x, z, 20, (e) => isStreet(e.road) && g.comp(e) === g.main) ?? g.snap(x, z, 60, (e) => g.comp(e) === g.main && usable(e));
    return s ? new Net(g, s, [x, z], dir, radius, wrong, inside) : null;
  }

  private constructor(g: RoadGraph, s: Snap, at: XZ, dir: XZ, radius: number, wrong: number, inside: (x: number, z: number) => boolean) {
    this.g = g; this.from = s; this.at = at; this.radius = radius; this.comp = g.comp(s.edge); this.wrong = wrong;
    const reach = radius * 1.7, dl = Math.hypot(dir[0], dir[1]);
    let lanes = false;
    const add = (e: Edge, far: number) => {
      const q = edgePoint(e, e.len / 2), ox = q.x - at[0], oz = q.z - at[1], d = Math.hypot(ox, oz);
      if (!inside(q.x, q.z)) return;
      const back = backLane(e);
      if (back && e.len > 15) lanes = true;
      this.map.set(e, { e, far, along: dl > 0.1 && d > 1 ? ((ox * dir[0] + oz * dir[1]) / (d * dl)) * clamp(d / 30, 0, 1) : 0, back, left: 1, claimed: 0, mid: [q.x, q.z] });
    };
    add(s.edge, 0);
    const best = new Map<number, number>(), heap = new Heap();
    const seed = (n: number, d: number) => { if (d < reach && d < (best.get(n) ?? Infinity)) { best.set(n, d); heap.push(n, d); } };
    seed(s.edge.b, s.edge.len - s.s); seed(s.edge.a, s.s);
    const done = new Set<number>();
    while (heap.size) {
      const n = heap.pop();
      if (done.has(n)) continue;
      done.add(n);
      const d = best.get(n)!;
      for (const e of g.nodes[n].edges) {
        if (this.map.has(e) || !usable(e)) continue;
        add(e, d + e.len / 2);
        seed(e.a === n ? e.b : e.a, d + e.len);
      }
    }
    this.lanes = lanes;
  }

  get hasLanes() { return this.lanes; }

  private worth(t: Stretch, role: Role) {
    if (t.left <= 0) return 0;
    const k = t.far / this.radius, near = k < 0.5 ? 0.6 + k * 0.8 : Math.max(0.15, 1.5 - k);
    let w: number;
    switch (role) {
      case 'lead': w = t.back ? 0.1 : 0.25 + 1.5 * Math.max(0, t.along) + (k > 0.8 ? 0.4 : 0); break;
      case 'flank': w = t.back ? 0.25 : 1 + 0.3 * t.along; break;
      case 'back': w = t.back ? 3 : 0.2; break;
      default: { const never: never = role; return never; }
    }
    return w * near * t.left * Math.min(t.e.len, 120) * (this.bias ? this.bias(t.e) : 1);
  }

  plan(h: Heading, role: Role, reach = 320, mayTurn = false): Plan | null {
    const g = this.g, lanes = role === 'back' || backLane(h.e);
    interface St { n: number; leg: Leg; cost: number; len: number; gain: number; shared: number; prev: St | null }
    const all: St[] = [], best = new Map<number, number>(), heap = new Heap();
    const price = (e: Edge, fwd: boolean, len: number) => {
      const t = this.map.get(e);
      return len * ((this.jams.has(e) ? 20 : 1) * (t?.claimed ? 2.6 : 1) * (!fwd && e.road.oneway ? this.wrong : 1) * (backLane(e) && role !== 'back' ? 1.8 : 1) * (t ? 1 : 1.3));
    };
    const gainOf = (e: Edge, len: number) => { const t = this.map.get(e); return t ? (this.worth(t, role) * len) / Math.max(1, e.len) : 0; };
    const push = (e: Edge, fwd: boolean, s0: number, extra: number, prev: St | null) => {
      const s1 = fwd ? e.len : 0, l = Math.abs(s1 - s0), n = fwd ? e.b : e.a, cost = (prev?.cost ?? 0) + price(e, fwd, l) + extra, key = e.id * 2 + (fwd ? 1 : 0);
      if (cost >= (best.get(key) ?? Infinity)) return;
      best.set(key, cost);
      const shared = (prev?.shared ?? 0) + (this.map.get(e)?.claimed ? l : 0) + (this.jams.has(e) ? 200 : 0);
      all.push({ n, leg: { e, fwd, s0, s1 }, cost, len: (prev?.len ?? 0) + l, gain: (prev?.gain ?? 0) + gainOf(e, l), shared, prev });
      heap.push(all.length - 1, cost);
    };
    push(h.e, h.fwd, h.s, 0, null);
    if (mayTurn) push(h.e, !h.fwd, h.s, TURN, null);
    let top: St | null = null, ts = -Infinity, dead = false, seen = 0;
    while (heap.size && seen++ < 500) {
      const st = all[heap.pop()], { e, fwd } = st.leg;
      if (st.cost > (best.get(e.id * 2 + (fwd ? 1 : 0)) ?? Infinity)) continue;
      const [hx, hz] = leaving(e, fwd), out = g.nodes[st.n].edges;
      let ways = 0;
      for (const o of out) {
        if (o === e) continue;
        const f = o.a === st.n;
        if (backLane(o) && !(lanes && usable(o))) continue;
        if (!f && o.road.oneway && this.wrong > 4) continue;
        const [ux, uz] = entering(o, f), c = hx * ux + hz * uz;
        if (c < -0.6) continue;
        ways++;
        let again = false;
        for (let q: St | null = st; q && !again; q = q.prev) again = q.leg.e === o;
        if (st.len < reach && !again) push(o, f, f ? 0 : o.len, c < 0.6 ? 12 : 0, st);
      }
      if (st.len < (ways ? 130 : 50)) continue;
      const p = g.nodes[st.n];
      if (st.gain <= 0) continue;
      let k = 1;
      if (!ways) k *= backLane(e) ? 0.55 : 0.3;
      for (const q of this.ends) { const d = dist(q[0], q[1], p.x, p.z); if (d < 90) k *= 0.4 + (0.6 * d) / 90; }
      const score = (st.gain * k - st.shared * 2) / (st.len + 90);
      if (score > ts) { ts = score; top = st; dead = !ways; }
    }
    if (!top || top.gain <= 0) return null;
    const legs: Leg[] = [];
    for (let st: St | null = top; st; st = st.prev) legs.push({ ...st.leg });
    legs.reverse();
    const last = legs[legs.length - 1], over = top.len - reach - 40, l = Math.abs(last.s1 - last.s0);
    if (over > 0 && l - over > 30) { last.s1 += last.fwd ? -over : over; dead = false; }
    const pts: XZ[] = [];
    let len = 0, inside = 0;
    for (const q of legs) { cut(q, pts); const m = Math.abs(q.s1 - q.s0); len += m; if (backLane(q.e)) inside += m; }
    if (pts.length < 2) return null;
    return { legs, pts, len, end: { e: last.e, s: last.s1, fwd: last.fwd }, gain: top.gain, dead, lanes: inside };
  }

  claim(p: Plan, on: boolean) {
    for (const l of p.legs) {
      const t = this.map.get(l.e);
      if (!t) continue;
      if (on) { t.claimed++; t.left = 0; } else t.claimed = Math.max(0, t.claimed - 1);
    }
    const end = p.pts[p.pts.length - 1];
    if (on) {
      this.ends.push(end);
      for (const l of p.legs) {
        const t = this.map.get(l.e);
        if (!t) continue;
        for (const o of this.map.values()) if (o.left > 0 && o.back === t.back && Math.abs(o.mid[0] - t.mid[0]) < 35 && dist(o.mid[0], o.mid[1], t.mid[0], t.mid[1]) < 35) o.left *= 0.3;
      }
    } else { const i = this.ends.indexOf(end); if (i >= 0) this.ends.splice(i, 1); }
  }

  jam(e: Edge) { this.jams.add(e); }

  renew() { for (const t of this.map.values()) if (!t.claimed) t.left = 0.6; }
}
