import type { XZ } from '../../../../../core/data.ts';
import { Path, type CoursePoint } from '../../../graph.ts';
import type { DriveStyle } from '../api.ts';
import type { Leg, Net, Snap } from './net.ts';

export interface Span { leg: number; s0: number; s1: number;   from: number }
export interface Plan { legs: number[]; spans: Span[]; style: DriveStyle }

export const plans = new WeakMap<Path, Plan>();

interface Taste {
    rank: [number, number, number];
    turn: number;
    uturn: number;
}
export const TASTE: Record<DriveStyle, Taste> = {
  direct: { rank: [0.85, 0.95, 1.1], turn: 70, uturn: 160 },
  straight: { rank: [0.7, 1.05, 2.1], turn: 260, uturn: 400 },
  twisty: { rank: [2.3, 1.5, 0.85], turn: 15, uturn: 260 },
};

export type Toll = (l: Leg) => number;

const turnOf = (a: Leg, b: Leg) => Math.max(0, 1 - (a.bx * b.ax + a.bz * b.az));

class Heap {
  k: number[] = []; v: number[] = [];
  get size() { return this.k.length; }
  clear() { this.k.length = this.v.length = 0; }
  push(k: number, v: number) {
    const K = this.k, V = this.v;
    let i = K.length; K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0], k = K.pop()!, v = V.pop()!, n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = k; V[i] = v;
    }
    return top;
  }
}

export interface Start { q: Snap; cost: number }
export interface Found { legs: number[]; a: number; b: number; cost: number }
const WRONG = 60, WRONG_M = 0.8;

export interface EscapeAsk {
  p: XZ; yaw: number; from: XZ; style: DriveStyle; len: number; rng: () => number;
  toward?: XZ; shun?: Path | null; avoid?: readonly XZ[];
    recent?: ReadonlySet<number>;
    start?: Snap;
    keep?: boolean;
}

interface Branch { leg: number; len: number; score: number; up: Branch | null; straight: number; best: number; side: number; ex: number; ez: number }

export class Planner {
  net: Net;
  private g: Float64Array; private prev: Int32Array; private seen: Uint32Array; private shut: Uint32Array; private gen = 0;
  private heap = new Heap();
    roam: number;

  constructor(net: Net) {
    this.net = net;
    const n = net.legs.length;
    this.g = new Float64Array(n); this.prev = new Int32Array(n); this.seen = new Uint32Array(n); this.shut = new Uint32Array(n);
    this.roam = Math.min(850, Math.max(180, Math.sqrt(net.extent) * 3));
  }

  private per(l: Leg, t: Taste) {
    let w = this.net.mixed ? t.rank[l.rank] : 1;
    if (l.width < 6.5) w *= 1.3;
    return w;
  }

  starts(p: XZ, yaw: number | undefined, uturn: number, core = false, wrong = false): Start[] {
    const net = this.net;
    let list = net.near(p[0], p[1], 25);
    if (!list.length) { const q = net.nearest(p); if (!q) return []; list = net.near(q.x, q.z, 12); }
    if (core && list.some((q) => net.legs[q.leg].core)) list = list.filter((q) => net.legs[q.leg].core);
    const d0 = list[0].d, fx = yaw === undefined ? 0 : -Math.sin(yaw), fz = yaw === undefined ? 0 : -Math.cos(yaw), out: Start[] = [];
    const twin = yaw === undefined ? this.twin(list[0]) : null;
    if (twin) out.push({ q: twin, cost: 20 });
    for (const q of list.slice(0, 4)) {
      if (q.d > d0 + 6) break;
      if (q.leg === twin?.leg) continue;
      for (const o of [q, net.flip(q, wrong)]) {
        if (!o) continue;
        const dot = o.dx * fx + o.dz * fz;
        out.push({ q: o, cost: (o.d - d0) * 8 + (net.legs[o.leg].wrong ? WRONG : 0) + (yaw === undefined ? 0 : uturn * Math.max(0, 0.5 - dot) / 1.5) });
      }
    }
    return out.sort((a, b) => a.cost - b.cost);
  }

  ends(p: XZ): Snap[] {
    const net = this.net, q = net.nearest(p);
    if (!q) return [];
    const out: Snap[] = [];
    for (const o of net.near(q.x, q.z, 6).slice(0, 3)) { out.push(o); const f = net.flip(o); if (f) out.push(f); }
    const twin = this.twin(q);
    if (twin && !out.some((o) => o.leg === twin.leg)) out.push(twin);
    return out;
  }

