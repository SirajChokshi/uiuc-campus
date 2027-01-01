import type { Fray } from '../fray/index.ts';
import { paced as brisk } from '../entry-defend/pace.ts';
import type { Arena, Coming, Puppet, Sight, Slip } from '../brawl/api.ts';
import { Mind } from '../brawl/mind.ts';
import { pushIn, shown, went } from '../brawl/moves.ts';
import { lieFor, paceSpin, riseWay, spinLands } from '../entry-recoil/falls.ts';
import { landing } from '../entry-tactics/landing.ts';
import { planSlip } from '../entry-defend/slip.ts';
import { Terms } from '../entry-defend/retune.ts';
import { taken } from '../entry-attack/blows.ts';
import { keepWay } from '../entry-attack/takes.ts';
import { bystanderReel } from '../ncarin2/reel.ts';
import type { V3 } from '../../../core/physics.ts';
import type { BrawlClip, BrawlClipInfo, BrawlMove, BrawlPose, Character } from '../../characters/api.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import { Boxer } from '../entry-foes/boxer.ts';
import { asideWay, fallFor, fallsThatWay } from '../ncarin2/topple.ts';
import type { EngageOptions, Fighter, FighterState, MeleeBody, MeleeEnd, MeleeOutcome } from './api.ts';
import { Spar, ordinary } from '../bugwalk/spar.ts';
import { Footing, room, type Ground } from './footing.ts';
import { outOfReach, Perched } from '../entry-stance/perched.ts';
import { Shut } from '../entry-counter/barrier.ts';
import { FOE_MOVES, STREET, TIERS, absorb, clamp, glide, grit, guardHit, paced, reaction, recover, warning, wayOf, wrap, yawOf, type Grit, type Move, type Tier, type Way } from './rules.ts';

const num = (v: number | undefined, d: number, lo: number, hi: number) => (v !== undefined && Number.isFinite(v) ? clamp(v, lo, hi) : d);

export class Doll {
  pose: BrawlPose | null = null;
  private c: Character | null = null;
  private move: BrawlMove | null = null;
  stance: BrawlPose['stance'] = 'none';
  t = 0;
  get showing() { return this.move?.seconds ?? 0; }
  look: V3 | null = null;
  weary = 0;
  bind(c: Character | null) {
    if (c === this.c) return;
    this.pose?.drop();
    this.c = c; this.pose = c?.brawl?.() ?? null;
    if (this.pose && this.move && (this.move.hold || this.t < this.move.seconds)) this.pose.play(this.move);
  }
  play(m: BrawlMove | null) { this.move = m; this.t = 0; this.pose?.play(m); }
  info(c: BrawlClip): BrawlClipInfo | undefined { return this.pose?.info(c); }
  run(dt: number) {
    this.t += dt;
    const p = this.pose;
    if (p) { p.stance = this.stance; p.t = this.t; p.look = this.look; p.weary = this.weary; }
  }
  free() { if (this.pose) { this.pose.play(null); this.pose.stance = 'none'; this.pose.look = null; this.pose.weary = 0; } this.pose = null; this.c = null; this.move = null; this.stance = 'none'; }
}

export type Landed = 'hit' | 'evaded' | 'blocked' | 'soaked' | 'miss';

export interface Ring extends Arena {
  readonly me: V3;
  readonly rng: () => number;
  readonly open: boolean;
  turn(f: Foe): boolean;
  seize(f: Foe): boolean;
  done(f: Foe, rest: number): void;
  others(): readonly Foe[];
  winds(f: Foe, m: Move, impact: number): void;
  swings(f: Foe, m: Move, lead: number): void;
  lands(f: Foe, m: Move): Landed;
  point(zone: 'head' | 'body', out: V3): V3;
  health(): number;
  end(f: Foe, why: MeleeEnd): void;
  leave(f: Foe, how: 'flee' | 'leave'): void;
  coming?(f: Foe): boolean;
  readonly fleeing?: boolean;
  sight?(): Sight;
  slipped?(f: Foe, way: Slip, dx: number, dz: number): void;
  readonly fray?: Fray;
}
const BLIND: Sight = { action: 'guard', raised: 0, stamina: 100, health: 100, sinceDodge: 9 };

const QUARTER: Record<Way, number> = { forward: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 };

export const FALL = 0.95, LIE = 1.0, RISE = 1.25;

export class Foe implements Fighter, Puppet {
  readonly ped: Ped;
  readonly actor?: Actor;
  readonly body: MeleeBody;
  readonly scripted: boolean;
  readonly timid: boolean;
  readonly done: Promise<MeleeEnd>;
  private finish!: (w: MeleeEnd) => void;
  ended = false;
  state: FighterState = 'approach';
  readonly g: Grit;
  tier: Tier;
  damage = 6; crime = false; leash = 35; downFor = 6; spare = 20; passive = false; releaseOnKo = false; takeOpening = false;
  readonly doll = new Doll();
  move: Move = FOE_MOVES[0];
  t = 0;
  freeze = 0;
  guarding = false;
  private ring: Ring;
  len = 0; private lead = 0.45; private swung = false;
  wait: number; private side: number; private flip = 2;
  private vx = 0; private vz = 0;
  private px = 0; private pz = 0; private push = 0; private pushFor = 0.3;
  private way: Way = 'back';
  cover = 0;
  private stuck = 0; private pressing = 0; private thrown = 0; private blows = 0;
  leeway = 3;
  private cool = 0;
  private seasoned = false;
  private risen = 0;
  exposed = 0;
  private answer = -1;
  braced = false;
  private again = false; private chained = false;
  went: Landed = 'miss';
  private aim = { x: 0, y: 0, z: 0 };
  private eyes = { x: 0, y: 0, z: 0 };

