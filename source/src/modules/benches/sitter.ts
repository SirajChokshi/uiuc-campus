import { ACT } from '../../core/keys/scheme.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { PlayerService } from '../player/api.ts';
import { Carry, chooseSeat, Glide, perches, Sitting, type Seat, type Spot } from './seats.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const RING = [{ x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }];
const HOLD = 600;
const UNBEND = 0.3;

const spotOf = (o: { position: V3; rotation: { y: number } }): Spot => ({ x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y });

export class Sitter {
  private ctx: Ctx;
  private P: PlayerService;
  private cushion: number;
  private offer: Seat | null = null;
  private wait = 0;
  private sit: Sitting | null = null;
  private glide = new Glide();
  private carry = new Carry();
  private ticket = 0;
  private freed = false;
  private unbend = 0;
  private shown: Spot = { x: 0, y: 0, z: 0, yaw: 0 };

  constructor(ctx: Ctx, player: PlayerService) {
    this.ctx = ctx; this.P = player;
    this.cushion = ctx.services.characters?.seatOffset?.('sit')?.y ?? 0.45;
    ctx.interactions?.add({
      label: 'Sit down', at: () => this.offer ?? this.P.position, radius: 3,
      priority: -1.05, enabled: () => !!this.offer && !this.sit && this.free(), run: () => this.take(),
    });
    ctx.interactions?.add({ label: 'Stand up', at: null, priority: 5, enabled: () => !!this.sit, run: () => this.rise() });
    const ev = ctx.events;
    ev.on('player:teleport', () => this.drop());
    ev.on('player:died', () => this.drop());
    ev.on('player:mode', (e) => { if (e.mode !== 'foot') this.drop(); });
  }

  get seated() { return !!this.sit; }
  get seat() { return this.sit?.seat ?? null; }

  private tap(strength: number, ms: number, uncovered = false) {
    const shared = this.ctx.services.feedback;
    if (!shared) this.ctx.input.rumble?.(strength, ms);
    else if (uncovered) shared.cue?.('tick', { only: ['rumble'] });
  }

  private get outdoors() { const S = this.ctx.services; return !S.interiors?.inside && !S.homes?.current && !S.homes?.busy; }
  private get skating() { return !!(this.ctx.services as { skate?: { riding?: boolean } }).skate?.riding; }
  private free() {
    const P = this.P;
    return P.mode === 'foot' && !this.skating && !P.dead && P.grounded !== false && !P.traversing && !P.boarding && !P.swimming && !P.performing && !!P.perform && this.outdoors;
  }

  private look(): Seat | null {
    const S = this.ctx.services, p = this.P.position, W = S.world;
    const props = W?.propsNear?.(p.x, p.z, 3.5) ?? [], anchors = W?.anchorsNear?.(p.x, p.z, 4, 'seat') ?? [];
    if (!anchors.length && !props.some((q) => q.kind === 'bench')) return null;
    const folk = S.pedestrians?.near(p.x, p.z, 3.5) ?? [];
    return chooseSeat(perches(props, anchors, this.cushion), p,
      (s) => folk.some((f) => (f.state === 'sit' || f.state === 'npc') && Math.hypot(f.position.x - s.x, f.position.z - s.z) < 0.6),
      { floor: (x, y, z) => this.floor(x, y, z) });
  }

  private floor(x: number, y: number, z: number) {
    const ph = this.ctx.physics, hit = ph.raycast({ x, y: y + 0.5, z }, DOWN, 1.2, GROUP.ground | SOLID);
    if (!hit || hit.dist <= 0.02 || (hit.tag && /bench|seat/.test(hit.tag.kind))) return null;
    const c = { x, y: hit.point.y + 0.8, z };
    for (const d of RING) if (ph.raycast(c, d, 0.28, SOLID)) return null;
    return hit.point.y;
  }

  private hold(s: Sitting) {
    const P = this.P, n = ++this.ticket;
    void P.perform!(s.lowering ? 'sit' : 'idle', HOLD, { hold: true, face: s.seat.yaw }).then((finished) => {
      if (n !== this.ticket || this.sit !== s) return;
      if (finished) this.hold(s);
      else { this.sit = null; this.carry.stop(); this.leave(s); }
    });
    return !!P.performing;
  }

  private take() {
    const seat = this.look();
    if (!seat || this.sit || !this.free()) { this.offer = null; return; }
    const s = (this.sit = new Sitting(seat, spotOf(this.P.character.object)));
    this.freed = false; this.offer = null; this.glide.stop(); this.bend();
    if (!this.hold(s)) { this.sit = null; return; }
    this.carry.start(this.P.position, this.P.sidestep ? seat.stand : null, s.length);
    this.tap(0.1, 50);
  }

  private letGo() {
    this.ticket++;
    this.sit = null; this.carry.stop();
    void this.P.perform?.('idle', 0);
  }

  private rise() {
    const s = this.sit;
    if (!s) return;
    this.letGo();
    this.wait = 0.4;
    this.P.character.play('idle');
    this.leave(s);
    if (s.lowering) this.unbend = this.P.character.oneShot?.('idle', { seconds: UNBEND, upper: false }) ?? 0;
    this.ctx.services.audio?.play('cloth', { volume: 0.5 });
    this.tap(0.08, 40, !this.ctx.input.pressed('interact'));
  }

  private leave(s: Sitting) {
    const p = this.P.position;
    this.glide.from(s.at, { x: p.x, y: p.y, z: p.z, yaw: this.P.yaw });
  }

  private drop() {
    if (this.sit) this.letGo();
    this.bend();
    this.glide.stop(); this.offer = null; this.wait = 0;
  }

  private bend() {
    if (this.unbend > 0) this.P.character.oneShot?.(null);
    this.unbend = 0;
  }

  update(dt: number) {
    if (dt <= 0) return;
    if (this.unbend > 0) {
      const P = this.P;
      if (P.grounded === false || P.performing || P.traversing || P.boarding || this.ctx.input.pressed('attack') || (this.ctx.input.controls && this.ctx.input.pressed(ACT.heavy))) this.bend();
      else this.unbend -= dt;
    }
    const s = this.sit;
    if (!s) {
      if ((this.wait -= dt) > 0) return;
      this.wait = 0.2;
      this.offer = this.free() && !this.ctx.services.activities?.active ? this.look() : null;
      return;
    }
    const i = this.ctx.input, moving = Math.hypot(i.axis('back', 'forward'), i.axis('left', 'right')) > 0.3;
    if (i.pressed('unstick') || !this.outdoors) { this.drop(); return; }
    if (!moving) this.freed = true;
    if (i.pressed('jump') || (moving && (this.freed || (['forward', 'back', 'left', 'right'] as const).some((k) => i.pressed(k))))) { this.rise(); return; }
    const p = this.carry.next(dt);
    if (p) {
      p.y = this.ctx.physics.raycast({ x: p.x, y: p.y + 0.25, z: p.z }, DOWN, 0.5, GROUP.ground | GROUP.static)?.point.y ?? p.y;
      this.P.sidestep?.(p);
    }
    const ch = this.P.character;
    if (s.update(dt)) {
      ch.play('sit');
      this.ctx.services.audio?.play('sit', { volume: 0.7 });
    } else if (s.pace) ch.play('walk', s.pace);
  }

  lateUpdate(dt: number) {
    const o = this.P.character.object;
    let a: Spot;
    if (this.sit) a = this.sit.at;
    else if (this.glide.on) a = this.glide.apply(spotOf(o), dt, this.shown);
    else return;
    this.P.character.steer?.(null);
    o.position.set(a.x, a.y, a.z);
    o.rotation.y = a.yaw;
  }
}