  private twin(q: Snap): Snap | null {
    const net = this.net, l = net.legs[q.leg];
    if (!net.legs[l.back].wrong || !l.road.name) return null;
    return net.near(q.x, q.z, 30).find((o) => {
      const n = net.legs[o.leg];
      return n !== l && net.legs[n.back].wrong && n.road.name === l.road.name && o.dx * q.dx + o.dz * q.dz < -0.8;
    }) ?? null;
  }

  find(starts: Start[], ends: Snap[], style: DriveStyle, toll?: Toll, limit = 12000, wrong = false): Found | null {
    if (!starts.length || !ends.length) return null;
    const net = this.net, L = net.legs, t = TASTE[style], gen = ++this.gen, heap = this.heap;
    const gx = ends[0].x, gz = ends[0].z, h = net.mixed ? Math.min(...t.rank) : 1;
    const goal = new Map<number, number>();
    for (const e of ends) goal.set(e.leg, e.s);
    const first = new Map<number, number>();
    let best: Found | null = null, bestEnd = -1, cap = Infinity;
    heap.clear();
    for (const { q, cost } of starts) {
      const l = L[q.leg], e = goal.get(q.leg), w = this.per(l, t);
      if (e !== undefined && e >= q.s - 1) {
        const c = cost + Math.max(0, e - q.s) * w;
        if (c < cap) { cap = c; best = { legs: [q.leg], a: q.s, b: Math.max(e, q.s), cost: c }; bestEnd = -1; }
      }
      const c = cost + (l.len - q.s) * w;
      if (this.seen[q.leg] === gen && this.g[q.leg] <= c) continue;
      this.seen[q.leg] = gen; this.g[q.leg] = c; this.prev[q.leg] = -1; first.set(q.leg, q.s);
      const n = net.nodes[l.to];
      heap.push(c + Math.hypot(n[0] - gx, n[1] - gz) * h, q.leg);
    }
    while (heap.size && limit-- > 0) {
      if (heap.k[0] >= cap) break;
      const i = heap.pop();
      if (this.shut[i] === gen) continue;
      this.shut[i] = gen;
      const l = L[i], outs = net.out[l.to];
      for (const j of outs) {
        const o = L[j];
        if (o.wrong && !wrong) continue;
        if (j === l.back && (outs.length > 2 || (outs.length === 2 && !L[outs[0] === j ? outs[1] : outs[0]].wrong))) continue;
        const extra = (toll ? toll(o) : 0) + (o.wrong ? WRONG + o.len * WRONG_M : 0);
        if (extra === Infinity) continue;
        const bend = j === l.back ? 300 : t.turn * turnOf(l, o) + o.bend * t.turn * 0.4;
        const c0 = this.g[i] + bend + extra, w = this.per(o, t), e = goal.get(j);
        if (e !== undefined && c0 + e * w < cap) { cap = c0 + e * w; bestEnd = i; best = { legs: [j], a: 0, b: e, cost: cap }; }
        const c = c0 + o.len * w;
        if (this.seen[j] === gen && this.g[j] <= c) continue;
        this.seen[j] = gen; this.g[j] = c; this.prev[j] = i; this.shut[j] = 0;
        const n = net.nodes[o.to];
        heap.push(c + Math.hypot(n[0] - gx, n[1] - gz) * h, j);
      }
    }
    if (best && bestEnd >= 0) {
      for (let i = bestEnd; i >= 0; i = this.prev[i]) best.legs.push(i);
      best.legs.reverse();
      best.a = first.get(best.legs[0]) ?? 0;
    }
    return best;
  }

  around(points: readonly XZ[], r = 22): Set<number> {
    const out = new Set<number>();
    for (const p of points) for (const q of this.net.near(p[0], p[1], r)) out.add(this.net.legs[q.leg].pair);
    return out;
  }

  private shunned(path: Path | null | undefined) {
    const out = new Set<number>();
    if (!path) return out;
    const known = plans.get(path);
    if (known) for (const i of known.legs) out.add(this.net.legs[i].pair);
    else for (let s = 0; s <= path.length; s += 30) { const p = path.sample(s).at, q = this.net.near(p[0], p[1], 8)[0]; if (q) out.add(this.net.legs[q.leg].pair); }
    return out;
  }

