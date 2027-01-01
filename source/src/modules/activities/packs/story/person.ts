import { gentle } from '../../peaceful-story/stage.ts';
import { friendly } from '../../peaceful-story/words.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { V3 } from '../../../../core/physics.ts';
import { fillPronouns, type Anim, type Appearance, type Character, type Gender, type GenderVoice } from '../../../characters/api.ts';
import { actorOf, keepCast, recastActor, roleOn, stamp, voiceFor } from '../../play-story/people.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { climbLate } from '../../entry-cast/cast.ts';
import { watchStoryCast } from '../../companions/story.ts';
import type { LateClimb } from '../../entry-cast/late.ts';
import { takeWheel } from '../../entry-cast/owner.ts';
import { dist, type Path } from '../../graph.ts';
import { storyWho } from '../../nstory/persona.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { dress, type Who } from './cast.ts';
import { attempt, gestures, spawnActor, type Actor } from './hooks.ts';
import type { Escort } from './escort.ts';
import { clamp, toPath } from './rules.ts';
import { inSight, offstage } from './sight.ts';
import { dismissMember, enlist, heldBy, reclaim } from '../../play-real/story/index.ts';

export interface Crowd { ctx: Ctx; sites: Sites; route(a: XZ, b: XZ): XZ[];   way?(a: XZ, b: XZ, direct: number): Path; trail?(at: () => XZ, b: XZ): XZ[]; height(p: XZ, near?: number): number }

type Mode = 'stand' | 'walk' | 'follow';
const SHOW = 110;

export class Person {
  readonly who: Who;
  readonly look: Appearance;
  at: XZ;
  y: number;
  yaw: number;
  mode: Mode = 'stand';
  speed = 0;
  watch = true;
  seat: { car: Vehicle; n: number } | null = null;
  private w: Crowd;
  private actor: Actor | null = null;
  private body: Character | null = null;
  private pose: Anim = 'idle';
  private briefly: { anim: Anim; t: number } | null = null;
  private path: Path | null = null;
  private s = 0;
  private pace = 1.6;
  private arrive?: () => void;
  private goal?: () => XZ;
  private gap = 2;
  private trail: XZ[] = [];
  private faceTo: XZ | null = null;
  private play: Anim | '' = '';
  private sent: { at: XZ; t: number } = { at: [0, 0], t: 0 };
  private v3: V3 = { x: 0, y: 0, z: 0 };
  private shadow: { id: number; position: V3; state: string; gender?: Gender; role?: string; appearance?: Appearance; voice?: GenderVoice } = { id: -1, position: this.v3, state: 'npc' };
  private gone = false;
  top = 7;
  escort: Escort | null = null;
  private aimAt: () => XZ = () => (this.escort ? (this.actor ? this.escort.glide : this.escort.aim) : this.at);

  constructor(w: Crowd, who: Who, at: XZ, yaw: number, pose: Anim = 'idle') {
    if (who.kept && who.name === 'Casey') who = storyWho(who, w.ctx.services.characters);
    this.w = w; this.who = who; this.at = [at[0], at[1]]; this.yaw = yaw; this.pose = pose;
    this.y = w.height(at);
    this.look = dress(who, w.ctx.services.characters);
    this.adopt();
    this.sync();
  }

