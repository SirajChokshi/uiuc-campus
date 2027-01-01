import { harmAllowed } from '../peaceful-harm/block.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { diveOut, endDive } from '../../characters/animcarinb/bail.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Bailout } from '../moves/boarding.ts';
import type { Pose } from '../moves/pose.ts';
import type { Player } from '../player.ts';

export const ROLLS = 10.5, SPRAWLS = 16.5;
const STUMBLE = 1, LOW = 0.3;

export type Landing = 'run' | 'roll' | 'sprawl';
export const landingFor = (b: Pick<Bailout, 'speed' | 'hard'>): Landing => (b.hard || b.speed >= SPRAWLS ? 'sprawl' : b.speed >= ROLLS ? 'roll' : 'run');

interface Diver {
  bail: Bailout | null; dead: boolean; locked: boolean; knocked: number; rising: number; stun: number; carryOn: number;
  velocity: V3; pose: Pose;
}

type Phase = 'off' | 'run' | 'roll' | 'stumble' | 'fall' | 'rise';

export class Dive {
  private ctx: Ctx;
  private c: Character;
  private p: Diver;
  private b: Bailout | null = null;
  private kind: Landing = 'roll';
  private phase: Phase = 'off';
  private over = false;
  private t = 0;
  private span = 0;
  private way: 'left' | 'right' = 'left';

  constructor(ctx: Ctx, c: Character, p: Diver) { this.ctx = ctx; this.c = c; this.p = p; }
  static of(ctx: Ctx, c: Character, p: Player) { return new Dive(ctx, c, p as unknown as Diver); }

  shows(b: Bailout) { return this.b === b && this.phase !== 'off'; }

  start(b: Bailout, v: Vehicle, at: V3) {
    this.stop(); endDive(this.c.object); if (!harmAllowed()) return;
    if (v.kind === 'bike' || v.kind === 'scooter' || !this.c.oneShot) return;
    const [fx, fz] = yawForward(v.yaw), dx = at.x - v.position.x, dz = at.z - v.position.z;
    const side = Math.sign(dz * fx - dx * fz) || -1, out = b.vx * fx + b.vz * fz < 0 ? -side : side;
    const way = out < 0 ? 'left' : 'right', chars = this.ctx.services.characters;
    if (!(['roll', 'stumble', `tumble_${way}`, `tumble_${way}_up`] as Anim[]).every((a) => chars?.clipInfo?.(a))) return;
    this.b = b; this.kind = landingFor(b); this.way = way; this.over = false;

    diveOut(this.c.object, v, b, side, out, this.kind, () => this.p.bail === b);

    if (this.kind === 'run') {
      this.go('run', b.total - 0.5);
      this.c.play('run', Math.hypot(b.vx, b.vz));
      this.c.oneShot?.('stumble', { seconds: 0.7, upper: true });
    } else {
      const len = this.kind === 'roll' ? 0.8 : 0.75;
      this.go('roll', this.kind === 'roll' ? len - 0.12 : len * 0.8);
      this.c.play('idle');
      this.once('roll', len);
    }
  }

  private stop() {
    if (this.phase === 'run') this.c.oneShot?.(null);
    this.phase = 'off'; this.b = null;
  }

  private go(p: Phase, span = 0) { this.phase = p; this.t = 0; this.span = span; }
  private once(a: Anim, seconds: number) { this.p.pose.once(a, seconds); }

  private stumble() {
    this.go('stumble');
    this.c.play('idle');
    this.once('stumble', STUMBLE);
  }

  private fall(skip: number) {
    this.go('fall'); this.t = skip;
    this.p.pose.cancel();
    this.c.play(`tumble_${this.way}`);
    if (skip) this.c.update(skip);
  }

  end(b: Bailout) {
    if (!this.shows(b)) return false;
    this.over = true;
    if (this.kind === 'sprawl') {
      if (this.phase !== 'fall') this.fall(this.t > 0.2 ? LOW : 0);
      this.p.knocked = Math.max(b.hard ? 0.9 : 0.5, 0.9 - this.t);
      return true;
    }
    if (this.phase !== 'stumble') this.stumble();
    this.p.stun = 0.35;
    this.phase = 'off'; this.b = null;
    return true;
  }

  show(dt: number) {
    if (this.phase === 'off') return false;
    const p = this.p, b = this.b!;
    const held = this.over ? p.knocked > 0 || p.rising > 0 : p.bail === b;
    if (!held || p.dead || p.locked || p.carryOn > 0) { this.stop(); return false; }
    this.t += dt;
    switch (this.phase) {
      case 'run':
        this.c.play('run', Math.max(2.5, Math.hypot(p.velocity.x, p.velocity.z)));
        this.c.lean?.(Math.sin(this.t * 9) * 0.8, 1);
        if (this.t >= this.span) this.stumble();
        break;
      case 'roll':
        if (this.t >= this.span) { if (this.kind === 'sprawl') this.fall(LOW); else this.stumble(); }
        break;
      case 'stumble':
        break;
      case 'fall':
        if (this.over && p.knocked <= 0) { this.go('rise'); this.c.play(`tumble_${this.way}_up`); }
        break;
      case 'rise':
        break;
      default: {
        const never: never = this.phase;
        return never;
      }
    }
    return true;
  }

  place() {}
}
