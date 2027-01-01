import type { V3 } from '../../../core/physics.ts';
import { hullHit, type Clear, type Hull } from '../camrig/boom.ts';
import { clamp, damp, Spring } from '../camrig/math.ts';
import type { Mover } from '../camrig/traffic.ts';

const TORSO = 0.95;
const MOST = 1.05;
const FOLLOW = 0.6;
const DROP = 0.2;

function enter(x: number, z: number, dx: number, dz: number, hw: number, z0: number, z1: number, far: number) {
  let a = 0, b = far;
  if (Math.abs(dx) < 1e-6) { if (Math.abs(x) > hw) return Infinity; }
  else { const p = (-hw - x) / dx, q = (hw - x) / dx; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); }
  if (Math.abs(dz) < 1e-6) { if (z < z0 || z > z1) return Infinity; }
  else { const p = (z0 - z) / dz, q = (z1 - z) / dz; a = Math.max(a, Math.min(p, q)); b = Math.min(b, Math.max(p, q)); }
  return a < b ? a : Infinity;
}

export function slopeOver(o: Mover, from: V3, dx: number, dz: number, far: number) {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), ox = from.x - o.position.x, oz = from.z - o.position.z;
  const x = ox * c - oz * s, z = ox * s + oz * c, ux = dx * c - dz * s, uz = dx * s + dz * c;
  const hw = o.size.x / 2, hl = o.size.z / 2, base = o.position.y - from.y;
  if (Math.abs(x) < hw && Math.abs(z) < hl) return 0;
  const body = enter(x, z, ux, uz, hw * 0.95, -hl * 0.95, hl * 0.95, far);
  if (body === Infinity) return 0;
  const need = Math.max(0, (base + o.size.y * 0.7) / Math.max(0.3, body));
  const cab = enter(x, z, ux, uz, hw * 0.88, -hl * 0.5, hl * 0.8, far);
  return cab < Infinity ? Math.max(need, (base + o.size.y + 0.08) / Math.max(0.3, cab)) : need;
}

const parked = (o: Mover, at: V3) => o.size.z > 2.8 && o.size.z < 7.5 && o.size.y > 1 && o.size.y < 2.4 && Math.abs(o.speed) < 3
  && Math.abs(o.position.x - at.x) < 9 && Math.abs(o.position.z - at.z) < 9 && Math.abs(o.position.y - at.y) < 1.5;

export class Overlook {
  rise = 0;
  over = false;
  private share = 0;
  private blocked = false;
  private spring = new Spring();
  private held = 0;
  private hold = 0;
  private from = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private hull: Hull = { x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0 };

  reset() { this.rise = this.spring.set(0); this.held = this.hold = this.share = 0; this.over = false; }

  private want(all: readonly Mover[], at: V3, height: number, yaw: number, pitch: number, len: number) {
    const f = this.from, dx = Math.sin(yaw), dz = Math.cos(yaw), far = len * Math.cos(pitch);
    f.x = at.x; f.y = at.y + TORSO; f.z = at.z;
    let need = 0;
    for (let i = 0; i < all.length; i++) if (parked(all[i], at)) need = Math.max(need, slopeOver(all[i], f, dx, dz, far));
    if (need <= 0) return 0;
    this.blocked = true;
    let a = pitch;
    for (let i = 0; i < 4; i++) { const r = len * Math.cos(Math.min(a, MOST)); a = Math.atan2(f.y + need * r - height, r); }
    return Math.max(0, Math.min(a, MOST) - pitch);
  }

  private inside(all: readonly Mover[], at: V3, l: number) {
    const f = this.from, d = this.d, b = this.hull;
    for (let i = 0; i < all.length; i++) {
      const o = all[i];
      if (o.size.z < 2.8 || Math.abs(o.position.x - at.x) > 12 || Math.abs(o.position.z - at.z) > 12) continue;
      b.x = o.position.x; b.y = o.position.y; b.z = o.position.z; b.yaw = o.yaw; b.hw = o.size.x / 2 + 0.2; b.hl = o.size.z / 2 + 0.2; b.h = o.size.y + 0.25;
      if (!parked(o, at) && Math.abs(o.speed) <= 6 && hullHit(b, f, d, l) < l) return true;
    }
    return false;
  }

  update(dt: number, all: readonly Mover[] | undefined, at: V3, height: number, yaw: number, pitch: number, len: number, turn: number, room: number, clear: Clear, snap: boolean) {
    if (snap) this.reset();
    let goal = 0;
    this.blocked = false;
    if (all && pitch < MOST) {
      goal = this.want(all, at, height, yaw, pitch, len);
      if (Math.abs(turn) > 0.5) goal = Math.max(goal, this.want(all, at, height, yaw + clamp(turn * 0.25, -0.6, 0.6), pitch, len));
      if (goal > 0 || this.blocked) {
        const a = pitch + goal, c = Math.cos(a), d = this.d, f = this.from;
        d.x = Math.sin(yaw) * c; d.y = Math.sin(a); d.z = Math.cos(yaw) * c;
        f.x = at.x; f.y = height; f.z = at.z;
        const free = clear(f, d, len);
        if (free < Math.min(len, 2.4) - 0.2 || (room < 1.6 && free < Math.min(len, 2.6)) || this.inside(all, at, free)) { goal = 0; this.blocked = false; }
        else if (free < len - 0.05) goal = Math.max(goal, this.want(all, at, height, yaw, pitch, free));
      }
    }
    if (goal >= this.held) { this.held = goal; this.hold = 0; }
    else if ((this.hold += dt) > 0.35) this.held = goal;
    this.rise = snap ? this.spring.set(this.held) : this.spring.to(this.held, this.held > this.rise ? 0.2 : 0.4, dt, 3.2);
    if (!this.held && this.rise < 0.002) this.rise = this.spring.set(0);
    this.over = this.held > 0 || this.rise > 0.05;
    const on = this.blocked || this.held > 0 ? 1 : 0;
    this.share = snap ? on : this.share + (on - this.share) * damp(on ? 8 : 4, dt);
    if (!on && this.share < 0.005) this.share = 0;
    return this.rise;
  }

  tip(down: number, boom: number, chest: number) {
    if (!this.share) return 0;
    const eased = this.rise > 0 ? boom - this.rise * (1 - FOLLOW) : down;
    return (down - Math.max(eased, chest - DROP)) * this.share;
  }
}
