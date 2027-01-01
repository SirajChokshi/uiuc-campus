import { Quaternion, Vector3 } from 'three';
import { GROUP, groups, RAPIER, type Physics, type Tag } from '../../core/physics.ts';
import { Flight } from './handling/air.ts';
import { Contacts } from './handling/contact.ts';
import { Drift } from './handling/drift.ts';
import { tuneOf, type Tune } from './handling/profiles.ts';
import { neutralState } from './handling/state.ts';
import { asked, bite, Corner, ease, footing, lock, pull, scrub, shape } from './handling/steering.ts';
import { halfTrack, type Spec } from './specs.ts';
import { Knocked as Driver } from './bugdrive/shoved.ts';
import type { Upgrades } from './drive/feedback.ts';

export interface Controls {
  throttle: number;
  steer: number;
  brake: number;
  handbrake: boolean;
  boost: boolean;
  analog?: boolean;
}

export const idleControls = (): Controls => ({ throttle: 0, steer: 0, brake: 0, handbrake: false, boost: false });

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const approach = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

const WHEEL_GROUPS = groups(GROUP.vehicle, GROUP.ground | GROUP.static | GROUP.prop);
const BODY_GROUPS = groups(GROUP.vehicle, GROUP.all & ~GROUP.ped);
const CAR_FORCES = groups(GROUP.vehicle, GROUP.all & ~(GROUP.player | GROUP.ped));

const q = new Quaternion(), fwd = new Vector3(), up = new Vector3(), right = new Vector3(), vel = new Vector3(), av = new Vector3(), tmp = new Vector3();
const ZERO = { x: 0, y: 0, z: 0 }, UP = new Vector3(0, 1, 0);

function hull(s: Spec) {
  const hw = s.two ? 0.28 : s.w / 2 - 0.04, z0 = -s.l / 2, z1 = s.joint ?? s.l / 2, hl = (z1 - z0) / 2 - 0.03, mid = (z0 + z1) / 2;
  const y0 = s.two ? 0.3 : Math.max(0.32, s.r * 1.05), y1 = y0 + 0.28, y2 = s.two ? 1.2 : Math.min(s.h - 0.1, s.h > 2.3 ? s.h - 0.15 : s.h * 0.68);
  const c = Math.min(0.3, hl * 0.3), pts: number[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pts.push(sx * (hw - 0.1), y0, mid + sz * (hl - c * 1.6));
    pts.push(sx * hw, y1, mid + sz * (hl - c), sx * (hw - c), y1, mid + sz * hl);
    pts.push(sx * hw, y2, mid + sz * (hl - c), sx * (hw - c), y2, mid + sz * hl);
  }
  return { desc: RAPIER.ColliderDesc.convexHull(new Float32Array(pts))!, top: y2, low: y1 };
}

export function rearBox(s: Spec) {
  const z0 = (s.joint ?? 0) + 0.5, z1 = s.l / 2 - 0.1;
  return { z: (z0 + z1) / 2, half: (z1 - z0) / 2 };
}

