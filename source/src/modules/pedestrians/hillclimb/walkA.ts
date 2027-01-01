
import type { Anim } from '../../characters/api.ts';
import { keptLook } from '../people-pdata9/persona.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent, State } from '../agent.ts';
import type { PathCourtesy, Ped } from '../api.ts';
import { streamPull } from '../bugpeds/streams.ts';
import type { Corridor } from '../corridor.ts';
import { curbFace } from '../curbwait/curbwait.ts';
import { LOWEST } from '../levels.ts';
import { crossingPace, setsOff } from '../ncross/setoff.ts';
import type { WEdge, WNode } from '../network.ts';
import { ChaseWatch } from '../people-prof1/chase.ts';
import type { Sim } from '../sim.ts';
import { customAnim } from '../spots.ts';
import { W_APPROACH, W_DECK, W_OPENEND, W_STEPS, Ways, clamp } from './walkA-ways.ts';

export interface FarCar { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; mx: number; mz: number; hw: number; hl: number; speed: number; player: boolean; small: boolean }
export interface FarHost {
  cars: FarCar[]; parked: FarCar[]; stale: Set<WEdge>; radius: number;
  reach(): number; visible(x: number, z: number): boolean; rng(): number;
  choose(a: Agent): WEdge; ensure(e: WEdge): void; mayCross(c: WEdge, waited: number): boolean; queue(a: Agent, c: WEdge, n: WNode): void;
  ground(x: number, z: number, y: number): number;
  detour(a: Agent): boolean; doors(): { ax: number; az: number }[]; spots(): { x: number; z: number }[]; danger(): { x: number; z: number; r: number }[];
}
export interface FarView { join(a: Agent, i: number): void; leave(a: Agent, i: number, gone: boolean): void; }

export const WALK = 0, CROSS = 1, WAIT = 2, STAY = 3;
const STATES: State[] = ['walk', 'cross', 'wait'];
const G = 128, CELL = 4, GHOSTS = 256, WHEEL = 16;
const EASE = 0.98;
const MIND = 64;
const gait = (v: number): Anim => (v < 0.25 ? 'idle' : v < 2.3 ? 'walk' : v < 5 ? 'run' : 'sprint');

export class FarCrowd {
  readonly cap: number;
  readonly list: Int32Array; n = 0;
  readonly who: (Agent | null)[];
  readonly x: Float64Array; readonly y: Float64Array; readonly z: Float64Array;
  readonly yaw: Float32Array; readonly vx: Float32Array; readonly vz: Float32Array; readonly v: Float32Array;
  readonly mode: Uint8Array; readonly dist: Float32Array;
  readonly gx: Float32Array; readonly gz: Float32Array; readonly until: Float64Array;
  clock = 0;
  readonly pose: Anim[];
  inner = Infinity;
  private view: FarView | null = null;

  private sim: Sim; private h: FarHost; private W = new Ways();
  private slot: Int32Array; private free: Int32Array; private nfree = 0; private top = 0;
  private way: Int32Array; private dir: Int8Array; private s: Float64Array; private off: Float32Array; private veer: Float32Array;
  private lane: Float32Array; private pace: Float32Array; private give: Float32Array; private think: Float32Array; private hold: Float32Array;
  private last: Float64Array; private gen: Int32Array; private wheel: number[][] = Array.from({ length: WHEEL }, () => []); private lead: Int32Array; private grp: Int32Array; private rank: Uint8Array; private size: Uint8Array;
  private sx: Float32Array; private sz: Float32Array; private fx: Float32Array; private fz: Float32Array; private tx: Float64Array; private tz: Float64Array;
  private face: Float32Array; private lift: Float32Array; private seen: Int32Array;
  private chk: Float32Array; private chkS: Float64Array; private stuck: Uint8Array; private side: Int8Array; private mark: Int32Array;
  private edge: (WEdge | null)[]; private next: (WEdge | null)[];
  private wayOf = new Map<WEdge, number>(); private cor: (Corridor | undefined)[] = []; private deck: (Float32Array | undefined)[] = [];
  private head = new Int32Array(G * G).fill(-1); private link: Int32Array; private used: Int32Array; private nused = 0; private ox = 0; private oz = 0; private filed = -1; private fresh = false;
  private frame = 0; private sweep = 0; private pull = 0; private storm = false;
  private held = new Map<Agent, number>();
  private fill: (w: number, k: number) => number;
  private quiet = false;
  private chase = new ChaseWatch();

  constructor(sim: Sim, h: FarHost, cap = 1024) {
    this.sim = sim; this.h = h; this.cap = cap;
    const all = cap + GHOSTS;
    const f = () => new Float32Array(all), d = () => new Float64Array(all), i = () => new Int32Array(all), u = () => new Uint8Array(all);
    this.list = i(); this.slot = i(); this.free = i(); this.link = i(); this.used = i();
    this.who = new Array(all).fill(null); this.edge = new Array(cap).fill(null); this.next = new Array(cap).fill(null); this.pose = new Array(cap).fill('idle');
    this.x = d(); this.y = d(); this.z = d(); this.yaw = f(); this.vx = f(); this.vz = f(); this.v = f(); this.mode = u(); this.dist = f();
    this.gx = f(); this.gz = f(); this.until = d(); this.gen = i();
    this.way = i().fill(-1); this.dir = new Int8Array(cap); this.s = d(); this.off = f(); this.veer = f(); this.side = new Int8Array(cap); this.mark = new Int32Array(cap);
    this.lane = f(); this.pace = f(); this.give = f(); this.think = f(); this.hold = f(); this.last = d();
    this.lead = i().fill(-1); this.grp = i(); this.rank = u(); this.size = u();
    this.sx = f(); this.sz = f(); this.fx = f(); this.fz = f(); this.tx = d(); this.tz = d(); this.face = f(); this.lift = f(); this.seen = i().fill(-1);
    this.chk = f(); this.chkS = d(); this.stuck = u();
    this.fill = (w, k) => {
      const W = this.W, raw = (W.len[w] * k) / (W.dn[w] - 1), kx = W.x, kz = W.z, kdx = W.dx, kdz = W.dz;
      W.bandAt(w, raw, 1); W.at(w, raw, 1);
      const o = clamp(0, W.min, W.max), x = W.x - W.dz * o, z = W.z + W.dx * o;
      W.x = kx; W.z = kz; W.dx = kdx; W.dz = kdz;
      return h.ground(x, z, LOWEST);
    };
  }

  open(inner: number, view: FarView | null = null) { this.inner = inner; this.view = view; }

  private wayFor(e: WEdge) {
    if (!e.corridor) this.h.ensure(e);
    let w = this.wayOf.get(e);
    if (w === undefined) { w = this.W.add(e.line.p, e.line.c); this.wayOf.set(e, w); }
    const c = e.corridor!;
    if (this.cor[w] !== c || this.deck[w] !== e.deck) {
      this.cor[w] = c; this.deck[w] = e.deck;
      this.W.corridor(w, c.last, c.lo, c.hi, c.min, c.max, c.from, c.to,
        (c.approach ? W_APPROACH : 0) | (e.clipped && !c.barred ? W_OPENEND : 0) | (e.kind === 'steps' ? W_STEPS : 0), e.deck);
    }
    return w;
  }

