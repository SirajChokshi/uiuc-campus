
import type { XZ } from '../../../core/data.ts';
import { clamp, dist } from '../nav.ts';

interface V3 { x: number; y: number; z: number }
export interface Chaser { id: number; position: V3; yaw: number; state: string; path: unknown; repath: number; speed: number; age: number; wait: number; timer: number; stuck: number; anchor: XZ; anchorT: number }
export type Flail = 'stumble' | 'stagger' | 'startle' | 'shake_head';

export interface Course<C extends Chaser> {
  cops(): readonly C[];
  can(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  exempt(c: C): boolean;
  gesture(c: C, g: Flail, seconds: number): void;
  show(c: C, dt: number): void;
  scuff(c: C): void;
}

export const OVERRUN = [0, 1, 0.95, 0.8, 0.85, 0.7];
export const CATCH = 9, AGAIN = 6;
export const RECOVER = 2;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (x: number, z: number) => Math.atan2(-x, -z);

export const balkFor = (height: number, mantle: boolean, level: number) => clamp(0.5 + height * 0.6 + (mantle ? 0.4 : 0), 0.7, 1.8) * (level >= 3 ? 0.85 : 1);

export class Cuts {
  private yaw = NaN; private held = 0;
  was: XZ = [0, 0];
  reset() { this.held = 0; this.yaw = NaN; }
  tick(dt: number, vx: number, vz: number) {
    const sp = Math.hypot(vx, vz);
    if (sp < 3) return false;
    const yaw = Math.atan2(vx, vz);
    if (Number.isNaN(this.yaw)) this.yaw = yaw;
    this.held += sp * dt;
    const d = wrap(yaw - this.yaw);
    if (Math.abs(d) < 1.1) { this.yaw += d * Math.min(1, (sp * dt) / 25); return false; }
    const cut = this.held > 14;
    this.was = [Math.sin(this.yaw), Math.cos(this.yaw)]; this.yaw = yaw;
    if (cut) this.held = 0;
    return cut;
  }
}

interface Slip { t: number; len: number; dx: number; dz: number; v: number; fx: number; fz: number; over: boolean }
interface Hurdle { x: number; y: number; z: number; dx: number; dz: number; len: number; until: number; done: Set<Chaser> }

export class Juke<C extends Chaser = Chaser> {
  readonly slips = new Map<C, Slip>();
  readonly tally = { cuts: 0, balks: 0 };
  private K: Course<C>;
  private cuts = new Cuts();
  private slow = new Map<C, number>();
  private hurdle: Hurdle | null = null;
  private now = 0;
  private last = -99;
  private streak = 0;
  private live = false;
  private level = 0;
  private q: V3 = { x: 0, y: 0, z: 0 };

  constructor(K: Course<C>) { this.K = K; }
  reset() { this.slips.clear(); this.slow.clear(); this.cuts.reset(); this.hurdle = null; this.last = -99; this.streak = 0; this.live = false; }

  private able(c: C) { return c.state === 'chase' && c.wait <= 0 && Math.abs(c.position.y - this.q.y) < 1.5 && !this.K.exempt(c); }
  private gap(c: C) { return dist(c.position.x, c.position.z, this.q.x, this.q.z); }

  update(dt: number, level: number, live: boolean, busy: boolean, open: boolean, q: V3, vx: number, vz: number) {
    this.now += dt; this.level = level; this.live = live; this.q = q;
    if (!live) {
      for (const c of this.slips.keys()) { c.path = null; c.repath = 0; }
      this.slips.clear(); this.slow.clear(); this.hurdle = null; this.cuts.reset();
      return;
    }
    for (const [c, t] of this.slow) if (t + RECOVER < this.now) this.slow.delete(c);
    if (busy) this.last = Math.max(this.last, this.now - AGAIN + 2);
    if (this.cuts.tick(dt, vx, vz) && !busy && this.now - this.last >= AGAIN) this.cut(open);
    const H = this.hurdle;
    if (H) {
      if (this.now > H.until) this.hurdle = null;
      else for (const c of this.K.cops()) {
        if (H.done.has(c) || this.slips.has(c) || c.state !== 'chase') continue;
        const ox = c.position.x - H.x, oz = c.position.z - H.z, al = ox * H.dx + oz * H.dz;
        if (al > 0.5 || al < -3 || Math.abs(oz * H.dx - ox * H.dz) > 2.5 || Math.abs(c.position.y - H.y) > 1.2 || c.wait > 0 || this.K.exempt(c)) continue;
        H.done.add(c);
        this.slip(c, H.len * (H.done.size > 1 ? 0.7 : 1), H.dx, H.dz, false);
        this.K.gesture(c, H.done.size > 1 ? 'shake_head' : 'startle', Math.min(1, H.len));
        this.tally.balks++;
        if (H.done.size >= 3) { this.hurdle = null; break; }
      }
    }
  }

