import * as THREE from 'three/webgpu';
import { watchVeoRescue } from '../companions/encounters.ts';
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { footpaths } from '../footpath.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { PackActivity, PackHost, Session } from '../packs.ts';
import { groundAt, Person, Rover } from '../packs/encounters/stage.ts';
import { cue } from '../packs/veo/feedback.ts';
import type { Network } from '../packs/veo/hubs.ts';
import type { Rides } from '../packs/veo/rides.ts';
import { sweep, toPath, type Steer } from '../packs/veo/route.ts';
import { away, segDist } from '../packs/veo/rules.ts';
import { kit, type Plan, type Step } from '../plan.ts';
import { keepTurns } from '../play-fix/orient/turns.ts';
import { questWorld } from '../play-world/index.ts';
import { seatLook } from '../play-uniforms/gender.ts';
import { personaFor, personLook, type Stamped } from '../persona.ts';
import { carryOn, placeOf, riderLook, Riders, thinAhead, type Kept } from '../play-world/orient/riders.ts';
import { makeBattery, makeLoad } from './battery.ts';
import { CALLS, CHEERS, Deck, fill, FINALES, LATE, OPENERS, RiderDeck, THANKS, WOBBLES, type Rider } from './chatter.ts';
import { allowance, BANK, CLEAN_PAY, Dispatch, GOLD_AT, heading, LAST, NEED, nextGoal, payFor, RUSH_PAY, RUSH_TIME, rushWindow, scoreFor, type Call, type CallKind, type Stop } from './dispatch.ts';
import { rounded } from './lanes.ts';

export const RESCUE = 'veo-rescue';
const NAME = 'Veo rescue run', LEAD = 'Robin', BEST = 'veo.rescue';
const REACH = 8, ALONGSIDE = 5.5;
const GRACE = 20;
const LOOK = 110;
const AMBER = '#ffb52e';

const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];
const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
const off = (p: XZ, yaw: number, right: number, ahead: number): XZ => { const [fx, fz] = yawForward(yaw); return [p[0] + fx * ahead - fz * right, p[1] + fz * ahead + fx * right]; };

const goalText = (c: Call, who: string) => {
  switch (c.kind) {
    case 'swap': return `Bring ${who} a battery at ${c.stop.name}`;
    case 'rush': return `Rush a battery to ${who} at ${c.stop.name}`;
    case 'rolling': return `Catch ${who} for a rolling swap`;
    default: { const never: never = c.kind; return never; }
  }
};

interface Scene { h: PackHost; rides: Rides; rng: () => number; d: Dispatch }
const box = new RAPIER.Cuboid(0.35, 0.4, 0.9);

function free(h: PackHost, p: XZ, yaw: number) {
  const { ctx, sites } = h;
  if (sites.solidAt(p[0], p[1]) || sites.onRoadway(p) || ctx.services.vehicles.near(p[0], p[1], 1.6).length) return false;
  const y = groundAt(ctx, p[0], p[1]);
  return !ctx.physics?.world.intersectionWithShape({ x: p[0], y: y + 0.8, z: p[1] }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, box, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static | GROUP.prop));
}
function ahead(h: PackHost, b: Vehicle, reach: number) {
  const [fx, fz] = yawForward(b.yaw), m = h.here, dx = m[0] - b.position.x, dz = m[1] - b.position.z, f = dx * fx + dz * fz;
  return f > 0 && f < reach && Math.abs(dx * fz - dz * fx) < 1.1;
}

type Phase = 'wait' | 'board' | 'go';
class Stranded implements Kept {
  call: Call; readonly who: string; readonly rider: Rider; readonly place: string;
  bike: Vehicle | null = null; person: Person | null = null; rover: Rover | null = null;
  phase: Phase = 'wait'; t = 0; staged = false; waved = false;
  spot: XZ;
  look?: Stamped;
  private run: Scene; private sure = true; private legs = 0; private side = 1; private yaw = 0;
  constructor(run: Scene, call: Call, who: Rider) { this.run = run; this.call = call; this.rider = who; this.who = who.name; this.spot = call.kind === 'rolling' && call.onward ? call.onward.sample(0).at : call.stop.at; this.place = placeOf(this.rolling, call.stop.at); }

  get at(): XZ { return this.bike ? xz(this.bike) : this.spot; }
  get rolling() { return this.call.kind === 'rolling'; }
  get there() { return !!this.bike && this.run.h.ctx.services.vehicles.all.includes(this.bike); }
  get waiting() { return this.phase === 'wait' && !this.rolling; }