  private fits(a: Agent) {
    const st = a.state, m = a.mind;
    if (a.goal || a.passage || a.sheltered || a.npc || (m && (m.act || m.rider === 'on' || m.pending))) return false;
    if (this.held.size && (this.held.get(a) ?? 0) > this.sim.time) return false;
    if (st === 'walk' || st === 'cross') return !!a.edge?.corridor && a.stuck < 2 && !(a.edge.corridor.cutOff && a.dist < 90);
    if (st === 'wait') return !!a.edge?.corridor && (!!a.next || (!!a.group && a.group.leader !== a));
    if (a.spot?.kind === 'play' && !a.spot.custom) return false;
    if (st === 'sit' || st === 'idle' || st === 'chat' || st === 'phone') return !!a.spot || st !== 'sit';
    return false;
  }
  private barred(x: number, z: number) {
    const k = this.sim.crowd.keepOut;
    if (k.any && k.has(x, z, 10)) return true;
    for (const d of this.h.danger()) if (Math.abs(d.x - x) < d.r + 10 && Math.abs(d.z - z) < d.r + 10) return true;
    return false;
  }
  private may(b: Agent, out: number) {
    const f = this.sim.focus, p = b.position;
    return b.far < 0 && this.fits(b) && Math.hypot(p.x - f.x, p.z - f.z) > out && !this.barred(p.x, p.z);
  }

  take(a: Agent) {
    const out = this.inner + 8;
    if (out === Infinity) return false;
    const g = a.group;
    if (g) {
      const L = g.leader;
      if (!this.may(L, out) || (L.state !== 'walk' && L.state !== 'cross' && L.state !== 'wait') || this.n + g.members.length > this.cap) return false;
      for (const b of g.members) if (b !== L && (!this.may(b, out) || b.spot || (b.state !== 'walk' && b.state !== 'cross' && b.state !== 'wait'))) return false;
      const l = this.enter(L, -1, 0);
      for (let k = 0; k < g.members.length; k++) if (g.members[k] !== L) this.enter(g.members[k], l, k);
      return true;
    }
    if (this.n >= this.cap || !this.may(a, out)) return false;
    this.enter(a, -1, 0);
    return true;
  }

  private enter(a: Agent, lead: number, rank: number) {
    const i = this.nfree ? this.free[--this.nfree] : this.top++, list = this.sim.agents, p = a.position, st = a.state;
    const at = list.indexOf(a); if (at >= 0) list.splice(at, 1);
    if (a.coasted > 0) { p.x -= a.coastX * a.coasted; p.z -= a.coastZ * a.coasted; a.coasted = 0; }
    a.coast = false; a.acc = 0; a.far = i;
    keptLook(a);
    this.who[i] = a; this.slot[i] = this.n; this.list[this.n++] = i;
    this.x[i] = p.x; this.y[i] = p.y; this.z[i] = p.z; this.until[i] = 0; this.gx[i] = this.gz[i] = 0; this.yaw[i] = this.face[i] = a.yaw;
    this.vx[i] = a.velocity.x; this.vz[i] = a.velocity.z; this.v[i] = a.speed || (st === 'walk' ? a.pace * 0.8 : 0); this.dist[i] = a.dist;
    this.lane[i] = a.lane; this.pace[i] = this.sim.crowd.pace(a); this.veer[i] = a.veer; this.side[i] = a.passSide; this.give[i] = 1; this.think[i] = (a.id % 7) * 0.05; this.hold[i] = 0;
    this.last[i] = this.clock; this.gen[i]++; this.seen[i] = -1; this.chk[i] = 0; this.chkS[i] = a.s; this.stuck[i] = 0;
    const g = a.group;
    this.lead[i] = lead; this.grp[i] = g ? g.leader.id + 1 : 0; this.rank[i] = rank; this.size[i] = g ? g.members.length : 1;
    this.sx[i] = a.slotX; this.sz[i] = a.slotZ; this.fx[i] = a.formX; this.fz[i] = a.formZ;
    this.edge[i] = this.next[i] = null; this.way[i] = -1; this.lift[i] = 0; this.pose[i] = a.id % 6 === 0 ? 'phone' : 'idle';
    if (st === 'walk' || st === 'cross' || st === 'wait') {
      this.mode[i] = st === 'walk' ? WALK : st === 'cross' ? CROSS : WAIT;
      const e = (lead >= 0 ? this.edge[lead] : a.edge)!;
      this.place(i, e, lead >= 0 ? this.dir[lead] : a.dir, lead >= 0 ? this.s[lead] : a.s);
      this.next[i] = a.next;
      if (st === 'wait') { this.tx[i] = lead >= 0 ? p.x : a.waitX; this.tz[i] = lead >= 0 ? p.z : a.waitZ; this.face[i] = this.chk[i] = curbFace(a); }
      this.lift[i] = clamp(p.y - this.ground(i, p.x, p.z), -1, 1);
    } else { this.mode[i] = STAY; this.pose[i] = a.anim; this.v[i] = this.vx[i] = this.vz[i] = 0; this.face[i] = a.face; this.hold[i] = a.fidget; }
    this.fresh = true;
    if (lead < 0) this.book(i, 1 + (i & 3));
    this.view?.join(a, i);
    return i;
  }
  private place(i: number, e: WEdge, dir: number, s: number) {
    const W = this.W, w = this.wayFor(e);
    this.edge[i] = e; this.way[i] = w; this.dir[i] = dir; this.s[i] = clamp(s, 0, e.len);
    W.at(w, this.s[i], dir);
    this.off[i] = (this.z[i] - W.z) * W.dx - (this.x[i] - W.x) * W.dz;
  }

  show(i: number) {
    const a = this.who[i]!, p = a.position, back = this.until[i] - this.clock;
    if (back > 0) { p.x = this.x[i] - this.gx[i] * back; p.z = this.z[i] - this.gz[i] * back; }
    if (this.seen[i] === 1) return a;
    this.seen[i] = 1;
    if (back <= 0) { p.x = this.x[i]; p.z = this.z[i]; }
    p.y = this.y[i];
    const m = this.mode[i];
    a.velocity.x = this.vx[i]; a.velocity.z = this.vz[i]; a.speed = this.v[i]; a.yaw = this.yaw[i]; a.dist = this.dist[i];
    if (m !== STAY) {
      a.state = STATES[m]; a.edge = this.edge[i]; a.dir = this.dir[i]; a.s = this.s[i]; a.next = this.next[i];
      const v = this.v[i]; a.anim = m === WAIT && v < 0.25 ? this.pose[i] : gait(v);
    } else a.anim = this.pose[i];
    return a;
  }