  private adopt() {
    stamp(this.look, { name: this.who.name, role: roleOn(this.look, this.who.role), gender: this.who.gender ?? this.who.sex }, this.w.ctx.services.characters);
    Object.assign(this.shadow, { gender: this.look.gender, role: this.look.role, appearance: this.look, voice: voiceFor(this.look, this.who.name) });
    keepCast(this.who.name, this.look.gender!);
    const a = spawnActor(this.w.ctx, [this.at[0], this.at[1]], this.yaw, { ...actorOf(this.look, this.who.role), anim: this.pose, name: this.who.name, indoor: false, greet: false, invulnerable: true });
    if (!a) return;
    const p: XZ | undefined = a.position && [a.position.x, a.position.z];
    if (!p || !(dist(p, this.at) < 6)) { attempt(() => a.remove()); return; }
    this.actor = a; enlist(this.w, this, a);
  }
  private drop() {
    const a = this.actor;
    if (!a) return;
    this.actor = null;
    attempt(() => a.remove());
    if (this.path) { const end = this.path.points[this.path.points.length - 1].at; this.path = this.line(this.at, end); this.s = 0; }
    this.trail = [];
    if (this.mode === 'follow' && this.goal) this.rejoin(this.goal());
  }
  private ahead(end: XZ): XZ[] { if (!this.actor && this.w.trail) return this.w.trail(() => this.at, end); return this.line(this.at, end).points.slice(1).map((q) => q.at); }
  private line(a: XZ, b: XZ) {
    const s = this.w.sites;
    if (!this.actor && this.w.way) return this.w.way(a, b, 60);
    return dist(a, b) < 60 && s.clearLine(a, b) && !s.fenced(a, b) ? toPath([a, b], 2) : toPath([a, ...this.w.route(a, b), b], 2);
  }

  get visible() { return !this.seat; }
  get talking() { return !!this.briefly; }

  stand(pose: Anim = 'idle', face?: XZ) {
    this.mode = 'stand'; this.climbing = null; this.path = null; this.arrive = undefined; this.speed = 0; this.pose = pose; this.goal = undefined; this.dropEscort();
    this.faceTo = face ?? null;
    const a = this.actor;
    if (a) attempt(() => { a.stop(); if (face) a.face(face); if (!this.briefly) a.play(pose); });
  }
  face(p: XZ) {
    if (this.faceTo && dist(this.faceTo, p) < 1) return;
    this.faceTo = [p[0], p[1]];
    if (this.actor) attempt(() => this.actor!.face(p));
  }
  gesture(anim: Anim, t: number) {
    anim = gentle(anim);
    if (this.body && this.speed > 0.35) { attempt(() => gestures(this.body!).oneShot?.(anim, { seconds: t, upper: true })); return; }
    this.briefly = { anim, t }; if (this.actor && this.mode === 'stand') attempt(() => this.actor!.play(anim));
  }

  get rig() { return { actor: this.actor, body: this.body, pose: this.pose, act: this.briefly, feet: this.v3 }; }

  bark(text: string) {
    text = friendly(text);
    if (this.actor) { attempt(() => this.actor!.say(text)); return; }
    if (this.shadow.gender) text = fillPronouns(text, this.shadow.gender);
    this.w.ctx.events.emit('ped:say', { text, x: this.v3.x, y: this.v3.y + 1.95, z: this.v3.z, ped: this.shadow, name: this.who.name, kind: 'greet', gender: this.shadow.gender, voice: this.shadow.voice });
  }

  walk(to: XZ | Path, pace = 1.7, arrive?: () => void, exact = false) {
    this.exact = exact;
    this.path = to instanceof Array ? this.line(this.at, to) : to;
    if (dist(this.path.points[0].at, this.at) > 1.5) this.path = toPath([...this.line(this.at, this.path.points[0].at).points.map((q) => q.at), ...this.path.points.slice(1).map((q) => q.at)], 2);
    this.s = 0; this.pace = pace; this.mode = 'walk'; this.climbing = null; this.arrive = arrive; this.goal = undefined; this.halted = false; this.dropEscort();
    this.sendWalk();
  }
  private order = 0;
  private exact = false;
  private sendWalk() {
    const a = this.actor, path = this.path;
    if (!a || !path) return;
    const end = path.points[path.points.length - 1].at, id = ++this.order;
    this.sent = { at: [this.at[0], this.at[1]], t: 0 };
    const p = attempt(() => a.walkTo(end, { speed: this.pace, run: this.pace > 2.6, within: this.exact ? 0.25 : 0.8 }));
    if (!p) { this.drop(); return; }
    const live = () => this.actor === a && id === this.order && this.path === path && this.mode === 'walk' && !this.halted;
    p.then((ok) => {
      if (!live()) return;
      this.at[0] = a.position.x; this.at[1] = a.position.z;
      if (ok && dist(this.at, end) < 4) this.finished(); else this.drop();
    }, () => { if (live()) this.drop(); });
  }
  halted = false;
  get progress() { return this.s; }
  halt(on: boolean) {
    if (on === this.halted) return;
    this.halted = on;
    if (this.actor && this.mode === 'walk') { if (on) { this.order++; attempt(() => this.actor!.stop()); } else this.sendWalk(); }
  }
  setPace(v: number) {
    const was = this.pace; this.pace = v;
    if (this.actor && !this.halted && Math.abs(was - v) > 0.1) this.sendWalk();
  }