  private beside(at: XZ, yaw: number) {
    const h = this.run.h;
    return [2, -2, 1.4, -1.4, 2.8, -2.8].map((r) => ({ r, p: off(at, yaw, r, 0) })).find((q) => free(h, q.p, yaw) && free(h, off(q.p, yaw, Math.sign(q.r) * 0.9, 0), yaw));
  }

  stage() {
    this.staged = true;
    const { h: s, rides } = this.run, S = s.ctx.services, c = this.call, end = c.route.sample(c.route.length);
    const way = c.onward ? rounded(c.onward, 3, 2) : null;
    const yaw = (this.yaw = way ? yawTo(way.sample(0).at, way.sample(6).at) : yawFromDir(end.dx, end.dz));
    let at = this.spot, side = 1;
    if (!this.rolling) {
      const pick = this.beside(at, yaw);
      if (pick) { at = pick.p; side = Math.sign(pick.r); }
      else { const q = rides.stand(at, yaw); if (dist(q.at, at) < 10) at = q.at; }
      this.sure = dist(at, s.here) < 110;
    }
    this.spot = at; this.side = side;
    try { this.bike = rides.kit.spawn(at[0], at[1], yaw, { owner: 'activities', driver: 'ai', kinematic: true, enterable: false, y: groundAt(s.ctx, at[0], at[1]) }); }
    catch (e) { console.warn('[activities] veo rescue', e); return; }
    const b = this.bike;
    b.setKinematic(true);
    if (way) { this.rover = new Rover(s.ctx, b, way, 0); this.rover.accel = 2.5; this.rover.brake = 5; this.rover.reroute(way); }
    const look = (this.look ??= personLook(riderLook(S.characters, this.who, personLook(kit.student(this.run.rng), this.rider, S.characters)), this.rider, S.characters));
    seatLook(S.characters, b, look);
    if (this.rolling) return;
    b.unoccupied = true;
    const stand = off(at, yaw, side * 0.9, 0.2);
    this.person = new Person(s.ctx, s.ctx.scene, this.who, stand, yawTo(stand, c.route.sample(c.route.length - 15).at), look, c.kind === 'rush' && S.characters?.clipInfo?.('check_watch') ? 'check_watch' : 'phone');
  }

  private settle(gap: number) {
    const b = this.bike, q = this.person, h = this.run.h;
    if (this.sure || gap > 110 || !b || !q) return;
    this.sure = true;
    const ctx = h.ctx, y = groundAt(ctx, this.spot[0], this.spot[1]);
    const hit = ctx.physics?.world.intersectionWithShape({ x: this.spot[0], y: y + 0.8, z: this.spot[1] }, { x: 0, y: Math.sin(this.yaw / 2), z: 0, w: Math.cos(this.yaw / 2) }, box, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static | GROUP.prop));
    const pick = hit ? this.beside(this.call.stop.at, this.yaw) : undefined;
    if (pick) { this.spot = pick.p; this.side = Math.sign(pick.r); }
    const [x, z] = this.spot;
    b.place(x, groundAt(ctx, x, z), z, this.yaw, 0);
    if (this.rover) this.rover.reroute(this.rover.path);
    q.place(off(this.spot, this.yaw, this.side * 0.9, 0.2));
  }

  again(run: Scene, call: Call) {
    this.run = run; this.call = { ...call, onward: this.call.onward }; this.waved = false;
    if (this.person) { this.person.face = null; this.person.play('phone'); }
  }

  wait(dt: number, gap: number) {
    const q = this.person;
    if (!q) return;
    this.settle(gap);
    if (gap < 45 && !this.waved) { this.waved = true; q.play('idle').gesture('wave'); q.face = () => this.run.h.here; }
    if (gap < 160) q.update(dt);
  }

  rescued(line: string) {
    this.phase = this.rolling ? 'go' : 'board'; this.t = 0;
    const s = this.run.h;
    if (this.person) { this.person.say(line); this.person.gesture('cheer'); }
    else s.ctx.events.emit('ped:say', { text: line, x: this.at[0], y: s.ground(this.at).y + 1.9, z: this.at[1], name: this.who, kind: 'greet', gender: this.rider.gender, voice: personaFor(this.rider).voice });
  }

  rest() {
    if (this.phase === 'wait' && this.person) { this.person.face = null; this.person.play('phone'); this.waved = false; }
    else if (this.phase === 'wait') { this.phase = 'go'; this.t = 0; }
  }

  idle(dt: number) {
    const s = this.run.h, b = this.bike;
    if (!b || !this.there) return false;
    const d = dist(xz(b), s.here);
    if (this.phase === 'wait') { this.settle(d); if (d < 80) this.person?.update(dt); return true; }
    this.t += dt;
    if (this.phase === 'board') {
      this.person?.update(dt);
      if (this.t > 1.1) { this.person?.remove(); this.person = null; this.mount(); }
    } else if (this.rover && b.kinematic !== false) {
      if (this.rover.reeling) return true;
      this.rover.want = this.rolling ? 7 : this.t > 1 && d > 6 ? 6 : 0;
      if (ahead(s, b, 3.5)) this.rover.want = 0;
      this.rover.update(dt);
      if (this.rover.arrived && this.legs < 4) {
        this.legs++;
        const { d: D } = this.run, on = carryOn(this.rover.path, (p, q) => D.lanes.route(p, q), D.stops);
        if (on) this.rover.reroute(rounded(on, 3, 2)); else this.legs = 9;
      }
    }
    return !(d > 140 || (this.t > 4 && d > 15) || (this.t > 30 && d > 8));
  }
  private mount() { if (!this.bike) return; if (this.look) seatLook(this.run.h.ctx.services.characters, this.bike, this.look); this.bike.unoccupied = false; this.bike.driver = 'ai'; this.phase = 'go'; this.t = 0; }

  clear() {
    this.person?.remove(); this.person = null;
    const vs = this.run.h.ctx.services.vehicles;
    if (this.bike && vs.all.includes(this.bike)) vs.remove(this.bike);
    this.bike = this.rover = null;
  }
}