export function createBody(p: Physics, s: Spec, pos: Vector3, rot: Quaternion, dynamic: boolean, tag: Tag) {
  const m = s.mass, w = s.two ? 1.2 : s.w, h = s.h, l = s.l;
  const com = s.two ? 0.4 : Math.min(0.9, s.r + 0.12);
  const desc = (dynamic ? RAPIER.RigidBodyDesc.dynamic() : RAPIER.RigidBodyDesc.kinematicPositionBased())
    .setTranslation(pos.x, pos.y, pos.z).setRotation(rot)
    .setAdditionalMassProperties(m, { x: 0, y: com, z: (s.axles[0] + s.axles[s.axles.length - 1]) / 2 },
      { x: (m / 12) * (h * h + l * l) * 1.1, y: (m / 12) * (w * w + l * l) * 1.15, z: (m / 12) * (w * w + h * h) * 2.2 }, { x: 0, y: 0, z: 0, w: 1 })
    .setAngularDamping(0.3).setCcdEnabled(true);
  const body = p.world.createRigidBody(desc);
  const add = (d: RAPIER.ColliderDesc) => p.tag(p.world.createCollider(d.setDensity(0).setFriction(0.25).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
    .setRestitution(0.1).setCollisionGroups(BODY_GROUPS)
    .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(m * 90), body), tag);
  const { desc: d, top, low } = hull(s);
  add(d);
  if (s.joint !== undefined) {
    const r = rearBox(s);
    add(RAPIER.ColliderDesc.cuboid(s.w / 2 - 0.1, (top - low - 0.1) / 2, r.half).setTranslation(0, (top + low + 0.1) / 2, r.z));
  }
  if (!s.two && s.h - top > 0.25) {
    const ch = (s.h - top) / 2;
    add(RAPIER.ColliderDesc.cuboid(s.w * 0.36, ch, s.l * 0.24).setTranslation(0, top + ch, s.seat[2] + 0.3));
  }
  if (!s.two) for (let i = 0; i < body.numColliders(); i++) body.collider(i).setSolverGroups(CAR_FORCES);
  body.recomputeMassPropertiesFromColliders();
  return body;
}

export class Chassis {
  readonly ctl: RAPIER.DynamicRayCastVehicleController;
  readonly body: RAPIER.RigidBody;
  readonly spec: Spec;
  private p: Physics;
  private rest: number;
  steer = 0;
  drift = 0;
  private slide = new Drift();
  slip = 0;
  grounded = 0;
  speed = 0;
  braking = false;
  reversing = false;
  power = 0;
  readonly preVel = new Vector3();
  private sinceCrash = 9;
  private air = 0;
  private reverseHold = 0;
  private input = 0;
  private pedal = 0;
  load = 0;
  strain = 0;
  launch = 0;
  bump = 0;
  bumpFront = 0;
  bumpSide = 0;
  private lastLen = [0, 0, 0, 0];
  private squeeze = [0, 0, 0, 0];
  private settle = 0.4;
  private recent = 0;
  private onGas = false;
  water = 0;
  dead = false;
  readonly state = neutralState();
  landed = 0;
  readonly tune: Tune;
  readonly touch: Contacts | null = null;
  private flight: Flight | null = null;
  private corner = new Corner();
  private driver = false;
  private flying = false;
  private handed = 0;
  private lift = 0;
  private after = (dt: number) => { this.touch!.settle(dt, this.driver, this.grounded >= 2); };
  arcade: Driver | null = null;
  upgrades: Upgrades | null = null;

  constructor(p: Physics, s: Spec, body: RAPIER.RigidBody) {
    this.p = p; this.spec = s; this.body = body;
    const c = (this.ctl = p.world.createVehicleController(body));
    c.indexUpAxis = 1; c.setIndexForwardAxis = 2;
    this.tune = tuneOf(s);
    if (!s.two) { this.touch = new Contacts(p, body, this.preVel); this.flight = new Flight(p); p.afterStep.add(this.after); }
    const stiff = s.two ? 34 : this.tune.spring, sag = 9.81 / (4 * stiff);
    this.rest = (s.two ? 0.16 : 0.22) + sag;
    const r = Math.max(s.r, 0.25), x = s.two ? 0.45 : halfTrack(s);
    const zs = [s.axles[0], s.axles[s.axles.length - 1]];
    for (const z of zs) for (const sx of [-1, 1]) {
      c.addWheel({ x: sx * x, y: r + this.rest - sag, z }, { x: 0, y: -1, z: 0 }, { x: 1, y: 0, z: 0 }, this.rest, r);
      const i = c.numWheels() - 1;
      c.setWheelSuspensionStiffness(i, stiff);
      c.setWheelSuspensionCompression(i, 3.2);
      c.setWheelSuspensionRelaxation(i, 4.2);
      c.setWheelMaxSuspensionTravel(i, s.two ? 0.25 : 0.35);
      c.setWheelMaxSuspensionForce(i, s.mass * 40);
    }
  }

  knock(hit: number, front: number, side: number) {
    this.recent = 0.4;
    if (hit <= this.bump) return;
    this.bump = Math.min(1, hit); this.bumpFront = clamp(front * 10, -1, 1); this.bumpSide = clamp(side * 10, -1, 1);
  }