  escape(o: EscapeAsk): Found | null {
    const net = this.net, L = net.legs;
    const starts: Start[] = o.start ? [{ q: o.start, cost: 0 }] : this.starts(o.p, o.yaw, 300, true, !!o.keep);
    if (!starts.length) return null;
    const closed = o.avoid?.length ? this.around(o.avoid) : new Set<number>(), shun = this.shunned(o.shun);
    const open = starts.filter((s) => { const l = L[s.q.leg]; return !closed.has(l.pair) || !o.avoid!.some((a) => this.before(s.q, a)); });
    const pool = open.length ? open : starts;
    const rated = pool.map((s) => {
      const l = L[s.q.leg], reach = o.keep ? 40 : 80, q = net.at(l, Math.min(l.len, s.q.s + reach));
      let x = q.x, z = q.z;
      const over = reach - (l.len - s.q.s);
      if (over > 0) { x += l.bx * over * 0.7; z += l.bz * over * 0.7; }
      const now = Math.hypot(o.from[0] - s.q.x, o.from[1] - s.q.z), then = Math.hypot(o.from[0] - x, o.from[1] - z);
      const trap = !o.keep && !l.core && net.degree[l.to] === 1 ? 700 : 0;
      const c0 = o.keep ? (s.cost - (l.wrong ? WRONG : 0)) * 5 + (l.wrong ? 80 : 0) : s.cost;
      return { q: s.q, cost: c0 + Math.max(0, now - then) * (o.keep ? 3 : 8) + trap };
    }).sort((a, b) => a.cost - b.cost);
    let best: Found | null = null, top = -Infinity;
    for (let i = 0; i < rated.length; i++) {
      const s = rated[i];
      if (best && (i > 1 || s.cost > rated[0].cost + 120)) break;
      const r = o.style === 'direct' ? this.bolt(s.q, o, closed, shun) : this.wander(s.q, o, closed, shun);
      const f = r ?? (o.style === 'direct' ? this.wander(s.q, { ...o, style: 'straight' }, closed, shun) : this.bolt(s.q, o, closed, shun));
      if (f && -f.cost - s.cost > top) { top = -f.cost - s.cost; best = f; }
    }
    return best;
  }

  before(q: Snap, a: XZ) {
    const l = this.net.legs[q.leg];
    for (const n of this.net.near(a[0], a[1], 22)) {
      if (this.net.legs[n.leg].pair !== l.pair) continue;
      return (n.leg === q.leg ? n.s : l.len - n.s) > q.s - 2;
    }
    return false;
  }

  private bolt(q: Snap, o: EscapeAsk, closed: Set<number>, shun: Set<number>): Found | null {
    const net = this.net, L = net.legs, l0 = L[q.leg];
    let dx = q.x - o.from[0], dz = q.z - o.from[1], d = Math.hypot(dx, dz);
    if (d < 5) { dx = q.dx; dz = q.dz; } else { dx = dx / d * 0.6 + q.dx * 0.6; dz = dz / d * 0.6 + q.dz * 0.6; d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; }
    const reach = Math.min(o.len * 0.75, this.roam * 1.1);
    let gx = q.x + dx * reach, gz = q.z + dz * reach;
    if (o.toward) {
      const hx = gx - o.toward[0], hz = gz - o.toward[1], hd = Math.hypot(hx, hz);
      if (hd > this.roam) {
        const a0 = Math.atan2(q.z - o.toward[1], q.x - o.toward[0]), side = (Math.cos(a0) * dz - Math.sin(a0) * dx) >= 0 ? 1 : -1;
        const a1 = a0 + side * Math.min(2, reach / this.roam), r = this.roam * 0.8;
        gx = o.toward[0] + Math.cos(a1) * r; gz = o.toward[1] + Math.sin(a1) * r;
      }
    }
    const toll: Toll = (l) => (closed.has(l.pair) ? Infinity : (shun.has(l.pair) ? l.len * 2 : 0) + (o.recent?.has(l.pair) ? l.len * 0.8 : 0) + (l.core ? 0 : l.len * 3) + (Math.hypot(l.mx - o.from[0], l.mz - o.from[1]) < 70 ? 200 : 0));
    let best: Found | null = null, top = -Infinity;
    for (let k = 0; k < 3; k++) {
      const a = (o.rng() - 0.5) * (k ? 1.6 : 0.5), vx = gx - q.x, vz = gz - q.z;
      const tx = q.x + vx * Math.cos(a) - vz * Math.sin(a), tz = q.z + vx * Math.sin(a) + vz * Math.cos(a);
      let end: Snap | null = null;
      for (const r of [150, 400]) { end = net.near(tx, tz, r).find((e) => L[e.leg].core && !closed.has(L[e.leg].pair) && L[e.leg].pair !== l0.pair) ?? null; if (end) break; }
      if (!end) continue;
      const f = net.flip(end), r = this.find([{ q, cost: 0 }], f ? [end, f] : [end], 'direct', toll, 4000, l0.wrong);
      if (!r) continue;
      let len = r.b - r.a;
      for (let i = 0; i < r.legs.length - 1; i++) len += L[r.legs[i]].len;
      if (len < Math.min(150, o.len * 0.4)) continue;
      const score = Math.hypot(end.x - o.from[0], end.z - o.from[1]) / Math.max(len, 1) * 300 - Math.abs(len - o.len) * 0.3;
      if (score > top) { top = score; best = { ...r, cost: -score }; }
      if (len > o.len * 0.6 && len < o.len * 1.5) break;
    }
    if (best) this.stretch(best, o.len, closed);
    return best;
  }

