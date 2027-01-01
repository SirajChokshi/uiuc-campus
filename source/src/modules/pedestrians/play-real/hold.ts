import { peacefulSpares } from '../../player/peaceful-start/start.ts';
import { keptLook } from '../people-pdata9/persona.ts';
import type { V3 } from '../../../core/physics.ts';
import { refuseBy } from '../../../core/peaceful-vehicles.ts';
import { isSeatActivity } from '../../characters/climb/indoor/names.ts';
import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ActorBody, type Cast } from '../actors/cast.ts';
import type { Borrower, Loan } from '../actors/host.ts';
import type { Agent } from '../agent.ts';
import type { Actor, ActorOptions, ActorPoint, DismissOptions, HitCause, NpcOptions } from '../api.ts';
import type { Sim } from '../sim.ts';
import type { CastBridge, CastHold, CastRules } from './api.ts';
import { attach, leading, leads, Homeward, Post, rise, seated } from './post.ts';

type Done = (ok: boolean) => void;
interface Order { kind: string; asked?: V3; to?: V3; speed?: number; within?: number; run?: boolean; leash?: number; who?: () => ActorPoint; lines?: string[]; dist?: number; time?: number; done?: Done; direct?: boolean }
interface Car { v: Vehicle; x: number; z: number; speed: number }
interface Going { done: Done; result: Promise<boolean> }
interface Inner {
  cast: Cast; opts: ActorOptions; order: Order; lent: Order | null; going: Going | null; ride: unknown; loan: unknown;
  hurtKind: string | null; passage: unknown; idleAnim: Anim; faceAt: { x: number; z: number } | null; inside: string | null;
  sense(dt: number): void; cancel(): void; vanish(): void; recover(): void;
}

const later = () => { let done!: Done; const p = new Promise<boolean>((r) => (done = r)); return { p, done }; };
const STILL = new Set<string>(['sit', 'drive', 'ride', 'ride_stand', 'down']);
const SOCIAL = new Set<string>(['idle', 'talk', 'wave', 'interact']);
const LONGEST = 120;

interface Waiting { run(): void; drop(): void }

class Hold implements CastHold {
  kept = false;
  sinceRide = 99;
  private a: ActorBody; private i: Inner; private rules: CastRules;
  private raw: Required<Actor> & { hit: ActorBody['hit']; borrow: ActorBody['borrow']; sense(dt: number): void };
  private road: boolean | null = null;
  private car: Vehicle | undefined;
  private waiting: Waiting | null = null;
  private jump: (() => void) | null = null;
  private pose: Anim | null = null;
  private gone: ReturnType<typeof later> | null = null;
  private bye: DismissOptions = {};
  private leaving = false;
  private held = 0;
  private rest = 1;
  private home: { at: V3; yaw: number; pose: Anim } | null;
  private inside = false;
  private post: Post | null = null;
  private homing = false;
  private seat: { way: Homeward; yaw: number; pose: Anim } | null = null;
  private led: Loan | null = null;

