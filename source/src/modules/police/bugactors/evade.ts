import type { XZ } from '../../../core/data.ts';
import { clamp } from '../nav.ts';

export interface Threat { x: number; y: number; z: number; yaw: number; speed: number; hw: number; hl: number }
export interface Dodger { id: number; position: { x: number; y: number; z: number }; yaw: number; state: string; path: unknown; repath: number; speed: number; age: number; wait: number; timer: number; stuck: number; anchor: XZ; anchorT: number; side: number }
export type Leap = 'dodge' | 'leap' | 'roll';
export interface Road {
  threat(x: number, z: number): Threat | null;
  busy?(c: Dodger): boolean;
  can(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  ground(x: number, z: number, y: number): number;
  start(c: Dodger, how: Leap, seconds: number): void;
  show(c: Dodger, lift: number, dt: number): void;
}

export const NOTICE = 1.1, NEAR = 23;

export function escape(o: { x: number; y: number; z: number }, t: Threat, side: number, can: Road['can']): { x: number; z: number; ttc: number; len: number } | null {
  const sp = Math.abs(t.speed);
  if (sp < 4 || Math.abs(o.y - t.y) > 2.5) return null;
  const sg = Math.sign(t.speed), fx = -Math.sin(t.yaw) * sg, fz = -Math.cos(t.yaw) * sg, ox = o.x - t.x, oz = o.z - t.z;
  const along = ox * fx + oz * fz, lat = -ox * fz + oz * fx, ttc = (along - t.hl) / sp;
  if (along < 0 || (ttc > NOTICE && (along > NEAR || ttc > 2.2)) || ttc < 0.2 || Math.abs(lat) > t.hw + 1.2) return null;
  const first = Math.abs(lat) > 0.15 ? Math.sign(lat) : side || 1;
  for (const k of [first, -first]) {
    const len = Math.max(1.4, t.hw + 2 - lat * k);
    if (len > 4.5 || len / 9 > ttc + 0.35) continue;
    const x = o.x - fz * k * len, z = o.z + fx * k * len;
    if (can(o.x, o.z, x, z, o.y)) return { x, z, ttc, len };
  }
  return null;
}

interface Jump { ax: number; az: number; bx: number; bz: number; t: number; len: number; rest: number; how: Leap }

export class Evasion {
  private R: Road;
  private jumps = new WeakMap<Dodger, Jump>();
  private next = new WeakMap<Dodger, number>();
  count = 0;
  constructor(R: Road) { this.R = R; }
  has(c: Dodger) { return this.jumps.has(c); }

  move(c: Dodger, dt: number) {
    const R = this.R, o = c.position;
    let j = this.jumps.get(c);
    if (c.state === 'down' || c.state === 'hold') { if (j) this.jumps.delete(c); return false; }
    if (!j) {
      const wait = (this.next.get(c) ?? 0) - dt;
      if (wait > 0) { this.next.set(c, wait); return false; }
      const t = R.threat(o.x, o.z);
      if (!t || R.busy?.(c)) return false;
      const e = escape(o, t, c.side, R.can);
      if (!e) { this.next.set(c, 0.05); return false; }
      const how: Leap = e.len < 1.6 ? 'dodge' : Math.abs(t.speed) > 11 || e.ttc < 0.7 ? 'roll' : 'leap';
      const len = clamp(Math.min(e.ttc + 0.1, how === 'dodge' ? 0.45 : 0.7), 0.4, 0.75);
      j = { ax: o.x, az: o.z, bx: e.x, bz: e.z, t: 0, len, rest: 0.35, how };
      this.jumps.set(c, j); this.count++;
      c.yaw = Math.atan2(-(e.x - o.x), -(e.z - o.z));
      R.start(c, how, len);
    }
    j.t += dt;
    const u = Math.min(1, j.t / j.len), k = 1 - (1 - u) * (1 - u);
    o.x = j.ax + (j.bx - j.ax) * k; o.z = j.az + (j.bz - j.az) * k; o.y = R.ground(o.x, o.z, o.y);
    c.age += dt; c.wait -= dt; c.timer -= dt; c.speed = 0; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    R.show(c, j.how === 'leap' ? Math.sin(Math.PI * u) * 0.35 : 0, dt);
    if (j.t >= j.len + j.rest) { this.jumps.delete(c); this.next.set(c, 0.3); c.path = null; c.repath = 0; }
    return true;
  }
}
