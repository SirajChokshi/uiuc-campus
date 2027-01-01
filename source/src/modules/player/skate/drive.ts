import type * as THREE from 'three/webgpu';
import type { RAPIER, V3 } from '../../../core/physics.ts';
import type { Anim } from '../../characters/api.ts';
import type { CameraAccent } from '../api.ts';
import type { Body } from '../body.ts';
import type { Jumps } from '../jumpb/control.ts';
import type { Player } from '../player.ts';

export interface DrivenBody {
  readonly feet: Readonly<V3>;
  readonly vel: V3;
  readonly grounded: boolean;
  readonly floor: RAPIER.Collider | null;
  readonly landed: number;
  readonly collider: RAPIER.Collider;
  yaw: number;
  rush: boolean;
  jump(speed: number): void;
  step(dt: number): void;
  drawn(alpha: number): Readonly<V3>;
  carry(p: V3, grounded: boolean): void;
  free(x: number, y: number, z: number): boolean;
  surface(): string;
  play(a: Anim, speed?: number): void;
  dip(strength: number): void;
}

export interface PlayerDriver {
  step(dt: number, body: DrivenBody): void;
  lost(): void;
}

export interface DriveHost {
  body: Body;
  cam?: { land?(s: number): void };
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  prev: THREE.Vector3;
  yaw: number;
  character?: { play(a: Anim, speed?: number): void };
  cameraAccent?(a: CameraAccent): void;
  readonly mode?: string;
  readonly active?: boolean;
  readonly settled?: boolean;
  readonly indoors?: boolean;
  readonly performing?: Anim | null;
  where?: { clampToWorld(x: number, z: number, margin?: number): [number, number] };
  gait?: { reset(): void };
  steps?: { reset(): void };
  pose?: { cancel(): void };
  legs?: { reset(): void };
  jumps?: Pick<Jumps, 'handOver'>;
  anim?: Anim | null;
  faceYaw?: number; prevYaw?: number; strafe?: number; sprinting?: boolean; sprintLatch?: boolean; safe?: V3; safeTimer?: number;
  airTime?: number; jumped?: boolean; crest?: number; pace?: number; turnVel?: number; wishSpeed?: number; jumpBuffer?: number;
  flinch?: number; landing?: number; swing?: number; absorb?: number; grab?: number;
  checkTraffic?(): void;
  recover?(): void;
  surface?(): string;
  endMount?(): void;
  unstick?(): void;
}

const CENTER = 0.91;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const REST = { landing: -1, swing: -1, flinch: 0, jumpBuffer: 0, wishSpeed: 0, strafe: 0, turnVel: 0, pace: 0, jumped: false, airTime: 0, absorb: 0, grab: 0, sprintLatch: false };

export class BodyLoan implements DrivenBody {
  driver: PlayerDriver | null = null;
  rush = false;
  private host: DriveHost;
  private last = { x: 0, y: 0, z: 0 };
  private seen = { x: 0, y: 0, z: 0 };
  private held: { c: NonNullable<DriveHost['character']>; play: (a: Anim, speed?: number) => void } | null = null;

  constructor(host: DriveHost) { this.host = host; }
  static of(p: Player) { return new BodyLoan(p as unknown as DriveHost); }

  get feet() { return this.host.body.feet; }
  get vel() { return this.host.body.vel; }
  get grounded() { return this.host.body.grounded; }
  get floor() { return this.host.body.floor; }
  get landed() { return this.host.body.landed; }
  get collider() { return this.host.body.collider; }
  get yaw() { return this.host.yaw; }
  set yaw(v: number) { this.host.yaw = this.host.faceYaw = wrap(v); }

  private gate = (a: Anim, speed?: number) => { if (!this.holds()) this.host.character?.play(a, speed); };

  lend(d: PlayerDriver): DrivenBody | null {
    const h = this.host, b = h.body;
    if (h.active === false || h.settled === false || h.indoors || !b.grounded || b.ghost || b.underground) return null;
    this.release();
    h.endMount?.();
    h.pose?.cancel();
    h.gait?.reset();
    h.legs?.reset();
    h.jumps?.handOver(b.feet.y);
    Object.assign(h, REST);
    this.driver = d;
    if (h.character) { this.held = { c: h.character, play: h.character.play }; h.character.play = this.gate; }
    this.rush = false;
    this.mark();
    return this;
  }

