import { keepPlanned } from '../../peaceful-missions/jobs/variants.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { RideAlong } from '../../bugseat/ridealong.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { letOut, sendOff } from '../../nstory/winddown.ts';
import { LaidHaul } from '../../play-world/moving/patches.ts';
import { Scenery, type Hand } from '../../play-world/moving/scene.ts';
import { lookKey, resting, Staging } from '../../play-world/moving/stage.ts';
import { judged } from '../../nplay/goals.ts';
import { BAD, COOL, GOOD, GREY, WARN, type Bar } from '../../packs/jobs/panel.ts';
import { local, type Stop } from '../../packs/jobs/roads.ts';
import { clamp, ease, Load } from '../../packs/jobs/rules.ts';
import { Shift, type Figure, type Setup } from '../../packs/jobs/shift.ts';
import type { Session } from '../../packs.ts';
import type { Casting, PilotHint, Probed } from '../job.ts';
import { BED, type Act, type Cargo, type Drop, type Host, type Item, type ItemState, type Live, type Look, type Mark, type Motion, type Needs, type Piece, type Round, type Spill, type SpillOpts, type Way } from './api.ts';
import { wayBetween } from '../../play-popin/onward.ts';
import { Bed } from './bed.ts';
import { build, warm } from './looks.ts';
import type { MovingPlan } from './plan.ts';
import { defOf } from './registry.ts';
import { metric } from '../../controls/units.ts';
import { Recall } from '../../play-fix/medic/recall.ts';
import { nagging } from '../../play-fix/medic/spills.ts';
import { LOST_JOB, Owner } from './temper.ts';
import { crashLoss, cruiseFor, inUnits, LATE, payShare, Rattle, roundScore, sway, wear } from './rules.ts';
import { keepLook, refit, wore } from '../persona.ts';
import { recast } from './kit.ts';

const PAVEMENT = ['That’s a lawn! Lawns have lumps!', 'Why are we farming?', 'The road! Remember the road?'];
const OKAY = ['A few scuffs. Character!', 'Slightly haunted now. I’ll take it.', 'Close enough to perfect. Thanks!'];
const BRACED = ['Strapped in. Feel that security.', 'Good call. Hold on, everybody.', 'Now we’re cooking. Carefully.'];
const LATE_LINES = ['Fashionably late. Very fashionably.', 'I aged a whole semester waiting.', 'It’s here! Eventually counts.'];
const SPILLED = ['Something fell off! Go back!', 'That looked important. Go get it!', 'We just dropped a piece!'];
const TIP = { turns: 'Slow down before corners', brakes: 'Brake early and gently', bumps: 'Stay on smooth pavement' };
const REACH = 13;
const CHOSEN = 8;

class Load1 implements Piece {
  item: Item; cargo: Cargo; needs: Needs; state: ItemState = 'waiting';
  condition = 1; to: Stop; due: number | undefined; late = false; aboard = 0; lean = 0;
  model: THREE.Object3D | undefined; giver: Figure | null = null; taker: Figure | null = null;
  hands: { giver?: Hand; taker?: Hand } = {};
  body: Load; also: Drop[] = []; locked = false; loose: number; cool = 0; strain = 0; chats = 0; warned = false; unmark?: () => void; refused = false; shown = false; unalso: (() => void)[] = []; slow = 0;
  constructor(item: Item, level: number) {
    this.item = item; this.cargo = item.cargo; this.needs = item.needs ?? item.cargo.needs; this.to = item.to;
    this.body = new Load(item.cargo.weak, sway(level)); this.loose = this.needs.loose ?? 0;
    if (item.hidden) this.state = 'hidden';
    if (!item.dueAboard) this.due = item.due;
  }
}

interface Dropped extends Spill { p: XZ; age: number; live: boolean; o: THREE.Object3D; of: Load1; worth: number; opt: SpillOpts; off: () => void; landed: boolean }
export interface Result { kind: string; variant: string; title: string; score: number; condition: number; time: number; par: number; bonus: number; choices: string[]; failed?: boolean }

const pct = (v: number) => `${Math.round(v * 100)}%`;
const tmp = new THREE.Vector3();

export class HaulShift extends Shift<MovingPlan> implements Probed {
  i = 0; wait = 0;
    load: Load | null = null;
  haul = new LaidHaul(this);
    world: Scenery;
  private staging: Staging;
  results: Result[] = [];
  style = 'wise';

  private deck: Bed;
  private list: Load1[] = [];
  private live: Live = {};
  private host!: Host;
  private shake: Rattle; private knocked = -9; private owner = new Owner();
  private t = 0; private grace = 0; private bonus = 0; private choices: string[] = [];
  private spots = new Set<Mark>(); private ways = new Set<Way>(); private drops: Dropped[] = []; private offs: (() => void)[] = [];
  private mo: Motion = { speed: 0, accel: 0, lateral: 0, rough: 0, lean: 0, braced: false, driven: 0 };
  private sp = 0; private yaw = 0; private calm = 1; private bump = 0; private look = 0; private offRoad = false; private last?: XZ;
  private rattle = 0; private creak = 0; private puff = 0; private show = 0; 
  private guest: RideAlong | null = null; private guestOf?: Load1;
  private focus?: Load1; private cast = new Map<Appearance, Casting>();
  private tale?: string; private over = false; private ended = false; private tap = 0;

  constructor(s: Session, c: Setup<MovingPlan>, v: Vehicle, tale?: string) {
    keepPlanned('jobs-moving', c.plan.rounds);
    for (const r of c.plan.rounds) for (const it of r.items) recast(it, it.to.name);
    for (const l of c.plan.legs ?? []) recast(l);
    super(s, c, v); this.shake = new Rattle(c.level); this.verb = 'truck'; this.tale = tale; this.deck = new Bed(this);
    this.world = new Scenery(this, { make: (p, yaw, look, anim, or) => this.body(p, yaw, look, anim, or), cast: (look, k) => this.cast.set(look, k) });
    const hand = this.world.hand.bind(this.world);
    this.world.hand = (at, yaw, look, o) => {
      const who = this.wearer(look, o?.cast), h = hand(at, yaw, who, o);
      if (h.f) refit(h.f.ch, who, s.ctx.services.characters);
      return h;
    };
    this.staging = new Staging(this.world, s.ctx, s.sites, !this.low);
    this.deck.scene = this.world;
  }

  private farewell?: [string, string]; private hearing = false; private lastWord?: [string, string];
  say(who: string, text: string) { if (this.hearing) this.lastWord = [who, text]; super.say(who, text); }

