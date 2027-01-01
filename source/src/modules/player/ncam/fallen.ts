import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, damp, ramp, Spring } from '../camrig/math.ts';

const LYING = 0.25;
const BELOW = 0.32;
const ROOM = 4.1, MOST_BACK = 1.7;
const MOST_NOD = 0.55, NOD_RATE = 1.2;
const MOST_LAG = 1.4;

interface Timed { t: number; rises: number; ends: number; knock?: boolean }
export interface Fallen {
  knocked?: number; rising?: number; carryOn?: number; stagger?: boolean; wipingOut?: boolean;
  bail?: { hard: boolean } | null;
  dive?: { kind?: string; phase?: string } | null;
  bumps?: { now?: Timed | null } | null;
}

export const lowness = (t: number, rises: number, ends: number) => ramp(0, 0.35, t) * (1 - ramp(rises, rises + (ends - rises) * 0.6, t));

export function downBy(p: Fallen | undefined) {
  if (!p || p.wipingOut) return 0;
  const b = p.stagger && (p.carryOn ?? 0) > 0 ? p.bumps?.now : null;
  if (b?.knock) return lowness(b.t, b.rises, b.ends);
  if ((p.knocked ?? 0) > 0) return 1;
  if ((p.rising ?? 0) > 0) return ramp(0.35, 0.8, p.rising!);
  if (!p.bail) return 0;
  const d = p.dive;
  return (d?.phase && d.phase !== 'off' ? d.kind === 'sprawl' : p.bail.hard) ? 0.8 : 0;
}

export function nodFor(drop: number, far: number, pitch: number, fov: number) {
  const want = Math.atan2(drop, Math.max(far, 1.2)) - Math.atan(BELOW * Math.tan((fov * Math.PI) / 360));
  return clamp(want - pitch, 0, MOST_NOD);
}

const ahead = new THREE.Vector3();

export class FallenView {
  private ctx: Ctx; private clear: Clear;
  private low = new Spring();
  private nod = new Spring();
  private on = false;
  private dt = 0;
  private keep = 1;
  private at = { x: 0, y: 0, z: 0 };
  private last = { x: 0, z: 0 };
  private pos = { x: 0, z: 0 };
  private vel = { x: 0, z: 0 };
  private seen = { x: 0, z: 0 };
  private dir = { x: 0, y: 0, z: 0 };

  constructor(ctx: Ctx, clear: Clear) { this.ctx = ctx; this.clear = clear; }

  reset() { this.on = false; this.low.set(0); this.nod.set(0); }

  frame(root: V3, feet: V3, pitch: number, dt: number, free: boolean, snap: boolean) {
    const p = free ? this.ctx.services?.player as Fallen | undefined : undefined;
    const goal = downBy(p);
    const thrown = !!p && !p.wipingOut && ((p.knocked ?? 0) > 0 || (!!p.bail && goal > 0));
    if (snap) { this.reset(); this.watch(feet, 0); this.seen.x = this.seen.z = 0; }
    if (!this.on) {
      if (!goal && !thrown) { this.watch(feet, dt); return; }
      this.on = true;
      const near = Math.hypot(feet.x - this.last.x, feet.z - this.last.z) < 3;
      this.pos.x = near ? this.last.x : feet.x; this.pos.z = near ? this.last.z : feet.z;
      this.vel.x = near ? this.seen.x : 0; this.vel.z = near ? this.seen.z : 0;
      if (!near) { this.last.x = feet.x; this.last.z = feet.z; }
    }
    this.keep = ramp(-0.5, -0.15, pitch);
    this.dt = dt;
    this.at.x = feet.x; this.at.y = feet.y; this.at.z = feet.z;
    const w = snap ? this.low.set(goal) : this.low.to(goal, goal > this.low.x ? 0.2 : 0.3, dt);
    this.follow(feet, dt, thrown);
    this.watch(feet, dt);
    if (!goal && !thrown && w < 0.003 && this.nod.x < 0.002 && Math.hypot(this.pos.x - feet.x, this.pos.z - feet.z) < 0.005) { this.reset(); return; }
    this.carry(root);
  }

  back(len: number) { return this.on ? this.low.x * clamp(ROOM - len, 0, MOST_BACK) : 0; }
  get side() { return this.on ? 1 - 0.5 * this.low.x : 1; }

  private watch(feet: V3, dt: number) {
    if (dt > 0) {
      const vx = (feet.x - this.last.x) / dt, vz = (feet.z - this.last.z) / dt, ok = Math.hypot(vx, vz) < 30;
      this.seen.x = ok ? vx : 0; this.seen.z = ok ? vz : 0;
    }
    this.last.x = feet.x; this.last.z = feet.z;
  }

  private follow(feet: V3, dt: number, thrown: boolean) {
    const P = this.pos, V = this.vel, L = this.last;
    if (dt <= 0) return;
    const mx = feet.x - L.x, mz = feet.z - L.z, tvx = mx / dt, tvz = mz / dt;
    if (Math.hypot(feet.x - P.x, feet.z - P.z) > 6) { P.x = feet.x; P.z = feet.z; V.x = V.z = 0; return; }
    if (!thrown) {
      const k = 1 - damp(8, dt);
      P.x = feet.x + (P.x - L.x) * k; P.z = feet.z + (P.z - L.z) * k; V.x = tvx; V.z = tvz;
      return;
    }
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
    for (let i = 1; i <= n; i++) {
      const tx = L.x + (mx * i) / n, tz = L.z + (mz * i) / n, ex = tx - P.x, ez = tz - P.z, e = Math.hypot(ex, ez);
      const w = 9 + 12 * ramp(0.4, 1.2, e), most = 90 + 300 * ramp(0.6, 1.2, e);
      let ax = w * w * ex + 2 * w * (tvx * 0.8 - V.x), az = w * w * ez + 2 * w * (tvz * 0.8 - V.z);
      const a = Math.hypot(ax, az);
      if (a > most) { ax *= most / a; az *= most / a; }
      V.x += ax * h; V.z += az * h;
      P.x += V.x * h; P.z += V.z * h;
      const l = Math.hypot(P.x - tx, P.z - tz);
      if (l > MOST_LAG) { P.x = tx + ((P.x - tx) * MOST_LAG) / l; P.z = tz + ((P.z - tz) * MOST_LAG) / l; }
    }
  }

  private carry(goal: V3) {
    const ox = this.pos.x - this.at.x, oz = this.pos.z - this.at.z, l = Math.hypot(ox, oz);
    if (l < 1e-3) return;
    this.dir.x = ox / l; this.dir.z = oz / l;
    const k = Math.min(1, this.clear(goal, this.dir, l) / l);
    goal.x += ox * k; goal.z += oz * k;
  }

  aim(cam: THREE.Camera, fov: number, reach: number, share: number) {
    if (!this.on) return;
    const c = cam.position, a = this.at, f = cam.getWorldDirection(ahead), flat = Math.hypot(f.x, f.z);
    let want = 0;
    if (flat > 0.2 && this.low.x > 0) {
      const far = ((a.x - c.x) * f.x + (a.z - c.z) * f.z) / flat;
      want = nodFor(c.y - a.y - LYING, far, Math.asin(clamp(-f.y, -1, 1)), fov) * this.low.x * this.keep * share * ramp(0.7, 1.5, reach);
    }
    const n = this.nod.to(want, 0.12, this.dt, NOD_RATE);
    if (n > 1e-4) cam.rotateX(-n);
  }
}
