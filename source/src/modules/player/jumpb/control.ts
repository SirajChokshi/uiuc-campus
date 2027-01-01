import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Character, Jumper, JumpState } from '../../characters/api.ts';
import { type Arc, FALL, OLD_AIR, OLD_APEX, arcAcross, arcAt, arcOver, clamp, dragOf, ease, gravityOf, impactOf, mix, oldHeight, timeToLand } from './arc.ts';
import { committed } from '../njump/commit.ts';
import { DRIFT, DRIFT_RATE, GAIN, HOLD_ON, promptWindup, SHED, steerMost, steerRate, TRIM_MOST } from '../agility/land-air.ts';
import type { Feel } from './feel.ts';
import { type Aim, type Probe, rescan, survey, topAt } from './reach.ts';

interface Body extends Probe { vel: V3; grounded: boolean; gravity: number | null; jump(speed: number): void }

const STEP_OFF = 0.55;

export interface Wish { x: number; z: number; speed: number }

export class Jumps {
  readonly state: JumpState = { phase: 'none', id: 0, fell: false, push: -1, t: 0, windup: 0, rise: 0, air: 0, apex: 0, vy: 0, left: 0, gap: 0, drop: 0, v0: 0, speed: 0, carry: 0, steer: 0 };
  arc: Arc | null = null;
  stretched = false;
  feel: Feel | null = null;
  private rescanned = false;
  private settle = 0;
  private spin = 0;
  private phase: JumpState['phase'] = 'none';
  private t = 0;
  private wait = 0;
  private y0 = 0;
  private crest = 0;
  private floor: number | null = null;
  private turned = 0;
  private trimmed = 0;
  private drag = { slow: 0, time: 0, hard: 0 };
  private since = 9;
  private boost = 0;
  private aim: Aim = { over: 0, at: 0, across: 0 };
  private ghost: V3 = { x: 0, y: 0, z: 0 };
  private poser: Jumper | null;
  private told = false;
  private surfaceHold = '';
  private heading = 0;
  private homing = false;
  private lifting = false;
  private scout = 0;
  private helping = false;
  private scouted = false;
  private over = 0;
  private below = 0;
  private airOff = 0;
  private floorLeft = 0;
  private astray = 0;

  constructor(c: Character) { this.poser = c.jumper?.() ?? null; }
  get poses() { return !!this.poser; }
  get winding() { return this.phase === 'windup'; }
  get flying() { return this.phase === 'air'; }

  reset() {
    this.phase = 'none'; this.t = 0; this.arc = null; this.since = 9; this.settle = this.spin = 0; this.stretched = this.homing = this.lifting = false;
    this.state.phase = 'none'; this.state.cut = true;
    if (this.told) this.poser?.show(this.state);
    this.told = false; this.state.cut = false;
  }

  release() {
    if (this.phase === 'none') return;
    this.phase = 'none'; this.arc = null; this.stretched = this.homing = this.lifting = false;
    this.state.phase = 'none';
    if (this.told) this.poser?.show(this.state);
    this.told = false;
  }

  handOver(top: number) {
    this.release();
    this.since = 9; this.settle = this.spin = this.airOff = this.scout = 0; this.floorLeft = top;
  }

  private enter(p: JumpState['phase']) { this.phase = p; this.t = 0; }

