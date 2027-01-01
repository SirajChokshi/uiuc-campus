
import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import { clamp, dist, isStreet, laneOf, smooth, type Path } from '../../nav.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { RESPONSE } from '../../wanted.ts';
import type { Chase, Force, Layer, MakeLayer } from '../api.ts';
import { Aboard } from '../../entry-riders/aboard.ts';
import { assign, BAIL, BOARD, FLANK, meeting, outpaced, pullUp } from './plan.ts';

const NAME = 'bail', RANK = 8;

interface Car extends Cruiser { crew: number; idle: number; goal: XZ }
interface Cop extends Officer { car: Car | null; barred?: boolean }
interface Desk extends Force { skater?: { rolling: boolean }; spawnCar?(r0: number, r1: number, mode: 'chase', ahead?: boolean): Car | null }

type Mode = 'car' | 'foot';
interface Job { role: 'stop' | 'wait' | 'round'; slot: number; t: number; still: number; halt: boolean; aim: XZ; way: Path | null; tries: number; think: number }

const ROUND = ['I will swing round and cut {him} off!', 'Going round the block to get ahead of the runner.', 'Taking the next street over. We will meet {him} there.'];
const HOME = ['Back to the car! {She} is driving off!', 'Mount up, mount up! Suspect is mobile!', 'Everyone back in the cruiser, go go go!'];
const CALL = ['Dispatch, suspect just took a car. I need units here now!', '{She} jumped in a car! Send cruisers my way!', 'I am on foot and {she} is driving. Need a unit on this!'];

export class Bail implements Layer {
  readonly name = NAME;
  readonly tally = { bails: 0, stops: 0, rounds: 0, met: 0, boards: 0, home: 0, rolled: 0, calls: 0, sent: 0 };
  private C: Chase;
  private h: Desk;
  private was: Mode | null = null;
  private wasAt = -99;
  private due: { to: Mode; at: number } | null = null;
  private phase: 'none' | 'bail' | 'board' = 'none';
  private t = 0;
  private beat = 0;
  private budget = 1;
  private jobs = new Map<Car, Job>();
  private going = new Map<Cop, number>();
  private calling = new Map<Cop, number>();
  private off = new Set<Cop>();
  private ready = new Map<Car, number>();
  private aboard = new Aboard();
  private called = false;
  private spoke = -99;
  private line: { at: number; text: string; u: Car | Cop } | null = null;
  private n = 0;
  private dir: XZ = [0, 0];

  constructor(C: Chase) {
    this.C = C; this.h = C.h as Desk;
    C.ctx.events.on?.('vehicle:exit', (e) => { if (e.vehicle.size.x >= 1.2) this.switched('foot'); });
    C.ctx.events.on?.('vehicle:enter', (e) => { if (e.vehicle.size.x >= 1.2) this.switched('car'); });
  }

  private switched(to: Mode) {
    const h = this.h, now = this.C.ctx.time;
    if (!h.wanted.level || h.indoors || h.wanted.searching || !this.was || this.was === to) { this.due = null; return; }
    this.due = h.seen || now - this.wasAt < BAIL.glimpse ? { to, at: now } : null;
  }

  private get cars() { return this.h.cars as Car[]; }
  private get cops() { return this.h.cops as Cop[]; }
  private get P() { return this.C.ctx.services.player; }

  reset() {
    this.end(false);
    this.was = this.due = null; this.wasAt = -99;
  }
  get flanking() { for (const j of this.jobs.values()) if (j.role !== 'stop') return true; return false; }
  lost() { this.drop(); if (this.phase === 'bail') this.line = null; }

  private drop() {
    for (const c of this.jobs.keys()) { this.C.free(c, NAME); c.repath = 0; }
    this.jobs.clear();
  }

  private end(again = true) {
    this.drop();
    for (const c of this.calling.keys()) this.unhold(c);
    this.calling.clear(); this.going.clear(); this.ready.clear(); this.aboard.end();
    for (const c of this.off) if (again && c.state === 'patrol' && this.h.wanted.level) this.chase(c);
    this.off.clear();
    this.phase = 'none'; this.line = null; this.called = false;
  }

  private chase(c: Cop) {
    c.state = this.h.wanted.searching ? 'search' : 'chase'; c.path = null; c.repath = 0; c.timer = 0; c.wait = 0; c.stuck = 0;
  }
  private unhold(c: Cop) { if (c.state === 'chase') c.wait = Math.min(c.wait, 0); }