  get bed() { return this.deck.root; }
  get round(): Round { return this.L.rounds[this.i]; }
  get phase() { return this.aboard.length ? 'haul' : 'fetch'; }
  get leg() { const p = this.focus ?? this.list[0], it = p?.item ?? this.round.items[0]; return { from: it.from, to: p?.to ?? it.to, cargo: it.cargo, name: it.name }; }
  get squash() { return this.deck.squash; }
  set squash(k: number) { this.deck.squash = k; }
  get pieces(): readonly Piece[] { return this.list; }
  get hooks() { return this.live; }
  private get aboard() { return this.list.filter((p) => p.state === 'aboard'); }
  private get room() { return (this.round.bed ?? BED) - this.aboard.reduce((n, p) => n + p.cargo.size, 0); }

  casting(_f: Figure, look: Appearance): Casting { return this.cast.get(look) ?? { role: 'extra' }; }

  start() {
    warm(this.s.ctx, this.L.rounds.flatMap((r) => r.items.map((i) => i.cargo.look)));
    this.s.cleanup(() => { this.tidy(); this.handOver(false); });
    this.staging.lay(this.L.rounds, this.c.roads, this.level, defOf, this.haul);
    const act = () => (this.wait > 0 ? undefined : this.live.act?.());
    this.action({
      label: () => act()?.label ?? 'Brace the load',
      ready: () => !!act() || (!!this.load && this.wait <= 0 && this.load.cooldown <= 0),
      run: () => { const a = act(); if (a) a.run(); else this.brace(); },
      soon: () => !!this.load && this.load.cooldown <= 0.4 && this.wait <= 0.4,
      refusal: () => (!this.load || this.wait > 0 ? '' : this.load.braced ? 'The load is already braced' : `Brace ready in ${Math.ceil(this.load.cooldown)}s`),
    });
    this.open();
  }


  private open() {
    const r = this.round;
    this.owner = new Owner(); this.t = 0; this.grace = 0; this.bonus = 0; this.choices = []; this.over = false; this.mo.driven = 0; this.focus = undefined;
    this.list = r.items.map((i) => new Load1(i, this.level));
    this.live = {}; this.world.round = this.i;
    this.host = this.makeHost();
    this.live = defOf(r.kind)?.play?.(this.host, r) ?? {};
    for (const p of this.list) if (p.state === 'waiting') this.stage1(p);
    if (this.i) this.s.time = Math.min(this.time, 15) + r.time;
    else if (this.s.time !== undefined) this.s.time = Math.max(this.s.time, r.time);
    this.s.step.progress = this.L.rounds.length > 1 ? `Job ${this.i + 1}/${this.L.rounds.length}` : '';
    this.panel.callout(r.title, this.i === this.L.rounds.length - 1 && this.i ? WARN : '#fff', r.pitch);
    if (this.i) this.sound('objective', 0.7);
    this.music(this.i === this.L.rounds.length - 1 && this.i ? 0.7 : 0.4);
    this.live.begin?.();
    const first = this.list.find((p) => p.state === 'waiting');
    if (first) { const line = first.item.ask ?? first.cargo.ask; if (this.i) this.also(first.item.name, line); else this.say(first.item.name, line); }
    this.guide(); this.show = 0;
  }

  private tidy() {
    for (const f of this.offs.splice(0)) f();
    for (const d of this.drops) this.unsplash(d, true);
    this.drops = [];
    for (const p of this.list) { p.unmark?.(); p.unmark = undefined; }
    this.spots.clear(); this.unmarks.clear(); this.ways.clear();
  }

  private finishRound() {
    if (this.over) return;
    this.over = true;
    const r = this.round, counted = this.list.filter((p) => p.state === 'done' || (p.state === 'lost' && !p.item.optional));
    const none = !counted.some((p) => p.state === 'done');
    if (none && (this.L.rounds.length < 2 || this.results.some((q) => q.failed) || (this.i === this.L.rounds.length - 1 && !this.results.some((q) => !q.failed)))) { this.s.fail('Nothing made it in one piece'); return; }
    const cond = none ? 0 : counted.reduce((n, p) => n + (p.state === 'done' ? p.condition : 0), 0) / counted.length;
    const base = none ? 0 : roundScore(cond, Math.max(0, this.t - this.grace), r.par, this.bonus), score = none ? 0 : clamp(this.live.score?.(base) ?? base);
    this.results.push({ kind: r.kind, variant: r.variant, title: r.title, score, condition: cond, time: this.t, par: r.par, bonus: this.bonus, choices: this.choices, failed: none || undefined });
    for (const p of this.list) if (p.state === 'waiting' || p.state === 'aboard') this.withdraw(p);
    this.live.end?.(); this.tidy(); this.world.close(this.i); this.haul.clear(); this.load = null; this.panel.hideBalance();
    const last = counted.filter((p) => p.state === 'done').at(-1);
    if (last) this.farewell = this.lastWord ?? [last.item.name, this.thanks(last)];
    if (this.i < this.L.rounds.length - 1) {
      this.task(score >= 0.8, 'Great job');
      if (none) this.panel.callout('Job lost', BAD, this.any(LOST_JOB));
      else if (score < 0.8) this.panel.callout('Job done', '#fff', `Cargo ${pct(cond)}`);
      this.i++; this.live = {}; this.list = []; this.wait = Math.max(this.wait, 1.6); this.next = true;
      this.goal('Next job coming up', undefined); this.panel.bars([]); this.panel.say('');
      return;
    }
    const n = this.results.length, avg = this.results.reduce((a, q) => a + q.score, 0) / n, kept = this.results.reduce((a, q) => a + q.condition, 0) / n;
    this.ended = true; this.holdEnd = true;
    this.panel.callout(avg >= 0.8 ? 'Moving day mastered' : 'All moved in', avg >= 0.8 ? GOOD : '#fff', `Cargo ${pct(kept)}`);
    judged(this.s, this.results.map((q) => ({ label: q.title, v: q.score, best: 1, step: 0.05, show: pct })), (v) => v.reduce((a, b) => a + b, 0) / v.length, avg);
    this.finish(`Cargo ${pct(kept)} intact`, this.farewell!, avg, payShare(avg), 2);
  }
  private next = false;

  private thanks(p: Load1) { return p.late ? this.any(LATE_LINES) : p.condition > 0.85 ? p.item.happy ?? p.cargo.happy : p.condition > 0.5 ? this.any(OKAY) : p.item.glum ?? p.cargo.glum; }