  promote(a: Agent, keep = 0) {
    if (!(a.far >= 0)) return a;
    const g = a.group;
    if (g) for (const b of g.members) { if (b.far >= 0) this.leave(b.far, false); if (keep) this.held.set(b, this.sim.time + keep); }
    else { this.leave(a.far, false); if (keep) this.held.set(a, this.sim.time + keep); }
    return a;
  }
  private leave(i: number, gone: boolean) {
    this.seen[i] = -1;
    const a = this.show(i), m = this.mode[i];
    keptLook(a);
    a.face = this.face[i];
    if (m === STAY) a.fidget = this.hold[i];
    else {
      a.veer = a.avoid = this.veer[i]; a.passSide = this.side[i]; a.yield = 1; a.think = 0; a.hold = Math.max(0, this.hold[i]);
      a.formX = this.fx[i]; a.formZ = this.fz[i];
      if (m === WAIT && this.lead[i] < 0) { a.waitX = this.tx[i]; a.waitZ = this.tz[i]; }
    }
    a.checkX = a.position.x; a.checkZ = a.position.z; a.checkT = 0; a.stuck = 0; a.ground = a.position.y; a.gx = 1e9; a.acc = 0;
    this.view?.leave(a, i, gone);
    const k = this.slot[i], j = this.list[--this.n]; this.list[k] = j; this.slot[j] = k;
    this.free[this.nfree++] = i; this.gen[i]++; this.who[i] = this.edge[i] = this.next[i] = null; a.far = -1;
    this.sim.agents.push(a);
  }
  private drop(i: number) { const a = this.who[i]!; this.leave(i, true); this.sim.remove(a); }

