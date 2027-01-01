
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import { WALK } from '../feel/drive.ts';

export interface Way { x: number; z: number; yaw: number }

interface Walker {
  position: V3; velocity: V3; yaw: number;
  body: Body;
  wishX: number; wishZ: number; wishSpeed: number; strafe: number;
  pace: number; striding: boolean; swing: number;
  active: boolean; moving: number;
}

interface Veil { active?: boolean; state?: { phase: string } }

const HELD = 0.3, SAME = Math.cos(0.6);
const STOP = 0.45, APPROACH = 0.6;
const NEAR = 4;
const PATIENCE = 4, SETTLE = 0.5;
const STRAIGHT = 0.35;

const walkers = new WeakMap<object, PassThrough>();

export function throughDoor<T>(ctx: Ctx, fn: () => Promise<T>, sound: string | undefined, way: () => Way | null): () => Promise<T> {
  const w = ctx && walkers.get(ctx);
  if (!w || sound) return fn;
  let door: Way | null = null;
  try { door = way(); } catch {   }
  const id = w.begin(door);
  if (!id) return fn;
  return async () => {
    try { return await fn(); } finally { w.settle(id); }
  };
}

type Phase = 'idle' | 'near' | 'veiled' | 'onward';

export class PassThrough {
  private ctx: Ctx;
  private P: Walker;
  private phase: Phase = 'idle';
  private id = 0;
  private door: Way | null = null;
  private t = 0;
  private hx = 0; private hz = 0; private held = false;
  private carried = 0;
  private turn = 0;
  private heading = 0;

  constructor(ctx: Ctx, player: object) {
    this.ctx = ctx; this.P = player as Walker;
    walkers.set(ctx, this);
    ctx.events.on('player:teleport', () => this.moved());
  }

  private stick(): [number, number, number] {
    const i = this.ctx.input, r = i.axis('left', 'right'), f = i.axis('back', 'forward'), n = Math.hypot(r, f);
    return n > 1e-3 ? [r / n, f / n, n] : [0, 0, 0];
  }
  private get veil() { return (this.ctx.services as { portals?: Veil }).portals; }
  private hidden() { const v = this.veil, p = v?.state?.phase; return !!v?.active && (p === 'approach' || p === 'hold'); }

  begin(door: Way | null) {
    const P = this.P;
    if (!P.active || P.swing >= 0) { this.phase = 'idle'; return 0; }
    const [x, z, n] = this.stick();
    this.phase = 'idle';
    if (n < HELD) return 0;
    this.held = true; this.hx = x; this.hz = z;
    this.carried = Math.hypot(P.velocity.x, P.velocity.z);
    this.door = door && Math.hypot(door.x - P.position.x, door.z - P.position.z) < NEAR ? door : null;
    this.phase = 'near'; this.t = 0;
    return ++this.id;
  }

  settle(id: number) { if (id === this.id && this.phase === 'near') this.phase = 'idle'; }

  private moved() {
    if (this.phase === 'near' || this.phase === 'veiled') { this.phase = 'veiled'; this.t = 0; this.heading = this.P.yaw; }
    else this.phase = 'idle';
  }

  private kept() {
    if (!this.held) return false;
    const [x, z, n] = this.stick();
    return (this.held = n >= HELD && x * this.hx + z * this.hz > SAME);
  }

  steer(dt: number) {
    if (this.phase === 'idle') return;
    const P = this.P;
    this.t += dt;
    if (P.moving && this.phase !== 'onward') return;
    if (this.phase === 'veiled' && this.t < SETTLE && (!P.active || !P.body.grounded || (this.kept() && P.wishSpeed <= 0))) return;
    if (!P.active || P.swing >= 0) { this.phase = 'idle'; return; }
    switch (this.phase) {
      case 'near': this.approach(); break;
      case 'veiled':
        this.kept();
        if (this.hidden() && this.t < PATIENCE) { P.wishSpeed = P.strafe = 0; break; }
        this.arrive();
        break;
      case 'onward':
        if (this.kept() && P.wishSpeed > 0) this.onward(); else this.phase = 'idle';
        break;
      default: { const never: never = this.phase; return never; }
    }
  }

  private approach() {
    const P = this.P, d = this.door;
    if (!d || !this.kept() || P.wishSpeed <= 0) return;
    const [fx, fz] = yawForward(d.yaw), dx = d.x - P.position.x, dz = d.z - P.position.z;
    const ahead = dx * fx + dz * fz, side = dz * fx - dx * fz;
    if (ahead < -0.3) return;
    P.strafe = 0;
    if (this.t > APPROACH || ahead <= STOP) { P.wishSpeed = 0; return; }
    const k = Math.min(1, (ahead - STOP) / 1.5) * side, ax = fx * ahead - fz * k, az = fz * ahead + fx * k, n = Math.hypot(ax, az);
    P.wishX = ax / n; P.wishZ = az / n;
    P.wishSpeed = Math.min(P.wishSpeed, WALK + (ahead - STOP) * 4);
  }

  private arrive() {
    const P = this.P;
    this.phase = 'idle';
    if (!this.kept() || P.wishSpeed <= 0 || !P.body.grounded) return;
    this.turn = wrapAngle(this.heading - yawFromDir(P.wishX, P.wishZ));
    const [fx, fz] = yawForward(this.heading), v = Math.min(P.wishSpeed, Math.max(this.carried, WALK));
    P.body.vel.x = fx * v; P.body.vel.z = fz * v;
    P.velocity.x = fx * v; P.velocity.z = fz * v;
    P.pace = v; P.striding = true;
    this.onward();
    if (Math.abs(this.turn) > STRAIGHT) this.phase = 'onward';
  }

  private onward() {
    const P = this.P, [x, z] = yawForward(yawFromDir(P.wishX, P.wishZ) + this.turn);
    P.wishX = x; P.wishZ = z; P.strafe = 0;
  }
}
