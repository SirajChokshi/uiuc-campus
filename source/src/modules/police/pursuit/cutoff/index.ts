
import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { Blockade, Guide, Roadblocks } from '../../bugtraffic/roadblocks.ts';
import { legAt } from '../../bugtraffic/site.ts';
import type { Body, DriveGoal } from '../../driver.ts';
import { clamp, dist, isStreet, laneOf, smooth, type Path, type Snap } from '../../nav.ts';
import type { Cruiser } from '../../tactics/host.ts';
import type { Meeting } from '../../tactics/meetings.ts';
import { PRESSURE } from '../../tactics/pressure.ts';
import { shortStreet } from '../../tactics/radio.ts';
import { RESPONSE } from '../../wanted.ts';
import type { Chase, ChaseMark, Layer, MakeLayer } from '../api.ts';
import { Calls, type Call } from './lines.ts';
import { coverSpot, MOUTH, plan, spots, waysOut, type Approach, type Plan, type Runner, type Spot } from './plan.ts';
import { arrivals, roll, snapPlan, type Rolling } from './rollin.ts';
import { chanceAt, Habits, predict, type Route } from './routes.ts';
import * as T from './tuning.ts';
import { onMission } from '../../people-soak/mission.ts';

export * from './tuning.ts';

const NAME = 'cutoff', RANK = 10;
const THINK = 0.5;

export interface Job {
  c: Cruiser;
  role: 'main' | 'cover';
  how: Approach;
  R: Route;
  at: XZ; s: number;
  q: number;
  join: number;
  path: Path;
  t: number; stray: number;
  beaten: number;
  dark: number;
  met: boolean;
  lent: boolean;
  lane: number; half: number; check: number; fixed: boolean;
  away: number;
  name?: string; road?: string;
  mark: ChaseMark;
}

interface Pending { list: Spot[]; role: Job['role']; age: number }

export class Cutoffs implements Layer {
  readonly name = NAME;
  readonly jobs = new Map<Cruiser, Job>();
  stats: Record<string, number> = {};
  routes: Route[] = [];
  private C: Chase;
  private habits = new Habits();
  private calls = new Calls();
  private think = 0;
  private clock = 0;
  private next = 0;
  private calm = 0;
  private spoke = -99;
  private pace = 0;
  private pending: Pending | null = null;
  private block: Roadblocks | null;
  private blockMark: ChaseMark = { kind: 'roadblock', at: [0, 0], label: 'Roadblock' };
  private blockSeen: Blockade | null = null;
  private rest = new WeakMap<Cruiser, number>();
  private goal: DriveGoal = { speed: 0, stopShort: 0, urgent: true, accel: 12, grip: 17, left: -3, right: 3, lane: 0, squeeze: 2 };
  private covered: object | null = null;
  private retry = 0;
  private turns = Math.floor(Math.random() * T.DRIVE_IN_EVERY);

  constructor(C: Chase) {
    this.C = C;
    this.block = (C.h as { blocks?: Roadblocks }).blocks ?? null;
    C.tac.cutoff.lead = { on: () => this.on(), arrive: () => this.arrive() };
    if (this.block) this.block.guide = this.guide();
  }

  get covers(): XZ[] { const out: XZ[] = []; for (const j of this.jobs.values()) if (j.role === 'cover' && j.beaten < 0) out.push(j.at); return out; }

  private count(k: string) { this.stats[k] = (this.stats[k] ?? 0) + 1; }

  private on() { const C = this.C; return C.level >= 2 && !onMission(C.ctx.services.activities) && C.allows('intercept'); }

  reset() {
    for (const j of [...this.jobs.values()]) this.drop(j);
    this.habits.reset(); this.routes = []; this.pending = null;
    this.think = 0; this.clock = 0; this.next = this.calm = this.retry = 0; this.spoke = -99; this.pace = 0; this.blockSeen = this.covered = null;
  }