  crashed() { this.sinceCrash = 0; this.handed = 0; this.drift = 0; this.slide.reset(); this.arcade?.crashed(); }

  dispose() { this.touch?.dispose(); this.p.afterStep.delete(this.after); this.p.world.removeVehicleController(this.ctl); }

  step(dt: number, k: Controls, surface: number, health: number, assist: boolean) {
    if (this.touch && this.runArcade(dt, k, surface, health, assist)) return;
    const { body: b, spec: s, ctl: c } = this, m = s.mass;
    this.sinceCrash += dt;
    if (b.isSleeping()) {
      if (!k.throttle && !k.steer) { this.speed = this.slip = this.strain = this.launch = this.load = 0; this.preVel.set(0, 0, 0); this.braking = k.brake > 0.05; return; }
      b.wakeUp();
    }
    q.copy(b.rotation());
    fwd.set(0, 0, -1).applyQuaternion(q); up.set(0, 1, 0).applyQuaternion(q); right.set(1, 0, 0).applyQuaternion(q);
    vel.copy(b.linvel()); av.copy(b.angvel());
    const v = (this.speed = vel.dot(fwd)), lat = vel.dot(right), sp = Math.abs(v);
    const wb = s.axles[s.axles.length - 1] - s.axles[0];
    const yawRate = av.dot(up);

    let n = 0, hit = 0, hf = 0, hs = 0;
    this.settle -= dt;
    for (let i = 0; i < 4; i++) {
      const len = c.wheelSuspensionLength(i) ?? this.rest, squeeze = (this.squeeze[i] = Math.max(0, this.squeeze[i] * (1 - dt * 8) + this.lastLen[i] - len));
      this.lastLen[i] = len;
      if (c.wheelIsInContact(i)) n++;
      hit = Math.max(hit, squeeze); hf += (i < 2 ? 1 : -1) * squeeze; hs += (i % 2 ? 1 : -1) * squeeze;
    }
    const F = this.flight, u = this.tune, D = this.slide;
    if (n > 0) F?.land(this.air);
    if (n > 0 && this.air > 0.25 && vel.y < -1.5) this.knock(-vel.y / 7, 0, 0);
    else if (hit > 0.05 && this.settle <= 0 && sp > 2) {
      this.knock((0.2 + (hit - 0.05) * 8) * Math.min(1, 0.4 + sp / 10), hf, hs);
      this.squeeze.fill(0);
    }
    const H = this.state, fall = -vel.y;
    H.sinceLanding += dt;
    if (this.air > 0.6 && n > 0) this.sinceCrash = Math.max(this.sinceCrash, 1.2);
    if (n > 0 && this.air > 0.2) { H.landing = Math.max(0, fall); H.sinceLanding = 0; this.landed = this.air; }
    this.grounded = n;
    this.air = n ? 0 : this.air + dt;

    let drive = 0, brake = clamp(k.brake, 0, 1);
    const t = clamp(k.throttle, -1, 1);
    if (t > 0.01) { if (v < -1.5) brake = Math.max(brake, t); else drive = t; this.reverseHold = 0; }
    else if (t < -0.01) {
      if (v > 1.2) { brake = Math.max(brake, -t); this.reverseHold = assist ? 0.25 : 0; }
      else if (this.reverseHold > 0) { this.reverseHold -= dt; brake = 1; }
      else drive = t;
    } else this.reverseHold = 0;
    if (this.dead) { drive = 0; brake = Math.max(brake, Math.abs(t)); }
    this.reversing = drive < 0 || (v < -0.8 && t <= 0);

    const top = s.top * (k.boost ? 1.25 : 1) * (0.6 + 0.4 * health);
    const car = assist && !s.two, gas = drive > 0.8;
    this.driver = car;
    if (car && gas && !this.onGas && !this.water && sp < 3 && u.thrust > 0 && (u.burnout || k.boost || surface < 0.85)) this.launch = 1;
    this.onGas = gas;
    this.launch = gas && v < 9 && !this.water ? Math.max(0, this.launch - dt * 1.6) : 0;
    let a = 0;
    if (drive > 0) {
      const f = clamp(v / top, 0, 1.2);
      a = f >= 1 ? 0 : drive * s.accel * (k.boost ? 1.6 : 1) * (0.5 + 0.5 * health) * Math.pow(1 - f * f, 0.8) * (0.75 + 0.25 * surface) * (car ? pull(u, f) : 1);
    } else if (drive < 0) {
      const f = clamp(-v / (s.two ? 2.5 : Math.min(11, s.top * 0.5)), 0, 1);
      a = drive * s.accel * 0.65 * (1 - f * f);
    }
    this.power = approach(this.power, drive, dt * (assist ? 5 * (car ? u.response * (drive === 0 ? 1.6 : 1) : 1) : 8));
    if (drive !== 0 && assist) a *= Math.min(1, Math.abs(this.power) + 0.2);
    const ford = Math.min(s.top, 7) * (1 - 0.75 * this.water * this.water);
    if (this.water > 0) a *= clamp(1.5 - sp / ford, 0, 1);

    const slipAngle = v <= 3 ? 0 : Math.atan2(vel.z * fwd.x - vel.x * fwd.z, vel.x * fwd.x + vel.z * fwd.z);
    if (car && !D.dir) D.from(yawRate);
    if (car && !this.water) D.update(dt, k, u, drive, v, slipAngle, n >= 2);
    else if (D.dir) D.reset();
    this.drift = D.amount;
    const sliding = D.pulling;
    if (k.handbrake) { brake = Math.max(brake, sliding ? 0.15 : 0.8); if (!sliding) a = 0; }
    this.braking = brake > 0.05;
    this.pedal = car ? approach(this.pedal, brake, dt * (brake > this.pedal ? 10 : 14)) : brake;

    this.lift = Math.max(this.lift - dt * 1.5, drive <= 0 && sp > 8 ? clamp(this.load / 4, 0, 1) : 0, 0);
    this.load += (clamp(a - this.pedal * s.brake * Math.sign(v), -15, 15) * Math.min(1, sp / 4) - this.load) * Math.min(1, dt * 6);
    const road = F ? footing(u, surface) : surface;
    const shift = car && v > 0 && !this.drift ? clamp(-this.load / 10, -1, 1) : 0;

    const g = 9.81 * s.grip * road * (car && v > 0 ? bite(u, this.load, this.lift) : 1);
    const steerIn = clamp(k.steer, -1, 1);
    const limit = car ? lock(s, wb, v, g) + this.drift * 0.3 : Math.min(s.steer, Math.atan((wb * g * 1.05) / Math.max(1, v * v)) + 0.02);
    if (car) this.input = ease(this.input, steerIn, dt, sp, u, this.drift > 0.05);
    else if (assist) {
      const back = Math.abs(steerIn) < Math.abs(this.input) || steerIn * this.input < 0;
      this.input = approach(this.input, steerIn, (back ? 11 : 8 / 0.9) * dt);
    } else this.input = steerIn;
    let target = (car ? shape(this.input) : this.input) * limit;
    if (this.drift > 0.05 && v > 5) target = clamp(target * (1 - 0.5 * this.drift) - slipAngle * 0.9 * this.drift, -s.steer, s.steer);
    const rate = (car ? Math.max(3.4, wb * 1.1) * (0.6 + 0.4 * u.agile) : assist ? 3.2 : 4) * (Math.abs(target) < Math.abs(this.steer) || target * this.steer < 0 ? 1.6 : 1);
    this.steer = approach(this.steer, target, rate * dt);

    const grip = s.grip * road;
    const coast = drive === 0 && brake === 0 ? (sp < 1.5 ? 4 : car ? 0.9 + sp * 0.02 : 0.7 + sp * 0.012) : 0;
    const feel = car ? (0.6 + 0.5 * Math.min(1, sp / 6)) * (1 - 0.1 * Math.abs(this.input)) : 1;
    const decel = this.pedal * s.brake * feel * (0.2 + 0.8 * surface) + coast;
    const settled = Math.min(1, this.sinceCrash / 1.2);
    const ask = car ? asked(this.input * limit, wb, v, g) : 0;
    const glide = car && n >= 2 ? this.touch!.carrying(fwd, vel, ask) : 0;
    if (glide > 0 && D.dir) { D.reset(); this.drift = 0; }
    const slides = car && this.drift > 0.01 && v > 3 && n >= 2;
    const own = car && n >= 2 && (slides || glide > 0 || ((n >= 3 || this.recent > 0) && s.joint === undefined && this.corner.owns(v, Math.max(settled, this.handed))));
    const force = (a * m) / 4, imp = ((decel * m) / 4) * dt;
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      c.setWheelSteering(i, front && !own ? this.steer : 0);
      c.setWheelEngineForce(i, slides ? 0 : force);
      c.setWheelBrake(i, imp * (front ? 1.15 : 0.85));
      c.setWheelFrictionSlip(i, (2.2 * grip + 0.6) * (front ? 1 + 0.1 * Math.max(0, shift) : 1.08 - 0.06 * Math.max(0, shift)));
      c.setWheelSideFrictionStiffness(i, own ? 0 : 1);
    }
    F?.mark(av);
    const preY = vel.y;
    c.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, WHEEL_GROUPS);

    const C = this.corner, px = vel.x, pz = vel.z, p0 = Math.hypot(px, pz);
    vel.copy(b.linvel()); av.copy(b.angvel());
    if (F && n >= 2 && this.sinceCrash > 0.3 && this.settle <= 0) { F.survey(c, vel); F.absorb(vel, av, up, preY); }
    let ang = 0;
    if (own && p0 > 1) {
      const pace = (vel.x * px + vel.z * pz) / (p0 * p0);
      vel.x = px * pace; vel.z = pz * pace;
      av.addScaledVector(up, yawRate - av.dot(up));
    }
    this.slip = n ? Math.abs(vel.dot(right) + yawRate * s.axles[1]) : 0;

    if (this.water > 0) {
      const d = this.water, hs = Math.hypot(vel.x, vel.z);
      if (hs > ford) {
        const k = Math.max(ford, hs - (6 + 6 * d + (hs - ford) * 0.5 + (0.01 + 0.03 * d) * hs * hs) * dt) / hs;
        vel.x *= k; vel.z *= k;
      }
    }

    if (n >= 2) {
      const cur = av.dot(up), hs = Math.hypot(vel.x, vel.z);
      let want = (v * Math.tan(this.steer)) / wb;
      const cap = car ? Math.max(0.4, (g * 1.25) / Math.max(4, sp)) : Math.max(0.5, (g * 1.1) / Math.max(4, sp));
      want = clamp(want, -cap, cap);
      this.strain = sp > 6 ? Math.abs(cur * sp) / g : 0;
      let turn = (want - cur) * Math.min(1, (assist ? 5 : 3.5) * settled * dt);
      this.handed = Math.max(0, this.handed - dt * 0.5);
      if (glide > 0) {
        this.touch!.carry(vel, ask, glide, dt);
        turn = (this.touch!.align(fwd, vel, ask) - cur) * Math.min(1, 14 * dt * glide);
        this.handed = 1; C.sync(0);
      } else if (slides) {
        D.steer(dt, s, u, drive, hs, slipAngle, g, top, k.boost, asked(this.input * lock(s, wb, v, g), wb, hs, g), n === 2 ? 0.5 : 1);
        ang = D.bend * dt;
        turn = (D.yaw - cur) * Math.min(1, 14 * dt);
        const push = D.push * dt;
        vel.x += (vel.x / hs) * push; vel.z += (vel.z / hs) * push;
        C.sync(D.bend);
      } else if (own && hs > 1) {
        C.step(dt, u, asked(this.steer, wb, hs, g), hs, g, slipAngle, this.load, this.lift, road);
        ang = C.bend * dt;
        turn = (C.yaw - cur) * Math.min(1, 30 * dt);
        this.strain = (Math.abs(C.rate * sp) / g) * 0.87;
        const loss = (scrub(this.strain) * dt) / hs;
        vel.x -= vel.x * loss; vel.z -= vel.z * loss;
      } else C.sync(clamp(cur, -cap, cap));
      if (ang) {
        const cs = Math.cos(ang), sn = Math.sin(ang), vx = vel.x, vz = vel.z;
        vel.x = vx * cs + vz * sn; vel.z = vz * cs - vx * sn;
      }
      if (sp > 0.5 || this.drift > 0) av.addScaledVector(up, turn);
      vel.y -= Math.min(4, sp * sp * 0.0015) * (F ? u.aero : 1) * dt;
    } else { this.strain = 0; C.sync(0); }
    const grade = Math.max(0, fwd.y * v + right.y * lat, F && n ? F.climb : 0);
    if (this.recent > 0) {
      this.recent -= dt;
      if (F && this.sinceCrash > 1) {
        const excess = vel.y - grade - 0.6;
        if (excess > 0) vel.y -= excess * Math.min(1, dt * 12);
        av.addScaledVector(fwd, -av.dot(fwd) * Math.min(1, dt * 8));
      }
    }
    tmp.crossVectors(up, UP);
    const tilt = tmp.length();
    if (F) {
      const fresh = this.sinceCrash > 0.4;
      const flying = n === 0 && (this.air > 0.08 || up.y < 0.9);
      if (flying) F.fly(dt, !this.flying, b.translation(), vel, av, up, fwd, right, k, u, car, fresh);
      else {
        F.settle(dt, vel, av, up, grade);
        if (n === 0 || tilt > 0.3) F.straighten(dt, av, up, this.sinceCrash > 0.6 ? (n < 4 || car ? 1 : 0.6) : 0.4);
        if (n >= 3 && tilt <= 0.3) { const y = av.dot(up); av.addScaledVector(up, -y).multiplyScalar(1 - Math.min(1, dt * 3)).addScaledVector(up, y); }
      }
      this.flying = flying;
    } else {
      const y = av.y;
      av.x += (tmp.x * 14 - av.x) * Math.min(1, dt * 10);
      av.z += (tmp.z * 14 - av.z) * Math.min(1, dt * 10);
      av.y = y;
    }
    H.airborne = this.air > 0.15; H.airTime = this.air;
    H.drift = this.drift; H.driftAngle = slipAngle; H.driftTime = this.drift > 0.3 ? H.driftTime + dt : 0;
    H.accel = this.load; H.lateral += (clamp((own ? (ang * Math.hypot(vel.x, vel.z)) / dt : yawRate * v), -40, 40) - H.lateral) * Math.min(1, dt * 8);
    H.load = this.strain; H.wheelspin = this.launch;
    H.boosting = k.boost && drive > 0.5; H.handbrake = k.handbrake; H.scrape = this.touch?.scrape ?? 0;
    b.setLinvel(vel, false);
    b.setAngvel(av, false);
    this.preVel.copy(vel);
    this.touch?.preSpin.copy(av);
  }

  private runArcade(dt: number, k: Controls, surface: number, health: number, on: boolean) {
    let A = this.arcade;
    if (on) { A ??= this.arcade = new Driver(this.p, this); this.driver = true; A.step(dt, k, surface, health); this.touch!.guard(dt, this.grounded >= 2); return true; }
    if (A?.active) { this.touch!.guard(dt, false); A.active = false; A.reset(); this.drift = 0; this.air = 0; this.lastLen.fill(this.rest); }
    return false;
  }

  stop() { this.arcade?.reset(); Object.assign(this.state, neutralState()); this.landed = 0; this.slide.reset(); this.flight?.reset(); this.touch?.reset(); this.corner.sync(0); this.handed = this.lift = 0; this.body.setLinvel(ZERO, true); this.body.setAngvel(ZERO, true); this.preVel.set(0, 0, 0); this.speed = 0; this.drift = this.steer = this.input = this.load = this.bump = this.recent = this.air = 0; this.settle = 0.2; this.squeeze.fill(0); }
}