  press(b: Body, w: Wish, sp: number, yaw: number, surface: string, climbable: (dx: number, dz: number, d: number) => boolean) {
    const s = this.state, again = this.since < 0.12;
    const going = w.speed > 0;
    const dx = going ? w.x : -Math.sin(yaw), dz = going ? w.z : -Math.cos(yaw);
    const stride = sp > 0.9 ? this.poser?.choose(sp) ?? null : null;
    s.id++; s.fell = false; s.v0 = sp; s.steer = 0;
    s.push = sp > 0.9 ? stride?.push ?? 0 : -1;
    let windup = s.push < 0 ? (going ? 0.12 : 0.15) : promptWindup(stride?.windup ?? 0.1, sp);
    if (again) windup = Math.min(windup, s.push < 0 ? 0.1 : 0.07);
    this.surfaceHold = surface;
    this.turned = this.trimmed = this.over = 0;
    this.stretched = this.homing = this.lifting = this.helping = this.scouted = this.rescanned = false;

    let carry = sp;
    if (going) {
      const along = b.vel.x * w.x + b.vel.z * w.z;
      if (s.push < 0) carry = clamp(w.speed * 0.55, Math.min(w.speed, 1.5), 2.9);
      else if (along > sp * 0.5) carry = Math.max(sp, w.speed * mix(0.9, 0.8, ease(2, 7, w.speed)));
    }
    let arc = arcAt(Math.max(sp, carry * 0.8));
    if (s.push < 0 && going) arc = arcAt(1.2);

    const oldCarry = going ? Math.max(sp, Math.min(w.speed, Math.max(2.6, w.speed * 0.7)) + 0.8) : sp;
    if (b.grounded) {
      const reachSpeed = going ? oldCarry : 0.01;
      const a = survey(b, dx, dz, reachSpeed, arc.apex, Math.max(carry, 0.1) * arc.air, this.aim);
      const ahead = going ? Math.min(5, oldCarry * (OLD_AIR - 0.1) + 0.8) : 0;
      const climbs = going && climbable(dx, dz, ahead);
      if (this.feel && !climbs && a.over <= 0) this.rescanned = rescan(this.feel, b.feet, dx, dz, going ? Math.max(2.6, sp * 0.56) : 1.0, arc.apex, a);
      if (a.over > 0 && this.feel?.fixture?.(b.feet, dx, dz, a.at, a.over)) { a.over = 0; this.rescanned = false; }
      const over = going && a.over > 0 && a.at < (climbs ? Math.max(3, sp * 0.7) : Math.max(2.6, sp * 0.56));
      if (climbs && !over) {
        this.homing = true;
        carry = Math.max(carry, Math.min(w.speed + 0.5, Math.max(sp, oldCarry)));
      } else if (over || (!going && a.over > 0 && a.at < 1.0)) {
        if (going) {
          arc = arcOver(arc, a.over);
          this.stretched = true; this.over = a.over;
          if (sp > 1) windup = Math.min(windup, Math.max(0.05, (a.at - 0.45) / sp));
          carry = Math.max(carry, Math.min(Math.max(oldCarry, w.speed), (a.at + 0.3) / (arc.rise + 0.12)));
          if (climbs) carry = Math.max(carry, Math.min(w.speed + 0.5, Math.max(sp, oldCarry)));
        } else this.helping = true;
      } else if (a.across > 0 && going) {
        const pace = Math.max(carry, Math.min(w.speed, oldCarry));
        arc = arcAcross(arc, a.across / Math.max(pace, 1));
        carry = pace; this.stretched = true;
      }
    }
    this.arc = arc; this.boost = carry; this.heading = going ? yawFromDir(dx, dz) : yaw;
    s.windup = windup; s.rise = arc.rise; s.air = arc.air; s.apex = arc.apex;
    s.carry = w.speed; this.since = 9;
    if (!b.grounded) {
      s.windup = 0;
      return true;
    }
    this.wait = Math.round(windup * 60) / 60; s.windup = this.wait; this.enter('windup');
    this.t = 1 / 60;
    return false;
  }

  get rooted() { return this.phase === 'windup' && this.state.push < 0; }

  pace(want: number) {
    if (this.rooted) return 0;
    if (this.settle > 0 && this.astray > 0.8) want *= mix(1, 0.45, ease(0.8, 1.8, this.astray));
    if (this.since < this.drag.time && want > 0) {
      const k = Math.min(1, (this.drag.time - this.since) / (this.drag.time * 0.6));
      return want * (1 - this.drag.slow * k);
    }
    return want;
  }

  due(b: Body, dt: number) {
    if (this.phase !== 'windup') return false;
    this.t += dt;
    if (!b.grounded) return true;
    return this.t >= this.wait - dt * 0.5;
  }

  launch(b: Body, w: Wish) {
    const a = this.arc!, v = b.vel, sp = Math.hypot(v.x, v.z);
    if (w.speed > 0) {
      const along = v.x * w.x + v.z * w.z;
      const go = this.state.push < 0 ? this.boost : Math.max(this.boost, Math.min(sp, w.speed));
      if (sp < 2 || along > sp * 0.5) {
        const tx = w.x * go, tz = w.z * go, d = Math.hypot(tx - v.x, tz - v.z), k = d > 3.5 ? 3.5 / d : 1;
        v.x += (tx - v.x) * k; v.z += (tz - v.z) * k;
      }
    }
    this.y0 = this.crest = b.feet.y;
    b.jump(a.v0);
    this.state.v0 = this.state.speed = Math.hypot(v.x, v.z);
    this.rise(b);
    this.enter('air');
    this.below = 0;
    this.look(b);
    return this.surfaceHold;
  }

