import { voiceOf, type Appearance, type Gender, type GenderVoice } from '../../../characters/api.ts';
import { shownGender } from '../../play-story/people.ts';
import { peacefulStarts } from '../../../player/peaceful-start/start.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import type { Agent } from '../../../pedestrians/agent.ts';
import type { Cast } from '../../../pedestrians/actors/cast.ts';
import { fellActor } from '../../../pedestrians/ncarin2/struck.ts';
import { outdoors } from '../../../pedestrians/nreact/room.ts';
import type { Ped, SayKind } from '../../../pedestrians/api.ts';
import { spares } from '../../peaceful-people/rules.ts';
import type { Person } from '../api.ts';
import { posted } from '../../../pedestrians/play-real/post.ts';

export interface Puppet {
  readonly ped: Ped;
  doing(): string;
  pose(): string;
  readonly vel: { x: number; z: number };
  goal(): { x: number; z: number } | null;
  out(): boolean;
  lying(): boolean;
  readonly held: boolean;
  hold(): boolean;
  free(): void;
  yieldUp(): void;
  move(vx: number, vz: number, dt: number): void;
  face(yaw: number, dt: number): void;
  show(anim: Anim, speed?: number): void;
  gesture(anim: Anim, seconds?: number): void;
  jolt(from: V3, k: number): void;
  say(text: string, kind: SayKind): void;
  topple(vx: number, vz: number): boolean;
  open(x: number, z: number): boolean;
  tick(dt: number): void;
}

const turnTo = (from: number, to: number, dt: number, rate = 9) => {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-rate * dt, Math.min(rate * dt, d));
};

interface Inner {
  body: Agent; cast: Cast; alive: boolean; hidden: boolean; gaze: V3 | null;
  order: { kind: string; to?: { x: number; z: number } }; lent: { kind: string } | null;
  loan: unknown; ride: unknown; going: unknown; passage: unknown; lure: unknown;
  hurtKind: string | null; hurt: number; floorY: number; idleAnim: Anim; gesture: Anim | null; moving: boolean; inside: string | null;
  tick(dt: number): void; sense(dt: number): void; step(dt: number, leg: null): void; clear(ax: number, az: number, bx: number, bz: number): boolean;
}

export const innerOf = (p: Person): Inner | null => {
  const a = p.actor as unknown as Inner | null;
  return a?.body && a.cast && a.order && typeof a.tick === 'function' ? a : null;
};

export class ActorPuppet implements Puppet {
  held = false;
  private a: Inner;
  private p: Person;
  private order: object | null = null;
  private eyes: V3 = { x: 0, y: 0, z: 0 };
  private ctx: Ctx;