function riderFor(riders: Riders, run: Scene, call: Call, who: Rider) {
  const old = call.kind === 'rolling' ? undefined : riders.find<Stranded>(placeOf(false, call.stop.at));
  if (!old) return new Stranded(run, call, who);
  old.again(run, call); riders.hold(old);
  return old;
}
function put(riders: Riders, n: Stranded, here: XZ, now = false, early = false) {
  if (n.staged || !(now || riders.may(n.at, here, early))) return;
  n.stage();
  if (n.there) riders.hold(n);
}

interface Toss { m: THREE.Object3D; from: THREE.Vector3; to: Stranded; t: number }

export class Run {
  readonly s: Session; readonly rides: Rides; readonly rng: () => number;
  v: Vehicle;
  now: Stranded;
  done = 0;
  route: Steer;
  private d: Dispatch; private step: Step; private turn: number; private lent: boolean;
  private used: Stop[] = [];
  private riders: Riders; private scene: Scene; private thinned = false;
  private next: Stranded | null = null;
  private tosses: Toss[] = [];
  private rack = makeLoad();
  private age = 0; private again = 0; private out = 0; private due = 0; private flash = 0; private title = '';
  private clean = true; private earned = 0; private fretted = false; private held = 0;
  private prev: XZ; private unmark?: () => void; private over = false;
  private names: RiderDeck;
  private calls: Record<CallKind, Deck<string>>; private thanks: Record<CallKind, Deck<string>>;
  private looked = 0; private unlook?: () => void;

