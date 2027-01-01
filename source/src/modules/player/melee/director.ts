import { fightsAllowed, noOffer, refuseStreet } from '../peaceful-fight/block.ts';
import { fightKeys } from '../keys-fight/hands.ts';
import type { Sight, Slip, Blow } from '../brawl/api.ts';
import type { Field } from '../fray/api.ts';
import { Fray } from '../fray/index.ts';
import { fighterSaid } from '../voice/fighter.ts';
import { noBlow, sendBack, Wards } from '../peaceful-fight/inner.ts';
import { wrestle } from '../entry-struggle/wrestle.ts';
import { CIVILIAN, Civilians } from '../brawl/civilian.ts';
import { Impact } from '../brawl/impact.ts';
import { Offers, type Lendable, type Offered } from '../brawl/lend.ts';
import { RiderBlows, rideOf, riderMarks } from './riders.ts';
import { RunOver } from '../brawl/runover.ts';
import { Lending } from '../entry-lend/lending.ts';
import { pushIn, shown, went } from '../brawl/moves.ts';
import { breaks } from '../entry-attack/blows.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx, GameEvents } from '../../../core/types.ts';
import type { Anim, BrawlPose } from '../../characters/api.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import { Signals } from '../bugwalk/signal.ts';
import { Whiff } from '../entry-defend/slip.ts';
import { awaits } from '../entry-counter/answer.ts';
import { Arrest } from '../entry-counter/arrest.ts';
import { railedOff } from '../entry-counter/barrier.ts';
import { Fluster } from '../entry-counter/fluster.ts';
import { keepsDodge } from '../bugwalk/spar.ts';
import { Chord, ripostes, strike } from '../bugwalk/heavy.ts';
import type { PlayerService } from '../api.ts';
import type { Body } from '../body.ts';
import type { EngageOptions, Fighter, MeleeBody, MeleeEnd, MeleeEventBase, MeleeService, MeleeWho } from './api.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import { Lead } from '../entry-cost/chord.ts';
import { leadIn, lungeSpeed } from '../entry-feel/lunge.ts';
import { Aim } from '../njump/aim.ts';
import { PlainFootwork } from '../move-steady/wanted.ts';
import { rejoin, threat } from '../entry-cost/rejoin.ts';
import { Doorstep } from '../ncarin2/doorstep.ts';
import { sprintsOn, Tapped } from '../entry-stance/latched.ts';
import { Levels } from '../entry-stance/perched.ts';
import { Carry, relOf } from '../entry-cost/carry.ts';
import { Cue } from './cue.ts';
import { Feel } from './feel.ts';
import { room } from './footing.ts';
import { Foe, spacingFor, type Landed, type Ring } from './foe.ts';
import { Buffer, CHAINS, DODGE, DODGE_CHAIN, GUARD_BACK, GUARD_KEEP, MOVES, REACH, Turns, clamp, glide, graze, guardCost, guardHit, judge, paced, reaction, stepIn, wayOf, wrap, yawOf, type Mark, type Move } from './rules.ts';

export interface Host {
  player: PlayerService;
  body: Body;
  free(): boolean;
  wish(): [number, number, number];
  aimByView(): boolean;
  hold(on: boolean): void;
  face(yaw: number): void;
  play(anim: Anim, speed?: number): void;
  hurt(amount: number, source: string): void;
  tire?(amount: number): void;
}

interface Foe3 extends Mark { offered?: Offered; foe?: Foe; ped?: Ped; officer?: { readonly id: number; readonly position: V3; readonly state: string } }
interface Swing { m: Move; step: number; t: number; impact: number; windup: number; struck: boolean; mark: Foe3 | null; yaw: number; space: number; counter: boolean; lunge?: number; lag?: number; slipped?: boolean }
type Act =
  | { k: 'idle' }
  | ({ k: 'swing' } & Swing)
  | { k: 'dodge'; t: number; dx: number; dz: number; len: number; yaw: number; open: number }
  | { k: 'hurt'; t: number; len: number; dx: number; dz: number; push: number };

const GUARD_IN = 5.5, GUARD_OUT = 7;

const isPed = (w: MeleeWho): w is Ped => 'id' in w && !('brawler' in w);
const isBody = (w: MeleeWho): w is MeleeBody => (w as MeleeBody).brawler === true;

export class Melee implements MeleeService, Ring {
  readonly rng: () => number;
  private ctx: Ctx;
  private h: Host;
  private feel: Feel;
  private cue: Cue;
  private signals: Signals;
  private foes: Foe[] = [];
  private list: Foe[] = [];
  private door: Doorstep<Foe>;
  private arrest: Arrest<Foe>;
  private turns = new Turns<Foe>();
  private focus: Foe | null = null;
  private pose: BrawlPose | null = null;
  private act: Act = { k: 'idle' };
  private buffer = new Buffer<'attack' | 'heavy' | 'dodge'>();
  private chord = new Chord();
  private lead = new Lead<Swing>();
  private freeze = 0;
  private holding = false;
  private guarding = false;
  private blocking = false;
  private step = 0;
  private chain = 0;
  private since = 9;
  private landed = 0;
  private lastKey: object | null = null;
  private counter = 0;
  private sharp = false;
  private raised = 0;
  private spent = false;
  private dodgeCd = 0; private fluster = new Fluster();
  private dodgeSide = 1;
  private dodged = -9;
  private jumpOwned = false;
  private aim = { x: 0, y: 0, z: 0 };
  private eyes = { x: 0, y: 0, z: 0 };
  private tail = -1;
  private attached = false;
  private vx = 0; private vz = 0;
  private hints: (() => void)[] = [];
  private taught = 0;
  private feet = new PlainFootwork(() => this.ctx);
  private tapped = new Tapped();
  private carry = new Carry();
  get fromEyes() { return !!this.h.player.firstPerson; }
  get circling() { return this.guarding && this.feet.circling; }
  get fleeing() { return this.feet.gone >= 0; }

