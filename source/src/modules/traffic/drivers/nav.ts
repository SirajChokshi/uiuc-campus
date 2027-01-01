import type { Road } from '../../../core/data.ts';
import { BIKE, BUS, CAR, type Edge, type Lane, type LaneGraph, type Turn } from '../graph.ts';
import { sample } from '../path.ts';

const P = sample();

export interface Spot {
  leg: number;
  s: number;
  dist: number;
  extra?: number;
  lat: number;
}

export interface Leg {
  i: number;
  e: Edge;
  wrong: boolean;
  len: number;
}

export interface Hop { leg: number; turn: Turn; angle: number; }

export interface Way {
  legs: number[];
  s0: number;
  s1: number;
  cost: number;
  len: number;
}

export interface RouteOpts {
  urgent?: boolean;
  wrong?: number;
  avoid?: Map<number, number>;
  calm?: boolean;
  uturn?: number;
}

export class Heap {
  k: number[] = [];
  v: number[] = [];
  get size() { return this.k.length; }
  push(k: number, v: number) {
    const K = this.k, V = this.v;
    let i = K.length;
    K.push(k); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = k; V[i] = v;
  }
  pop(): number {
    const K = this.k, V = this.v, top = V[0], k = K.pop()!, v = V.pop()!, n = K.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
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

export const lanesOf = (e: Edge, cls: number): Lane[] => (cls === BIKE ? (e.bike ? [e.bike] : []) : e.lanes);

export class Nav {
  g: LaneGraph;
  legs: Leg[] = [];
  private backs: Map<number, number> = new Map();
  private hops = new Map<number, Hop[]>();
  private cost: Float64Array;
  private prev: Int32Array;
  private seen: Uint32Array;
  private done: Uint32Array;
  private stamp = 0;
  private core = new Map<number, Uint8Array>();

  roads: Road[] = [];

  constructor(g: LaneGraph, roads: Road[] = []) {
    this.g = g; this.roads = roads;
    for (const e of g.edges) this.legs.push({ i: this.legs.length, e, wrong: false, len: e.center.len });
    for (const e of g.edges) if (e.oneway && !e.roundabout && e.cls & (CAR | BUS | BIKE) && !e.portal) {
      this.backs.set(e.id, this.legs.length);
      this.legs.push({ i: this.legs.length, e, wrong: true, len: e.center.len });
    }
    const n = this.legs.length;
    this.cost = new Float64Array(n); this.prev = new Int32Array(n); this.seen = new Uint32Array(n); this.done = new Uint32Array(n);
  }

  back(i: number): number {
    const l = this.legs[i];
    return l.wrong ? l.e.id : l.e.rev ? l.e.rev.id : this.backs.get(i) ?? -1;
  }

  usable(i: number, cls: number) { const e = this.legs[i].e; return (e.cls & cls) !== 0 && (cls === BIKE ? !!e.bike : e.lanes.length > 0); }

  inCore(i: number, cls: number) {
    let c = this.core.get(cls);
    if (!c) {
      c = new Uint8Array(this.g.edges.length);
      const any = this.g.edges.some((e) => e.roam & cls);
      const seeds = this.g.edges.filter((e) => (any ? e.roam & cls : this.usable(e.id, cls)));
      const flood = (fwd: boolean) => {
        const mark = new Uint8Array(c!.length), st = seeds.map((e) => e);
        for (const e of st) mark[e.id] = 1;
        while (st.length) {
          const e = st.pop()!;
          if (fwd) { for (const m of e.moves) if (!mark[m.to.id] && this.usable(m.to.id, cls)) { mark[m.to.id] = 1; st.push(m.to); } }
          else for (const f of e.revMoves) if (!mark[f.id] && this.usable(f.id, cls)) { mark[f.id] = 1; st.push(f); }
        }
        return mark;
      };
      const a = flood(true), b = flood(false);
      for (let i = 0; i < c.length; i++) c[i] = a[i] & b[i];
      this.core.set(cls, c);
    }
    return c[this.legs[i].e.id] === 1;
  }

  at(i: number, s: number, o = P, lat = 0) {
    const l = this.legs[i];
    if (!l.wrong) return l.e.center.at(s, o, lat);
    l.e.center.at(l.len - s, o, -lat);
    o.dx = -o.dx; o.dz = -o.dz;
    return o;
  }
  endX(i: number) { const l = this.legs[i]; return l.wrong ? l.e.from.x : l.e.to.x; }
  endZ(i: number) { const l = this.legs[i]; return l.wrong ? l.e.from.z : l.e.to.z; }

  next(i: number): Hop[] {
    let h = this.hops.get(i);
    if (h) return h;
    h = [];
    const l = this.legs[i], e = l.e;
    if (!l.wrong) for (const m of e.moves) h.push({ leg: m.to.id, turn: m.turn, angle: m.angle });
    const node = l.wrong ? e.from : e.to, ix = l.wrong ? -e.outX : e.inX, iz = l.wrong ? -e.outZ : e.inZ;
    const add = (j: number, ox: number, oz: number) => {
      if (j === this.back(i)) return;
      const angle = Math.atan2(iz * ox - ix * oz, ix * ox + iz * oz);
      if (Math.abs(angle) > 2.6) return;
      h!.push({ leg: j, turn: Math.abs(angle) < 0.6 ? 'straight' : angle > 0 ? 'left' : 'right', angle });
    };
    if (l.wrong) for (const f of node.outs) add(f.id, f.outX, f.outZ);
    for (const f of node.ins) { const j = this.backs.get(f.id); if (j !== undefined) add(j, -f.inX, -f.inZ); }
    this.hops.set(i, h);
    return h;
  }

  spots(x: number, z: number, cls: number, r: number, wrong = false): Spot[] {
    const out: Spot[] = [];
    for (const e of this.g.edgesNear(x, z, r)) {
      if (!this.usable(e.id, cls)) continue;
      const q = e.center.project(x, z);
      if (q.dist > r) continue;
      out.push({ leg: e.id, s: q.s, dist: q.dist, lat: q.lat });
      const b = wrong ? this.backs.get(e.id) : undefined;
      if (b !== undefined) out.push({ leg: b, s: e.center.len - q.s, dist: q.dist, lat: -q.lat });
    }
    return out.sort((a, b) => a.dist - b.dist);
  }

  starts(x: number, z: number, fx: number, fz: number, cls: number, o: RouteOpts = {}, wide = 1): Spot[] {
    const wrong = (o.wrong ?? Infinity) < Infinity;
    let all: Spot[] = [];
    for (const r of [35, 120, 320]) { all = this.spots(x, z, cls, r, wrong); if (all.some((p) => this.inCore(p.leg, cls))) break; }
    if (!all.length) return [];
    const core = all.find((p) => this.inCore(p.leg, cls));
    const lim = Math.max(all[0].dist, core && wide > 1 ? core.dist : 0) + 12 * wide, out: Spot[] = [];
    for (const p of all) {
      if (p.dist > lim || out.length > 14) break;
      this.at(p.leg, p.s);
      const dot = P.dx * fx + P.dz * fz, l = this.legs[p.leg];
      p.extra = p.dist * 0.4 + Math.max(0, p.dist - l.e.width / 2 - 2) * 1.5 + (1 - dot) * (o.uturn ?? (o.urgent ? 4 : 12)) * (p.dist > 15 ? 0.4 : 1) + (l.wrong ? 2 : 0);
      out.push(p);
    }
    return out;
  }

  goals(x: number, z: number, cls: number, o: RouteOpts = {}, wide = 1, hx = 0, hz = 0): Spot[] {
    const wrong = (o.wrong ?? Infinity) < Infinity;
    let all: Spot[] = [];
    for (const r of [40, 120, 400]) { all = this.spots(x, z, cls, r, wrong); if (all.some((p) => this.inCore(p.leg, cls))) break; }
    if (!all.length) return [];
    const core = all.find((p) => this.inCore(p.leg, cls)) ?? all[0];
    const lim = Math.min(core.dist, all[0].dist + (wide > 1 ? 400 : 15)) + 10 * wide, out: Spot[] = [];
    for (const p of all) {
      if (p.dist > lim || out.length > 16) break;
      const l = this.legs[p.leg];
      let extra = p.dist * (o.urgent ? 0.35 : 0.6) + (l.wrong ? 4 : 0);
      if (hx || hz) { this.at(p.leg, p.s); extra += (1 - (P.dx * hx + P.dz * hz)) * 5; }
      if (l.e.rank < 2 && cls === CAR) extra += 1.5;
      p.extra = extra;
      out.push(p);
    }
    return out;
  }

  rate(i: number, cls: number, o: RouteOpts) {
    const l = this.legs[i], e = l.e;
    if (cls === BIKE) return (e.lanes.length ? 0.24 : 0.18) * (l.wrong ? 1.3 : 1);
    if (o.urgent) return ((e.rank < 2 ? 1.7 : e.rank < 3 ? 1.15 : 1) * (l.wrong ? 1.6 : 1)) / Math.max(14, e.speed * 1.5);
    return (e.kind === 'service' ? 2 : 1) / e.speed;
  }

  hopCost(i: number, h: Hop, o: RouteOpts): number {
    const l = this.legs[i], f = this.legs[h.leg];
    let c = 0;
    if (f.wrong) { const w = o.wrong ?? Infinity; if (w === Infinity) return Infinity; c += l.wrong && h.turn === 'straight' ? 0.5 : w; }
    if (o.urgent) c += h.turn === 'uturn' ? 12 : h.turn === 'straight' ? 0 : f.e.rank < 2 && l.e.rank >= 2 ? 4 : 2;
    else {
      c += l.e.control === 'signal' ? 6 : l.e.control === 'stop' ? 5 : l.e.control === 'yield' ? 2 : 0;
      c += h.turn === 'left' ? 4 : h.turn === 'right' ? 2 : h.turn === 'uturn' ? 15 : 0;
    }
    if (o.urgent && !o.calm && !f.wrong) {
      const ls = f.e.lanes;
      let still = 0;
      for (let n = 0; n < ls.length; n++) for (const a of ls[n].agents) if (a.v < 2) still++;
      if (still > 1) c += Math.min(8, (still / ls.length) * 1.5);
    }
    return c + (o.avoid?.get(h.leg) ?? 0);
  }

  route(starts: Spot[], goals: Spot[], cls: number, o: RouteOpts = {}): Way | null {
    if (!starts.length || !goals.length) return null;
    const st = ++this.stamp, heap = new Heap(), origin = new Map<number, Spot>(), goal = new Map<number, Spot>();
    for (const q of goals) if (!goal.has(q.leg)) goal.set(q.leg, q);
    const gx = goals[0].leg, tx = this.endX(gx), tz = this.endZ(gx),
      hmin = (cls === BIKE ? 0.17 : o.urgent ? 1 / 24 : 1 / 18) * (Math.hypot(this.endX(starts[0].leg) - tx, this.endZ(starts[0].leg) - tz) > 800 ? 1.6 : 1.15);
    const H = (i: number) => Math.max(0, Math.hypot(this.endX(i) - tx, this.endZ(i) - tz) - 200) * hmin;
    let best: Way | null = null, bestCost = Infinity, depth = 0;
    const offer = (cost: number, from: number, last: number) => {
      if (cost >= bestCost) return;
      const legs: number[] = [];
      if (from !== last) legs.push(last);
      for (let c = from; c >= 0; c = this.prev[c]) legs.push(c);
      legs.reverse();
      const a = origin.get(legs[0])!, b = goal.get(last)!;
      bestCost = cost;
      best = this.measure({ legs, s0: a.s, s1: b.s, cost, len: 0 });
    };
    for (const p of starts) {
      if (origin.has(p.leg)) continue;
      origin.set(p.leg, p);
      const i = p.leg, base = p.extra ?? 0, r = this.rate(i, cls, o), q = goal.get(i);
      this.prev[i] = -1;
      if (q && q.s >= p.s - 4) offer(base + Math.max(0, q.s - p.s) * r + (q.extra ?? 0), i, i);
      this.cost[i] = base + (this.legs[i].len - p.s) * r; this.prev[i] = -1; this.seen[i] = st;
      heap.push(this.cost[i] + H(i), i);
    }
    while (heap.size) {
      const i = heap.pop();
      if (this.done[i] === st) continue;
      this.done[i] = st;
      const g = this.cost[i];
      if (g >= bestCost) { if (++depth > 40) break; continue; }
      for (const h of this.next(i)) {
        const j = h.leg;
        if (!this.usable(j, cls)) continue;
        const c = g + this.hopCost(i, h, o);
        if (c >= bestCost) continue;
        const r = this.rate(j, cls, o), q = goal.get(j);
        if (q) offer(c + q.s * r + (q.extra ?? 0), i, j);
        const ng = c + this.legs[j].len * r;
        if (this.seen[j] === st && (ng >= this.cost[j] || origin.has(j) || this.done[j] === st)) continue;
        this.cost[j] = ng; this.prev[j] = i; this.seen[j] = st;
        heap.push(ng + H(j), j);
      }
    }
    return best;
  }

  measure(w: Way) {
    let len = w.s1 - w.s0;
    for (let k = 0; k < w.legs.length - 1; k++) len += this.legs[w.legs[k]].len;
    w.len = Math.max(0, len);
    return w;
  }

  between(x: number, z: number, fx: number, fz: number, tx: number, tz: number, cls: number, o: RouteOpts = {}, hx = 0, hz = 0, own?: Spot): Way | null {
    if (own) { const w = this.route([own], this.goals(tx, tz, cls, o, 1, hx, hz), cls, o); if (w) return w; }
    for (const wide of [1, 3, 8]) {
      const w = this.route(this.starts(x, z, fx, fz, cls, o, wide), this.goals(tx, tz, cls, o, wide, hx, hz), cls, o);
      if (w) return w;
    }
    return null;
  }

  escape(start: Spot, cls: number, threat: { x: number; z: number; vx: number; vz: number }, rng: () => number, o: RouteOpts, recent?: Set<number>, mood = 0.5): Way | null {
    this.at(start.leg, start.s);
    const cx = P.x, cz = P.z, d0 = Math.hypot(cx - threat.x, cz - threat.z);
    const px = threat.x + threat.vx * 2.5, pz = threat.z + threat.vz * 2.5;
    const tv = Math.hypot(threat.vx, threat.vz), ax = (cx - px) / (Math.hypot(cx - px, cz - pz) || 1), az = (cz - pz) / (Math.hypot(cx - px, cz - pz) || 1);
    interface N { leg: number; up: N | null; t: number; d: number; pen: number; turns: number }
    const nodes: N[] = [], heap = new Heap(), visited = new Map<number, number>();
    const opts: RouteOpts = { ...o, urgent: true };
    const horizon = cls === BIKE ? 220 : 380;
    const push = (n: N) => { visited.set(n.leg, n.t + n.pen); heap.push(n.t + n.pen, nodes.length); nodes.push(n); };
    const r0 = this.rate(start.leg, cls, opts), rem = this.legs[start.leg].len - start.s;
    let pen0 = 0;
    for (let s = start.s + 15; s < this.legs[start.leg].len + 15; s += 25) {
      this.at(start.leg, Math.min(s, this.legs[start.leg].len));
      const d = Math.hypot(P.x - px, P.z - pz);
      if (d < d0 - 12 && d < 80) pen0 += 12;
    }
    push({ leg: start.leg, up: null, t: rem * r0, d: rem, pen: pen0 + (start.extra ?? 0), turns: 0 });
    let best: N | null = null, bestScore = -Infinity, work = 0;
    const jitter = new Map<number, number>();
    while (heap.size && work++ < 900) {
      const n = nodes[heap.pop()];
      const ex = this.endX(n.leg), ez = this.endZ(n.leg), far = Math.hypot(ex - px, ez - pz);
      const onward = (ex - cx) * ax + (ez - cz) * az;
      let expanded = false;
      if (n.d < horizon) {
        for (const h of this.next(n.leg)) {
          const j = h.leg, f = this.legs[j];
          if (!this.usable(j, cls) || !this.inCore(j, cls) || h.turn === 'uturn') continue;
          let c = this.hopCost(n.leg, h, opts);
          if (c === Infinity) continue;
          const fx = this.endX(j), fz = this.endZ(j), fd = Math.hypot(fx - px, fz - pz);
          this.at(j, Math.min(f.len, 40));
          const md = Math.hypot(P.x - px, P.z - pz), mid = Math.hypot(P.x - threat.x, P.z - threat.z);
          let pen = n.pen;
          const eta = n.t;
          if (md < Math.min(far, 150) - 5) pen += (far - md) * (eta < 15 ? 0.5 : 0.2);
          if (fd < far - 10 && f.len < 120) pen += (far - fd) * 0.15;
          if (mid < 40 && eta < 12) pen += 15;
          if (recent?.has(f.e.rev && f.e.rev.id < f.e.id ? f.e.rev.id : f.e.id)) pen += 8;
          pen += (f.e.density * f.len) / 9000;
          if (f.e.control === 'signal') pen += 0.6;
          if (h.turn !== 'straight') {
            c *= mood > 0.55 && eta < 8 ? 0.2 : 1;
            if (mood > 0.55 && eta < 6 && n.turns === 0 && d0 < 70) pen -= 2.5;
          }
          if (f.e.rank < 2 && cls === CAR) pen += mood > 0.75 ? 0 : 3;
          let jt = jitter.get(j);
          if (jt === undefined) jitter.set(j, (jt = rng() * 2.5));
          pen += jt * Math.min(1, f.len / 80);
          const t = n.t + c + f.len * this.rate(j, cls, opts);
          if ((visited.get(j) ?? Infinity) <= t + pen) continue;
          push({ leg: j, up: n, t, d: n.d + f.len, pen, turns: n.turns + (h.turn === 'straight' ? 0 : 1) });
          expanded = true;
        }
      }
      if (!expanded || n.d >= horizon) {
        const open = this.next(n.leg).some((h) => h.turn !== 'uturn' && !this.legs[h.leg].wrong && this.inCore(h.leg, cls) && this.usable(h.leg, cls));
        let sc = (far / 20) * 1.6 + onward / 40 - n.pen - n.t * 0.5 - (open ? 0 : 30);
        if (tv > 4) {
          const side = Math.abs((ex - threat.x) * threat.vz - (ez - threat.z) * threat.vx) / tv;
          sc += (side / 100) * mood * 3;
        }
        if (sc > bestScore) { bestScore = sc; best = n; }
      }
    }
    if (!best) return null;
    const legs: number[] = [];
    for (let n: N | null = best; n; n = n.up) legs.push(n.leg);
    legs.reverse();
    return this.measure({ legs, s0: start.s, s1: this.legs[best.leg].len, cost: -bestScore, len: 0 });
  }
}
