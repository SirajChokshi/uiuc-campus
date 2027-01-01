import { yawFromDir } from '../../../core/geo.ts';
import { redress } from '../people-pdata9/persona.ts';
import { fitsDoor, houseRole } from '../people-pdata9/members.ts';
import { roleGender } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { walkEdge, type NetHit, type WEdge } from '../network.ts';
import type { Crowd } from '../reactions/crowd.ts';
import { mindOf } from '../reactions/mind.ts';
import { fieldTo, type Field } from '../reactions/route.ts';
import type { Door } from '../spots.ts';
import { pick, segT, type Sample } from '../util.ts';
import { costAhead, onwardCost, type Passing } from './ahead.ts';
import type { Doorways } from './doorways.ts';

interface Way { door: Door; field: Field; pull: number }

const far = (a: { x: number; z: number }, x: number, z: number) => Math.hypot(a.x - x, a.z - z);
const near: Passing = { x: 0, z: 0, d: 0 };
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const plain = (e: WEdge) => (e.kind === 'path' || e.kind === 'sidewalk') && !e.deck && !e.through && !e.passage && !e.clipped && e.len > 6;
const away = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const t = segT(x, z, ax, az, bx, bz);
  return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
};

export class Surge {
  private c: Crowd;
  private doors: Doorways;
  private ways: Way[] = [];
  private unmapped: Omit<Way, 'field'>[] = [];
  private sources: Door[] = [];
  private halls: readonly Door[] = [];
  private queue: Agent[] = [];
  private each = 1;
  private owed = 0;
  private came = 0;
  private cap = 0;
  private joined: Agent[] = [];
  private left: Agent[] = [];
  private errands: Set<Agent> | null = null;
  private joins = new WeakMap<Door, NetHit>();

  constructor(c: Crowd, doors: Doorways) { this.c = c; this.doors = doors; }
  reset() { this.left = []; this.ways = []; this.unmapped = []; this.sources = []; this.halls = []; this.queue = []; this.joined = []; this.came = this.owed = this.cap = 0; }

  begin(halls: readonly Door[], from: readonly Door[], main: readonly Door[], errands: Set<Agent>) {
    const c = this.c, f = c.f, term = c.sim.demand.customs.term;
    this.reset();
    this.errands = errands;
    const around = halls.map((d) => ({ d, r: far(d, f.x, f.z) })), afoot = f.onFoot;
    const tried = afoot ? around.filter((o) => o.r > 8 && o.r < 70 && !from.includes(o.d)).sort((u, v) => u.r - v.r).slice(0, 4).map((o) => o.d) : [];
    this.sources = [...from, ...tried.filter((d) => c.host.threshold(d))];
    this.halls = halls;

    const goals = main.slice();
    this.unmapped = goals.map((door) => ({ door, pull: 1.5 }));
    const ways = [0, 0, 0, 0, 0, 0, 0, 0], sector = (d: Door) => Math.floor(((Math.atan2(d.z - f.z, d.x - f.x) + Math.PI) / (2 * Math.PI)) * 8) % 8;
    for (const { d } of around.filter((o) => o.r > 25 && o.r < 160).map((o) => ({ d: o.d, k: c.rng() + Math.abs(o.r - 80) / 80 + (o.r < 70 && this.doors.through.rank(o.d) > 1 ? 1 : 0) })).sort((u, v) => u.k - v.k)) {
      if (goals.length >= (afoot ? 14 : 8)) break;
      const k = sector(d);
      if (ways[k] >= 2 || goals.some((o) => far(o, d.x, d.z) < 25)) continue;
      ways[k]++; goals.push(d); this.unmapped.push({ door: d, pull: 1 });
    }

    for (const a of c.sim.far.n ? c.sim.agents.concat(c.sim.far.all()) : c.sim.agents) {
      if (a.jogger || !(a.look.outfit === 'student' || a.ch === 'campus') || a.mind?.act || (!afoot && a.dist > 80)) continue;
      if (!a.goal && (a.state === 'sit' || a.state === 'chat') && !a.spot?.custom && a.timer > 14 && c.rng() < 0.3 * term) { a.timer = c.r(2, 14); continue; }
      if ((a.state === 'walk' || a.state === 'cross') && (!a.group || a.group.leader === a) && c.rng() < 0.95 * term) this.queue.push(a);
    }
    for (let i = this.queue.length - 1; i > 0; i--) { const j = Math.floor(c.rng() * (i + 1)), t = this.queue[i]; this.queue[i] = this.queue[j]; this.queue[j] = t; }
    this.queue.sort((a, b) => Number(a.dist < 45) - Number(b.dist < 45));
    this.each = Math.max(3, Math.ceil(this.queue.length / 10));
    this.cap = Math.round(18 * c.budget * term * Math.min(1.5, c.sim.density));
    this.map(1);
  }