  constructor(a: ActorBody, rules: CastRules, home: { at: V3; yaw: number; pose: Anim } | null, posted = false) {
    this.a = a; this.i = a as unknown as Inner; this.rules = rules; this.home = home;
    const i = this.i, b = a.body;
    const raw = (this.raw = {
      walkTo: a.walkTo.bind(a), lead: a.lead.bind(a), follow: a.follow.bind(a), flee: a.flee.bind(a), stop: a.stop.bind(a),
      face: a.face.bind(a), play: a.play.bind(a), say: a.say.bind(a), remove: a.remove.bind(a), enter: a.enter.bind(a),
      exit: a.exit.bind(a), dismiss: a.dismiss.bind(a), teleport: a.teleport.bind(a),
      hit: a.hit.bind(a), borrow: a.borrow.bind(a), sense: i.sense.bind(a),
    } as typeof this.raw);

    const told = i.opts.onHit, own = this.i.opts;
    const open = () => (this.rules.off() ? !own.invulnerable : this.road !== null ? this.road : this.lent || this.rules.open());
    const crime = () => (this.rules.off() || this.own() ? own.crime !== false : this.rules.crime());
    const opts: ActorOptions = { ...own };
    Object.defineProperties(opts, {
      invulnerable: { get: () => !open(), enumerable: true, configurable: true },
      crime: { get: crime, enumerable: true, configurable: true },
    });
    opts.onHit = (h) => { told?.(h); if (!this.rules.off()) this.rules.struck({ cause: h.cause, byPlayer: h.byPlayer, speed: h.speed, vehicle: this.car }); };
    i.opts = opts;
    if (b.npc) Object.defineProperty(b.npc.opts, 'invulnerable', { get: () => !open(), enumerable: true, configurable: true });

    i.sense = (dt) => this.sense(dt);
    if (posted) this.post = new Post(a, { walk: raw.walkTo, stop: () => this.within(raw.stop), sense: (dt) => this.sense(dt), kept: () => this.kept });
    a.hit = (vx, vz, by, cause: HitCause, speed, v) => {
      if (refuseBy(cause, v, 'mission')) return;
      if (this.rules.off()) {
        if (peacefulSpares(cause)) return;
        if (this.post && !this.post.awake) { this.flinch(by, cause, speed, v); return; }
        raw.hit(vx, vz, by, cause, speed, v); return;
      }
      if (peacefulSpares(cause)) return;
      if (this.post && !this.post.awake) {
        if (!this.post.can()) { this.flinch(by, cause, speed, v); return; }
        this.post.wake();
      } else this.rouse();
      if (i.going && !i.ride && !i.passage) this.recall();
      this.car = v;
      try { raw.hit(vx, vz, by, cause, speed, v); } finally { this.car = undefined; }
    };
    a.borrow = (who) => this.borrow(who);
    leads.set(a, () => { if (!this.led) return false; this.led.giveBack(); return true; });

    a.walkTo = (at, o) => this.order(() => raw.walkTo(at, o));
    a.lead = (at, o) => this.order(() => raw.lead(at, o));
    a.flee = (from, o) => this.order(() => raw.flee(from, o));
    a.enter = (v, o) => (this.inside || i.cast.ticking ? raw.enter(v, o) : this.order(() => raw.enter(v, o)));
    a.follow = (t, o) => { void this.order(() => { raw.follow(t, o); return Promise.resolve(true); }); };
    a.stop = () => { if (this.inside) raw.stop(); else void this.order(() => { raw.stop(); return Promise.resolve(true); }); };
    a.teleport = (at, yaw) => {
      if (this.kept) return;
      this.seat = null;
      if (this.lent && !this.rules.off() && !this.own()) { this.jump = () => raw.teleport(at, yaw); return; }
      raw.teleport(at, yaw);
    };
    a.play = (anim, s) => {
      if (this.kept) return;
      if (this.lent && !this.rules.off() && !this.own()) { if (s === undefined && anim) this.pose = anim; return; }
      raw.play(anim, s);
    };
    a.face = (at) => { if (!this.kept && (!this.lent || this.rules.off() || this.own())) raw.face(at); };
    a.say = (t) => { if (!this.kept || i.cast.ticking) raw.say(t); };
    a.remove = () => {
      if (!a.alive) return;
      if (this.inside) { raw.remove(); this.gone?.done(true); return; }
      if (this.kept) return;
      if (this.adopt()) return;
      raw.remove();
    };
    a.dismiss = (o = {}) => {
      if (!a.alive) return Promise.resolve(false);
      if (this.gone) return this.gone.p;
      if (!i.going && this.adopt()) { this.bye = o ?? {}; return this.gone!.p; }
      return raw.dismiss(o);
    };
    const vanish = i.vanish.bind(a), recover = i.recover.bind(a);
    i.vanish = () => this.within(vanish);
    i.recover = () => this.within(recover);
  }

  private own() { return !this.kept && !!this.rules.own?.(); }
  private flinch(by: boolean, cause: HitCause, speed: number, v?: Vehicle) {
    const b = this.a.body, n = b.npc!;
    n.react = 0.6; n.reactAnim = 'hit';
    if (this.i.opts.crime !== false) this.i.cast.world.onHit(b, by, cause, speed, v);
    this.i.opts.onHit?.({ cause, byPlayer: by, speed, hits: b.hits });
  }
  private rouse() {
    const i = this.i, b = this.a.body;
    if (this.post || i.loan || i.ride || i.hurtKind || i.order.kind !== 'idle' || !seated(i.idleAnim)) return;
    this.seat = { way: new Homeward(this.a, b.position), yaw: b.yaw, pose: i.idleAnim };
    rise(this.a);
    if (this.homing) return;
    this.homing = true;
    const tick = this.a.tick.bind(this.a);
    this.a.tick = (dt) => {
      tick(dt);
      const seat = this.seat;
      if (seat && this.a.alive && !this.kept && !i.going && seat.way.step(dt, this.raw.walkTo, () => this.within(this.raw.stop))) {
        this.seat = null; b.yaw = b.face = seat.yaw; this.raw.play(seat.pose);
      }
    };
  }

