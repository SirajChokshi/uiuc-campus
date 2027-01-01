import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { clamp, dist } from '../nav.ts';
import type { Frame } from '../nreact/stage.ts';

export interface P3 { x: number; y: number; z: number }
export type Screen = 'open' | 'trees' | 'roof' | 'wall' | 'none';
export interface View { k: number; why: Screen }
export type AirEvent = { kind: 'locked' | 'found' | 'low' | 'refuel' } | { kind: 'lost'; why: Screen };
export type Flight = 'approach' | 'escort' | 'orbit' | 'shift' | 'search' | 'leave';

export interface Sky {
  tx: number; tz: number; vx: number; vz: number;
  ground: number;
  target: P3;
  searching: boolean;
  shaken?: boolean;
  strain?: number;
  roof(x: number, z: number): number;
  view(from: P3): View;
  clear(from: P3, x: number, z: number): boolean;
  frame?: Frame;
}

export const FUEL = 110, LOW = 15, AWAY = 45;
const TOP = 46, ACCEL = 11;

export const holdFor = (why: Screen) => (why === 'roof' ? 1 : why === 'wall' ? 1.8 : why === 'trees' ? 2.2 : 0);
export const FIND = 0.8;

export class Pilot {
  readonly pos: P3;
  readonly spot: P3;
  readonly vel: P3 = { x: 0, y: 0, z: 0 };
  yaw: number;
  pitch = 0;
  roll = 0;
  mode: Flight = 'approach';
  sees = false;
  leaving = false;
  gone = false;
  grip = 0;
  fuel = FUEL;
  spent = false;
  events: AirEvent[] = [];
  private rng: () => number;
  private bearing: number;
  private spin: number;
  private radius = 50;
  private height = 44;
  private side: number;
  private lead = 0.8;
  private change = 10;
  private look = 0;
  private seen: View = { k: 0, why: 'open' };
  private why: Screen = 'open';
  private ever = false;
  private lostFor = 0;
  private blind = 0;
  private t = 0;
  private tvx = 0;
  private tvz = 0;
  private last: P3;
  private away: [number, number] | null = null;
  private warned = false;
  private ceiling = -Infinity;
  private scan = 0;
  private shifted = -99;

  constructor(x: number, y: number, z: number, tx: number, tz: number, rng: () => number = Math.random) {
    this.pos = { x, y, z }; this.spot = { x: tx, y: y - 60, z: tz }; this.last = { x: tx, y: 0, z: tz };
    this.rng = rng; this.yaw = yawFromDir(tx - x, tz - z);
    this.bearing = Math.atan2(z - tz, x - tx);
    this.spin = rng() < 0.5 ? 1 : -1; this.side = this.spin;
  }

  update(dt: number, s: Sky) {
    if (dt <= 0) return;
    this.t += dt;
    this.burn(dt);
    this.watch(dt, s);
    this.fly(dt, s);
    this.aim(dt, s);
  }

  private burn(dt: number) {
    if (this.leaving || this.mode === 'approach') return;
    this.fuel -= dt;
    if (!this.warned && this.fuel < LOW) { this.warned = true; this.events.push({ kind: 'low' }); }
    if (this.fuel <= 0) { this.leaving = this.spent = true; this.sees = false; this.grip = 0; this.events.push({ kind: 'refuel' }); }
  }

  private watch(dt: number, s: Sky) {
    const T = s.target, far = dist(this.pos.x, this.pos.z, T.x, T.z), off = dist(this.spot.x, this.spot.z, T.x, T.z);
    this.blind = Math.max(0, this.blind - dt);
    if (s.shaken && this.sees) this.drop('none', 8);
    if ((this.look -= dt) <= 0) { this.look = 0.2; if (far < 180) this.seen = s.view(this.pos); }
    const v = this.seen;
    if (this.leaving) { this.sees = false; this.grip = 0; return; }
    if (this.sees) {
      if (v.why === 'none' || far > 190) { this.drop('none', 0); return; }
      if (v.k >= 0.5) { this.why = v.why; this.grip -= (dt * (0.6 + 0.6 * v.k) * (1 + (s.strain ?? 0))) / (holdFor(v.why) * (v.why === 'wall' ? s.frame?.brisk.patience ?? 1 : 1)); }
      else this.grip = Math.min(1, this.grip + dt * 0.5);
      if (this.grip <= 0) this.drop(this.why, 3);
      return;
    }
    this.lostFor += dt;
    const open = v.why !== 'none' && v.k < (this.ever ? 0.3 : 0.5);
    if (open && this.blind <= 0 && far < 150 && off < (s.searching ? 16 : s.frame ? 36 : 24)) this.grip += dt / FIND;
    else this.grip = Math.max(0, this.grip - dt);
    if (this.grip >= 1) {
      this.sees = true; this.grip = 1;
      this.events.push({ kind: this.ever && this.lostFor > 4 ? 'found' : 'locked' });
      this.ever = true; this.last = { x: T.x, y: T.y, z: T.z };
    }
  }