  constructor(ring: Ring, body: MeleeBody, ped: Ped, o: { scripted: boolean; actor?: Actor; timid?: boolean; ground?: Ground; inside?: boolean }, opts: EngageOptions) {
    this.ground = o.ground; this.feet = o.ground?.floorAt ? new Footing(o.ground, body, !!o.inside) : null;
    this.shut = this.feet?.keeps && !o.inside ? new Shut(ring.world, o.ground!) : null;
    this.ring = ring; this.body = body; this.ped = ped; this.actor = o.actor; this.scripted = o.scripted; this.timid = !!o.timid;
    this.mind = Mind.of(this, { body, scripted: o.scripted, timid: !!o.timid, opts, rng: ring.rng }, ring.fray && ((w, p) => ring.fray!.profile(w, p)));
    this.tier = this.mind?.profile.tier ?? ordinary(o.scripted ? TIERS[opts.difficulty ?? 'normal'] ?? TIERS.normal : STREET, o, body);
    if (this.mind?.profile.level === 'hard') this.spare = 0;
    this.g = grit(num(opts.health, this.tier.health, 1, 5000), num(opts.poise, 60, 1, 5000));
    this.crime = opts.crime ?? !o.actor;
    this.done = new Promise((r) => (this.finish = r));
    this.terms = new Terms(opts, o.scripted);
    this.tune(opts, true);
    this.wait = 0.45 + ring.rng() * 0.5;
    this.side = ring.rng() < 0.5 ? -1 : 1;
  }
  private terms: Terms;
  tune(o: EngageOptions, first = false) {
    const way = first ? null : this.terms.change(this, o);
    if (way) { this.spar = way.spar; this.boxer = way.boxer; this.again = false; }
    if (o.difficulty && TIERS[o.difficulty] && !this.mind) this.tier = ordinary(TIERS[o.difficulty], this, this.body);
    if (first || o.difficulty || o.damage !== undefined) this.damage = num(o.damage, this.tier.damage, 0, 100);
    if (!first && o.health !== undefined) this.g.health = this.g.maxHealth = num(o.health, this.g.maxHealth, 1, 5000);
    if (!first && o.poise !== undefined) this.g.poise = this.g.maxPoise = num(o.poise, this.g.maxPoise, 1, 5000);
    if (o.crime !== undefined) this.crime = o.crime;
    this.leash = num(o.leash, this.leash, 5, 500); this.downFor = num(o.downFor, this.downFor, 0.5, 600); this.spare = num(o.spare, this.spare, 0, 100);
    this.civilian = o.civilian ?? this.civilian;
    this.passive = o.passive ?? this.passive; this.releaseOnKo = o.releaseOnKo ?? this.releaseOnKo; this.takeOpening = o.takeOpening ?? this.takeOpening;
    if (!this.mind) this.spar ??= Spar.of(this);
    if (o.boxer) this.boxer ??= Boxer.of(this.tier, this.body);
  }
  get position() { return this.body.position; }
  get health() { return this.g.health; }
  get maxHealth() { return this.g.maxHealth; }
  get poise() { return this.g.poise; }
  get maxPoise() { return this.g.maxPoise; }
  get dist() { const p = this.position, m = this.ring.me; return Math.hypot(m.x - p.x, m.z - p.z); }
  get up() { return !this.ended && this.state !== 'down' && this.state !== 'out' && this.state !== 'rising'; }
  get attacking() { return this.state === 'windup' || this.state === 'strike'; }
  get ready() { return this.up && this.state === 'circle' && this.wait <= 0 && this.exposed <= 0 && this.willing && !this.beyond; }
  private get beyond() { return outOfReach(this.ring.me, this.position) || !!this.shut?.out; }
  private shut: Shut | null;
  private perch = new Perched();
  private get willing() { return !this.passive && !this.timid && this.ring.open && (this.spare <= 0 || this.ring.health() >= this.spare); }
  release() { if (!this.ended) this.ring.end(this, 'released'); else this.close('released'); }

  set(s: FighterState, len = 0) {
    this.t = 0; this.len = len; this.taunting = 0; this.answer = -1;
    if (s !== 'windup' && s !== 'strike') this.braced = this.again = false;
    if (s !== 'windup' && s !== 'strike') this.ring.done(this, s === 'stagger' ? 0.35 : 0.5 + this.ring.rng() * 0.5);
    if (s === this.state) return;
    this.state = s;
    this.body.changed?.(s);
  }

  close(why: MeleeEnd) {
    if (this.closed) return;
    this.closed = true; this.ended = true;
    this.doll.free();
    this.body.back?.(why);
    this.finish(why);
  }
  closed = false;
  settle(why: MeleeEnd) { this.ended = true; this.finish(why); }