  private rise(b: Body) {
    const v = b.vel, sp = Math.hypot(v.x, v.z), up = b.feet.y - this.y0;
    if (this.over <= 0 || v.y <= 0.5 || sp < 0.01 || up > this.over - 0.3) return;
    const dx = v.x / sp, dz = v.z / sp;
    this.ghost.x = b.feet.x; this.ghost.y = this.y0; this.ghost.z = b.feet.z;
    const F = this.rescanned ? this.feel : null;
    const near = F ? (d: number) => F.face(b.feet.x, b.feet.y + 0.05, this.y0 + this.over, b.feet.z, dx, dz, d - 0.08) <= d
      : (d: number) => topAt(b, this.ghost, b.feet.x + dx * d, b.feet.z + dz * d) > up + 0.05;
    const go = near(0.42) ? -0.9 : near(0.6) ? 0.3 : sp;
    v.x = dx * go; v.z = dz * go;
  }

  gravity(b: Body, jumped: boolean) { return gravityOf(jumped ? this.arc : null, b.vel.y, this.y0 - b.feet.y); }

  fly(b: Body, w: Wish, dt: number) {
    const v = b.vel, sp = Math.hypot(v.x, v.z);
    let steer = 0;
    if (this.phase !== 'air') { this.trim(v, 1.2 * dt); return; }
    if (w.speed > 0 && this.arc && !this.homing && !this.stretched && !this.lifting && !this.scouted && (this.helping || (this.t < 0.25 && sp < 1))) {
      this.scouted = true; this.heading = yawFromDir(w.x, w.z);
      if (this.lifted(b, w)) { this.lifting = this.helping = true; this.over = OLD_APEX - 0.1; this.rescanned = false; }
      else if (this.feel && (this.rescanned = rescan(this.feel, this.ghost, w.x, w.z, 1.4, this.arc.apex, this.aim)) && !this.feel.fixture?.(this.ghost, w.x, w.z, this.aim.at, this.aim.over)) { this.lifting = this.helping = true; this.over = OLD_APEX - 0.1; }
    }
    if (this.homing || this.stretched || (this.lifting && this.arc)) {
      w = committed(w, this.heading, v, dt);
      if (w.speed > 0) {
        const pace = Math.max(w.speed * (this.homing ? 1 : 0.6), this.boost, this.lifting ? Math.min(w.speed, 3.2) : 0);
        const dx = w.x * pace - v.x, dz = w.z * pace - v.z, d = Math.hypot(dx, dz), r = (this.over > 0 && b.feet.y - this.y0 > 0.3 ? 30 : 14) * dt;
        if (d <= r) { v.x = w.x * pace; v.z = w.z * pace; } else { v.x += (dx / d) * r; v.z += (dz / d) * r; }
      } else this.trim(v, 2.5 * dt);
      if (this.lifting && this.arc && this.t < 0.4) {
        const lack = this.y0 + OLD_APEX - b.feet.y;
        if (lack > 0 && v.y > -1.5) v.y = Math.max(v.y, Math.sqrt(2 * this.arc.up * lack));
      }
      this.rise(b);
      this.state.steer = 0;
      return;
    }
    if (w.speed <= 0) {
      this.trim(v, (this.state.fell ? 1.2 : 1.4) * dt);
      this.state.steer = 0;
      return;
    }
    const wish = yawFromDir(w.x, w.z);
    if (this.state.fell && this.state.v0 < 2) {
      const top = Math.min(w.speed, 3), dx = w.x * top - v.x, dz = w.z * top - v.z, d = Math.hypot(dx, dz), r = Math.min(d, 8 * dt);
      if (d > 1e-4) { v.x += (dx / d) * r; v.z += (dz / d) * r; }
      return;
    }
    if (sp > 1.2 && (this.state.fell || this.state.v0 > 1.2)) {
      const course = yawFromDir(v.x, v.z), diff = wrapAngle(wish - course), v0 = this.state.v0;
      const room = Math.max(0, steerMost(v0) - Math.abs(this.turned)), rate = steerRate(v0) * dt;
      const m = Math.abs(diff) < 2 ? clamp(diff, -rate, rate) : 0, turn = clamp(m, -room, room);
      this.turned += turn;
      steer = clamp(diff / 0.8, -1, 1);
      const goal = Math.abs(diff) < 1.6 ? Math.min(w.speed, v0 + 1) : v0 * 0.5;
      const dv = this.trimmed < TRIM_MOST ? clamp(goal - sp, -SHED * dt, GAIN * dt) : 0;
      this.trimmed += Math.abs(dv);
      v.x = -Math.sin(course + turn) * (sp + dv); v.z = -Math.cos(course + turn) * (sp + dv);
    } else {
      const top = Math.min(w.speed, DRIFT), dx = w.x * top - v.x, dz = w.z * top - v.z, d = Math.hypot(dx, dz), r = DRIFT_RATE * dt;
      if (this.trimmed < 3 && d > 1e-4) { const k = Math.min(r, d); v.x += (dx / d) * k; v.z += (dz / d) * k; this.trimmed += k; }
    }
    this.state.steer = steer;
  }

