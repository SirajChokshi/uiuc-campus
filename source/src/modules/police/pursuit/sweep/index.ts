import type { Road, XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { Anim } from '../../../characters/api.ts';
import { headingOf, type Heading, type Plan as Comb } from '../../bugenter/comb.ts';
import { Manhunt } from '../../bugenter/manhunt.ts';
import type { Runner } from '../../footcops/steps.ts';
import { clamp, dist, isPatrolRoad, isStreet, Path, smooth, type Edge } from '../../nav.ts';
import { partyOf } from '../../people-search/party.ts';
import { expected, Field } from '../../people-search/ways.ts';
import { forsake, unbunch } from '../../people-searchwide/legs.ts';
import { roam } from '../../people-searchwide/roam.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { shortStreet } from '../../tactics/radio.ts';
import { RESPONSE } from '../../wanted.ts';
import type { Chase, Layer, Lead, MakeLayer, Unit } from '../api.ts';
import { indexCover, survey, type Map2 } from './cover.ts';
import { advance, footLeads, roadLeads, type Guess } from './leads.ts';
import { isHide, Plan, type Kind, type Patch } from './plan.ts';
import { choose, type Drive, type Want } from './route.ts';
import { Shape } from './shape.ts';
import { SWEEP } from './tune.ts';

export { SWEEP };

const NAME = 'sweep';
type Car = Cruiser & { crew: number; goal: XZ; road: Road | null; check: number; fix: number };
type Cop = Runner & { fresh: boolean };

interface Job { sector: number; lead: number; covers: Patch[]; goal: XZ | null }
interface CarJob extends Job { jams: number; still: number; over: Patch[]; path: Path | null; drive: Drive | null; wait: number; look: number; lanes: boolean; pace: number; drop: Patch | null; joining: boolean; fails: number; roams?: boolean }
interface FootJob extends Job { to: Patch | null; look: XZ; legs: number; here: boolean; t: number; since: number }

const SAYS: Partial<Record<Kind, string>> = { alley: 'Checking the alley on foot', lot: 'Checking this lot on foot', behind: 'Going round the back on foot', nook: 'Checking between the buildings' };

export class Search implements Layer {
  readonly name = NAME;
  plan: Plan | null = null;
  shape: Shape | null = null;
  readonly cars = new Map<Car, CarJob>();
  readonly cops = new Map<Cop, FootJob>();
  private c: Chase;
  private rnd: () => number;
  private cover: Map2 | null = null;
  private work: Generator<void> | null = null;
  private own: Guess[] = [];
  private given = false;
  private known: XZ = [0, 0];
  private tipped: XZ | null = null;
  private tipOpen = false;
  private answered = true;
  private dealt = false;
  private hunt: Manhunt;
  private wasDriving: boolean | null = null;
  private noted = false;
  private bare = false;
  private speed = 0;
  private dark0 = 0;
  private beat = 0;
  private reweigh = 0;
  private budget = 0;
  private crews = 0;
  private spoke = -99;
  private taken = new Set<number>();
  private drops = new Map<Car, Patch>();

  constructor(c: Chase) {
    this.c = c;
    this.rnd = c.ctx.rng('police-sweep');
    const mine = () => !!this.plan || this.ready();
    this.hunt = Manhunt.of(c.ctx, c.h);
    const party = partyOf(c.tac);
    if (party) party.yields = mine;
    const S = c.tac.sweep;
    if (S) {
      const pace = S.pace.bind(S), arrive = S.arrive.bind(S), pose = S.pose.bind(S);
      S.pace = (o, left, usual) => { const j = this.job(o); return j?.to ? this.pace(j, left) : pace(o, left, usual); };
      S.arrive = (o, x, z) => { const j = this.job(o); return j?.to ? this.arrive(o as Cop, j, x, z) : arrive(o, x, z); };
      S.pose = (o, x, z, dt) => { const j = this.job(o); return j ? this.pose(j, x, z, dt) : pose(o, x, z, dt); };
    }
    c.ctx.events.on('police:moment', (e) => { if (e.kind === 'tip' && this.plan) this.tipped = e.at; });
  }

  private ready() {
    const c = this.c, h = c.h, w = h.wanted;
    if (!this.noted && w.level > 0) this.note();
    return w.level > 0 && w.searching && !this.bare && !h.indoors && !c.idle && !c.scripted && !c.opts.search && this.wasDriving !== null;
  }

  private note() {
    this.noted = true;
    this.wasDriving = this.c.car ? true : this.c.ctx.services.player.mode === 'foot' ? false : null;
  }

  reset() { this.end(); this.wasDriving = null; this.noted = this.bare = false; }
  found() { this.end(); }

  private end() {
    for (const u of this.cars.keys()) this.c.free(u, NAME);
    for (const u of this.cops.keys()) this.c.free(u, NAME);
    this.cars.clear(); this.cops.clear(); this.taken.clear(); this.drops.clear();
    if (this.shape && this.c.zone === this.shape.zone) this.c.zone = null;
    if (this.hunt.shared) { this.hunt.shared = null; this.hunt.reset(); }
    this.plan = this.shape = this.work = null; this.own = []; this.tipped = null; this.crews = 0;
  }

  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted;
    if (h.seen || !this.noted) this.note();
    if (!w.searching) { this.bare = false; if (this.plan) this.end(); else if (!this.cover) this.map(); return; }
    if (!this.ready()) { if (this.plan) this.end(); return; }
    this.budget = 1;
    if (!this.plan) { this.begin(false); return; }
    const P = this.plan;
    if (this.tipped || dist(h.known[0], h.known[1], this.known[0], this.known[1]) > 20) { this.begin(true); return; }
    P.t += dt;
    if (this.work) for (let i = 0; i < 3; i++) if (this.work.next().done) { this.work = null; break; }
    this.sendOff();
    if ((this.beat -= dt) > 0) return;
    this.beat = SWEEP.think;
    this.think(SWEEP.think);
  }

  private begin(tip: boolean) {
    const c = this.c, h = c.h, B = c.belief, L = c.level, R = RESPONSE[L], driving = !!this.wasDriving;
    this.end();
    this.known = [h.known[0], h.known[1]];
    let [x, z] = h.known, [vx, vz] = h.knownVel;
    this.dark0 = tip ? 0 : Math.min(B.dark, 6);
    if (!tip && !driving && !c.shaken && B.seenTime > 0 && dist(B.seenAt[0], B.seenAt[1], x, z) < 45) {
      [x, z] = B.seenAt;
      if (Math.hypot(B.seenVel[0], B.seenVel[1]) > 1.2) [vx, vz] = B.seenVel;
    }
    const sp = (this.speed = Math.hypot(vx, vz)), dir: XZ = sp > (driving ? 3 : 1.2) ? [vx / sp, vz / sp] : [0, 0];
    const trust = c.shaken ? SWEEP.trust.shaken : L <= 2 ? SWEEP.trust.minor : SWEEP.trust.lost;
    const crew = this.walkers(), fleet = this.fleet();
    let from: XZ | null = null;
    const pts: XZ[] = [...crew.map((o): XZ => [o.position.x, o.position.z]), ...fleet.map((o): XZ => [o.d.x, o.d.z])];
    if (pts.length) { from = [pts.reduce((s, q) => s + q[0], 0) / pts.length, pts.reduce((s, q) => s + q[1], 0) / pts.length]; if (dist(from[0], from[1], x, z) < 6) from = null; }

    let field: Field | null = null, radius = R.radius * (tip ? 0.8 : 1);
    if (!driving) {
      if (!h.obs.free(x, z, 0.4, false)) [x, z] = h.obs.nearestFree(x, z, 0.5, 8);
      const len = expected(L, sp);
      radius = len * 1.2;
      field = new Field(h.obs, x, z, Math.min(95, len * 1.8));
      this.own = footLeads(field, h.walks, h.roads, dir, trust, len, from);
    } else this.own = roadLeads(h.roads, [x, z], dir, trust, radius * 1.5);
    const P = (this.plan = new Plan({ roads: h.roads, obs: h.obs, walks: h.walks, at: [x, z], dir, radius, driving, level: L, field, rnd: this.rnd }));
    if (P.patches.length < 8 || (driving && !P.from)) { this.end(); this.bare = true; return; }
    this.tipOpen = tip;
    this.answered = !tip || [...h.cars, ...h.cops].some((u) => { const by = c.holder(u); return by === 'tips' || by === 'swap'; });
    this.reweigh = 1.5;
    this.leads();
    if (!tip) P.leaveGap(from);
    P.divide(clamp(Math.max(crew.length, fleet.length, 2), 2, 6));
    const shape = (this.shape = new Shape(P, R.radius));
    P.onClear = (q, a, b) => shape.swept(q, a, b);
    c.zone = shape.zone;
    this.work = survey(P, this.map());
    this.beat = 0.1;
    this.muster();
    this.sendOff();
    this.dealt = false;
    if (driving) { this.hunt.reset(); this.hunt.shared = { bias: (u, e) => this.bias(u, e), dealt: (u, k) => this.combed(u, k), has: (u) => this.cars.has(u as unknown as Car) }; }
    c.ctx.events.emit('police:moment', { kind: 'sweep', at: P.at, text: tip ? 'Search moved' : 'Police split up to search' });
  }

  private map(): Map2 {
    if (this.cover) return this.cover;
    const ctx = this.c.ctx, d = ctx.data;
    return (this.cover = { ...indexCover(d?.areas ?? [], d?.roads ?? [], isPatrolRoad), buildings: (x, z, r) => ctx.geo?.buildingsNear?.(x, z, r) ?? [] });
  }

  private leads() {
    const P = this.plan!, near = P.driving ? 150 : 60;
    const given = this.c.belief.leads.filter((l: Lead) => l.path?.length && l.weight > 0 && l.at && dist(l.path[0][0], l.path[0][1], P.at[0], P.at[1]) < (this.tipOpen ? near * 0.5 : near));
    if ((given.length > 0) !== this.given) { this.taken.clear(); for (const j of [...this.cars.values(), ...this.cops.values()]) j.lead = -1; }
    this.given = given.length > 0;
    if (this.given) { P.follow(given); return; }
    const pace = P.driving ? clamp(this.speed * 0.7, 8, 18) : clamp(this.speed * 0.8, 3.5, 6.5);
    advance(this.own, (P.driving ? 30 : 10) + (this.dark0 + P.t) * pace);
    P.follow(this.own.map((g) => g.lead));
  }

  private job(o: object) { return this.cops.size && this.c.holder(o as Cop) === NAME ? this.cops.get(o as Cop) : undefined; }
  private mine(u: Unit) { const by = this.c.holder(u); return !by || by === NAME; }
  private fleet() { return (this.c.h.cars as Car[]).filter((o) => o.mode === 'search' && o.v.health > 0 && this.mine(o) && !this.c.busy(o)); }
  private walkers() {
    const t = this.c.tac as unknown as { bikes?: { riders: { c: Officer; on: boolean }[] }; feet?: { busy?(o: Officer): boolean } };
    const riders = t.bikes?.riders;
    return (this.c.h.cops as Cop[]).filter((o) => (o.state === 'search' || o.state === 'chase') && this.mine(o) && !this.c.busy(o) && !t.feet?.busy?.(o) && !riders?.some((r) => r.c === o && r.on));
  }

  private muster() {
    const P = this.plan!, fleet = this.fleet(), crew = this.walkers();
    for (const [o, j] of this.cars) if (!fleet.includes(o)) { this.drop(o, j); this.cars.delete(o); }
    for (const [o, j] of this.cops) if (!crew.includes(o)) { this.drop(o, j); this.cops.delete(o); }
    const gap = (o: { x: number; z: number }) => dist(o.x, o.z, P.at[0], P.at[1]);
    const ahead = (o: Car) => (o.d.x - P.at[0]) * P.dir[0] + (o.d.z - P.at[1]) * P.dir[1] - gap(o.d);
    const newCars = fleet.filter((o) => !this.cars.has(o)).sort((a, b) => ahead(b) - ahead(a));
    const newCops = crew.filter((o) => !this.cops.has(o)).sort((a, b) => gap(a.position) - gap(b.position));
    if (newCops.length > 2 && !this.cops.size) {
      const rest = newCops.splice(1);
      for (const L of P.leads.slice(1)) {
        if (!rest.length) break;
        const e = L.path[L.path.length - 1], far = (o: Cop) => dist(o.position.x, o.position.z, e[0], e[1]);
        rest.sort((a, b) => far(a) - far(b)); newCops.push(rest.shift()!);
      }
      newCops.push(...rest);
    }
    for (const o of newCops) {
      if (!this.c.claim(o, NAME, 0)) continue;
      const home = o.car as unknown as Car | null, first = home ? this.drops.get(home) ?? null : null;
      if (home && first) this.drops.delete(home);
      const lead = first || (P.driving && home) ? -1 : this.nextLead(crew.length > 2 && this.cops.size >= crew.length - Math.max(1, crew.length >> 2));
      const sector = first && first.sector >= 0 ? first.sector : this.seat(o, o.position.x, o.position.z, lead, false);
      const j: FootJob = { sector, lead, covers: [], goal: null, to: null, look: P.at, legs: 0, here: false, t: 0, since: 0 };
      this.cops.set(o, j);
      if (o.state === 'search' && o.path) { o.path = null; o.timer = 0; }
      unbunch(o, j, this.c.h.known);
      if (first && first.cleared < 0) this.hold(j, [first]);
    }
    for (const o of newCars) {
      if (!this.c.claim(o, NAME, 0)) continue;
      const i = this.cars.size, lead = P.driving && (i === 0 || gap(o.d) < P.radius * 0.8) ? this.nextLead(false) : -1;
      const sector = P.driving ? -1 : this.seat(o, o.d.x, o.d.z, lead, true);
      this.cars.set(o, { jams: 0, still: 0, over: [], sector, lead, covers: [], goal: null, path: null, drive: null, wait: 0, look: 0, lanes: false, pace: SWEEP.pace[P.level] + (lead === 0 ? 3 : -(i % 3) * 1.5), drop: null, joining: false, fails: 0 });
    }
  }

  private nextLead(none: boolean) {
    if (none) return -1;
    const i = this.plan!.leads.findIndex((_, k) => !this.taken.has(k));
    if (i >= 0) this.taken.add(i);
    return i;
  }

  private seat(o: object, x: number, z: number, lead: number, car: boolean) {
    const P = this.plan!, key = car ? 'owner' : 'walker', L = P.leads[lead];
    let aim: XZ = [x, z];
    if (L) { const r = new Path(L.path), q = r.at(Math.min(r.len, P.radius * 0.8)); aim = [q.x, q.z]; }
    let best = -1, bc = Infinity;
    P.sectors.forEach((s, i) => {
      if (s[key]) return;
      let cost = dist(aim[0], aim[1], s.mid[0], s.mid[1]);
      if (car && s.road <= 0) cost += 1000;
      if (car ? s.walker : s.owner) cost += P.radius * 0.5;
      if (cost < bc) { bc = cost; best = i; }
    });
    if (best >= 0) P.sectors[best][key] = o;
    return best;
  }

  private hold(j: Job, list: Patch[]) { for (const q of list) { q.by = j; j.covers.push(q); } }
  private let(j: Job) {
    for (const q of j.covers) if (q.by === j) q.by = null;
    j.covers = [];
    const over = (j as CarJob).over;
    if (over) { for (const q of over) if (q.via === j) q.via = null; (j as CarJob).over = []; }
  }
  private drop(o: Unit, j: Job) {
    this.let(j); this.c.free(o, NAME);
    for (const s of this.plan?.sectors ?? []) { if (s.owner === o) s.owner = null; if (s.walker === o) s.walker = null; }
    if (j.lead >= 0) this.taken.delete(j.lead);
  }

  private think(dt: number) {
    const P = this.plan!, R = RESPONSE[P.level], span = R.cooldown * SWEEP.growOver;
    P.frontier = P.radius * (SWEEP.start + (SWEEP.grown - SWEEP.start) * clamp(P.t / span, 0, 1));
    if (P.gapOpen && P.t > R.cooldown * SWEEP.gapFor) P.gapOpen = false;
    if ((this.reweigh -= dt) <= 0) { this.reweigh = 1.5; this.leads(); }
    this.shape!.update(dt);
    this.muster();
    for (const o of this.c.h.cars as Car[]) if ((o.mode === 'search' || o.mode === 'block' || (o.mode === 'parked' && o.crew > 0)) && dist(o.d.x, o.d.z, P.at[0], P.at[1]) < P.reach + 40) {
      const [fx, fz] = yawForward(o.d.yaw); P.sweepFrom(o.d.x, o.d.z, fx, fz, true);
    }
    for (const o of this.c.h.cops) if (o.state === 'search' || o.state === 'hold') { const [fx, fz] = yawForward(o.yaw); P.sweepFrom(o.position.x, o.position.z, fx, fz, false); }
    for (const [o, j] of this.cops) {
      if (!j.to || j.here) continue;
      const late = P.t - j.since > 22 || o.stuck > 3;
      if (late || (j.to.cleared >= 0 && j.legs > 1 && dist(o.position.x, o.position.z, j.to.x, j.to.z) > 14)) {
        if (late) j.to.skip = true;
        this.let(j); j.to = null; o.path = null; o.timer = 0;
      }
    }
    if (!this.work) this.deploy();
  }


  private deploy() {
    const P = this.plan!, h = this.c.h, most = (P.driving ? SWEEP.crewsCar : SWEEP.crewsFoot)[P.level];
    if (this.crews >= most || h.cops.length >= h.q.cops) return;
    if (P.driving && (this.cars.size < 3 || P.t < 6 || this.c.shaken)) return;
    for (const [o, j] of this.cars) {
      if (o.crew <= 0 || j.drop || (P.driving && j.lead === 0) || dist(o.d.x, o.d.z, P.at[0], P.at[1]) > P.reach) continue;
      let best: Patch | null = null, bs = 0;
      for (const q of P.patches) {
        if (q.e || !P.open(q) || (P.driving && !isHide(q.kind))) continue;
        const k = (q.kerb ??= P.kerbFor(q.x, q.z, P.driving ? 40 : 70));
        if (!k) continue;
        const off = dist(q.x, q.z, k.x, k.z), go = dist(o.d.x, o.d.z, k.x, k.z);
        if (off < (P.driving ? 12 : 15) || off > (P.driving ? 35 : 60) || go > (P.driving ? 120 : 220)) continue;
        if (P.driving) {
          if (!o.d.path || j.over.indexOf(k) < 0) continue;
          const on = o.d.path.project(k.x, k.z, o.d.s, 200);
          if (on.d > 8 || on.s < o.d.s + 25) continue;
        }
        let sc = P.worth(q) * (isHide(q.kind) ? 1.5 : 1) - go / 150;
        if (q.sector === j.sector) sc += 0.4;
        for (const m of this.cops.values()) if (m.goal && dist(m.goal[0], m.goal[1], q.x, q.z) < 25) sc -= 1.5;
        if (sc > bs) { bs = sc; best = q; }
      }
      if (!best || bs < (P.driving ? 1.2 : 0.3)) continue;
      const old = o.d.path;
      this.let(j); j.drop = best; j.path = null; j.wait = 0; this.hold(j, [best]);
      if (P.driving && old) {
        const k = best.kerb!, end = old.project(k.x, k.z, o.d.s, 200).s, a = old.at(o.d.s), b = old.at(end);
        this.lay(o, j, [[a.x, a.z], ...old.pts.filter((_, i) => old.cum[i] > o.d.s + 1 && old.cum[i] < end - 1), [b.x, b.z]]);
        j.drive = null;
      }
      this.crews++;
      return;
    }
  }


  steer(u: Cruiser, dt: number) {
    const P = this.plan, o = u as Car, j = this.cars.get(o);
    if (!P || !j || o.mode !== 'search' || this.c.holder(o) !== NAME) return false;
    const d = o.d, h = this.c.h;
    if (!this.dealt) {
      this.dealt = true; this.muster();
      if (!this.answered && (P.driving || !this.cops.size)) this.answer();
      if (!P.driving) for (const [m, k] of this.cars) if (!k.path && this.start(m, k, m.d.speed < 4)) k.wait = 1;
      if (!this.cars.has(o)) return false;
    }
    if (P.driving && !j.drop && j.roams && (!d.path || d.path !== j.path || d.arrived || d.stuck > 3)) { j.roams = false; j.path = null; j.drive = null; this.let(j); }
    if (P.driving && !j.drop && !j.roams) {
      if (!j.path || d.path !== j.path || d.remaining < 30 || d.stuck > 3) { if (j.path) { this.let(j); j.path = null; j.drive = null; } return this.comb(o, j, dt); }
      d.update(dt, h.roadGoal(o, SWEEP.rush[P.level], 2), h.bodies(o));
      return true;
    }
    j.wait -= dt;
    j.still = Math.abs(d.speed) < 1 ? j.still + dt : 0;
    if (!d.path || d.path !== j.path) {
      if (j.wait > 0 && j.fails) return false;
      if (this.budget <= 0) { if (j.fails) return false; if (d.path && d.remaining > 15) d.update(dt, h.roadGoal(o, j.pace, 2), h.bodies(o)); else d.halt(dt, 6); return true; }
      this.budget--; j.wait = 1;
      if (!this.start(o, j, d.speed < 4)) { j.fails++; j.wait = 2; return false; }
      j.fails = 0;
    } else if (d.arrived) {
      if (j.drop) {
        d.halt(dt);
        if (Math.abs(d.speed) < 0.5) this.alight(o, j);
        return true;
      }
      if (j.drive?.dead && (j.look += dt) < 2) { d.halt(dt); return true; }
      if (j.wait <= 0 && this.budget > 0) { this.budget--; j.wait = 1; if (!this.start(o, j, true)) { j.fails++; j.wait = 2; return false; } }
    } else if (j.wait <= 0 && this.budget > 0) {
      if (d.stuck > 3 || j.still > 4) {
        j.still = 0;
        this.budget--; j.wait = 4;
        const q = d.path.at(d.s + 15), jam = h.roads.snap(q.x, q.z, 10);
        if (jam) { P.jams.add(jam.edge); for (const m of P.onEdge.get(jam.edge) ?? []) m.skip = true; }
        if (++j.jams > 2) { j.jams = 0; this.let(j); j.path = null; j.drop = null; j.fails = 1; j.wait = 6; d.setPath([]); o.repath = 0; o.age = 3; return false; }
        if (j.drop) { if (dist(d.x, d.z, j.drop.x, j.drop.z) < 70) { this.alight(o, j); return true; } this.crews--; j.drop = null; }
        if (!this.start(o, j, true)) { j.fails++; return false; }
      } else if (!j.drop && !j.drive?.dead && d.remaining < 30 + Math.max(0, d.speed) * 1.5) {
        this.budget--; j.wait = 1;
        this.extend(o, j);
      }
    }
    const lane = !!o.road && !isStreet(o.road), D = j.drive;
    const far = j.joining || !!j.drop || (this.tipOpen && P.t < 8) || (!!D && dist(d.x, d.z, P.at[0], P.at[1]) > P.radius * 1.6);
    const g = h.roadGoal(o, lane ? SWEEP.lane : far ? SWEEP.rush[P.level] : j.pace, j.drop ? 0 : 2);
    if (lane) g.squeeze = 1;
    d.update(dt, g, h.bodies(o));
    return true;
  }

  private comb(o: Car, j: CarJob, dt: number) {
    const drove = this.hunt.drive(o, dt), net = this.hunt.net, d = o.d;
    if (!net || !drove || !d.path || o.goal[0] !== net.from.x || o.goal[1] !== net.from.z || j.goal === o.goal) return drove;
    if ((j.wait -= dt) > 0 || dist(d.x, d.z, net.from.x, net.from.z) > this.plan!.radius) return drove;
    j.wait = 2;
    const [fx, fz] = yawForward(d.yaw), at = headingOf(this.c.h.roads, d.x, d.z, fx, fz, net.comp);
    const D = at && at.off < 6 ? roam(this.plan!, at, this.want(j).others) : null;
    if (D) { this.let(j); this.take(o, j, D, smooth(D.pts, 8)); j.roams = true; j.wait = 1; j.look = 0; }
    return drove;
  }

  private alight(o: Car, j: CarJob) {
    const q = j.drop!;
    this.drops.set(o, q);
    this.drop(o, j); this.cars.delete(o);
    this.c.h.park(o);
    this.c.ctx.events.emit('police:moment', { kind: 'sweep-foot', at: [q.x, q.z], text: SAYS[q.kind] ?? 'Crew searching on foot' });
    this.say(SAYS[q.kind] ?? "We'll take this on foot", o);
  }

  private say(text: string, u: Unit) {
    const now = this.c.ctx.time;
    if (now - this.spoke < 12 || this.c.h.talkT > 2) return;
    this.spoke = now; this.c.radio(text, u);
  }

  private want(j: CarJob): Want {
    const P = this.plan!, others: XZ[] = [];
    for (const m of this.cars.values()) if (m !== j && m.goal) others.push(m.goal);
    return { who: j, sector: j.sector, lead: j.lead, lanes: j.lanes, others, wrong: 3 - 2 * RESPONSE[P.level].daring };
  }

  private bias(u: object, e: Edge) {
    const P = this.plan, j = this.cars.get(u as Car), list = P?.onEdge.get(e);
    if (!P || !j || !list?.length) return 1;
    let v = 0;
    for (const q of list) {
      let k = 1 + (this.given ? SWEEP.leadPull : 0.4) * q.pull;
      if (this.given && j.lead >= 0 && q.lead === j.lead) k *= 1.8;
      if (j.sector >= 0 && q.sector !== j.sector) k *= SWEEP.outsideCar;
      if (q.gap && P.gapOpen) k *= 0.7;
      else if (q.skip || (q.by && q.by !== j)) k *= 0.3;
      v += k;
    }
    return v / list.length;
  }

  private combed(u: object, k: Comb) {
    const P = this.plan, o = u as Car, j = this.cars.get(o);
    if (!P || !j) return;
    const covers: Patch[] = [], over: Patch[] = [];
    for (const l of k.legs) for (const q of P.onEdge.get(l.e) ?? []) {
      const m = (q.s0 + q.s1) / 2;
      if (m < Math.min(l.s0, l.s1) || m > Math.max(l.s0, l.s1)) continue;
      over.push(q);
      if (P.open(q)) covers.push(q);
    }
    this.let(j);
    this.book(o, j, { over, pts: k.pts, len: k.len, end: k.end, covers, dead: k.dead, lead: 0 });
    j.goal = k.pts[k.pts.length - 1];
    const last = covers[covers.length - 1];
    if (!last || P.t < 3) return;
    if (!isStreet(last.e!.road)) this.say(last.kind === 'lot' ? 'Taking a look through the lot' : 'Checking the back alley', o);
    else { const s = shortStreet(last.e!.road.name); if (s) this.say(`I'll take ${s}`, o); }
  }

  private pick(j: CarJob, at: Heading, turn: boolean, least: number) {
    const P = this.plan!, w = this.want(j), reach = P.driving ? 320 : 220;
    const road = (q: Patch) => !!q.e && (j.lanes || isStreet(q.e.road));
    let D = choose(P, at, w, reach, turn, least);
    if (!D || D.covers.length < 2) {
      const wide = { ...w, sector: -1, lead: -1 };
      P.press(road);
      D = choose(P, at, wide, reach, turn, least) ?? D;
      D ??= choose(P, at, { ...wide, lanes: true }, reach, turn, least);
      if (!D && P.renew(road)) D = choose(P, at, wide, reach, turn, least);
      D ??= choose(P, at, { ...wide, lanes: true }, reach * 1.4, true, least);
    }
    return D;
  }

  private start(o: Car, j: CarJob, turn: boolean) {
    const P = this.plan!, d = o.d, h = this.c.h, g = h.roads, [fx, fz] = yawForward(d.yaw);
    const at = P.from && headingOf(g, d.x, d.z, fx, fz, g.comp(P.from.edge));
    j.look = 0; j.joining = false; j.drive = null;
    if (j.drop) {
      const k = j.drop.kerb!, D = at && at.off < 6 ? choose(P, at, { ...this.want(j), only: k }, 500, true) : null;
      if (dist(d.x, d.z, k.x, k.z) < 15) { d.setPath([[d.x, d.z], [d.x + fx * 3, d.z + fz * 3]]); j.path = d.path; return true; }
      if (D) { this.lay(o, j, smooth(D.pts, 8)); return true; }
      if (h.routeTo(o, k.x, k.z, false) && d.path) { j.path = d.path; j.goal = o.goal = [k.x, k.z]; return true; }
      j.drop = null; this.crews--;
    }
    this.let(j);
    if (!P.from) return false;
    let D: Drive | null = null;
    if (at && at.off < 6) {
      D = this.pick(j, at, turn, 130);
    }
    if (D) {
      this.take(o, j, D, smooth(D.pts, 8));
      return true;
    }
    const to = P.sectors[j.sector]?.mid ?? P.at, k = P.kerbFor(to[0], to[1], 120);
    const [tx, tz] = k ? [k.x, k.z] : [P.from.x, P.from.z];
    const more = at && at.off < 6 && dist(d.x, d.z, tx, tz) < 60 ? roam(P, at, this.want(j).others) : null;
    if (more) { this.take(o, j, more, smooth(more.pts, 8)); return true; }
    if (!h.routeTo(o, tx, tz, false) || !d.path) { j.path = null; return false; }
    j.path = d.path; j.joining = true; j.goal = o.goal = [tx, tz];
    return true;
  }

  private answer() {
    const P = this.plan!, g = this.c.h.roads;
    this.answered = true;
    let k: Patch | null = null, kd = 100;
    P.around(P.at[0], P.at[1], 100, (q, d) => { const v = d + (q.e && isStreet(q.e.road) ? 0 : 30); if (q.e && v < kd) { kd = v; k = q; } });
    if (!k || !P.from) return;
    const K: Patch = k;
    let best: [Car, CarJob, Drive] | null = null;
    for (const [o, j] of this.cars) {
      const [fx, fz] = yawForward(o.d.yaw), at = headingOf(g, o.d.x, o.d.z, fx, fz, g.comp(P.from.edge));
      const D: Drive | null = at && at.off < 6 ? choose(P, at, { ...this.want(j), only: K }, best ? best[2].len : 600, true) : null;
      if (D && (!best || D.len < best[2].len)) best = [o, j, D];
    }
    if (!best) {
      const near = [...this.cars].sort((a, b) => dist(a[0].d.x, a[0].d.z, K.x, K.z) - dist(b[0].d.x, b[0].d.z, K.x, K.z))[0];
      if (near && this.c.h.routeTo(near[0], K.x, K.z, false) && near[0].d.path) { near[1].path = near[0].d.path; near[1].goal = near[0].goal = [K.x, K.z]; near[1].wait = 1; }
      return;
    }
    const [o, j, D] = best;
    D.dead = false; j.wait = 1; j.lanes = false;
    this.take(o, j, D, smooth(D.pts, 8));
  }

  private extend(o: Car, j: CarJob) {
    const P = this.plan!, d = o.d, old = d.path!, g = this.c.h.roads;
    let at: Heading | null = j.drive?.end ?? null;
    if (!at) { const e = old.at(old.len); at = headingOf(g, e.x, e.z, e.dx, e.dz, g.comp(P.from!.edge)); }
    const kept = j.drive?.over ?? [];
    this.let(j);
    if (P.t > 6) j.lead = -1;
    const D = at && this.pick(j, at, false, 130);
    if (D) D.over = [...kept.slice(-12), ...D.over];
    if (!D) { if (j.drive) j.drive.dead = true; return; }
    const a = old.at(d.s), keep: XZ[] = [[a.x, a.z]];
    for (let i = 0; i < old.pts.length; i++) if (old.cum[i] > d.s + 1 && old.cum[i] < old.len - 12) keep.push(old.pts[i]);
    const more = new Path(D.pts), join: XZ[] = [keep[keep.length - 1], old.end];
    for (let i = 1; i < more.pts.length; i++) if (more.cum[i] > 2) join.push(more.pts[i]);
    D.lead += d.remaining;
    this.take(o, j, D, [...keep.slice(0, -1), ...smooth(join, 8)]);
  }

  private book(o: Car, j: CarJob, D: Drive) {
    if (j.sector < 0 && this.plan!.driving) {
      const end = D.over[D.over.length - 1], S = end && this.plan!.sectors[end.sector];
      if (S && !S.owner) { S.owner = o; j.sector = end.sector; } else if (end) j.sector = this.seat(o, end.x, end.z, -1, true);
    }
    j.drive = D; this.hold(j, D.covers);
    j.over = D.over;
    for (const q of j.over) q.via ??= j;
    const P = this.plan!, seen: Patch[] = [];
    for (const q of D.covers) P.around(q.x, q.z, P.driving ? 28 : 18, (o) => { if (P.open(o) && (o.e ? isStreet(o.e.road) === isStreet(q.e!.road) : o.kind === 'ground')) { o.by = j; seen.push(o); } });
    j.covers.push(...seen);
  }

  private take(o: Car, j: CarJob, D: Drive, pts: XZ[]) {
    this.book(o, j, D);
    this.lay(o, j, pts);
  }

  private lay(o: Car, j: CarJob, pts: XZ[]) {
    o.d.setPath(pts);
    j.path = o.d.path; j.goal = o.goal = pts[pts.length - 1]; o.fix = o.d.path?.len ?? 0; o.check = 0;
  }


  private sendOff() {
    const P = this.plan!;
    for (const [o, j] of this.cops) {
      if (o.state !== 'search' || this.c.holder(o) !== NAME) continue;
      unbunch(o, j, this.c.h.known);
      if (this.budget <= 0 || o.path || o.timer > 0 || o.wait > 0 || j.here) continue;
      if (dist(o.position.x, o.position.z, P.at[0], P.at[1]) > 170) continue;
      this.budget--;
      this.walk(o, j);
    }
  }

  searchSpot(u: Officer) {
    const o = u as Cop, j = this.cops.get(o);
    if (!this.plan || !j) return null;
    return this.next(o, j);
  }

  private walk(o: Cop, j: FootJob) {
    const h = this.c.h, first = !j.legs, to = this.next(o, j);
    if (!to) return;
    const { x, z } = o.position, L = first && j.lead === 0 ? this.plan!.leads[0] : null;
    let via: XZ[] | null = null;
    if (L && L.path.length > 1 && !this.plan!.driving && dist(x, z, L.path[0][0], L.path[0][1]) < 60) {
      const r = new Path(L.path), s = r.project(x, z, 0, r.len).s, e = r.project(to[0], to[1], 0, r.len), q = r.at(s);
      if (e.s > s + 8 && e.d < 15) {
        const head = h.obs.findPath(x, z, q.x, q.z, 0.4, 2, 1500), end = head[head.length - 1], m = r.at(e.s);
        if (end && dist(end[0], end[1], q.x, q.z) < 3 && h.obs.clear(m.x, m.z, to[0], to[1])) via = [...head.slice(0, -1), [q.x, q.z], ...r.pts.filter((_, i) => r.cum[i] > s + 0.5 && r.cum[i] < e.s - 0.5), [m.x, m.z], to];
      }
    }
    if (via) {
      const pts = via.filter((p, i, a) => !i || dist(p[0], p[1], a[i - 1][0], a[i - 1][1]) > 0.3);
      o.goal = [to[0], to[1]]; o.s = 0; o.path = new Path(pts); o.barred = false;
      this.c.tac.feet?.planned(o);
    } else h.walkTo(o, to[0], to[1]);
    o.timer = 1;
    if (!o.path || o.barred) { if (j.to) j.to.skip = true; this.let(j); j.to = null; o.path = null; o.timer = 0.3; }
  }

  private next(o: Cop, j: FootJob): XZ | null {
    const P = this.plan!, { x, z } = o.position;
    forsake(o, j);
    const kept = !j.legs && j.covers[0]?.cleared === -1 ? j.covers[0] : null;
    this.let(j); j.here = false;
    const home = P.driving && o.car ? (o.car as unknown as Car).d : null;
    const can = (q: Patch) => (home ? dist(q.x, q.z, home.x, home.z) < 40 : !P.field || q.off < P.field.reach);
    let to = kept ?? this.choose(o, j, can);
    if (!to && P.press(can)) to = this.choose(o, j, can);
    if (!to && P.renew(can)) to = this.choose(o, j, can);
    j.to = to;
    if (!to) { j.goal = null; return null; }
    const list = [to];
    const len = dist(x, z, to.x, to.z), n = Math.max(1, Math.ceil(len / 12));
    for (let i = 1; i <= n; i++) P.around(x + ((to.x - x) * i) / n, z + ((to.z - z) * i) / n, 9, (q) => { if (q !== to && P.open(q) && !isHide(q.kind) && !list.includes(q)) list.push(q); });
    this.hold(j, list);
    j.goal = [to.x, to.z]; j.since = P.t; j.legs++;
    const d = dist(x, z, to.x, to.z) || 1;
    j.look = isHide(to.kind) ? to.look : [to.x + ((to.x - x) / d) * 10, to.z + ((to.z - z) / d) * 10];
    return j.goal;
  }

  private choose(o: Cop, j: FootJob, can: (q: Patch) => boolean) {
    const P = this.plan!, { x, z } = o.position, L = !j.legs && j.lead >= 0 ? P.leads[j.lead] : null;
    let aim: XZ | null = null;
    if (!this.answered && !j.legs && !P.driving) { this.answered = true; aim = P.at; }
    else if (L) { const r = new Path(L.path), q = r.at(Math.max(r.project(L.at[0], L.at[1], 0, r.len).s + 12, Math.min(r.len, expected(P.level, this.speed)))); aim = [q.x, q.z]; }
    const short: { q: Patch; s: number }[] = [], out = dist(x, z, P.at[0], P.at[1]) || 1, ux = (x - P.at[0]) / out, uz = (z - P.at[1]) / out;
    for (const q of P.patches) {
      if (!(P.open(q) || (aim === P.at && q.cleared < 0 && !q.skip)) || !can(q)) continue;
      const d = dist(x, z, q.x, q.z);
      if (d < 6) continue;
      let v = P.worth(q);
      if (aim) v = (v + 1) / (1 + (dist(q.x, q.z, aim[0], aim[1]) / 10) ** 2);
      else {
        if (j.sector >= 0 && q.sector !== j.sector) v *= SWEEP.outside;
        if (j.legs && out > 10) v *= 1 + 0.6 * (((q.x - x) * ux + (q.z - z) * uz) / d);
      }
      for (const m of this.cops.values()) if (m !== j && m.goal) { const e = dist(m.goal[0], m.goal[1], q.x, q.z); if (e < 20) v *= 0.3 + (0.7 * e) / 20; }
      short.push({ q, s: v / (aim ? 1 : d + 25) });
    }
    short.sort((a, b) => b.s - a.s);
    let best: Patch | null = null, bs = 0;
    for (const { q, s } of short.slice(0, 6)) {
      let v = aim || this.c.h.obs.clear(x, z, q.x, q.z) ? s : s * 0.6;
      if (!aim) {
        let old = 0, all = 0;
        for (const k of [0.35, 0.7]) P.around(x + (q.x - x) * k, z + (q.z - z) * k, 8, (m) => { all++; if (m.cleared >= 0 || m.by) old++; });
        if (all) v *= 1 - (0.6 * old) / all;
      }
      if (v > bs) { bs = v; best = q; }
    }
    return best;
  }

  private pace(j: FootJob, left: number) {
    const k = j.legs > 1 ? SWEEP.run.onward : j.lead === 0 || this.tipOpen ? SWEEP.run.lead : SWEEP.run.flank;
    const top = this.c.h.sprint * k * (this.c.shaken ? 0.9 : this.c.level <= 2 ? 0.8 : 1);
    return clamp(2.2 + left * 0.6, 2.6, Math.max(3.4, top));
  }

  private arrive(o: Cop, j: FootJob, x: number, z: number) {
    const q = j.to!, P = this.plan!;
    j.here = true; j.t = 0;
    if (dist(x, z, q.x, q.z) > 6) { q.skip = true; this.let(j); return 0.5; }
    P.clear(q, x, z);
    P.sweepFrom(x, z, 0, 0, false);
    this.let(j);
    return (isHide(q.kind) ? SWEEP.lookHide : SWEEP.look) + (o.id % 3) * 0.25;
  }

  private pose(j: FootJob, x: number, z: number, dt: number): { face: number; anim: Anim } | null {
    if (!j.here) return null;
    j.t += dt;
    const base = yawFromDir(j.look[0] - x, j.look[1] - z);
    return { face: base + (j.t < 0.5 ? 0 : Math.sin((j.t - 0.5) * 2.6) * 1.1), anim: 'look_around' };
  }

  info() {
    const P = this.plan;
    if (!P) return null;
    const inside = P.patches.filter((q) => P.inside(q));
    return { n: inside.length, cleared: inside.filter((q) => q.cleared >= 0).length, hides: inside.filter((q) => isHide(q.kind)).length, sectors: P.sectors.length, cars: this.cars.size, cops: this.cops.size, crews: this.crews };
  }
}

export const make: MakeLayer = (c) => (c.h.roads && c.h.obs && typeof c.ctx.rng === 'function' ? new Search(c) : null);