  private say(lines: string[], u: Car | Cop, delay = 0) {
    const now = this.C.ctx.time;
    if (now - this.spoke < 12 || this.C.scripted) return;
    this.spoke = now;
    this.line = { at: now + delay, text: lines[this.n++ % lines.length], u };
  }

  private moment(kind: string, at: XZ, text: string) { this.C.ctx.events.emit('police:moment', { kind, at: [at[0], at[1]], text }); }

  update(dt: number) {
    const C = this.C, h = this.h, p = this.P, now = C.ctx.time;
    this.budget = 1;
    if (C.idle) { if (this.phase !== 'none') this.end(false); this.was = this.due = null; return; }
    const mode: Mode | null = C.car ? 'car' : p.mode === 'foot' && !h.skater?.rolling ? 'foot' : null;
    if (mode) {
      if (this.due && now - this.due.at > 4) this.due = null;
      if (this.was && this.was !== mode && !this.due && now - this.wasAt < BAIL.glimpse) this.switched(mode);
      const live = h.seen && !h.wanted.searching;
      if (this.due?.to === mode && !h.wanted.searching && (live || !h.lostTrail)) {
        this.due = null; this.was = mode; this.wasAt = now;
        this.end();
        if (mode === 'foot') this.bail(); else this.board();
      } else if (live) { this.was = mode; this.wasAt = now; }
    } else if ((p.mode === 'drive' && p.vehicle) || p.mode === 'ride') { this.was = this.due = null; if (this.phase !== 'none') this.end(); }
    if (this.phase === 'none') return;
    if (mode && (mode === 'foot') !== (this.phase === 'bail')) { this.end(); return; }
    this.t += dt;
    if (this.line && now >= this.line.at) { C.radio(this.line.text, this.line.u); this.line = null; }
    if (this.phase === 'board') for (const c of this.calling.keys()) if (c.state === 'chase') c.wait = Math.max(c.wait, 0.3);
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.2;
    if (this.phase === 'bail') this.think(); else this.muster(0.2);
  }

  private gap(x: number, z: number) { return dist(x, z, this.h.known[0], this.h.known[1]); }


  private bail() {
    const C = this.C, h = this.h, [kx, kz] = h.known;
    this.phase = 'bail'; this.t = 0; this.beat = 0; this.dir = [0, 0];
    this.tally.bails++;
    this.moment('bail', h.known, 'Suspect bailed out');
    for (const c of this.cops) if (c.state === 'return' && c.car?.mode === 'parked' && this.gap(c.position.x, c.position.z) < 80) this.chase(c);
    const list = this.cars.filter((c) => c.mode === 'chase' && c.crew > 0 && c.v.health > 0 && c.v.kinematic !== false && (!c.pulling || this.gap(c.d.x, c.d.z) > 40) && C.holder(c) !== 'bait')
      .map((c) => ({ c, gap: this.gap(c.d.x, c.d.z), fore: 0 })).filter((q) => q.gap < BAIL.reach).sort((a, b) => a.gap - b.gap);
    if (!list.length) return;
    const lead = list[0], ax = (kx - lead.c.d.x) / (lead.gap || 1), az = (kz - lead.c.d.z) / (lead.gap || 1);
    for (const q of list) q.fore = (q.c.d.x - kx) * ax + (q.c.d.z - kz) * az;
    const { stop, round } = assign(list, C.level, C.allows('intercept') && !C.scripted && !C.shaken);
    const take = (c: Car, role: Job['role'], slot: number) => {
      if (!C.claim(c, NAME, RANK)) return;
      C.release(c); c.cutting = false; c.pulling = false; c.repath = 0;
      this.jobs.set(c, { role, slot, t: 0, still: 0, halt: false, aim: [kx, kz], way: null, tries: 0, think: 0 });
    };
    stop.forEach((c, i) => take(c, 'stop', i));
    if (round) take(round, 'wait', 0);
  }

  private free(c: Car) { this.jobs.delete(c); this.C.free(c, NAME); c.repath = 0; }

  private out(c: Car) {
    const h = this.h;
    this.free(c);
    c.d.steer = 0;
    h.park(c);
    let i = 0;
    for (const o of this.cops) if (o.car === c && o.age < 0.1) { o.wait = Math.min(o.wait, BAIL.wait[Math.min(i++, 1)]); o.repath = 0; }
    this.tally.stops++;
  }