  private within<T>(f: () => T): T { const was = this.inside; this.inside = true; try { return f(); } finally { this.inside = was; } }

  get look() { return keptLook(this.a.body); }
  get lent() { return !!this.i.loan && !this.led; }
  get hurt() { const k = this.i.hurtKind; return this.lent || (!!k && k !== 'dodge'); }
  get hidden() { return this.a.hidden || this.a.body.sheltered; }
  get doing() { return this.led ? 'walk' : this.i.going ? 'go' : (this.i.lent ?? this.i.order).kind; }
  get goal() { const o = this.i.order; return o.kind === 'walk' || o.kind === 'lead' ? o.to ?? null : null; }

  private order(run: () => Promise<boolean>): Promise<boolean> {
    if (this.kept) return Promise.resolve(false);
    this.seat = null;
    if (this.rules.off()) return run();
    if (this.own() || this.led) { this.waiting?.drop(); this.waiting = this.pose = null; return run(); }
    if (!this.i.loan) { this.flush(); return run(); }
    this.pose = null;
    return this.wait(run);
  }
  private wait(run: () => Promise<boolean>, done?: Done): Promise<boolean> {
    this.waiting?.drop();
    const w = later(), end: Done = (ok) => { w.done(ok); done?.(ok); };
    this.waiting = { run: () => { run().then(end, () => end(false)); }, drop: () => end(false) };
    return w.p;
  }
  private flush() {
    const j = this.jump, w = this.waiting, pose = this.pose;
    if (!j && !w && !pose) return;
    this.jump = this.waiting = this.pose = null;
    if (this.kept || !this.a.alive) { w?.drop(); return; }
    j?.(); w?.run();
    if (pose) this.raw.play(pose);
  }

  private borrow(who: Borrower): Loan | null {
    if (this.rules.off()) return this.post ? null : this.raw.borrow(who);
    if (this.own()) return this.raw.borrow(who);
    if (who.hit && !this.post && !this.kept) {
      if (!this.rules.open()) return null;
      const loan = this.raw.borrow({ tick: (dt) => who.tick(dt), hit: () => false, ended: (why) => { this.led = null; leading.delete(this.a); who.ended(why); } });
      if (loan) leading.add(this.a);
      return (this.led = loan);
    }
    if (this.post && !this.post.awake) {
      if (!this.post.can() || !this.rules.open()) return null;
      this.post.wake();
    } else if (this.rules.open()) this.rouse();
    const i = this.i, was = i.going;
    if (was && !i.passage && !i.ride && this.rules.open()) this.recall();
    const o = i.order, pose = i.idleAnim;
    let carry: (() => Promise<boolean>) | null = null;
    if (o.kind === 'walk' && o.asked) { const at = { ...o.asked }, opt = { speed: o.speed, within: o.within, ...(o.direct ? { direct: true } : {}) }; carry = () => this.raw.walkTo(at, opt); }
    else if (o.kind === 'lead' && o.to) { const at = { ...o.to }, opt = { speed: o.speed, run: o.run, within: o.within, leash: o.leash, follower: o.who, lines: o.lines }; carry = () => this.raw.lead!(at, opt); }
    const done = carry ? o.done : undefined;
    if (done) o.done = () => {};
    const loan = this.raw.borrow({
      tick: (dt) => who.tick(dt),
      ...(who.hit ? { hit: (h, vx, vz) => who.hit!(h, vx, vz) } : {}),
      ended: (why) => { this.held = 0; if (!this.waiting && !this.kept && pose !== 'idle' && o.kind === 'idle') this.pose ??= pose; who.ended(why); },
    });
    if (!loan) { if (done) o.done = done; return null; }
    this.held = 0;
    if (carry && done) { if (this.kept) done(false); else void this.wait(carry, done); }
    return loan;
  }

  private sense(dt: number) {
    const asleep = !!this.post && !this.post.awake;
    if (this.rules.off() || this.own()) { if (!asleep) this.raw.sense(dt); return; }
    const p = this.a.position;
    let car: Car | null = null;
    for (const c of this.i.cast.cars as Car[]) if (c.v.driver === 'player' && Math.abs(c.speed) >= 2.2 && Math.abs(c.x - p.x) < 60 && Math.abs(c.z - p.z) < 60) { car = c; break; }
    if (!car) { if (!asleep) this.raw.sense(dt); return; }
    this.road = this.rules.open() && this.rules.road(car.v, Math.abs(car.speed));
    if (asleep && !this.road) { this.road = null; return; }
    if (this.road && this.i.going) {
      const g = this.i.going; this.i.going = null;
      const before = this.i.hurtKind;
      try { this.raw.sense(dt); } finally { if (!this.i.going) this.i.going = g; this.road = null; }
      if (this.i.hurtKind !== before && this.hurt) this.recall();
      return;
    }
    try { this.raw.sense(dt); } finally { this.road = null; }
  }