  private release() {
    const H = this.held;
    this.held = null;
    this.host.anim = null;
    if (!H || H.c.play !== this.gate) return;
    delete (H.c as { play?: unknown }).play;
    if (H.c.play !== H.play) H.c.play = H.play;
  }

  drawn(alpha: number) {
    const a = Math.min(1, Math.max(0, alpha)), p = this.host.prev, f = this.host.body.feet, o = this.seen;
    o.x = p.x + (f.x - p.x) * a; o.y = p.y + (f.y - p.y) * a; o.z = p.z + (f.z - p.z) * a;
    return o;
  }

  giveBack(): null {
    if (!this.driver) return null;
    const h = this.host, v = h.body.vel;
    this.driver = null;
    this.rush = false;
    this.yaw = h.prevYaw = h.yaw;
    h.gait?.reset();
    h.steps?.reset();
    h.crest = h.body.feet.y;
    h.jumps?.handOver(h.crest);
    h.pace = Math.min(7, Math.hypot(v.x, v.z));
    h.sprinting = false;
    h.jumped = false;
    this.release();
    return null;
  }

  private drop() {
    const d = this.driver, h = this.host;
    if (!d) return;
    this.driver = null;
    this.rush = false;
    h.sprinting = false;
    h.steps?.reset();
    h.crest = h.body.feet.y;
    h.jumps?.handOver(h.crest);
    this.release();
    d.lost();
    if (h.performing) { h.anim = h.performing; h.character?.play(h.performing); }
  }

  private holds() {
    if (!this.driver) return false;
    const f = this.feet, h = this.host;
    if (h.active !== false && f.x === this.last.x && f.y === this.last.y && f.z === this.last.z) return true;
    this.drop();
    return false;
  }

  frame(unstick: boolean) {
    if (!this.holds()) return false;
    if (unstick && this.host.unstick) { this.drop(); this.host.unstick(); }
    return true;
  }

  fixed(dt: number) {
    if (!this.holds()) return false;
    const h = this.host, b = h.body, f = b.feet;
    h.checkTraffic?.();
    if (!this.holds()) return false;
    h.prev.set(f.x, f.y, f.z);
    h.prevYaw = h.yaw;
    this.driver!.step(dt, this);
    if (h.where) [f.x, f.z] = h.where.clampToWorld(f.x, f.z, 1);
    this.mark();
    h.position.set(f.x, f.y, f.z);
    h.velocity.set((f.x - h.prev.x) / dt, (f.y - h.prev.y) / dt, (f.z - h.prev.z) / dt);
    h.sprinting = this.rush;
    h.airTime = b.grounded ? 0 : (h.airTime ?? 0) + dt;
    if (b.grounded && (h.safeTimer = (h.safeTimer ?? 0) + dt) > 0.5 && !b.floor?.parent()) { h.safeTimer = 0; h.safe = { x: f.x, y: f.y, z: f.z }; }
    h.recover?.();
    this.holds();
    return true;
  }

  private mark() { const f = this.feet; this.last.x = f.x; this.last.y = f.y; this.last.z = f.z; }

  jump(speed: number) { this.host.body.jump(speed); }
  step(dt: number) {
    const b = this.host.body;
    b.assist = b.glide = b.soak = false;
    b.gravity = null;
    b.step(dt);
  }
  carry(p: V3, grounded: boolean) {
    const b = this.host.body;
    b.feet.x = p.x; b.feet.y = p.y; b.feet.z = p.z;
    b.grounded = grounded; b.floor = null; b.landed = 0; b.buried = false;
    b.rigid.setNextKinematicTranslation({ x: p.x, y: p.y + CENTER, z: p.z });
  }
  free(x: number, y: number, z: number) { return this.host.body.free(x, y, z); }
  surface() { return this.host.surface?.() || 'concrete'; }
  play(a: Anim, speed?: number) { this.held?.play.call(this.held.c, a, speed); }
  dip(s: number) {
    if (this.host.cameraAccent) this.host.cameraAccent({ up: -Math.min(0.15, s * 0.05), nod: -Math.min(0.02, s * 0.006), seconds: 0.35, kick: true });
    else this.host.cam?.land?.(s);
  }
}
