
import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import { calm } from '../reactions/crowd.ts';
import type { Sim } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';
import type { Shape } from './shape.ts';

const NEAR = 110;
const LOOK = 6;
const tmp: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const at = (e: WEdge, dir: number, s: number) => e.line.sample(clamp(dir > 0 ? s : e.len - s, 0, e.len), tmp);
const roll = (id: number) => { let h = Math.imul((id | 0) ^ 0x5bd1e995, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

export interface ThinHost {
  turn(a: Agent): void;
  unseen(a: Agent): boolean;
  drop(a: Agent): void;
}

export class Thinning {
  private sim: Sim;
  private S: Shape;
  private share: number;
  private host: ThinHost;
  private part = 0;
  private scale = 0;
  private counted = -99;
  private bar: number;
  private full = true;
  private leaving = new WeakSet<Agent>();
  private ways = new Map<WEdge, number>();

  constructor(sim: Sim, S: Shape, share: number, host: ThinHost) {
    this.sim = sim; this.S = S; this.share = share; this.host = host; this.bar = share;
  }

  private shuns(a: Agent) { return roll(a.id) >= this.bar; }

  private cover(e: WEdge) {
    let c = this.ways.get(e);
    if (c === undefined) {
      const n = clamp(Math.ceil(e.len / 5), 2, 12);
      c = 0;
      for (let i = 0; i < n; i++) { e.line.sample((e.len * (i + 0.5)) / n, tmp); if (this.S.has(tmp.x, tmp.z)) c++; }
      this.ways.set(e, (c /= n));
    }
    return c;
  }

  private count() {
    const sim = this.sim, f = sim.focus;
    if (sim.time - this.counted < 5 && sim.time >= this.counted) return;
    this.counted = sim.time;
    let all = 0, inside = 0;
    for (const e of sim.net.edgesNear(f.x, f.z, NEAR)) {
      if (e.kind === 'crossing' || e.kind === 'link' || e.len <= 2) continue;
      e.line.sample(e.len / 2, tmp);
      if (Math.hypot(tmp.x - f.x, tmp.z - f.z) > NEAR) continue;
      const w = (sim.demand.edge(e) * e.len) / 100;
      all += w;
      if (w > 0 && this.S.gap(tmp.x, tmp.z) < e.len / 2) inside += w * this.cover(e);
    }
    for (const s of sim.crowd.host.spots) {
      if (Math.hypot(s.x - f.x, s.z - f.z) > NEAR) continue;
      const w = sim.spots.appeal(s) * s.slots.length * 0.4;
      all += w;
      if (this.S.has(s.x, s.z)) inside += w;
    }
    this.part = all > 0 ? inside / all : 0;
  }

  admits(x: number, z: number, r: number) { return !this.S.has(x, z) || r < this.bar; }

  avoids(a: Agent, x: number, z: number) { return this.shuns(a) && this.S.has(x, z); }

  private exits = new Map<WNode, number>();
  private out(n: WNode) {
    if (!this.S.has(n.x, n.z)) return 0;
    let d = this.exits.get(n);
    if (d !== undefined) return d;
    d = Infinity;
    const best = new Map([[n, 0]]), open = [n];
    for (let i = 0; i < open.length && i < 40; i++) {
      const k = open[i], g = best.get(k)!;
      for (const e of k.edges) {
        const m = e.a === k ? e.b : e.a;
        let s = 0;
        while (s < e.len && s + g < d) { s = Math.min(e.len, s + 4); at(e, e.a === k ? 1 : -1, s); if (!this.S.has(tmp.x, tmp.z)) { d = Math.min(d, g + s); break; } }
        const h = g + e.len;
        if (h < d && h < 120 && h < (best.get(m) ?? Infinity)) { best.set(m, h); open.push(m); }
      }
    }
    if (this.exits.size > 2000) this.exits.clear();
    this.exits.set(n, d);
    return d;
  }

  pull(a: Agent, c: WEdge, n: WNode) {
    if (!this.leaving.has(a) && !(this.full && this.shuns(a))) return 1;
    const S = this.S;
    if (S.gap(n.x, n.z) > 15) return 1;
    const m = c.a === n ? c.b : c.a;
    if (S.has(n.x, n.z)) {
      const d0 = this.out(n), d1 = this.out(m);
      return d1 < d0 ? 40 : 0.1;
    }
    return this.cover(c) > 0.2 ? 0.03 : 1;
  }

  tend() {
    const sim = this.sim, f = sim.focus, S = this.S, c = sim.crowd;
    if (sim.populating) return;
    this.count();
    let total = 0, inside = 0;
    const near: Agent[] = [];
    for (const a of sim.everyone()) {
      if (!a.alive || a.npc) continue;
      const p = a.position;
      if ((p.x - f.x) ** 2 + (p.z - f.z) ** 2 > NEAR * NEAR) continue;
      total++;
      const g = S.gap(p.x, p.z);
      if (g < 0) inside++;
      if (g < LOOK + 6) near.push(a);
    }
    if (!this.scale) this.scale = total * this.part > 1 ? clamp(inside / (total * this.part), 1, 2) : 1;
    const usual = total * Math.min(1, this.part * this.scale), want = usual * this.share;
    const slack = (want - inside) / Math.max(want, 3);
    this.bar = clamp(this.bar + clamp(slack, -1, 1) * 0.04, this.share * 0.3, Math.min(1, this.share * 2.5 + 0.05));
    this.full = inside >= want * 0.8;
    let over = inside - Math.max(1, Math.round(want));
    for (const a of near) if (this.leaving.has(a) && S.has(a.position.x, a.position.z)) over--;

    for (const a of near) {
      if (!a.alive || a.passage || !calm(a.state) || (a.group && a.group.leader !== a) || a.mind?.rider) continue;
      const p = a.position, here = S.has(p.x, p.z), n = a.group?.members.length ?? 1;
      if (a.mind?.act) continue;
      if (a.mind?.errand && a.mind.errand.why !== 'class') continue;
      if (!here) {
        this.leaving.delete(a);
        if (this.shuns(a) && inside >= want * 0.8) this.keepOff(a);
        continue;
      }
      if (!this.leaving.has(a)) {
        if (over <= 0 || !(this.shuns(a) || over > want * 0.5 + 2)) continue;
        this.leaving.add(a); over -= n;
      }
      if (a.dist > 40 && this.host.unseen(a)) { this.host.drop(a); continue; }
      if (a.far >= 0) sim.far.promote(a, 3);
      if (a.mind?.errand) { c.living.done(a); a.next = null; }
      if (a.state === 'cross' || a.state === 'wait' || a.state === 'greet') continue;
      if (a.state !== 'walk') {
        if (a.timer > 0.5) a.timer = (a.id % 5) * 0.1;
        continue;
      }
      if (a.goal) { this.giveUp(a); continue; }
      const e = a.edge;
      if (!e) continue;
      const fore = a.dir > 0 ? e.b : e.a, hind = a.dir > 0 ? e.a : e.b;
      const ahead = this.exit(e, a.dir, a.s, fore), back = this.exit(e, -a.dir, e.len - a.s, hind);
      if (back + 6 < ahead) this.host.turn(a);
    }
  }

  private exit(e: WEdge, dir: number, s: number, end: WNode) {
    for (let d = 3; s + d < e.len && d < 60; d += 3) { at(e, dir, s + d); if (!this.S.has(tmp.x, tmp.z)) return d; }
    return e.len - s + this.out(end);
  }

  private giveUp(a: Agent) {
    const g = a.goal!, c = this.sim.crowd;
    if (g.free !== undefined || (g.then !== 'spot' && g.then !== 'door') || !this.S.has(g.x, g.z)) return;
    if (a.far >= 0) this.sim.far.promote(a, 3);
    c.loosen(a); c.host.rejoin(a);
  }

  private keepOff(a: Agent) {
    if (a.state !== 'walk') return;
    if (a.goal) { if (this.shuns(a)) this.giveUp(a); return; }
    const e = a.edge, S = this.S;
    if (!e) return;
    at(e, a.dir, a.s + LOOK);
    let hit = S.has(tmp.x, tmp.z);
    const n = a.dir > 0 ? e.b : e.a;
    if (!hit && a.next && a.next !== e && e.len - a.s < LOOK && this.cover(a.next) > 0.2) {
      if (a.mind?.errand) this.sim.crowd.living.done(a);
      if (n.edges.some((o) => o !== e && o !== a.next && this.cover(o) <= 0.2)) { if (a.far >= 0) this.sim.far.promote(a, 3); a.next = null; return; }
      hit = true;
    }
    if (!hit) return;
    at(e, a.dir, a.s - LOOK);
    if (S.has(tmp.x, tmp.z)) return;
    const hind = a.dir > 0 ? e.a : e.b;
    if (S.has(hind.x, hind.z) || (hind.edges.length < 2 && a.s < 20)) return;
    if (a.mind?.errand) { if (a.far >= 0) this.sim.far.promote(a, 3); this.sim.crowd.living.done(a); }
    this.host.turn(a);
  }
}