  private think() {
    const h = this.h, C = this.C, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (sp > 2.5) {
      const x = this.dir[0] * 0.6 + (vx / sp) * 0.4, z = this.dir[1] * 0.6 + (vz / sp) * 0.4, l = Math.hypot(x, z) || 1;
      this.dir = [x / l, z / l];
    }
    const shaken = C.shaken || C.tac.footwork.off >= 0;
    for (const [c, j] of this.jobs) {
      if (!this.cars.includes(c) || c.mode !== 'chase' || C.holder(c) !== NAME || c.v.kinematic === false) { this.free(c); continue; }
      if (j.role === 'stop') { if (j.t > BAIL.last || (h.cops.length >= h.q.cops && !j.halt)) this.free(c); continue; }
      if (shaken || j.t > FLANK.last) { this.free(c); continue; }
      const [kx, kz] = h.known;
      if (j.role === 'wait') {
        if (this.t > FLANK.patience) { this.free(c); continue; }
        if (this.t >= FLANK.read && sp > 2.5) this.send(c, j, sp);
        continue;
      }
      const g = this.gap(c.d.x, c.d.z);
      if (j.halt) continue;
      if (g < FLANK.meet && j.t > 2 && h.obs.clear(c.d.x, c.d.z, kx, kz)) { j.halt = true; this.tally.met++; continue; }
      const ox = j.aim[0] - kx, oz = j.aim[1] - kz, d = Math.hypot(ox, oz) || 1;
      if ((j.think -= 0.2) <= 0 && sp > 2.5 && (ox * this.dir[0] + oz * this.dir[1]) / d < 0.3) {
        j.think = 3;
        if (j.tries >= FLANK.tries) { if (g < 70) j.halt = true; else this.free(c); } else this.send(c, j, sp);
      }
    }
    if (!this.jobs.size && !this.line) this.phase = 'none';
  }

  private send(c: Car, j: Job, sp: number) {
    const h = this.h, d = c.d;
    j.tries++; this.budget--;
    const m = meeting(h.roads, h.obs, [d.x, d.z], d.speed > 3 ? yawForward(d.yaw) : undefined, h.known, this.dir, sp);
    if (!m) { this.free(c); return; }
    const first = j.role === 'wait';
    d.recover();
    d.setPath(smooth([[d.x, d.z], ...m.way], 8));
    if (!d.path) { this.free(c); return; }
    j.role = 'round'; j.aim = m.at; j.way = d.path; j.think = 4; j.still = 0; c.goal = m.at;
    if (first) {
      this.tally.rounds++;
      this.say(ROUND, c, 2.5);
      this.moment('cutoff', m.at, 'Cruiser circling ahead');
    }
  }

  steer(c0: Cruiser, dt: number) {
    if (!this.jobs.size) return false;
    const c = c0 as Car, j = this.jobs.get(c);
    if (!j || c.mode !== 'chase') return false;
    if (j.role === 'wait') { c.d.halt(dt, 6); return true; }
    const h = this.h, d = c.d, [kx, kz] = h.known, g = this.gap(d.x, d.z), r = RESPONSE[this.C.level];
    j.t += dt;
    if (d.shoved) return false;
    if (j.halt) {
      d.halt(dt, BAIL.brake);
      if (Math.abs(d.speed) < BAIL.exit) this.out(c);
      return true;
    }
    j.still = Math.abs(d.speed) < 1.5 ? j.still + dt : 0;
    if (j.role === 'round') {
      if (d.path !== j.way) { this.free(c); return false; }
      const goal = h.roadGoal(c, r.speed * 1.15, 1);
      goal.accel = Math.max(r.accel, 7); goal.grip = Math.max(r.grip, 10);
      const bodies = h.bodies(c, true).map((b) => (b.stop ? { ...b, stop: false, gap: 3 } : b.peer ? { ...b, peer: false } : b));
      d.update(dt, goal, bodies);
      if (d.arrived || d.remaining < 4) { j.halt = true; this.tally.met++; }
      else if (j.still > 2.5 || d.stuck > 3) { if (g < 80) j.halt = true; else this.free(c); }
      return true;
    }
    const moved = dist(kx, kz, j.aim[0], j.aim[1]);
    if (this.budget > 0 && c.repath <= 0 && (!j.way || d.path !== j.way || moved > 8)) {
      this.budget--; c.repath = 0.8; j.aim = [kx, kz]; c.goal = [kx, kz];
      if (!h.routeTo(c, kx, kz, r.daring >= 0.6 && g < 80)) { this.free(c); return false; }
      j.way = d.path;
    }
    const path = d.path;
    if (!path) { d.halt(dt); return true; }
    const pr = path.project(kx, kz, d.s, d.remaining + 1), short = BAIL.short + j.slot * BAIL.spacing;
    const stopShort = Math.max(0, path.len - pr.s + short - pr.d * 0.5), left = d.remaining - stopShort;
    const [fx, fz] = yawForward(d.yaw), fore = (kx - d.x) * fx + (kz - d.z) * fz;
    const best = Math.hypot(pr.d, Math.min(short, Math.max(0, pr.s - d.s)));
    const gain = fore < 0 && g < BAIL.walk ? 0 : g - best - Math.max(0, pr.s - d.s - g) * 0.5;
    if (pullUp({ gap: g, speed: d.speed, left, gain, still: j.t > 0.6 ? j.still : 0, clear: gain < 8 && g < BAIL.walk + 10 && h.obs.clear(d.x, d.z, kx, kz), slot: j.slot })) { j.halt = true; d.halt(dt, BAIL.brake); return true; }
    const goal = h.roadGoal(c, d.offroad && !d.onRoad ? 11 : r.speed * 1.2, stopShort);
    goal.accel = Math.max(r.accel, 7); goal.grip = Math.max(r.grip, 10);
    goal.pace = left > 6 ? 6 : 0;
    if (j.slot % 2 && (goal.right ?? 0) - (goal.left ?? 0) > 4 && left < 30) goal.lane = clamp((goal.lane ?? 0) - 3, goal.left!, goal.right!);
    d.update(dt, goal, h.bodies(c, true));
    return true;
  }