  private stretch(f: Found, len: number, closed: Set<number>) {
    const L = this.net.legs;
    let total = f.b - f.a;
    for (let i = 0; i < f.legs.length - 1; i++) total += L[f.legs[i]].len;
    if (total > len * 1.15) {
      let run = -f.a;
      for (let i = 0; i < f.legs.length; i++) {
        const l = L[f.legs[i]];
        if (run + l.len >= len) { f.legs = f.legs.slice(0, i + 1); f.b = Math.min(l.len, Math.max(i ? 25 : f.a + 20, len - run)); return; }
        run += l.len;
      }
      return;
    }
    if (total >= len) return;
    let cur = L[f.legs[f.legs.length - 1]];
    total += cur.len - f.b;
    const used = new Set(f.legs.map((i) => L[i].pair));
    while (total < len) {
      let nx = -1, top = -Infinity;
      for (const j of this.net.out[cur.to]) {
        const o = L[j];
        if (j === cur.back || o.wrong || used.has(o.pair) || closed.has(o.pair) || !o.core) continue;
        const s = cur.bx * o.ax + cur.bz * o.az - o.rank * 0.2;
        if (s > top) { top = s; nx = j; }
      }
      if (nx < 0) break;
      cur = L[nx]; used.add(cur.pair); f.legs.push(nx); total += cur.len;
    }
    f.b = Math.max(Math.min(cur.len, 20), cur.len - Math.max(0, total - len));
  }