  private turn(to: number, rate: number, dt: number) {
    const d = wrap(to - this.body.yaw), m = Math.min(Math.abs(d), (Math.abs(d) * rate + 1) * dt);
    this.body.yaw = wrap(this.body.yaw + Math.sign(d) * m);
  }
  private carry(dx: number, dz: number, dist: number, dur: number, clip?: BrawlClip) {
    const rec = clip ? this.doll.info(clip)?.travel : undefined;
    this.px = dx; this.pz = dz; this.push = rec ? clamp(rec, dist * 0.7, dist * 1.4) : dist; this.pushFor = dur; this.pt = 0; this.rid = rec ? 0 : -1;
  }
  private rid = -1;

  spacing(m: Move) { return spacingFor(this.doll.pose?.info(m.clip).reach ?? 0.68); }

  get exposedNow() { return this.exposed > 0; }
  get left() { return this.len - this.t; }
  get size() { return this.doll.pose?.scale ?? 1; }
  get warning() { return this.lead; }
  private ground: Ground | undefined;
  private feet: Footing | null;
  walk(vx: number, vz: number, dt: number) { this.shift(vx, vz, dt); }
  drive(dx: number, dz: number, far: number, over: number) { this.carry(dx, dz, far, over); }
  private shift(vx: number, vz: number, dt: number) { if (this.feet) this.feet.move(vx, vz, dt); else this.body.move(vx, vz, dt); }

  hit(m: Move, dx: number, dz: number, across: [number, number], o: { finisher: boolean; counter: boolean; bonus?: boolean;   paid?: boolean }): { outcome: MeleeOutcome; damage: number } {
    const X = this.ring.fray;
    if (!X) return this.meet(m, dx, dz, across, o);
    const r = X.hit(this, m, o, (mm, oo, how) => (how ? this.take(mm, dx, dz, across, oo, how) : this.meet(mm, dx, dz, across, oo)));
    X.struck(this, m, r);
    return r;
  }
  private meet(m: Move, dx: number, dz: number, across: [number, number], o: Parameters<Foe['hit']>[4]): { outcome: MeleeOutcome; damage: number } {
    if (this.mind && this.willing && !o.paid) return this.mind.hit(m, o, (mm, oo, how) => this.take(mm, dx, dz, across, oo, how));
    return this.spar && this.willing ? this.spar.hit(this, m, o, (mm, oo) => this.take(mm, dx, dz, across, oo)) : this.boxer && this.willing ? this.boxer.hit(this, m, o, (mm, oo) => this.take(mm, dx, dz, across, oo)) : this.take(m, dx, dz, across, o);
  }
  private take(m: Move, dx: number, dz: number, across: [number, number], o: Parameters<Foe['hit']>[4], how?: 'block' | 'take'): { outcome: MeleeOutcome; damage: number } {
    const g = this.g, R = this.ring, T = this.tier, facing = Math.abs(wrap(yawOf(-dx, -dz) - this.body.yaw)) < 1.3;
    let sx = dx + across[0] * 1.3, sz = dz + across[1] * 1.3;
    const n = Math.hypot(sx, sz) || 1; sx /= n; sz /= n;
    const way = wayOf(this.body.yaw, sx, sz);
    this.blows++; this.cool = 0;
    const seasoned = this.willing && T.answer > 0.6, defends = this.willing && facing, earned = o.counter || this.exposed > 0;
    if (defends && this.state === 'windup' && (this.braced || (seasoned && !earned && this.lead - this.t < 0.22))) {
      const r = absorb(g, m, { blocked: true, scale: 2.5 });
      return r.outcome === 'ko' ? this.reel(m, dx, dz, across, sx, sz, r) : r;
    }
    let blocked = how === 'block' && facing;
    if (!how && defends && !earned && (this.state === 'circle' || this.state === 'stagger' || this.state === 'approach')) {
      if (this.answer >= 0) blocked = true;
      else if (this.leeway < 1) {
        blocked = this.cover > 0 || R.rng() < T.answer;
        if (!blocked) this.leeway = 1;
      }
    }
    const r = absorb(g, m, { finisher: o.finisher || (o.counter && !!m.heavy) || (this.timid && (!!m.heavy || this.floors || this.blows >= 2)), counter: o.counter, blocked, scale: earned ? (o.counter ? (o.bonus ? 1.15 : 0.95) : 1.3) : 1 });
    if (!o.paid) brisk(this, m, r, earned);
    if (o.paid && !blocked) { g.health += r.damage; r.outcome = 'stagger'; }
    if (this.timid && r.outcome === 'knockdown') { g.health = 0; r.outcome = 'ko'; }
    if (r.outcome === 'blocked') {
      this.vx = this.vz = 0; this.freeze = 0.04; this.pressing = 0;
      if (this.answer < 0) { this.set('circle'); if (!this.mind) this.answer = 0.12 + R.rng() * 0.1; }
      this.cover = 1; this.guarding = true; this.doll.stance = 'block';
      this.doll.play(shown({ clip: guardHit(way), seconds: 0.35, impact: 0.05 }, m, false, { push: pushIn(this.body.yaw, sx, sz), parry: !!this.mind && m.name !== 'hook' && this.blows % 3 === 0 }));
      this.carry(dx, dz, 0.08, 0.15);
      return r;
    }
    if (!earned) this.leeway--;
    else this.exposed = Math.max(this.exposed, 0.65);
    return this.reel(m, dx, dz, across, sx, sz, r);
  }

