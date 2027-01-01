import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Chase, Drive } from '../camrig/chase.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';

const INTO = 0.24;
const AHEAD = 0.06;
const BACK = 0.55, CLOSE = 0.3;
const OPEN = 2.4, BOOST = 3;
const RUSH = 4.5, NEAR = 0.09, LOW = 0.04;
const FROM = 13, FULL = 42;
const TICK = 1 / 60;

const past = (a: number, dead: number) => Math.sign(a) * Math.max(0, Math.abs(a) - dead);
const tanHalf = (deg: number) => Math.tan((deg * Math.PI) / 360);

export class Lively {
  on = false;
  reach = 0; pitch = 0; fov = 0;
  into = 0; nod = 0;

  private of: Vehicle | null = null;
  private was = 0; private way = 0; private since = 0;
  private surge = 0; private even = 0; private chop = 0; private pedal = 0; private turn = 0; private bent = 0; private head = 0;
  private calm = 0; private hush = 0; private held = 0;
  private give = new Spring(); private open = new Spring(); private boost = new Spring();
  private rush = new Spring(); private look = new Spring(); private room = new Spring(); private yieldTo = new Spring();
  private q = new THREE.Quaternion();

  constructor(ctx: Ctx) {
    ctx.events.on('vehicle:crash', (e) => {
      if (this.on && this.of && (e.vehicle === this.of || e.other === this.of) && (e.force || 5) > 3) this.calm = 1;
    });
  }