  private drop(why: Screen, blind: number) {
    this.sees = false; this.grip = 0; this.lostFor = 0; this.blind = blind;
    if (why !== 'none') this.events.push({ kind: 'lost', why });
  }

  private fly(dt: number, s: Sky) {
    const p = this.pos, v = this.vel, T = s.target;
    let vx = s.vx, vz = s.vz, cx = s.tx, cz = s.tz;
    if (this.sees) {
      vx = (T.x - this.last.x) / dt; vz = (T.z - this.last.z) / dt;
      if (Math.hypot(vx, vz) > 80) vx = vz = 0;
      this.last = { x: T.x, y: T.y, z: T.z }; cx = T.x; cz = T.z;
    } else if (s.searching) vx = vz = 0;
    const k = 1 - Math.exp(-dt * (s.frame ? 3 : 1.5));
    this.tvx += (vx - this.tvx) * k; this.tvz += (vz - this.tvz) * k;
    const sp = Math.hypot(this.tvx, this.tvz), far = dist(p.x, p.z, cx, cz);

    if ((this.scan -= dt) <= 0) {
      this.scan = 0.4;
      const F = s.frame;
      this.ceiling = F ? Math.max(F.floor(p.x, p.z), F.floor(p.x + v.x * 1.5, p.z + v.z * 1.5), F.floor(p.x + v.x * 3, p.z + v.z * 3)) - 14 : Math.max(s.roof(p.x, p.z), s.roof(p.x + v.x * 2.5, p.z + v.z * 2.5));
    }
    const alt = Math.max(s.ground + this.height, this.ceiling + 14);
    let gx = cx, gz = cz, gy = alt, fx = this.tvx, fz = this.tvz, top = s.frame?.brisk.top ?? TOP;

    if (this.leaving) {
      this.mode = 'leave';
      if (!this.away) { const a = Math.atan2(p.z - T.z, p.x - T.x); this.away = [Math.cos(a), Math.sin(a)]; }
      gx = p.x + this.away[0] * 400; gz = p.z + this.away[1] * 400; gy = alt + 40; fx = fz = 0;
      if (dist(p.x, p.z, T.x, T.z) > 450) this.gone = true;
    } else {
      if (this.mode === 'approach' && far < 110) this.mode = 'orbit';
      if (this.mode !== 'approach') {
        if ((this.change -= dt) <= 0) this.vary(s, cx, cz, alt);
        else if (this.t - this.shifted > 8 && ((this.sees && this.seen.why === 'wall' && this.grip < 0.7) || (!this.sees && this.why === 'wall' && this.lostFor < 3))) this.shift(s, cx, cz, alt, sp);
        if (this.mode !== 'shift') this.mode = s.searching && !this.sees ? 'search' : sp > (this.mode === 'escort' ? 4 : 5.5) ? 'escort' : 'orbit';
      }
      if (this.mode === 'escort') {
        const ux = this.tvx / sp, uz = this.tvz / sp, ahead = sp * this.lead, out = this.radius * 0.75 * this.side;
        gx = cx + ux * ahead - uz * out; gz = cz + uz * ahead + ux * out;
        this.bearing = Math.atan2(p.z - cz, p.x - cx);
      } else if (this.mode === 'search') {
        const r = 35 + 45 * (0.5 - 0.5 * Math.cos(this.t * 0.25));
        this.bearing += (this.spin * dt * 14) / r;
        gx = cx + Math.cos(this.bearing) * r; gz = cz + Math.sin(this.bearing) * r;
      } else {
        if (this.mode === 'orbit') this.bearing += (this.spin * dt * 9) / this.radius;
        gx = cx + Math.cos(this.bearing) * this.radius; gz = cz + Math.sin(this.bearing) * this.radius;
      }
      if (s.frame && this.mode !== 'search') {
        const g = s.frame.station(dt, p, cx, cz, this.tvx, this.tvz, s.ground);
        gx = g.x; gz = g.z; gy = Math.max(g.y, this.ceiling + 14);
        if (this.mode === 'shift') this.mode = 'orbit';
        this.bearing = Math.atan2(p.z - cz, p.x - cx);
      }
    }
    const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz) || 1, close = Math.min(top, d * (s.frame?.brisk.pull ?? 0.55));
    let wx = fx + (dx / d) * close, wz = fz + (dz / d) * close;
    const w = Math.hypot(wx, wz);
    if (w > top) { wx *= top / w; wz *= top / w; }
    const gain = s.frame?.brisk.gain ?? 1.1;
    let ax = (wx - v.x) * gain, az = (wz - v.z) * gain;
    const a = Math.hypot(ax, az), most = s.frame?.brisk.accel ?? ACCEL;
    if (a > most) { ax *= most / a; az *= most / a; }
    v.x += ax * dt; v.z += az * dt;
    v.y += (clamp((gy - p.y) * 0.7, -6, 12) - v.y) * (1 - Math.exp(-dt * 1.5));
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;

