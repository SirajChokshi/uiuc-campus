import { pickCar } from '../fleet.ts';
import { CAR, type Edge, type Lane, type Move } from '../graph.ts';
import { clamp, sample } from '../path.ts';
import type { Sim } from '../sim.ts';

interface Gate { street: string; side: number; e: Edge; s: number; x: number; z: number; rate: number; key: string; far: Far | null; outer: boolean; bank: boolean; retry: number; gain: number }

interface Far { e: Edge; s: number; rim: boolean }
interface Passage { dx: number; dz: number; n: number[]; lean: number }

const P = sample();
const RIM = 320;
const PACE = 0.5;
const TRIM = 4;
const spread = (e: Edge) => e.density * Math.min(e.lanes.length, 3);
interface Stretch { e: Edge; s0: number; s1: number; upTo: number }
const wayOf = (dot: number) => (dot > 0.6 ? 0 : dot < -0.6 ? 1 : 2);
const demand = (e: Edge) => (!e.density ? 0 : e.count ? clamp(0.29 * Math.sqrt(e.count), 1.5, 60) : e.density * Math.min(e.lanes.length, 2));
const usable = (e: Edge) => (e.roam & CAR) !== 0 && e.lanes.length > 0;
const street = (e: Edge) => e.road.name?.replace(/^(North|South|East|West) /, '') ?? '';
const streets = new WeakMap<Edge, string>();
const streetOf = (e: Edge) => { let k = streets.get(e); if (k === undefined) streets.set(e, (k = street(e))); return k; };
const onward = (from: Edge, to: Edge) => !!to.road.name && street(to) === street(from);

export class Inflow {
  gates: Gate[] = [];
  private credit = new Map<string, number>();
  private passed = new Map<number, number>();
  private passages = new Map<string, Passage>();
  private due: Gate[] = [];
  private refused = false;
  private sim: Sim;
  private at = { x: NaN, z: NaN };
  private sized = 0;
  private last = 0;
  private trimAt = 0;
  pace = 0;
  private was = { x: 0, z: 0 };
  private hx = 0; private hz = 0;
  private front: Stretch[][] = [[], [], []];
  private owed = [0, 0, 0];
  private want = [0, 0, 0];
  private frontAt = -9;

  constructor(sim: Sim) { this.sim = sim; }

  private dist(x: number, z: number) { return Math.hypot(x - this.at.x, z - this.at.z); }

  private crossing(e: Edge, r: number) {
    const c = e.center, n = Math.max(2, Math.ceil(c.len / 20));
    c.at(0, P);
    let d0 = this.dist(P.x, P.z);
    for (let i = 1; i <= n; i++) {
      c.at((c.len * i) / n, P);
      const d1 = this.dist(P.x, P.z);
      if (d0 > r && d1 <= r) return (c.len * (i - 1 + (d0 - r) / (d0 - d1))) / n;
      d0 = d1;
    }
    return -1;
  }

  private upstream(e: Edge, r: number): Far | null {
    let run = 0;
    for (let i = 0; i < 80 && run < 500; i++) {
      const s = this.crossing(e, r);
      if (s >= 0) return { e, s, rim: false };
      if (this.dist(e.from.x, e.from.z) > r) return { e, s: 0, rim: false };
      run += e.center.len;
      const best = this.feeder(e);
      if (!best) return this.rim(e);
      e = best;
    }
    return null;
  }

  private feeder(e: Edge) {
    let best: Edge | null = null, top = -Infinity;
    for (const u of e.revMoves) {
      const dot = u.inX * e.outX + u.inZ * e.outZ;
      if (u === e.rev || !usable(u) || dot < 0.3) continue;
      const score = dot * 2 + demand(u) * 0.05 + (onward(e, u) ? 1 : 0);
      if (score > top) { top = score; best = u; }
    }
    return best;
  }

  private rim(e: Edge): Far | null {
    return e.portal < 0 && this.dist(e.from.x, e.from.z) > RIM + 10 ? { e, s: 0, rim: true } : null;
  }

  atRim(x: number, z: number) {
    const f = this.sim.focus;
    return Math.hypot(x - f.x, z - f.z) > RIM;
  }

  private carried(e: Edge) {
    let sum = 0, run = 0;
    for (let i = 0; i < 60 && run < 300; i++) {
      const len = Math.min(e.center.len, 300 - run);
      if (!e.internal && e.density) { sum += demand(e) * len; run += len; }
      const next = this.onward(e);
      if (!next) break;
      e = next.to;
    }
    return run > 0 ? sum / run : 0;
  }