  private get thrown() { return this.C.tac.evasion.off >= 0 || this.C.shaken; }
  private get tracking() { const h = this.C.h; return !h.wanted.searching && (h.seen || this.C.tac.clinging); }

  update(dt: number) {
    const C = this.C, h = C.h, L = C.level;
    C.tac.cuts.cut.chases = !this.on() || this.habits.now.restless >= 0.3;
    if (C.idle || !C.car || L < 2) {
      if (this.jobs.size) for (const j of [...this.jobs.values()]) this.drop(j);
      this.pending = null;
      this.showBlock();
      return;
    }
    if (!this.on() && this.jobs.size) { for (const j of [...this.jobs.values()]) this.drop(j); this.pending = null; }
    if (h.everSeen && !h.wanted.searching) this.clock += dt;
    const [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (h.seen) this.pace = this.pace ? this.pace + (sp - this.pace) * Math.min(1, dt * (sp > this.pace ? 1.5 : 0.6)) : sp;

    if (this.jobs.size) for (const j of this.jobs.values()) this.watch(j, dt, sp);

    if ((this.think -= dt) <= 0) { this.think = THINK; this.look(sp); }
    else if (this.pending) this.tryNext();

    this.show(L);
  }


  private street(x: number, z: number, fx: number, fz: number) {
    const G = this.C.h.roads;
    const s = G.snap(x, z, 14, (e) => isStreet(e.road) && !e.road.tunnel);
    if (!s || s.dist > s.edge.road.width / 2 + 4) return null;
    const al = s.dx * fx + s.dz * fz;
    if (Math.abs(al) > 0.75) return { s, fwd: al > 0 };
    const o = G.snap(x, z, 12, (e) => {
      if (!isStreet(e.road) || e.road.tunnel) return false;
      const a = e.pts[0], b = e.pts[e.pts.length - 1], l = dist(a[0], a[1], b[0], b[1]) || 1;
      return Math.abs(((b[0] - a[0]) * fx + (b[1] - a[1]) * fz) / l) > 0.8;
    });
    return o && o.dist < o.edge.road.width / 2 + 3 ? { s: o, fwd: o.dx * fx + o.dz * fz > 0 } : null;
  }

  private ready() {
    const C = this.C, w = C.h.wanted;
    return this.on() && this.tracking && !this.thrown && w.fatigue < 0.7 && this.clock > (C.scripted ? 1 : T.OPENING[C.level]) && this.pace > 9 && this.routes.length > 0;
  }

  private most() { return this.C.scripted ? 1 : T.UNITS[this.C.level]; }

  private look(sp: number) {
    const C = this.C, h = C.h, [x, z] = h.known;
    if (!this.tracking || sp < 6) { this.routes = []; this.pending = null; return; }
    const fx = h.knownVel[0] / sp, fz = h.knownVel[1] / sp, on = this.street(x, z, fx, fz);
    if (!on) { if (!h.roads.snap(x, z, 14)) this.routes = []; return; }
    const k = on.fwd ? 1 : -1, H = this.habits.now;
    if (h.seen) this.habits.see(THINK, on.s.dx * k, on.s.dz * k, fx, fz);
    H.avoid = [];
    for (const c of h.cars) if (c.mode === 'chase' && !this.jobs.has(c) && (c.d.x - x) * fx + (c.d.z - z) * fz > 20) H.avoid.push([c.d.x, c.d.z]);
    if (this.pending && (this.pending.age += THINK) < 1.5) return;
    this.pending = null;
    if (!h.seen || !this.on()) return;
    this.routes = predict(h.roads, on.s, on.fwd, T.HORIZON, H);
    if (!this.ready() || this.jobs.size >= this.most()) return;

    const live = [...this.jobs.values()].filter((j) => j.beaten < 0);
    const taken: XZ[] = live.map((j) => j.at), B = this.liveBlock();
    if (B) taken.push([B.site.x, B.site.z]);
    const main = this.routes[0];
    const held = live.some((j) => j.role === 'main') || (!!B && main.path.project(B.site.x, B.site.z, 0, main.path.len).d < 20);
    if (!held) {
      if (this.clock < this.next || this.clock < this.retry) return;
      let list = spots(main, 0, this.pace, taken, true, this.most() > 1);
      if (!list.length && (C.scripted || (H.held > T.HOLD[C.level] * 2.5 && this.clock > this.next + 6))) list = spots(main, 0, this.pace, taken, false);
      list = list.slice(0, 4);
      const reuse = this.runners().length ? spots(main, 0, this.pace, taken, !C.scripted).slice(0, 5).map((o) => ({ ...o, reuse: true })) : [];
      if (list.length || reuse.length) this.pending = { list: [...reuse, ...list], role: 'main', age: 0 };
      else this.retry = this.clock + 1.5;
      return;
    }
    const guard = live.find((j) => j.role === 'main'), key = guard ?? B;
    if (!key || this.covered === key || live.some((j) => j.role === 'cover')) return;
    const until = guard ? guard.s - guard.q : B ? B.site.s - B.s : 0;
    const open = main.ways.filter((w) => w.s > 25 && w.s < until - 15 && !(w.e.road.oneway && !w.fwd));
    if (open.length < 2) return;
    const list: Spot[] = [];
    const alt = predict(h.roads, on.s, on.fwd, T.HORIZON, H, 3, 25);
    for (const R of alt.slice(1)) {
      if (R.fork > until - 15) continue;
      const o = coverSpot(R, 0, this.pace, taken);
      if (o && !C.layer<Layer & { shadows?(x: number, z: number): boolean }>('squad')?.shadows?.(o.x, o.z)) list.push(o);
    }
    if (list.length) { this.routes = alt; this.covered = key; this.pending = { list, role: 'cover', age: 0 }; }
  }

  private free(c: Cruiser) {
    const C = this.C;
    if (this.jobs.has(c) || c.mode !== 'chase' || C.busy(c) || c.d.stuck > 2 || (this.rest.get(c) ?? 0) > this.clock) return false;
    const by = C.holder(c);
    return !by || by === NAME || by === 'squad';
  }

  private pack() { return this.C.h.cars.filter((c) => c.mode === 'chase'); }

  private runners(): Runner<Cruiser>[] {
    const h = this.C.h, [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz) || 1, fx = vx / sp, fz = vz / sp;
    const others = this.pack().filter((c) => !this.jobs.has(c));
    if (others.length < 2) return [];
    others.sort((a, b) => dist(a.d.x, a.d.z, x, z) - dist(b.d.x, b.d.z, x, z));
    const out: Runner<Cruiser>[] = [];
    for (const c of others.slice(1)) {
      if (!this.free(c)) continue;
      const ox = c.d.x - x, oz = c.d.z - z, d = Math.hypot(ox, oz), al = ox * fx + oz * fz, lat = Math.abs(-ox * fz + oz * fx);
      if (d < 60 || (al < 0 && lat < 50)) continue;
      const s = h.roads.snap(c.d.x, c.d.z, 15, (e) => h.roads.comp(e) === h.roads.main);
      if (s) out.push({ u: c, snap: s, speed: c.d.speed, face: c.d.speed > 3 ? yawForward(c.d.yaw) : undefined });
    }
    return out;
  }

  private spare(): Cruiser | null {
    const C = this.C, h = C.h, [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz) || 1;
    let worst: Cruiser | null = null, far = C.level >= 3 ? 70 : 110;
    const others = this.pack().filter((c) => !this.jobs.has(c));
    if (others.length < 2) return null;
    for (const c of others) {
      const ox = c.d.x - x, oz = c.d.z - z, d = Math.hypot(ox, oz);
      if (d > far && (ox * vx + oz * vz) / sp < 0 && c.age > 3 && this.free(c) && !h.inView(c.d.x, c.d.z)) { far = d; worst = c; }
    }
    return worst;
  }

  private room() {
    const C = this.C, n = C.h.cars.filter((c) => c.mode === 'chase' || c.mode === 'search' || c.mode === 'parked').length;
    return n >= 1 && n < Math.min(RESPONSE[C.level].cars, C.h.q.cars);
  }

  hidden(s: Snap) {
    const C = this.C, h = C.h, p = C.ctx.services.player.position, d = dist(s.x, s.z, p.x, p.z), r = s.edge.road;
    if (d < T.SPAWN_NEAR || d > T.SPAWN_FAR || r.tunnel || r.bridge || !h.obs.inBounds(s.x, s.z, 15)) return false;
    if (h.inView(s.x, s.z) || h.inView(s.x + s.dx * 4, s.z + s.dz * 4) || h.inView(s.x - s.dx * 4, s.z - s.dz * 4)) return false;
    const V = C.ctx.services.vehicles;
    return !V.near(s.x, s.z, 10).length && V.canSpawn?.('police', s.x, s.z, yawFromDir(s.dx, s.dz)) !== false;
  }

  private tryNext() {
    const P = this.pending!, spot = P.list.shift();
    if (!spot) { this.pending = null; if (P.role === 'main') this.retry = this.clock + 1.5; return; }
    if (!this.ready()) { this.pending = null; return; }
    const [x, z] = this.C.h.known, pr = spot.R.path.project(x, z, 0, 60);
    if (pr.d > 15) { this.pending = null; return; }
    spot.due = (spot.s - pr.s) / Math.max(10, this.pace) + (P.role === 'cover' ? 1.5 : 0);
    const fresh = !spot.reuse && !this.C.scripted, room = fresh && this.room(), swap = room || !fresh ? null : this.spare();
    if (!spot.reuse && !room && !swap && P.role === 'main') return;
    const headon = P.role === 'cover' || this.habits.now.held >= T.HOLD[this.C.level];
    const got = plan(this.C.h.roads, spot, pr.s, spot.reuse || P.role === 'cover' ? this.runners() : [], { headon, hidden: room || swap ? (s) => this.hidden(s) : undefined });
    if (!got) return;
    if (this.send(got, P.role, pr.s, swap)) this.pending = null;
  }

  private arrive(): Cruiser | null | undefined {
    const C = this.C, K = C.tac.cutoff;
    K.paceOnly = false;
    if (!this.on() || !C.car || C.scripted) return undefined;
    if (this.pending || this.jobs.size || this.clock < this.calm) return null;
    if (this.clock < T.OPENING[C.level] + 4) return null;
    K.paceOnly = this.habits.now.restless < 0.3;
    return undefined;
  }

  private send(P: Plan<Cruiser>, role: Job['role'], q: number, swap: Cruiser | null) {
    const C = this.C, h = C.h, S = P.spot;
    let c = P.u;
    if (!c) {
      const off = Math.min(1.6, Math.abs(laneOf(P.from.edge.road)));
      c = h.makeCar(P.from.x - P.way.dz * off, P.from.z + P.way.dx * off, yawFromDir(P.way.dx, P.way.dz), 'chase');
      if (!c) return false;
      h.enlist(c);
      c.d.speed = 14;
      if (swap) h.dropCar(swap, true);
      else h.spawnT = Math.max(h.spawnT, 2);
      this.count('spawned');
    }
    if (!C.claim(c, NAME, RANK)) return false;
    const d = c.d;
    d.setPath(smooth(P.pts, 10));
    if (!d.path) { C.free(c, NAME); return false; }
    d.recover();
    d.bite = Math.max(d.bite, 20);
    const join = d.path.project(S.x, S.z, 0, d.path.len).s;
    const road = shortStreet(legAt(S.R, Math.max(0, S.s - 10)).edge.road.name), cross = shortStreet(S.name);
    const name = cross && road && cross !== road ? `${road} and ${cross}` : cross ?? road;
    const at: XZ = [S.x, S.z];
    const j: Job = {
      c, role, how: P.how, R: S.R, at, s: S.s, q, join, path: d.path, t: 0, stray: 0, beaten: -1, dark: 0, met: false, lent: false,
      lane: 1.2, half: 3, check: 0, fixed: false, away: 0, name, road,
      mark: { kind: 'cutoff', at, label: name ? `Cut-off at ${name}` : 'Police cut-off' },
    };
    this.jobs.set(c, j);
    C.tac.cutoff.hold(c, this.meeting(j));
    this.count(role); this.count(P.how);
    if (this.jobs.size > 1) this.count('together');
    if (role === 'main') {
      this.next = this.clock + T.EVERY[C.level];
      C.ctx.events.emit('police:tactic', { tactic: 'intercept', at });
      this.say(P.how, j, 3);
      C.cue('warn', 0.5);
      C.teach('cutoff', 'Police are cutting you off ahead. Turn off before you reach them', 3.5);
    } else {
      const m = [...this.jobs.values()].find((o) => o.role === 'main' && o.beaten < 0);
      if (m && this.clock - this.spoke < 4) { this.spoke = this.clock; C.radio(this.calls.line('both', m.name, road)); }
      else this.say('cover', j, 2);
    }
    C.ctx.events.emit('police:moment', { kind: 'cutoff', at, text: j.mark.label });
    return true;
  }

  private meeting(j: Job): Meeting {
    const S = legAt(j.R, j.s), a = j.R.path.at(j.s);
    return { x: j.at[0], z: j.at[1], dx: a.dx, dz: a.dz, len: j.s - j.q, edge: S, side: null, name: j.name };
  }

  private say(k: Call, j: Job, gap: number) {
    if (this.clock - this.spoke < gap) return;
    this.spoke = this.clock;
    this.C.radio(this.calls.line(k, j.name, j.road), j.c, true);
  }

  private drop(j: Job) {
    const C = this.C, c = j.c;
    if (!this.jobs.delete(c)) return;
    C.free(c, NAME);
    C.tac.cutoff.posts.delete(c);
    this.rest.set(c, this.clock + 4);
    if (j.lent) return;
    c.cutting = false; c.repath = 0; c.d.recover();
    if (c.d.path === j.path) c.d.setPath([]);
  }


  private watch(j: Job, dt: number, sp: number) {
    const C = this.C, h = C.h, c = j.c, d = c.d, L = C.level;
    j.t += dt;
    if (!h.cars.includes(c) || (c.mode !== 'chase' && c.mode !== 'search') || C.holder(c) !== NAME || c.v.kinematic === false || this.thrown || j.t > 30) { this.drop(j); return; }
    if (j.lent) {
      if (!j.met && dist(d.x, d.z, h.known[0], h.known[1]) < 40) { j.met = true; this.count('met'); }
      if (!C.tac.cuts.cut.has(c)) this.drop(j);
      return;
    }
    if (d.path !== j.path || d.shoved || d.stuck > 2.5 || c.pulling) { this.count('lost'); this.drop(j); return; }
    if (c.mode === 'chase' && !C.tac.cutoff.posts.has(c)) C.tac.cutoff.hold(c, this.meeting(j));

    if (j.beaten >= 0) { if ((j.beaten += dt) > T.WRONG_FOOT[L]) this.drop(j); return; }

    const [x, z] = h.known, P = j.R.path, pr = P.project(x, z, Math.max(0, j.q - 10), 80);
    const v = Math.max(8, this.pace);
    if (!this.tracking) {
      j.dark += dt;
      j.q = Math.min(j.s, j.q + v * 0.7 * dt);
      if (j.dark > T.LINGER) this.drop(j);
      return;
    }
    j.dark = 0;
    const here = P.at(pr.s), along = sp > 5 ? (h.knownVel[0] * here.dx + h.knownVel[1] * here.dz) / sp : 1;
    if (pr.d < 16) j.q = Math.max(j.q, pr.s);
    const off = pr.d > 20 || (pr.d > 10 && along < 0.5) || along < -0.3;
    j.stray = off ? j.stray + dt : 0;

    const gap = dist(d.x, d.z, x, z), left = j.s - j.q;
    if (j.role === 'cover') {
      if (!off && j.q > j.R.fork + 15) { j.role = 'main'; this.count('sprung'); this.say(j.how, j, 2); }
      else if (j.stray > 1) { j.beaten = T.WRONG_FOOT[L] - 0.5; return; }
    } else if (j.stray > 0.6 && left > 25 && gap > 45) { this.beaten(j); return; }

    if (gap < 40 && !j.met) { j.met = true; this.count('met'); if (j.role === 'main') this.say('met', j, 6); }

    if (j.how === 'headon') {
      const mine = j.s + (j.join - d.s);
      if (d.s > j.join - 30 && mine - j.q < -6) { this.drop(j); return; }
      if (j.role === 'main' && !j.met && (left < -40 || (j.t > 14 && gap > 80) || (d.s < j.join - 30 && (j.join - d.s) / 26 > left / v + 3))) { this.count('late'); this.drop(j); return; }
    } else {
      if (left < -4 || (off && left < 30)) { this.drop(j); return; }
      const togo = j.join - MOUTH - d.s;
      if (togo > 30 && togo / 26 > left / v + 2) { this.count('late'); this.drop(j); return; }
      if (!j.fixed && togo < 150 && togo > 30 && L >= 3 && j.role === 'main') { j.fixed = true; this.lend(j, sp); }
    }
    if (sp < 3 && h.seen && gap < 60) this.drop(j);
  }

  private lend(j: Job, sp: number) {
    const C = this.C, cut = C.tac.cuts.cut, h = C.h, v = C.car;
    if (!v || !h.seen || !cut.ready || sp < 10 || C.scripted) return;
    const m = this.meeting(j), d = j.c.d;
    if (!j.R.nodes.some((n) => Math.abs(n[1] - j.s) < 3)) return;
    const q = { x: h.known[0], z: h.known[1], vx: h.knownVel[0], vz: h.knownVel[1], hw: v.size.x / 2, hl: v.size.z / 2 };
    const keep = d.path!.pts, s = d.s;
    if (cut.send(j.c, m, q, sp)) {
      const now = cut.now.get(j.c);
      if (now?.lead) { j.lent = true; this.count('cutin'); return; }
      cut.cancel(j.c);
      d.setPath(keep); d.s = s; j.path = d.path!;
    }
  }

  private beaten(j: Job) {
    const C = this.C, L = C.level;
    j.beaten = 0;
    this.count('beaten');
    const [x, z] = C.h.known;
    for (const o of this.jobs.values()) if (o !== j && o.role === 'cover' && o.beaten < 0) {
      const pr = o.R.path.project(x, z, Math.max(0, o.R.fork - 5), 80);
      if (pr.d < 14 && pr.s > o.R.fork + 5) { j.beaten = Math.max(0, T.WRONG_FOOT[L] - 1); return; }
    }
    j.beaten = T.WRONG_FOOT[L] * clamp(this.habits.prior * 1.5, 0, 0.7);
    this.reward('Dodged the cut-off', T.DODGE_CREDIT, j.at);
    this.say('dodged', j, 1);
  }

  private reward(name: string, share: number, at: XZ) {
    const C = this.C;
    const k = clamp(1 - this.habits.prior * 2, 0.1, 1);
    this.calm = this.clock + T.BREATHER[C.level] * k;
    this.next = Math.max(this.next, this.calm);
    this.pending = null;
    C.credit(name, share * k);
    if (k > 0.6) { C.quiet(T.DODGE_QUIET); C.loosen(T.DODGE_LOOSEN); }
    C.ctx.events.emit('police:moment', { kind: 'cutoff-dodged', at, text: name });
  }

  steer(c: Cruiser, dt: number) {
    if (!this.jobs.size) return false;
    const j = this.jobs.get(c);
    if (!j || j.lent) return false;
    const C = this.C, h = C.h, d = c.d, path = d.path;
    if (!path || path !== j.path) return false;
    const K = PRESSURE[C.level] ?? PRESSURE[3], g = this.goal, v = Math.max(8, this.pace);
    if ((j.check -= dt) <= 0) {
      j.check = 0.4;
      const q = path.at(d.s + 10), s = h.onStreet(q.x, q.z, 2);
      if (s) { j.half = Math.max(1.5, s.edge.road.width / 2 - d.hw + 0.2); if (!j.away) j.lane = clamp(laneOf(s.edge.road), 0, j.half); }
    }
    g.accel = K.accel + 2; g.grip = Math.max(17, K.grip); g.left = -j.half; g.right = j.half; g.stopShort = 0; g.pace = 0; g.lane = j.lane;
    const top = Math.min(K.top, 40), togo = j.join - d.s, due = Math.max(0.3, (j.s - j.q) / v);

    if (j.beaten >= 0 || j.dark > 1.5) {
      const stop = j.join + (j.how === 'side' ? -MOUTH : 0);
      return this.go(j, dt, Math.min(14, Math.max(d.speed, 8)), stop);
    }

    if (j.how === 'side') {
      const stop = j.join - MOUTH, room = stop - d.s;
      return this.go(j, dt, clamp(room / Math.max(0.5, due - 1.2), 10, top), stop);
    }

    const mine = j.s + togo, gap = mine - j.q;
    let want = clamp(togo / Math.max(0.5, due - 0.5), 6, top);
    if (togo < 15 && gap > 70 && j.role === 'main') want = Math.min(want, 4);
    if (j.role === 'cover' && togo < 40) return this.go(j, dt, 14, j.join);
    if (gap < 120 && d.s > j.join - 70) {
      want = Math.min(want, T.MEET_PACE + Math.max(0, gap - 35) * 0.2);
      this.giveWay(j);
      g.lane = j.lane; g.left = -j.half - 1; g.right = j.half + 1;
      if (d.remaining < 3) { d.halt(dt, 10); d.stuck = 0; return true; }
    }
    g.speed = want;
    d.update(dt, g, this.bodies(c));
    return true;
  }

  private go(j: Job, dt: number, want: number, stop: number) {
    const d = j.c.d, g = this.goal, room = stop - d.s;
    if (room < 1.5) { d.halt(dt, 10); d.stuck = 0; return true; }
    g.speed = Math.min(want, Math.sqrt(16 * room) + 2);
    g.stopShort = Math.max(0, j.path.len - stop);
    d.update(dt, g, this.bodies(j.c));
    return true;
  }

  private giveWay(j: Job) {
    const h = this.C.h, d = j.c.d, [x, z] = h.known, pr = j.path.project(x, z, d.s, 140);
    if (pr.d > 12) return;
    const q = j.path.at(pr.s), side = -(x - q.x) * q.dz + (z - q.z) * q.dx, need = d.hw + 1 + 2.4, lim = j.half + 1;
    if (!j.away || Math.abs(side + j.away * need) > lim + 1.5 && pr.s - d.s > 30) j.away = side > 0.3 ? -1 : side < -0.3 ? 1 : d.lateral() < 0 ? -1 : 1;
    j.lane = clamp(side + j.away * need, -lim, lim);
  }

  private bodies(c: Cruiser): Body[] { return this.C.h.bodies(c, true); }


  private liveBlock() { const b = this.block?.now; return b && b.over < 0 && !b.passed && !b.dodged ? b : null; }

  private showBlock() {
    const b = this.liveBlock();
    if (!b) return;
    if (b !== this.blockSeen) {
      this.blockSeen = b;
      this.blockMark = { kind: 'roadblock', at: [b.site.x, b.site.z], label: b.plan.strip ? 'Roadblock with stop strip' : 'Roadblock' };
      this.count('blocks'); this.turns++;
      if (b.muster) this.count('rolledIn');
      this.C.ctx.events.emit('police:moment', { kind: 'roadblock', at: this.blockMark.at, text: this.blockMark.label });
    }
    this.C.marks.push(this.blockMark);
  }

  private show(L: number) {
    const C = this.C;
    this.showBlock();
    for (const j of this.jobs.values()) {
      if (j.beaten >= 0 || j.met) continue;
      C.marks.push(j.mark);
      if (j.role !== 'main' || j.lent || C.h.wanted.searching || C.status.warn || C.tac.cuts.cut.warn) continue;
      const left = (j.how === 'headon' ? j.s + (j.join - j.c.d.s) : j.s) - j.q;
      if (left < Math.max(150, this.pace * 7) && left > 30 && L >= 2) C.warn(j.how === 'headon' ? 'Cruiser ahead! Turn off' : 'Cut-off ahead! Turn off');
    }
  }


  private guide(): Guide {
    const C = this.C;
    return {
      due: (waited) => {
        if (C.idle || this.thrown || C.scripted) return false;
        const H = this.habits.now;
        return this.clock >= this.calm && H.held >= Math.max(3, 4.5 - waited * 0.1) + H.restless * 4;
      },
      aim: (from, fwd, speed) => {
        const R = predict(C.h.roads, from, fwd, T.HORIZON, { ...this.habits.now, straight: true }, 1)[0];
        if (!R) return null;
        const v = Math.max(12, speed), floor = 0.3 + this.habits.now.restless * 0.3;
        return {
          way: R,
          how: {
            lo: clamp(v * 5.5, 115, 170), aim: clamp(v * 7, 150, 200), hi: 260, open: T.BLOCK_OPEN, patience: T.BLOCK_PATIENCE,
            far: T.BLOCK_FAR, drive: this.turns % T.DRIVE_IN_EVERY === T.DRIVE_IN_EVERY - 1,
            weigh: (s) => {
              const k = chanceAt(R, s);
              if (k < floor && this.habits.now.held < 8) return null;
              return k * 8 + (waysOut(R, 0, s, v).length ? 1.5 : 0);
            },
          },
        };
      },
      muster: (site, way, room, side, speed) => {
        const V = C.ctx.services.vehicles, R = way as Route;
        if (!R.ways) return null;
        if (V.near(site.x, site.z, 30).some((o) => o.driver !== 'none' && o.size.x > 1)) return null;
        const plan = snapPlan(room, side, C.h.q.cars <= 3 ? 2 : 3);
        if (!plan) return null;
        const budget = site.s / Math.max(12, speed) - 3;
        const p = C.ctx.services.player.position;
        const got = arrivals(C.h.roads, R, site, plan, budget, (s) => dist(s.x, s.z, p.x, p.z) < 420 && !C.h.inView(s.x, s.z) && !C.h.inView(s.x + s.dx * 4, s.z + s.dz * 4) && !C.h.inView(s.x - s.dx * 4, s.z - s.dz * 4)
          && C.h.obs.inBounds(s.x, s.z, 15) && !V.near(s.x, s.z, 8).length && V.canSpawn?.('police', s.x, s.z, yawFromDir(s.dx, s.dz)) !== false);
        if (!got) return null;
        const state: Rolling[] = got.map((_, i) => ({ wait: i * 0.3, t: 0, done: false }));
        return { plan, ways: got.map((a) => a.pts), roll: (i, d, dt, bodies) => roll(d, state[i], dt, bodies) };
      },
      retry: (level) => T.BLOCK_RETRY[level] || 20,
      dodged: (b) => {
        this.count('blockDodged');
        if (C.h.wanted.searching || !this.tracking) return;
        this.reward('Dodged the roadblock', T.BLOCK_CREDIT, [b.site.x, b.site.z]);
        if (this.clock - this.spoke > 2) { this.spoke = this.clock; C.radio(this.calls.line('round')); }
      },
    };
  }
}

export const make: MakeLayer = (c) => (c.h.roads?.edges.length && c.tac.cutoff && c.tac.cuts ? new Cutoffs(c) : null);