  constructor(ctx: Ctx, p: Person, a: Inner) {
    this.ctx = ctx; this.p = p; this.a = a;
    const tick = a.tick.bind(a);
    a.tick = (dt) => {
      if (this.held && this.mine()) {
        const b = a.body, f = a.cast.sim.focus;
        b.dist = Math.hypot(b.position.x - f.x, b.position.z - f.z);
        if (!a.inside) a.sense(dt);
        if (!a.hurtKind && a.alive) return;
      }
      this.held = false;
      tick(dt);
    };
  }
  private mine() { const a = this.a; return a.alive && !a.loan && !a.hurtKind && !a.ride && !a.hidden && a.order === this.order; }
  get ped(): Ped { return this.a.body; }
  get vel() { return this.a.body.velocity; }
  doing() { return (this.a.lent ?? this.a.order).kind; }
  pose() { return posted(this.a)?.awake === false ? this.a.body.npc!.anim : this.a.moving && !this.held ? 'walk' : this.a.gesture ?? this.a.idleAnim; }
  goal() { return this.a.order.kind === 'walk' ? this.a.order.to ?? null : null; }
  out() { const a = this.a; return !a.alive || !!a.loan || !!a.hurtKind || !!a.ride || !!a.passage || !!a.lure || a.hidden || this.p.seized; }
  lying() { return this.a.hurtKind === 'down' || this.a.hurtKind === 'air'; }
  hold() {
    if (spares('shove')) return false;
    if (this.held) return true;
    if (this.out()) return false;
    const a = this.a, b = a.body, post = posted(a);
    if (post) { if (!post.can()) return false; post.wake(); }
    this.held = true; this.order = a.order;
    a.moving = false; b.velocity.x = b.velocity.z = b.speed = 0; b.state = 'npc';
    return true;
  }
  free() {
    if (!this.held) return;
    this.held = false;
    const b = this.a.body;
    if (this.mine()) { b.velocity.x = b.velocity.z = b.speed = 0; b.face = b.yaw; b.anim = 'idle'; }
  }
  yieldUp() { this.free(); }
  move(vx: number, vz: number, dt: number) {
    if (!this.held || !this.mine()) return;
    const b = this.a.body;
    if (!vx && !vz) { b.velocity.x = b.velocity.z = b.speed = 0; return; }
    b.velocity.x = vx; b.velocity.z = vz;
    this.a.step(dt, null);
  }
  face(yaw: number, dt: number) { if (this.held) { const b = this.a.body; b.yaw = b.face = turnTo(b.yaw, yaw, dt); } }
  show(anim: Anim) {
    if (!this.held) return;
    const b = this.a.body, f = this.ctx.services.player.position;
    b.anim = anim;
    this.eyes.x = f.x; this.eyes.y = f.y + 1.6; this.eyes.z = f.z; this.a.gaze = this.eyes;
  }
  gesture(anim: Anim, seconds?: number) { this.a.cast.env.gesture?.(this.a.body, anim, seconds); }
  jolt(from: V3) { if (spares('jolt')) return; this.a.cast.env.jolt?.(this.a.body, { x: from.x, y: from.y + 1.3, z: from.z }); }
  say(text: string, kind: SayKind) { this.a.cast.sim.say(this.a.body, text, kind); }
  topple(vx: number, vz: number) {
    if (spares('topple')) return false;
    if (!peacefulStarts()) return false;
    const a = this.a, b = a.body, at = b.position, facing = b.yaw;
    this.free();
    const post = posted(a);
    if (post) { if (!post.can()) return false; post.wake(); }
    b.face = b.yaw = Math.atan2(vx, vz); b.anim = 'hit';
    b.velocity.x = vx; b.velocity.z = vz; b.velocity.y = 0.8;
    a.hurtKind = 'air'; a.floorY = at.y; b.state = 'hit';
    a.hurt = fellActor(b, facing, vx, vz, a.inside ? (x0, z0, x1, z1) => a.clear(x0, z0, x1, z1) : outdoors(a.cast.sim, at.x, at.y, at.z), 1.8);
    return true;
  }
  open(x: number, z: number) { const at = this.a.body.position; return this.a.clear(at.x, at.z, x, z) && (this.a.inside !== null || !this.a.cast.inCar(x, z, 0.3)); }
  tick() { if (this.held && !this.mine()) this.held = false; }
}

let nextId = -700000;

export class BodyPuppet implements Puppet {
  readonly ped: { id: number; position: V3; state: string; name: string; gender: Gender; role?: string; appearance?: Appearance; voice: GenderVoice };
  readonly vel = { x: 0, z: 0 };
  held = false;
  private ctx: Ctx; private p: Person; private c: Character;
  private at: V3 = { x: 0, y: 0, z: 0 }; private yaw = 0;
  private was = { x: NaN, z: NaN };
  private asked: Anim | null = null; private pace: number | undefined;
  private play: Character['play']; private seize: () => boolean;

