import type { PerspectiveCamera } from 'three/webgpu';
import { inPolygon, wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { P3, Pilot, View } from '../air/flight.ts';
import type { Lit } from './searchlight.ts';
import { clamp, dist, type Obstacles } from '../nav.ts';

export const LOWEST = 22, OVER = 8;
const NEAR = 50, FAR = 90;

type Trees = (x: number, z: number, r: number) => readonly { y: number; height: number }[];

const layoutOf = (o: Obstacles) => ({ walls: o['walls'], solids: o['solids'] });

export class Airspace {
  private obs: Obstacles;
  private trees?: Trees;
  private crowns = new Map<number, number>();
  constructor(obs: Obstacles, trees?: Trees) { this.obs = obs; this.trees = trees; }

  crown(x: number, z: number) {
    if (!this.trees) return -Infinity;
    const i = Math.floor(x / 16), j = Math.floor(z / 16), k = i * 4096 + j;
    let top = this.crowns.get(k);
    if (top === undefined) {
      top = -Infinity;
      for (const t of this.trees(i * 16 + 8, j * 16 + 8, 16)) top = Math.max(top, t.y + t.height);
      this.crowns.set(k, top);
    }
    return top;
  }

  roof(x: number, z: number, r = 14) {
    let top = -Infinity;
    for (const s of layoutOf(this.obs).solids.query(x, z, r)) {
      if (s.water || s.top <= top) continue;
      const b = s.b, dx = Math.max(b.minX - x, 0, x - b.maxX), dz = Math.max(b.minZ - z, 0, z - b.maxZ);
      if (dx * dx + dz * dz <= r * r) top = s.top;
    }
    return top;
  }

  reach(a: P3, b: P3) {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(l / 16));
    const { walls, solids } = layoutOf(this.obs);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, mx = a.x + (dx * (t0 + t1)) / 2, mz = a.z + (dz * (t0 + t1)) / 2;
      let hit = 2;
      for (const w of walls.query(mx, mz, l / n / 2 + 1)) {
        if (w.top < -1e3) continue;
        const sx = w.bx - w.ax, sz = w.bz - w.az, den = dx * sz - dz * sx;
        if (Math.abs(den) < 1e-9) continue;
        const ox = w.ax - a.x, oz = w.az - a.z, t = (ox * sz - oz * sx) / den, u = (ox * dz - oz * dx) / den;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < hit && a.y + (b.y - a.y) * t < w.top) hit = t;
      }
      const ex = a.x + dx * t1, ez = a.z + dz * t1, ey = a.y + (b.y - a.y) * t1;
      for (const s of solids.at(ex, ez) ?? []) {
        if (s.water || ey >= s.top || ex < s.b.minX || ex > s.b.maxX || ez < s.b.minZ || ez > s.b.maxZ || !inPolygon(s.poly, ex, ez)) continue;
        const t = clamp((a.y - s.top) / Math.max(1e-3, a.y - b.y), t0, t1);
        if (t < hit) hit = t;
      }
      if (hit <= 1) return hit;
    }
    return 1;
  }
}

export interface Frame {
  station(dt: number, at: P3, cx: number, cz: number, vx: number, vz: number, ground: number): P3;
  floor(x: number, z: number): number;
  readonly brisk: { top: number; accel: number; pull: number; gain: number; patience: number };
}

const WEAVE = 0.07;
const OFFSETS = [0.22, -0.22, 0.42, -0.42, 0, 0.75, -0.75, 1.3, -1.3, 2.2, -2.2, 3.14];

export class Stage implements Frame {
  readonly brisk = { top: 75, accel: 20, pull: 1.1, gain: 2, patience: 1.6 };
  private air: Airspace;
  private obs: Obstacles;
  look = NaN;
  slope = 0.3;
  private want = 0;
  private eye = 2;
  private back = 5;
  private off = 0.22;
  private far = 85;
  private up = LOWEST;
  private close = false;
  private think = 0;
  private t = 0;
  private held = 0;
  private turning = false;
  private drift = 1;
  private out: P3 = { x: 0, y: 0, z: 0 };
  view?: (from: P3) => View;

  constructor(obs: Obstacles, air = new Airspace(obs)) { this.obs = obs; this.air = air; }

  watch(cam: PerspectiveCamera, ground: number, dt: number) {
    const e = cam.matrixWorld.elements, fx = -e[8], fy = -e[9], fz = -e[10], l = Math.hypot(fx, fz);
    if (l < 0.2) return;
    this.aim(Math.atan2(fz, fx), Math.atan2(fy, l) + (cam.fov * Math.PI) / 360, e[13] - ground, dt);
  }

  aim(bearing: number, top: number, eye: number, dt: number) {
    this.want = bearing;
    const k = Number.isNaN(this.look) ? 1 : 1 - Math.exp(-dt * 0.8);
    this.slope += (Math.tan(clamp(top - 0.11, 0.22, 0.45)) - this.slope) * k;
    this.eye += (clamp(eye, 1, 6) - this.eye) * k;
    if (Number.isNaN(this.look)) this.look = bearing;
  }

  floor(x: number, z: number) { return Math.max(this.air.roof(x, z) + OVER, this.air.crown(x, z) + 5); }

