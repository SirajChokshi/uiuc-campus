import { Quaternion, Vector3 } from 'three';
import { GROUP, type Physics } from '../../../core/physics.ts';
import { Flight } from '../drive3c/flight.ts';
import { springsOf } from '../drive3c/springs.ts';
import { Brace } from '../nroad/ramps.ts';
import { halfTrack, type Spec } from '../specs.ts';
import { underLedge } from '../handling/ledge.ts';
import { clamp, mix, ramp } from './tune.ts';
import { Crossing, pace, Soft } from './curbs.ts';
import { wheelRay } from '../bugdrive/footing.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const FLOOR = GROUP.ground | GROUP.static | GROUP.prop;
const GRAVITY = 9.81;
const REACH = 0.6, DROOP = 0.3;

const at = new Vector3(), err = new Vector3(), o3 = { x: 0, y: 0, z: 0 };

export class Ride {
  n = 0;
  gap = 0;
  readonly normal = new Vector3(0, 1, 0);
  readonly under = new Vector3(0, 1, 0);
  climb = 0;
  knock = 0; knockFront = 0; knockSide = 0;
  readonly flight: Flight;
  private wheels: [number, number][];
  private felt = [0, 0, 0, 0]; private last = [0, 0, 0, 0];
  private soak = [0, 0, 0, 0];
  private h = [0, 0, 0, 0]; private has = [false, false, false, false];
  readonly crossing = new Crossing();
  private readonly soft = new Soft();
  private readonly brace: Brace;

  private p: Physics; private wheel: number;
  private span: number; private track: number; private mid: number;

  constructor(p: Physics, s: Spec) {
    this.p = p; this.brace = new Brace(p, s); this.flight = new Flight(springsOf(s));
    this.crossing.feel = (speed) => this.flight.curb(speed);
    const x = halfTrack(s), z0 = s.axles[0], z1 = s.axles[s.axles.length - 1];
    this.track = 2 * x; this.span = z1 - z0; this.mid = (z0 + z1) / 2;
    this.wheel = s.r;
    this.wheels = [[-x, z0], [x, z0], [-x, z1], [x, z1]];
  }

  reset() { this.n = 0; this.gap = 0; this.climb = 0; this.knock = 0; this.felt.fill(0); this.soak.fill(0); this.normal.set(0, 1, 0); this.flight.reset(); this.brace.reset(); }

