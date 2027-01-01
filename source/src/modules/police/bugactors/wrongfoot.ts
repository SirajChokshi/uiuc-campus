import type { XZ } from '../../../core/data.ts';
import { clamp, dist } from '../nav.ts';

interface V3 { x: number; y: number; z: number }
export interface Pursuer { id: number; position: V3; yaw: number; state: string; path: unknown; repath: number; speed: number; age: number; wait: number; timer: number; stuck: number; anchor: XZ; anchorT: number }
export type Gesture = 'stumble' | 'stagger' | 'look_around' | 'shrug' | 'shake_head' | 'hands_on_hips';

export interface Scene<C extends Pursuer> {
  cops(): readonly C[];
  can(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  exempt(c: C): boolean;
  gesture(c: C, g: Gesture, seconds: number): void;
  show(c: C, pose: Gesture | null, dt: number): void;
  scuff(c: C): void;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (x: number, z: number) => Math.atan2(-x, -z);
const LOST: Gesture[] = ['look_around', 'shrug', 'shake_head', 'hands_on_hips'];

interface Slip {
  t: number; len: number; dx: number; dz: number; v: number;
  tx: number; tz: number; look: number; pose: Gesture; n: number;
}

export class WrongFoot<C extends Pursuer = Pursuer> {
  readonly slips = new Map<C, Slip>();
  private S: Scene<C>;
  private shaken = false;
  private after = 0;
  private again = 0;
  private q: V3 = { x: 0, y: 0, z: 0 };
  private vx = 0; private vz = 0;

  constructor(S: Scene<C>) { this.S = S; }

  reset() { this.slips.clear(); this.shaken = false; this.after = 0; }

  private able(c: C) { return c.state === 'chase' && Math.abs(c.position.y - this.q.y) < 1.5 && !this.S.exempt(c); }
  private gap(c: C) { return dist(c.position.x, c.position.z, this.q.x, this.q.z); }

  private slip(c: C, len: number) {
    const s: Slip = { t: 0, len, dx: -Math.sin(c.yaw), dz: -Math.cos(c.yaw), v: c.speed, tx: c.position.x, tz: c.position.z, look: 0, pose: LOST[c.id % LOST.length], n: 0 };
    const o = c.position, reach = c.speed * len * 0.7 + 0.4;
    if (!this.S.can(o.x, o.z, o.x + s.dx * reach, o.z + s.dz * reach, o.y)) s.v = 0;
    this.slips.set(c, s);
    c.path = null;
    return s;
  }

  update(dt: number, live: boolean, shaken: boolean, gone: boolean, q: V3, vx: number, vz: number) {
    this.q = q; this.vx = vx; this.vz = vz;
    if (this.shaken && !shaken) {
      this.shaken = false;
      if (gone) this.after = 2.5; else this.release();
    }
    if (this.after > 0) { if ((this.after -= dt) <= 0 || !gone) { this.after = 0; this.release(); } return; }
    if (!live) { if (this.slips.size) this.release(); this.shaken = false; return; }
    if (shaken) {
      if (!this.shaken) { this.shaken = true; this.scatter(true); }
      else if ((this.again -= dt) <= 0) {
        this.again = 0.5; this.scatter(false);
        for (const [c, s] of this.slips) {
          const o = c.position, away = Math.atan2(o.z - q.z, o.x - q.x);
          if (s.t < s.len + s.look || this.gap(c) > 24) continue;
          const l = dist(o.x, o.z, s.tx, s.tz);
          if (l < 1 || Math.abs(wrap(Math.atan2(s.tz - o.z, s.tx - o.x) - away)) > 1.3) { s.n ||= 1; this.astray(c, s, o.x, o.z, away + Math.PI); }
        }
      }
    }
  }

  private release() { for (const c of this.slips.keys()) { c.path = null; c.repath = 0; } this.slips.clear(); }

  private scatter(first: boolean) {
    const list = this.S.cops().filter((c) => (first || !this.slips.has(c)) && this.able(c) && this.gap(c) < 60).sort((a, b) => this.gap(a) - this.gap(b));
    const sp = Math.hypot(this.vx, this.vz), head = sp > 1 ? Math.atan2(this.vz, this.vx) : 0;
    list.forEach((c, i) => {
      const s = this.slip(c, 0.6), o = c.position;
      c.wait = 0;
      s.look = 1.3 + (i % 3) * 0.4;
      s.pose = LOST[(c.id + i) % LOST.length];
      const run = s.v * s.len * 0.3;
      s.n = first ? i : c.id;
      this.astray(c, s, o.x + s.dx * run, o.z + s.dz * run, head);
      if (first && i < 2 && c.speed > 3) { this.S.gesture(c, i ? 'stagger' : 'stumble', 0.7); this.S.scuff(c); }
    });
  }

  private astray(c: C, s: Slip, ox: number, oz: number, head: number) {
    const o = c.position, own = wrap(Math.atan2(o.z - this.q.z, o.x - this.q.x) - head - Math.PI);
    const base = head + Math.PI + (s.n ? (own >= 0 ? 1 : -1) * [0.9, 0.5, 1.2][s.n % 3] : 0);
    s.tx = ox; s.tz = oz;
    for (const len of [14, 7]) for (const off of [0, 0.5, -0.5, 1, -1]) {
      const a = base + off;
      if (Math.abs(wrap(a - head)) < 1.4) continue;
      const tx = ox + Math.cos(a) * len, tz = oz + Math.sin(a) * len;
      if (this.S.can(ox, oz, tx, tz, o.y)) { s.tx = tx; s.tz = tz; return; }
    }
  }

  move(c: C, dt: number) {
    const s = this.slips.size ? this.slips.get(c) : undefined;
    if (!s) return false;
    const S = this.S, o = c.position;
    const end = () => { this.slips.delete(c); c.path = null; c.repath = 0; return false; };
    if ((c.state !== 'chase' && c.state !== 'search') || S.exempt(c) || (!this.shaken && this.after <= 0)) return end();
    s.t += dt;
    let pose: Gesture | null = null, face = c.yaw, mx = s.dx, mz = s.dz;
    if (s.t < s.len) {
      c.speed = s.v * Math.max(0, 1 - (s.t / s.len) * 1.6);
    } else if (s.t < s.len + s.look) {
      c.speed = 0; pose = s.pose;
      face = c.yaw + Math.sin(s.t * 2 + c.id) * 0.5;
    } else {
      const l = dist(o.x, o.z, s.tx, s.tz);
      if (l > 0.8) { mx = (s.tx - o.x) / l; mz = (s.tz - o.z) / l; c.speed = Math.min(3.6, c.speed + dt * 8); face = yawOf(mx, mz); }
      else { c.speed = 0; pose = 'look_around'; }
    }
    if (c.speed > 0) {
      const nx = o.x + mx * c.speed * dt, nz = o.z + mz * c.speed * dt;
      const crowded = dist(nx, nz, this.q.x, this.q.z) < 1 || S.cops().some((k) => k !== c && dist(nx, nz, k.position.x, k.position.z) < 0.8 && dist(nx, nz, k.position.x, k.position.z) < dist(o.x, o.z, k.position.x, k.position.z));
      if (!crowded) { o.x = nx; o.z = nz; o.y = S.ground(nx, nz, o.y); }
      else if (s.t >= s.len + s.look) {
        const sx = o.x + (mx * 0.5 - mz * 0.85) * c.speed * dt, sz = o.z + (mz * 0.5 + mx * 0.85) * c.speed * dt;
        if (S.can(o.x, o.z, sx, sz, o.y)) { o.x = sx; o.z = sz; o.y = S.ground(sx, sz, o.y); } else { c.speed = 0; s.tx = o.x; s.tz = o.z; }
      } else { s.v = 0; c.speed = 0; }
    }
    c.yaw = wrap(c.yaw + clamp(wrap(face - c.yaw), -7 * dt, 7 * dt));
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0; c.path = null;
    S.show(c, c.speed > 0.4 ? null : pose, dt);
    return true;
  }
}