  accompany(e: Escort) {
    this.follow(this.aimAt, 0.9);
    this.escort = e; this.lagT = 0; this.native = false;
    if (this.actor) this.orderEscort();
  }
  private dropEscort() { this.escort = null; this.native = false; }
  private lagT = 0;
  private native = false;
  private cap = 0;
  private capT = 0;
  private orderEscort() {
    const P = this.w.ctx.services.player;
    if (this.native) attempt(() => this.actor!.follow(() => [P.position.x, P.position.z], { gap: 2, speed: this.cap || 9 }));
    else attempt(() => this.actor!.follow(this.aimAt, { gap: 0.9, speed: this.cap || 9, catchUp: false, mark: true }));
  }
  private keepUp(dt: number, me: XZ) {
    const e = this.escort!, d = dist(this.at, me), w = this.w;
    e.update(dt, me, this.at);
    const cap = Math.max(9.5, this.top, e.pace * 1.3 + 1);
    this.lagT = d > 22 ? this.lagT + dt : 0;
    if (this.lagT > 1.5 && !inSight(w.ctx, this.at) && !w.ctx.services.player.vehicle) {
      const q = offstage(w.ctx, w.sites, me, [6, 9, 12]);
      if (q) { this.place(q, kit.yawTo(q, me)); this.accompany(e); return; }
      this.lagT = 0.5;
    }
    if (this.actor && (this.capT -= dt) <= 0 && Math.abs(cap - this.cap) > 0.8) { this.cap = cap; this.capT = 1; this.orderEscort(); }
  }

  follow(goal: () => XZ, gap = 2.2) {
    this.dropEscort(); this.climbing = null;
    this.mode = 'follow'; this.goal = goal; this.gap = gap; this.path = null; this.arrive = undefined; this.halted = false;
    this.trail = [];
    if (this.actor) { this.sent = { at: [this.at[0], this.at[1]], t: 0 }; attempt(() => this.actor!.follow(goal, { gap, speed: this.top })); }
    else this.rejoin(goal());
  }
  private rejoin(g: XZ) { this.trail = dist(this.at, g) > this.gap ? this.ahead(g) : []; }

  place(at: XZ, yaw = this.yaw) {
    reclaim(this);
    let again = !!this.actor;
    const a = this.actor;
    this.climbing = null;
    this.at = [at[0], at[1]]; this.y = this.w.height(at); this.yaw = yaw; this.speed = 0; this.halted = false; this.order++;
    this.mode = 'stand'; this.path = null; this.arrive = undefined; this.faceTo = null; this.goal = undefined; this.dropEscort();
    if (a?.teleport) { attempt(() => { a.stop(); a.teleport!(at, yaw); }); again = false; }
    else if (a) { this.actor = null; attempt(() => a.remove()); }
    if (again) this.adopt();
    this.sync();
  }

