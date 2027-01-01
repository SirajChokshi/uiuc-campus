
import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import { dist, laneOf, Path } from '../../nav.ts';
import { course } from '../../nreact/pace.ts';
import type { ChaseMark, Layer } from '../api.ts';
import { RESPONSE } from '../../wanted.ts';
import type { Car, Cop, Desk } from './common.ts';
import { dropEta, farSide, inbound, kerbs, roundBlock, wayLeft, type Kerb, type Meet } from './plan.ts';
import { DROP, FOIL, minority, ROUND } from './tune.ts';

interface Bet { way: Path; fx: number; fz: number; s: number; off: number; foiled: number; shown: boolean }
interface Run extends Bet { c: Cop; at: XZ; t: number; crew: boolean; mark: ChaseMark }
interface Ride extends Bet { c: Car; k: Kerb; t: number; still: number; mark: ChaseMark }

const ROUND_LINES = ["I'll go round the block and cut {him} off!", 'Keep {him} coming. I am taking the other side!', 'Going round the back. Push {him} my way!', 'I will head {him} off at the next corner!'];
const DROP_LINES = ['Heading up the road to get in front of the runner.', 'We will get ahead of {him} and set up on foot.', 'Cutting round to drop off in front of the suspect.'];
const OUT_LINES = ['We are in position ahead of the runner.', 'Out on foot in front of {him}. Send {him} this way.'];
const FOIL_LINES = ['{She} doubled back! I am on the wrong side.', 'Lost my angle. {She} turned off!', '{She} changed direction. I overshot!'];

export class Intercepts {
  readonly runs: Run[] = [];
  ride: Ride | null = null;
  private D: Desk;
  private x = 0; private z = 0;
  private fx = 0; private fz = -1; private v = 0;
  private steady = 0; private ax = 0; private az = 0;
  private t = 0; private think = 0;
  private nextRound = 3; private nextDrop = DROP.first; private nextCredit = 0;
  private side = 1;
  private warn = ''; private warnT = 0;
  private due = false;

  constructor(D: Desk) { this.D = D; }

  reset() { this.stop(); this.t = this.think = this.steady = this.v = this.nextCredit = 0; this.nextRound = 3; this.nextDrop = DROP.first; }

  stop() {
    for (const r of this.runs.slice()) this.end(r);
    if (this.ride) this.endRide();
    this.steady = this.v = this.warnT = 0; this.due = false;
  }

  has(c: Cop) { return this.runs.length > 0 && this.runs.some((r) => r.c === c); }
  aim(c: Cop): XZ | null { for (const r of this.runs) if (r.c === c) return r.at; return null; }
  private get claimed() { return this.runs.length + (this.ride ? 1 : 0); }
  private room(extra = 0) { return this.claimed < minority(this.D.units() + extra, 3); }

  update(dt: number, press: boolean) {
    const D = this.D, C = D.c, h = D.h, B = C.belief;
    this.t += dt;
    [this.x, this.z] = h.seen ? B.seenAt : h.known;
    const [vx, vz] = h.seen ? B.seenVel : h.knownVel, sp = Math.hypot(vx, vz);
    if (sp > 2.5) {
      const ux = vx / sp, uz = vz / sp;
      if (this.v < 1) { this.fx = this.ax = ux; this.fz = this.az = uz; this.v = sp; }
      const k = Math.min(1, dt * 3), nx = this.fx + (ux - this.fx) * k, nz = this.fz + (uz - this.fz) * k, l = Math.hypot(nx, nz) || 1;
      this.fx = nx / l; this.fz = nz / l; this.v += (sp - this.v) * Math.min(1, dt * 2);
      if (this.fx * this.ax + this.fz * this.az < 0.8) { this.ax = this.fx; this.az = this.fz; this.steady = 0; } else this.steady += dt;
    } else { this.v -= this.v * Math.min(1, dt * 2); this.steady = 0; }

    for (const r of this.runs) { r.t += dt; C.marks.push(r.mark); }
    if (this.ride) { this.ride.t += dt; C.marks.push(this.ride.mark); }
    if (this.warnT > 0) { this.warnT -= dt; if (!C.status.warn) C.warn(this.warn); }
    if ((this.think -= dt) > 0) return;
    const step = 0.25;
    this.think = step;
    if (C.layer<Layer & { flanking?: boolean }>('bail')?.flanking) { this.nextDrop = Math.max(this.nextDrop, this.t + DROP.every[C.level]); this.nextRound = Math.max(this.nextRound, this.t + ROUND.every[C.level] / 2); this.due = false; }
    for (const r of this.runs.slice()) this.follow(r, step);
    if (this.ride) this.watchRide(this.ride, step);
    if (!press || !h.seen || this.v < 3.5 || this.steady < ROUND.steady[C.level] || h.wanted.fatigue > 0.6) return;
    const L = C.level;
    if (DROP.every[L] && !this.ride && this.t >= this.nextDrop && this.t < DROP.until[L] && C.allows('intercept') && this.room(1)) this.due = true;
    if (ROUND.every[L] && this.t >= this.nextRound && this.t < ROUND.until[L] && this.runs.filter((r) => !r.crew).length < ROUND.most[L] && C.allows('flank') && this.room(1))
      this.nextRound = this.t + (this.round() ? ROUND.every[L] : 1.5);
  }