  private board() {
    this.phase = 'board'; this.t = 0; this.beat = 0.4; this.aboard.begin(this.cops);
    this.tally.boards++;
    this.moment('boarded', this.h.known, 'Suspect took a car');
  }

  private usable(c: Car | null): c is Car { return !!c && c.mode === 'parked' && c.v.health > 0 && c.v.driver !== 'player' && this.cars.includes(c); }

  private muster(dt: number) {
    const C = this.C, h = this.h, [kx, kz] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    if (this.t > BOARD.last && !this.going.size && !this.calling.size && !this.off.size) { this.end(); return; }
    for (const [c, t] of this.going) {
      if (!this.cops.includes(c) || c.state !== 'return') { this.going.delete(c); continue; }
      this.going.set(c, t + dt);
      if (t > BOARD.trek && c.car && dist(c.position.x, c.position.z, c.car.d.x, c.car.d.z) > 8) { this.going.delete(c); this.strand(c); }
    }
    let need: Cop | null = null;
    if (this.t < BOARD.last) for (const c of this.cops) {
      if (c.state !== 'chase' || c.car?.mode === 'block' || this.calling.has(c) || C.busy(c) || C.tac.feet.busy(c)) continue;
      const by = C.holder(c);
      if (by && by !== NAME) continue;
      const dx = kx - c.position.x, dz = kz - c.position.z, g = Math.hypot(dx, dz);
      if (g > BOARD.scope || !outpaced(g, sp, (vx * dx + vz * dz) / (g || 1), this.t)) continue;
      if (c.car && this.aboard.later(c, sp, (vx * dx + vz * dz) / (g || 1))) continue;
      let home = this.usable(c.car) && dist(c.position.x, c.position.z, c.car.d.x, c.car.d.z) < BOARD.home ? c.car : null;
      if (!c.car) home = this.spare(c);
      if (home) {
        c.car = home; c.state = 'return'; c.path = null; c.repath = 0; c.wait = 0; c.stuck = 0; c.barred = false;
        this.going.set(c, 0); this.tally.home++;
        if (!this.ready.has(home)) { this.ready.set(home, 0); this.aboard.hold(home); }
        this.say(HOME, c, 1.5);
      } else if (c.wait <= 0 || g > 35) { this.strand(c); need = c; }
    }
    for (const [c, t] of this.calling) {
      if (!this.cops.includes(c) || c.state !== 'chase') { this.calling.delete(c); continue; }
      c.stuck = 0;
      const g = this.gap(c.position.x, c.position.z);
      if (g < BOARD.rejoin && sp < 3) { this.calling.delete(c); this.unhold(c); continue; }
      this.calling.set(c, t + dt);
      if (t + dt < BOARD.call) { need ??= c; continue; }
      if (c.sees && t < BOARD.call + 4 && !this.cars.some((o) => o.sees)) continue;
      this.calling.delete(c); c.wait = 0;
      c.state = 'patrol'; c.path = null; c.repath = 0; c.timer = 0.5;
      this.off.add(c);
    }
    for (const c of this.off) {
      if (!this.cops.includes(c) || c.state !== 'patrol') { this.off.delete(c); continue; }
      if (sp < 3 && this.gap(c.position.x, c.position.z) < BOARD.rejoin) { this.off.delete(c); this.chase(c); }
    }
    for (const [c, had] of this.ready) {
      if (!this.usable(c)) { this.ready.delete(c); this.aboard.free(c); continue; }
      const crew = this.cops.filter((o) => o.car === c);
      if (crew.some((o) => this.going.has(o))) c.idle = Math.min(c.idle, 5);
      if (c.crew <= 0 || crew.some((o) => o.state === 'chase' || o.state === 'search')) continue;
      const t = had + dt;
      this.ready.set(c, t);
      const coming = crew.filter((o) => o.state === 'return'), close = coming.some((o) => dist(o.position.x, o.position.z, c.d.x, c.d.z) < 8);
      if (coming.length && t < (close ? BOARD.partner + 2 : BOARD.partner)) continue;
      for (const o of crew) { o.car = null; if (o.state === 'return') { this.going.delete(o); this.chase(o); this.strand(o); } }
      this.ready.delete(c); this.aboard.free(c);
      c.mode = h.wanted.searching ? 'search' : 'chase'; c.repath = 0; c.idle = 0; c.goal = h.known; c.pulling = false;
      c.d.setPath([]); c.d.recover();
      this.tally.rolled++;
    }
    if (need && !this.called && this.t > 1) this.backup();
  }