  climbing: Vehicle | null = null;
  get inDoorway() { return !!this.actor?.vehicle && this.actor.state === 'board'; }
  climbIn(car: Vehicle, n: number, done: (ok: boolean) => void, role?: 'fare') {
    const a = this.actor;
    if (!a?.enter || !a.exit || this.seat) return false;
    this.stand('idle');
    const how = { seat: 'passenger' as const, run: true, role };
    const p = attempt(() => a.enter!(car, how));
    if (!p) return false;
    this.climbing = car; this.climbN = n; this.sent = { at: [this.at[0], this.at[1]], t: 0 };
    const id = ++this.order;
    p.then((ok) => { if (id !== this.order || this.actor !== a) return; this.climbing = null; if (ok) this.into(car, n); done(ok); }, () => { if (id === this.order) { this.climbing = null; done(false); } });
    return true;
  }
  private climbN = 0;
  private into(car: Vehicle, n: number) { this.climbing = null; this.order++; this.briefly = null; this.seat = { car, n }; this.at[0] = car.position.x; this.at[1] = car.position.z; }
  dismiss() {
    const a = this.actor;
    if (!a?.dismiss || this.gone) return false;
    this.late?.end(); this.late = null;
    this.actor = null; this.gone = true; this.dismissed = a;
    attempt(() => void a.dismiss!({ delay: 1 + (this.who.pick % 4) * 0.5 }).then(() => { this.dismissed = null; }));
    return true;
  }
  stepOut(car: Vehicle) {
    const a = this.actor;
    if (!a?.enter || !a.exit || this.seat) return false;
    attempt(() => { void a.enter!(car, { seat: 'driver', instant: true }); car.unoccupied = true; void a.exit!(); });
    car.unoccupied = true;
    return a.vehicle === car;
  }
  handOver(take: (a: Actor) => boolean) {
    const a = this.actor;
    if (!a || this.gone || this.seat || a.vehicle || !take(a)) return false;
    dismissMember(this);
    this.late?.end(); this.late = null;
    this.actor = null; this.gone = true; this.order++;
    return true;
  }
  recast(w: Crowd, a?: Actor | null) {
    this.w = w; this.top = 7; this.watch = true; this.briefly = null; this.halted = false; this.climbing = null;
    if (a) { recastActor(a, this.look, this.who.name); this.actor = a; this.gone = false; this.at = [a.position.x, a.position.z]; this.y = a.position.y; this.yaw = a.yaw; enlist(w, this, a); this.sync(); }
    else if (this.actor) enlist(w, this, this.actor);
    this.stand('idle');
  }
  private dismissed: Actor | null = null;
  get away() { return !this.dismissed; }
  get retired() { return this.gone; }
  get holder() { return { actor: this.actor ?? this.dismissed, body: this.body }; }
  private booked: Vehicle | null = null;
  private unbook() { this.booked?.cabin?.release(this); this.booked = null; }
  wayIn(car: Vehicle): XZ[] | null {
    if (this.booked !== car) this.unbook();
    if (!car.cabin || (this.actor?.enter && this.actor.exit)) return null;
    const s = car.cabin.claim(this, 'companion');
    this.booked = car;
    if (!s) return null;
    const d = car.cabin.doorAt(s, 0.2), to: XZ = [d.x, d.z], c = Math.cos(car.yaw), n = Math.sin(car.yaw), o = car.position;
    const side = (d.x - o.x) * c - (d.z - o.z) * n, mine = (this.at[0] - o.x) * c - (this.at[1] - o.z) * n;
    if (mine * side >= 0 || Math.abs(mine) < 0.5 || this.actor) return [to];
    const end = (car.size.z / 2 + 0.8) * ((this.at[0] - o.x) * n + (this.at[1] - o.z) * c < 0 ? -1 : 1), at = (x: number): XZ => [o.x + x * c + end * n, o.z - x * n + end * c];
    return [at(-side), at(side), to];
  }
  get wayOut(): XZ | null { const v = this.booked, s = this.seat && v?.cabin?.claim(this), d = s && v!.cabin!.doorAt(s, 0.2); return d ? [d.x, d.z] : null; }