  private onward(e: Edge) {
    let best: Move | null = null, top = -Infinity;
    for (const m of e.moves) {
      if (m.turn === 'uturn' || !usable(m.to)) continue;
      const same = onward(e, m.to);
      if (m.turn !== 'straight' && !same) continue;
      const score = (same ? 100 : 0) + demand(m.to);
      if (score > top) { top = score; best = m; }
    }
    return best;
  }

  survey() {
    const sim = this.sim, { x, z } = sim.focus, R = sim.limits.radius, V = sim.limits.view ?? R;
    const sized = this.sized === R + V * 1e4;
    if (sized && Math.hypot(x - this.at.x, z - this.at.z) < 12) return;
    const stays = sized && Math.hypot(x - this.at.x, z - this.at.z) < 150, old = stays ? this.credit : new Map<string, number>();
    if (!stays) { this.passages.clear(); this.passed.clear(); this.frontAt = -9; }
    this.at.x = x; this.at.z = z; this.sized = R + V * 1e4;
    this.credit = new Map();
    const ring = R * 0.95, outer = Math.max(V, R) + 40, gates: Gate[] = [];
    for (const e of sim.g.edgesNear(x, z, R)) {
      if (!usable(e) || !e.density || e.portal > 0) continue;
      const cut = this.crossing(e, ring), inner = cut < 0;
      if (inner && !(e.portal < 0 && this.dist(e.from.x, e.from.z) <= ring)) continue;
      const s = Math.max(0, cut);
      e.center.at(s, P);
      if (!inner && (P.dx * (x - P.x) + P.dz * (z - P.z)) / ring < 0.25) continue;
      gates.push({ street: street(e), side: 0, e, s, x: P.x, z: P.z, rate: (this.carried(e) / 1000) * e.speed * PACE, key: '', far: inner ? this.rim(e) : this.upstream(e, outer), outer: false, bank: false, retry: 0, gain: 1 });
    }
    this.balance(gates);
    for (const g of gates) {
      g.key = `${street(g.e)}|${Math.round(Math.atan2(g.x - x, g.z - z) * 3)}`;
      while (this.credit.has(g.key)) g.key += '+';
      this.credit.set(g.key, old.get(g.key) ?? sim.rng());
    }
    this.gates = gates;
  }

  private balance(gates: Gate[]) {
    const by = new Map<string, Gate[]>();
    for (const g of gates) { const k = street(g.e); if (k) { const l = by.get(k); if (l) l.push(g); else by.set(k, [g]); } }
    for (const l of by.values()) {
      if (l.length < 2) continue;
      const a = l[0], opposite = l.filter((g) => g.e.inX * a.e.inX + g.e.inZ * a.e.inZ < -0.5), alike = l.filter((g) => !opposite.includes(g));
      if (!opposite.length) continue;
      const p = alike.reduce((n, g) => n + g.rate, 0), q = opposite.reduce((n, g) => n + g.rate, 0), mid = (p + q) / 2;
      if (!p || !q) continue;
      for (const g of alike) { g.rate *= mid / p; g.side = 1; }
      for (const g of opposite) { g.rate *= mid / q; g.side = -1; }
    }
  }

  rest() { this.last = this.sim.time; this.pace = this.hx = this.hz = 0; this.was.x = this.sim.focus.x; this.was.z = this.sim.focus.z; }
  get rush() { return clamp((this.pace - 13) / 8, 0, 1); }
  private along(x: number, z: number) { const v = Math.hypot(this.hx, this.hz) || 1; return ((x - this.sim.focus.x) * this.hx + (z - this.sim.focus.z) * this.hz) / v; }
  keeps(x: number, z: number, d: number, age: number) {
    const { radius: R, view = R } = this.sim.limits;
    return age < 45 && (this.rush > 0.3 ? d < Math.max(view, R) + 160 && this.along(x, z) > -R * 0.3 : d < view + 120);
  }
  left(x: number, z: number, d: number) {
    return this.rush > 0.3 && d > 90 && this.along(x, z) < -60;
  }
  trails(x: number, z: number) { return this.rush > 0 && this.along(x, z) < 0; }
  get travel() { return clamp((this.pace - 4) / 6, 0, 1); }
  ahead(x: number, z: number) {
    const f = this.sim.host.facing?.(), o = this.sim.focus;
    if (!f || !this.sim.limits.view || !this.gates.length) return false;
    const rx = x - o.x, rz = z - o.z;
    return (rx * f.x + rz * f.z) / (Math.hypot(rx, rz) || 1) > 0.3;
  }