  saw(heavy: boolean) {
    if (this.state !== 'circle' || !this.willing || this.exposed > 0 || this.pressing > 0 || this.answer >= 0 || this.dist > 2.2) return;
    if (this.mind) { this.mind.answer('miss'); return; }
    if (this.ring.rng() < this.tier.answer * (heavy ? 1 : 0.5)) { this.answer = 0.1; this.taunting = 0; }
  }

  private reel(m: Move, dx: number, dz: number, across: [number, number], sx: number, sz: number, r: { outcome: MeleeOutcome; damage: number }) {
    const way = wayOf(this.body.yaw, sx, sz);
    this.vx = this.vz = 0; this.freeze = m.stop;
    this.cover = 0; this.guarding = false;
    if (r.outcome === 'stagger') {
      const hard = !!m.heavy, clip = reaction(way, m.zone, hard), k = this.doll.info(clip)?.timing;
      if (this.timid) {
        const b = bystanderReel(clip, m, this.body.yaw, sx, sz);
        this.set('stagger', b.len); this.doll.stance = 'none'; this.doll.play(b.move); this.body.play('idle', 0);
        this.carry(sx, sz, b.far, b.over);
        return r;
      }
      this.len = hard ? 0.8 : m.zone === 'body' ? 0.6 : 0.5;
      this.set('stagger', this.len);
      this.doll.stance = 'guard';
      this.doll.play(shown({ clip, seconds: k ? clamp(k.seconds, this.len, this.len + 0.2) : this.len + 0.05, impact: clamp(k?.impact ?? 0.08, 0.06, 0.15) }, m, false, { push: pushIn(this.body.yaw, sx, sz), broke: !!m.heavy && m.poise === 0 }));
      if (hard) this.carry(sx, sz, 0.7, 0.6, clip); else this.carry(dx, dz, m.push, 0.3);
      this.driven(false);
    } else {
      let { way: down, fx, fz } = fallFor(this.body.yaw, across, dx, dz, sx, sz); this.way = down;
      if (this.way !== 'back' && !fallsThatWay(this.doll.info(`knockdown_${this.way}`))) { this.way = 'back'; fx = dx; fz = dz; }
      let cramped = false;
      const fit = this.feet?.keeps ? landing(this.ground!, this.body, this.way, fx, fz, m.push, this.size, (w) => this.doll.info(`knockdown_${w}`), (x, z) => asideWay(this.way, this.body.yaw, x, z, (w) => fallsThatWay(this.doll.info(`knockdown_${w}`)))) : null;
      if (fit) ({ fx, fz, way: this.way } = fit);
      else if (this.feet?.keeps) {
        const free = (a: number) => room(this.ground!, this.position, fx * Math.cos(a) - fz * Math.sin(a), fx * Math.sin(a) + fz * Math.cos(a), 1.9, 0.45, this.body);
        let best = 0, most = free(0);
        if (most < 1.5) for (const a of [0.6, -0.6, 1.2, -1.2, 1.7, -1.7]) { const r = free(a); if (r > most + 0.3) { most = r; best = a; } if (r > 1.5) break; }
        if (best) { [fx, fz] = [fx * Math.cos(best) - fz * Math.sin(best), fx * Math.sin(best) + fz * Math.cos(best)]; this.way = asideWay(this.way, this.body.yaw, fx, fz, (w) => fallsThatWay(this.doll.info(`knockdown_${w}`))); }
        cramped = most < 1.6;
      }
      const clip: BrawlClip = `knockdown_${this.way}`, k = this.doll.info(clip)?.timing;
      this.fallYaw = yawOf(fx, fz) - QUARTER[this.way];
      this.set(r.outcome === 'ko' ? 'out' : 'down', r.outcome === 'ko' ? this.downFor : lieFor(FALL + LIE * (0.6 + this.ring.rng() * 0.6), this.doll.info(clip), this.doll.info(`getup_${this.way}`), RISE));
      this.doll.stance = 'none'; this.doll.look = null;
      const fall = shown({ clip, seconds: k ? clamp(k.seconds - k.impact + 0.5, 0.7, 1.4) : FALL, impact: 0.5, hold: true }, m, false, { ko: r.outcome === 'ko' });
      this.doll.play(fall); paceSpin(fall); this.lands = spinLands(fall);
      this.body.play('down', 0);
      if (fit) { this.carry(fx, fz, fit.far, 0.7, clip); this.push = fit.far; } else if (cramped) this.carry(fx, fz, 0.2, 0.5); else this.carry(fx, fz, clamp(m.push * 1.2, 0.5, 1.1), 0.7, clip);
      this.driven(true);
    }
    return r;
  }
  private driven(fall: boolean) { const X = this.ring.fray; if (X) { const was = yawOf(this.px, this.pz); ({ dx: this.px, dz: this.pz, far: this.push } = X.push(this, { dx: this.px, dz: this.pz, far: this.push, fall })); if (fall) this.fallYaw += wrap(yawOf(this.px, this.pz) - was); } }
  private fallYaw = 0; private pt = 0;
  lands: number | undefined;
  taunt = true; private taunting = 0;

