import { Quaternion, Vector3 } from 'three';
import { crooked } from '../wreck/bikeride/hook.ts';
import { GROUP, type Physics, type RAPIER, type Tag } from '../../../core/physics.ts';
import { scraped, standing } from '../nride/scrape.ts';
import { Chassis, idleControls, type Controls } from '../chassis.ts';
import { AirSteer } from './ridefeel/air.ts';
import { Footing } from '../nride/footing.ts';
import type { Spec } from '../specs.ts';
import { approach, cadence, clamp, coastDecel, driveAccel, maxYaw, smooth, squareLimit } from './model.ts';
import { roughness, type Profile } from './profile.ts';
import { Beached } from '../nride/beached.ts';
import { beforeOthers, Brush } from './ridefeel/brush.ts';
import { Slide } from './ridefeel/slide.ts';
import { scrub, Steering } from './ridefeel/steer.ts';

const q = new Quaternion(), fwd = new Vector3(), right = new Vector3(), vel = new Vector3(), av = new Vector3(), pa = new Vector3(), pb = new Vector3();
const G = 9.81;
const SNAP = 1.35;

export type Knock = (c: RideChassis, dx: number, dz: number, wasX: number, wasZ: number) => void;

const follow = (v: number, to: number, rate: number, dt: number) => v + (to - v) * Math.min(1, rate * dt);

export class RideChassis extends Chassis {
  profile: Profile | null = null;
  readonly ask = { skid: false, hop: 0, holdHop: false, effort: 0, guide: 0, slow: 0, shove: 0, surface: '', down: false, held: false, draft: 0, lying: false, analog: false };
  sprinting = false;
  skid = 0;
  angle = 0;
  yawRate = 0;
  readonly lean = new Steering();
  asked = 0;
  revs = 0; crank = 0;
  aloft = 0;
  hopping = false;
  hops = 0; landings = 0;
  touchdown = 0;
  shock = 0;
  struck: Tag | null = null;
  square = false;
  readonly hitVel = new Vector3();
  rough = 0;
  onKnock: Knock | null = null;

  private phys: Physics;
  private base = idleControls();
  private swing = new Slide();
  private way = 1;
  private cool = 0;
  private airSteer = new AirSteer();
  private liftT = 0;
  private fallV = 0;
  private since = 9;
  private revHold = 0;
  private beached: Beached | null = null;
  private stalled = 0;
  private wb: number;
  private footing: Footing | null = null;
  private live = false;
  private grade = 0;
  private struckNow: Tag | null | undefined;
  private fresh = true;
  private jolted = false;
  private forgiven: Brush | null = null;
  private unhook: (() => void) | null = null;
  private scoutT = 0;
  private forward = NaN;

  constructor(p: Physics, s: Spec, body: RAPIER.RigidBody) {
    super(p, s, body);
    this.phys = p;
    this.wb = s.axles[s.axles.length - 1] - s.axles[0];
  }

  get brush() {
    if (!this.forgiven) {
      const B = (this.forgiven = new Brush(this.phys, this.body, this.preVel, this.spec.l));
      this.unhook = beforeOthers(this.phys, (dt) => B.settle(dt));
    }
    return this.forgiven;
  }

  override dispose() { this.unhook?.(); this.unhook = null; super.dispose(); }

  override crashed() {
    super.crashed(); this.jolted = true;
    if (!this.live) this.since = 0;
  }

  get owner() { return this.body.isValid() ? this.phys.tagOf(this.body.collider(0))?.ref : undefined; }

  override stop() { super.stop(); this.clear(); this.moved = true; this.jolted = false; }
  moved = false;

  private clear() {
    this.lean.set(); this.swing.reset(); this.way = 1; this.forgiven?.reset(); this.asked = 0;
    this.skid = this.angle = this.yawRate = this.aloft = this.liftT = this.shock = this.revHold = this.stalled = this.ask.hop = this.ask.shove = this.revs = 0;
    this.hopping = this.live = this.sprinting = false; this.since = 9; this.struck = null; this.square = false;
  }

  private gather = (o: RAPIER.Collider) => {
    if (!((o.collisionGroups() >>> 16) & (GROUP.all & ~(GROUP.ground | GROUP.sensor)))) return;
    const t = this.phys.tagOf(o) ?? null;
    if (this.struckNow === undefined || t?.kind === 'vehicle') this.struckNow = t;
  };