  board(car: Vehicle, n: number,   soft = false) {
    const a = this.actor;
    this.climbing = null;
    if (this.booked !== car) this.unbook();
    this.mode = 'stand'; this.path = null; this.arrive = undefined; this.briefly = null; this.halted = false; this.order++; this.goal = undefined;
    this.dropEscort();
    this.seat = { car, n };

    const hidden = car.driver === 'ai';
    this.late?.end(); this.late = null;
    if (!hidden && a?.enter && a.exit) {
      if (soft && (this.late = attempt(() => climbLate(this.w.ctx, a, car)) ?? null)) { this.at[0] = car.position.x; this.at[1] = car.position.z; return; }
      attempt(() => { a.stop(); void a.enter!(car, { seat: 'passenger', instant: true }); });
      if (a.vehicle === car) {
        const s = dist(this.at, [car.position.x, car.position.z]) < car.size.z / 2 + 4 ? car.cabin?.claim(a) : null;
        if (s) car.cabin!.board(s, false, 0.8);
        this.at[0] = car.position.x; this.at[1] = car.position.z; return;
      }
    }
    this.wasScripted = this.wasScripted || !!a;
    this.late = hidden && a ? attempt(() => takeWheel(this.w.ctx, a, car, (q) => this.w.sites.blocked(q))) ?? null : null;
    if (hidden && !this.late && car.unoccupied) car.unoccupied = false;
    if (a) { this.actor = null; if (!this.late) attempt(() => a.remove()); }
    this.hidden = hidden;
    if (hidden) { if (this.body) this.body.object.visible = false; return; }
    if (car.cabin) { this.booked = car; const s = car.cabin.claim(this, 'companion'); if (s) car.cabin.board(s, false, 0.8); }
    if (this.body) { car.object.add(this.body.object); this.sitBody(); }
  }
  private wasScripted = false;
  private late: LateClimb | null = null;
  get walker() { return this.actor; }
  private hidden = false;
  alight(at: XZ, yaw: number) {
    if (!this.seat) return;
    if (this.late) { (this.late.drop ?? this.late.end)(); this.late = null; }
    const was = this.seat.car, a = this.actor, cab = this.booked?.cabin, held = cab?.claim(this);
    if (held) cab!.board(held, true, 0.8);
    this.unbook();
    this.seat = null; this.hidden = false;
    if (a) {
      if (a.vehicle) attempt(() => void a.exit!());
      const p: XZ = [a.position.x, a.position.z];
      this.pose = 'idle';
      if (dist(p, [was.position.x, was.position.z]) < 12 && dist(p, at) < 14) { this.at[0] = p[0]; this.at[1] = p[1]; this.y = a.position.y; this.stand('idle'); this.sync(); return; }
      this.place(at, yaw);
      return;
    }
    if (this.body) { this.w.ctx.scene.add(this.body.object); this.body.object.visible = true; this.body.object.rotation.set(0, yaw, 0); this.play = ''; }
    this.pose = 'idle';
    this.place(at, yaw);
    if (this.wasScripted) { this.wasScripted = false; this.adopt(); if (this.actor) this.freeBody(); }
  }

  private sitBody() {
    const b = this.body, s = this.seat;
    if (!b || !s) return;
    const seat = s.car.seat, off = this.w.ctx.services.characters?.seatOffset?.('drive');
    b.object.visible = !!seat && !!off;
    if (!seat || !off) return;
    const x = s.n === 1 ? seat.x : -seat.x;
    b.object.position.set(x - off.x, seat.y - 0.03 - off.y, seat.z - off.z + (s.n ? 0.85 : 0));
    b.object.rotation.set(0, 0, 0);
    if (s.car.cabin) { const own = s.car.cabin.claim(this); if (!own) { b.object.visible = false; return; } s.car.cabin.sit(b.object, own, { who: this }); b.object.userData.actor = true; }
    b.play('drive', 0); b.update(1.5); this.play = 'drive';
  }

  private freeBody() { if (this.body) { dismissMember(this); this.body.object.removeFromParent(); this.body.dispose(); this.body = null; this.play = ''; this.tried = false; } }

  remove() {
    if (this.dismissed) { const a = this.dismissed; this.dismissed = null; attempt(() => a.remove()); }
    if (this.gone) return;
    this.gone = true;
    this.late?.end();
    this.unbook();
    if (this.actor) { const a = this.actor; this.actor = null; attempt(() => a.remove()); }
    this.freeBody();
  }

