import type { Agent } from '../agent.ts';
import type { WEdge, WNode } from '../network.ts';
import { calm } from '../reactions/crowd.ts';
import type { Sim } from '../sim.ts';
import { clamp, type Sample } from '../util.ts';
import type { PedArea } from './api.ts';
import { Shape } from './shape.ts';
import { Thinning } from './thin.ts';

const EVERY = 0.5, LOOK = 5;
const tmp: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const at = (e: WEdge, dir: number, s: number) => e.line.sample(clamp(dir > 0 ? s : e.len - s, 0, e.len), tmp);

interface Zone {
  shape: Shape; share: number; shut: boolean;
  out: Map<WNode, number> | null;
  thin?: Thinning;
}

export interface ZoneHost {
  turn(a: Agent): void;
  visible(x: number, z: number): boolean;
  changed(): void;
}

export class Zones {
  private sim: Sim;
  private host: ZoneHost;
  private list: Zone[] = [];
  private t = 0;
  private turned = new WeakMap<Agent, number>();

  constructor(sim: Sim, host: ZoneHost) { this.sim = sim; this.host = host; }
  get any() { return this.list.length > 0; }

  private add(area: PedArea, share: number, shut: boolean) {
    const shape = Shape.of(area);
    if (!shape || !Number.isFinite(share)) return () => {};
    const z: Zone = { shape, share: clamp(share, 0, 3), shut, out: null};
    if (!shut && z.share < 1) z.thin = new Thinning(this.sim, shape, z.share, { turn: (a) => this.turn(a), unseen: (a) => this.unseen(a), drop: (a) => this.drop(a) });
    this.list.push(z); this.t = 0; this.host.changed();
    return () => { const i = this.list.indexOf(z); if (i >= 0) { this.list.splice(i, 1); this.host.changed(); } };
  }
  keepOut(area: PedArea) { return this.add(area, 0, true); }
  density(area: PedArea, share: number) { return this.add(area, share, false); }

  shut(x: number, z: number, pad = 1) {
    for (const q of this.list) if (q.shut && q.shape.has(x, z, pad)) return true;
    return false;
  }
  share(x: number, z: number) {
    let k = 1;
    for (const q of this.list) if (q.shape.has(x, z)) { if (q.shut) return 0; k *= q.share; }
    return Math.min(k, 3);
  }
  along(e: WEdge) {
    let k = 0;
    for (let i = 1; i < 6; i += 2) { const p = e.line.sample((e.len * i) / 6, tmp); k += this.share(p.x, p.z); }
    return k / 3;
  }
  admits(x: number, z: number, roll: number) { const k = this.share(x, z); return k >= 1 || roll < k; }
  spares(x: number, z: number, roll: number) { for (const q of this.list) if (q.thin && !q.thin.admits(x, z, roll)) return false; return true; }
  avoids(a: Agent, x: number, z: number) { for (const q of this.list) if (q.thin?.avoids(a, x, z)) return true; return false; }
  boost(e: WEdge) { return Math.max(1, this.along(e)); }

  pull(c: WEdge, n: WNode, a?: Agent) {
    const dir = c.a === n ? 1 : -1, p = at(c, dir, Math.min(c.len, 8)), x = p.x, z = p.z;
    let w = 1;
    for (const q of this.list) {
      const S = q.shape;
      if (q.thin) { if (a) w *= q.thin.pull(a, c, n); continue; }
      if (S.gap(n.x, n.z) > 12) continue;
      const here = S.gap(n.x, n.z) < 0, there = S.gap(x, z) < 1;
      if (q.shut) {
        if (!here) { if (there || S.has(at(c, dir, c.len).x, tmp.z)) w *= 0.0005; continue; }
        const F = this.field(q), m = dir > 0 ? c.b : c.a, d0 = F.get(n) ?? Infinity, d1 = F.get(m) ?? (S.has(m.x, m.z) ? Infinity : 0);
        w *= d1 < d0 ? 200 : 0.05;
      } else if (q.share > 1) { if (there && !here) w *= q.share * q.share; else if (here && !there) w /= q.share; }
    }
    return w;
  }