  private spar: Spar | null = null;
  get sparring() { return this.spar; }
  get fights() { return this.willing; }
  get incoming() { return this.state === 'windup' ? Math.max(0, this.lead - this.t) : -1; }
  unsettle() { this.answer = -1; if (this.state === 'windup') this.set('circle'); }
  mind: Mind | null;
  civilian = false;
  floors = false;
  get rng() { return this.ring.rng; }
  get sight() { return this.ring.sight?.() ?? BLIND; }
  get crowd() { return this.ring.others().length; }
  get answering() { return this.answer >= 0; }
  get closing() { return this.pressing > 0; }
  astray = false;
  private slipFor = 0;
  get slipping() { return this.slipFor > 0 && this.state === 'circle'; }
  sees(c: Coming) { this.mind?.sees(c); this.ring.fray?.sees(this, c); }
  reply(after: number) { if (this.state === 'circle' && this.willing) { this.answer = Math.max(0, after); this.taunting = 0; } }
  show(m: BrawlMove) { this.doll.play(shown(keepWay(m, this.doll.pose?.clip, this.doll.pose), null, false)); }
  get off() { const p = this.position, me = this.ring.me; return Math.abs(wrap(yawOf(me.x - p.x, me.z - p.z) - this.body.yaw)); }
  get posed() { return !!this.doll.pose?.clip; }
  steady() {
    if (this.state === 'recover') { this.rest(); this.push = 0; return true; }
    if ((this.state === 'stagger' && this.t > 0.12) || (this.state === 'approach' && this.dist < 3.4 && this.ring.open)) { this.set('circle'); this.doll.stance = 'guard'; this.vx = this.vz = 0; return true; }
    return this.state === 'circle';
  }
  slip(way: Slip, far = 0.7, by?: number, duck = false) {
    if (this.state !== 'circle' || this.slipFor > 0) return false;
    const p = this.position, me = this.ring.me, d = this.dist || 1, G = this.ground;
    const s = planSlip(way, far, by, (me.x - p.x) / d, (me.z - p.z) / d, (x, z, len) => (G ? room(G, p, x, z, len, 0.45, this.body) : len), this.doll.pose, duck);
    if (!s) return false;
    if (this.pressing > 0) { this.pressing = 0; this.ring.done(this, 0.2); }
    this.vx = this.vz = 0; this.taunting = 0; this.cover = 0; this.guarding = false; this.answer = -1; this.slipFor = s.hold;
    this.doll.stance = 'guard';
    this.doll.play(shown(s.move, null, false, { swung: duck, carried: true }));
    this.carry(s.x, s.z, s.far, s.over);
    this.ring.slipped?.(this, s.way, s.x, s.z);
    return true;
  }
  update(dt: number) { this.step(dt); this.spar?.tick(this, this.willing, this.ring.rng); }
  private step(dt: number) {
    if (this.closed) return;
    const R = this.ring, b = this.body, p = b.position, me = R.me;
    if (b.alive && !b.alive()) { R.end(this, 'gone'); return; }
    this.doll.bind(b.character());
    if (this.freeze > 0) {
      const used = Math.min(this.freeze, dt);
      this.freeze -= used; dt -= used;
      if (dt <= 1e-6) { this.doll.run(0); return; }
    }
    recover(this.g, dt);
    this.slipFor -= dt;
    this.mind?.tick(dt);
    this.exposed = Math.max(0, this.exposed - dt);
    if ((this.cool += dt) > 2.2) { this.cool = 0; if (this.seasoned) this.leeway = Math.max(this.leeway, Math.min(this.tier.soak + 1, this.leeway + 1)); }
    this.cover = Math.max(0, this.cover - dt);
    if (this.guarding && this.cover <= 0) this.guarding = false;
    let dx = me.x - p.x, dz = me.z - p.z;
    const d = Math.hypot(dx, dz) || 1e-3; dx /= d; dz /= d;
    const to = yawOf(dx, dz), t0 = this.t;
    this.t += dt;
    let mx = 0, mz = 0;
    if (this.push > 0 && this.rid >= 0) {
      const g = this.doll.pose?.gone(this.doll.t + dt) ?? -1;
      if (g >= 0) { const s = (Math.max(0, g - this.rid) * this.push) / dt; mx = this.px * s; mz = this.pz * s; this.rid = Math.max(g, this.rid); }
      if (g < 0 || g >= 1) this.push = 0;
    } else if (this.push > 0) {
      const s = glide(this.push, this.pushFor, this.pt, this.pt + dt) / dt;
      this.pt += dt; mx = this.px * s; mz = this.pz * s;
      if (this.pt >= this.pushFor) this.push = 0;
    }
    if (!this.ended && this.state !== 'down' && this.state !== 'rising') {
      const tired = this.perch.over(me, p, d, !!this.feet?.leading, R.open ? dt : 0) || !!this.shut?.over(me, p, d, !!this.feet?.leading, R.open && this.willing ? dt : 0);
      const why = d > this.leash || Math.abs(me.y - p.y) > 4 ? 'escaped' : b.quit?.() ?? (!this.scripted && ((this.spare > 0 && R.health() < this.spare) || tired) ? 'gave_up' : null);
      if (why && this.state !== 'stagger') { R.end(this, why); return; }
    }
    if (!this.timid) this.doll.weary = clamp(1 - this.g.health / (this.g.maxHealth * 0.6), 0, 1);
    this.eyes.x = me.x; this.eyes.y = me.y + 1.55; this.eyes.z = me.z;

    this.astray = !!b.strays && (this.state === 'circle' || this.state === 'approach') && this.slipFor <= 0 && b.strays(dt);
    if (this.astray) {
      if (this.state !== 'approach') this.set('approach');
      this.vx = this.vz = this.push = this.pressing = this.stuck = 0; this.doll.stance = 'none'; this.doll.look = null;
      this.feet?.settle(dt); this.doll.run(dt);
      return;
    }
    if (R.fray && (this.state === 'circle' || this.state === 'approach') && this.slipFor <= 0 && R.fray.strays(this, dt)) { this.vx = this.vz = this.push = this.stuck = 0; this.doll.run(dt); return; }
    switch (this.state) {
      case 'approach': {
        this.doll.stance = 'none'; this.doll.look = this.eyes;
        const sp = !this.scripted && R.fleeing ? 3.6 : d > 5 ? 4.8 : 2.6, ox = p.x, oz = p.z;
        const led = this.ring.open && !!this.feet?.guide(me, Math.max(sp, 3.2), dt, (gx, gz) => this.turn(yawOf(gx, gz), 8, dt));
        if (!led && d < 2.6 && this.ring.open) { this.set('circle'); this.doll.stance = 'guard'; break; }
        if (!this.ring.open && d < 3) { b.move(0, 0, dt); b.play('idle', 0); break; }
        if (led) { const v = Math.hypot(p.x - ox, p.z - oz) / dt; b.play(v > 2.4 ? 'run' : 'walk', v); }
        else if (b.approach) { b.approach(me.x - dx * 1.2, me.z - dz * 1.2, sp, dt); this.feet?.settle(dt); }
        else {
          const k = Math.min(1, dt * 8); this.vx += (dx * sp - this.vx) * k; this.vz += (dz * sp - this.vz) * k;
          this.shift(this.vx, this.vz, dt); this.turn(to, 8, dt);
          const v = Math.hypot(p.x - ox, p.z - oz) / dt; b.play(v > 2.4 ? 'run' : 'walk', v);
        }
        const v = Math.hypot(p.x - ox, p.z - oz) / dt;
        this.stuck = v < 0.5 ? this.stuck + dt : Math.max(0, this.stuck - dt);
        if (!this.scripted && this.stuck > 2.5) { R.end(this, 'gave_up'); return; }
        break;
      }
      case 'circle': {
        this.doll.stance = this.guarding ? 'block' : 'guard'; this.doll.look = this.eyes;
        this.turn(to, 9, dt);
        b.play('guard', 0);
        if (this.slipFor > 0) { if (this.answer >= 0) this.answer = Math.max(0.001, this.answer - dt); break; }
        if (this.answer >= 0 && (this.answer -= dt) < 0) {
          this.answer = -1; this.cover = 0; this.guarding = false;
          if (this.willing && d < 2.6 && !this.beyond && R.seize(this)) { this.choose(); this.begin(true); return; }
          if (this.willing && d < 3.2 && this.cover > 0 && this.t < 1.2) { this.answer = 0.2; this.cover = 0.4; break; }
          this.learn();
        }
        if (this.answer >= 0) break;
        if (d > 3.6 || (R.open && (this.feet?.parted(me, dt) || (this.willing && (this.perch.seeks() || this.shut?.seeks()) && this.feet?.seeks())))) { this.pressing = 0; this.set('approach'); break; }
        this.wait -= dt;
        if ((this.flip -= dt) <= 0) { this.flip = 1.2 + R.rng() * 2; if (R.rng() < 0.5) this.side = -this.side; }
        const crowd = R.others();
        if (this.taunting > 0) {
          if ((this.taunting -= dt) > 0 && d < 3.4) break;
          this.taunting = 0;
        } else if (this.taunt && this.willing && crowd.length === 1 && d > 1.2 && this.t > 0.15) {
          this.taunt = false;
          if (R.rng() < 0.35) { this.taunting = 1.1; this.vx = this.vz = 0; this.wait = Math.max(this.wait, 0.2); this.doll.play({ clip: 'taunt', seconds: 1.2, impact: 0.35 }); break; }
        }
        let press = this.pressing > 0;
        if (!press && this.ready && R.turn(this)) { press = true; this.pressing = 2; this.choose(); }
        if (press && ((this.pressing -= dt) <= 0 || !this.willing || this.beyond || R.fray?.unseen(this, this.pressing))) { press = false; this.pressing = 0; this.wait = 0.6; R.done(this, 0.2); }
        let G = this.mind && this.willing ? this.mind.tactics.move(this, this.side, dt) : null;
        if (R.fray && this.willing) G = R.fray.feet(this, G, dt);
        if (this.state !== 'circle' || this.slipFor > 0) break;
        const want = press ? this.spacing(this.move) : G ? G.keep : crowd.length > 1 ? 2.1 : 1.45;
        if (press && d < want + 0.28 && Math.abs(wrap(to - b.yaw)) < 0.6) { this.begin(); break; }
        const gap = d - want, radial = !press && G?.ahead !== undefined ? G.ahead * G.pace : Math.abs(gap) < 0.08 ? 0 : clamp(gap * 3, -1.6, press ? 3.2 : 2) * (G && !press ? G.pace : 1), side = press ? 0 : G ? G.drift : this.side * (this.guarding ? 0.2 : 0.75);
        let wx = dx * radial - dz * side, wz = dz * radial + dx * side;
        for (const o of crowd) {
          if (o === this) continue;
          const ox = p.x - o.position.x, oz = p.z - o.position.z, od = Math.hypot(ox, oz);
          if (od < 1.5 && od > 0.01) { wx += (ox / od) * (1.5 - od) * 2; wz += (oz / od) * (1.5 - od) * 2; }
        }
        const k = Math.min(1, dt * 7);
        this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k;
        if (this.feet?.stopped && !press && (this.hemmed += dt) > 0.25) { this.side = -this.side; this.flip = 1.5; this.hemmed = 0; }
        mx += this.vx; mz += this.vz;
        break;
      }
      case 'windup': {
        const m = this.move, left = this.lead - this.t, lock = 0.08;
        if (left > lock) this.turn(to, 16, dt);
        const gap = d - this.spacing(m);
        if (left > 0 && gap > 0.02) { const v = Math.min(7, gap / Math.max(left, 0.05)); mx = dx * v; mz = dz * v; }
        if (left > lock) this.track();
        else { this.aim.x = p.x + this.offX; this.aim.z = p.z + this.offZ; }
        if (!this.swung && left < 0.14) { this.swung = true; R.swings(this, m, Math.max(0, left)); }
        if (left <= 1e-6) {
          this.t = this.lead; this.doll.t = this.t; this.doll.run(0);
          this.state = 'strike'; b.changed?.('strike');
          this.went = this.walled(d) ? 'miss' : R.lands(this, m);
          if (this.went !== 'hit') went(false, this.went === 'evaded' || this.went === 'miss' ? 'whiff' : 'blocked');
          if (!this.attacking || this.closed) return;
          this.learn();
          if (this.went === 'evaded' || this.went === 'blocked') { this.exposed = this.went === 'evaded' ? 1.3 : 1.0; this.len += 0.3; this.again = false; }
          else if (this.went === 'miss') { this.exposed = 0.7; this.again = false; }
          else if (this.went === 'soaked' && this.thrown > 1 && !this.braced) this.again = !this.chained && R.rng() < 0.5;
          if (this.boxer) this.again = this.boxer.after(this, d, R.rng());
          if (this.mind) this.again = this.mind.threw(m, this.went);
          if (R.fray) this.again = R.fray.threw(this, m, this.went, this.again);
          this.doll.t = this.t; this.doll.run(0);
          return;
        }
        this.doll.t = this.t - dt;
        break;
      }
      case 'strike': case 'recover': {
        this.aim.x = p.x + this.offX; this.aim.z = p.z + this.offZ;
        if (this.again && this.t > this.lead + 0.22) {
          this.again = false;
          if (this.willing && !this.beyond && d < (this.boxer || this.mind ? 2.6 : 2)) { const was = this.braced || !!this.mind; this.choose(); this.begin(was, true); return; }
        }
        if (!this.again && this.state === 'strike' && this.t > this.lead + 0.12) { this.state = 'recover'; b.changed?.('recover'); R.done(this, 0.6 + R.rng() * 0.6); }
        if (this.t >= this.len) { this.rest(); break; }
        this.doll.t = t0;
        break;
      }
      case 'stagger':
        if (!this.timid) this.turn(to, this.t > 0.2 ? 4 : 0.001, dt);
        if (this.t >= this.len) {
          if (this.timid) { if (this.t < this.len + 0.6 && R.coming?.(this)) break; R.leave(this, 'flee'); return; }
          this.wait = Math.min(this.wait, 0.25 + R.rng() * 0.5);
          this.set('circle');
          if (this.willing && this.leeway < 1 && this.exposed <= 0 && R.rng() < this.tier.answer) { this.cover = 0.9; this.guarding = true; this.wait = Math.min(this.wait, 0.5); }
        }
        break;
      case 'down': case 'out':
        if (this.t < 0.45) this.turn(this.fallYaw, 9, dt);
        if (this.t >= this.len) {
          const up: BrawlClip = `getup_${this.way}`, info = this.doll.info(up), k = info?.timing;
          this.set('rising', k?.stand ? clamp(k.stand, 0.9, 1.6) : RISE);
          this.doll.play({ clip: up, seconds: k?.stand ? clamp(k.seconds, this.len, this.len + 0.4) : RISE + 0.1 });
          b.play('get_up', 0);
          const go = riseWay(info, b, this, R, this.ground);
          if (go) { this.px = go.dx; this.pz = go.dz; this.push = go.far; this.rid = 0; }
        }
        break;
      case 'rising':
        if (this.t >= this.len) {
          b.play('idle', 0);
          if (this.g.health <= 0) { this.close('ko'); return; }
          this.g.poise = this.g.maxPoise; this.doll.stance = 'guard';
          this.rest();
          this.exposed = 0; this.learn(); if (this.tier.answer > 0.6) this.leeway = Math.min(this.leeway, this.risen++ ? 1 : 0);
          if (this.willing) { this.wait = 0.15 + R.rng() * 0.3; if (this.leeway < 1) { this.cover = 1.2; this.guarding = true; } }
        }
        break;
      default: { const never: never = this.state; void never; }
    }
    this.shift(mx, mz, dt);
    this.doll.run(dt);
  }
  private boxer: Boxer | null = null;
  get presses() { return !!this.boxer?.presses(this.dist) || !!this.mind?.attack.presses; }
  private offX = 0; private offZ = 0; private hemmed = 0;
  get arena() { return this.ring; }
  room(at: V3, dx: number, dz: number, len: number) { return this.ground ? room(this.ground, at, dx, dz, len, 0.45, this.body) : len; }
  private walled(d: number) {
    if (this.shut) return d > 0.2 && this.shut.stops(this.ring.me, this.position);
    if (!this.feet?.keeps || d < 0.5) return false;
    const p = this.position, me = this.ring.me, y = Math.max(p.y, me.y) + 1.25;
    return !this.ground!.clearLine({ x: p.x, y, z: p.z }, { x: me.x, y, z: me.z }, 2);
  }
  private track() { this.ring.point(this.move.zone, this.aim); const p = this.position; this.offX = this.aim.x - p.x; this.offZ = this.aim.z - p.z; }

