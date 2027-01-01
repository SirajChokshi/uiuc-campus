import * as THREE from 'three/webgpu';
import { keepBorrow } from './peaceful-borrow-keep/keep.ts';
import { railStep } from './peaceful-impact/part.ts';
import { wrapAngle } from '../../core/geo.ts';
import { asMarker } from '../../core/matrices.ts';
import type { RAPIER } from '../../core/physics.ts';
import type { Character } from '../characters/api.ts';
import type { HandlingState, SpawnOpts, Vehicle, VehicleKind } from './api.ts';
import type { Role } from './assets.ts';
import { breakPane, shapeOfPane } from './broken-glass.ts';
import { idleSigns } from './memcap/idle-signs.ts';
import type { CabinRoom } from './cabinfit/api.ts';
import { cabinOf } from './cabinfit/cabin.ts';
import { neutralState } from './handling/state.ts';
import { idleControls, type Chassis } from './chassis.ts';
import type { SeatRef } from './dooranim/api.ts';
import { doorsOf, type CarDoors } from './dooranim/control.ts';
import { hingesOf } from './roadlife/hinges.ts';
import type { Model } from './model.ts';
import type { PaneName } from './panes.ts';
import type { Pool } from './uses.ts';
import type { Spec } from './specs.ts';
import { Trailer } from './trailer.ts';
import { upgrades, type Upgrades } from './drive/feedback.ts';
import { noteOrigin } from './ngarage/alone.ts';
import { specFor } from './cabby-fleet/body.ts';

export interface Host {
  wake(v: Car): void;
  rest(v: Car): void;
  teleport(v: Car, x: number, y: number, z: number, yaw: number, speed: number): void;
  honk(v: Car): void;
  recover(v: Car): void;
}

const RESTING: Readonly<HandlingState> = Object.freeze(neutralState());
const num = (v: number) => (Number.isFinite(v) ? v : 0);

export class Car implements Vehicle {
  readonly id: number;
  readonly kind: VehicleKind;
  spec!: Spec;
  name = '';
  topSpeed = 0;
  readonly object = new THREE.Group();
  readonly position = this.object.position;
  readonly size = new THREE.Vector3();
  readonly seat = new THREE.Vector3();
  model!: Model;
  readonly color = new THREE.Color();
  readonly enterable: boolean;
  readonly ctl = idleControls();
  private host: Host;

  yaw = 0; speed = 0; health = 100; siren = false;
  driver: Vehicle['driver']; owner: string;
  kinematic: boolean;
  body: RAPIER.RigidBody | null = null;
  chassis: Chassis | null = null;
  throttle = 0; steer = 0; rpm = 0; gear = 0; slip = 0; braking = false;
  lights = false;
  lightsManual = false;
  indicator: 'left' | 'right' | 'hazard' | null = null;
  label: string;
  articulated = false;
  unoccupied = false;
  readonly doorOpen = { left: 0, right: 0 };
  get doorHinged() { return hingesOf(this); }
  leaves: CarDoors | null = null;
  get doors() { return (this.leaves ??= doorsOf(this)); }
  doorFor(seat: SeatRef) { return this.doors.of(seat); }

  alive = true;
  readonly indoor: boolean;
  sheltered = false;
  spot: string | null = null;
  used = false;
  prev = new THREE.Vector3(); prevQ = new THREE.Quaternion();
  cur = new THREE.Vector3(); curQ = new THREE.Quaternion();
  rearSpin = 0;
  spin = 0; flap = 0; roll = 0; pitch = 0; heave = 0; tilt = 0;
  rollV = 0; pitchV = 0; heaveV = 0;
  flame = 0;
  lastYaw = 0; lastSpeed = 0; yawRate = 0; accel = 0;
  moved = true; snap = true; tiltAt = -1;
  idle = 0; flipped = 0; lastCrash = -9; signalled = false; surfT = 0; surf = 1;
  reversing = false; wrecked = false; sirenOn = false;
  depth = 0; soaked = 0; flooded = false;
  sunk = 0;
  safe: { x: number; y: number; z: number; yaw: number } | null = null;
  get disabled() { return this.health <= 0 || this.flooded; }
  dirt: number;
  rider: Character | null = null; riderMine = false;
  sign: THREE.Mesh | null = null; signText = '';
  leftAt = 0;

  trailer: Trailer | null = null;
  rear: THREE.Object3D | null = null;
  waiting: { role: Role; r: number; pool?: Pool; color?: string; since: number; id?: string; room?: CabinRoom } | null = null;
  bent = NaN; grade = 0; gradeT = 0;
  private own: THREE.Object3D[] = [];
  private carried = new Set<THREE.Object3D>();

  constructor(host: Host, id: number, kind: VehicleKind, model: Model, color: string, o: SpawnOpts, dirt: number) {
    this.host = host; this.id = id; this.kind = kind;
    this.driver = o.driver === 'player' ? 'none' : o.driver ?? 'none';
    this.owner = o.owner ?? 'vehicles'; this.indoor = !!o.indoor; noteOrigin(this);
    this.kinematic = !!o.kinematic;
    this.label = o.label ?? model.label ?? (kind === 'bus' ? 'Not in service' : '');
    this.enterable = o.enterable ?? !(kind === 'bus' && this.owner === 'transit');
    this.dirt = dirt;
    this.object.name = `vehicle_${id}`;
    this.dress(model, color);
    keepBorrow(this, host);
  }