  private adopt() {
    if (this.i.ride || this.a.hidden || this.i.passage || !this.rules.keep()) return false;
    this.kept = true; this.gone = later();
    this.waiting?.drop(); this.waiting = this.jump = this.pose = null;
    this.i.lent = null;
    if (!this.i.loan) { this.i.cancel(); this.i.faceAt = null; }
    return true;
  }
  private recall() {
    const g = this.i.going;
    if (!g) return;
    this.i.going = null; this.i.cancel(); this.i.faceAt = null;
    this.kept = true; this.leaving = false;
    if (!this.gone) { this.gone = later(); void this.gone.p.then(g.done); }
  }

  keep() { return this.kept || (this.a.alive && !this.i.going && this.adopt()); }
  leave(run: boolean) {
    if (!this.kept || this.leaving || this.hurt || !this.a.alive) return;
    this.leaving = true;
    const g = this.gone;
    void this.within(() => this.raw.dismiss!({ ...this.bye, delay: 0, run: run || this.bye.run })).then((ok) => { if (!this.a.alive) g?.done(ok); });
  }
  drop() { this.within(() => this.raw.remove()); this.gone?.done(false); }

  tick(dt: number) {
    const i = this.i;
    this.sinceRide = i.ride || i.order.kind === 'board' ? 0 : this.sinceRide + dt;
    if (this.lent) {
      if ((this.held += dt) > LONGEST) this.raw.stop();
      return;
    }
    if (this.waiting || this.jump || this.pose) this.flush();
    const h = this.home;
    if (h && (this.rest -= dt) <= 0 && !this.kept && !this.hurt && i.order.kind === 'idle' && !i.going) {
      const p = this.a.position;
      if (Math.hypot(p.x - h.at.x, p.z - h.at.z) > 0.6) {
        this.rest = 4;
        void this.raw.walkTo(h.at, { speed: 1.4, within: 0.3 }).then(() => { if (!this.kept && this.a.alive) { this.a.body.face = h.yaw; this.raw.play(h.pose); } });
      }
    }
  }
}

const posts = new WeakMap<Actor, { at: V3; yaw: number; pose: Anim }>();
const fixed = new WeakSet<Actor>();

export function castBridge(sim: Sim): CastBridge {
  let cast: Cast | null = null;
  const learn = (a: Actor | null) => { if (a instanceof ActorBody) cast = (a as unknown as Inner).cast; return a; };
  return {
    hold: (actor, rules) => (actor instanceof ActorBody && actor.alive ? (learn(actor), new Hold(actor, rules, posts.get(actor) ?? null, fixed.has(actor))) : null),
    post(at, yaw, opts, place, spawn) {
      if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z)) return null;
      if (!cast) learn(spawn(at, yaw, { indoor: false, greet: false }))?.remove();
      if (!cast) return null;
      const n = sim.npcs.length, off = place(at, yaw, opts), b = sim.npcs[sim.npcs.length - 1];
      if (sim.npcs.length !== n + 1 || !b?.npc || b.npc.actor) { off?.(); return null; }
      const a = attach(cast, b);
      fixed.add(a);
      return a;
    },
    stand(at, yaw, opts, spawn) {
      const anim = opts.anim ?? 'idle';
      if (!at || !Number.isFinite(at.x) || !Number.isFinite(at.z) || opts.indoor || opts.anyFloor || opts.reserved) return null;
      if (STILL.has(anim) || isSeatActivity(anim) || sim.obs.buildingAt(at.x, at.z)) return null;
      const greet = opts.greet ?? (anim !== 'sit_ground' && SOCIAL.has(anim));
      const actor = spawn({ x: at.x, y: at.y, z: at.z }, yaw, { ...opts, indoor: false, greet });
      if (!(actor instanceof ActorBody)) return null;
      const b: Agent = actor.body;
      if (Math.hypot(b.position.x - at.x, b.position.z - at.z) > 0.01) {
        if (Math.hypot(b.position.x - at.x, b.position.z - at.z) > 3) { actor.remove(); return null; }
        b.position.x = at.x; b.position.z = at.z;
      }
      if (Number.isFinite(at.y) && Math.abs(at.y - b.position.y) < 1.5) b.position.y = at.y;
      posts.set(actor, { at: { ...b.position }, yaw, pose: anim });
      return actor;
    },
  };
}