  private wearer(look: Appearance, k = this.cast.get(look)) {
    const who = keepLook(look, { role: k?.name ? 'customer' : 'spectator', name: k?.name }, this.s.ctx.services.characters);
    if (k) this.cast.set(who, k);
    return who;
  }
  private body(p: XZ, yaw: number, look: Appearance, anim: Anim, or?: Anim) {
    const who = this.wearer(look), f = super.person(p, yaw, who, anim, or);
    wore(f?.ch, who);
    return f;
  }
  person(p: XZ, yaw: number, look: Appearance, anim: Anim = 'idle', or?: Anim): Figure | null {
    const who = this.wearer(look), had = this.world.claimHand(p, this.i);
    if (had && look.gender && had.look.gender !== who.gender) {
      had.look = who;
      if (had.f) refit(had.f.ch, who, this.s.ctx.services.characters);
    }
    return this.world.figure(had ?? this.world.hand(p, yaw, who, { anim, or, round: this.i }));
  }
  dismiss(f: Figure | null | undefined, bye: Anim = 'wave', wait = 2.5) {
    const h = this.world.handOf(f);
    if (h) this.world.dismiss(h, bye, wait); else super.dismiss(f, bye, wait);
  }
  leaveProp(o: THREE.Object3D) {
    const t = this.world.of(o);
    if (t) { if (!t.left) this.world.settle(this.world.leave(o, t.at, { leaves: t.leaves || this.s.sites.onRoadway(t.at) })); return; }
    this.world.settle(this.world.leave(o));
  }
  private stand(look: Look, p: XZ, yaw: number, k = 1) {
    const o = build(look, !this.low, this.s.ctx), g = this.s.ground(p);
    o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; o.scale.setScalar(k); this.root.add(o);
    return o;
  }
  private flag(p: Load1, at: XZ, label: string, color?: string) {
    p.unmark?.();
    p.unmark = this.s.marker({ id: `jobs-move-${this.i}-${this.list.indexOf(p)}`, at, kind: 'parcel', icon: 'delivery', label, color: color ?? p.item.color ?? this.s.color });
  }

  private stage1(p: Load1) {
    const st = p.item.from, n = this.list.filter((q) => q !== p && q.shown && q.state === 'waiting' && dist(q.item.from.curb, st.curb) < 4).length;
    p.shown = true;
    const set = this.staging.fetch(p.item, n, this.i);
    p.model = set.load.o; p.hands.giver = set.giver;
    this.world.when(set.giver, (f) => { if (p.hands.giver === set.giver) p.giver = f; });
    this.flag(p, st.lane, `${p.cargo.short}: pick up`);
  }
  private greet(p: Load1) {
    if (p.hands.taker) { this.world.dismiss(p.hands.taker, 'idle', 1); p.taker = null; p.hands.taker = undefined; }
    const shared = this.list.find((q) => q !== p && q.hands.taker && q.state === 'aboard' && dist(q.to.curb, p.to.curb) < 4);
    if (!shared) { const h = (p.hands.taker = this.staging.receiver(p.to, p.item, this.i)); this.world.when(h, (f) => { for (const q of this.list) if (q.hands.taker === h) q.taker = f; }); }
    this.flag(p, p.to.lane, `${p.cargo.short}: ${p.to.name}`, COOL);
  }

  takeIn(f: Figure, goal: XZ, speed: number, done: () => void) {
    this.guest = RideAlong.board(this, f, (sec) => { this.wait = Math.max(this.wait, sec); }, done);
    if (this.guest) this.addTime(2); else super.takeIn(f, goal, speed, done);
  }
  private letGuestOut(p: Load1) {
    if (this.guestOf !== p) return;
    const g = this.guest, to = local(p.to.curb, p.to.yaw, 1.8);
    this.guest = null; this.guestOf = undefined;
    g?.leave((who) => { who.walk(() => to, 2, () => this.dismiss(who, 'wave')); who.around(this.ride); });
  }


  private why(p: Load1) { return p.cargo.size > this.room ? 'No room in the bed. Deliver something first' : this.live.refuse?.(p); }

  private take(p: Load1) {
    if (p.state !== 'waiting') return;
    this.world.now(p.hands.giver); p.hands.giver = undefined;
    p.state = 'aboard'; this.calm = 1.2;
    if (p.item.dueAboard) p.due = p.item.due;
    if (!this.load) this.load = new Load(p.cargo.weak, sway(this.level));
    const was = p.model!, from = was.position.clone(), yaw = was.rotation.y;
    this.world.lift(was);
    p.model = this.deck.stow(p.cargo.look, p.cargo.size, from, yaw, 0, was as THREE.Group);
    this.wait = Math.max(this.wait, 1.2);
    this.pop(this.here);
    this.say(p.item.name, p.item.line ?? p.cargo.line);
    if (this.tale) { this.also(p.item.name, `Fun fact: ${this.tale}`); this.tale = undefined; }
    const f = p.giver; p.giver = null;
    if (f && p.item.rides && !this.guestOf) {
      f.watch(null); this.guestOf = p;
      const door = this.seatDoor(f.p, -0.3);
      this.wait = clamp(dist(f.p, door) / 4.6 + 0.8, 1.3, 3.4);
      this.takeIn(f, door, Math.max(3, dist(f.p, door) / 2), () => { this.sound('car_door', 0.8); this.wait = Math.min(this.wait, 0.1); });
    } else if (f) { f.act('nod'); this.dismiss(f, 'wave', 2); }
    if (p.item.group) for (const q of this.list) if (q !== p && q.item.group === p.item.group && (q.state === 'waiting' || q.state === 'hidden')) this.withdraw(q);
    this.greet(p);
    for (const d of p.item.also ?? []) this.host.alsoTo(p, d);
    this.focus = undefined; this.show = 0;
    this.live.loaded?.(p);
    this.guide();
  }