  private sync() { this.v3.x = this.at[0]; this.v3.y = this.y; this.v3.z = this.at[1]; }

  private move(to: XZ, want: number, dt: number) {
    this.speed += clamp(want - this.speed, -14 * dt, 10 * dt);
    const d = dist(this.at, to), step = Math.min(d, this.speed * dt);
    if (d > 1e-4) {
      const ux = (to[0] - this.at[0]) / d, uz = (to[1] - this.at[1]) / d;
      this.at[0] += ux * step; this.at[1] += uz * step;
      if (step > 1e-4) this.yaw += wrapAngle(Math.atan2(-ux, -uz) - this.yaw) * Math.min(1, dt * 10);
    }
    return step;
  }

  private finished() {
    const f = this.arrive;
    this.mode = 'stand'; this.climbing = null; this.path = null; this.arrive = undefined; this.speed = 0; this.pose = 'idle'; this.faceTo = null; this.halted = false;
    if (this.actor) attempt(() => this.actor!.stop());
    f?.();
  }

  update(dt: number, player: XZ) {
    if (this.gone || heldBy(this)) return;
    if (this.briefly && (this.briefly.t -= dt) <= 0) { this.briefly = null; if (this.actor && this.mode === 'stand') attempt(() => this.actor!.play(this.pose)); }
    if (this.seat) {
      this.at[0] = this.seat.car.position.x; this.at[1] = this.seat.car.position.z;
      if (this.late && !this.late.tick(dt)) this.late = null;
      if (this.actor) return;
      if (this.hidden) return;
      if (!this.body) this.makeBody();
      if (this.body?.object.visible) this.body.update(dt);
      return;
    }
    if (this.escort && this.mode === 'follow') this.keepUp(dt, player);
    if (this.actor) this.track(dt, player);
    else if (this.mode === 'walk' && this.path) {
      const end = this.path.length, left = end - this.s;
      const want = this.halted || left < 0.05 ? 0 : Math.min(this.pace, Math.max(1, left * 3));
      this.speed += clamp(want - this.speed, -14 * dt, 10 * dt);
      this.s = Math.min(end, this.s + this.speed * dt);
      const c = this.path.sample(this.s), f = this.path.sample(this.s + 1.2).at;
      this.at[0] = c.at[0]; this.at[1] = c.at[1];
      if (this.speed > 0.1 && dist(f, c.at) > 0.2) this.yaw += wrapAngle(kit.yawTo(c.at, f) - this.yaw) * Math.min(1, dt * 8);
      if (this.s >= this.path.length - 0.05) this.finished();
    } else if (this.mode === 'follow' && this.goal) {
      const g = this.goal(), last = this.trail[this.trail.length - 1] ?? this.at;
      if (dist(last, g) > 40 && !this.escort) this.trail = this.ahead(g);
      else if (dist(last, g) > 1.5) this.trail.push([g[0], g[1]]);
      let len = dist(this.at, this.trail[0] ?? g);
      for (let i = 1; i < this.trail.length; i++) len += dist(this.trail[i - 1], this.trail[i]);
      if (this.trail.length > (this.escort ? 0 : 2) && dist(this.at, g) < (this.escort ? 20 : 12) && ((this.checkT -= dt) <= 0)) { this.checkT = 0.5; if (this.w.sites.clearLine(this.at, g) && !this.w.sites.fenced(this.at, g)) this.trail = [[g[0], g[1]]]; }
      const over = Math.max(len, dist(this.at, g)) - this.gap, e = this.escort;
      const want = e
        ? (e.pace > 1 ? clamp(e.pace + (over - 0.5) * 1.6, 0, Math.max(9.5, e.pace * 1.3 + 1)) : over > 0.8 || (over > 0.2 && this.speed > 0.5) ? clamp(1.6 + over * 1.2, 0, 7) : 0)
        : over > 0.3 ? clamp(1.4 + over * 1.3, 0, this.top) : 0;
      if (this.trail.length > 1 && dist(this.at, this.trail[0]) < 0.4) this.trail.shift();
      if (want > 0) this.move(this.trail[0] ?? g, want, dt);
      else { this.speed = Math.max(0, this.speed - 16 * dt); this.yaw += wrapAngle(kit.yawTo(this.at, e ? player : g) - this.yaw) * Math.min(1, dt * 5); }
    } else {
      this.speed = 0;
      const look = this.faceTo ?? (this.watch && dist(this.at, player) < 14 && this.pose !== 'sit_ground' ? player : null);
      if (look && dist(look, this.at) > 0.3) this.yaw += wrapAngle(kit.yawTo(this.at, look) - this.yaw) * Math.min(1, dt * 6);
    }
    if (!this.actor && (this.at[0] !== this.v3.x || this.at[1] !== this.v3.z)) this.y = this.w.height(this.at, this.y);
    this.sync();
    this.draw(dt);
  }
  private checkT = 0;