  dress(model: Model, color: string) {
    const s = (this.spec = specFor(this.kind, model.spec)), kind = this.kind;
    this.model = model; this.name = s.name; this.topSpeed = s.top;
    this.size.set(s.w, s.h, s.l); this.seat.set(...model.seat);
    this.color.set(color);
    this.object.userData.paint = `#${this.color.getHexString()}`;
    for (const o of this.carried) if (o.parent === this.rear) this.object.add(o);
    this.carried.clear();
    for (const a of this.own) a.removeFromParent();
    this.own = [];
    this.unsign();
    this.trailer = null; this.rear = null; this.articulated = !!model.trailer;
    const joint = model.trailer;
    if (joint) { this.trailer = new Trailer(joint); this.rear = new THREE.Group(); this.rear.name = 'body_rear'; this.own.push(this.rear); this.object.add(this.rear); }
    const anchor = (name: string, x: number, y: number, z: number) => { const a = asMarker(new THREE.Object3D()); a.name = name; a.position.set(x, y, z); this.own.push(a); this.object.add(a); };
    anchor('anchor_seat_driver', this.seat.x, this.seat.y, this.seat.z);
    if (model.exit) anchor('anchor_exit', ...model.exit);
    this.object.userData.electric = model.electric || (kind === 'bus' && model.key === kind && this.id % 4 === 0);
    if (!this.object.userData.electric) for (const [n, q] of model.exhaust) anchor(n, q[0], q[1], q[2]);
    const back = Math.max(...model.wheels.map((w) => w.z));
    for (const w of model.wheels) if (w.front || w.z === back) anchor(`wheel_${w.front ? 'f' : 'r'}${s.two ? '' : w.x < 0 ? 'l' : 'r'}`, w.x, w.y, w.z);
  }

  get cabin() { return cabinOf(this); }
  get modelId() { return this.waiting?.id ?? this.model.key; }

  unsign() { idleSigns.release(this.sign); (this.sign?.userData.rear as THREE.Object3D | undefined)?.removeFromParent(); this.sign?.removeFromParent(); this.sign = null; }

  poseRear() {
    if (!this.trailer || !this.rear) return;
    const z = this.trailer.joint.z;
    this.trailer.pose(this.rear.position, this.rear.quaternion);
    const kids = this.object.children;
    for (let i = kids.length - 1; i >= 0; i--) { const c = kids[i]; if (c.position.z > z && c !== this.rear && c !== this.sign && !this.own.includes(c)) { this.rear.add(c); this.carried.add(c); } }
    for (const c of this.carried) {
      if (c.parent !== this.rear) this.carried.delete(c);
      else if (c.position.z <= z) { this.object.add(c); this.carried.delete(c); }
    }
  }

  control(throttle: number, steer: number, brake: number) {
    if (this.driver === 'player') return;
    this.ctl.throttle = num(throttle); this.ctl.steer = num(steer); this.ctl.brake = num(brake);
    if (!this.kinematic && !this.chassis && (this.ctl.throttle || this.driver === 'ai')) this.host.wake(this);
  }

  place(x: number, y: number, z: number, yaw: number, speed: number) {
    if (!Number.isFinite(x + y + z + yaw) || !this.alive) return;
    speed = num(speed);
    if (!this.kinematic) { this.host.teleport(this, x, y, z, yaw, speed); return; }
    const k = railStep(this, x, y, z, yaw, speed);
    if (k) { x = k.x; y = k.y; z = k.z; yaw = k.yaw; speed = k.speed; }
    if (Math.abs(x - this.position.x) + Math.abs(z - this.position.z) > 8) { this.snap = true; this.trailer?.reset(); }
    if (x !== this.position.x || y !== this.position.y || z !== this.position.z || yaw !== this.yaw) this.moved = true;
    this.position.set(x, y, z); this.yaw = wrapAngle(yaw); this.speed = speed;
  }

  setKinematic(on: boolean) {
    if (!this.alive || this.driver === 'player' || on === this.kinematic) return;
    this.kinematic = on;
    if (on) this.host.rest(this); else this.host.wake(this);
  }

  get handling(): Readonly<HandlingState> { return this.chassis?.state ?? RESTING; }

  upgrades: Upgrades | null = null;
  tune(m: Partial<Upgrades> | null) { this.upgrades = this.spec.two ? null : upgrades(m); }
  repaint(color: string) {
    this.color.set(color);
    this.object.userData.paint = `#${this.color.getHexString()}`;
    if (this.waiting) this.waiting.color = color;
  }
  get driverDoor() { return this.model.doorTime ? 0 : this.flap; }
  set driverDoor(open: number) { if (!this.model.doorTime) this.flap = Math.min(1, Math.max(0, num(open))); }

  honk() { this.host.honk(this); }
  recover() { this.host.recover(this); }
  shatterGlass(pane: PaneName) { return breakPane(this, pane); }
  glassPane(pane: PaneName) { return shapeOfPane(this, pane); }
}