  private slip(c: C, len: number, fx: number, fz: number, over: boolean) {
    const o = c.position, s: Slip = { t: 0, len, dx: -Math.sin(c.yaw), dz: -Math.cos(c.yaw), v: c.speed, fx, fz, over };
    const reach = c.speed * (over ? 0.3 : 0.12) + 0.4;
    if (!this.K.can(o.x, o.z, o.x + s.dx * reach, o.z + s.dz * reach, o.y)) s.v = 0;
    this.slips.set(c, s);
    c.path = null;
  }

  private cut(open: boolean) {
    const [fx, fz] = this.cuts.was;
    const hit = this.K.cops().filter((c) => c.speed > 3.5 && this.gap(c) < CATCH && !this.slips.has(c) && this.able(c)
      && -Math.sin(c.yaw) * fx - Math.cos(c.yaw) * fz > 0.5 && (c.position.x - this.q.x) * fx + (c.position.z - this.q.z) * fz < 1)
      .sort((a, b) => this.gap(a) - this.gap(b)).slice(0, 3);
    if (!hit.length) return;
    this.streak = this.now - this.last < 15 ? this.streak + 1 : 0;
    this.last = this.now;
    const k = open ? 1.3 : Math.max(0.7, 1 - this.streak * 0.15);
    hit.forEach((c, i) => {
      const len = OVERRUN[this.level] * k;
      this.slip(c, len, 0, 0, true);
      if (i < 2) this.K.gesture(c, i ? 'stagger' : 'stumble', Math.min(0.9, len));
      if (!i) this.K.scuff(c);
    });
    this.tally.cuts++;
  }

  vault(q: V3, dx: number, dz: number, height: number, mantle: boolean) {
    if (!this.live || height < 0.4) return;
    this.hurdle = { x: q.x, y: q.y, z: q.z, dx, dz, len: balkFor(height, mantle, this.level), until: this.now + 5, done: new Set() };
  }

  pace(c: C) {
    const t = this.slow.size ? this.slow.get(c) : undefined;
    return t === undefined ? 1 : 0.6 + 0.4 * clamp((this.now - t) / RECOVER, 0, 1);
  }

  move(c: C, dt: number) {
    const s = this.slips.size ? this.slips.get(c) : undefined;
    if (!s) return false;
    const K = this.K, o = c.position;
    if (c.state !== 'chase' || K.exempt(c)) { this.slips.delete(c); c.repath = 0; return false; }
    s.t += dt;
    const brake = s.over ? 0.55 : 0.25;
    c.speed = s.v * Math.max(0, 1 - s.t / brake);
    if (c.speed > 0) {
      const nx = o.x + s.dx * c.speed * dt, nz = o.z + s.dz * c.speed * dt;
      if (dist(nx, nz, this.q.x, this.q.z) > 1) { o.x = nx; o.z = nz; o.y = K.ground(nx, nz, o.y); } else s.v = c.speed = 0;
    }
    if (s.t > brake * 0.6) {
      const face = s.over ? yawOf(this.q.x - o.x, this.q.z - o.z) : yawOf(s.fx, s.fz);
      c.yaw = wrap(c.yaw + clamp(wrap(face - c.yaw), -6 * dt, 6 * dt));
    }
    c.age += dt; c.wait -= dt; c.timer -= dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0; c.path = null;
    K.show(c, dt);
    if (s.t >= s.len) { this.slips.delete(c); this.slow.set(c, this.now); c.repath = 0; }
    return true;
  }
}