  constructor(s: Session, rides: Rides, d: Dispatch, step: Step, first: Call, who: Rider, names: RiderDeck, rng: () => number, turn: number, early?: { riders: Riders; n: Stranded }) {
    this.s = s; this.rides = rides; this.d = d; this.step = step; this.rng = rng; this.turn = turn;
    const decks = (o: Record<CallKind, string[]>) => ({ swap: new Deck(o.swap, rng), rush: new Deck(o.rush, rng), rolling: new Deck(o.rolling, rng) });
    this.names = names; this.calls = decks(CALLS); this.thanks = decks(THANKS);
    const vs = s.ctx.services.vehicles, mine = s.car;
    this.lent = !(mine && rides.kit.is(mine) && vs.status?.(mine)?.drivable !== false);
    if (this.lent) {
      if (s.ctx.services.player.vehicle) vs.exit();
      const q = this.start(first.route);
      this.v = rides.lend(s, q.at, q.yaw);
      if (!vs.enter(this.v)) s.fail('Couldn’t get on the Veo');
    } else { this.v = mine!; rides.lent.add(this.v); vs.setDamageRules?.(this.v, { scale: 0 }); }
    const axle = this.v.object.getObjectByName('wheel_r')?.position;
    this.rack.position.set(0, (axle?.y ?? 0.25) + 0.4, (axle?.z ?? 0.63) + 0.1);
    this.rack.scale.setScalar(1);
    this.v.object.add(this.rack);

    this.prev = s.here;
    this.scene = { h: s, rides, rng, d };
    this.riders = early?.riders.set.held ? early.riders : new Riders(questWorld(s.ctx));
    if (early && early.riders === this.riders) { this.now = early.n; early.n.again(this.scene, first); } else this.now = riderFor(this.riders, this.scene, first, who);
    this.route = { path: first.route, s: 0, title: NAME, side: '', note: '' };
    rides.job = () => (this.aboard && !this.over ? this.route : null);
    s.cleanup(() => this.clear());
    s.on('vehicle:crash', (e) => { if (e.vehicle === this.v && e.force > 4 && s.elapsed > 1) this.clean = false; });
    s.on('vehicle:fall', (e) => {
      if (e.vehicle !== this.v) return;
      this.clean = false;
      if (e.up && !this.fretted) { this.fretted = true; s.say(LEAD, WOBBLES[turn % WOBBLES.length]); }
    });
    if (!s.retried) s.say(LEAD, OPENERS[turn % OPENERS.length]);
    s.time = allowance(first.par, 0);
    this.take(this.now);
  }

  get aboard() { return this.s.car === this.v; }

  private start(r: Path) {
    const here = this.s.here, vs = this.s.ctx.services.vehicles, F = footpaths(this.s.ctx, this.s.sites);
    for (let k = 2; k < 24; k += 2) {
      const at = r.sample(k).at, to = r.sample(k + 8).at, yaw = yawTo(at, to);
      if (dist(at, here) > 25 || !this.free(at, yaw)) continue;
      const y = groundAt(this.s.ctx, at[0], at[1]);
      if (!F.live || F.sweep(at, to, y, groundAt(this.s.ctx, to[0], to[1], y), 0.45) === Infinity) return { at, yaw };
    }
    const yaw = yawTo(here, r.sample(12).at), q = vs.findSpawnSpot?.('bike', here[0], here[1], { yaw, radius: 15, where: 'any' });
    return { at: (q ? [q.x, q.z] : here) as XZ, yaw };
  }

  private lead(path: Path) { this.unlook?.(); this.unlook = undefined; this.route.path = path; this.route.s = 0; this.looked = 0; }
  private look() {
    const r = this.route, old = r.path;
    if (this.unlook || this.looked >= old.length || r.s < this.looked - 50) return;
    const k = this.looked ? r.s + 15 : r.s;
    if (k > old.length - 10) { this.looked = Infinity; return; }
    const a = old.sample(k).at, b = old.points[old.points.length - 1].at;
    const head = old.points.filter((_, i) => old.s[i] < k - 0.5).map((q) => q.at);
    this.looked = k + LOOK;
    let ready = false;
    const stop = footpaths(this.s.ctx, this.s.sites).later(a, b, 0, LOOK, (pts) => {
      ready = true; this.unlook = undefined;
      if (this.over || r.path !== old || pts.length < 2) return;
      const bent = toPath([...head, ...pts]);
      if (bent.length > old.length * 1.3 + 25) return;
      r.path = bent;
      r.s = r.path.project(this.s.here, Math.max(0, r.s - 30), r.s + 60).s;
    }, { line: [a, ...old.points.filter((_, i) => old.s[i] > k + 0.5).map((q) => q.at)] });
    if (!ready) this.unlook = stop;
  }

  free(p: XZ, yaw: number) { return free(this.s, p, yaw); }
  ahead(b: Vehicle, reach: number) { return ahead(this.s, b, reach); }