  private rest() {
    this.pressing = 0; this.set('circle');
    const [a, b] = this.tier.gap; this.wait = a + (b - a) * this.ring.rng();
    if (this.mind) this.wait = this.mind.tactics.rest(this, this.wait);
    this.body.play('guard', 0); this.doll.stance = 'guard';
  }
  private choose() {
    const r = this.ring.rng();
    const n = this.thrown < 2 ? 4 : 5, i = Math.min(n - 1, Math.floor(r * n)), m = this.thrown === 0 ? FOE_MOVES[0] : FOE_MOVES[FOE_MOVES[i].clip === this.move.clip ? (i + 1) % n : i];
    const k = this.doll.info(m.clip)?.timing, p = paced(m, k);
    this.move = p === m ? m : { ...p, impact: Math.max(p.impact, 0.42), windup: Math.max(p.windup, 0.28) };
  }
  private learn() { this.seasoned = true; this.cool = 0; this.leeway = Math.floor(this.tier.soak + this.ring.rng() * (this.tier.soak % 1 ? 1 : 0.5)); }

  private begin(braced = false, second = false) {
    if (this.boxer) this.move = this.boxer.choose(this.move, second, this.ring.rng, (c) => this.doll.info(c)?.timing);
    if (this.mind) { const c = this.mind.attack.choose(this, this.move, braced && !second, second), q = paced(c, this.doll.info(c.clip)?.timing); this.move = q === c ? c : { ...q, impact: Math.max(q.impact, 0.42), windup: Math.max(q.windup, 0.28) }; }
    if (this.ring.fray) this.move = this.ring.fray.choose(this, this.move, braced && !second, second);
    const m = this.move, R = this.ring;
    this.lead = warning(m.impact, this.tier, this.thrown === 0 && !braced, braced || second, R.rng(), R.rng());
    this.thrown++; this.pressing = 0; this.swung = false; this.exposed = 0; this.push = 0; this.freeze = 0;
    this.braced = braced || (this.cover > 0 && this.tier.answer > 0.6);
    this.chained = second;
    if (second) this.lead = Math.max(this.tier.floor, this.lead * 0.9);
    if (this.mind) this.lead = this.mind.attack.lead(this, m, this.lead, braced && !second, second);
    this.vx = this.vz = 0; this.guarding = false; this.cover = 0;
    this.set('windup', this.lead + (m.recover + 0.1 - m.impact));
    this.again = !second && this.thrown > 1 && R.rng() < this.tier.follow;
    if (this.boxer && second) { this.lead = this.boxer.beat(this.lead); this.len = this.lead + (m.recover + 0.1 - m.impact); this.braced = true; }
    if (R.fray) { this.lead = R.fray.lead(this, m, this.lead); this.len = this.lead + (m.recover + 0.1 - m.impact); }
    this.track();
    this.doll.stance = 'guard';
    this.doll.play(shown(taken({ clip: m.clip, seconds: this.lead + (m.total - m.impact), impact: this.lead, windup: this.lead - (m.impact - m.windup), aim: this.aim }, m, braced && !second), m, false, { counter: braced && !second }));
    this.body.play('punch', 0);
    this.ring.winds(this, m, this.lead);
  }
}

export const spacingFor = (reach: number) => clamp(reach + 0.12, 0.75, 0.95);