  private give(p: Load1, d?: Drop) {
    if (p.state !== 'aboard') return;
    for (const s of this.drops) if (s.of === p && s.live) { this.unsplash(s, true); s.opt.missed?.(); }
    if (d) p.to = d.to;
    p.state = 'done'; p.unmark?.(); p.unmark = undefined; for (const o of p.unalso) o();
    const n = this.list.filter((q) => q !== p && q.state === 'done' && dist(q.to.curb, p.to.curb) < 4).length;
    if (p.model) this.deck.unload(p.model, resting(this.s.sites, p.to, n, (q) => this.world.taken(q)), n * 0.25, { id: this.staging.idOf(p.item), what: lookKey(p.cargo.look), leaves: false });
    p.model = undefined;
    this.wait = Math.max(this.wait, 1);
    this.sound('pickup', 0.7); this.sound('checkpoint', 0.6); this.pop(p.to.lane, GOOD); this.feel(0.3, 150);
    this.letGuestOut(p);
    const mine = p.hands.taker, f = this.world.now(mine);
    p.taker = f;
    const heir = mine && this.list.find((q) => q.state === 'aboard' && !q.hands.taker && dist(q.to.curb, p.to.curb) < 4);
    if (heir) { heir.taker = p.taker; heir.hands.taker = mine; }
    else if (f && p.taker) { const c = p.condition; f.after(0.8, () => { if (c > 0.5) this.dismiss(f, c > 0.85 ? 'cheer' : 'clap', 3); else { this.dismiss(f, 'idle', 3.5); if (!f.act('shake_head')) f.act('shrug'); } }); }
    p.taker = null; p.hands.taker = undefined;
    this.bonus += (p.item.bonus ?? 0) + (d?.bonus ?? 0);
    const tip = (p.condition >= (p.item.tipAbove ?? 0) ? p.item.tip ?? 0 : 0) + (d?.tip ?? 0);
    if (tip > 0) this.award(this.c.pay * tip, `${p.cargo.short} delivered`, GOOD, `${pct(p.condition)} intact`);
    else this.panel.callout(p.condition > 0.85 ? 'Pristine delivery' : 'Delivered', p.condition > 0.85 ? GOOD : '#fff', `${p.cargo.short} ${pct(p.condition)}`, true);
    this.say(p.item.name, this.thanks(p)); this.lastWord = undefined;
    if (!this.aboard.length) { this.load = null; this.panel.hideBalance(); this.haul.clear(); }
    this.focus = undefined; this.show = 0;
    this.hearing = true; this.live.delivered?.(p, d); this.hearing = false;
    this.guide();
  }

  private clearAway(p: Load1) {
    p.unmark?.(); p.unmark = undefined; for (const o of p.unalso) o();
    for (const s of this.drops) if (s.of === p && s.live) this.unsplash(s, true);
    if (p.model) { if (p.state === 'aboard') this.deck.unload(p.model, this.door(this.here, 3), 0, { leaves: true }); else this.leaveProp(p.model); }
    p.model = undefined;
    this.letGuestOut(p);
    this.world.dismiss(p.hands.giver, 'idle', 1); this.world.dismiss(p.hands.taker, 'idle', 1); p.giver = p.taker = null; p.hands = {};
  }
  private withdraw(p: Load1) { if (p.state === 'done' || p.state === 'lost' || p.state === 'gone') return; this.clearAway(p); p.state = 'gone'; this.settleBed(); }
  private lose(p: Load1, why: string) {
    if (p.state !== 'aboard' && p.state !== 'waiting') return;
    this.clearAway(p); p.state = 'lost'; p.condition = 0; this.settleBed();
    this.sound(p.cargo.knock[1]); this.alarm(why, `${p.cargo.short} lost`);
    this.live.lost?.(p);
  }
  private settleBed() { if (!this.aboard.length) { this.load = null; this.panel.hideBalance(); this.haul.clear(); } this.focus = undefined; this.show = 0; }

  private hurt(p: Load1, k: number, why?: string) {
    if (p.state !== 'aboard') return;
    p.condition = clamp(p.condition - k);
    if (why && k > 0) { this.panel.callout(why, BAD, `${p.cargo.short} −${Math.max(1, Math.round(k * 100))}%`); this.react(p, 0.8); }
  }
  private react(p: Load1, hard: number) {
    if (this.puff > 0) return;
    this.puff = 0.5;
    const w = this.deck.root.getWorldPosition(tmp);
    this.burst(p.cargo.puff[0], { x: w.x, y: w.y + 1, z: w.z }, { count: hard > 0.7 ? 18 : 10, color: p.cargo.puff[1], scale: 0.8 });
  }

  private brace() {
    if (!this.load?.brace()) return;
    this.sound('handbrake', 1); this.sound('cloth', 0.9); this.sound('drop', 0.8); this.feel(0.35, 140); this.deck.squash = 1; this.show = 0;
    this.panel.callout('Load braced', COOL); this.owner.calm(this.s.elapsed);
    const p = this.aboard[0]; if (p) this.chat(p.item.name, BRACED, 2);
  }


  private spill(p: Load1, o: SpillOpts = {}): Spill {
    const worth = o.worth ?? 0.1, side = this.rng() < 0.5 ? 1.5 : -1.5;
    let at: XZ = [...(o.at ?? local(this.here, this.ride.yaw, -(this.ride.size.z / 2 + 5), side))];
    if (o.chase && !o.at) {
      const way = wayBetween(this.c.roads, this.here, p.to.lane);
      if (way && way.length > 80) { const q = way.sample(clamp(this.mo.speed * 3, 30, 45)); at = [q.at[0] - q.dz * 2, q.at[1] + q.dx * 2]; }
    }
    if (this.s.sites.blocked(at, 0.5)) at = [...this.here];
    const obj = this.stand(o.prop ?? 'box', at, this.rng() * 6, 1.3), end = obj.position.clone(), from = this.deck.root.getWorldPosition(new THREE.Vector3());
    const d: Dropped = { p: at, age: 0, live: true, o: obj, of: p, worth, opt: o, landed: false, off: this.s.marker({ id: `jobs-spill-${this.spilled++}`, at: () => d.p, kind: 'parcel', label: o.label ?? 'Dropped piece', color: WARN }) };
    const far = from.distanceTo(end), tall = o.prop === 'balloons', arc = Math.min(5, 1.2 + Math.max(0, far - 10) * 0.1);
    if (tall) obj.scale.setScalar(0.7);
    this.stage.animate(clamp(far / 30, 0.7, 1.4), (u) => { obj.position.lerpVectors(from, end, u); obj.position.y += Math.sin(u * Math.PI) * arc; if (!tall) obj.rotation.x = u * Math.PI * 2; },
      () => { obj.rotation.x = 0; d.landed = true; this.aloft = this.aloft.filter((q) => q !== d); this.burst('dust', end, { count: 10 }); this.sound('impact_wood', 0.8); });
    this.drops.push(d); this.aloft.push(d);
    p.condition = clamp(p.condition - worth, 0.02, 1);
    this.panel.callout(`${o.label ?? 'Piece'} overboard!`, WARN, `${o.chase ? 'Chase it down' : 'Go back'} for +${pct(worth)}`);
    this.remark('spill', p.item.name, o.line ?? SPILLED, 4); this.touch('warn', 0.8, 180);
    return d;
  }
  private spilled = 0; private aloft: Dropped[] = [];
  private fore(p: XZ) { return -((p[0] - this.ride.position.x) * Math.sin(this.ride.yaw) + (p[1] - this.ride.position.z) * Math.cos(this.ride.yaw)); }
  private unsplash(d: Dropped, leave: boolean) {
    if (!d.live) return;
    d.live = false; d.off();
    if (leave) {
      const t = this.world.leave(d.o, d.p, { leaves: true });
      if (t && d.opt.prop === 'balloons') { const o = d.o, y = o.position.y; this.world.animate(t, 12, (u) => { o.position.y = y + u * u * 60 + u * 6; o.rotation.y += 0.01; }, () => this.world.lift(o)); }
    }
  }
  private tendSpills(dt: number) {
    for (const d of this.drops) {
      if (!d.live) continue;
      d.age += dt;
      if (d.landed && d.opt.drift) {
        const q: XZ = [d.p[0] + d.opt.drift[0] * dt, d.p[1] + d.opt.drift[1] * dt];
        if (!this.s.sites.blocked(q, 0.4)) { d.p[0] = q[0]; d.p[1] = q[1]; const g = this.s.ground(q); d.o.position.set(g.x, g.y, g.z); d.o.rotation.y += dt * 2; }
      }
      if (d.age > 1.5 && dist(this.here, d.p) < 6) {
        this.unsplash(d, false);
        const o = d.o, a = o.position.clone(), k = o.scale.x;
        this.stage.animate(0.35, (u) => { o.position.lerpVectors(a, this.deck.root.getWorldPosition(tmp), ease(u)); o.position.y += Math.sin(u * Math.PI); o.scale.setScalar(k * (1 - 0.6 * u)); }, () => o.removeFromParent());
        d.of.condition = clamp(d.of.condition + d.worth); if (!d.opt.chase) { this.addTime(6); this.grace += 6; }
        this.sound('pickup'); this.panel.callout('Recovered', GOOD, `+${pct(d.worth)} ${d.of.cargo.short}`); this.feel(0.3);
        d.opt.got?.();
      } else if (d.opt.life && d.age > d.opt.life) { this.unsplash(d, true); d.opt.missed?.(); }
    }
    if (this.drops.some((d) => !d.live)) this.drops = this.drops.filter((d) => d.live);
  }