  constructor(ctx: Ctx, p: Person) {
    this.ctx = ctx; this.p = p; const c = (this.c = p.body!);
    const gender = shownGender(p);
    this.ped = { id: nextId--, position: p.position, state: 'npc', name: p.name, gender, role: p.look?.role, appearance: p.look, voice: voiceOf(gender, p.look?.seed ?? p.id) };
    this.play = c.play.bind(c); this.seize = p.seize.bind(p);
    c.play = (anim, speed) => { this.asked = anim; this.pace = speed; if (!this.held) this.play(anim, speed); };
    p.seize = () => { if (this.held) this.yieldUp(); return this.seize(); };
  }
  doing() { return Math.hypot(this.vel.x, this.vel.z) > 0.5 ? 'walk' : 'idle'; }
  pose() {
    const live = (this.c as unknown as { m?: { anim?: { anim?: string } } }).m?.anim?.anim;
    return (this.held ? this.asked : live ?? this.asked) ?? 'idle';
  }
  goal() { return null; }
  out() { return !this.p.alive || !!this.p.ownFight || (this.p.seized && !this.held); }
  private set(on: boolean) { this.held = on; (this.p as { yielding?: boolean }).yielding = on; }
  lying() { return this.down; }
  private down = false;
  hold() {
    if (spares('shove')) return false;
    if (this.held) return true;
    if (this.out()) return false;
    const pose = this.pose() as Anim, q = this.p.position;
    this.at.x = q.x; this.at.y = q.y; this.at.z = q.z; this.yaw = this.p.yaw;
    if (!this.seize()) return false;
    this.asked = pose; this.set(true); this.vel.x = this.vel.z = 0;
    return true;
  }
  free() {
    if (!this.held) return;
    this.set(false); this.down = false;
    if (!this.p.seized) return;
    this.play(this.asked ?? 'idle', this.pace);
    this.was.x = NaN;
    this.p.resume();
  }
  yieldUp() {
    if (!this.held) return;
    this.set(false); this.down = false;
    this.play('idle');
  }
  move(vx: number, vz: number, dt: number) {
    if (!this.held || (!vx && !vz)) return;
    const sp = Math.hypot(vx, vz), x = this.at.x + vx * dt, z = this.at.z + vz * dt;
    if (!this.open(x + (vx / sp) * 0.3, z + (vz / sp) * 0.3)) return;
    if (!this.ctx.services.interiors?.inside) {
      const y = this.ctx.services.world?.groundY(x, z, this.at.y) ?? this.ctx.geo?.height(x, z) ?? this.at.y;
      if (Number.isFinite(y)) {
        if (Math.abs(y - this.at.y) > 0.6) return;
        const here = this.ctx.services.world?.groundY(this.at.x, this.at.z, this.at.y) ?? this.ctx.geo?.height(this.at.x, this.at.z) ?? this.at.y;
        if (Math.abs(here - this.at.y) < 0.3) this.at.y = y;
      }
    }
    this.at.x = x; this.at.z = z;
    this.p.place(this.at, this.yaw);
  }
  face(yaw: number, dt: number) { if (this.held) { this.yaw = turnTo(this.yaw, yaw, dt); this.p.place(this.at, this.yaw); } }
  show(anim: Anim, speed?: number) { if (this.held && (anim !== 'down' || !spares('topple'))) { this.down = anim === 'down'; this.play(anim, speed); } }
  gesture(anim: Anim, seconds?: number) { this.c.oneShot?.(anim, seconds ? { seconds } : undefined); }
  jolt(from: V3, k: number) { if (spares('jolt')) return; this.c.impact?.({ x: from.x, y: from.y + 1.3, z: from.z }, k); }
  say(text: string, kind: SayKind) {
    const q = this.p.position;
    this.ctx.events.emit('ped:say', { text, x: q.x, y: q.y + 1.95, z: q.z, ped: this.ped, name: this.p.name || undefined, kind, gender: shownGender(this.p), voice: voiceOf(shownGender(this.p), this.p.look?.seed ?? this.p.id) });
  }
  topple() { return false; }
  open(x: number, z: number) {
    const q = this.p.position, dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz);
    if (d < 1e-3) return true;
    return !this.ctx.physics?.raycast?.({ x: q.x, y: q.y + 1, z: q.z }, { x: dx / d, y: 0, z: dz / d }, d, GROUP.static | GROUP.prop | GROUP.vehicle);
  }
  tick(dt: number) {
    if (this.held) { if (!this.p.seized) { this.set(false); this.down = false; } return; }
    const q = this.p.position;
    if (dt > 0 && Number.isFinite(this.was.x)) {
      const vx = (q.x - this.was.x) / dt, vz = (q.z - this.was.z) / dt, k = Math.min(1, dt * 10);
      if (Math.hypot(vx, vz) < 15) { this.vel.x += (vx - this.vel.x) * k; this.vel.z += (vz - this.vel.z) * k; }
    } else this.vel.x = this.vel.z = 0;
    this.was.x = q.x; this.was.z = q.z;
  }
}