  probe(dt: number, pos: Vector3, q: Quaternion, up: Vector3, fwd: Vector3, right: Vector3, vel: Vector3, stick: number) {
    let n = 0, sum = 0, climb = 0;
    const speed = Math.hypot(vel.x, vel.z);
    this.knock = this.knockFront = this.knockSide = 0;
    this.under.set(0, 0, 0);
    this.brace.begin(dt, vel.x * fwd.x + vel.z * fwd.z >= 0, vel);
    for (let i = 0; i < 4; i++) {
      const [x, z] = this.wheels[i];
      at.set(x, 0, z).applyQuaternion(q).add(pos);
      o3.x = at.x; o3.y = at.y + REACH; o3.z = at.z;
      const reach = REACH + DROOP + stick + Math.max(0, -vel.y) * dt;
      let hit = underLedge(this.p, wheelRay(this.p, o3, DOWN, reach, FLOOR), o3, at.y, reach, this.wheel);
      if (hit && (hit.dist < 0.001 || hit.normal.y < 0.55) && hit.collider.collisionGroups() >>> 16 !== GROUP.ground) hit = this.p.raycast(o3, DOWN, REACH + DROOP + stick, GROUP.ground);
      const was = this.has[i];
      this.has[i] = !!hit;
      if (!hit) { this.brace.wheel(i, null); this.felt[i] = this.soak[i] = 0; continue; }
      const nr = hit.normal;
      this.h[i] = hit.point.y - at.y;
      const rise = nr.y > 0.93 ? pace(this.p, hit, vel.x, vel.z) : this.climb;
      this.brace.wheel(i, hit, rise);
      climb += rise; sum += this.h[i]; n++;
      this.under.x += nr.x; this.under.y += nr.y; this.under.z += nr.z;
      const jump = was && this.n > 0 ? (hit.point.y - this.last[i]) - rise * dt : 0;
      this.last[i] = hit.point.y;
      this.soft.feel(dt, jump, speed, this.p, hit);
      this.soak[i] = clamp((this.soak[i] + (Math.abs(jump) > 0.012 && Math.abs(jump) < 0.3 ? jump * 0.5 : 0)) * Math.exp(-dt * 9), -0.06, 0.08);
      this.h[i] -= this.soak[i]; sum -= this.soak[i];
      this.felt[i] = Math.max(0, this.felt[i] * Math.exp(-dt * 10) + jump);
      if (speed > 2 && this.felt[i] > 0.08) {
        this.knock = Math.max(this.knock, clamp(0.2 + (this.felt[i] - 0.08) * 6, 0, 1) * Math.min(1, 0.4 + speed / 10));
        this.knockFront += i < 2 ? 1 : -1; this.knockSide += i % 2 ? 1 : -1;
        this.felt[i] = 0;
      }
    }
    this.n = n;
    if (!n) { this.gap = 1; this.under.set(0, 1, 0); return; }
    this.under.normalize();
    this.climb = this.brace.climb(climb / n, n, dt, pos, q, vel);
    this.soft.k = this.brace.soft(this.soft.k);
    for (let i = 0; i < 4; i++) if (!this.has[i]) this.h[i] = Math.min(0, sum / n) - 0.15;
    const [fl, fr, rl, rr] = this.h;
    const mean = (fl + fr + rl + rr) / 4;
    const pitch = (fl + fr - rl - rr) / 2 / this.span, roll = (fr + rr - fl - rl) / 2 / this.track;
    this.gap = -(mean + pitch * this.mid);
    this.normal.copy(up).addScaledVector(fwd, -pitch).addScaledVector(right, -roll).normalize();
    this.brace.aim(this.normal, fwd);
  }

  settle(dt: number, vel: Vector3, w: Vector3, up: Vector3, ground: number, hold: number, landing: number) {
    const rel = vel.y - this.climb, stiff = landing ? 1 : this.brace.stiff(this.flight.k.firm);
    this.flight.scrub(dt, vel);

    let deep = -this.gap;
    for (let i = 0; i < 4; i++) if (this.has[i]) deep = Math.max(deep, this.h[i] * 0.8);
    const firm = Math.max(landing, this.brace.k, ramp(Math.max(deep, this.gap), 0.03, 0.14), ramp(-rel, 1.5, 4));
    const lift = clamp(-this.gap * (7 + 5 * firm) * stiff, -6 - 10 * landing, 2.6);
    const quick = 1 - Math.exp(-dt * (this.gap < 0 ? 14 + 16 * firm : 12 + 8 * firm) * hold * stiff);
    let next = this.soft.ease(rel, rel + (lift - rel) * quick, Math.max(deep, this.gap), landing, dt);
    if (this.gap < -0.25) next = Math.max(next, (-0.25 - this.gap) * 8);
    vel.y = mix(vel.y, this.climb + next, ground) + GRAVITY * dt * ground;
    this.flight.pushed(vel.y - GRAVITY * dt * ground - this.climb - rel);
    err.crossVectors(up, this.normal).multiplyScalar((8 + 3 * firm) * stiff);
    const most = this.soft.tilt(Math.max(deep, this.gap), landing);
    if (err.length() > most) err.setLength(most);
    const k = 1 - Math.exp(-dt * (12 + 6 * firm) * hold);
    const yaw = w.dot(up);
    w.addScaledVector(up, -yaw).lerp(err.addScaledVector(up, -err.dot(up)), k * ground).addScaledVector(up, yaw);
  }
}