  constructor(ctx: Ctx, h: Host) {
    const free = h.free; h.free = () => free() && !inTransit(ctx);
    this.ctx = ctx; this.h = h; this.rng = ctx.rng('melee'); this.door = new Doorstep(ctx.services);
    this.impact = new Impact(ctx, h.player); this.civilians = new Civilians(ctx); this.runOver = new RunOver(ctx);
    this.lending = new Lending({ ctx, ground: h.body, offers: this.offers, me: () => this.me, foes: () => this.foes, street: () => this.street, start: (o, b, ped, actor, heavy) => this.enlist(o, b, ped, actor, heavy)!, falling: (b) => this.runOver.holds(b), stopFall: (b) => this.runOver.stop(b) });
    this.runOver.lending = this.lending;
    this.fray = new Fray(this.field(), fightsAllowed() ? undefined : []);
    this.feel = new Feel(ctx, this.impact); this.cue = new Cue(ctx); this.signals = new Signals(ctx);
    ctx.events.on('player:died', () => this.clear('player_down'));
    this.arrest = new Arrest(ctx, () => this.list, (f, why) => this.end(f, why));
    const warm = () => { if (!this.warm && this.h.player.mode === 'foot' && this.ensure()) this.warm = true; };
    ctx.events.on('ped:react', (e) => { if (e.reaction === 'confront' || e.reaction === 'shove' || e.reaction === 'intervene') warm(); });
    ctx.events.on('player:teleport', () => { this.stop(); this.aims.clear(); });
    ctx.events.on('player:damaged', (e) => {
      if (!fightsAllowed() || this.hurting || this.riding || /fall|vehicle|bailout|crash|drown/.test(e.source ?? '') || e.amount < 3 || !h.free()) return;
      this.react(e.amount);
    });
    ctx.events.on('ped:hit', (e) => { if (e.byPlayer) this.heard = true; });
    ctx.events.on('player:knocked', () => { if (this.act.k !== 'idle') this.stop(); });
  }
  readonly fray: Fray;
  private field(): Field {
    const M = this;
    return {
      ctx: this.ctx, player: this.h.player, melee: this, ground: this.h.body,
      get foes() { return M.list; }, get all() { return M.foes; }, get focus() { return M.focus; }, get owner() { return M.turns.owner; },
      get guarding() { return M.guarding; }, get pose() { return M.pose; },
      get inside() { const S = M.ctx.services; return !!(S.interiors?.inside || S.homes?.current); },
      wish: () => this.h.wish(), room: (dx, dz, len) => room(this.h.body, this.me, dx, dz, len),
      strike: (f, m, dx, dz, o) => this.spill(f, m, dx, dz, { finisher: false, counter: false, ...o }),
      end: (f, why) => { if (!f.closed && !f.ended) this.end(f, why); },
    };
  }
  private spill(f: Foe, m: Move, dx: number, dz: number, o: Blow) { if (!fightsAllowed()) return noBlow();
    const r = f.hit(m, dx, dz, [0, 0], o), at = this.chest(f.position), down = r.outcome === 'knockdown' || r.outcome === 'ko';
    const e = { ...this.base('player', f, at, dx, dz, m.force), move: m.name };
    this.emit('melee:hit', { ...e, combo: 1, heavy: !!m.heavy, outcome: r.outcome, damage: r.damage, health: f.health / f.maxHealth, zone: m.zone, counter: o.counter, ...(f.body.officer ? { officer: true } : {}) });
    let voiced = !!f.body.struck?.({ move: m.name, outcome: r.outcome, damage: r.damage, dirX: dx, dirZ: dz, crime: f.crime });
    if (!voiced && f.civilian && f.crime) voiced = this.civilians.report(f, f.ped, r.outcome);
    this.feel.hit(m, r.outcome, m.force, true, at, dx, dz, voiced);
    if (down) {
      this.emit('melee:knockdown', { ...e, ko: r.outcome === 'ko' });
      this.feel.landed(f.position, r.outcome === 'ko');
      if (r.outcome === 'ko') { this.emit('melee:ko', { ...e, ped: f.ped, fighter: f }); if (!f.closed && !f.ended) this.end(f, 'ko'); }
    }
    return r;
  }
  private get threat() {
    const o = this.turns.owner;
    let best = o;
    for (const f of this.list) if (f !== o && f.incoming >= 0 && (!best || best.incoming < 0 || f.incoming < best.incoming)) best = f;
    return best;
  }
  private grant(f: Foe, counter: boolean, usual: () => boolean) {
    const v = this.fray.turn(f, counter);
    if (v === undefined) return usual();
    if (v) this.turns.seize(f);
    return v;
  }
  private hurting = false;
  private shown = false;
  private warm = false;
  get striking() { return this.hurting; }


  get quiet() { return this.feel.quiet; }
  set quiet(v: boolean | undefined) { this.feel.quiet = !!v; }
  get hostile(): readonly Fighter[] { return this.list; }
  get target() { return this.guarding ? this.focus : null; }
  get combo() { return this.since < 0.6 || this.act.k === 'swing' ? this.step : 0; }
  get action(): MeleeService['action'] {
    const a = this.act.k;
    if (a === 'swing') return 'attack';
    if (a === 'dodge') return 'dodge';
    if (a === 'hurt') return 'hurt';
    return this.blocking ? 'block' : this.guarding ? 'guard' : 'none';
  }
  isFighting(who?: MeleeWho) {
    if (who) return !!this.find(who);
    return this.guarding || (this.list.length > 0 && this.list.some((f) => f.dist < GUARD_OUT));
  }
  fighter(who: MeleeWho) { return (who && this.find(who)) || null; }
  poseOf(ped: Ped) { return this.foes.find((f) => f.ped === ped && !f.closed)?.doll.pose ?? null; }
  private find(who: MeleeWho) {
    if (!who || !this.list.length) return undefined;
    who = this.lending.resolve(who);
    const ped = isBody(who) ? null : isPed(who) ? who : who.ped;
    const f = this.list.find((f) => f.body === who || (ped && f.ped === ped));
    if (f || isBody(who) || (ped && 'alive' in ped)) return f;
    const o = this.lending.lookup(who);
    return o && this.list.includes(o) ? o : undefined;
  }

  engage(who: MeleeWho, opts: EngageOptions = {}): Fighter | null {
    if (!who || this.h.player.dead || !fightsAllowed()) return null;
    who = this.lending.resolve(who);
    const had = this.find(who);
    if (had) { had.tune(opts ?? {}); return had; }
    opts ??= {};
    if (isBody(who)) {
      if (!who.position || typeof who.move !== 'function') return null;
      const twin = this.lending.holder(who);
      if (twin && this.list.includes(twin)) { twin.tune(opts); return twin; }
      for (const f of this.foes) if ((f.body === who || f === twin) && !f.closed) f.close(f.ended ? 'ko' : 'released');
      this.runOver.stop(who);
      if (!this.lending.fit(who)) return null;
      const o = who, cast = this.lending.actorOf(o);
      if (cast) return this.add(o, cast.ped!, { scripted: true, actor: cast }, opts);
      return this.add(o, { id: o.id, position: o.position, get yaw() { return o.yaw; }, get state() { return 'npc'; } }, { scripted: true }, { crime: false, ...opts });
    }
    const given = isPed(who) ? undefined : (who as Actor), ped = given ? given.ped : (who as Ped), actor = given ?? (ped && this.street?.actor(ped));
    if (!ped) return null;
    for (const f of this.foes) if (f.ped === ped && !f.closed) f.close('ko');
    const body = this.street?.take(ped, opts.suspend);
    return body ? this.add(body, ped, { scripted: true, actor }, opts) : null;
  }
  private impact: Impact;
  private civilians: Civilians;
  private runOver: RunOver;
  private offers = new Offers();
  private lending: Lending;
  private wards = new Wards();
  offer(who: Lendable, opts: EngageOptions = {}) { return fightsAllowed() ? this.lending.offer(who, opts) : who ? this.wards.add(who) : noOffer(); }
  adapt(src: object) { return fightsAllowed() ? this.lending.adapt(src) : null; }
  private enlist(o: Offered, b: MeleeBody, ped: Ped, actor: Actor | undefined, heavy: boolean) { if (!fightsAllowed()) return sendBack(b);
    if (o.opts.civilian === false) return this.add(b, ped, { scripted: true, actor }, actor ? o.opts : { crime: false, ...o.opts });
    const nerve = this.civilians.nerve(o.who, b, o.opts.nerve, heavy, this.list.length);
    const f = this.add(b, ped, { scripted: false, actor, timid: nerve !== 'fights' }, { ...CIVILIAN, ...o.opts, civilian: true })!;
    f.floors = nerve === 'plain';
    this.civilians.began(o.who, f);
    return f;
  }
  release(who?: MeleeWho) {
    if (who) who = this.lending.resolve(who);
    this.runOver.stop(who);
    if (who) { this.find(who)?.release(); return; }
    for (const f of [...this.list]) this.end(f, 'released');
  }
  private get street() { return this.ctx.services.pedestrians?.brawls; }

  private add(body: MeleeBody, ped: Ped, o: { scripted: boolean; actor?: Actor; timid?: boolean }, opts: EngageOptions) { if (!fightsAllowed()) return sendBack(body);
    const S = this.ctx.services, f = new Foe(this, body, ped, { ...o, ground: this.h.body, inside: !!(S.interiors?.inside || S.homes?.current) }, opts);
    this.foes.push(f); this.door.join(f); this.lending.joined(f); this.lending.spare(f, opts);
    f.doll.bind(body.character());
    if (!o.timid) { this.list.push(f); this.ctx.events.emit('melee:engage', { ped, fighter: f, ...fighterSaid(this.ctx.services, f, ped) }); }
    this.fray.joined(f);
    return f;
  }


