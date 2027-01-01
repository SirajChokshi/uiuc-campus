import { missionAllowed } from '../../peaceful-missions/index.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Appearance } from '../../../characters/api.ts';
import type { FxKind } from '../../../fx/api.ts';
import { crashSmoke } from '../../../fx/fire/others/puffs.ts';
import type { Takedown, TakedownCause, Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { carDoor } from '../../nfollow/doorclimb.ts';
import { ownDoor } from '../../nfollow/owndoor.ts';
import { shout } from '../../packs/encounters/banter.ts';
import { local, xz, type Person } from '../../packs/encounters/stage.ts';
import type { PaceIn, Tactics } from '../../play-popin/pursuit/contract.ts';
import { Wheel } from '../../play-popin/pursuit/drive/driver.ts';
import { tacticsFor } from '../../play-popin/pursuit/drive/tactics.ts';
import { TRICK_CALLS, type Trick } from '../../play-popin/pursuit/drive/voice.ts';
import { ramming } from '../../play-popin/pursuit/takedown.ts';
import type { ChaseOpts, Line, Runner } from './contract.ts';
import { Queue, roomOn, tailing } from './queue.ts';
import { clamp, roadworthy, rideScale, type How } from './rules.ts';
import type { World } from './scene.ts';
import { keepLook } from '../persona.ts';

const RAM = { hit: 0.04, push: 0.045, lean: 0.02 };
const LEVEL = 1;
const CAUSE: Record<How, TakedownCause> = { pit: 'pit', pin: 'pin', box: 'box', wreck: 'wreck', block: 'box', yield: 'surrender' };

export class Car implements Runner {
  readonly v: Vehicle;
  readonly name: string;
  readonly look: Appearance;
  readonly d: Wheel;
  tactics: Tactics | null = null;
  spared = false; t = 0; hits = 0; pits = 0; boost = 1; cap = Infinity;
  how: How | null = null;
  person: Person | null = null;
  private linger = 0;
  private w: World;
  private o: ChaseOpts | null = null;
  private td: Takedown | null = null;
  private offs: (() => void)[] = [];
  private foes: Vehicle[] = [];
  private home: XZ;
  private lead = 0;
  private pace = 0; private lost = 0; private wedged = 0; private owed = 0; private rest = 0; private gripe = 0;
  private warned = false; private fretted = false; private lastPit = false; private gone = false; private out = false;
  private worn = 0; private sent = false;

  constructor(w: World, v: Vehicle, name: string, look: Appearance) {
    this.w = w; this.v = v; this.name = name; this.look = keepLook(look, { role: 'driver', name }, w.ctx.services.characters);
    this.home = xz(v);
    this.d = new Wheel(w.ctx, v, () => w.me);
  }

  get at(): XZ { return xz(this.v); }
  get gap() { const m = this.w.me, p = this.v.position; return Math.hypot(m[0] - p.x, m[1] - p.z); }
  get path() { return this.d.path; }
  get s() { return this.d.s; }
  get left() { return this.d.left; }
  get chasing() { return !!this.o; }
  get integrity() { return this.td ? this.td.integrity : 1 - this.worn; }
  get busy() { return !!this.td?.seized; }
  get escape() { const l = this.leash; return l ? clamp(this.lost / l.seconds) : 0; }
  get escapeIn() { const l = this.leash; return l ? Math.max(0, l.seconds - this.lost) : 0; }
  private get leash() { const l = this.o?.leash; return l === false ? null : l ?? { far: 200, seconds: 12 }; }
  ahead(d: number) { return this.d.ahead(d); }

  cruise(path: Path | null, speed = 10, final = false) {
    if (this.w.coming(this, () => this.cruise(path, speed, final))) return;
    this.lead = 0; this.d.speed = speed;
    this.d.go(path, { calm: true, final });
  }
  loiter(path: Path | null, lead = 45) {
    if (this.w.coming(this, () => this.loiter(path, lead), true)) return;
    this.d.speed = 6; this.d.go(path, { calm: true }); this.lead = lead;
  }
  private queue: { q: Queue; path: Path; look: number; tailed: boolean; gone: number; x: number; z: number } | null = null;
  wait(path: Path, room = roomOn(path.length)) {
    if (this.w.coming(this, () => this.wait(path, room))) return;
    this.queue = { q: new Queue(room), path, look: 0, tailed: false, gone: 0, x: this.v.position.x, z: this.v.position.z };
  }
  get overdue() { return !!this.queue?.q.spent; }
  private makeWay(dt: number) {
    const w = this.queue!, v = this.v, S = this.w.ctx.services;
    w.gone += Math.hypot(v.position.x - w.x, v.position.z - w.z); w.x = v.position.x; w.z = v.position.z;
    if ((w.look -= dt) <= 0) {
      w.look = 0.4;
      const still = Math.abs(v.speed) < 1.5;
      w.tailed = S.vehicles.near(v.position.x, v.position.z, 30).some((o) => {
        if (o === v || o.driver !== 'ai' || o.owner === v.owner || !tailing(v, o, w.q.moving ? 20 : 14)) return false;
        if (w.q.moving) return true;
        const why = S.traffic?.info?.(o)?.waiting;
        return still && Math.abs(o.speed) < 2 && (!why || why === 'blocked' || why === 'none');
      });
    }
    const speed = w.q.tick(dt, w.tailed, w.gone, this.gap);
    if (!w.q.moving) return;
    if (this.d.state !== 'drive') this.d.go(w.path, { calm: true, final: true });
    this.d.speed = speed;
  }
  park() { this.lead = 0; if (this.d.state === 'drive') this.d.halt(); }

  chase(o: ChaseOpts = {}) {
    if (!missionAllowed('encounters-roadside')) return;
    const run = this.w.run;
    if (!run || this.gone) return;
    this.release(); this.queue = null;
    this.o = o; this.how = null; this.lead = 0; this.t = 0; this.lost = 0; this.wedged = 0; this.owed = 0; this.warned = this.fretted = false;
    const style = o.style ?? 'direct', ctx = this.w.ctx;
    this.tactics = tacticsFor({ style, level: LEVEL, tricks: o.tricks ?? 1, routes: this.w.chart, rng: this.w.rng, chaser: () => this.w.me, home: this.home });
    this.d.skill = this.tactics.skill; this.d.style = style;
    this.pace = Math.max(0, run.ride.speed);
    this.td = ctx.services.takedown?.engage(this.v, {
      attackers: () => { this.foes.length = 0; const c = this.w.st.host.car; if (c && roadworthy(c) && !this.spared) this.foes.push(c); return this.foes; },
      toughness: o.toughness ?? 0.7, pitEase: o.ease ?? 1.3, tag: 'roadside', name: this.name,
      holdTime: o.holdTime, wreckEnds: o.wreckEnds, showDamage: o.showDamage,
      onSeize: () => { this.d.hold(true); ctx.services.traffic?.release(this.v); },
      onResume: () => this.d.hold(false),
    }) ?? null;
    this.offs.push(ctx.events.on('takedown:hit', (e) => {
      if (e.takedown !== this.td || !this.o) return;
      this.hits++; this.lastPit = e.kind === 'pit';
      if (e.kind === 'pit') this.pits++;
      if (e.kind === 'rear' && this.rest <= 0) { this.owed += RAM.hit * (this.o.ram ?? 1); this.rest = 1.2; }
      if (this.o.lines?.ouch && this.t > this.gripe && (e.kind === 'pit' || e.damage > 0.08)) { this.gripe = this.t + 8; this.shout(this.o.lines.ouch); }
      this.o.hit?.(e);
    }));
    this.d.speed = 14;
    this.reroute(o.to ?? null);
    this.v.honk?.();
    this.w.sound('tire_chirp', this.at, 0.8);
    run.chased(this);
    if (o.lines?.bolt) run.say(this.name, o.lines.bolt);
  }

  reroute(to: Path | null) {
    if (!this.o) return;
    const style = this.o.style ?? 'direct';
    if (to) this.d.go(to, { final: true });
    else {
      const keep = this.d.state === 'drive' && this.d.path && !this.d.final && this.d.left > 200 ? this.d.path : null;
      this.d.go(keep ?? this.w.chart.escape(this.at, this.v.yaw, this.w.me, style, 700, this.w.rng, { toward: this.home }));
    }
    this.d.chased = true; this.d.since = 0;
  }

  hurt(n: number) {
    if (!missionAllowed('encounters-roadside')) return;
    if (!this.o) return;
    this.lastPit = false;
    if (this.td) this.td.hurt(n * (this.o.toughness ?? 0.7), this.w.st.host.car);
    else { this.worn = clamp(this.worn + n); if (this.worn >= 1) this.stop('wreck'); }
  }

  stop(how: How) {
    const o = this.o, run = this.w.run;
    if (!o || !run) return;
    this.o = null; this.how = how; this.tactics = null; this.unmark?.(); this.unmark = null;
    const td = this.td;
    if (td) {
      this.worn = 1 - td.integrity;
      if (!td.down) td.finish(CAUSE[how], this.w.st.host.car ?? run.ride);
      this.linger = 4;
    }
    for (const f of this.offs.splice(0)) f();
    this.d.halt();
    if (o.caught) o.caught(how); else run.winFor(this, how, o.lines?.yield ? { finale: [this.name, this.w.pick(o.lines.yield)] } : {});
  }

  drop() {
    if (!this.o) return;
    this.o = null; this.tactics = null; this.unmark?.(); this.unmark = null;
    this.release();
    this.d.hold(false);
  }

  leave() {
    this.drop(); this.release();
    if (this.person || this.gone) return;
    this.lead = 0; this.how = null;
    this.d.hold(false);
    this.d.speed = 13;
    this.d.go(this.w.chart.escape(this.at, this.v.yaw, this.w.me, 'direct', 600, this.w.rng));
  }

  shout(line: Line) { if (this.gap < 70) shout(this.w.ctx, this.v, this.name, this.w.pick(line)); }
  puff(kind: FxKind, count = 14, color?: string) {
    const p = this.v.position;
    this.w.ctx.services.fx?.burst(kind, { x: p.x, y: p.y + this.v.size.y, z: p.z }, kind === 'smoke' && !color ? crashSmoke(count) : { count, scale: 1, ...(color ? { color } : {}) });
  }

  climbOut(done: (p: Person | null) => void = () => {}) {
    if (this.out) { done(this.person); return; }
    this.out = true;
    const { st, ctx } = this.w, v = this.v;
    let waited = 0, called = false, state: 'wait' | 'climb' | 'over' = 'wait';
    const finish = () => { state = 'over'; this.climbed = true; if (!called) { called = true; if (!this.sent) done(this.person && st.people.includes(this.person) ? this.person : null); } };
    let climb: { update(dt: number): boolean; end(): void } | null = null;
    const clear = (q: XZ) => dist(q, this.w.me) > 3 && !st.host.sites.blocked(q, 0.3) && !ctx.services.vehicles.near(q[0], q[1], 1.6).some((o) => o !== v);
    this.w.every((dt) => {
      if (state === 'over') return;
      if (!st.alive(v)) { finish(); return; }
      if (state === 'climb') {
        if (this.person?.ch && !climb!.update(dt)) return;
        climb!.end();
        const p = this.person!;
        delete (p as Partial<Person>).update;
        if (p.ch) { p.place([p.pos[0], p.pos[1]], v.yaw); p.ch.play('idle', 0); p.ch.update(0); p.face = () => this.w.me; }
        this.w.sound('car_door', this.at, 0.7);
        finish(); return;
      }
      waited += dt;
      if ((Math.abs(v.speed) > 1 || this.d.state === 'halt') && waited < 5) return;
      if (this.sent) { finish(); return; }
      let door = ownDoor(ctx, v, (q) => !clear(q));
      if (!door && this.gap >= 45 && this.gap < 90 && Math.abs(v.speed) < 1.5) { door = carDoor(ctx, v); if (door && !clear([door.at.x, door.at.z])) door = null; }
      if (door) {
        const p = this.w.person(this.name, [door.at.x, door.at.z], v.yaw, { look: this.look, role: 'foe' });
        climb = p.ch ? door.climb(p.ch, true) : null;
        if (climb) {
          this.person = p; v.unoccupied = true; state = 'climb';
          p.update = () => {};
          this.w.sound('car_door_open', this.at, 0.7);
          return;
        }
        st.drop(p);
      }
      const W = v.size.x / 2 + 0.7, L = v.size.z / 2 + 0.9;
      const spot = [local(v, -W, 0.3), local(v, W, 0.3), local(v, 0, -L), local(v, 0, L)].find(clear);
      if (spot && this.gap < 90) {
        this.person = this.w.person(this.name, spot, v.yaw, { look: this.look, role: 'foe' });
        this.person.face = () => this.w.me;
        v.unoccupied = true; v.doors?.use('driver', { sound: false });
        this.w.sound('car_door', this.at, 0.7);
      }
      finish();
    });
  }

  private release() {
    for (const f of this.offs.splice(0)) f();
    if (this.td) { this.worn = 1 - this.td.integrity; this.td.release(); this.td = null; }
    this.linger = 0;
  }

  unmark: (() => void) | null = null;

  settle() {
    const v = this.v;
    if (v.kinematic) v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0); else v.control(0, 0, 1);
    this.d.state = 'parked'; this.d.arrived = false; v.indicator = null;
  }

  retire() {
    if (this.gone || this.sent) return;
    this.sent = true; this.queue = null; this.lead = 0;
    this.drop(); this.release();
    this.d.hold(false);
  }
  driveOff() {
    const calm = !!this.how || !!this.person;
    this.d.hold(false);
    this.d.speed = calm ? 11 : 13;
    const way = (calm ? this.w.chart.flee(this.at, this.v.yaw, this.w.me, 'direct', 600, this.w.rng) : null) ?? this.w.chart.escape(this.at, this.v.yaw, this.w.me, 'direct', 600, this.w.rng);
    this.d.go(way, { calm: false });
    this.calming = calm;
  }
  roll(dt: number) {
    if (this.gone) return;
    if (this.calming && this.v.speed > 8 && this.gap > 30 && !this.d.recovering) { this.calming = false; this.d.go(this.d.path, { calm: true }); }
    this.d.tick(dt);
  }
  private calming = false;
  get climbing() { return this.out && !this.climbed; }
  private climbed = false;
  dispose() { this.release(); this.gone = true; this.o = null; }

  tick(dt: number) {
    if (this.gone) return;
    if (!this.w.st.alive(this.v)) {
      const o = this.o; this.dispose();
      if (o) { if (o.escaped) o.escaped(); else this.w.run?.fail(`${this.name} slipped away`); }
      return;
    }
    if (this.linger > 0 && (this.linger -= dt) <= 0) this.release();
    if (this.lead > 0) {
      const mine = Math.max(0, this.w.st.host.car?.speed ?? 0), gap = this.gap;
      this.d.speed = clamp(mine + (this.lead - gap) * 0.35, 3, 16);
    }
    if (this.queue) { if (this.w.run) this.queue = null; else this.makeWay(dt); }
    if (this.o) this.hunt(dt);
    this.d.tick(dt);
  }

  private hunt(dt: number) {
    const o = this.o!, run = this.w.run!, td = this.td, now = this.w.st.host.car, car = roadworthy(now) ? now : null, calm = this.spared, gap = this.gap;
    this.t += dt; this.rest -= dt;
    if (td?.down) { const c = td.cause!; this.stop(c === 'surrender' ? 'yield' : c === 'wreck' && this.lastPit ? 'pit' : c); return; }
    if (car && !calm && !this.busy && (o.ram ?? 1) > 0) {
      const r = ramming(this.v, car);
      if (r) this.owed += RAM[r] * (o.ram ?? 1) * dt;
      for (; this.owed >= 0.02 && this.o; this.owed -= 0.02) this.hurt(0.02);
      if (!this.o || td?.down) return;
    }
    const sp = car ? car.speed : 0;
    this.pace = sp > this.pace ? Math.min(sp, this.pace + 8 * dt) : Math.max(0, this.pace - 2.5 * dt);
    const fixed = o.cruise?.();
    const p: PaceIn = { style: o.style ?? 'direct', level: LEVEL, gap, integrity: this.integrity, pace: this.pace, scale: (o.pace ?? 0.95) * rideScale(run.ride.kind) * this.boost, t: this.t };
    const T = this.tactics!;
    this.d.speed = car ? T.pace(p) : 5;
    if (!this.busy) {
      const trick = T.tick(dt, this.d, p);
      if (trick) {
        const call = TRICK_CALLS[trick as Trick];
        if (call && fixed == null) run.flash(`${call[0]} ${call[1]}`);
        this.v.honk?.();
        o.trick?.(trick);
        if (!this.o) return;
      }
    }
    const worn = td?.pace ?? 1;
    let want = fixed != null ? fixed : this.d.speed * worn;
    if (fixed == null && car && this.boost < 0.8) want = Math.max(want, 11.5);
    this.d.speed = Math.max(0, Math.min(this.cap, want));

    const held = !!car && !calm && this.t > 4 && gap < 9 && Math.abs(this.v.speed) < 2.5 && this.cap > 3 && !this.busy && !(td && td.hold > 0);
    this.wedged = held ? this.wedged + dt : Math.max(0, this.wedged - dt * 0.5);
    if (this.wedged > 4) { this.stop('pin'); return; }

    if (this.d.final && this.d.arrived) {
      if (o.arrived) o.arrived(); else { this.leave(); run.fail(`${this.name} got away`); }
      return;
    }
    const l = this.leash;
    if (!l) { this.lost = 0; return; }
    this.lost = gap > l.far ? this.lost + dt : Math.max(0, this.lost - dt * 2);
    if (this.lost > 0.5 && !this.warned) { this.warned = true; run.toast('Losing them! Close the gap', 3); run.s.eco.cue('error', 0.5); }
    if (this.lost <= 0) this.warned = false;
    if (this.lost >= l.seconds) {
      if (o.escaped) o.escaped(); else { this.leave(); run.fail(`${this.name} got away`); }
    }
  }
}