  private makeHost(): Host {
    const me = this, P = (p: Piece) => p as Load1;
    return {
      sh: this, roads: this.c.roads, level: this.level, rng: this.rng, motion: this.mo,
      get here() { return me.here; }, get pieces() { return me.list; }, get t() { return me.t; }, get left() { return me.time; },
      get room() { return me.room; }, get busy() { return me.wait > 0; }, get style() { return me.style; }, get spills() { return me.drops; },
      hurt: (p, k, why) => this.hurt(P(p), k, why),
      jolt: (k) => { if (this.load) { this.load.z += 0.5 * k; this.deck.squash = 1; this.sound('bump_suspension', clamp(k)); this.feel(clamp(k * 0.6), 200); } },
      credit: (k, why) => { this.bonus += k; if (why) { if (k >= 0) this.cheerUp(why); else this.panel.callout(why, WARN); } },
      tip: (s, why, note) => this.award(this.c.pay * s, why, GOOD, note),
      addTime: (s) => this.addTime(s),
      chose: (w) => { this.choices.push(w); },
      offer: (i) => {
        let p = i instanceof Load1 ? i : undefined;
        if (!p) { p = new Load1(recast(i as Item, (i as Item).to.name), this.level); this.list.push(p); }
        p.state = 'waiting'; this.stage1(p); this.focus = undefined; this.guide();
        return p;
      },
      withdraw: (p) => { this.withdraw(P(p)); this.guide(); },
      lose: (p, why) => { this.lose(P(p), why); this.guide(); },
      redirect: (p, to) => { const q = P(p); q.to = to; if (q.state === 'aboard') this.greet(q); this.guide(); },
      alsoTo: (p, d) => {
        const q = P(p); q.also.push(d); if (d.time) this.addTime(d.time);
        const off = this.s.marker({ id: `jobs-also-${this.spilled++}`, at: d.to.lane, kind: 'parcel', icon: 'delivery', label: d.label, color: d.color ?? WARN });
        const drop = () => { off(); q.also = q.also.filter((x) => x !== d); this.guide(); };
        this.offs.push(off); q.unalso.push(off);
        return drop;
      },
      setDue: (p, s) => { const q = P(p); q.due = s; q.late = false; },
      setNeeds: (p, n) => { const q = P(p); q.needs = n; q.loose = n.loose ?? 0; },
      lock: (p, on) => { P(p).locked = on; this.guide(); },
      load: (p) => this.take(P(p)), deliver: (p) => this.give(P(p)),
      mark: (m) => {
        this.spots.add(m);
        const off = this.s.marker({ id: `jobs-mark-${this.spilled++}`, at: m.at, kind: 'parcel', icon: m.icon ?? 'dash', label: m.label, color: m.color ?? WARN });
        const drop = () => { off(); this.spots.delete(m); };
        this.offs.push(off); this.unmarks.set(m, drop);
        return drop;
      },
      way: (w) => { this.ways.add(w); return () => { this.ways.delete(w); }; },
      spill: (p, o) => this.spill(P(p), o),
      put: (l, at, yaw = 0, k = 1) => {
        const what = lookKey(l), t = this.world.claimThing(what, at, this.i) ?? this.world.thing(() => this.staging.model(l), at, yaw, k, { what, round: this.i, leaves: this.s.sites.onRoadway(at) });
        t.claimed = true; return t.o;
      },
      stands: (o) => { const t = this.world.of(o); return !!t && t.shown && !t.gone; },
      staged: true,
      cleanup: (fn) => { this.offs.push(fn); },
      finish: () => this.finishRound(),
    };
  }
  private unmarks = new Map<Mark, () => void>();


  private open1(): Load1[] {
    return this.list.filter((p) => (p.state === 'aboard' && !p.locked) || (p.state === 'waiting' && !this.why(p)));
  }
  private spot(p: Load1): XZ { return p.state === 'aboard' ? p.to.lane : p.item.from.lane; }