  feed(scale: number, room: number, most: number, dense: number) {
    const sim = this.sim, dt = clamp(sim.time - this.last, 0, 1), f = sim.focus;
    this.last = sim.time;
    if (dt > 0) {
      const mx = f.x - this.was.x, mz = f.z - this.was.z, sp = Math.hypot(mx, mz) / dt, cap = Math.min(60, sp) / (sp || 1) / dt, k = Math.min(1, dt * 0.5);
      this.pace += (Math.min(60, sp) - this.pace) * Math.min(1, dt * (sp > 12 && this.pace > 5 ? 1 : 0.5));
      this.hx += (mx * cap - this.hx) * k; this.hz += (mz * cap - this.hz) * k;
    }
    this.was.x = f.x; this.was.z = f.z;
    if (sim.time >= this.trimAt) { this.trimAt = sim.time + 1; this.trim(); }
    this.due.length = 0;
    const rush = this.rush;
    let stocked = 0;
    if (rush > 0 && dt > 0) stocked = this.stock(dense, room, most, dt);
    const face = this.travel > 0 ? sim.host.facing?.() : undefined, R = sim.limits.radius;
    for (const g of this.gates) {
      const meet = face ? Math.max(0, ((g.x - f.x) * face.x + (g.z - f.z) * face.z) / R) * this.pace : 0;
      const front = rush > 0 ? clamp(0.5 + this.along(g.x, g.z) / (R * 0.5), 0, 1) * Math.min(1, rush * 1.5) : 0;
      const c = Math.min(g.bank ? 4 : 2, this.credit.get(g.key)! + g.rate * g.gain * (1 - front) * scale * dt * (meet ? 1 + meet / (g.e.speed * PACE) : 1));
      this.credit.set(g.key, c);
      if (c >= 1 && sim.time >= g.retry) this.due.push(g);
    }
    if (this.due.length > 1) this.due.sort((a, b) => (this.credit.get(b.key)! - 1) / b.rate - (this.credit.get(a.key)! - 1) / a.rate);
    let n = stocked;
    for (const g of this.due) {
      if (n >= most || n >= room) break;
      if ((!g.outer && this.enter(g.e, g.s, false)) || (g.far && this.arrive(g))) {
        this.credit.set(g.key, this.credit.get(g.key)! - 0.5 - sim.rng());
        n++;
      } else {
        g.retry = sim.time + 1;
        if (!g.bank) this.credit.set(g.key, 1);
      }
    }
    return n;
  }