  private field(q: Zone) {
    if (q.out) return q.out;
    const S = q.shape, F = (q.out = new Map<WNode, number>()), open: WNode[] = [];
    for (const e of this.sim.net.edgesNear(S.x, S.z, S.bound + 5)) for (const n of [e.a, e.b]) if (!F.has(n) && !S.has(n.x, n.z)) { F.set(n, 0); open.push(n); }
    while (open.length) {
      let b = 0;
      for (let i = 1; i < open.length; i++) if (F.get(open[i])! < F.get(open[b])!) b = i;
      const n = open[b]; open[b] = open[open.length - 1]; open.pop();
      for (const e of n.edges) {
        const m = e.a === n ? e.b : e.a, d = F.get(n)! + e.len;
        if (S.has(m.x, m.z) && d < (F.get(m) ?? Infinity)) { if (!F.has(m)) open.push(m); F.set(m, d); }
      }
    }
    return F;
  }

  private turn(a: Agent) {
    if ((this.turned.get(a) ?? -9) > this.sim.time - 4) return;
    this.turned.set(a, this.sim.time);
    this.host.turn(a);
  }
  private unseen(a: Agent) { return a.dist > 30 && !this.host.visible(a.position.x, a.position.z); }
  private drop(a: Agent) { for (const b of a.group ? a.group.members.slice() : [a]) this.sim.remove(b); }

  update(dt: number) {
    if (!this.list.length || (this.t -= dt) > 0) return;
    this.t = EVERY;
    const sim = this.sim, f = sim.focus;
    for (const q of this.list) {
      const S = q.shape;
      if (q.share === 1 || S.gap(f.x, f.z) > 220) continue;
      if (q.thin) { q.thin.tend(); continue; }
      if (!q.shut) continue;
      const all = sim.everyone().filter((a) => a.alive && S.has(a.position.x, a.position.z, LOOK + 4));
      for (const a of all) if (a.alive) this.clear(a, q);
    }
  }

  private clear(a: Agent, q: Zone) {
    const S = q.shape, sim = this.sim, c = sim.crowd, p = a.position;
    if (a.npc || a.passage || !calm(a.state) || a.state === 'cross' || (a.group && a.group.leader !== a)) return;
    const inside = S.has(p.x, p.z);
    if (inside && this.unseen(a)) { this.drop(a); return; }
    if (a.mind?.act) { if (inside && a.reaction !== 'fight' && a.reaction !== 'talk') c.end(a); return; }
    if (a.state !== 'walk' && a.state !== 'wait') {
      if (inside && a.state !== 'greet') a.timer = Math.min(a.timer, (a.id % 7) * 0.5);
      return;
    }
    if (a.goal) {
      if (a.goal.free === undefined && (a.goal.then === 'spot' || a.goal.then === 'door') && S.has(a.goal.x, a.goal.z, 1)) {
        if (a.mind?.errand) c.living.done(a);
        c.loosen(a); c.host.rejoin(a);
      }
      return;
    }
    const e = a.edge;
    if (!e) return;
    if (!inside) {
      const ahead = at(e, a.dir, a.s + LOOK);
      let hit = S.has(ahead.x, ahead.z, 0.5);
      if (!hit && a.next && a.next !== e && e.len - a.s < LOOK) { const n = a.dir > 0 ? e.b : e.a, k = a.next.a === n ? 1 : -1, o = at(a.next, k, LOOK); hit = S.has(o.x, o.z, 0.5); }
      if (!hit) return;
      const back = at(e, a.dir, a.s - LOOK);
      if (!this.shut(back.x, back.z, 0)) this.turn(a);
      return;
    }
    if (a.mind?.errand) c.living.done(a);
    if (a.state === 'wait') return;
    const F = this.field(q), fore = a.dir > 0 ? e.b : e.a, hind = a.dir > 0 ? e.a : e.b;
    const d = (n: WNode) => F.get(n) ?? (S.has(n.x, n.z) ? Infinity : 0);
    if (d(hind) + a.s + 8 < d(fore) + (e.len - a.s)) this.turn(a);
  }
}