  private choose(): Load1 | undefined {
    const open = this.open1(), want = this.live.prefer?.() as Load1 | undefined;
    if (want && open.includes(want)) return want;
    const must = open.filter((p) => !p.item.optional || p.state === 'aboard'), pool = must.length ? must : open;
    if (this.style === 'careless') return pool.find((p) => p.state === 'aboard') ?? pool[0];
    const cost = (p: Load1) => {
      let c = dist(this.here, this.spot(p));
      if (p.due !== undefined && !p.late) c -= 150;
      if (p.state === 'aboard' && p.needs.fade) c -= 200;
      if (p.state === 'waiting' && this.aboard.length) {
        const on = this.aboard[0], extra = c + dist(p.item.from.lane, on.to.lane) - dist(this.here, on.to.lane);
        c = extra < 160 ? c - 60 : c + 400;
      }
      return p === this.focus ? c - 40 : c;
    };
    return pool.reduce<Load1 | undefined>((b, p) => (!b || cost(p) < cost(b) ? p : b), undefined);
  }

  private guide() {
    if (this.over || this.ended) return;
    const own = this.live.goal?.();
    this.focus = this.choose();
    const lead = [...this.spots].find((m) => m.lead);
    if (own) { this.goal(own.text, own.at ?? (this.focus && this.spot(this.focus))); return; }
    if (lead) { this.goal(lead.lead!, lead.at); return; }
    const p = this.focus;
    if (!p) { if (this.live.over || this.list.some((q) => q.state === 'aboard' || q.state === 'hidden')) this.goal(this.round.title, undefined); return; }
    const open = this.open1().filter((q) => !q.item.optional);
    if (p.state === 'aboard') this.goal(p.also.length ? `Choose a drop: ${p.to.name} or ${p.also[0].label}` : `Deliver the ${p.cargo.name} to ${p.to.name}`, p.to.lane);
    else if (open.length > 1 && !this.aboard.length) this.goal(p.item.group ? `Choose one load to haul (${open.length} waiting)` : `Pick up a load (${open.length} waiting)`, p.item.from.lane);
    else this.goal(`Fetch the ${p.cargo.name} at ${p.item.from.name}`, p.item.from.lane);
  }


  private recall = new Recall();
  parkedOff(dt: number) { this.recall.away(this.s.step, this.verb, dt); }
  tick(dt: number) {
    this.recall.back(this.s.step);
    this.t += dt; this.rattle -= dt; this.creak -= dt; this.puff -= dt;
    for (const p of this.list) for (const f of [p.giver, p.taker]) if (f && !f.moving) {
      const close = dist(f.p, this.here) < 45;
      if (close !== (f.anim === 'wave')) { f.play(close ? 'wave' : 'idle'); if (close) f.face(this.here); }
    }
    if (this.wait > 0) { this.wait -= dt; this.still(dt); this.sense(dt); return; }
    if (this.next) { this.next = false; this.open(); return; }
    if (this.over) return;
    this.sense(dt);
    this.carry(dt);
    this.tendSpills(dt);
    this.live.tick?.(dt);
    if (!this.s.live || this.over) return;
    this.clocks(dt);
    for (const m of [...this.spots]) {
      const d = dist(this.here, m.at);
      if (d < (m.r ?? 10) && (m.how !== 'stop' || this.mo.speed < 4)) { this.unmarks.get(m)?.(); m.hit(m); this.guide(); }
    }
    if (!this.s.live || this.over) return;
    this.arrive(dt);
    if (!this.s.live || this.over) return;
    if (this.live.over?.() ?? !this.list.some((p) => (p.state === 'aboard') || (p.state === 'waiting' && !p.item.optional))) { this.finishRound(); return; }
    if (this.load) this.panel.balance(this.load.x, this.load.z, this.load.braced);
    this.idle = this.open1().length || this.spots.size || this.live.goal?.() || this.live.act?.() ? 0 : this.idle + dt;
    if (this.idle > 15) { this.idle = 0; this.finishRound(); return; }
    if ((this.show -= dt) <= 0) { this.show = 0.1; this.guide(); this.hud(); }
  }
  private idle = 0;