  override step(dt: number, k: Controls, surface: number, health: number, assist: boolean) {
    const P = this.profile;
    if (!assist || !P || this.dead || this.water > 0.05) {
      if (this.live) { this.clear(); this.drift = 0; }
      if (!assist && this.onKnock && this.water <= 0.05) this.adrift(dt, this.onKnock);
      this.footing?.reset();
      super.step(dt, k, surface, health, assist);
      return;
    }
    const b = this.body, A = this.ask, c = this.ctl;
    if (b.isSleeping()) b.wakeUp();
    q.copy(b.rotation());
    fwd.set(0, 0, -1).applyQuaternion(q).setY(0).normalize();
    right.set(-fwd.z, 0, fwd.x);
    vel.copy(b.linvel()); av.copy(b.angvel());

    this.fresh = this.jolted = false;
    this.since += dt;
    this.shock = Math.max(0, this.shock - dt * 9);
    const lost = this.live ? Math.hypot(vel.x - this.preVel.x, vel.z - this.preVel.z) : 0;
    const pinned = this.live && vel.x === 0 && vel.z === 0;
    if (lost > 0.3) {
      this.struckNow = undefined;
      this.phys.world.contactPairsWith(b.collider(0), this.gather);
      if (this.struckNow !== undefined) {
        const other = (this.struckNow as Tag | null)?.kind === 'vehicle';
        const was = Math.hypot(this.preVel.x, this.preVel.z), blow = other ? lost : Math.max(0, was - (was > 0 ? (vel.x * this.preVel.x + vel.z * this.preVel.z) / was : 0));
        if (this.forgiven?.spared && !other) this.struck = this.struckNow;
        else if (blow > 0.3 || other) {
          if (this.shock < 1) { this.hitVel.copy(this.preVel); this.square = false; }
          const came = Math.hypot(this.hitVel.x, this.hitVel.z);
          this.shock = other ? this.shock + blow : Math.min(this.shock + blow, came);
          this.struck = this.struckNow;
          if (other) this.square = false;
          else if (!this.square && this.shock >= squareLimit(P.top) && !this.hopping) {
            const ux = this.hitVel.x / came, uz = this.hitVel.z / came;
            this.square = vel.x * ux + vel.z * uz < came * 0.4 && this.brush.walled(ux, uz);
          }
          if (other && blow > 1) this.since = Math.min(this.since, blow > 4 ? 0.2 : 0.3);
          else if (blow > 3) this.since = Math.min(this.since, 0.25);
          if (other && standing((this.struck as Tag).ref)) this.shock = scraped(this.shock, blow, this.hitVel, vel);
        }
      }
    }
    this.live = true;

    const v0 = vel.dot(fwd), lat0 = vel.dot(right), sp = Math.abs(v0);
    const ctl = !A.down, t = ctl ? clamp(k.throttle, -1, 1) : 0, steer = ctl ? clamp(k.steer, -1, 1) : 0;

    let n = 0;
    for (let i = 0; i < 4; i++) if (c.wheelIsInContact(i)) n++;
    const R = this.brush;
    const beached = (this.beached ??= new Beached(this.phys, b)).step(n, vel.y, dt);
    if (beached) this.hopping = false;
    const coyote = n === 0 && !this.hopping && this.aloft < 0.12 && !A.down;
    if (n > 0 && this.liftT <= 0) {
      if (this.aloft > 0.15) { this.landings++; this.touchdown = Math.max(0, this.fallV); }
      this.aloft = 0; this.hopping = false;
    } else { this.aloft += dt; this.fallV = -vel.y; }

    let drive = 0, brake = clamp(k.brake, 0, 1);
    if (t > 0.01) { if (v0 < -1) brake = Math.max(brake, t); else drive = t; this.revHold = 0; }
    else if (t < -0.01) {
      if (v0 > 0.8) { brake = Math.max(brake, -t); this.revHold = 0.2; }
      else if (this.revHold > 0) { this.revHold -= dt; brake = 1; }
      else drive = t;
    } else this.revHold = 0;
    const lock = ctl && A.skid;
    if (lock) drive = 0;
    this.stalled = drive > 0 && sp < 0.4 ? this.stalled + dt : 0;
    if (pinned && drive > 0) this.stalled += dt;
    const free = this.stalled < 0.3;
    this.sprinting = drive > 0.5 && k.boost && free && sp > 1;
    this.rough = approach(this.rough, roughness(A.surface), dt * 3);

    this.cool -= dt;
    A.hop = Math.max(0, A.hop - dt);
    let launch = 0;
    if (ctl && P.hop && A.hop > 0 && (n >= 2 || coyote) && !this.hopping && this.cool <= 0 && this.skid < 0.3 && !pinned) {
      A.hop = 0; launch = P.hop; this.cool = 0.5; this.liftT = 0.12; this.hopping = true; this.hops++; R.climbing = 0;
    }
    if (ctl && !this.hopping && drive >= 0 && (this.scoutT -= dt) <= 0 && (v0 > 1.5 || drive > 0.2) && (n > 0 || coyote)) {
      this.scoutT = 0.03;
      R.scout(b.translation().y, fwd.x, fwd.z, Math.max(v0, 1));
    }
    R.jolt = P.cls === 'mountain' ? 0.6 : 1;
    this.liftT = Math.max(0, this.liftT - dt);
    this.forward = NaN;

    const B = this.base, vy0 = vel.y, vx0 = vel.x, vz0 = vel.z, yr0 = av.y;
    B.throttle = drive; B.steer = 0; B.brake = brake; B.handbrake = lock; B.boost = this.sprinting;
    const load = this.load, look = this.steer, slid = this.state.driftTime;
    (this.footing ??= new Footing(this.phys, b, c)).step(R.climbing > 0 ? R.ledgeY : -Infinity);
    super.step(dt, B, surface, health, true);
    vel.copy(b.linvel()); av.copy(b.angvel());
    vel.x = vx0; vel.z = vz0;
    if (launch) vel.y = Math.max(0, Math.min(vy0, 1)) + launch;
    else if (this.hopping && vy0 > 0) vel.y = vy0;
    this.load = load; this.steer = look;

    const ground = (n > 0 || coyote || beached || R.climbing > 0) && !this.hopping;

    if (A.down) {
      const h = Math.hypot(vel.x, vel.z), f = h > 1e-3 ? Math.max(0, Math.min(h, 12) - (8 + 1.2 * h + (A.held ? 30 : 0)) * dt) / h : 0;
      vel.y = Math.min(vel.y, 2.5);
      vel.x *= f; vel.z *= f; av.y = yr0 * (1 - dt * 15);
      this.yawRate = av.y; this.revs = this.skid = this.angle = 0; this.sprinting = false;
      this.commit(0.4, 0, false);
      return;
    }

    if (ground && n >= 3 && c.wheelIsInContact(0) && c.wheelIsInContact(2)) {
      c.wheelContactPoint(0, pa); c.wheelContactPoint(2, pb);
      this.grade = follow(this.grade, clamp((pa.y - pb.y) / this.wb, -0.2, 0.2), 5, dt);
    }

    const sliding = lock && !this.hopping && v0 > (this.skid > 0 ? 1.2 : 3);
    this.skid = approach(this.skid, sliding ? 1 : 0, dt * (sliding ? 7 : 4));
    const bite = 0.6 + 0.4 * surface;
    const W = crooked.now?.step(this, dt, v0, drive, brake, ground && !sliding && !this.swing.on, health);

    this.asked = steer;
    const quick = clamp(Math.pow(0.15 / P.response, 0.6), 0.8, 1.2) * (sliding ? 0.9 : 1);
    const s = this.lean.step(steer, quick, A.analog, sp, dt), dig = this.lean.dig;
    const most = maxYaw(P, v0, surface, dig) * (1 + 0.08 * brake);
    const back = v0 < -0.2 || (drive < 0 && v0 < 0.2);
    this.way = sp > 2.5 ? (back ? -1 : 1) : approach(this.way, back ? -1 : 1, dt * 7);
    let want = s * (back ? Math.min(most, 1.4) : most) * this.way;
    if (v0 > 1 && this.skid < 0.3) want = clamp(want + A.guide, -most * 1.2, most * 1.2);
    if (sp < 2.5 && k.brake < 0.5) {
      const pivot = s * this.way * (this.way < 0 ? 1.4 : 1.6 + Math.min(1, sp) * 0.3);
      if (Math.abs(want) < Math.abs(pivot)) want = pivot;
    }

    if (W) want = W.turn(want, s, most);

    let shove = 0, carried = false;
    if (R.carrying && ground && this.skid < 0.3) {
      const line = R.align(fwd.x, fwd.z), away = fwd.z * R.outX - fwd.x * R.outZ > 0 ? 1 : -1, fade = 1 - smooth(0.15, 0.3, R.since);
      carried = true;
      if (want * away < 0 || Math.abs(line) > Math.abs(want)) want += (line - want) * fade;
      shove = R.shift * fade;
    }

    if (ground) {
      const total = carried && R.slipping ? R.kept : carried && v0 > -0.2 ? Math.max(v0, vel.x * R.dirX + vel.z * R.dirZ) : v0 > 1 ? Math.hypot(v0, lat0) : v0;
      let a = 0, decel = brake * P.brake * bite * (0.8 + 0.2 * Math.min(1, sp / 3));
      if (drive > 0) {
        a = driveAccel(P, total, A.effort, drive, this.rough, health, A.draft);
        if (total > 0.5) a -= this.grade * G * 0.4;
      } else if (drive < 0) a = v0 > -3 ? drive * 5 : 0;
      else if (sp > 0.5) a -= this.grade * G * 0.5;
      if (lock) decel = Math.max(decel, (6.5 - 2.3 * Math.min(1, Math.abs(steer) * 1.5)) * bite);
      else if (!drive && !brake) decel = coastDecel(P, total, this.rough) * (total > 3 ? 1 - 0.5 * A.draft : 1);
      if (A.slow > 0 && total > 3.2) { decel = Math.max(decel, 8 * A.slow); a = Math.min(a, 0); }
      if (total > 7 && !carried) decel += scrub(s, dig, total);
      if (W) { a = W.push(a, total); decel = W.slow(decel, total); }
      let next = approach(total + a * dt, 0, decel * dt);
      if (next > 0) next = Math.max(0, next - A.shove) * R.keep;
      A.shove = 0; R.keep = 1;
      this.load = follow(this.load, clamp((next - total) / dt, -12, 12), 8, dt);

      const hold = smooth(0.05, 0.45, this.since);
      if (v0 > 1 && !carried) {
        const off = -Math.atan2(lat0, v0);
        let bend = want;
        if (sliding || this.swing.on) {
          this.swing.step(sliding, off, s, want, most, P.swing, total, dt);
          bend = this.swing.bend; want = this.swing.yaw;
          this.yawRate = follow(yr0, want, 22 * hold, dt);
        } else {
          bend = want - off * 2;
          this.yawRate = follow(yr0, want, 36 * hold, dt);
        }
        let rel = off + bend * dt;
        if (!this.swing.on) { const ahead = this.yawRate * dt; rel = ahead + (rel - ahead) * (1 - Math.min(1, dt * 14)); }
        rel = off + (rel - off) * hold;
        if (W && !this.swing.on) rel = W.lay(rel, hold);
        const nv = next * Math.cos(rel), lat = -next * Math.sin(rel);
        vel.x = fwd.x * nv + right.x * lat; vel.z = fwd.z * nv + right.z * lat;
        this.angle = this.yawRate * dt - rel;
      } else if (carried && next >= 0 && R.slipping) {
        this.yawRate = follow(yr0, want, 40, dt);
        this.swing.reset(); this.angle = 0;
        const go = R.pass(next, dt);
        vel.x = R.dirX * go + R.outX * R.shift; vel.z = R.dirZ * go + R.outZ * R.shift;
        this.forward = next;
      } else if (carried && next >= 0) {
        this.yawRate = follow(yr0, want, 40, dt);
        this.swing.reset(); this.angle = 0;
        const m = 1 - smooth(0.15, 0.3, R.since), dx = fwd.x + (R.dirX - fwd.x) * m, dz = fwd.z + (R.dirZ - fwd.z) * m, l = Math.hypot(dx, dz) || 1;
        vel.x = (dx / l) * next + R.outX * shove; vel.z = (dz / l) * next + R.outZ * shove;
      } else {
        this.yawRate = follow(yr0, want, 40 * hold, dt);
        this.swing.reset(); this.angle = 0;
        const lat = lat0 * (1 - Math.min(1, dt * 14));
        vel.x = fwd.x * next + right.x * lat; vel.z = fwd.z * next + right.z * lat;
      }
      av.y = this.yawRate;
      if (R.climbing > 0) {
        const gap = R.ledgeY - b.translation().y;
        if (gap > 0.02) vel.y = Math.max(vel.y, Math.min(3.2, gap * 14));
        else vel.y = Math.min(vel.y, 0.3);
        av.x *= 0.5; av.z *= 0.5;
      } else if (this.since > 0.4) {
        const rise = vel.y - Math.max(0, this.grade * total) - 0.6;
        if (rise > 0) vel.y -= rise * Math.min(1, dt * 18);
        if (coyote && vel.y > -4) vel.y -= 14 * dt;
      }
    } else {
      this.yawRate = follow(yr0, this.airSteer.yaw(s, Math.max(1.2, Math.min(most, 1.6)), -Math.atan2(lat0, v0), v0, this.aloft, this.hopping), this.aloft > 0.05 || this.hopping ? 8 : 1, dt);
      av.y = this.yawRate;
      const ang = this.airSteer.bend(this.yawRate, dt), cs = Math.cos(ang), sn = Math.sin(ang);
      vel.x = vx0 * cs + vz0 * sn; vel.z = vz0 * cs - vx0 * sn;
      A.shove = 0; R.keep = 1;
    }
    if (this.hopping && !launch) {
      vel.y -= G * (SNAP - 1 + (A.holdHop || vel.y < 0 ? 0 : 0.6)) * dt;
      if (this.aloft > 2.5) this.hopping = false;
    }

    let turning = ground && this.skid < 0.3 && brake < 0.1 ? cadence(P, v0, drive > 0.1 && free, A.effort) : 0;
    if (!turning && P.pedals && v0 > 1) {
      const left = (1.25 - this.crank) % 0.5;
      if (left > 0.02 && left < 0.42) turning = 0.9;
    }
    this.revs = turning ? approach(this.revs, turning, dt * 9) : 0;
    this.strain = ground && sp > 4 ? Math.abs(this.yawRate * sp) / (G * P.grip * surface) : 0;
    const mix = smooth(1.5, 4, sp), arc = sp > 1.5 ? Math.atan((this.wb * this.yawRate) / v0) * 1.8 : 0;
    const bars = s * 0.5 * (1 - mix) + arc * mix * (1 - this.skid) - this.angle * 0.6 * this.skid;
    this.commit(bars, sp > 2.5 ? this.skid : 0, brake > 0.05 || lock, drive < 0 || (v0 < -0.8 && t <= 0));
    const H = this.state;
    H.accel = this.load; H.load = this.strain; H.drift = this.drift; H.driftAngle = this.angle;
    H.driftTime = this.drift > 0.3 ? slid + dt : 0;
    R.spin = this.yawRate; R.push = t; R.steer = steer; R.armed = !pinned && this.skid < 0.3 && v0 > -0.5;
  }