  private strand(c: Cop) {
    c.car = null; c.state = 'chase'; c.path = null; c.barred = false; c.wait = 0.3; c.stuck = 0;
    this.calling.set(c, 0); this.tally.calls++;
    this.say(CALL, c, 1.5);
  }

  private spare(c: Cop) {
    for (const k of this.cars) if (this.usable(k) && !k.crew && dist(c.position.x, c.position.z, k.d.x, k.d.z) < 30 && !this.cops.some((o) => o.car === k)) return k;
    return null;
  }

  private backup() {
    const C = this.C, h = this.h, w = h.wanted, L = C.level;
    if (w.searching || C.scripted || C.shaken || w.fatigue > 0.7 || !h.seen) return;
    const pack = this.cars.filter((c) => c.v.health > 0 && c.mode === 'chase');
    if (pack.some((c) => this.gap(c.d.x, c.d.z) < BOARD.covered)) return;
    this.called = true;
    h.spawnT = Math.min(h.spawnT, 0);
    const active = this.cars.filter((c) => c.v.health > 0 && (c.mode === 'chase' || c.mode === 'search' || c.mode === 'parked'));
    const cap = Math.min(RESPONSE[L].cars, h.q.cars);
    if (active.length >= cap) {
      const idle = active.find((c) => c.mode === 'parked' && !c.crew && !this.cops.some((o) => o.car === c) && this.gap(c.d.x, c.d.z) > 60 && !h.inView(c.d.x, c.d.z));
      if (idle) h.dropCar(idle, true);
      else if (L < 3 || active.length > cap || active.length >= h.q.cars) return;
    }
    const c = h.spawnCar?.(100, 170, 'chase', L >= 2) ?? this.summon();
    if (c) { this.tally.sent++; h.spawnT = 3; this.moment('backup', [c.d.x, c.d.z], 'Units called in'); }
  }

  private summon(): Car | null {
    const h = this.h, [kx, kz] = h.known, s = h.roads.snap(kx, kz, 60, (e) => isStreet(e.road));
    if (!s) return null;
    for (const [f, len] of [[true, 130], [false, 130], [true, 170], [false, 170]] as [boolean, number][]) {
      const q = h.roads.ahead(s, f, len, true);
      if (!q || dist(q.x, q.z, kx, kz) < 90 || h.inView(q.x, q.z) || !h.obs.inBounds(q.x, q.z, 10) || this.C.ctx.services.vehicles.near(q.x, q.z, 10).length) continue;
      const k = q.fwd ? -1 : 1, dx = q.dx * k, dz = q.dz * k, o = laneOf(q.edge.road);
      const c = h.makeCar(q.x - dz * o, q.z + dx * o, yawFromDir(dx, dz), 'chase') as Car | null;
      if (c) { h.enlist(c); c.d.speed = 12; }
      return c;
    }
    return null;
  }
}

export const make: MakeLayer = (c) => new Bail(c);