  private sense(dt: number) {
    const v = this.ride, m = this.mo;
    if (dt <= 0) return;
    const jump = Math.abs(v.speed - this.sp) > 6;
    let a = (v.speed - this.sp) / dt, lat = (wrapAngle(v.yaw - this.yaw) / dt) * v.speed;
    this.sp = v.speed; this.yaw = v.yaw; this.bump -= dt;
    if (jump || (this.calm -= dt) > 0 || this.bump > 0) { a = 0; lat = 0; if (jump) this.calm = Math.max(this.calm, 0.4); }
    else if (v.handling) { a = v.handling.accel; lat = v.handling.lateral; }
    if (v.speed < -0.5) a = -a;
    const k = 1 - Math.exp(-dt * 8);
    m.accel += (clamp(a, -20, 20) - m.accel) * k; m.lateral += (clamp(lat, -20, 20) - m.lateral) * k;
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.offRoad = /grass|dirt|gravel|mud|mulch|soil|sand|field/.test(this.S.world?.surfaceAt(v.position.x, v.position.z, v.position.y) ?? 'asphalt'); }
    m.speed = Math.abs(v.speed); m.rough = this.offRoad ? m.speed : 0;
    const h = this.here;
    if (this.last) m.driven += Math.min(3, dist(this.last, h));
    this.last = h;
  }

  private carry(dt: number) {
    const L = this.load, m = this.mo, on = this.aboard;
    m.braced = !!L?.braced; m.lean = 0;
    if (!L || !on.length) return;
    const cooling = L.cooldown > 0;

    if (L.condition <= 0) { this.probeFail(); return; }
    L.condition = 1; L.weak = on[0].cargo.weak;
    L.tick(dt, m.accel, m.lateral, 0);
    if (cooling && L.cooldown <= 0) this.sound('toggle', 0.5);
    if (this.live.patches === false) (this.haul as unknown as { since: number }).since = 0;
    this.haul.tick(dt);
    const patched = 1 - L.condition;
    L.condition = 1;
    const shake = this.shake.tick(dt, m.speed, m.accel, L.braced) * dt;
    const crowd = 1 + 0.06 * (on.length - 1);
    let worst = on[0], most = 0;
    for (const p of on) {
      p.aboard += dt; p.cool -= dt;
      const b = p.body; b.condition = 1; b.straps = L.straps > 0 ? L.straps + dt : 0;
      const k = (p.needs.fragile ?? 1) * (this.live.strain?.(p) ?? 1) * crowd;
      const hit = (b.tick(dt, m.accel, m.lateral, m.rough) + patched) * k + shake * clamp(k, 0.9, 1.3);
      p.lean = b.lean;
      if (b.lean > m.lean) { m.lean = b.lean; L.x = b.x; L.z = b.z; }
      p.slow = p.needs.minSpeed && m.speed < p.needs.minSpeed ? p.slow + dt : Math.max(0, p.slow - dt * 2);
      const moving = p.aboard > 6 && p.slow > 2.5 && dist(this.here, p.to.lane) > 60;
      p.condition = clamp(p.condition - hit - wear(p.needs, m.speed, moving, L.braced) * dt);
      if (hit > most) { most = hit; worst = p; }
      p.strain = Math.max(0, p.strain + hit - dt * 0.004);
      if (p.loose > 0 && p.cool <= 0 && p.strain > 0.035 && m.speed > 4) { p.loose--; p.cool = 6; p.strain = 0; this.spill(p); }
      if (!p.warned && p.condition < 0.25 && p.condition > 0) { p.warned = true; this.alarm(`${p.cargo.short} barely holding`, 'Held together by hope and tape'); }
      if (p.condition <= 0) this.lose(p, `The ${p.cargo.name} is ruined`);
    }
    if (most > 0 && this.rattle <= 0) {
      const hard = clamp(0.35 + (most / Math.max(dt, 0.01)) * 4, 0.35, 1);
      this.rattle = 0.45; this.sound(worst.cargo.knock[0], hard); this.feel(hard * 0.5, 150); this.react(worst, hard);
      if (this.silence > -1.5) this.remark('ouch', worst.item.name, m.rough > 6 && m.lean < 1 ? PAVEMENT : worst.cargo.ouch, 7);
    } else if (m.lean > 0.75 && this.creak <= 0) { this.creak = 1.2; this.sound(on[0].cargo.knock[0], 0.25, undefined, 0.8); this.feel(0.15, 80); }
    const c = on.find((p) => p.state === 'aboard' && p.chats < p.cargo.chat.length);
    if (c && this.silence > 7 && m.lean < 0.6 && dist(this.here, c.to.lane) > 80 && this.chat(c.item.name, c.cargo.chat[c.chats])) c.chats++;
  }

  private clocks(dt: number) {
    for (const p of this.list) {
      if (p.due === undefined || p.late || (p.state !== 'aboard' && p.state !== 'waiting')) continue;
      p.due -= dt;
      if (p.due > 0) continue;
      p.due = 0; p.late = true;
      if (p.item.late === 'lose') this.lose(p, `Too late for the ${p.cargo.name}`);
      else { p.condition = Math.max(0.05, p.condition - LATE); this.alarm(`${p.cargo.short} is late`, `−${pct(LATE)}`); }
      this.live.late?.(p);
    }
  }

  private passable(p: Load1) {
    return !!p.item.optional || !!p.item.group || (this.round.kind === 'loads-clash' && this.aboard.length > 0);
  }

  private arrive(dt: number) {
    let best: { at: XZ; go: () => void; chosen?: boolean } | undefined, bd = REACH;
    const consider = (at: XZ, go: () => void, chosen = false) => { const d = dist(this.here, at); if (d < bd) { bd = d; best = { at, go, chosen }; } };
    for (const p of this.list) {
      if (p.state === 'aboard' && !p.locked) {
        const all = (at: XZ) => { for (const q of this.aboard) if (!q.locked && dist(q.to.lane, at) < 6) this.give(q); };
        consider(p.to.lane, () => all(p.to.lane));
        for (const d of p.also) consider(d.to.lane, () => this.give(p, d));
      }
    }
    if (!best) for (const p of this.list) if (p.state === 'waiting' && (dist(this.here, p.item.from.lane) < CHOSEN || !this.passable(p))) consider(p.item.from.lane, () => {
      const no = this.why(p);
      if (no) { if (!p.refused) { p.refused = true; this.refuse(no); } return; }
      this.take(p);
    }, this.passable(p));
    for (const p of this.list) if (p.refused && dist(this.here, p.item.from.lane) > REACH + 5) p.refused = false;
    if (!best) { this.parked([1e9, 1e9], 1, dt); return; }
    if (this.parked(best.at, REACH, dt, best.chosen ? 2.5 : 4)) best.go();
  }

  crashed(force: number) {
    if (!this.load || force < 3.5 || this.closing || this.wait > 0 || this.s.elapsed - this.knocked < 1.5) return;
    this.knocked = this.s.elapsed;
    this.bump = 0.4; this.mo.accel = this.mo.lateral = 0; this.show = 0;
    let most = 0, worst: Load1 | undefined;
    for (const p of this.aboard) {
      p.body.condition = 1;
      const k = crashLoss(p.body.crash(force) * (p.needs.fragile ?? 1) * (this.live.strain?.(p) ?? 1));
      p.condition = clamp(p.condition - k); p.strain += k;
      if (k > most) { most = k; worst = p; }
    }
    this.load.z += 0.6;
    if (worst && most > 0.02) {
      this.sound(worst.cargo.knock[force > 8 ? 1 : 0], clamp(force / 14, 0.4, 0.9));
      if (most > 0.08) this.panel.flash(BAD);
      this.feel(clamp(force / 14, 0.4, 0.9), 220);
      this.panel.callout('Crash!', BAD, `Cargo −${Math.round(most * 100)}%`);
      this.remark('ouch', worst.item.name, this.owner.say(this.owner.knock(most, this.s.elapsed), worst.cargo.ouch), 3);
    }
    this.live.crashed?.(force);
  }

  private hud() {
    const on = this.aboard, bars: Bar[] = [];
    for (const p of on.slice(0, 3)) bars.push({ label: p.cargo.short, value: p.condition, urgent: p.condition < 0.25, text: p.due !== undefined && !p.late ? `${pct(p.condition)} · ${Math.ceil(p.due)}s` : undefined });
    for (const p of this.list) if (p.state === 'waiting' && p.due !== undefined && !p.late && bars.length < 3) bars.push({ label: `${p.cargo.short} waiting`, value: clamp(p.due / (p.item.due || 60)), text: `${Math.ceil(p.due)}s`, color: WARN, urgent: p.due < 10 });
    const extra = this.live.bars?.() ?? [];
    bars.push(...extra.slice(0, 2));
    const lo = Math.max(0, ...on.map((p) => p.needs.minSpeed ?? 0)), hi = Math.min(99, ...on.map((p) => p.needs.maxSpeed ?? 99)), sp = this.mo.speed;
    if ((lo > 0 || hi < 99) && bars.length < 4 && !extra.some((b) => /mph/.test(b.text ?? ''))) {
      const fast = sp > hi, slow = sp < lo && on.some((p) => p.aboard > 6), top = (hi < 99 ? hi : lo) * 1.5;
      bars.push({ label: 'Pace', value: clamp(sp / top), text: fast ? 'Too fast' : slow ? 'Too slow' : 'Good', color: fast || slow ? BAD : GOOD, urgent: fast || slow });
    }
    const L = this.load;
    if (L && bars.length < 4) bars.push({ label: L.braced ? 'Braced' : 'Brace', value: L.braced ? L.straps / 2.5 : 1 - L.cooldown / 9, color: L.braced ? COOL : L.cooldown > 0 ? GREY : GOOD, text: L.braced ? 'Holding' : L.cooldown > 0 ? `${Math.ceil(L.cooldown)}s` : 'Ready' });
    const km = metric();
    if (km) for (const b of bars) if (b.text) b.text = inUnits(b.text, true);
    this.panel.bars(L && bars.length < 3 ? this.haul.bars(bars) : bars);
    this.panel.say(inUnits(this.hint(on), km));
  }

  private hint(on: Load1[]): string {
    const L = this.load, sp = this.mo.speed;
    const fell = this.drops.find((d) => nagging(d.age, dist(d.p, this.here), !!d.opt.life));
    if (fell) return fell.opt.chase && this.fore(fell.p) > 0 ? 'Chase it down! Drive through it' : 'Something fell off! Swing back and drive over it';
    const own = this.live.hint?.();
    if (own) return L && this.shake.fast(sp) && this.t % 6 < 2.5 ? 'Too fast! The load is rattling' : own;
    if (!L) return this.round.pitch;
    if (this.mo.lean > 0.75 && L.cooldown <= 0 && !this.live.act?.()) return 'Wobbling! Press [E] to brace';
    for (const p of on) {
      if (p.needs.maxSpeed && sp > p.needs.maxSpeed) return `Too fast for the ${p.cargo.name}! Ease off`;
      if (p.needs.minSpeed && sp < p.needs.minSpeed && p.aboard > 6 && p.slow > 1.5 && dist(this.here, p.to.lane) > 60) return `Too slow for the ${p.cargo.name}! Speed up`;
    }
    if (this.shake.fast(sp)) return 'Too fast! The load is rattling';
    return this.haul.hint(on.find((p) => p.needs.tip)?.needs.tip ?? (this.novice ? `${TIP[on[0].cargo.weak]}. [E] braces the load` : TIP[on[0].cargo.weak]));
  }

  paint(fx: Markers) {
    this.deck.paint(this.dt, this.load?.x ?? 0, this.load?.z ?? 0, this.t);
    if (this.closing || this.over) return;
    this.live.paint?.(fx);
    for (const w of this.ways) {
      const s = w.path.project(this.here).s, k0 = Math.ceil(s / 6) * 6, pts: XZ[] = [];
      for (let k = k0; k <= Math.min(w.path.length - 2, s + 120); k += 6) pts.push(w.path.sample(k).at);
      if (pts.length > 1) fx.guide(pts, w.color, w.width ?? 1.6, k0);
    }
    for (const m of this.spots) {
      if (m.gate) fx.gate(m.at[0], m.at[1], m.gate.yaw, m.gate.width, m.color ?? WARN, 'next', 0);
      else this.beacon(m, m.at, Math.min(5, (m.r ?? 10) * 0.5), m.color ?? WARN, m.icon ?? 'dash', !!m.lead);
    }
    for (const d of this.drops) this.cue(d, d.p, WARN, 'delivery');
    if (this.wait > 0) return;
    this.haul.paint();
    const drawn: XZ[] = [];
    const ring = (key: unknown, at: XZ, c: string, main: boolean) => {
      if (drawn.some((q) => dist(q, at) < 6)) return;
      drawn.push(at); this.beacon(key, at, main ? 4.5 : 3.5, c, this.s.icon, main);
    };
    const f = this.focus;
    if (f) ring(f, this.spot(f), f.item.color ?? this.s.color, true);
    for (const p of this.open1()) {
      if (p !== f) ring(p, this.spot(p), p.item.color ?? (p.item.optional ? WARN : COOL), false);
      if (p.state === 'aboard') for (const d of p.also) ring(d, d.to.lane, d.color ?? WARN, false);
    }
  }


  pilot(): PilotHint {
    const own = this.live.pilot?.() ?? {}, on = this.aboard, wild = this.style === 'careless';
    const q: PilotHint = { cruise: wild ? 24 : on.length ? cruiseFor(on.map((p) => p.needs)) : 18, gentle: !wild && on.length > 0, stop: true };
    const alt = this.focus?.state === 'aboard' ? this.live.aim?.(this.focus) : undefined;
    if (alt) q.goal = alt.to.lane;
    const m = [...this.spots].find((s) => s.pilot ?? !!s.lead);
    if (m) { q.goal = m.at; q.stop = m.how === 'stop'; }
    const d = this.drops.find((s) => s.live && s.age < 20 && dist(s.p, this.here) < 60 && (this.fore(s.p) > 0 || (this.style === 'fetch' && !s.opt.chase)));
    if (d && !wild) { q.goal = d.p; q.stop = false; q.cruise = 10; }
    const a: Act | undefined = this.live.act?.();
    this.tap++;
    if (this.tap % 4 === 0 && (a ? a.pilot : !wild && this.load && this.mo.lean > 0.9 && this.load.cooldown <= 0)) q.keys = ['KeyE'];
    if (on.length && on[0].aboard > 8 && this.mo.speed > 8) q.moment = this.round.kind;
    return { ...q, ...own };
  }

  probe() {
    const p = this.list.find((q) => q.state === 'waiting');
    if (p && !this.aboard.length) {
      const v = this.ride, [x, z] = p.item.from.lane;
      this.S.traffic?.clear?.(x, z, 20);
      v.place(x, (this.S.world?.groundY(x, z) ?? v.position.y) + 0.1, z, p.item.from.yaw, 0);
      this.take(p);
    }
    this.live.probe?.();
  }
  probeFail() { this.s.fail('The cargo is ruined'); }

  settle(dt: number) { this.world.tick(dt); }

  giveUp() { this.live.end?.(); this.tidy(); this.world.ending(); super.giveUp(); }
  retire(won = true) { super.retire(won); this.handOver(won); }
  private handed = false;
  private handOver(won: boolean) {
    if (this.handed) return;
    this.handed = true;
    for (const d of this.aloft) if (!d.landed && d.o.parent) { const g = this.s.ground(d.p); d.o.position.set(g.x, g.y, g.z); d.o.rotation.x = 0; }
    this.aloft = [];
    this.world.ending();
    if (won) { letOut(this); let n = 0; for (const f of this.stage.figs) if (!this.world.handOf(f)?.off) sendOff(this, f, n++); }
    this.deck.abandon();
    this.world.end();
  }
}