  private take(n: Stranded) {
    const { s } = this, c = n.call;
    this.now = n; this.used.push(c.stop);
    put(this.riders, n, s.here);
    const after = this.done + 1 < LAST ? this.d.next(c.stop.at, heading(c.route), this.done + 1, this.used, this.rng, this.turn) : null;
    this.next = after && riderFor(this.riders, this.scene, after, this.names.draw());
    if (this.next) put(this.riders, this.next, s.here, false, true);
    this.thinned = thinAhead(s.ctx, this.riders.set, c.route);
    this.age = 0; this.again = 3; this.held = 0; this.clean = true;
    this.lead(dist(c.route.sample(0).at, s.here) < 15 ? c.route : this.d.lanes.route(s.here, c.stop.at));
    this.route.goal = n.at;
    this.step.text = goalText(c, n.who); this.step.at = c.stop.at;
    this.unmark?.();
    this.unmark = s.marker({ id: 'veo:goal', at: () => n.at, kind: 'bike', icon: 'target', label: `${n.who} · ${c.stop.name}`, color: c.kind === 'rush' ? AMBER : s.color });
    if (c.kind !== 'swap' || this.done === 0 || this.done % 3 === 1) s.say(LEAD, fill(this.calls[c.kind].draw(), n.who, c.stop.name));
    s.ctx.services.audio?.setIntensity?.(Math.min(0.85, 0.4 + this.done * 0.06), 'drive');
    this.show(this.route.path.length);
  }

  private show(left: number) {
    const c = this.now.call, r = this.route, rush = Math.ceil(rushWindow(c.par) - this.age);
    r.title = this.flash > 0 ? this.title : c.kind === 'rush' ? 'Rush call' : c.kind === 'rolling' ? 'Rolling swap' : NAME;
    r.side = `${this.done} rescued`;
    r.note = left < 30 ? (c.kind === 'rolling' ? 'Pull alongside' : 'Slow down beside them') : c.kind === 'rush' && rush > 0 ? `Bonus +${RUSH_TIME}s · ${rush}s left` : nextGoal(this.done);
    this.step.progress = `${this.done} rescued · ${away(left)}`;
  }

  tick(dt: number) {
    const { s } = this, vs = s.ctx.services.vehicles;
    if (this.over) return;
    this.fly(dt);
    if ((s.time ?? 1) <= Math.max(0.25, dt * 2)) { this.finish(); return; }
    if (!vs.all.includes(this.v)) { this.finish('The Veo is gone'); return; }
    const n = this.now, c = n.call, here = s.here, was = this.prev;
    this.prev = here;
    this.age += dt;
    if (this.flash > 0) this.flash -= dt;
    if (!this.aboard) {
      if (!this.out) cue(s.ctx, 'warn');
      this.out += dt; this.step.at = xz(this.v);
      this.step.progress = `Get back on the Veo · ${Math.max(0, Math.ceil(GRACE - this.out))}s`;
      if (this.out > GRACE) this.finish('You left the Veo behind');
      return;
    }
    this.out = 0;
    const gap = dist(here, n.at);
    if (!n.staged) put(this.riders, n, here);
    if (this.next && !this.next.staged) put(this.riders, this.next, here, false, true);
    this.step.at = n.at;

    if (n.rolling && n.rover) {
      const r = n.rover;
      if (gap < 60 || r.s > 0) r.want = this.ahead(n.bike!, 3) ? 0 : gap > 25 ? 3.5 : 5;
      r.update(dt);
      this.route.goal = n.at;
    } else n.wait(dt, gap);

    const r = this.route, q = r.path.project(here, r.s - 30, r.s + 120);
    this.again -= dt;
    if (q.d < 40) r.s = q.s;
    const moved = n.rolling && !!n.rover && n.rover.s > 8 && gap < 90;
    if (moved) {
      if (this.again <= 0 || r.path.length - r.s < 6) {
        this.again = 1.5; this.unlook?.(); this.unlook = undefined; this.looked = Infinity;
        const o = n.rover!, k = o.path.project(here);
        r.path = k.d < 10 && k.s < o.s ? toPath([here, ...o.path.points.filter((_, i) => o.path.s[i] > k.s + 3 && o.path.s[i] < o.s).map((p) => p.at), n.at]) : toPath([here, n.at]);
        r.s = 0;
      }
    } else if (q.d > 18 && this.again <= 0) { this.again = 3; this.lead(this.d.lanes.route(here, n.at)); }
    else this.look();
    if (!this.thinned && (this.due -= dt) <= 0) { this.due = 1; sweep(s.ctx, r.path, r.s); }
    const left = moved || q.d > 40 ? gap : Math.max(gap, r.path.length - r.s);
    this.show(left);

    const near = segDist(n.at, was, here);
    if (n.rolling) {
      this.held = near < ALONGSIDE ? this.held + dt : Math.max(0, this.held - dt);
      if (this.held > 0.5) this.rescue();
    } else if (near < REACH) {
      this.brake(dt);
      this.held += dt;
      if (this.held > 0.35 && (Math.abs(this.v.speed) < 6 || this.held > 1.2)) this.rescue();
    } else this.held = 0;
  }

