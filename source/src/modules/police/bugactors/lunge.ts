
import type { Anim, Character, CharactersService } from '../../characters/api.ts';
import { clamp } from '../nav.ts';

interface V3 { x: number; y: number; z: number }
export interface Lunger { id: number; position: V3; yaw: number; state: string; ch: Character; anim: string; timer: number; age: number }
export interface Bout { c: Lunger; phase: string; t: number }
export interface Stage {
  chars(): CharactersService | undefined;
  runner(): { position: V3; character?: Character };
  free(x: number, z: number): boolean;
  ground(x: number, z: number, y: number): number;
  anim(c: Lunger, a: Anim, speed?: number): void;
}

export const RISE = 0.9;
export const GRIP = 0.62;

export function arc(t: number) {
  const u = clamp(t / 0.55, 0, 1);
  return { lift: 0.06 + Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.12)) * 0.22, pitch: 0.3 + 0.45 * Math.min(1, u * 2.5) };
}

function place(c: Lunger, lift: number, pitch: number) {
  const b = c.ch.object, o = c.position, back = Math.sin(pitch) * 0.55, up = (1 - Math.cos(pitch)) * 0.35;
  b.rotation.order = 'YXZ';
  b.rotation.set(-pitch, c.yaw, 0);
  b.position.set(o.x + Math.sin(c.yaw) * back, o.y + lift + up, o.z + Math.cos(c.yaw) * back);
}

export class Lunge {
  private S: Stage;
  private bout: Bout | null = null;
  private pitch = 0;
  private lift = 0;
  private t = 0;
  private held = -1;
  private clock = 0;
  private peak = 0;
  private beat = 0;
  private down: { c: Lunger; vx: number; vz: number; rising: boolean; lift: number; pitch: number } | null = null;
  constructor(S: Stage) { this.S = S; }

  private upright(c: Lunger) { c.ch.object.rotation.order = 'XYZ'; c.ch.object.rotation.set(0, c.yaw, 0); c.anim = ''; }

  clear() {
    if (this.bout) { this.upright(this.bout.c); this.bout = null; }
    if (this.down) { this.upright(this.down.c); this.down = null; }
    this.pitch = this.lift = 0; this.held = -1;
  }

  show(n: Bout, dt: number) {
    const c = n.c, o = c.position, r = this.S.runner(), gap = Math.hypot(r.position.x - o.x, r.position.z - o.z);
    if (this.bout !== n) {
      if (this.bout) this.upright(this.bout.c);
      this.bout = n; this.t = 0; this.held = -1;
      this.S.anim(c, 'sprint', 10);
      c.ch.oneShot?.(c.id % 2 ? 'leap_left' : 'leap_right', { seconds: 0.6, upper: false });
    }
    this.t += dt;
    let step = dt;
    if (this.held < 0 && (n.phase === 'dive' || (gap > GRIP + 0.5 && n.t < 0.3))) {
      const a = arc(this.t);
      this.lift = a.lift; this.pitch = a.pitch;
      c.ch.lean?.(0, 1);
    } else {
      if (this.held < 0) {
        this.held = 0; this.clock = 0; this.beat = 0.45;
        const info = this.S.chars()?.clipInfo?.('shove');
        this.peak = info ? Math.max(0.26, info.impact ?? info.duration * 0.3) : 0;
        c.ch.oneShot?.(null);
        this.S.anim(c, this.peak ? 'shove' : 'interact');
        r.character?.impact?.(o, 1);
      }
      this.held += dt;
      if (this.peak) { if (this.clock >= this.peak) step = dt * 0.04; this.clock += step; }
      if ((this.beat -= dt) <= 0) { this.beat = 0.4; r.character?.impact?.(o, 0.6); }
      this.lift = Math.max(0, this.lift - dt * 1.2); this.pitch = Math.max(0.1 + Math.sin(this.held * 11) * 0.04, this.pitch - dt * 3);
      c.ch.lean?.(Math.sin(this.held * 8) * 0.6, 0.6);
    }
    place(c, this.lift, this.pitch);
    c.ch.update(step);
  }

  miss(c: Lunger) {
    const { lift, pitch } = this;
    this.clear();
    const C = this.S.chars();
    if (!C?.clipInfo?.('tumble_forward') || !C.clipInfo('tumble_forward_up')) return false;
    this.down = { c, vx: -Math.sin(c.yaw) * 6, vz: -Math.cos(c.yaw) * 6, rising: false, lift, pitch };
    c.ch.oneShot?.(null);
    this.S.anim(c, 'tumble_forward');
    return true;
  }

  carry(c: Lunger, dt: number) {
    if (this.bout && this.bout.c === c) {
      const off = this.held >= 0 && c.state === 'chase';
      this.upright(c); c.ch.oneShot?.(null); this.bout = null; this.pitch = this.lift = 0; this.held = -1;
      if (off) { this.S.anim(c, 'idle'); c.ch.oneShot?.('stagger', { seconds: 0.6, upper: false }); }
    }
    const d = this.down;
    if (!d || d.c !== c) return false;
    if (c.state !== 'down' || c.timer - dt <= 0) { c.ch.object.rotation.order = 'XYZ'; c.ch.object.rotation.set(0, c.yaw, 0); this.down = null; return false; }
    c.age += dt; c.timer -= dt;
    const o = c.position, nx = o.x + d.vx * dt, nz = o.z + d.vz * dt, f = Math.exp(-dt * 3.5);
    if (this.S.free(nx, nz)) { o.x = nx; o.z = nz; o.y = this.S.ground(nx, nz, o.y); }
    d.vx *= f; d.vz *= f;
    if (!d.rising && c.timer <= RISE) { d.rising = true; this.S.anim(c, 'tumble_forward_up'); }
    d.lift = Math.max(0, d.lift - dt * 1.5); d.pitch = Math.max(0, d.pitch - dt * 3);
    place(c, d.lift, d.pitch); c.ch.update(dt);
    return true;
  }
}