  private lifted(b: Body, w: Wish) {
    this.ghost.x = b.feet.x; this.ghost.y = this.y0; this.ghost.z = b.feet.z;
    for (let d = 0.35; d < 1.6; d += 0.2) { const h = topAt(b, this.ghost, b.feet.x + w.x * d, b.feet.z + w.z * d); if (h > 0.42) return h > (this.arc?.apex ?? 0.5) - 0.08 && !this.feel?.fixture?.(this.ghost, w.x, w.z, d, h); }
    return false;
  }

  private trim(v: V3, r: number) { const sp = Math.hypot(v.x, v.z), k = sp > r ? (sp - r) / sp : 0; v.x *= k; v.z *= k; }

  face(yaw: number, b: Body, w: Wish, aim: number | null, dt: number): number | null {
    const v = b.vel, sp = Math.hypot(v.x, v.z);
    let goal: number, most: number;
    this.astray = w.speed > 0 ? Math.abs(wrapAngle(yawFromDir(w.x, w.z) - yaw)) : 0;
    if (this.phase === 'air') {
      if (sp > 1.4) {
        goal = yawFromDir(v.x, v.z);
        if (w.speed > 0) { const d = wrapAngle(yawFromDir(w.x, w.z) - goal); if (Math.abs(d) < 2.2) goal += clamp(d * 0.25, -0.35, 0.35); }
      } else goal = yaw;
      most = Math.abs(wrapAngle(goal - yaw)) > 0.6 ? 7 : 4;
      if (this.homing) most = 9;
    } else if (this.phase === 'windup' && this.state.push < 0) {
      if (w.speed <= 0) return yaw;
      goal = this.heading; most = this.t > this.wait * 0.4 ? 6 : 3;
    } else if (this.settle > 0 && aim !== null) {
      goal = aim;
      most = mix(16, 5.5, clamp((this.settle - 0.05) / 0.15, 0, 1));
    } else return null;
    const d = wrapAngle(goal - yaw), want = clamp(d * 10, -most, most);
    this.spin += clamp(want - this.spin, -80 * dt, 80 * dt);
    return wrapAngle(yaw + this.spin * dt);
  }

  private look(b: Body) {
    const f = b.feet, v = b.vel, a = this.state.fell ? null : this.arc, up = a?.up ?? FALL, down = gravityOf(a, -1, this.below);
    const top = f.y + 0.3;
    let g = b.floorAt(f.x, top, f.z, 40);
    let y = g ? g.y : null;
    const sp = Math.hypot(v.x, v.z);
    if (sp > 1) {
      const left = timeToLand(v.y, y === null ? 5 : f.y - y, up, down), d = Math.min(left, 1.2);
      const ahead = b.floorAt(f.x + v.x * d, top + 0.6, f.z + v.z * d, 40);
      if (ahead) y = ahead.y;
    }
    this.floor = y;
  }

  until(b: Body, gap: number) { return (this.phase === 'air' ? this.left(b) : null) ?? timeToLand(b.vel.y, gap, FALL, FALL); }
  left(b: Body) { return this.floor === null ? null : timeToLand(b.vel.y, b.feet.y - this.floor, this.arc?.up ?? FALL, gravityOf(this.arc, -1, this.below)); }

