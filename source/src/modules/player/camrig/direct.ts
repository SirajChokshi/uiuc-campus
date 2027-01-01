import type { V3 } from '../../../core/physics.ts';
import type { CameraAccent, CameraPose, CameraShot, CameraShotOptions } from '../api.ts';
import { comfort } from '../nsave/calm.ts';
import { clamp, ease, Spring } from './math.ts';

const ok = (p: V3 | null | undefined): p is V3 => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const num = (v: number | undefined, or: number, lo: number, hi: number) => (v !== undefined && Number.isFinite(v) ? clamp(v, lo, hi) : or);

export class Director {
  active = false;
  weight = 0;
  eye: V3 = { x: 0, y: 0, z: 0 };
  at: V3 = { x: 0, y: 0, z: 0 };
  fov = 0;
  collide = false;
  cross = 1;
  serial = 0;
  fresh = false;
  private shot: CameraShot | null = null;
  private t = 0;
  private blend = 0.6;
  private left = Infinity;
  private release = false;
  private moved = 0;
  private age = 0;
  private sx = [0, 1, 2, 3, 4, 5].map(() => new Spring());
  private smooth = 0;

  get showing() { return this.active || this.weight > 0; }

  set(shot: CameraShot | null, o: CameraShotOptions = {}) {
    const blend = num(o.blend, shot ? 0.6 : this.blend, 0, 5);
    if (!shot || o.seconds !== undefined && !(o.seconds > 0)) return this.end(blend);
    const pose = this.read(shot);
    if (!pose) return this.end(blend);
    this.cross = this.showing && blend > 0 ? 0 : 1;
    this.serial++;
    this.shot = shot; this.active = this.fresh = true;
    this.blend = blend; this.left = o.seconds === undefined ? Infinity : num(o.seconds, Infinity, 0, 600);
    this.release = !!o.releaseOnLook; this.collide = o.collide ?? false;
    this.smooth = num(o.smooth, 0, 0, 3); this.moved = this.age = 0;
    if (!blend) this.t = this.weight = 1;
    this.follow(pose, 0, true);
  }

  end(blend = this.blend) {
    this.active = false; this.shot = null; this.blend = blend;
    if (!blend) this.t = this.weight = 0;
  }
  cut() { this.end(0); this.fresh = false; }

  private read(shot: CameraShot): CameraPose | null {
    try {
      const p = typeof shot === 'function' ? shot() : shot;
      return p && ok(p.from) && ok(p.at) && Math.hypot(p.at.x - p.from.x, p.at.y - p.from.y, p.at.z - p.from.z) > 0.01 ? p : null;
    } catch { return null; }
  }

  private follow(p: CameraPose, dt: number, snap: boolean) {
    const now = snap || !this.smooth;
    this.move(this.eye, p.from, 0, dt, now); this.move(this.at, p.at, 3, dt, now);
    this.fov = p.fov ? num(p.fov, 0, 15, 110) : 0;
  }

  private move(o: V3, p: V3, i: number, dt: number, now: boolean) {
    const s = this.sx;
    if (now) { o.x = s[i].set(p.x); o.y = s[i + 1].set(p.y); o.z = s[i + 2].set(p.z); }
    else { o.x = s[i].to(p.x, this.smooth, dt); o.y = s[i + 1].to(p.y, this.smooth, dt); o.z = s[i + 2].to(p.z, this.smooth, dt); }
  }

  update(dt: number, looked: number, dead: boolean) {
    if (this.shot) {
      this.age += dt; this.left -= dt;
      if (this.age > 0.2) this.fresh = false;
      this.moved = Math.max(0, this.moved - dt * 0.1) + looked;
      const p = dead || this.left <= 0 || (this.release && this.moved > 0.12) ? null : this.read(this.shot);
      if (p) this.follow(p, dt, false); else this.end();
    }
    const step = this.blend > 0 ? dt / this.blend : 1;
    this.t = clamp(this.t + (this.active ? step : -step), 0, 1);
    this.cross = Math.min(1, this.cross + step);
    this.weight = ease(this.t);
  }
}

export class Accents {
  fov = 0;
  push = 0;
  up = 0;
  side = 0;
  nod = 0;
  private live: { f: number; p: number; u: number; s: number; n: number; len: number; t: number }[] = [];

  add(a: CameraAccent) {
    if (!a || (a.kick && !comfort.shake)) return;
    const k = num(a.strength, 1, 0, 2);
    const e = { f: num(a.fov, 0, -8, 8) * k, p: num(a.push, 0, -1, 1) * k, u: num(a.up, 0, -0.4, 0.4) * k, s: num(a.side, 0, -0.4, 0.4) * k, n: num(a.nod, 0, -0.06, 0.06) * k, len: num(a.seconds, 0.4, 0.1, 3), t: 0 };
    if (this.live.length >= 12) return;
    this.live.push(e);
  }
  clear() { this.live.length = 0; this.fov = this.push = this.up = this.side = this.nod = 0; }
  get fresh() { const e = this.live[this.live.length - 1]; return e && e.t === 0 ? e : null; }
  get showing() { return this.live.length > 0 || this.fov !== 0 || this.push !== 0 || this.up !== 0 || this.side !== 0 || this.nod !== 0; }

  update(dt: number) {
    let f = 0, p = 0, u = 0, s = 0, n = 0;
    for (const e of this.live) {
      const w = pulse((e.t += dt) / e.len);
      f += e.f * w; p += e.p * w; u += e.u * w; s += e.s * w; n += e.n * w;
    }
    if (this.live.some((e) => e.t >= e.len)) this.live = this.live.filter((e) => e.t < e.len);
    this.fov = clamp(f, -10, 10); this.push = clamp(p, -1.2, 1.2); this.up = clamp(u, -0.5, 0.5); this.side = clamp(s, -0.5, 0.5); this.nod = clamp(n, -0.07, 0.07);
  }
}

export function pulse(t: number) {
  if (t <= 0 || t >= 1) return 0;
  const x = t < 0.25 ? t / 0.25 : (1 - t) / 0.75;
  return x * x * (3 - 2 * x);
}