    const hs = Math.hypot(v.x, v.z);
    const cruise = this.mode === 'approach' || this.mode === 'leave' || (hs > 16 && this.mode !== 'orbit');
    const want = cruise && hs > 3 ? yawFromDir(v.x, v.z) : yawFromDir(this.spot.x - p.x, this.spot.z - p.z);
    const turn = clamp(wrapAngle(want - this.yaw) * 1.6, -1.1, 1.1);
    this.yaw = wrapAngle(this.yaw + turn * dt);
    const nx = -Math.sin(this.yaw), nz = -Math.cos(this.yaw), rx = -nz, rz = nx;
    const fwd = (v.x * nx + v.z * nz) * 0.007 + (ax * nx + az * nz) * 0.03;
    const lat = (ax * rx + az * rz) * 0.045 + (v.x * rx + v.z * rz) * 0.008;
    const e = 1 - Math.exp(-dt * 2.5), tilt = s.frame ? 0.7 : 1;
    this.pitch += (clamp(-fwd * tilt, -0.35, 0.25) - this.pitch) * e;
    this.roll += (clamp(-lat * tilt, -0.5, 0.5) - this.roll) * e;
  }

  private vary(s: Sky, cx: number, cz: number, alt: number) {
    const r = this.rng;
    this.change = 9 + r() * 8;
    this.radius = 38 + r() * 26; this.height = 36 + r() * 18;
    if (this.mode === 'shift') { this.mode = 'orbit'; return; }
    if (this.mode === 'escort') {
      this.lead = 0.2 + r() * 1.4;
      if (r() < 0.5) this.side = -this.side;
    } else if (r() < 0.35) this.shift(s, cx, cz, alt, 0, this.bearing + this.spin * (1.6 + r()));
    else if (r() < 0.4) this.spin = -this.spin;
  }

  private shift(s: Sky, cx: number, cz: number, alt: number, sp = 0, prefer = this.bearing + this.spin * 1.2) {
    this.shifted = this.t; this.why = 'open';
    if (this.seen.why === 'wall') this.height = Math.min(70, this.height + 12);
    if (sp > 5.5) {
      const ux = this.tvx / sp, uz = this.tvz / sp, out = -this.radius * 0.75 * this.side;
      if (s.clear({ x: cx - uz * out, y: alt + 10, z: cz + ux * out }, cx, cz)) this.side = -this.side;
      return;
    }
    let best = prefer, score = -Infinity;
    for (let i = 0; i < 12; i++) {
      const b = prefer + (i / 12) * Math.PI * 2, at = { x: cx + Math.cos(b) * this.radius, y: alt, z: cz + Math.sin(b) * this.radius };
      const q = (s.clear(at, cx, cz) ? 10 : 0) - Math.abs(wrapAngle(b - prefer)) - (s.roof(at.x, at.z) > alt - 10 ? 3 : 0);
      if (q > score) { score = q; best = b; }
    }
    this.bearing = best; this.mode = 'shift'; this.change = 5;
  }

  private aim(dt: number, s: Sky) {
    let ax = s.tx, az = s.tz, rate = 40;
    const sp = Math.hypot(this.tvx, this.tvz);
    if (this.sees) {
      if (this.seen.k >= 0.5) { ax = this.spot.x + this.tvx * dt; az = this.spot.z + this.tvz * dt; rate = sp; }
      else { ax = s.target.x; az = s.target.z; rate = Math.max(40, sp * 1.5); }
    } else if (s.searching || (this.ever && this.lostFor > 1.5 && sp < 3)) {
      const r = 12 + 38 * Math.min(1, this.lostFor / 12);
      ax = s.tx + Math.cos(this.t * 0.8) * r; az = s.tz + Math.sin(this.t * 1.25) * r; rate = 24;
    }
    const dx = ax - this.spot.x, dz = az - this.spot.z, l = Math.hypot(dx, dz), m = Math.min(l, rate * dt);
    if (l > 1e-4) { this.spot.x += (dx / l) * m; this.spot.z += (dz / l) * m; }
    this.spot.y = s.ground;
  }
}