  private map(n: number) {
    for (; n > 0 && this.unmapped.length; n--) {
      const { door, pull } = this.unmapped.shift()!, field = fieldTo(this.c.sim.net, door);
      if (field) this.ways.push({ door, field, pull });
    }
  }

  beat(age: number, length: number) {
    const c = this.c;
    if (this.unmapped.length) this.map(c.f.onFoot ? 3 : 1);
    if (!this.ways.length) return;
    for (let i = this.unmapped.length ? Math.ceil(this.each / 3) : this.each; i > 0 && this.queue.length; i--) {
      const a = c.sim.far.sync(this.queue.pop()!);
      if (!a.alive || a.mind?.act || a.goal || !a.edge || (a.group && a.group.leader !== a)) continue;
      if (a.state !== 'walk' && a.state !== 'cross') continue;
      const w = this.choose(a.edge, a.dir, a.dir > 0 ? a.s : a.edge.len - a.s, a.position.x, a.position.z, null, Infinity, a);
      if (w) this.send(a, w);
      else if (this.unmapped.length) this.queue.unshift(a);
    }
    if (age > length * 0.6 || !c.f.onFoot) return;
    const cap = this.cap;
    this.owed = Math.min(3, this.owed + (cap / (length * 0.6)) * (age < 6 ? 1.4 : 0.8));
    while (this.owed >= 1 && this.came < cap) {
      if (!c.riders.room() || !this.arrive()) { this.owed = 0.5; return; }
      this.owed--; this.came++;
    }
  }

  end() {
    const c = this.c, f = c.f, now = c.now;
    if (!this.errands) return;
    for (const a of this.joined) {
      c.sim.far.sync(a);
      if (!a.alive || !a.edge || a.goal || a.state !== 'walk' || a.group || far(a.position, f.x, f.z) > 60) continue;
      const e = a.mind?.errand;
      if (e && far(e.door, f.x, f.z) > 25 && (e.late || far(a.position, e.door.x, e.door.z) <= 30)) continue;
      if (e && e.why !== 'class') continue;
      let way: Way | null = null, best = Infinity;
      for (const w of this.ways) {
        if (far(w.door, f.x, f.z) < 30) continue;
        const cost = onwardCost(w.field, a.edge, a.dir, a.dir > 0 ? a.s : a.edge.len - a.s, 10);
        if (cost < best) { best = cost; way = w; }
      }
      if (way) this.send(a, way, now + 30);
    }
    this.left = this.joined;
    this.joined = [];
  }

  thin() {
    if (!this.left.length) return;
    let gone = 0;
    for (let i = this.left.length - 1; i >= 0 && gone < 2; i--) {
      const a = this.c.sim.far.sync(this.left[i]), p = a.position;
      if (a.alive) {
        if (a.state !== 'walk' || a.mind?.act || a.group || a.mind?.rider || this.doors.watched(p.x, p.y, p.z, 4)) continue;
        if (a.dist > 50 && this.c.host.visible(p.x, p.z)) continue;
        this.c.sim.remove(a); gone++;
      }
      this.left.splice(i, 1);
    }
  }

  private send(a: Agent, w: Way, until = 0) {
    const c = this.c;
    c.sim.far.promote(a);
    mindOf(a).errand = until ? { door: w.door, field: w.field, until, late: false, hurry: 1.1, why: 'class' } : { door: w.door, field: w.field, until: c.now + 55, late: !a.group && c.rng() < 0.14, hurry: c.r(1.1, 1.2), why: 'class' };
    this.errands!.add(a);
    a.next = null;
  }

  private arrive() {
    const c = this.c, D = this.doors;
    const T = D.through;
    if (T.active() < Math.max(1, T.most - 1)) for (const d of T.exits(this.halls)) {
      if (!c.host.inDanger(d.x, d.z) && c.host.threshold(d) && T.opens(d) && this.comeOut(d)) return true;
    }
    if (this.sources.length && c.rng() < 0.5) {
      const d = pick(c.rng, this.sources), r = far(d, c.f.x, c.f.z);
      if (r > 10 && r < 55 && !c.host.inDanger(d.x, d.z) && !D.watched(d.x, D.ground(d.x, d.z), d.z, 4) && this.comeOut(d)) return true;
    }
    return this.walkIn();
  }

  private make(x: number, z: number, role?: string | null) {
    const a = this.c.host.make(x, z, 'campus', this.c.sim.demand.mix(x, z), role);
    redress(a, { outfit: 'student', backpack: true });
    a.timer = 60;
    this.joined.push(a);
    return a;
  }