  private wander(q: Snap, o: EscapeAsk, closed: Set<number>, shun: Set<number>): Found | null {
    const net = this.net, L = net.legs, twisty = o.style === 'twisty', len = o.len, mixed = net.mixed;
    const l0 = L[q.leg], d0 = Math.hypot(q.x - o.from[0], q.z - o.from[1]);
    const noise = new Map<number, number>();
    const jit = (i: number) => { let v = noise.get(i); if (v === undefined) noise.set(i, (v = o.rng())); return v; };
    const like = twisty ? [-1.6, -0.5, 0.8] : [0.9, 0.5, -1.3];
    const e0 = net.nodes[l0.to];
    const value = (b: Branch) => {
      const away = Math.hypot(b.ex - o.from[0], b.ez - o.from[1]) - d0, off = Math.hypot(b.ex - q.x, b.ez - q.z);
      let v = b.score + away * (twisty ? 0.5 : 0.3) + off * 0.3 + (twisty ? 0 : Math.min(b.best, 700) * 0.6);
      if (o.toward) v -= Math.max(0, Math.hypot(b.ex - o.toward[0], b.ez - o.toward[1]) - this.roam) * 1.5;
      return v;
    };
    const hope = (b: Branch) => {
      if (!mixed) return 0;
      const l = L[b.leg];
      return twisty ? -Math.min(l.toSmall, 500) * 0.8 : -Math.min(l.toBig, 500) * 0.6 + Math.min(l.run - l.len, 400) * 0.4;
    };
    let beam: Branch[] = [{ leg: q.leg, len: l0.len - q.s, score: 0, up: null, straight: l0.len - q.s, best: l0.len - q.s, side: 0, ex: e0[0], ez: e0[1] }];
    let best: Branch | null = null, top = -Infinity;
    const offer = (b: Branch) => {
      const v = value(b) - Math.max(0, len - b.len) * 2;
      if (v > top) { top = v; best = b; }
    };
    for (let step = 0; step < 160 && beam.length; step++) {
      let k = 0;
      for (let i = 1; i < beam.length; i++) if (beam[i].len < beam[k].len) k = i;
      const b = beam[k];
      beam[k] = beam[beam.length - 1]; beam.pop();
      if (b.len >= len) { offer(b); continue; }
      const l = L[b.leg];
      let any = false;
      for (const j of net.out[l.to]) {
        const n = L[j];
        if (j === l.back || (n.wrong && !(l.wrong && b.len < 250)) || closed.has(n.pair) || (l.core && !n.core)) continue;
        const dot = l.bx * n.ax + l.bz * n.az;
        if (dot < -0.6) continue;
        let seen = false;
        for (let u: Branch | null = b; u; u = u.up) if (L[u.leg].pair === n.pair) { seen = true; break; }
        if (seen) continue;
        any = true;
        const turn = dot < 0.7, side = turn ? Math.sign(l.bx * n.az - l.bz * n.ax) : b.side;
        const m = Math.min(n.len, Math.max(30, len - b.len));
        let s = mixed ? like[n.rank] * m : 0;
        if (n.width < 6.5) s -= m * 0.6;
        if (n.wrong) s -= 200;
        if (twisty) {
          if (turn) {
            s += b.straight < 40 ? -50 : b.straight < 70 ? 20 : 130 + Math.min(80, (b.straight - 70) * 0.5);
            if (b.side) s += side !== b.side ? 80 : -110;
          } else if (b.straight > 140) s -= m * 0.6;
          s += jit(j) * 80;
        } else {
          if (turn) s -= (mixed && l.rank === 2 && n.rank < 2 ? 80 : 380) + (1 - dot) * 60;
          s -= n.bend * 120;
          if (turn) s += Math.min(n.run, 600) * 0.5;
          s += jit(j) * (turn ? 100 : 10);
        }
        if (shun.has(n.pair)) s -= m * 2.5 + 60;
        if (o.recent?.has(n.pair)) s -= m * 0.8;
        if (b.len > 60 && Math.hypot(n.mx - o.from[0], n.mz - o.from[1]) < 90) s -= 400;
        const e = net.nodes[n.to];
        const run = turn ? m : b.straight + m;
        const c: Branch = { leg: j, len: b.len + n.len, score: b.score + s, up: b, straight: run, best: Math.max(b.best, run), side, ex: e[0], ez: e[1] };
        const twin = beam.findIndex((x) => x.leg === j);
        if (twin < 0) beam.push(c); else if (beam[twin].score < c.score) beam[twin] = c;
      }
      if (!any) offer(b);
      if (beam.length > 14) {
        let w = 0, low = Infinity;
        for (let i = 0; i < beam.length; i++) { const v = (value(beam[i]) + hope(beam[i])) / (beam[i].len + 300); if (v < low) { low = v; w = i; } }
        beam[w] = beam[beam.length - 1]; beam.pop();
      }
    }
    for (const b of beam) offer(b);
    const win = best as Branch | null;
    if (!win || win.len < Math.min(60, len * 0.5)) return null;
    const legs: number[] = [];
    for (let u: Branch | null = win; u; u = u.up) legs.push(u.leg);
    legs.reverse();
    const last = L[win.leg];
    return { legs, a: q.s, b: Math.min(last.len, Math.max(legs.length > 1 ? 25 : q.s + 20, last.len - Math.max(0, win.len - len))), cost: -top };
  }

  path(f: Found, style: DriveStyle): Path {
    const net = this.net, pts: CoursePoint[] = [], spans: Span[] = [];
    let total = 0;
    const push = (x: number, z: number, width: number) => {
      const p = pts[pts.length - 1];
      if (p) {
        const d = Math.hypot(x - p.at[0], z - p.at[1]);
        if (d < 1.5) return;
        p.width = width; total += d;
      }
      pts.push({ at: [x, z], width });
    };
    f.legs.forEach((i, k) => {
      const l = net.legs[i], a = k ? 0 : f.a, b = k === f.legs.length - 1 ? f.b : l.len;
      const p = net.at(l, a);
      push(p.x, p.z, l.width);
      const s0 = total;
      for (let m = 1; m < l.pts.length - 1; m++) if (l.cum[m] > a + 1 && l.cum[m] < b - 1) push(l.pts[m][0], l.pts[m][1], l.width);
      net.at(l, b, p);
      push(p.x, p.z, l.width);
      spans.push({ leg: i, s0, s1: total, from: a });
    });
    if (pts.length < 2) { const l = net.legs[f.legs[0]], p = pts[0].at; pts.push({ at: [p[0] + l.bx * 2, p[1] + l.bz * 2], width: l.width }); }
    const path = new Path(pts);
    plans.set(path, { legs: f.legs, spans, style });
    return path;
  }
}