  private others(skip?: Cop): XZ[] {
    const out: XZ[] = [];
    for (const o of this.D.cops) if (o !== skip && o.state === 'chase') out.push([o.position.x, o.position.z]);
    return out;
  }
  private fair(m: XZ, skip?: Cop) { return wayLeft(this.D.h.obs, this.x, this.z, this.others(skip), m); }

  private bet(way: Path, s: number): Bet { return { way, fx: this.fx, fz: this.fz, s, off: 0, foiled: -1, shown: false }; }

  private start(c: Cop, way: Path, m: Meet, crew: boolean) {
    const D = this.D;
    if (!D.claim(c)) return false;
    D.c.tac.cordon.lent.add(c);
    this.runs.push({ ...this.bet(way, m.s), c, at: m.at, t: 0, crew, mark: { kind: 'cutoff', at: m.at, label: 'Officer cutting in' } });
    D.lay(c, m.route, m.at);
    return true;
  }

  private end(r: Run) {
    const i = this.runs.indexOf(r);
    if (i >= 0) this.runs.splice(i, 1);
    this.D.free(r.c); this.D.c.tac.cordon.lent.delete(r.c);
    r.c.repath = 0;
  }

  private get pace() { return Math.min(this.D.top, this.D.h.sprint * ROUND.pace); }

  private round() {
    const D = this.D, h = D.h, { x, z } = this;
    const way = course(h.walks, h.obs, x, z, this.fx, this.fz, 96);
    if (way.len < 30) return false;
    let near: Cop | null = null, nd = Infinity;
    const pool: { c: Cop; d: number }[] = [];
    for (const c of D.cops) {
      if (c.state !== 'chase') continue;
      const d = dist(c.position.x, c.position.z, x, z);
      if (d < nd) { nd = d; near = c; }
      if (d > 14 && d < 90 && c.timer <= 0 && D.fit(c, 'chase')) pool.push({ c, d });
    }
    const fore = (c: Cop) => (c.position.x - x) * this.fx + (c.position.z - z) * this.fz;
    pool.sort((a, b) => fore(b.c) - fore(a.c));
    const budget = { n: 2 };
    if (this.room()) for (const { c } of pool) {
      if (c === near) continue;
      const m = roundBlock(h.obs, way, this.v, c.position.x, c.position.z, this.pace, budget);
      if (m && this.fair(m.at, c) && this.start(c, way, m, false)) return this.told(c, m);
      if (budget.n <= 0) break;
    }
    if (this.runs.length || nd < 5 || D.units() < 2 || !this.room(1)) return false;
    this.side = -this.side;
    const m = farSide(h.obs, way, this.v, this.pace, this.side, (a, b) => dist(a, b, x, z) > 28 && D.hidden(a, b), (a, b) => D.clearGround(a, b));
    if (!m || !this.fair(m.at) || !D.room(x, z, 'chase')) return false;
    const q = m.route.at(2), c = h.makeCop(m.from[0], m.from[1], yawFromDir(q.dx, q.dz), 'chase', null) as Cop;
    c.speed = 5;
    D.tally.fresh++;
    D.c.tac.cordon.holdOff(6);
    return this.start(c, way, m, false) && this.told(c, m);
  }

  private told(c: Cop, m: Meet) {
    this.D.tally.round++;
    this.D.say(ROUND_LINES, c);
    this.D.moment('cutoff', m.at, 'An officer is going round the block');
    return true;
  }

  private strayed(b: Bet, dt: number) {
    const pr = b.way.project(this.x, this.z, 0, b.way.len), q = b.way.at(pr.s + 4), m = b.way.at(b.s);
    const l = dist(this.x, this.z, m.x, m.z) || 1, toward = ((m.x - this.x) * this.fx + (m.z - this.z) * this.fz) / l;
    const turned = this.v > 3 && toward < FOIL.turn && this.fx * q.dx + this.fz * q.dz < FOIL.turn && this.fx * b.fx + this.fz * b.fz < FOIL.turn;
    b.off = turned || (pr.d > FOIL.off && toward < 0.7) ? b.off + dt : Math.max(0, b.off - dt);
    return b.off >= FOIL.sure;
  }