  update(dt: number, v: Vehicle, d: Drive, chase: Chase, aside: number, free: number, snap: boolean) {
    this.on = chase.calmView;
    if (!this.on) { this.reach = this.pitch = this.fov = this.into = this.nod = 0; return 0; }
    const f = chase.frame, ground = Math.hypot(d.vx, d.vz), way = ground > 2 ? yawFromDir(d.vx, d.vz) : d.yaw;
    const heavy = ramp(5.5, 11, d.length), k = lerp(1, 0.55, heavy);
    const top = v.topSpeed || f.full;
    const pace = ramp(FROM, clamp(top * 0.9, 28, FULL + 8), d.speed);
    if (snap || v !== this.of) {
      this.of = v; this.was = d.speed; this.way = way; this.head = chase.heading;
      this.since = this.surge = this.even = this.chop = this.pedal = this.turn = this.bent = this.calm = this.hush = this.held = this.into = 0;
      for (const s of [this.give, this.open, this.boost, this.look]) s.set(0);
      this.rush.set(pace); this.room.set(1); this.yieldTo.set(0);
    }
    const lag = wrapAngle(d.yaw - chase.heading);
    const ahead = chase.reversing ? 0 : 1 - ramp(0.45, 1, Math.abs(lag));

    this.since += dt;
    if (this.since > TICK * 0.75 && (d.speed !== this.was || way !== this.way || this.since > TICK * 1.5)) {
      const acc = (d.speed - this.was) / this.since, r = ground > 2 && d.speed > 0 ? wrapAngle(way - this.way) / this.since : 0;
      if (Math.abs(acc) > 30) this.calm = Math.max(this.calm, 0.8);
      if (this.calm <= 0) { const a = clamp(acc, -14, 11); this.surge += (a - this.surge) * damp(6, this.since); this.even += (a - this.even) * damp(1.8, this.since); }
      this.turn += (clamp(r, -2.5, 2.5) - this.turn) * damp(10, this.since);
      this.was = d.speed; this.way = way; this.since = 0;
    }
    if (this.calm > 0) { this.calm -= dt; this.surge *= 1 - damp(5, dt); this.even *= 1 - damp(5, dt); }

    const slip = ground > 5 && d.speed > 2 ? Math.abs(wrapAngle(d.yaw - way)) : 0;
    const sliding = Math.max(chase.slide, d.drift ?? 0, ramp(0.14, 0.28, slip) * ramp(5, 10, ground), v.handling?.handbrake && ground > 6 ? 0.6 : 0);
    this.hush = Math.max(sliding, this.hush - dt);
    const grip = 1 - ramp(0.1, 0.5, this.hush);

    const gas = v.throttle === undefined ? 1 : ramp(0, 0.5, v.throttle);
    const stop = v.braking === undefined && v.throttle === undefined ? 1 : d.backing || v.braking || (v.throttle ?? 0) < -0.05 ? 1 : 0;
    this.held = Math.max(gas, this.held - dt * 2.5);
    const pedal = v.throttle ?? 1;
    if (pedal < this.pedal - 0.3) this.chop = Math.min(1.5, this.chop + 0.6);
    if (Math.abs(pedal - this.pedal) > 0.3) this.pedal = pedal;
    this.chop = Math.max(0, this.chop - dt * 0.4);
    const gain = lerp(this.surge, this.even, ramp(0.3, 1, this.chop));
    const down = (1 - chase.air) * ahead;
    const full = lerp(5.5, 3.2, ramp(10, 35, d.speed));
    const pull = Math.tanh(past(Math.max(0, gain), 1.2) / full) * this.held * ramp(0, 1, d.speed) * down;
    const brake = Math.tanh(past(Math.max(0, -this.surge), 3) / 6) * stop * ramp(0.5, 6, d.speed) * down * grip;
    const want = pull * BACK - brake * CLOSE;
    const out = Math.abs(want) > Math.abs(this.give.x) || want * this.give.x < 0;
    const give = this.give.to(want, this.calm > 0 ? 1 : out ? 0.22 : 0.6, dt);

    const boost = this.boost.to(d.boosting && d.speed > 2 ? ahead : 0, d.boosting ? 0.25 : 0.7, dt);

    const rush = this.rush.to(pace, pace > this.rush.x ? 0.7 : brake > 0.05 ? 0.45 : 1.1, dt, this.calm > 0 ? 0.25 : 0.8);
    const owed = Math.max(0, chase.pace - Math.pow(clamp(d.speed / (d.full || f.full), 0, 1), 0.8)) * f.rush;
    const wide = pull * OPEN * lerp(1, 0.5, Math.max(rush, boost)) - Math.min(2, owed * 0.6) * Math.max(brake, this.open.x < 0 && this.calm <= 0 && owed > 0.05 ? 0.8 : 0);
    const open = this.open.to(wide, this.calm > 0 ? 1 : 0.35, dt, 5);

    this.bent = this.turn * this.bent < 0 && Math.abs(this.turn) > 0.15 ? 0 : this.bent * (1 - damp(0.8, dt)) + this.turn * dt;

    const same = lag * this.turn > 0 ? 1 : 0, size = Math.abs(lag);
    const aim = (lag * 0.8 + this.turn * AHEAD) * same;
    const into = INTO * Math.tanh(past(aim, 0.03) / INTO) * ramp(0.03, 0.14, Math.abs(this.bent)) * ramp(2.5, 6, d.speed) * ahead * grip * (1 - ramp(0.1, 0.6, Math.abs(aside)));
    const goal = size > 1e-3 ? clamp((into * k * free) / lag, 0, 0.95) : 0, growing = goal > this.look.x;
    const swing = dt > 0 ? (wrapAngle(chase.heading - this.head) / dt) * Math.sign(lag) : 0;
    this.head = chase.heading;
    const share = this.look.to(goal, growing ? 0.16 : grip < 0.9 ? 0.5 : 0.25, dt, growing ? clamp(1.25 - swing, 0.2, 0.45) / Math.max(0.1, size) : Infinity);
    const most = (grip < 0.9 || ahead < 1 ? 0.4 : 1.2) * dt;
    this.into += clamp(clamp(share * lag, -INTO, INTO) - this.into, -most, most);

    const zoom = chase.dist / (f.base + f.perLength * d.length + f.perHeight * d.height);
    const scale = clamp(zoom, 0.8, 1.4) * lerp(1, 1.4, heavy);
    const fast = rush * (1 - 0.5 * this.yieldTo.to(1 - grip, 0.5, dt));
    this.fov = (fast * RUSH + open + boost * BOOST * lerp(1, 0.6, rush)) * k * free;
    const keep = 1 - tanHalf(chase.fov) / tanHalf(chase.fov + fast * RUSH * k);
    this.reach = ((give + boost * 0.2) * k * scale - Math.min(NEAR, keep) * chase.dist) * free;
    this.pitch = -LOW * fast * k * free;
    this.nod = this.pitch * 0.45 + 0.012 * clamp(give / BACK, -1, 1) * k * free;
    return this.pitch;
  }

  apply(cam: THREE.Camera, room: number, dt: number) {
    if (!this.on) return;
    const r = this.room.to(room, 0.3, dt);
    if (this.into) cam.quaternion.premultiply(this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.into * r));
    if (this.nod) cam.rotateX(this.nod * r);
  }
}