  get me() { return this.h.player.position; }
  get world() { return this.ctx; } get ground() { return this.h.body; } get facing() { return this.h.player.yaw; }
  get owed() { return this.counter > 0; } get mark() { return this.lastKey; }
  get open() { const P = this.h.player; return !P.dead && P.mode === 'foot' && !this.riding; }
  private riding = false;
  health() { return this.ctx.state.health; }
  others() { return this.foes.filter((f) => f.up && !f.timid); }
  turn(f: Foe) { return fightsAllowed() && !this.riding && this.h.free() && this.grant(f, false, () => this.turns.ask(f, (o) => o.ready && o.dist < 3)); }
  seize(f: Foe) { return fightsAllowed() && this.h.free() && !this.riding && this.grant(f, true, () => this.turns.seize(f)); }
  done(f: Foe, rest: number) { this.turns.done(f, this.turns.owner === f ? this.fray.rest(f, rest) : rest); }
  point(zone: 'head' | 'body', out: V3) {
    const p = this.me;
    if (this.pose) this.pose.point(zone, out); else { out.x = p.x; out.y = p.y + (zone === 'head' ? 1.52 : 1.15); out.z = p.z; }
    return out;
  }
  private seen: Sight = { action: 'none', raised: 0, stamina: 100, health: 100, sinceDodge: 9 };
  sight() { const s = this.seen; s.action = this.action; s.raised = this.raised; s.stamina = this.breath; s.health = this.health(); s.sinceDodge = this.ctx.time - this.dodged; return s; }
  slipped(f: Foe, way: Slip, dx: number, dz: number) { if (!fightsAllowed()) return;
    const a = this.act;
    if (a.k !== 'swing' || a.struck || a.mark?.foe !== f) return;
    if (a.counter || f.exposed > 0) return;
    a.slipped = true; this.whiff.began(a, this.aim, dx, dz); this.feel.sound('body_rustle', 0.8, 1.1, f.position);
    this.emit('melee:slip', { ...this.base('opponent', f, this.chest(f.position), dx, dz, 0.5), move: a.m.name, way, ped: f.ped, fighter: f });
  }
  private whiff = new Whiff();
  coming(f: Foe) { const a = this.act, q = this.buffer.peek; return a.k === 'swing' && !a.struck ? a.mark?.foe === f : (q === 'attack' || q === 'heavy') && this.lastKey === f; }
  leave(f: Foe, how: 'flee' | 'leave') { this.street?.dismiss(f.ped, how); this.end(f, 'gave_up'); }
  end(f: Foe, why: MeleeEnd) {
    if (!f.ended) this.fray.ended(f, why);
    this.turns.forget(f);
    if (this.focus === f) this.focus = null;
    const i = this.list.indexOf(f);
    if (i >= 0) {
      this.list.splice(i, 1);
      if ((why === 'ko' && !f.releaseOnKo) || (why === 'escaped' && (f.body as { left?: boolean }).left)) f.settle(why); else f.close(why);
      this.ctx.events.emit('melee:end', { ped: f.ped, fighter: f, reason: why });
    } else if (why === 'ko') f.settle(why);
    else f.close(why);
  }
  private clear(why: MeleeEnd) {
    for (const f of [...this.foes]) if (!f.closed) this.end(f, why);
    this.runOver.stop();
    this.foes.length = 0; this.stop(); this.feel.clear(); this.cue.hide();
  }