  private stock(dense: number, room: number, most: number, dt: number) {
    const sim = this.sim, { x, z } = sim.focus, V = Math.max(sim.limits.view ?? 0, sim.limits.radius), hv = Math.hypot(this.hx, this.hz);
    if (hv < 3) return 0;
    const hx = this.hx / hv, hz = this.hz / hv, inner = V + 25, depth = 60;
    if (sim.time - this.frontAt >= 1) {
      this.frontAt = sim.time;
      for (let i = 0; i < 3; i++) { this.front[i].length = 0; this.want[i] = 0; }
      for (const e of sim.g.edgesNear(x + hx * V * 0.8, z + hz * V * 0.8, V * 0.9)) {
        if (!usable(e) || !e.density || e.internal || e.lanes[0].len < 8) continue;
        const len = e.center.len, n = Math.ceil(len / 20);
        let w = 0, way = 0, s0 = -1, s1 = 0;
        for (let i = 0; i < n; i++) {
          e.center.at(((i + 0.5) / n) * len, P);
          const rx = P.x - x, rz = P.z - z, d = Math.hypot(rx, rz);
          if (d < inner || d > inner + depth || rx * hx + rz * hz < d * 0.55) continue;
          if (s0 < 0) s0 = (i / n) * len;
          s1 = ((i + 1) / n) * len;
          const ux = rx / d, uz = rz / d, v = e.speed * 0.65 * sim.speedK;
          way = wayOf(P.dx * hx + P.dz * hz);
          const closing = Math.max(0, ux * (this.hx - P.dx * v) + uz * (this.hz - P.dz * v));
          const thin = Math.min(1, (v + 8) / Math.max(1, closing)) ** 0.6;
          const path = clamp(1.5 - Math.abs(rz * hx - rx * hz) / 120, 0, 1);
          w += ((spread(e) * len) / n / 1000 / depth) * closing * thin * (way === 2 ? 0.35 : (way === 0 ? 0.2 + 0.48 * path : 0.15 + 0.4 * path));
        }
        if (w <= 0) continue;
        this.want[way] += w;
        this.front[way].push({ e, s0: s0 / len, s1: s1 / len, upTo: this.want[way] });
      }
    }
    let made = 0;
    for (let way = 0; way < 3; way++) {
      const list = this.front[way];
      this.owed[way] = Math.min(3, this.owed[way] + this.want[way] * dense * Math.min(1, this.rush * 1.5) * dt);
      for (let tries = 0; list.length && this.owed[way] >= 1 && tries < 8 && made < most && made < room; tries++) {
        const r = sim.rng() * this.want[way], q = list.find((c) => c.upTo >= r) ?? list[list.length - 1];
        const at = q.s0 + (q.s1 - q.s0) * sim.rng();
        let e: Edge = q.e, placed = false;
        for (let hop = 0; hop < 3; hop++) {
          const k = Math.floor(sim.rng() * e.lanes.length);
          for (let i = 0; i < e.lanes.length && !placed; i++) {
            const l = e.lanes[(k + i) % e.lanes.length], s = clamp((hop ? 0.3 : at) * l.len, 3, Math.max(3, l.len - 3));
            if (e.internal || l.len < 8 || l.converge > 0 || !sim.roomOn(l, s, 14)) continue;
            l.path.at(s, P);
            const d = Math.hypot(P.x - x, P.z - z);
            if (d < inner - 12 || d > V + 140 || sim.host.visible(P.x, P.z) || sim.bodies.some((b) => Math.abs(b.x - P.x) < 14 && Math.abs(b.z - P.z) < 14)) continue;
            const a = this.visitor(e, l, s, true) ?? sim.add(pickCar(e, sim.host.hour(), sim.rng), l, s);
            if (!a) return made;
            sim.stats.spawned++;
            a.inbound = true;
            a.v = Math.min(e.speed * a.pace, a.h.top) * sim.speedK * 0.8;
            placed = true;
            made++;
            this.owed[way] -= 0.6 + 0.8 * sim.rng();
          }
          const c = e, next = placed || way === 2 ? undefined : way === 0 ? this.onward(c)?.to : c.revMoves.find((u) => usable(u) && u !== c.rev && u.inX * c.outX + u.inZ * c.outZ > 0.7);
          if (!next) break;
          e = next;
        }
      }
    }
    return made;
  }
  private trim() {
    const sim = this.sim, paired = new Map<string, Gate[]>();
    for (const g of this.gates) {
      g.outer = g.bank = false;
      if (g.side) { const l = paired.get(g.street); if (l) l.push(g); else paired.set(g.street, [g]); }
    }
    for (const [name, l] of paired) {
      const outer = l.every((g) => g.far) && l.some((g) => this.seen(g));
      if (outer && l.some((g) => g.far?.rim)) { this.balanceRim(name, l); continue; }
      const lead = l[0], n = [0, 0, 0];
      for (const a of sim.agents) {
        const e = a.lane.edge;
        if (a.dead || a.cls !== CAR || !e.road.name || streetOf(e) !== name) continue;
        const dot = e.inX * lead.e.inX + e.inZ * lead.e.inZ;
        if (Math.abs(dot) > 0.4) n[1 + Math.sign(dot) * lead.side]++;
      }
      for (const g of l) {
        g.outer = outer;
        g.gain = 1 + (clamp(1 + TRIM * (n[1 - g.side] - n[1 + g.side]) / (n[0] + n[2] + 6), 0.3, 2.5) - 1) * (1 - this.rush);
      }
    }
  }

  private balanceRim(name: string, l: Gate[]) {
    const sim = this.sim, lead = l[0];
    let p = this.passages.get(name);
    if (!p || p.dx * lead.e.inX + p.dz * lead.e.inZ < 0) this.passages.set(name, (p = { dx: lead.e.inX, dz: lead.e.inZ, n: [0, 0, 0], lean: 0 }));
    const ahead = [0, 0, 0];
    for (const a of sim.agents) {
      const e = a.lane.edge;
      if (a.dead || a.cls !== CAR || !e.road.name || streetOf(e) !== name) continue;
      const dot = e.inX * lead.e.inX + e.inZ * lead.e.inZ;
      if (Math.abs(dot) <= 0.4) continue;
      const k = 1 + Math.sign(dot) * lead.side;
      const al = ((a.x - sim.focus.x) * lead.e.inX + (a.z - sim.focus.z) * lead.e.inZ) * Math.sign(dot);
      const was = this.passed.get(a.id);
      this.passed.set(a.id, al);
      if (was !== undefined && was < 0 && al >= 0 && al - was < 40) p.n[k]++;
      else if (al < 0 && al > -200) ahead[k]++;
    }
    p.n[0] *= 0.992; p.n[2] *= 0.992;
    const err = (p.n[0] - p.n[2] + 0.7 * (ahead[0] - ahead[2])) / (p.n[0] + p.n[2] + 0.7 * (ahead[0] + ahead[2]) + 6);
    p.lean = clamp(p.lean + err * 0.04, -0.8, 0.8);
    if (this.passed.size > 2000) this.passed.clear();
    for (const g of l) {
      g.outer = g.bank = true;
      const tilt = g.side * (p.lean + err * 2.5) * (1 - this.rush);
      g.gain = Math.exp(clamp(tilt, -0.8, 1));
    }
  }

