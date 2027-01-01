import type { Ctx } from '../../../core/types.ts';
import { carrier, homeSeat } from './homeseat.ts';

interface P3 { x: number; y: number; z: number }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const SEATED = 1.2, STANDING = 1.6;
const LEVEL = 0.078;
const FAR = 4;

const left = { x: 0, y: 0, z: 0, yaw: 0 };
export function notePose(o: { position: P3; rotation: { y: number } }) { left.x = o.position.x; left.y = o.position.y; left.z = o.position.z; left.yaw = o.rotation.y; }

export class SeatedEyes {
  private k = 0;
  private on = false;
  private turn = 0;
  private nod = 0;
  private time = 0.45;
  private d: P3 = { x: 0, y: 0, z: 0 };
  private u: P3 = { x: 0, y: 0, z: 0 };

  constructor() { carrier.ready = true; }

  drop() { this.k = this.turn = this.nod = 0; this.on = false; }

  update(ctx: Ctx, at: P3, cam: { yaw: number; pitch: number }, first: boolean, snap: boolean, dt: number): P3 | null {
    if (snap) this.drop();
    const S = ctx.services, P = S.player, floor = S.interiors?.floor;
    const locked = first && P?.mode === 'locked' && !P.dead;
    const home = homeSeat.on && locked;
    homeSeat.on = false;
    const b = left, held = locked && !!floor && !floor.rooms.length && !S.homes?.current;
    const gap = held ? Math.hypot(b.x - at.x, b.z - at.z) : 0;
    const sat = home || (gap > 0.05 && gap < 2.5 && Math.abs(b.y - at.y) < 1);
    if (sat) {
      if (!this.on) {
        this.on = true; this.nod = 0; this.time = 0.45;
        if (home) this.settle(at, cam);
        else {
          this.turn = wrap(b.yaw - cam.yaw);
          this.d.x = b.x - at.x; this.d.z = b.z - at.z; this.d.y = clamp(b.y + SEATED - at.y - STANDING, -0.7, 0.2);
        }
      }
      const ease = 1 - Math.exp(-7 * dt);
      if (this.turn) {
        const t = Math.abs(this.turn) < 0.01 ? this.turn : this.turn * ease;
        cam.yaw = wrap(cam.yaw + t); this.turn -= t;
      }
      if (this.nod) {
        const t = Math.abs(this.nod) < 0.005 ? this.nod : this.nod * ease;
        cam.pitch += t; this.nod -= t;
      }
    } else { this.on = false; this.turn = this.nod = 0; }
    this.k = clamp(this.k + (sat ? dt / this.time : -dt / (this.time * 0.78)), 0, 1);
    if (!this.k) return null;
    const e = this.k * this.k * (3 - 2 * this.k);
    this.u.x = this.d.x * e; this.u.y = this.d.y * e; this.u.z = this.d.z * e;
    return this.u;
  }

  private settle(at: P3, cam: { yaw: number; pitch: number }) {
    const s = homeSeat, x = s.at.x - Math.sin(s.yaw) * 0.1, y = s.at.y + SEATED, z = s.at.z - Math.cos(s.yaw) * 0.1;
    this.d.x = x - at.x; this.d.y = y - at.y - STANDING; this.d.z = z - at.z;
    const dx = s.look.x - x, dz = s.look.z - z, far = Math.hypot(this.d.x, this.d.z);
    this.turn = wrap(Math.atan2(-dx, -dz) - cam.yaw);
    this.nod = clamp(Math.atan2(y - s.look.y, Math.hypot(dx, dz)), -0.5, 0.6) + LEVEL - cam.pitch;
    if (far > FAR) { this.time = 1e-3; cam.yaw = wrap(cam.yaw + this.turn); cam.pitch += this.nod; this.turn = this.nod = 0; }
    else this.time = clamp(0.35 + far * 0.15, 0.45, 0.8);
  }
}