  private base(by: 'player' | 'opponent', f: Foe | null | undefined, at: V3, dx: number, dz: number, strength: number, ped?: Ped): MeleeEventBase {
    return { by, ...(f ? { ped: f.ped, ...(f.timid ? {} : { fighter: f }) } : ped ? { ped } : {}), ...(f || ped ? fighterSaid(this.ctx.services, f, ped) : {}), x: at.x, y: at.y, z: at.z, dirX: dx, dirZ: dz, strength: clamp(strength, 0, 1) };
  }
  private toward(f: Foe): [number, number] {
    const dx = this.me.x - f.position.x, dz = this.me.z - f.position.z, d = Math.hypot(dx, dz) || 1;
    return [dx / d, dz / d];
  }
  private chest(p: V3) { return { x: p.x, y: p.y + 1.3, z: p.z }; }
  private emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]) { this.ctx.events.emit(k, e); }

  winds(f: Foe, m: Move, seconds: number) { if (!fightsAllowed()) return;
    const [dx, dz] = this.toward(f), at = this.chest(f.position);
    this.emit('melee:windup', { ...this.base('opponent', f, at, dx, dz, m.force), move: m.name, seconds, ped: f.ped, fighter: f });
    this.feel.windup(at);
    if (this.act.k === 'idle' && this.guarding) this.focus = this.focus && ((this.since < 0.8 && this.focus.up) || (this.focus.incoming >= 0 && this.focus.incoming < seconds)) ? this.focus : f;
  }
  swings(f: Foe, m: Move, lead: number) { if (!fightsAllowed()) return;
    const [dx, dz] = this.toward(f), at = this.chest(f.position);
    this.emit('melee:swing', { ...this.base('opponent', f, at, dx, dz, m.force), move: m.name, combo: 1, impact: lead, heavy: !!m.heavy });
    this.feel.swing(m, false, at);
  }
  lands(f: Foe, m: Move): Landed { if (!fightsAllowed()) return 'miss';
    const [dx, dz] = this.toward(f), d = f.dist, a = this.act, at = this.point(m.zone, { x: 0, y: 0, z: 0 });
    const ev = this.base('opponent', f, at, dx, dz, m.force);
    const off = Math.abs(wrap(yawOf(dx, dz) - f.body.yaw));
    const early = this.ctx.time - this.dodged, how = d < 3.2 ? judge(early, f.tier.window) : null;
    if (how) {
      const clean = how === 'clean'; this.dodgesLanded++;
      this.counter = clean ? 1.3 : 1.0; this.sharp = clean; this.focus = f; this.lastKey = f;
      this.dodgeCd = 0; if (a.k === 'dodge') a.open = Math.min(a.open, a.t + 0.12);
      this.freeze = clean ? 0.07 : 0;
      this.emit('melee:evade', { ...this.base('player', f, at, -dx, -dz, clean ? 0.8 : 0.5), move: m.name, clean });
      this.feel.evade(clean);
      return 'evaded';
    }
    const rash = early < 1.1;
    if (d > (rash ? 2.4 : 1.3) || off > (rash ? 1.4 : 0.75) || Math.abs(this.me.y - f.position.y) > 1.2 || !this.h.free()) { this.emit('melee:miss', { ...ev, move: m.name }); return 'miss'; }
    const facing = Math.abs(wrap(yawOf(-dx, -dz) - this.h.player.yaw)) < 1.6;
    const full = this.fray.harm(f, m, f.damage * m.damage), cap = (n: number) => (f.spare > 0 ? Math.min(n, Math.max(0, this.health() - Math.min(f.spare, 10))) : n);
    const guard = this.blocking && a.k === 'idle' && facing ? ripostes(f, breaks(m, this.breath, full, guardCost(this.breath, f.tier, m, full, this.raised))) : null;
    if (guard) this.tire(guard.cost);
    if (guard && !guard.broke) {
      const chip = cap(guard.chip);
      this.pose?.play(shown({ clip: guardHit(wayOf(this.h.player.yaw, dx - dz * m.across * 1.3, dz + dx * m.across * 1.3)), seconds: 0.38, impact: 0.06 }, m, true, { push: pushIn(this.h.player.yaw, dx - dz * m.across * 1.3, dz + dx * m.across * 1.3), parry: guard.riposte && !m.heavy })); this.tail = 0;
      this.freeze = f.freeze = 0.05;
      if (guard.riposte && !f.presses) { this.counter = 0.8; this.sharp = false; }
      this.shove = { dx, dz, t: 0, len: this.within(dx, dz, m.heavy ? 0.4 : 0.12 + 0.2 * m.force) };
      this.emit('melee:hit', { ...ev, strength: m.force * 0.6, move: m.name, combo: 1, heavy: !!m.heavy, outcome: 'blocked', damage: chip, health: clamp((this.health() - chip) / 100, 0, 1), zone: m.zone, counter: false });
      this.hurt(chip);
      this.feel.hit(m, 'blocked', m.force * 0.6, false, at, dx, dz, false);
      if (this.breath < GUARD_BACK + 12) { this.feel.winded(); if (!this.toldCost) { this.toldCost = true; this.teach('Blocking tires you. Let go to recover', true); } }
      return guard.riposte ? 'blocked' : 'soaked';
    }
    const dmg = cap(guard ? guard.chip : full * (rash ? graze(early, f.warning, f.tier) : 1));
    if (guard) { this.spent = true; this.blocking = false; this.jumpOwned = false; this.feel.winded(true); if (this.breaks++ < 2) this.teach('Guard broken. Wait, then dodge', true); }
    const across = m.across, rx = -dz, rz = dx;
    let px = dx + rx * across * 1.3, pz = dz + rz * across * 1.3;
    const n = Math.hypot(px, pz); px /= n; pz /= n;
    const way = wayOf(this.h.player.yaw, px, pz), lethal = dmg >= this.health();
    this.emit('melee:hit', { ...ev, move: m.name, combo: 1, heavy: !!m.heavy, outcome: 'stagger', damage: dmg, health: clamp((this.health() - dmg) / 100, 0, 1), zone: m.zone, counter: false, ...(guard ? { guardBroken: true } : {}) });
    this.hurt(dmg);
    this.buffer.clear(); this.counter = 0;
    if (lethal || this.h.player.dead) return 'hit';
    this.feel.hit(m, 'stagger', m.force, false, at, dx, dz, dmg >= 1);
    this.freeze = f.freeze = this.impact.stop(m, 'stagger', false, false, m.stop);
    const P = this.ensure();
    if (this.guarding && !(this.h.wish()[2] > 3.5)) {
      const hard = !!m.heavy || !!guard, len = guard ? 0.8 : m.heavy ? 0.55 : 0.34, clip = reaction(way, m.zone, hard), k = P?.info(clip);
      const far = k?.travel ? clamp(k.travel, m.push, m.push * 1.5) : m.push;
      this.act = k?.travel ? { k: 'hurt', t: 0, len: len + 0.1, dx: px, dz: pz, push: far } : { k: 'hurt', t: 0, len, dx, dz, push: m.push };
      if (this.act.k === 'hurt') Object.assign(this.act, this.fray.reel(f, m, { len: this.act.len, dx: this.act.dx, dz: this.act.dz, push: this.act.push }));
      if (this.act.k === 'hurt') this.act.push = this.within(this.act.dx, this.act.dz, this.act.push);
      this.step = 0; this.landed = 0;
      this.hold(true);
      this.h.play(P ? 'guard' : 'hit');
      P?.play(shown({ clip, seconds: len + 0.25, impact: clamp(k?.timing?.impact ?? 0.08, 0.06, 0.14) }, m, true, { push: pushIn(this.h.player.yaw, px, pz), broke: !!guard }));
      this.tail = 0;
    } else {
      P?.play(shown({ clip: reaction(way, m.zone, false), seconds: 0.6, impact: 0.08, upper: true }, m, true, { push: pushIn(this.h.player.yaw, px, pz) }));
      this.tail = 0;
    }
    return 'hit';
  }

  private hurt(n: number) { if (!fightsAllowed()) return; if (n > 0) { this.hurting = true; try { this.h.hurt(n, 'fight'); } finally { this.hurting = false; } } }
  private get breath() { return this.ctx.state.stamina ?? 100; }
  private tire(n: number) {
    if (this.h.tire) this.h.tire(n);
    else if (this.ctx.state.stamina !== undefined) this.ctx.state.stamina = Math.max(0, this.ctx.state.stamina - n);
  }
  private within(dx: number, dz: number, len: number) { const r = room(this.h.body, this.me, dx, dz, len + 0.3); return r >= len + 0.29 ? len : Math.max(0, r - 0.3); }
  private shove = { dx: 0, dz: 0, t: 1, len: 0 };
  private toldCost = false; private breaks = 0;
  draw(dt: number) { if (!fightsAllowed()) return; const f = this.guarding && this.h.free() ? this.focus : null; this.cue.update(f, dt); this.signals.update(f && (this.threat ?? f)); }

  private react(amount: number) { if (!fightsAllowed()) return;
    const P = this.ensure(), me = this.me;
    if (!P || (this.act.k === 'swing' && amount < 10)) return;
    let from: V3 | null = null, best = 4;
    for (const o of this.ctx.services.police?.officers ?? []) { const d = Math.hypot(o.position.x - me.x, o.position.z - me.z); if (d < best) { best = d; from = o.position; } }
    const y = this.h.player.yaw;
    const dx = from ? me.x - from.x : Math.sin(y), dz = from ? me.z - from.z : Math.cos(y);
    if (this.act.k === 'swing') this.rest();
    P.play({ clip: reaction(wayOf(y, dx, dz), 'head', false), seconds: 0.55, impact: 0.08, upper: true, weight: clamp(amount / 15, 0.5, 1) });
    this.tail = 0;
  }


  private ensure() { return (this.pose ??= this.h.player.character?.brawl?.() ?? null); }
  private hold(on: boolean) { if (on !== this.holding) { this.holding = on; this.h.hold(on); } if (!on) this.vx = this.vz = 0; }
  private rest() { this.act = { k: 'idle' }; }
  stop() {
    this.rest(); this.buffer.clear(); this.freeze = 0; this.blocking = false; this.jumpOwned = false;
    this.hold(false);
    if (this.pose && this.tail >= 0) { this.pose.play(null); this.tail = -1; }
  }

  press() { if (!fightsAllowed()) return;
    const I = this.ctx.input;
    if (I.pressed('attack')) this.spentHold = false;
    if (!I.pressed('attack')) { if (this.spentHold) return; if (this.buffer.peek === null && this.act.k === 'idle') this.buffer.put('attack', 0.1); return; }
    const q = this.chord.press(this.ctx.time, this.guarding, this.blocking || (this.jumpOwned && I.held('jump')), this.act.k === 'swing', this.act.k === 'idle');
    if (q === 'heavy' && this.chord.together) this.dodged = -9;
    if (q) this.buffer.put(q, 0.5);
  }
  private spentHold = false;
  jump(): boolean { if (!fightsAllowed()) return false;
    if (!this.guarding) {
      const f = this.fleeing && !this.riding && this.h.free() && this.h.body.grounded ? rejoin(this.list, this.me, this.h.wish(), this.ctx.input.held('sprint')) : null;
      if (!f) return false;
      this.feet.reset(); this.focus = f; this.guarding = true;
    }
    this.jumpOwned = true;
    const begun = this.lead.joins(this.act, this.ctx.time), q = this.chord.jump(this.ctx.time, this.buffer, this.turns.owner, begun);
    if (begun && q === 'heavy') { this.counter = Math.max(this.counter, this.lead.undo(this.ctx.time)); this.rest(); }
    this.buffer.put(q, 0.3);
    return true;
  }

  away(dt: number) { this.riding = true; this.tick(dt, false); }
  update(dt: number, held = this.holding) { this.riding = false; this.tick(dt, held); }
  private tick(dt: number, held: boolean) {
    if (dt <= 0) return;
    if (!fightsAllowed()) {
      this.street?.attach(refuseStreet);
      if (this.foes.length || this.guarding || this.act.k !== 'idle' || this.holding) { this.clear('released'); this.untaught(); this.guarding = false; }
      this.buffer.clear(); this.offers.all.clear();
      this.feel.tick(dt);
      this.runOver.update(dt, this.h.player.vehicle, this.wards.all);
      this.lending.frame(dt);
      return;
    }
    if (this.holding && !held) { this.holding = false; this.stop(); }
    if (!this.attached && this.street) {
      this.attached = true;
      this.street.attach({ start: (b, ped) => { if (this.h.player.dead || inTransit(this.ctx)) return false; this.ensure()?.info('jab'); return !!this.add(b, ped, { scripted: false }, { spare: 30, leash: 18, downFor: 4 }); } });
    }
    this.feel.tick(dt); this.impact.tick(dt);
    this.runOver.update(dt, this.h.player.vehicle, this.offers.all);
    this.since += dt; this.counter -= dt; this.dodgeCd -= dt;
    const I = this.ctx.input, free = !this.riding && this.h.free();
    if (this.jumpOwned && !I.held('jump')) this.jumpOwned = false;
    if (this.spentHold && !I.held('attack')) this.spentHold = false;
    if (!free) { if (this.act.k !== 'idle' || this.holding) this.stop(); this.buffer.clear(); }
    if (this.foes.length) this.door.check(this.foes, (f, why) => this.end(f, why));
    this.arrest.check();
    this.square(dt, free);
    let run = dt;
    fightKeys(this, free, dt);
    if (free) {
      if (this.freeze > 0) { const u = Math.min(run, this.freeze); this.freeze -= u; run -= u; }
      if (run > 0) {
        this.buffer.tick(run);
        this.advance(run);
      }
      this.decide();
      if (this.spent && this.breath >= GUARD_BACK) this.spent = false;
      this.blocking = this.guarding && this.act.k === 'idle' && this.jumpOwned && I.held('jump') && !this.spent;
      this.raised = this.blocking ? this.raised + dt : this.jumpOwned && I.held('jump') ? this.raised : 0;
      if (this.raised > 0.3) this.fluster.excuse();
      if (this.raised > 0.6 && this.blocking) this.tire(GUARD_KEEP * dt);
      if (this.guarding && this.focus && !this.holding) { this.hold(true); this.vx = this.h.body.vel.x; this.vz = this.h.body.vel.z; }
      if (!this.guarding && this.act.k === 'idle' && this.holding) this.hold(false);
      if (this.guarding && this.act.k === 'idle') this.h.play('guard');
    }
    if (this.pose && this.tail >= 0 && this.act.k === 'idle' && !this.pose.clip) this.tail = -1;
    if (this.pose && (this.tail >= 0 || this.guarding || this.shown)) {
      this.shown = this.guarding;
      if (this.tail >= 0) this.pose.t = this.act.k === 'swing' ? this.act.t - (this.act.slipped && this.act.struck && this.pose.has?.('whiff') ? this.act.impact : 0) : this.pose.t + (this.freeze > 0 ? 0 : run);
      this.pose.stance = !free ? 'none' : this.blocking ? 'block' : this.guarding ? 'guard' : 'none';
      const f = this.focus;
      if (f && this.guarding) { this.eyes.x = f.position.x; this.eyes.y = f.position.y + 1.55; this.eyes.z = f.position.z; this.pose.look = this.eyes; } else this.pose.look = null;
    }
    if (this.act.k !== 'idle') this.street?.wade?.(this.me.x, this.me.z);
    if (this.foes.length) {
      this.turns.tick(dt); this.fray.tick(dt);
      for (const f of this.foes.slice()) { if (f.civilian && !f.timid && f.up && f.state !== 'stagger' && this.civilians.over(f)) this.end(f, 'gave_up'); else f.update(dt); }
      if (this.foes.some((f) => f.closed)) this.foes = this.foes.filter((f) => !f.closed);
    }
    this.lending.frame(dt);
  }

  private levels = new Levels();
  private square(dt: number, free: boolean) { if (!fightsAllowed()) return;
    if (!this.list.length && !this.guarding) { this.feet.reset(); return; }
    const [wx, wz, ws] = this.h.wish(), I = this.ctx.input;
    this.aims.turn.watch([wx, wz, ws], this.h.player.cameraYaw, this.ctx.time);
    if (this.carry.on) this.carry.watch(relOf([wx, wz, ws], this.h.player.cameraYaw));
    let best: Foe | null = null, score = Infinity;
    this.levels.stand(this.me, this.h.body.grounded, dt);
    for (const f of this.list) {
      const d = f.dist;
      if (d > (this.guarding ? GUARD_OUT : GUARD_IN) || !this.levels.near(this.h.body, f, f.position, d, this.guarding && f === this.focus)) continue;
      if (f.astray && f.state === 'approach' && d > 3) continue;
      const s = d + (f === this.focus ? -1.5 : 0) + (f.up ? 0 : 3) + (f.attacking ? -0.8 : 0);
      if (s < score) { score = s; best = f; }
    }
    this.focus = best = this.fray.focus(best, this.focus, dt);
    let on = !!best && free && (this.h.body.grounded || this.guarding);
    const chaser = best ?? (this.fleeing ? this.list[0] : undefined);
    if (chaser) {
      const tapped = this.tapped.read(this.h.player, I, ws, this.guarding, dt);
      const [dx, dz] = this.toward(chaser), sprint = (tapped || I.held('sprint') || sprintsOn(this.h.player, ws, this.guarding, this.fleeing, wx * dx + wz * dz)) && ws > 0;
      if (this.guarding) this.feet.read(wx, wz, ws, this.h.player.cameraYaw, yawOf(-dx, -dz));
      if (this.feet.off(this.guarding, this.blocking ? 0 : this.guarding ? this.feet.back : ws > 0 ? wx * dx + wz * dz : 0, chaser.dist, ws > 0, sprint, dt, this.guarding && !!threat(this.list, this.me)) || (sprint && !this.guarding)) on = false;
      if (this.feet.shaken) for (const f of [...this.list]) if (!f.scripted && f.up) this.end(f, 'escaped');
    }
    if (on && !this.guarding) {
      this.ensure()?.info('jab');
      if (this.taught < 3 && !this.usedDodge) this.teach();
    }
    if (!on && this.guarding) { this.untaught(); if (this.act.k === 'idle') this.hold(false); }
    this.guarding = on;
  }
  private teach(label = 'Dodge (hold to block)', always = false) { if (!fightsAllowed()) return;
    const X = this.ctx.interactions;
    if (!X) return;
    if (!always) this.taught++;
    const until = this.ctx.time + (always ? 3 : 7), live = () => this.guarding && this.ctx.time < until && (always || !this.usedDodge);
    this.untaught();
    this.hints.push(X.add({ label, at: null, action: 'jump', priority: -0.5, enabled: live, run: () => {} }));
  }
  private usedDodge = false; private warned = false; private dodgesLanded = 0;
  private untaught() { for (const off of this.hints) off(); this.hints.length = 0; }

  private decide() { if (!fightsAllowed()) return;
    const q = this.buffer.peek, a = this.act;
    if (a.k === 'hurt' && wrestle(this, a, q)) { this.buffer.take(); return; }
    if (q === null) { if (a.k === 'swing' && a.struck && a.t >= a.impact + (a.m.chain - a.m.impact) + (a.lag ?? 0) && !this.spentHold && this.ctx.input.held('attack')) this.start(false); return; }
    if (q === 'dodge') {
      const ok = a.k === 'idle' || (a.k === 'swing' && (a.struck || a.t < a.impact * 0.6)) || (a.k === 'hurt' && a.t > 0.15) || (a.k === 'dodge' && a.t > DODGE - 0.05);
      if (this.dodgeCd > 0.2) this.buffer.take(); else if (ok && this.dodgeCd <= 0) { this.buffer.take(); this.dodge(); }
      return;
    }
    if (q === 'attack' && a.k === 'dodge' && this.counter <= 0 && awaits(this.threat, this.ctx.time - this.dodged)) return;
    const ok = a.k === 'idle' || (a.k === 'swing' && a.struck && a.t >= a.impact + (a.m.chain - a.m.impact) + (a.lag ?? 0)) || (a.k === 'dodge' && a.t >= (q === 'heavy' ? 0.05 : DODGE_CHAIN * 0.75)) || (a.k === 'hurt' && a.t >= a.len * 0.75);
    if (ok && this.h.body.grounded) { this.buffer.take(); const opened = a.k === 'idle' && q === 'attack' ? this.counter : null; this.start(q === 'heavy'); if (opened !== null && this.act.k === 'swing') this.lead.began(this.act, this.ctx.time, opened); }
  }

  private riderBlows: RiderBlows | null = null; private asked = false;
  private get riders() { return (this.riderBlows ??= new RiderBlows(this.ctx, this.h.body)); }
  private marks(): Foe3[] {
    const out: Foe3[] = [], me = this.me, S = this.ctx.services;
    if (!fightsAllowed()) return out;
    for (const f of this.foes) if (f.up) out.push({ key: f, foe: f, x: f.position.x, y: f.position.y, z: f.position.z, hostile: true });
    for (const p of S.pedestrians?.near(me.x, me.z, REACH) ?? []) {
      if (this.foes.some((f) => f.ped === p) || (this.offers.all.size && this.lending.claims(p))) continue;
      const ok = this.street ? this.street.canHit(p) : p.state !== 'down' && p.state !== 'hit';
      if (ok) out.push({ key: p, ped: p, x: p.position.x, y: p.position.y, z: p.position.z });
    }
    for (const o of S.police?.officers ?? []) {
      if (o.state === 'down' || this.foes.some((f) => f.body.officer && f.body.id === o.id)) continue;
      if (Math.hypot(o.position.x - me.x, o.position.z - me.z) < 2.7) out.push({ key: o, officer: o, x: o.position.x, y: o.position.y, z: o.position.z });
    }
    if (this.offers.all.size) for (const o of this.offers.near(me, REACH)) { if (this.runOver.has(o)) continue; const p = o.who.position; out.push({ key: o, offered: o, x: p.x, y: p.y, z: p.z, hostile: o.who.hostile }); }
    if (this.offers.all.size) riderMarks(this.offers, me, this.asked, Math.hypot(this.h.player.velocity.x, this.h.player.velocity.z), out, (o, x, y, z) => ({ key: o, offered: o, x, y, z }));
    return out;
  }
  private follow(m: Foe3) { if (!fightsAllowed()) return false;
    if (m.offered && !m.foe) { if (this.runOver.has(m.offered) || !this.lending.follows(m.offered)) return false; const q = m.offered.who.position; m.x = q.x; m.y = q.y; m.z = q.z; return true; }
    const p = m.foe?.position ?? m.ped?.position ?? m.officer!.position;
    m.x = p.x; m.y = p.y; m.z = p.z;
    return m.foe ? m.foe.up : m.officer ? m.officer.state !== 'down' : this.street ? this.street.canHit(m.ped!) : true;
  }

  private start(heavy: boolean) { if (!fightsAllowed()) return;
    const P = this.h.player, me = this.me, [wx, wz, ws] = this.h.wish();
    const carried = this.counter > 0 && this.carry.on;
    this.asked = heavy || (Math.hypot(P.velocity.x, P.velocity.z) > 5.2 && !this.guarding && !(this.since < 0.55 && this.step > 0 && this.step < 3));
    const aim = ws > 0 && !carried ? (this.guarding && this.focus ? this.feet.heading(yawOf(this.focus.position.x - me.x, this.focus.position.z - me.z)) : yawOf(wx, wz)) : this.h.aimByView() && !this.ctx.input.usingPad ? P.cameraYaw : P.yaw;
    const going = this.since < 0.55 && this.step > 0 && this.step < 3;
    const marks = this.marks();
    const seen = (t: Mark) => this.h.body.clearLine({ x: me.x, y: me.y + 1.2, z: me.z }, { x: t.x, y: t.y + 1.2, z: t.z }) && !railedOff(this.ctx, this.h.body, me, t);
    const c = this.riders.choose({ me, aim, body: P.yaw, view: P.cameraYaw, steered: ws > 0 && !carried, raw: yawOf(wx, wz), byView: this.h.aimByView(), guarding: this.guarding, going, held: going || this.counter > 0 ? this.lastKey : this.guarding ? this.focus : null, foes: this.list, now: this.ctx.time }, marks, heavy, (list) => this.aims.choose(this.riders.intent, list, seen));
    if (typeof c === 'string') { if (c === 'wait') this.buffer.put(heavy ? 'heavy' : 'attack', 0.2); return; }
    const mark = this.fray.aim(c.mark, marks, aim, this.counter > 0);
    const speed = Math.hypot(P.velocity.x, P.velocity.z);
    const counter = this.counter > 0 && !!mark?.foe;
    heavy ||= !!mark && speed > 5.2 && !going && !this.guarding;
    let m: Move;
    if (heavy) { m = MOVES.haymaker; this.step = 3; }
    else {
      if (!going) { this.step = 0; this.landed = 0; this.chain = this.chains++ % CHAINS.length; }
      if (counter && this.step === 0) this.step = 1;
      m = CHAINS[this.chain][this.step++];
    }
    if (this.lastKey !== mark?.key) this.landed = 0;
    if (counter) this.landed = 1;
    this.counter = 0; this.blocking = false;
    m = this.fray.blow(mark?.foe ?? null, m, counter);
    if (rideOf(mark)) m = this.riders.blow(mark, m);
    const info = this.ensure()?.info(m.clip);
    m = paced(m, info?.timing);
    const space = spacingFor(info?.reach ?? 0.68);
    const gap = mark ? Math.max(0, Math.hypot(mark.x - me.x, mark.z - me.z) - space) : 0;
    const extra = rideOf(mark) ? this.riders.impact(me, mark!, m, space, speed) - m.impact : leadIn(m, gap, stepIn(gap), speed), impact = m.impact + extra;
    const yaw = mark ? yawOf(mark.x - me.x, mark.z - me.z) : c.aim;
    if (mark?.foe && !mark.foe.timid) this.focus = mark.foe;
    this.lastKey = mark?.key ?? null;
    const s: { k: 'swing' } & Swing = { k: 'swing', m, step: this.step, t: 0, impact, windup: m.windup + extra * 0.8, struck: false, mark, yaw, space, counter, lunge: info?.travel };
    this.act = s; this.since = 0;
    if (rideOf(mark)) { s.windup = Math.min(s.windup, impact * 0.8); this.riders.begin(s, me); }
    this.guarding ||= !!mark?.foe && !mark.foe.timid;
    this.feet.reset();
    this.hold(true);
    this.h.face(s.yaw);
    this.h.play('punch');
    if (mark) this.aimAt(s);
    this.pose?.play(shown({ clip: m.clip, seconds: impact + (m.total - m.impact), impact, windup: s.windup, aim: mark ? this.aim : null }, m, true));
    if (rideOf(mark)) this.riders.shove(s, me, P.yaw, this.pose);
    this.tail = 0;
    this.emit('melee:swing', { ...this.base('player', mark?.foe, this.chest(me), -Math.sin(s.yaw), -Math.cos(s.yaw), m.force, mark?.ped), move: m.name, combo: this.step, impact, heavy: !!m.heavy });
    this.feel.swing(m, true, me);
    mark?.foe?.sees({ m, impact, step: this.step, counter });
  }
  private chains = 0;
  private aims = new Aim();

  private aimAt(s: Swing) {
    const t = s.mark!, me = this.me, a = this.aim;
    if (rideOf(t)) { this.riders.aim(s, me, a); return; }
    const pose = t.foe?.doll.pose, dy = t.y - me.y;
    const zone = dy > 0.22 ? 'body' : dy < -0.22 ? 'head' : s.m.zone;
    if (pose) pose.point(zone, a);
    else { a.x = t.x; a.y = t.y + (zone === 'head' ? 1.5 : 1.12); a.z = t.z; }
    if (Math.abs(dy) > 0.22) a.y = clamp(a.y, Math.min(me.y + 1.2, t.y + 1.5), Math.max(me.y + 1.65, t.y + 1.12));
    let dx = me.x - t.x, dz = me.z - t.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const ox = a.x - t.x, oz = a.z - t.z, o = Math.hypot(ox, oz), lim = 0.1;
    if (o > lim) { a.x = t.x + (ox / o) * lim; a.z = t.z + (oz / o) * lim; }
    a.x += dx * 0.04; a.z += dz * 0.04;
  }

  private dodge() { if (!fightsAllowed()) return;
    const f = this.threat ?? this.focus, me = this.me, [wx, wz, ws] = this.h.wish();
    if (!f) return;
    const [tx, tz] = this.toward(f);
    const yaw = yawOf(-tx, -tz), rightX = Math.cos(yaw), rightZ = -Math.sin(yaw);
    const meant = ws > 0 && this.guarding && f === this.focus && this.list.length === 1 ? this.feet.heading(yaw) : yawOf(wx, wz), mx = -Math.sin(meant), mz = -Math.cos(meant);
    const lat = ws > 0 ? mx * rightX + mz * rightZ : 0, back = ws > 0 ? mx * tx + mz * tz : 0;
    let way: 'left' | 'right' | 'back' = ws > 0 ? (Math.abs(lat) > Math.abs(back) * 0.8 ? (lat > 0 ? 'right' : 'left') : back > 0 ? 'back' : this.dodgeSide > 0 ? 'right' : 'left') : this.dodgeSide > 0 ? 'right' : 'left';
    const vec = (w: typeof way): [number, number] => (w === 'back' ? [tx, tz] : w === 'right' ? [rightX, rightZ] : [-rightX, -rightZ]);
    const space = (w: typeof way) => { const [x, z] = vec(w); return room(this.h.body, me, x, z, 1.3); };
    let free = space(way);
    if (free < 1.2) for (const w of ['left', 'right', 'back'] as const) { if (w === way) continue; const r = space(w); if (r > free + 0.1) { free = r; way = w; } if (free >= 1.2) break; }
    const [vx, vz] = vec(way), D = this.fray.dodge({ f, way, dx: vx, dz: vz, len: -1 }), { dx, dz } = D;
    if (D.way !== way) { way = D.way; free = room(this.h.body, me, dx, dz, 1.3); }
    this.dodgeSide = way === 'left' ? 1 : -1;
    this.usedDodge = true;
    for (const o of this.list) o.mind?.read.dodged(way, o, f);
    const clip = `dodge_${way}` as const, P = this.ensure(), rec = P?.info(clip);
    this.act = { k: 'dodge', t: 0, dx, dz, len: D.len >= 0 ? D.len : Math.min(free < 1.2 ? Math.max(0, free - 0.25) : 9, clamp(rec?.travel ?? (way === 'back' ? 0.95 : 1.15), 0.8, 1.3)), yaw, open: clamp(rec?.timing?.chain ?? DODGE_CHAIN, 0.24, 0.34) };
    this.dodgeCd = this.fluster.began(f, this.ctx.time, this.dodgesLanded, this.dodged < 0); this.dodged = this.ctx.time;
    this.carry.began(relOf([wx, wz, ws], this.h.player.cameraYaw));
    this.step = 0; this.landed = 0; this.focus = f; this.blocking = false;
    this.hold(true);
    this.h.face(yaw);
    this.h.play('guard');
    P?.play({ clip, seconds: DODGE + 0.04 });
    this.tail = 0;
    this.emit('melee:dodge', { ...this.base('player', f, this.chest(me), dx, dz, 0.4), way });
    this.feel.dodge();
  }

  private advance(dt: number) { if (!fightsAllowed()) return;
    const a = this.act, moving = this.h.wish()[2] > 0;
    if (a.k === 'idle') return;
    a.t += dt;
    switch (a.k) {
      case 'swing': {
        this.since = 0;
        if (a.slipped) this.whiff.aim(a, this.aim);
        const after = a.m.total - a.m.impact;
        if (!a.struck) {
          if (rideOf(a.mark) && this.follow(a.mark!)) { this.riders.follow(a, this.me, dt, this.h.player.yaw); a.yaw = yawOf(a.mark!.x - this.me.x, a.mark!.z - this.me.z); this.aimAt(a); }
          else if (a.mark && !a.slipped && this.follow(a.mark)) { a.yaw = yawOf(a.mark.x - this.me.x, a.mark.z - this.me.z); this.aimAt(a); }
          if (a.t >= a.impact - 1e-6) {
            a.t = a.impact; a.struck = true;
            if (this.pose) this.pose.t = a.t;
            this.strike(a);
            return;
          }
        } else if (a.t >= a.impact + after || (moving && a.t >= a.impact + (a.m.recover - a.m.impact) - (a.mark ? 0 : 0.12))) {
          if (a.step >= 3) this.step = 0;
          this.rest();
          if (!this.guarding) { this.hold(false); if (this.pose && moving) this.pose.play(null); }
        }
        return;
      }
      case 'dodge':
        if (a.t >= DODGE || (a.t >= a.open && (moving || this.jumpOwned))) this.rest();
        return;
      case 'hurt':
        if (a.t >= a.len) this.rest();
        return;
      default: { const never: never = a; void never; }
    }
  }

  private strike(a: Swing) { if (!fightsAllowed()) return;
    const m = a.m, me = this.me, dx = -Math.sin(a.yaw), dz = -Math.cos(a.yaw);
    if (a.slipped && a.mark?.foe) {
      const f = a.mark.foe;
      this.landed = 0; this.step = 0; this.whiff.missed(a, this.pose); a.mark = null; went(true, 'whiff');
      if (this.buffer.peek !== 'dodge') this.buffer.clear();
      f.mind?.answer('slip');
      this.emit('player:attack', { x: me.x, y: me.y, z: me.z, yaw: a.yaw, combo: m.heavy ? 2 : Math.min(2, a.step - 1), move: m.name, resolved: !!this.street });
      this.emit('melee:miss', { ...this.base('player', f, this.chest(me), dx, dz, m.force), move: m.name });
      return;
    }
    const rider = !!rideOf(a.mark);
    if (rider && !(this.follow(a.mark!) && this.riders.lands(a, me))) a.mark = null;
    if (a.mark?.offered && !a.mark.foe && (rider || (this.follow(a.mark) && Math.hypot(a.mark.x - me.x, a.mark.z - me.z) < a.space + 0.45))) {
      this.aimAt(a);
      const at = { ...this.aim }, r = this.lending.land(a.mark.offered, m, a.step, at, dx, dz);
      if (r && 'foe' in r) {
        a.mark.foe = this.lastKey = r.foe;
        if (!r.foe.timid) { this.focus = r.foe; this.guarding = true; }
      } else if (r) { this.touched(a, r, at, dx, dz); return; }
      else a.mark = null;
    }
    const t = a.mark && this.follow(a.mark) && Math.hypot(a.mark.x - me.x, a.mark.z - me.z) < a.space + (a.counter && a.mark.foe?.mind ? 1.2 : 0.45) && !railedOff(this.ctx, this.h.body, me, a.mark) ? a.mark : null;
    const ev: GameEvents['player:attack'] = { x: me.x, y: me.y, z: me.z, yaw: a.yaw, combo: m.heavy ? 2 : Math.min(2, a.step - 1), move: m.name, resolved: !!this.street };
    if (t?.officer) { ev.officer = t.officer.id; ev.absorbs = true; }
    if (t?.foe?.body.officer) ev.officer = t.foe.body.id;
    if (!t) {
      this.landed = 0;
      this.street?.miss(me.x, me.y, me.z);
      if (this.focus && this.guarding && (a.m.heavy || a.step > 1)) went(true, 'whiff');
      if (this.focus && this.guarding) { this.focus.mind?.read.missed(m, this.focus, a.mark?.foe === this.focus); this.focus.saw(!!m.heavy); if (m.heavy) a.lag = 0.2; }
      this.emit('player:attack', ev);
      this.emit('melee:miss', { ...this.base('player', null, this.chest(me), dx, dz, m.force), move: m.name });
      return;
    }
    ev.target = t.foe?.ped ?? t.ped;
    this.aimAt(a);
    const at = { ...this.aim };
    let foe = t.foe;
    if (!foe && t.ped && this.street) {
      const nerve = m.heavy ? 'plain' : this.street.nerve(t.ped);
      const body = nerve === 'plain' ? null : this.street.provoke(t.ped);
      if (body) { foe = t.foe = this.add(body, t.ped, { scripted: false, timid: nerve === 'reels' }, { spare: 30, leash: 18, downFor: 4 })!; this.lastKey = foe; if (!foe.timid) { this.focus = foe; this.guarding = true; } }
    }
    this.emit('player:attack', ev);
    if (!foe && t.officer) {
      foe = this.list.find((f) => f.body.officer && f.body.id === t.officer!.id && f.up);
      if (foe) { t.foe = this.focus = foe; this.lastKey = foe; this.guarding = true; }
    }
    if (!foe && t.ped && (foe = this.list.find((f) => f.ped === t.ped && f.up))) { t.foe = this.focus = foe; this.lastKey = foe; this.guarding = true; }
    const across: [number, number] = [-dz * m.across, dx * m.across];
    if (!foe) {
      let outcome: 'stagger' | 'knockdown' = 'knockdown', voiced = true;
      if (t.ped) {
        this.heard = false;
        this.street?.knock(t.ped, dx, dz);
        voiced = this.heard;
        const fell = (t.ped as { velocity?: V3 }).velocity?.y;
        outcome = t.ped.state === 'down' || (t.ped.state === 'hit' && (fell ?? 0) > 0) ? 'knockdown' : 'stagger';
      }
      const e = { ...this.base('player', null, at, dx, dz, m.force, t.ped), move: m.name, combo: a.step };
      this.emit('melee:hit', { ...e, heavy: !!m.heavy, outcome, damage: m.damage, health: 1, zone: m.zone, counter: false, ...(t.officer ? { officer: true } : {}) });
      this.freeze = m.stop * 0.8;
      this.feel.hit(m, 'stagger', m.force, true, at, dx, dz, voiced);
      if (outcome === 'knockdown' && voiced) { this.spentHold = true; this.aims.floored(this.ctx.time, false); this.emit('melee:knockdown', { ...e, ko: true }); }
      return;
    }
    const finisher = !!m.heavy && m.name !== 'haymaker' && this.landed >= 1;
    const r = strike(foe, m, { finisher: finisher || (m.name === 'haymaker' && (foe.state === 'recover' || foe.exposedNow)), counter: a.counter, bonus: a.counter && this.sharp, paid: !!t.officer && !foe.takeOpening }, this.ctx.time, (mm, o) => foe.hit(mm, dx, dz, across, o));
    this.landed = r.outcome === 'stagger' ? this.landed + 1 : 0;
    if (r.outcome === 'blocked') {
      went(true, 'blocked'); this.step = 0; a.lag = 0.18; if (!(this.buffer.peek === 'dodge' && keepsDodge(foe))) this.buffer.clear();
      if (!this.warned && !this.dodgesLanded) { this.warned = true; this.usedDodge = false; this.teach('They guard. Dodge and counter'); }
    }
    const down = r.outcome === 'knockdown' || r.outcome === 'ko', k = clamp(m.force + (down ? 0.15 : 0) + (a.counter ? 0.1 : 0), 0, 1);
    const e = { ...this.base('player', foe, at, dx, dz, k), move: m.name };
    this.emit('melee:hit', { ...e, combo: a.step, heavy: !!m.heavy, outcome: r.outcome, damage: r.damage, health: foe.health / foe.maxHealth, zone: m.zone, counter: a.counter, ...(r.broke ? { brokeGuard: true } : {}), ...(foe.body.officer ? { officer: true } : {}) });
    let voiced = !!foe.body.struck?.({ move: m.name, outcome: r.outcome, damage: r.damage, dirX: dx, dirZ: dz, crime: foe.crime });
    if (!voiced && foe.civilian && foe.crime) voiced = this.civilians.report(foe, foe.ped, r.outcome);
    this.freeze = foe.freeze = this.impact.stop(m, r.outcome, true, a.counter, r.outcome === 'ko' ? m.stop + 0.05 : foe.freeze);
    this.feel.hit(m, r.outcome, k, true, at, dx, dz, voiced);
    if (down) {
      this.step = 0; a.step = 3; this.spentHold = true; this.buffer.take(); this.aims.floored(this.ctx.time, !foe.timid);
      this.emit('melee:knockdown', { ...e, ko: r.outcome === 'ko' });
      this.feel.landed(foe.position, r.outcome === 'ko');
      if (r.outcome === 'ko') { this.emit('melee:ko', { ...e, ped: foe.ped, fighter: foe }); if (!foe.closed && !foe.ended) this.end(foe, 'ko'); }
    }
  }
  private heard = false;
  private touched(a: Swing, r: { reply: 'stagger' | 'blocked' | 'knockdown'; ped?: Ped; crime: boolean }, at: V3, dx: number, dz: number) { if (!fightsAllowed()) return;
    const m = a.m, me = this.me, outcome = r.reply, ped = r.ped ?? (a.mark?.offered && this.lending.standIn(a.mark.offered));
    this.emit('player:attack', { x: me.x, y: me.y, z: me.z, yaw: a.yaw, combo: m.heavy ? 2 : Math.min(2, a.step - 1), move: m.name, resolved: !!this.street, target: ped });
    const e = { ...this.base('player', null, at, dx, dz, m.force, ped), move: m.name, combo: a.step };
    this.emit('melee:hit', { ...e, heavy: !!m.heavy, outcome, damage: outcome === 'blocked' ? 0 : m.damage, health: 1, zone: m.zone, counter: false });
    const voiced = r.crime && !!ped && this.civilians.report(a.mark!.offered!, ped, outcome);
    this.freeze = m.stop * 0.8;
    this.feel.hit(m, outcome, m.force, true, at, dx, dz, voiced);
    this.landed = outcome === 'stagger' ? this.landed + 1 : 0;
    if (outcome === 'blocked') { this.step = 0; a.lag = 0.18; this.buffer.clear(); }
    if (outcome === 'knockdown') { this.step = 0; a.step = 3; this.spentHold = true; this.buffer.take(); this.aims.floored(this.ctx.time, false); this.emit('melee:knockdown', { ...e, ko: false }); }
  }

  drive(dt: number): boolean {
    if (!this.holding) return false;
    const a = this.act, b = this.h.body, v = b.vel, f = b.feet;
    if (this.freeze > 0) { v.x = v.z = 0; return true; }
    switch (a.k) {
      case 'swing': {
        this.h.face(a.yaw);
        if (a.slipped && this.whiff.drive(a, f, v, dt)) break;
        if (a.struck) {
          const rec = !a.mark && a.lunge ? this.ride(a, a.lunge, dt) : -1;
          if (rec >= 0) { v.x = -Math.sin(a.yaw) * rec; v.z = -Math.cos(a.yaw) * rec; } else { v.x *= 0.5; v.z *= 0.5; }
          break;
        }
        const left = Math.max(a.impact - a.t, 0);
        if (rideOf(a.mark)) { if (this.follow(a.mark!)) this.riders.drive(a, f, v, dt); else v.x = v.z = 0; break; }
        if (a.mark && !a.slipped) {
          const dx = a.mark.x - f.x, dz = a.mark.z - f.z, d = Math.hypot(dx, dz) || 1, gap = d - a.space;
          const sp = left <= 0 ? 0 : gap > 0 ? lungeSpeed(a.m, gap, a.t, a.impact, dt) : Math.max(-1.5, gap * 5);
          v.x = (dx / d) * sp; v.z = (dz / d) * sp;
        } else {
          const rec = a.lunge ? this.ride(a, a.lunge, dt) : -1, sp = rec >= 0 ? rec : 1.4 * (1 - a.t / a.impact);
          v.x = -Math.sin(a.yaw) * sp; v.z = -Math.cos(a.yaw) * sp;
        }
        break;
      }
      case 'dodge': {
        const s = this.carryOn(a, a.len, 0.36, dt);
        v.x = a.dx * s; v.z = a.dz * s;
        break;
      }
      case 'hurt': {
        const s = this.carryOn(a, a.push, a.len, dt);
        v.x = a.dx * s; v.z = a.dz * s;
        break;
      }
      case 'idle': {
        const foe = this.focus;
        if (!foe) { v.x = v.z = 0; break; }
        const [wx, wz, ws] = this.h.wish(), [tx, tz] = this.toward(foe), d = foe.dist;
        this.h.face(yawOf(-tx, -tz));
        const sp = Math.min(ws, this.blocking ? 1.1 : d > 3.5 && this.feet.back < -0.5 ? 3.2 : 1.9);
        const [gx, gz] = ws > 0 ? this.feet.move(-tx, -tz, d, sp, foe.up) : [0, 0];
        const k = Math.min(1, dt * 16);
        this.vx += (gx - this.vx) * k; this.vz += (gz - this.vz) * k;
        v.x = this.vx; v.z = this.vz;
        const sh = this.shove;
        if (sh.t < 0.25) { const s = glide(sh.len, 0.25, sh.t, sh.t + dt) / dt; sh.t += dt; v.x += sh.dx * s; v.z += sh.dz * s; }
        break;
      }
      default: { const never: never = a; void never; }
    }
    return true;
  }
  private clocks = new WeakMap<object, { t: number; g: number }>();
  private carryOn(a: { t: number }, dist: number, dur: number, dt: number) {
    const rec = this.ride(a, dist, dt);
    if (rec >= 0) return rec;
    const c = this.clockOf(a); c.t += dt;
    return glide(dist, dur, c.t - dt, c.t) / dt;
  }
  private ride(a: { t: number }, dist: number, dt: number) {
    const P = this.pose;
    if (!P || P.gone(0) < 0) return -1;
    const c = this.clockOf(a); c.t = Math.max(c.t, a.t - 0.05) + dt;
    const g = Math.max(c.g, P.gone(c.t)), s = ((g - c.g) * dist) / dt;
    c.g = g;
    return s;
  }
  private clockOf(a: object) { let c = this.clocks.get(a); if (!c) this.clocks.set(a, (c = { t: 0, g: 0 })); return c; }
}