  after(b: Body, w: Wish, free: boolean, dt: number) {
    const s = this.state;
    this.since += dt;
    this.settle = Math.max(0, this.settle - dt);
    if (!free) { this.release(); return; }
    if (this.phase === 'windup') { s.speed = Math.hypot(b.vel.x, b.vel.z); return; }
    if (!b.grounded) {
      if (this.phase !== 'air') {
        this.airOff += dt;
        if (this.airOff > dt * 1.5 && (this.scout -= dt) > 0) return;
        this.scout = 0.05;
        const f = b.feet, v = b.vel;
        const g = b.floorAt(f.x + v.x * 0.15, f.y + 0.3, f.z + v.z * 0.15, 40);
        if (g && f.y - g.y < STEP_OFF && this.airOff < 0.22) return;
        s.id++; s.fell = true; s.windup = s.rise = s.apex = 0; s.steer = 0;
        s.v0 = Math.hypot(v.x, v.z);
        s.push = -1;
        this.arc = null; this.stretched = this.homing = this.lifting = this.helping = false;
        this.y0 = this.crest = Math.max(f.y, this.floorLeft);
        this.turned = this.trimmed = 0;
        this.enter('air');
        this.look(b);
        s.air = timeToLand(v.y, this.floor === null ? 10 : f.y - this.floor, FALL, FALL);
      }
      this.airOff = 0;
      this.t += dt;
      this.crest = Math.max(this.crest, b.feet.y);
      this.below = this.y0 - b.feet.y;
      if ((this.scout -= dt) <= 0) { this.scout = 0.05; this.look(b); }
      const left = this.left(b) ?? 3;
      s.vy = b.vel.y; s.left = left; s.gap = this.floor === null ? 30 : b.feet.y - this.floor;
      const top = this.crest + (b.vel.y > 0 && this.arc ? (b.vel.y * b.vel.y) / (2 * this.arc.up) : 0);
      s.drop = this.floor === null ? 30 : top - this.floor;
      s.speed = Math.hypot(b.vel.x, b.vel.z); s.carry = w.speed;
      return;
    }
    this.airOff = 0;
    this.floorLeft = b.feet.y;
    if (this.phase === 'air') {
      const drop = Math.max(0, this.crest - b.feet.y);
      s.drop = drop; s.left = s.gap = 0; s.carry = w.speed; s.speed = Math.hypot(b.vel.x, b.vel.z);
      this.drag = dragOf(drop); this.since = 0;
      if (this.drag.hard > 0 && w.speed > 0) { const k = 1 - this.drag.slow * 0.85; b.vel.x *= k; b.vel.z *= k; }
      this.settle = w.speed > 0 ? 0.5 : 0;
      this.arc = null; this.stretched = this.homing = this.lifting = this.helping = false;
      this.enter('land');
      return;
    }
    if (this.phase === 'land') {
      this.t += dt; s.speed = Math.hypot(b.vel.x, b.vel.z); s.carry = w.speed;
      if (this.t > 1.4) this.release();
    }
  }
  private under(want: number) {
    const s = this.state, sp = s.speed;
    const goes = want > 0 || (sp > 1 && !(s.push < 0 && !s.fell));
    if (!goes || (s.push < 0 && !s.fell && s.t < 0.12)) { s.under = 'idle'; s.underPace = undefined; }
    else {
      const named = Math.max(sp, want);
      s.underPace = clamp(want > 0 ? mix(sp, Math.max(sp, want), 0.3) : sp, 0.8, 12);
      s.under = named < 2.4 ? 'walk' : named < 5.8 ? 'run' : 'sprint';
    }
  }

  carrySpin(rate: number) { this.spin = clamp(rate, -9, 9); }
  get facingRate() { return this.spin; }

  touchDown(b: Body) {
    const f = b.feet, g = b.floorAt(f.x, f.y + 0.05, f.z, 0.12);
    if (g && g.ny > 0.95 && f.y - g.y > 0.003 && f.y - g.y < 0.06) f.y = g.y;
  }

  impact(drop: number) { return impactOf(drop, this.phase === 'air' && this.arc ? this.crest - this.y0 : 0); }

  get aimedFrom() { return this.phase === 'air' && this.homing ? this.y0 : null; }
  get leftFrom() { return this.phase === 'air' && this.arc ? this.y0 : null; }
  holds(air: number) { return this.leftFrom !== null && air < HOLD_ON && !this.homing && this.over <= 0 && (this.stretched || this.below > 0.05); }

  reachFrom(b: Body): V3 | null {
    if (this.phase !== 'air' || !this.arc) return null;
    const extra = this.y0 + oldHeight(this.t) - b.feet.y;
    if (extra < 0.15) return null;
    this.ghost.x = b.feet.x; this.ghost.y = b.feet.y + extra; this.ghost.z = b.feet.z;
    return this.ghost;
  }

  show(drawn: V3, lag: number) {
    if (!this.poser || this.phase === 'none') return;
    const s = this.state;
    s.phase = this.phase;
    s.t = this.t - lag;
    if (this.phase === 'air') {
      this.under(s.carry);
      Object.assign(this.view, s);
      this.view.left = s.left + lag;
      this.view.gap = this.floor === null ? 30 : Math.max(0, drawn.y - this.floor);
      this.poser.show(this.view);
    } else this.poser.show(s);
    this.told = true;
  }
  private view = { ...this.state };
}