  private seen(g: Gate) { return this.ahead(g.x, g.z) || this.sim.host.visible(g.x, g.z); }

  private arrive(g: Gate) {
    const far = g.far!;
    if (this.enter(far.e, far.s, true, far.rim)) return true;
    if (!this.refused) return false;
    const { radius: R, view = R } = this.sim.limits, most = Math.min(view + 100, R * 1.5);
    for (const dir of far.rim ? [1] : [-1, 1]) {
      let e: Edge | null = far.e, s = far.s;
      for (let run = 10; e && run <= (dir < 0 ? 80 : 60); run += 10) {
        s += dir * 10;
        for (let i = 0; e && i < 8 && (s < 0 || s > e.center.len); i++) {
          if (dir < 0) { e = this.feeder(e); if (e) s += e.center.len; } else { s -= e.center.len; e = this.onward(e)?.to ?? null; }
        }
        if (!e) break;
        if (e.internal || e.lanes[0].len < 6) continue;
        e.center.at(s, P);
        const d = this.dist(P.x, P.z);
        if (dir < 0 ? d > most : !far.rim && d < view + 12) break;
        if (this.enter(e, s, true, far.rim)) { g.far = { e, s, rim: far.rim }; return true; }
      }
    }
    return false;
  }

  private enter(e: Edge, at: number, far: boolean, rim = false) {
    const sim = this.sim;
    this.refused = false;
    for (let i = 0; i < 4 && (e.internal || e.lanes[0].len < 6); i++) {
      const m = this.onward(e);
      if (!m) return false;
      e = m.to; at = 0;
    }
    const ls = e.lanes, k = Math.floor(sim.rng() * ls.length);
    e.center.at(at, P);
    const cx = P.x, cz = P.z;
    let usableLane = false;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[(k + i) % ls.length], s = l.path.project(cx, cz).s;
      if (e.internal || l.converge > 0 || (l.turns && !l.turns.includes('through'))) continue;
      usableLane = true;
      if (!sim.roomOn(l, s, 12)) continue;
      const queued = l.agents.some((o) => o.v < 3 && o.s > s && o.s - s < 40);
      if (queued && !rim) continue;
      l.path.at(s, P);
      const d = Math.hypot(P.x - sim.focus.x, P.z - sim.focus.z);
      if (d < 70 || this.trails(P.x, P.z) || (!far && this.ahead(P.x, P.z)) || (!(rim && this.atRim(P.x, P.z)) && sim.host.visible(P.x, P.z))) return false;
      for (const b of sim.bodies) if (Math.abs(b.x - P.x) < 12 && Math.abs(b.z - P.z) < 12) { this.refused = b.vx === 0 && b.vz === 0; return false; }
      const a = (rim ? null : this.visitor(e, l, s, far)) ?? sim.add(pickCar(e, sim.host.hour(), sim.rng), l, s);
      if (!a) { this.refused = true; continue; }
      sim.stats.spawned++;
      a.inbound = far;
      a.v = queued ? 0 : Math.min(e.speed * a.pace, a.h.top) * sim.speedK * 0.8;
      return true;
    }
    if (!usableLane) this.refused = true;
    return false;
  }

  private visitor(e: Edge, l: Lane, at: number, far: boolean) {
    const sim = this.sim;
    if (!sim.host.visit || e.rank < 2 || e.laneW <= 2.8 || l.len < 24) return null;
    const s = clamp(at, 10, l.len - 13);
    l.path.at(s, P);
    if ((!far && this.ahead(P.x, P.z)) || sim.host.visible(P.x, P.z) || !sim.roomOn(l, s, 20) || sim.agents.some((o) => o.ambient && o.kind === 'bus')) return null;
    return sim.add('bus', l, s, 0, true, true);
  }
}