  private brake(dt: number) {
    const b = this.v.body;
    if (!b?.isValid() || !b.isDynamic()) return;
    const l = b.linvel(), sp = Math.hypot(l.x, l.z);
    if (sp < 4) return;
    const k = Math.max(4, sp - 10 * dt) / sp;
    b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
  }

  private rescue() {
    const { s } = this, n = this.now, c = n.call;
    const quick = c.kind === 'rush' && this.age <= rushWindow(c.par);
    this.earned += payFor(c.par) + (quick ? RUSH_PAY : 0) + (this.clean ? CLEAN_PAY : 0);
    this.done++;
    if (n.bike) {
      const m = makeBattery();
      s.ctx.scene.add(m);
      this.tosses.push({ m, from: this.rack.getWorldPosition(new THREE.Vector3()), to: n, t: 0 });
      this.fly(0);
    }
    s.hush();
    n.rescued(c.kind === 'rush' && !quick ? LATE[this.done % LATE.length] : this.thanks[c.kind].draw());
    this.riders.free(n);
    cue(s.ctx, 'parked', 1 + this.done * 0.03);
    if (this.done >= LAST) { this.finish(); return; }

    const dir = n.rolling ? yawForward(this.v.yaw) : heading(c.route);
    let up = this.next;
    if (up && n.rolling && dist(s.here, c.stop.at) > 40) { this.riders.drop(up); up = null; }
    const next = up?.call ?? this.d.next(s.here, dir, this.done, this.used, this.rng, this.turn);
    if (!next) { this.finish(); return; }
    const more = Math.max(5, Math.min(allowance(next.par, this.done) + (quick ? RUSH_TIME : 0), Math.round(Math.max(BANK, next.par * 1.2) - (s.time ?? 0))));
    s.time = (s.time ?? 0) + more;
    this.title = `${quick ? 'Rush bonus' : 'Rescued'} · +${more}s`; this.flash = 3;
    if (quick) cue(s.ctx, 'streak');
    if (CHEERS[this.done]) s.say(LEAD, CHEERS[this.done]);
    this.take(up ?? riderFor(this.riders, this.scene, next, this.names.draw()));
  }

  private fly(dt: number) {
    if (!this.tosses.length) return;
    this.tosses = this.tosses.filter((q) => {
      q.t += dt / 0.55;
      const b = q.to.bike;
      if (!b || q.t >= 1) {
        q.m.removeFromParent();
        if (b) this.s.ctx.services.fx?.burst('sparks', { x: b.position.x, y: b.position.y + 0.8, z: b.position.z }, { count: 14, color: '#5ff5dc' });
        return false;
      }
      q.m.position.lerpVectors(q.from, b.position, q.t);
      q.m.position.y += 0.6 * q.t + Math.sin(q.t * Math.PI) * 1.1;
      q.m.rotation.y = q.t * 6;
      return true;
    });
  }

  private finish(why = 'Out of time before the third rescue') {
    const { s } = this, n = this.done;
    this.over = true;
    if (n < NEED) { s.fail(why); return; }
    const best = s.eco.num(BEST);
    if (n > best) s.eco.set(BEST, n);
    s.plan.reward = this.earned;
    s.plan.finale = [LEAD, n >= LAST ? FINALES.all : n >= GOLD_AT ? FINALES.high : FINALES.low];
    s.score = scoreFor(n);
    s.note = `${n} riders rescued${best && n > best ? ' · new record' : ''}${n < GOLD_AT ? ` · gold at ${GOLD_AT}` : ''}`;
    s.hush();
    s.win();
  }

  draw(fx: Markers) {
    if (this.over) return;
    if (!this.aboard) { fx.cue(this.v.position.x, this.v.position.z, this.s.color, 'bike_race'); return; }
    const n = this.now, [x, z] = n.at, col = n.call.kind === 'rush' ? AMBER : this.s.color;
    fx.beacon(x, z, n.rolling ? 2.5 : 4, col, 'bolt');
  }