  private notice(b: Bet, x: number, z: number) {
    if (b.shown) return;
    const d = dist(x, z, this.x, this.z);
    b.shown = d < FOIL.heard || (d < FOIL.seen && this.D.h.obs.sees(this.x, this.z, x, z));
  }

  private foil(b: Bet, u: Cop | Car) {
    b.foiled = 0;
    this.D.tally.foiled++;
    this.warnT = 0;
    if (!b.shown || this.t < this.nextCredit) return;
    this.nextCredit = this.t + FOIL.rest;
    this.D.c.credit('Shook off the cutoff', FOIL.credit[this.D.c.level]);
    this.D.say(FOIL_LINES, u, 8);
  }

  private follow(r: Run, dt: number) {
    const D = this.D, c = r.c, o = c.position;
    if (!D.cops.includes(c) || c.state !== 'chase' || !D.mine(c) || c.stuck > 2.5 || r.t > 16) return this.end(r);
    const d = dist(o.x, o.z, this.x, this.z);
    if (r.foiled >= 0) { if ((r.foiled += dt) > FOIL.carry || d < 6) this.end(r); return; }
    if (d < ROUND.close) return this.end(r);
    this.notice(r, o.x, o.z);
    if (r.t > 1 && this.strayed(r, dt)) return this.foil(r, c);
    const left = dist(o.x, o.z, r.at[0], r.at[1]);
    const pr = r.way.project(this.x, this.z, 0, r.way.len);
    if (pr.s > r.s + 2 && left > 6) return this.end(r);
    if (left < 5) {
      r.s = (r.s + pr.s) / 2;
      if (r.s - pr.s < 6) return this.end(r);
      const q = r.way.at(r.s);
      r.at = [q.x, q.z]; c.repath = 0;
    }
    if (d < 40 && D.h.obs.sees(this.x, this.z, o.x, o.z)) {
      const lat = -(o.x - this.x) * this.fz + (o.z - this.z) * this.fx, al = (o.x - this.x) * this.fx + (o.z - this.z) * this.fz;
      if (al > 0) {
        this.warn = Math.abs(lat) > al * 0.6 ? `Officer cutting in on your ${lat > 0 ? 'right' : 'left'}! Change course` : 'Officer ahead! Change course';
        this.warnT = 0.6;
        D.c.teach('cordon-round', 'They are getting ahead of you. Change direction to leave them stranded', 3.5);
      }
    }
  }


  dispatch() {
    if (!this.due || this.ride) return;
    this.due = false;
    const C = this.D.c;
    if (!this.D.h.seen || C.idle || this.v < 3.5) return;
    this.nextDrop = this.t + (this.send() ? DROP.every[C.level] : 2.5);
  }

  private send() {
    const D = this.D, h = D.h, L = D.c.level, { x, z } = this;
    if (D.cops.length >= h.q.cops && !D.cops.some((o) => !o.car && dist(o.position.x, o.position.z, x, z) > 66)) return false;
    const way = course(h.walks, h.obs, x, z, this.fx, this.fz, 112);
    const spots = kerbs(h.roads, h.obs, way, this.v).filter((k) => !D.cars.some((o) => dist(o.d.x, o.d.z, k.at[0], k.at[1]) < 25));
    if (!spots.length) return false;
    const fits = (drive: number, k: Kerb) => dropEta(drive, k, this.pace) <= k.s / this.v;

    if (this.room()) {
      let tries = 0;
      for (const k of spots) for (const c of D.cars) {
        if (tries >= 2) break;
        const d = dist(c.d.x, c.d.z, k.at[0], k.at[1]);
        if (!D.roadworthy(c, 'chase') || !fits(d, k) || dist(c.d.x, c.d.z, x, z) < 25) continue;
        tries++;
        const a = h.roads.snap(c.d.x, c.d.z, 25);
        const pts = a ? h.roads.route(a, k.snap, { heading: c.d.speed > 3 ? yawForward(c.d.yaw) : undefined }) : [];
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
        if (len > 0 && fits(len, k) && this.fair(k.meet) && this.go(c, way, k)) return true;
      }
    }

    const active = D.cars.filter((c) => c.v.health > 0 && (c.mode === 'chase' || c.mode === 'parked')).length;
    const cap = Math.min([0, 1, 2, 3, 3, 4][L], h.q.cars);
    const spare = active < cap ? null : D.cars.find((c) => c.mode === 'parked' && dist(c.d.x, c.d.z, x, z) > 90 && !h.inView(c.d.x, c.d.z) && !D.c.holder(c));
    if ((active >= cap && !spare) || D.units() < 2 || !this.room(1)) return false;
    const V = D.c.ctx.services.vehicles;
    for (const k of spots.slice(0, 2)) {
      if (!this.fair(k.meet)) continue;
      const e = inbound(h.roads, k, [x, z], (a, b) => h.obs.inBounds(a, b, 10) && !h.inView(a, b) && !h.inView(a + 3, b) && !h.inView(a - 3, b) && !V.near(a, b, 12).length);
      if (!e || !fits(e.len, k)) continue;
      const off = laneOf(e.snap.edge.road), c = h.makeCar(e.snap.x - e.dz * off, e.snap.z + e.dx * off, yawFromDir(e.dx, e.dz), 'chase') as Car | null;
      if (!c) return false;
      h.enlist(c); c.d.speed = 14; c.road = e.snap.edge.road; c.lane = off;
      if (!this.go(c, way, k)) { h.dropCar(c, true); return false; }
      if (spare) h.dropCar(spare, true);
      return true;
    }
    return false;
  }