  private comeOut(d: Door) {
    const c = this.c;
    let h = this.joins.get(d);
    if (!h) { h = this.c.sim.net.nearest(d.ax, d.az, 6, walkEdge) ?? undefined; if (h) this.joins.set(d, h); }
    const w = h ? this.choose(h.edge, 0, h.s, d.ax, d.az, d) : null;
    if (!w || (c.sim.zones.any && !c.sim.zones.spares(d.x, d.z, c.rng()))) return false;
    const a = this.make(d.x + c.r(-0.3, 0.3), d.z + c.r(-0.3, 0.3), houseRole(d.building));
    a.yaw = a.face = yawFromDir(d.ax - d.x, d.az - d.z);
    a.goal = { x: d.ax, z: d.az, then: 'route' };
    this.send(a, w);
    this.doors.through.comeOut(a, d);
    return true;
  }

  private walkIn() {
    const c = this.c, sim = c.sim, f = c.f, D = this.doors;
    for (let i = 0; i < 5; i++) {
      let x: number, z: number;
      if (i < 2 && this.sources.length) { const d = pick(c.rng, this.sources); x = d.ax + c.r(-14, 14); z = d.az + c.r(-14, 14); }
      else { const k = Math.atan2(-f.fz, -f.fx) + c.r(-1.8, 1.8), r = c.r(14, 38); x = f.x + Math.cos(k) * r; z = f.z + Math.sin(k) * r; }
      const h = sim.net.nearest(x, z, 10, plain);
      if (!h) continue;
      const r = far(h, f.x, f.z);
      if (r < 12 || r > 60 || c.host.inDanger(h.x, h.z) || c.host.stacked(h.x, h.z) || sim.obs.hits(h.x, h.z, 0.4)) continue;
      sim.host().ensure(h.edge);
      const k = h.edge.corridor!;
      if (k.shut || sim.footing.closed(h.edge) || h.s < k.from + 1.5 || h.s > k.to - 1.5) continue;
      if (D.watched(h.x, D.ground(h.x, h.z), h.z, 4)) continue;
      if (sim.agents.some((b) => Math.abs(b.position.x - h.x) < 2.5 && Math.abs(b.position.z - h.z) < 2.5) || sim.far.crowded(h.x, h.z, 2.5)) continue;
      const w = this.choose(h.edge, 0, h.s, h.x, h.z, null, 24);
      if (!w || (sim.zones.any && !sim.zones.spares(h.x, h.z, c.rng()))) continue;
      const dir = costAhead(w.field, h.edge, 1, h.s) <= costAhead(w.field, h.edge, -1, h.s) ? 1 : -1;
      const a = this.make(h.x, h.z);
      c.host.setEdge(a, h.edge, dir, dir > 0 ? h.s : h.edge.len - h.s);
      h.edge.line.sample(h.s, q);
      a.yaw = a.face = yawFromDir(q.dx * dir, q.dz * dir);
      a.velocity.x = q.dx * dir * a.pace; a.velocity.z = q.dz * dir * a.pace;
      a.anim = 'walk'; a.speed = a.pace; a.lane = c.r(0.2, 1);
      this.send(a, w);
      return true;
    }
    return false;
  }

  private choose(e: WEdge, dir: number, s: number, x: number, z: number, from: Door | null, within = Infinity, who?: Agent): Way | null {
    const c = this.c, f = c.f, d0 = far(f, x, z);
    const v = who ? Math.hypot(who.velocity.x, who.velocity.z) : 0, hx = v > 0.5 ? who!.velocity.x / v : 0, hz = v > 0.5 ? who!.velocity.z / v : 0;
    near.x = f.x; near.z = f.z;
    let way: Way | null = null, best = -Infinity;
    for (const w of this.ways) {
      const d = w.door, r = far(d, x, z);
      if (d.building === from?.building || r < 15 || r > 170) continue;
      if (who ? !fitsDoor(who, d) : !!houseRole(d.building) && roleGender(houseRole(d.building)) !== roleGender(houseRole(from?.building))) continue;
      const k = dir || (costAhead(w.field, e, 1, s) <= costAhead(w.field, e, -1, s) ? 1 : -1);
      near.d = Infinity;
      const cost = onwardCost(w.field, e, k, s, dir ? 20 : 0, near, hx, hz, who?.next ?? null);
      if (cost === Infinity || near.d > within) continue;
      const by = Math.min(near.d, away(f.x, f.z, x, z, d.x, d.z) + 10);
      if (who && d0 > 45 && near.d > 30 && far(d, f.x, f.z) > 45) continue;
      const draw = w.pull * (by < 25 || (d0 < 35 && far(d, f.x, f.z) < 55) ? 16 : by < 40 ? 3 : 0.4);
      const score = Math.log(c.rng() + 1e-9) / draw;
      if (score > best) { best = score; way = w; }
    }
    return way;
  }
}