  end() {
    this.over = true;
    if (this.s.ctx.services.vehicles.all.includes(this.v)) {
      if (this.lent) this.rides.release(this.v);
      else { this.rides.lent.delete(this.v); this.s.ctx.services.vehicles.setDamageRules?.(this.v, null); }
    }
  }

  private clear() {
    this.unlook?.();
    this.rides.job = null;
    this.rack.removeFromParent();
    for (const q of this.tosses) q.m.removeFromParent();
    this.tosses = [];
    if (this.next) this.riders.drop(this.next);
    this.riders.close();
    this.s.ctx.services.audio?.setIntensity?.(null);
  }
}

const blurb = (best: number) => `Robin’s Veo riders are stranded with flat batteries. Start right where you are and chain rescues: each one adds time, rush calls and clean riding pay extra.${best ? ` Your record: ${best}.` : ''} For gold: rescue ${GOLD_AT} riders.`;

export function rescueJob(net: Network, big: boolean, get: () => Rides | undefined): PackActivity | null {
  if (net.hubs.length < 3) return null;
  const d = new Dispatch(net, big), reward = kit.five(payFor(30) * 5);
  return {
    id: RESCUE, kind: 'bike_share', name: NAME, description: blurb(0), at: net.sites.spawn, reward, start: 'anywhere',
    plan(from, n, rng): Plan | null {
      const step: Step = { type: 'custom', at: from, radius: REACH, text: 'Find the first stranded rider' };
      if (n < 0) return { reward, steps: [step] };
      const r = get(), start = d.origin(from);
      const first = d.next(start, null, 0, [], rng, n);
      if (!first) return null;
      const names = new RiderDeck(rng), who = names.draw();
      step.at = first.stop.at; step.text = goalText(first, who.name);
      let run: Run | undefined, early: { riders: Riders; n: Stranded } | undefined;
      step.script = { tick: (_s, dt) => { run?.tick(dt); return false; }, hide: () => !!run?.aboard, draw: (_s, fx) => run?.draw(fx) };
      return {
        reward, steps: [step], time: allowance(first.par, 0),
        from: start !== from ? start : r?.h.indoors ? net.sites.open(start, 80, 1.5) : undefined,
        script: {
          police: false, traffic: 0.4, crowd: 0.6, fastTravel: false, timeout: 'Out of time before the third rescue',
          stage(w, h, far) {
            const rides = get();
            if (!rides) return;
            const riders = new Riders(w), n = riderFor(riders, { h, rides, rng, d }, first, who);
            step.text = goalText(first, n.who);
            put(riders, n, far ? start : h.here, far);
            early = { riders, n };
          },
          begin(s) {
            const rides = get();
            if (!rides) { s.fail('No bikes available'); return; }
            run = s.data.rescue = new Run(s, rides, d, step, first, who, names, rng, n, early);
          },
          end() { run?.end(); },
        },
      };
    },
  };
}

export function rescueItems(h: PackHost): MenuItem[] {
  const a = h.activities.find((q) => q.id === RESCUE);
  if (!a) return [];
  const best = h.eco.num(BEST);
  return [{ label: `${NAME} · $${a.reward}`, detail: `Starts here · chain battery swaps${best ? ` · record ${best}` : ''}`, run: () => h.start(RESCUE) }];
}

export function offerRescue(h: PackHost, get: () => Rides | undefined) {
  keepTurns(h, [RESCUE]);
  let since = -99, last = -999;
  const refresh = () => { const a = h.activities.find((q) => q.id === RESCUE); if (a) a.description = blurb(h.eco.num(BEST)); };
  refresh();
  h.ctx.events.on('vehicle:enter', () => { since = h.ctx.time; });
  h.ctx.events.on('activity:end', (e) => { if (e.activity.id === RESCUE) { last = h.ctx.time; refresh(); } });
  h.ctx.interactions.add({
    at: null, priority: -5,
    label: () => (h.ctx.time - last < 60 ? `Again: ${NAME}` : `Start: ${NAME}`),
    enabled: () => {
      const v = h.car, t = h.ctx.time, r = get();
      if (!v || !r || h.active || Math.abs(v.speed) > 1.5 || (t - since > 12 && (t - last > 40 || t - last < 4))) return false;
      return r.kit.is(v) && r.net.zone.depth(h.here) > 80 && !((h.ctx.services.police?.level ?? 0) > 0);
    },
    run: () => h.start(RESCUE),
  });
}

watchVeoRescue(Run.prototype);