  private place(i: number, close: boolean, cx: number, cz: number, ground: number, o: P3) {
    const b = this.look + i;
    let d = close ? 50 : this.far, y = ground + LOWEST;
    for (let n = 0; n < 2; n++) {
      y = Math.max(ground + (close ? 38 : LOWEST), this.floor(cx + Math.cos(b) * d, cz + Math.sin(b) * d));
      if (!close) d = clamp((y - ground - this.eye) / this.slope - this.back, NEAR, FAR);
    }
    o.x = cx + Math.cos(b) * d; o.z = cz + Math.sin(b) * d; o.y = y;
    return o;
  }

  station(dt: number, at: P3, cx: number, cz: number, vx: number, vz: number, ground: number): P3 {
    this.t += dt;
    const sp = Math.hypot(vx, vz);
    const want = sp > 4 ? Math.atan2(vz, vx) : this.want;
    const turn = wrapAngle(want - this.look), rate = sp > 4 ? 1.6 : 0.35;
    this.turning = sp > 4 || Math.abs(turn) > (this.turning ? 0.1 : 0.6);
    if (this.turning) this.look = wrapAngle(this.look + clamp(turn * 1.5, -rate, rate) * dt);
    if ((this.think -= dt) <= 0) {
      this.think = 0.8;
      if ((this.held += 0.8) > 16) { this.held = 0; this.drift = -this.drift; }
      let best = -Infinity, pick = this.off, near = this.close;
      const o: P3 = { x: 0, y: 0, z: 0 };
      for (const close of [false, true]) for (const i of OFFSETS) {
        this.place(i, close, cx, cz, ground, o);
        const sees = this.obs.seesFromAir(o.x, o.y, o.z, cx, ground + 1.5, cz);
        const v = sees && (Math.abs(i) < 1.4 || close) ? this.view?.(o) : undefined, leaves = v?.why === 'trees' ? v.k : 0;
        const roomy = sees && [-WEAVE, WEAVE].every((k) => { const e = this.place(i + k, close, cx, cz, ground, { x: 0, y: 0, z: 0 }); return this.obs.seesFromAir(e.x, e.y, e.z, cx, ground + 1.5, cz); });
        const framed = Math.abs(i) < 0.5 && (o.y - ground - this.eye) / (dist(o.x, o.z, cx, cz) + this.back) < this.slope * 1.5;
        const q = (sees ? 20 : 0) - (leaves > 0.25 ? 12 : 0) - leaves * 8 + (roomy ? 5 : 0) - Math.max(0, o.y - ground - 40) / 10 + (framed ? 6 : 0) - Math.abs(i) * 2 - (close ? 3 : 0) + (i * this.drift > 0 ? 1.5 : 0)
          + (i === this.off && close === this.close ? 1.2 : 0) - dist(o.x, o.z, at.x, at.z) / 30;
        if (q > best) { best = q; pick = i; near = close; }
      }
      this.off = pick; this.close = near;
      this.place(pick, near, cx, cz, ground, o);
      this.far = dist(o.x, o.z, cx, cz); this.up = o.y - ground;
    }
    const b = this.look + this.off + Math.sin(this.t * 0.4) * WEAVE;
    this.out.x = cx + Math.cos(b) * this.far; this.out.z = cz + Math.sin(b) * this.far; this.out.y = ground + this.up;
    return this.out;
  }

  arrive(f: { pos: P3; vel: P3; yaw: number }, x: number, z: number, ground: number, vx = 0, vz = 0) {
    const sp = Math.hypot(vx, vz);
    if (sp > 4) this.look = Math.atan2(vz, vx);
    const b = this.look + (sp > 8 ? 0.6 : 0.35), d = 190, o = f.pos;
    o.x = x + Math.cos(b) * d; o.z = z + Math.sin(b) * d;
    o.y = Math.max(ground + 40, this.floor(o.x, o.z) + 10);
    f.vel.x = vx - Math.cos(b) * 20; f.vel.z = vz - Math.sin(b) * 20;
    f.yaw = yawFromDir(f.vel.x, f.vel.z);
    return o;
  }
}

export class Staging {
  private obs: Obstacles;
  private air: Airspace;
  private of: object | null = null;
  private stage: Stage | null = null;
  private ground: (x: number, z: number, near?: number) => number;
  constructor(obs: Obstacles, ground: (x: number, z: number, near?: number) => number, trees?: Trees) { this.obs = obs; this.air = new Airspace(obs, trees); this.ground = ground; }

  frame(ch: { pilot: Pilot; craft?: { world?: Lit } }, cam: PerspectiveCamera | undefined, tx: number, tz: number, dt: number, vel?: { x: number; z: number }, view?: (from: P3) => View): Frame | undefined {
    if (!cam || !ch.craft) return undefined;
    const f = ch.pilot, g = this.ground(tx, tz);
    if (this.of !== ch || !this.stage) {
      this.of = ch; this.stage = new Stage(this.obs, this.air);
      this.stage.watch(cam, g, dt);
      ch.craft.world = { reach: (a, b) => this.air.reach(a, b), ground: this.ground };
      if (f.mode === 'approach' && dist(f.pos.x, f.pos.z, tx, tz) > 200 && !Number.isNaN(this.stage.look)) {
        this.stage.arrive(f, tx, tz, g, vel?.x ?? 0, vel?.z ?? 0);
      }
    } else this.stage.watch(cam, g, dt);
    this.stage.view = view;
    return Number.isNaN(this.stage.look) ? undefined : this.stage;
  }
}