  private go(c: Car, way: Path, k: Kerb) {
    const D = this.D;
    if (!D.claim(c)) return false;
    if (!D.h.routeTo(c, k.at[0], k.at[1], false) || !c.d.path || c.d.offroad) { D.free(c); c.repath = 0; return false; }
    c.goal = [k.at[0], k.at[1]]; c.cutting = false;
    this.ride = { ...this.bet(way, k.s), c, k, t: 0, still: 0, mark: { kind: 'cutoff', at: k.at, label: 'Cruiser cutting ahead' } };
    D.tally.drops++;
    D.say(DROP_LINES, c);
    D.moment('cutoff', k.at, 'A cruiser is racing ahead');
    return true;
  }

  private endRide() {
    const r = this.ride!;
    this.ride = null;
    this.D.free(r.c); r.c.repath = 0;
  }

  private watchRide(r: Ride, dt: number) {
    const c = r.c;
    if (!this.D.cars.includes(c) || c.mode !== 'chase' || !this.D.mine(c) || r.t > DROP.patience || c.d.stuck > 3) return this.endRide();
    if (r.foiled >= 0) { if ((r.foiled += dt) > FOIL.carry) this.endRide(); return; }
    this.notice(r, c.d.x, c.d.z);
    if (r.t > 1.5 && this.strayed(r, dt)) { this.foil(r, c); return; }
    if (r.way.project(this.x, this.z, 0, r.way.len).s > r.s - 8) this.endRide();
  }

  steer(c: Car, dt: number) {
    const r = this.ride;
    if (!r || r.c !== c || c.mode !== 'chase') return false;
    const D = this.D, d = c.d, R = RESPONSE[D.c.level];
    const g = D.h.roadGoal(c, R.speed * 1.1, 0);
    g.accel = Math.max(R.accel, 7); g.grip = Math.max(R.grip, 10);
    d.update(dt, g, D.h.bodies(c, true));
    r.still = Math.abs(d.speed) < 1 ? r.still + dt : 0;
    if ((d.arrived && Math.abs(d.speed) < 0.5) || (r.still > 1.2 && d.remaining < 20)) this.unload(r);
    return true;
  }

  private unload(r: Ride) {
    const D = this.D, c = r.c;
    this.endRide();
    if (D.cops.length >= D.h.q.cops) D.room(this.x, this.z, 'chase');
    D.h.park(c);
    D.tally.dropped++;
    D.say(OUT_LINES, c, 4);
    D.moment('dropoff', r.k.at, 'Officers dropped off ahead');
    D.c.tac.cordon.holdOff(6);
    const A = D.c.ctx.services.audio;
    if (A?.has('siren_chirp')) A.play('siren_chirp', { at: c.v.position, volume: 0.6 });
    if (r.foiled >= 0) return;
    const o = D.cops.find((q) => q.car === c && q.state === 'chase');
    if (!o || !this.room()) return;
    const pr = r.way.project(this.x, this.z, 0, r.way.len), s = Math.min(r.way.len, Math.max(pr.s + 12, (pr.s + r.s) / 2 + 6));
    const q = r.way.at(s), pts = D.h.obs.findPath(o.position.x, o.position.z, q.x, q.z, 0.4, 2, 1200);
    if (pts.length < 2) return;
    this.start(o, r.way, { at: [q.x, q.z], s, route: new Path(pts) }, true);
  }
}