  private adrift(dt: number, knocked: Knock) {
    const b = this.body, jolted = this.jolted, first = this.fresh;
    this.jolted = this.fresh = false;
    if (!jolted && b.isSleeping()) return;
    vel.copy(b.linvel());
    const shoved = jolted && first, wx = shoved ? 0 : this.preVel.x, wz = shoved ? 0 : this.preVel.z, dx = vel.x - wx, dz = vel.z - wz;
    if (dx * dx + dz * dz > 1) {
      let hit = jolted;
      if (!hit && !first) { this.struckNow = undefined; this.phys.world.contactPairsWith(b.collider(0), this.gather); hit = (this.struckNow as Tag | null | undefined)?.kind === 'vehicle'; }
      if (hit) knocked(this, dx, dz, wx, wz);
    }
    if (this.ask.lying) {
      const h = Math.hypot(vel.x, vel.z);
      if (h > 0.05) { const f = Math.max(0, Math.min(h, 9) - (this.grounded ? 6 : 2) * dt) / h; vel.x *= f; vel.z *= f; vel.y = Math.min(vel.y, 2.5); b.setLinvel(vel, false); }
    }
  }

  private commit(bars: number, skid: number, braking: boolean, reversing = false) {
    this.steer = approach(this.steer, clamp(bars, -0.6, 0.6), 8 / 60);
    this.drift = skid;
    this.speed = this.forward === this.forward && !this.ask.down ? this.forward : vel.dot(fwd);
    this.slip = skid && this.grounded ? 2.5 + skid * (1.5 + Math.min(3, Math.abs(this.speed) * 0.3)) : 0;
    this.braking = braking; this.reversing = reversing;
    this.body.setLinvel(vel, false); this.body.setAngvel(av, false);
    this.preVel.copy(vel);
  }
}