  wake(x: number, z: number, r: number, keep = 6) {
    if (this.quiet) return;
    const r2 = r * r;
    for (let k = this.n - 1; k >= 0; k--) {
      if (k >= this.n) continue;
      const i = this.list[k];
      if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 <= r2) {
        const a = this.who[i]!, many = !!a.group;
        this.promote(a, keep);
        if (many) k = this.n;
      }
    }
  }
  wakeAhead(x: number, z: number, ux: number, uz: number, reach: number, wide: number, keep = 6) {
    for (let k = this.n - 1; k >= 0; k--) {
      if (k >= this.n) continue;
      const i = this.list[k], ox = this.x[i] - x, oz = this.z[i] - z, ahead = ox * ux + oz * uz;
      if (ahead < -6 || ahead > reach || Math.abs(oz * ux - ox * uz) > wide) continue;
      const a = this.who[i]!, many = !!a.group;
      this.promote(a, keep);
      if (many) k = this.n;
    }
  }
  retain(a: Agent, keep = 4) {
    if (a.far >= 0) this.promote(a, keep);
    else if (this.inner !== Infinity) this.held.set(a, Math.max(this.held.get(a) ?? 0, this.sim.time + keep));
    return a;
  }
  reroute(a: Agent, next: WEdge) { a.next = next; if (a.far >= 0) this.next[a.far] = next; }
  everyone(): readonly Agent[] {
    const near = this.sim.agents;
    return this.n ? near.concat(this.all()) : near;
  }
  nth(k: number, within = Infinity): Agent | null {
    if (k >= this.n) return null;
    const i = this.list[k];
    return this.dist[i] > within ? null : this.show(i);
  }
  loiters(x: number, z: number, r: number, self?: Agent) {
    const r2 = r * r;
    for (let k = 0; k < this.n; k++) {
      const i = this.list[k], dx = this.x[i] - x, dz = this.z[i] - z;
      if (dx * dx + dz * dz < r2 && this.who[i] !== self && (this.v[i] < 0.5 || this.mode[i] !== WALK)) return true;
    }
    return false;
  }
  wakeWhere(test: (a: Agent) => boolean) {
    for (let k = this.n - 1; k >= 0; k--) { if (k >= this.n) continue; const i = this.list[k], a = this.who[i]!; a.position.x = this.x[i]; a.position.y = this.y[i]; a.position.z = this.z[i]; if (test(a)) { const many = !!a.group; this.promote(a, 4); if (many) k = this.n; } }
  }
  wakeAll(keep = 0) { while (this.n) this.promote(this.who[this.list[this.n - 1]]!, keep); }
  sync(a: Agent) { if (a.far >= 0) { this.seen[a.far] = -1; this.show(a.far); } return a; }
  lingering(f: (a: Agent) => void) {
    for (let k = 0; k < this.n; k++) { const i = this.list[k]; if (this.mode[i] === STAY) f(this.who[i]!); }
  }
  crossing(x: number, z: number, r: number, edges: Set<WEdge>) {
    let n = 0;
    for (let k = 0; k < this.n; k++) {
      const i = this.list[k];
      if (this.mode[i] === CROSS && Math.abs(this.x[i] - x) <= r && Math.abs(this.z[i] - z) <= r && edges.has(this.edge[i]!)) n++;
    }
    return n;
  }
  ask(x: number, z: number, r: number) {
    if (!this.n) return this.sim.near(x, z, r);
    this.quiet = true;
    const out = this.sim.near(x, z, r);
    this.quiet = false;
    return this.near(x, z, r, out);
  }
  look(x: number, z: number, r: number, y: number) {
    const out: Agent[] = [], r2 = r * r;
    for (const a of this.sim.agents) if ((a.position.x - x) ** 2 + (a.position.z - z) ** 2 <= r2 && Math.abs(a.position.y - y) < 3) out.push(a);
    for (let k = 0; k < this.n; k++) { const i = this.list[k]; if ((this.x[i] - x) ** 2 + (this.z[i] - z) ** 2 <= r2 && Math.abs(this.y[i] - y) < 3) out.push(this.show(i)); }
    return out;
  }
  offer(r: number, f: (a: Agent, score: number) => void) {
    const F = this.sim.focus;
    for (let k = 0; k < this.n; k++) {
      const i = this.list[k], dx = this.x[i] - F.x, dz = this.z[i] - F.z, d = Math.sqrt(dx * dx + dz * dz);
      if (d >= r || Math.abs(this.y[i] - F.y) >= 5) continue;
      const a = this.who[i]!;
      a.dist = d;
      f(a, d + (d >= 4 && (dx * F.fx + dz * F.fz) / d < -0.2 ? 10 : 0));
    }
  }
  courtesy(c: PathCourtesy): PathCourtesy {
    return { along: c.along, party: c.party, leeway: c.leeway, ground: c.ground, ask: (p, ...r) => { const a = p as Agent; if (a?.far >= 0) this.promote(a, 4); c.ask(p, ...r); } };
  }
  near(x: number, z: number, r: number, out: Agent[]) {
    const r2 = r * r, X = this.x, Z = this.z, list = this.list;
    if (r < 24 && this.filed >= 0 && this.frame - this.filed < 3 && !this.fresh) {
      const u0 = Math.floor((x - r - 2 - this.ox) / CELL), u1 = Math.floor((x + r + 2 - this.ox) / CELL), v0 = Math.floor((z - r - 2 - this.oz) / CELL), v1 = Math.floor((z + r + 2 - this.oz) / CELL);
      if (u0 >= 2 && v0 >= 2 && u1 < G - 2 && v1 < G - 2) {
        for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (let i = this.head[u * G + v]; i >= 0; i = this.link[i]) {
          if (i >= this.cap || !this.who[i]) continue;
          const ex = X[i] - x, ez = Z[i] - z;
          if (ex * ex + ez * ez <= r2) out.push(this.show(i));
        }
        return out;
      }
    }
    for (let k = 0; k < this.n; k++) {
      const i = list[k], ex = X[i] - x, ez = Z[i] - z;
      if (ex * ex + ez * ez <= r2) out.push(this.show(i));
    }
    return out;
  }
  all() { const out: Agent[] = []; for (let k = 0; k < this.n; k++) out.push(this.show(this.list[k])); return out; }
  crowded(x: number, z: number, r: number) {
    if (r < 20 && this.filed >= 0 && this.frame - this.filed < 3 && !this.fresh) {
      const u0 = Math.floor((x - r - 2 - this.ox) / CELL), u1 = Math.floor((x + r + 2 - this.ox) / CELL), v0 = Math.floor((z - r - 2 - this.oz) / CELL), v1 = Math.floor((z + r + 2 - this.oz) / CELL);
      if (u0 >= 2 && v0 >= 2 && u1 < G - 2 && v1 < G - 2) {
        for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (let i = this.head[u * G + v]; i >= 0; i = this.link[i]) {
          if (i < this.cap && this.who[i] && Math.abs(this.x[i] - x) < r && Math.abs(this.z[i] - z) < r) return true;
        }
        return false;
      }
    }
    for (let k = 0; k < this.n; k++) { const i = this.list[k]; if (Math.abs(this.x[i] - x) < r && Math.abs(this.z[i] - z) < r) return true; }
    return false;
  }
  stands(x: number, z: number, r: number, y?: number) {
    for (let k = 0; k < this.n; k++) {
      const i = this.list[k];
      if (Math.abs(this.x[i] - x) < r && Math.hypot(this.x[i] - x, this.z[i] - z) < r && (y === undefined || Math.abs(this.y[i] - y) < 1.5)) return true;
    }
    return false;
  }
  retire() {
    let best = -1, most = 40;
    for (let k = 0; k < this.n; k++) {
      const i = this.list[k], m = this.mode[i];
      if (this.grp[i] || m === CROSS || m === WAIT || this.dist[i] <= most || (m === STAY && this.who[i]!.state === 'chat') || this.h.visible(this.x[i], this.z[i])) continue;
      best = i; most = this.dist[i];
    }
    if (best >= 0) this.drop(best);
    return best >= 0;
  }
  share(put: (a: Agent) => void) {
    const mark = ++this.shared, S = this.mark;
    for (let g = this.cap; g < this.cap + this.nghost; g++) {
      const ci = Math.floor((this.x[g] - this.ox) / CELL), cj = Math.floor((this.z[g] - this.oz) / CELL);
      if (ci < 2 || cj < 2 || ci >= G - 2 || cj >= G - 2) continue;
      for (let u = ci - 1; u <= ci + 1; u++) for (let v = cj - 1; v <= cj + 1; v++) for (let i = this.head[u * G + v]; i >= 0; i = this.link[i]) {
        if (i >= this.cap || S[i] === mark || !this.who[i]) continue;
        S[i] = mark; put(this.show(i));
      }
    }
  }
  private shared = 0;
  restock() {
    const obs = this.sim.obs;
    for (let k = this.n - 1; k >= 0; k--) {
      if (k >= this.n) continue;
      const i = this.list[k], a = this.who[i]!, x = this.x[i], z = this.z[i];
      if (a.spot) { if ((a.state !== 'sit' || a.spot.kind === 'lawn') && obs.hits(x, z, 0.2, a.spot.prop)) a.timer = 0; }
      else if (this.dist[i] > 30 && this.mode[i] === WALK && obs.hits(x, z, 0.15, undefined, true) && !this.sim.footing.loose(this.show(i)) && !this.sim.classChange.doors.watched(x, this.y[i], z)) this.promote(a, 4);
    }
  }

   
  private book(i: number, k: number) {
    this.wheel[(this.frame + k) & (WHEEL - 1)].push(i, this.gen[i]);
  }
  update(dt: number) {
    if (this.inner === Infinity || !(dt > 0)) return;
    const sim = this.sim, f = sim.focus;
    this.frame++; this.clock += dt;
    const list = sim.agents;
    if (!sim.populating) for (let k = list.length - 1 - (this.frame % 6); k >= 0; k -= 6) { const a = list[k]; if (a && a.dist > this.inner + 8) this.take(a); }
    if (!this.n) { if (this.wayOf.size > 5000) this.forget(); return; }
    this.pull = streamPull(sim.demand.rush); this.storm = !!sim.demand.customs.shelter && sim.crowd.host.weather === 'storm';
    if (this.held.size > 200) for (const [a, t] of this.held) if (t < sim.time || !a.alive) this.held.delete(a);
    if (this.frame - this.filed >= 3 || this.filed < 0) this.refile();
    this.traffic();
    if (sim.wanted > 0) this.chase.update(sim, this, dt);
    const far = this.h.radius + 20, reach = this.h.reach() + 25, over = this.n + list.length > sim.target * 1.15 + 3;
    const watch = sim.crowd.keepOut.any || this.h.danger().length > 0;
    const slot = this.frame & (WHEEL - 1), lead = Math.min(12, Math.hypot(f.vx, f.vz) * 0.15), todo = this.wheel[slot], per = 1 / Math.max(dt, 1 / 120), fx = f.x, fz = f.z;
    this.wheel[slot] = this.spare; this.spare = todo;
    for (let q = 0; q < todo.length; q += 2) {
      const i = todo[q];
      if (this.gen[i] !== todo[q + 1]) continue;
      const ex = this.x[i] - fx, ez = this.z[i] - fz, d = (this.dist[i] = Math.sqrt(ex * ex + ez * ez));
      const t = this.clock - this.last[i];
      if (d < this.inner + lead || (watch && this.barred(this.x[i], this.z[i]))) { this.promote(this.who[i]!); continue; }
      if (d > far || (d > reach && !this.h.visible(this.x[i], this.z[i])) || (over && (sim.density <= 0 || (d > 40 && !this.h.visible(this.x[i], this.z[i]) && this.h.rng() < t * 0.5)))) {
        const g = this.who[i]!.group;
        if (g) for (const b of g.members.slice()) { if (b.far >= 0) this.drop(b.far); } else this.drop(i);
        continue;
      }
      const who = this.who[i]!;
      if (who.goal || who.passage || who.sheltered || who.mind?.act || who.mind?.pending) { this.promote(who, 6); continue; }
      const m = this.mode[i], k = m === STAY ? WHEEL - 1 : clamp(Math.round((m === WAIT ? 0.15 : d < 45 ? 0.1 : d < MIND ? 0.13 : d < 90 ? 0.2 : d < 130 ? 0.3 : 0.4) * per), 1, WHEEL - 1);
      this.book(i, k);
      const g = this.who[i]!.group, span = k * dt;
      this.step(i, t, span);
      if (g && this.gen[i] === todo[q + 1]) for (let j = 0; j < g.members.length; j++) {
        const o = g.members[j].far;
        if (o >= 0 && o !== i) { this.dist[o] = d; this.step(o, this.clock - this.last[o], span); }
      }
    }
    todo.length = 0;
    if ((this.sweep += dt) > 0.5) { this.sweep = 0; this.review(); }
  }
  private spare: number[] = [];
  private step(i: number, t: number, span: number) {
    this.last[i] = this.clock;
    const m = this.mode[i], back = this.until[i] - this.clock;
    const x0 = back > 0 ? this.x[i] - this.gx[i] * back : this.x[i], z0 = back > 0 ? this.z[i] - this.gz[i] * back : this.z[i];
    const gen = this.gen[i];
    if (this.lead[i] >= 0) this.follow(i, t);
    else if (m === STAY) this.stay(i, t);
    else if (m === WAIT) this.wait(i, t);
    else this.walk(i, t);
    if (this.gen[i] !== gen) return;
    this.seen[i] = -1;
    if (this.face[i] !== this.yaw[i]) this.turn(i, t);
    if (m === STAY) return;
    this.gx[i] = (this.x[i] - x0) / span; this.gz[i] = (this.z[i] - z0) / span; this.until[i] = this.clock + span;
    this.show(i);
  }
  private refile() {
    const f = this.sim.focus;
    this.filed = this.frame; this.fresh = false;
    for (let k = 0; k < this.nused; k++) this.head[this.used[k]] = -1;
    this.nused = 0; this.ox = f.x - (G * CELL) / 2; this.oz = f.z - (G * CELL) / 2;
    for (let k = 0; k < this.n; k++) this.file(this.list[k]);
    this.nghost = 0; this.ghosts(this.sim.agents); this.ghosts(this.sim.npcs);
  }
  private file(i: number) {
    const u = Math.floor((this.x[i] - this.ox) / CELL), v = Math.floor((this.z[i] - this.oz) / CELL);
    if (u < 2 || v < 2 || u >= G - 2 || v >= G - 2) return;
    const c = u * G + v; this.link[i] = this.head[c]; this.head[c] = i; this.used[this.nused++] = c;
  }
  private nghost = 0;
  private ghosts(list: Agent[]) {
    const least = this.inner - 8;
    for (let k = 0; k < list.length && this.nghost < GHOSTS; k++) {
      const a = list[k];
      if (a.dist < least || a.dist > MIND + 6) continue;
      const i = this.cap + this.nghost++, p = a.position;
      this.who[i] = a; this.x[i] = p.x; this.y[i] = p.y; this.z[i] = p.z; this.vx[i] = a.velocity.x; this.vz[i] = a.velocity.z;
      this.file(i);
    }
  }
  private woke: number[] = [];
  private traffic() {
    const cars = this.h.cars, woke = this.woke, f = this.sim.focus, X = this.x, Z = this.z, head = this.head, link = this.link; woke.length = 0;
    for (let k = 0; k < cars.length; k++) {
      const c = cars[k], sp = Math.abs(c.speed), wild = c.v.driver !== 'ai' || !!c.v.siren;
      if (!wild && (this.frame + k) % 3) continue;
      let cx = c.x, cz = c.z, r = c.hl + sp * 1.3 + 2, ahead = 0, wide = 0;
      if (wild) {
        if (Math.abs(c.x - f.x) > 300 || Math.abs(c.z - f.z) > 300) continue;
        ahead = c.hl + sp * (c.small ? 2.6 : 2) + 3; wide = c.v.siren ? 8 : c.hw + (c.small ? 8 : 6);
        cx += c.mx * ahead * 0.5; cz += c.mz * ahead * 0.5; r = ahead * 0.5 + wide + 4;
      }
      const u0 = Math.max(2, Math.floor((cx - r - this.ox) / CELL)), u1 = Math.min(G - 3, Math.floor((cx + r - this.ox) / CELL));
      const v0 = Math.max(2, Math.floor((cz - r - this.oz) / CELL)), v1 = Math.min(G - 3, Math.floor((cz + r - this.oz) / CELL));
      for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (let i = head[u * G + v]; i >= 0; i = link[i]) {
        if (i >= this.cap || !this.who[i]) continue;
        const ox = X[i] - c.x, oz = Z[i] - c.z, lf = ox * c.mx + oz * c.mz, lr = Math.abs(oz * c.mx - ox * c.mz);
        if (wild) { if (lf > -c.hl - 4 && lf < ahead && lr < wide + Math.max(0, lf) * 0.1) woke.push(i); continue; }
        if (lr > c.hw + 1 || lf < -c.hl - 0.5 || (lf - c.hl) / sp > 1.2 || Math.abs(this.y[i] - c.y) > 2.5) continue;
        if (lf < c.hl + 0.8) { woke.push(i); continue; }
        if (c.small || sp < 3) continue;
        if (this.mode[i] === CROSS || this.sim.net.roadAt(X[i], Z[i], 0, false) || !this.sim.net.roadAt(c.x, c.z, 0, false)) woke.push(i);
      }
    }
    const parked = this.h.parked, W = this.W;
    for (let k = this.frame % 6; k < parked.length; k += 6) {
      const c = parked[k], r = c.hl + 5;
      const u0 = Math.max(2, Math.floor((c.x - r - this.ox) / CELL)), u1 = Math.min(G - 3, Math.floor((c.x + r - this.ox) / CELL));
      const v0 = Math.max(2, Math.floor((c.z - r - this.oz) / CELL)), v1 = Math.min(G - 3, Math.floor((c.z + r - this.oz) / CELL));
      for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (let i = head[u * G + v]; i >= 0; i = link[i]) {
        if (i >= this.cap || !this.who[i] || this.mode[i] > CROSS || this.lead[i] >= 0 || Math.abs(this.y[i] - c.y) > 2.5) continue;
        W.at(this.way[i], this.s[i], this.dir[i]);
        for (let q = 0; q <= 4; q += 2) {
          const ox = X[i] + W.dx * q - c.x, oz = Z[i] + W.dz * q - c.z;
          if (Math.abs(ox * c.fx + oz * c.fz) < c.hl + 0.7 && Math.abs(oz * c.fx - ox * c.fz) < c.hw + 0.7) { woke.push(i); break; }
        }
      }
    }
    for (let k = 0; k < woke.length; k++) { const a = this.who[woke[k]]; if (a) { this.promote(a, 4); } }
  }
  private forget() { this.W.clear(); this.wayOf.clear(); this.cor.length = this.deck.length = 0; }

  private review() {
    const stale = this.h.stale;
    for (let k = this.n - 1; k >= 0; k--) {
      if (k >= this.n) continue;
      const i = this.list[k], e = this.edge[i];
      if (!e) continue;
      const a = this.who[i]!;
      if (this.lead[i] < 0) {
        if (stale.size && stale.has(e) && this.dist[i] < 100) this.h.ensure(e);
        if (e.corridor !== this.cor[this.way[i]] || e.deck !== this.deck[this.way[i]]) this.wayFor(e);
        if (e.corridor!.cutOff && this.dist[i] < 90) { this.promote(a, 6); continue; }
      }
      this.pace[i] = this.sim.crowd.pace(a);
    }
  }

  private turn(i: number, dt: number) {
    let da = (this.face[i] - this.yaw[i]) % (Math.PI * 2);
    if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
    this.yaw[i] = Math.abs(da) <= 7 * dt ? this.face[i] : this.yaw[i] + clamp(da, -7 * dt, 7 * dt);
  }

  private home(i: number) {
    const W = this.W, w = W.hi - W.lo, usual = W.lo + w * this.lane[i];
    if (this.pull <= 0 || w <= 1.2) return usual;
    const k = this.pull * clamp((w - 1.2) / 1.2, 0, 1) * clamp((W.max - W.min - 2.2) / 1.2, 0, 1), from = Math.min(w, w / 2 + (this.grp[i] ? 0.9 : 0.25));
    return usual + (W.lo + from + (w - from) * this.lane[i] - usual) * k;
  }
  private speedOf(i: number) {
    if (this.mode[i] === CROSS) return crossingPace(this.who[i]!, Math.max(this.pace[i] * 1.2, 1.6));
    return this.W.kind[this.way[i]] & W_STEPS ? this.pace[i] * 0.75 : this.pace[i];
  }

  private walk(i: number, dt: number) {
    const W = this.W, a = this.who[i]!;
    let w = this.way[i], dir = this.dir[i], L = W.len[w], s = this.s[i];
    if (W.kind[w] & W_APPROACH && this.dist[i] < 90 && this.think[i] <= dt) a.state = STATES[(this.mode[i] = this.sim.footing.lanes.on(this.x[i], this.z[i]) ? CROSS : WALK)];
    if (this.mode[i] === WALK) {
      a.timer -= dt;
      if (a.timer <= 0 || (this.storm && a.timer > 3 && this.h.rng() < dt / 1.5)) {
        a.timer = 15 + this.h.rng() * 35;
        if (this.dist[i] <= 90 && !a.jogger && this.tempting(i)) {
          this.seen[i] = -1; this.show(i);
          const g = a.group;
          if (this.h.detour(a)) {
            if (g) {
              const st = a.state, an = a.anim;
              for (const b of g.members) this.leave(b.far, false);
              a.state = st; a.anim = an;
              return;
            }
            if (a.goal) { this.leave(i, false); return; }
            this.mode[i] = STAY; this.pose[i] = a.anim; this.v[i] = this.vx[i] = this.vz[i] = 0; this.hold[i] = 0; this.edge[i] = null; this.seen[i] = -1;
            return;
          }
        }
      }
    }
    const kind = W.kind[w], end = dir > 0 ? L - W.to[w] : W.from[w];
    if (end > 0 && !(kind & W_OPENEND) && L - s < end + 0.5) { dir = this.dir[i] = -dir; s = this.s[i] = L - s; this.off[i] = -this.off[i]; this.veer[i] = 0; this.next[i] = null; }
    const left = L - s;
    if (left < 6 && !this.next[i]) { this.seen[i] = -1; this.show(i); this.next[i] = a.next = this.h.choose(a); }
    const c = this.next[i];
    if (c && left < 1.2) {
      const e = this.edge[i]!;
      if (c.kind === 'crossing' && e.kind !== 'crossing' && !this.h.mayCross(c, 0)) { this.queue(i, c); return; }
      this.onto(i, c);
      w = this.way[i]; dir = this.dir[i]; L = W.len[w]; s = this.s[i];
    }
    const speed = this.speedOf(i), close = this.dist[i] < MIND;
    this.hold[i] -= dt;
    if ((this.think[i] -= dt) <= 0) {
      if (close) { this.think[i] = 0.3; W.bandAt(w, s + 1.5, dir); this.plan(i, speed, this.home(i)); }
      else { this.think[i] = 0.6; this.veer[i] = 0; this.give[i] = 1; }
    }
    W.bandAt(w, s + 1.2 + speed * 0.5, dir);
    const want = clamp(this.home(i) + this.veer[i], W.min, W.max);
    const v = (this.v[i] += (speed * this.give[i] * EASE - this.v[i]) * Math.min(1, dt * 6));
    W.at(w, s, dir);
    let off = this.off[i];
    const lag = (W.x - W.dz * off - this.x[i]) * W.dx + (W.z + W.dx * off - this.z[i]) * W.dz;
    let go = lag > 0 ? Math.max(0.3, 1 - lag) : 1;
    off += clamp(want - off, -dt * 1.1, dt * 1.1);
    if (close) { go *= this.room(i, W.dx, W.dz); off += this.push * Math.min(1, dt * 14); }
    s = Math.min(L, s + v * dt * go);
    W.bandAt(w, s, dir);
    const give = close && this.push ? 0.3 : 0, inside = clamp(off, W.min - give, W.max + give);
    if (inside !== off) off += clamp(inside - off, -dt * 1.6, dt * 1.6);
    this.s[i] = s; this.off[i] = off;
    W.at(w, s, dir);
    const nx = W.x - W.dz * off, nz = W.z + W.dx * off, hx = W.dx, hz = W.dz;
    this.put(i, nx, nz, this.ground(i, nx, nz), dt, hx, hz);
    if ((this.chk[i] += dt) > 3) {
      this.chk[i] = 0;
      if (Math.abs(s - this.chkS[i]) < 0.8) { if (++this.stuck[i] > 1) { this.promote(a, 10); return; } this.veer[i] = (this.h.rng() - 0.5) * 2; this.hold[i] = 2; }
      else this.stuck[i] = 0;
      this.chkS[i] = s;
    }
  }

  private tempting(i: number) {
    const e = this.edge[i]!, x = this.x[i], z = this.z[i];
    if (e.through || e.deck) return false;
    if (this.sim.demand.weather > 0.7) return true;
    const r = this.sim.demand.customs.shelter ? 15 : 6;
    for (const d of this.h.doors()) if (Math.abs(d.ax - x) < r && Math.abs(d.az - z) < r) return true;
    if (!this.grp[i]) for (const d of this.h.spots()) if (Math.abs(d.x - x) < 14 && Math.abs(d.z - z) < 14) return true;
    return false;
  }
  private push = 0; private sx2 = 0; private sz2 = 0;
  private room(i: number, dx: number, dz: number) {
    this.push = this.sx2 = this.sz2 = 0;
    
    const x = this.x[i], z = this.z[i], g = this.grp[i];
    const u0 = Math.floor((x - 1 - this.ox) / CELL), u1 = Math.floor((x + 1 - this.ox) / CELL), v0 = Math.floor((z - 1 - this.oz) / CELL), v1 = Math.floor((z + 1 - this.oz) / CELL);
    if (u0 < 0 || v0 < 0 || u1 >= G || v1 >= G) return 1;
    let k = 1;
    for (let u = u0; u <= u1; u++) for (let v = v0; v <= v1; v++) for (let o = this.head[u * G + v]; o >= 0; o = this.link[o]) {
      if (o === i || !this.who[o]) continue;
      const ox = this.x[o] - x, oz = this.z[o] - z, d2 = ox * ox + oz * oz;
      if (d2 > 0.81 || Math.abs(this.y[o] - this.y[i]) > 1.5) continue;
      const ahead = ox * dx + oz * dz, lat = oz * dx - ox * dz;
      if (g && this.grp[o] === g) {
        if (this.lead[i] >= 0 && d2 < 0.36) { const l = Math.sqrt(d2) || 0.01, n = ((0.6 - l) / l) * (this.lead[o] < 0 ? 1 : 0.5); this.sx2 -= (d2 ? ox : dx * 0.01) * n; this.sz2 -= (d2 ? oz : dz * 0.01) * n; }
        continue;
      }
      if (ahead > 0 && Math.abs(lat) < 0.45) { const ov = this.vx[o] * dx + this.vz[o] * dz; k = Math.min(k, clamp((ahead - 0.45) * 2, ov > 0.3 ? 0.4 : 0.7, 1)); }
      if (d2 < 0.4) {
        const l = Math.sqrt(d2) || 0.01, still = this.mode[o] >= WAIT, n = (0.63 - l) * (still ? 1 : 0.6);
        this.push += (lat > 0 ? -1 : 1) * n;
        this.sx2 -= (ox / l) * n; this.sz2 -= (oz / l) * n;
      }
    }
    return k;
  }

  private ground(i: number, x: number, z: number, s = this.s[i]) {
    const w = this.way[i], y = this.W.height(w, s, this.dir[i], this.fill), F = this.sim.obs.floors;
    if (!F.any || this.W.kind[w] & W_DECK) return y;
    const t = F.at(x, z);
    return t > y ? t : y;
  }
  private put(i: number, x: number, z: number, y: number, dt: number, dx: number, dz: number) {
    const ox = this.x[i], oz = this.z[i], ex = x - ox, ez = z - oz, l = Math.sqrt(ex * ex + ez * ez), most = (Math.max(this.v[i], 1) * 1.15 + 0.15) * dt;
    if (l > most && l < 30) { x = ox + (ex / l) * most; z = oz + (ez / l) * most; }
    this.x[i] = x; this.z[i] = z;
    this.lift[i] *= Math.max(0, 1 - dt * 0.7);
    this.y[i] = y + this.lift[i];
    if (dt > 0) { this.vx[i] = (x - ox) / dt; this.vz[i] = (z - oz) / dt; }
    if (this.v[i] > 0.2) this.face[i] = l > 0.5 ? Math.atan2(-ex, -ez) : Math.atan2(-dx, -dz);
  }

  private onto(i: number, c: WEdge) {
    const e = this.edge[i]!, n = this.dir[i] > 0 ? e.b : e.a, dir = c === e ? -this.dir[i] : c.a === n ? 1 : -1;
    const w = this.wayFor(c), raw = this.W.project(w, this.x[i], this.z[i], 0, c.len), at = clamp(dir > 0 ? raw : c.len - raw, 0, Math.min(4, c.len * 0.5));
    this.place(i, c, dir, at);
    if (c === e) this.veer[i] = 0;
    this.next[i] = null; this.think[i] = 0; this.chk[i] = 0; this.chkS[i] = 0;
    this.mode[i] = c.kind === 'crossing' ? CROSS : WALK;
    const a = this.who[i]!; a.edge = c; a.dir = dir; a.state = STATES[this.mode[i]]; a.next = null; this.seen[i] = -1;
  }

  private obs = new Float64Array(4 * 16);
  private plan(i: number, speed: number, home: number) {
    const W = this.W, w = this.way[i], x = this.x[i], z = this.z[i], g = this.grp[i], O = this.obs;
    const width = W.max - W.min, room = g ? Math.min(this.size[i] > 2 && width >= 1.9 ? 1.5 : 0.8, width * 0.7) : 0, lo = Math.min(W.max, W.min + room), hi = W.max;
    const bLo = W.lo, bHi = W.hi;
    W.at(w, this.s[i], this.dir[i]);
    const dx = W.dx, dz = W.dz, here = this.off[i], base = clamp(home, lo, hi), look = Math.min(6, 3.5 + speed * 1.5);
    let want = this.hold[i] > 0 ? clamp(home + this.veer[i], lo, hi) : base;
    const ci = Math.floor((x + dx * 2 - this.ox) / CELL), cj = Math.floor((z + dz * 2 - this.oz) / CELL);
    let n = 0, first = 0;
    if (ci > 0 && cj > 0 && ci < G - 1 && cj < G - 1) for (let u = ci - 1; u <= ci + 1; u++) for (let v = cj - 1; v <= cj + 1; v++) for (let o = this.head[u * G + v]; o >= 0; o = this.link[o]) {
      if (o === i || n >= O.length || !this.who[o] || (g && this.grp[o] === g) || Math.abs(this.y[o] - this.y[i]) > 2) continue;
      const ox = this.x[o] - x, oz = this.z[o] - z, ahead = ox * dx + oz * dz;
      if (ahead < -0.3 || ahead > look) continue;
      const ov = this.vx[o] * dx + this.vz[o] * dz, closing = speed - ov;
      if (closing < 0.12 && ahead > 0.9) continue;
      if (closing < 0.6 ? ahead > 3.2 : ahead > Math.max(2.5, closing * 2.2)) continue;
      const t = clamp(ahead / Math.max(closing, 0.4), 0, 2), at = here + (oz * dx - ox * dz) + (this.vz[o] * dx - this.vx[o] * dz) * t * (ov < -0.4 ? 0.2 : 0.5);
      if (at < lo - room - 1 || at > hi + 1) continue;
      O[n] = at; O[n + 1] = ahead; O[n + 2] = ov; O[n + 3] = ov < -0.5 ? 0.72 : 0.8;
      if (ahead < O[first + 1]) first = n;
      n += 4;
    }
    this.give[i] = 1;
    if (n) {
      if (this.cost(want, n, room, here) > 0.05) {
        let best = Infinity, pick = want;
        const step = Math.max(0.15, (hi - lo) / 12), lead = O[first], pull = 0.8 + Math.max(0, 3 - O[first + 1]) * 0.4;
        for (let o = lo; o <= hi + 0.01; o += step) {
          const sd = o < lead ? -1 : 1;
          const c = this.cost(o, n, room, here) + Math.abs(o - here) * pull + Math.abs(o - base) * 0.25 + (o < bLo || o > bHi ? 0.2 : 0) + (this.side[i] && sd !== this.side[i] ? 1.2 : 0) + (sd < 0 && !this.side[i] ? 0.2 : 0);
          if (c < best) { best = c; pick = o; }
        }
        want = pick; this.side[i] = pick < lead ? -1 : 1; this.hold[i] = 1;
      } else if (this.hold[i] > 0) this.hold[i] = Math.max(this.hold[i], 0.6);
      let urgent = 99;
      for (let k = 0; k < n; k += 4) {
        const ahead = O[k + 1], ov = O[k + 2];
        if (ahead > urgent || ahead < 0) continue;
        if (Math.abs(want - O[k]) < 0.5 && ahead < 1.8) { urgent = ahead; this.give[i] = clamp(Math.max(ov, 0) / speed + (ahead > 1.1 ? 0.1 : -0.1), ov > 0.3 ? 0.5 : 0.6, 1); }
        else if (Math.abs(here - O[k]) < 0.55 && ahead < 1 && ov > 0.3) this.give[i] = Math.min(this.give[i], 0.85);
      }
    } else if (this.hold[i] <= 0) this.side[i] = 0;
    this.veer[i] = want - home;
  }
  private cost(o: number, n: number, room: number, here: number) {
    const O = this.obs; let sum = 0;
    for (let k = 0; k < n; k += 4) {
      const at = O[k], ahead = O[k + 1], gap = O[k + 3], d = Math.max(0, at - o, o - room - at);
      if (d < gap) sum += (1 - d / gap) * 4 * (1.3 - Math.min(ahead, 6) / 8);
      if (O[k + 2] < -0.4) {
        if ((here - at) * (o - at) < 0 && Math.abs(here - at) > 0.15) sum += Math.max(0, 3 - ahead * 0.7);
        if (this.pull > 0 && o < at && at - here < 0.9) sum += 1.6 * this.pull;
      }
    }
    return sum;
  }

  private follow(i: number, dt: number) {
    const W = this.W, l = this.lead[i];
    if (!this.who[l]) return;
    const w = this.way[l], dir = this.dir[l], lm = this.mode[l], k = this.rank[i];
    this.way[i] = w; this.dir[i] = dir; this.edge[i] = this.edge[l]; this.s[i] = this.s[l];
    let sx = this.sx[i], sz = this.sz[i], tx: number, tz: number, ty = this.y[l];
    if (lm === WAIT) {
      const fx = -Math.sin(this.chk[l]), fz = -Math.cos(this.chk[l]);
      sx = this.sx[i] < -1.2 || this.sz[i] < -0.8 ? -1.5 : -0.8; sz = 0;
      if (this.mode[i] !== WAIT || this.think[i] > 0) {
        const qx = this.tx[l] - fz * sx, qz = this.tz[l] + fx * sx;
        this.think[i] = this.sim.obs.hits(qx, qz, 0.3) || this.sim.net.roadAt(qx, qz) ? 1 : 0;
      }
      if (this.think[i] > 0) { sx = -0.6; sz = -1; }
      this.fx[i] += clamp(sx - this.fx[i], -dt * 3, dt * 3); this.fz[i] += clamp(sz - this.fz[i], -dt * 2, dt * 2);
      tx = this.tx[l] - fz * this.fx[i] + fx * this.fz[i]; tz = this.tz[l] + fx * this.fx[i] + fz * this.fz[i];
      const d = Math.sqrt((tx - this.x[i]) ** 2 + (tz - this.z[i]) ** 2);
      this.mode[i] = d < 0.6 ? WAIT : WALK;
      this.glide(i, tx, tz, d < 0.3 ? 0 : Math.min(this.pace[i], d * 2), dt, this.face[l]);
      this.y[i] = ty;
      return;
    }
    this.mode[i] = lm;
    W.bandAt(w, this.s[l] + 1.5, dir);
    const width = W.max - W.min, here = this.off[l];
    if (width < 0.6) { sx = k % 2 ? -0.45 : 0; sz = -1.1 * k; }
    else if ((sx < -1.2 && width < 1.9) || sz < -0.8) { sx = clamp(k === 3 ? here - 1.35 : W.max - here > 0.55 ? here + 0.6 : here - 0.5, W.min, W.max) - here; sz = -1.1; }
    else {
      if (here + sx < W.min) sx = Math.min(W.min - here, 0);
      if (-sx < 0.6 && sz > -0.8) { sx = -0.5; sz = -0.75 - 0.4 * (k - 1); }
    }
    this.fx[i] += clamp(sx - this.fx[i], -dt * 1.2, dt * 1.2); this.fz[i] += clamp(sz - this.fz[i], -dt * 0.5, dt * 0.8);
    const s = this.s[l] + this.fz[i];
    W.at(w, s, dir);
    W.bandAt(w, s, dir);
    const off = clamp(here + this.fx[i], Math.min(W.min, here) - 0.1, Math.max(W.max, here) + 0.1), back = Math.min(0, s);
    tx = W.x + W.dx * back - W.dz * off; tz = W.z + W.dz * back + W.dx * off;
    if (Math.abs(this.fz[i]) > 0.5 || (this.sim.obs.floors.any && this.sim.obs.floors.near(tx, tz))) ty = this.ground(i, tx, tz, s) + this.lift[l];
    const ox = this.x[i], oz = this.z[i], ex = tx - ox, ez = tz - oz, d = Math.sqrt(ex * ex + ez * ez);
    const most = Math.min(this.pace[i] * 1.8 + 0.5, this.v[l] + d * 2 + 0.3) * dt, q = d > most ? most / d : 1;
    this.x[i] = ox + ex * q; this.z[i] = oz + ez * q; this.y[i] = ty;
    if (this.dist[i] <= MIND) { this.room(i, W.dx, W.dz); const n = Math.min(1, dt * 12); this.x[i] += this.sx2 * n; this.z[i] += this.sz2 * n; }
    if (dt > 0) {
      this.vx[i] = (ex * q) / dt; this.vz[i] = (ez * q) / dt;
      this.v[i] += ((d * q) / dt - this.v[i]) * Math.min(1, dt * 8);
    }
    if (this.v[i] > 0.2) this.face[i] = d > 0.6 ? Math.atan2(-ex, -ez) : Math.atan2(-W.dx, -W.dz);
  }

  private glide(i: number, tx: number, tz: number, v: number, dt: number, face: number) {
    const ex = tx - this.x[i], ez = tz - this.z[i], d = Math.sqrt(ex * ex + ez * ez), step = Math.min(d, v * dt);
    if (step <= 1e-4) { this.v[i] = this.vx[i] = this.vz[i] = 0; this.face[i] = face; return; }
    this.x[i] += (ex / d) * step; this.z[i] += (ez / d) * step;
    this.v[i] = step / dt; this.vx[i] = (ex / d) * this.v[i]; this.vz[i] = (ez / d) * this.v[i];
    this.face[i] = d < 0.8 ? face : Math.atan2(-ex, -ez);
  }

  private queue(i: number, c: WEdge) {
    const e = this.edge[i]!, n = this.dir[i] > 0 ? e.b : e.a;
    this.seen[i] = -1;
    const a = this.show(i);
    this.h.queue(a, c, n);
    this.tx[i] = a.waitX; this.tz[i] = a.waitZ; this.mode[i] = WAIT; this.think[i] = 0; this.chk[i] = a.face; this.hold[i] = 0;
    this.seen[i] = -1;
  }
  private wait(i: number, dt: number) {
    const a = this.who[i]!, d = Math.sqrt((this.tx[i] - this.x[i]) ** 2 + (this.tz[i] - this.z[i]) ** 2);
    this.glide(i, this.tx[i], this.tz[i], d <= 0.2 || d >= 7 || a.timer >= 8 ? 0 : Math.min(1.2, 0.4 + d), dt, this.chk[i]);
    a.timer += dt;
    const c = this.next[i]!, e = this.edge[i]!;
    if (this.h.mayCross(c, a.timer)) {
      this.seen[i] = -1; this.show(i);
      if (!setsOff(a, this.sim.time)) return;
      this.onto(i, c); a.timer = 15 + this.h.rng() * 35; this.v[i] = 0.5;
    } else if (a.timer > 60) {
      this.place(i, e, -this.dir[i], e.len - this.s[i]); this.next[i] = null; this.mode[i] = WALK; a.timer = 20; this.chk[i] = 0; this.chkS[i] = this.s[i];
      a.state = 'walk';
    }
  }

  private stay(i: number, dt: number) {
    const a = this.who[i]!, s = a.spot;
    a.timer -= dt;
    if (s && (this.hold[i] -= dt) <= 0) {
      this.hold[i] = 3 + this.h.rng() * 5;
      if (a.state !== 'sit' && (s.kind !== 'phone' || s.anchor)) {
        this.pose[i] = customAnim(s, a.slot!, this.h.rng(), this.h.rng() < 0.4);
        this.face[i] = a.slot!.yaw + (s.mode === 'photo' || s.anchor ? 0 : (this.h.rng() - 0.5) * 0.7);
      }
    }
    if (a.timer > 0) return;
    if (s || !a.edge?.corridor) { this.promote(a, 3); return; }
    this.place(i, a.edge, a.dir, a.s); this.mode[i] = WALK; a.timer = 20 + this.h.rng() * 40; this.veer[i] = 0; this.hold[i] = 0; this.chk[i] = 0; this.chkS[i] = a.s;
    this.pose[i] = a.id % 6 === 0 ? 'phone' : 'idle'; this.next[i] = a.next;
    a.state = 'walk'; this.seen[i] = -1;
  }
}