  private track(dt: number, player: XZ) {
    const a = this.actor!, p: XZ = [a.position.x, a.position.z];
    if (!Number.isFinite(p[0]) || a.state === 'removed') { this.drop(); return; }
    const v = a.speed ?? (dt > 0 ? dist(p, this.at) / dt : 0);
    this.y = a.position.y;
    this.speed += (v - this.speed) * Math.min(1, dt * 6);
    this.at[0] = p[0]; this.at[1] = p[1]; this.yaw = a.yaw ?? this.yaw;
    if (this.climbing) { if (a.vehicle === this.climbing) this.into(this.climbing, this.climbN); return; }
    if (this.mode === 'stand') { if (this.watch && !this.faceTo && dist(this.at, player) < 10 && (this.lookT -= dt) <= 0) { this.lookT = 0.8; attempt(() => a.face(player)); } return; }
    this.sent.t += dt;
    if (this.sent.t > 3.5) {
      const moved = dist(this.sent.at, this.at);
      this.sent = { at: [this.at[0], this.at[1]], t: 0 };
      const stuck = moved < 1 && !this.halted && (this.mode === 'walk' || (this.goal && !this.w.ctx.services.player.vehicle && dist(this.goal(), this.at) > this.gap + 8));
      if (stuck && this.escort && !this.native) { this.native = true; this.orderEscort(); return; }
      if (stuck) { this.drop(); return; }
    }
    if (this.mode === 'walk' && this.path) {
      const end = this.path.points[this.path.points.length - 1].at;
      this.s = Math.max(this.s, this.path.length - dist(this.at, end), Math.min(this.path.project(this.at).s, this.path.length - 2));
      if (dist(this.at, end) < (this.exact ? 0.3 : 1.5)) this.finished();
    }
  }
  private lookT = 0;

  private makeBody() {
    const chars = this.w.ctx.services.characters;
    if (!chars || this.tried) return;
    this.tried = true;
    const b = attempt(() => chars.create(this.look));
    if (!b?.object) return;
    this.body = b; this.play = '';
    if (this.seat) { this.seat.car.object.add(b.object); this.sitBody(); } else this.w.ctx.scene.add(b.object);
    enlist(this.w, this, b);
  }
  private tried = false;

  private draw(dt: number) {
    if (this.actor) return;
    const cam = this.w.ctx.camera.position, d = Math.hypot(cam.x - this.at[0], cam.z - this.at[1]);
    if (d > SHOW + 15) { this.freeBody(); return; }
    if (!this.body && d < SHOW) this.makeBody();
    const b = this.body;
    if (!b) return;
    b.object.visible = true;
    b.object.position.set(this.at[0], this.y, this.at[1]);
    b.object.rotation.y = this.yaw;
    const anim: Anim = this.speed > 3.2 ? 'run' : this.speed > 0.35 ? 'walk' : this.briefly?.anim ?? (this.mode === 'stand' ? this.pose : 'idle');
    const first = !this.play;
    b.play(anim, anim === 'run' || anim === 'walk' ? Math.max(1, this.speed) : 0);
    b.update(first ? 1.5 : dt);
    this.play = anim;
  }
}

watchStoryCast(Person.prototype);
