import type * as THREE from 'three/webgpu';
import type { RAPIER } from '../../core/physics.ts';
import type { Cabin, CabinRoom } from './cabinfit/api.ts';
import type { SeatRef, VehicleDoor, VehicleDoors } from './dooranim/api.ts';
export type * from './cabinfit/api.ts';
import type { Release, WorldArea } from './drive-hooks/api.ts';
export type * from './dooranim/api.ts';
export type * from './drive-hooks/api.ts';

export type VehicleKind = 'sedan' | 'hatchback' | 'suv' | 'pickup' | 'van' | 'sports' | 'taxi' | 'police' | 'ambulance' | 'firetruck' | 'bus' | 'truck' | 'bike' | 'scooter';

export interface Vehicle {
  readonly id: number;
  readonly kind: VehicleKind;
  readonly object: THREE.Object3D;
  readonly position: THREE.Vector3;
  readonly yaw: number;
  readonly speed: number;
  readonly size: THREE.Vector3;
  readonly body: RAPIER.RigidBody | null;
  health: number;
  driver: 'none' | 'player' | 'ai';
  siren: boolean;
  owner: string;
  control(throttle: number, steer: number, brake: number): void;
  place(x: number, y: number, z: number, yaw: number, speed: number): void;
  setKinematic(on: boolean): void;

  readonly name?: string;
  readonly kinematic?: boolean;
  readonly articulated?: boolean;
  readonly trailer?: { readonly bend: number; readonly joint: { readonly z: number; readonly axle: number } } | null;
  readonly topSpeed?: number;
  readonly throttle?: number;
  readonly steer?: number;
  readonly rpm?: number;
  readonly gear?: number;
  readonly slip?: number;
  readonly braking?: boolean;
  lights?: boolean;
  indicator?: 'left' | 'right' | 'hazard' | null;
  readonly doorOpen?: Readonly<Record<DoorSide, number>>;
  readonly doorHinged?: Readonly<Record<DoorSide, boolean>>;
  doorFor?(seat: SeatRef): VehicleDoor | null;
  readonly doors?: VehicleDoors;
  readonly modelId?: string;
  label?: string;
  unoccupied?: boolean;
  readonly seat?: THREE.Vector3;
  readonly cabin?: Cabin;
  honk?(): void;
  tune?(multipliers: { accel?: number; grip?: number; brake?: number } | null): void;
  recover?(): void;
  repaint?(color: string): void;
  driverDoor?: number;
  readonly handling?: Readonly<HandlingState>;
  shatterGlass?(pane: 'front' | 'rear' | 'left' | 'right', hit?: { x: number; y: number; z: number; speed: number; dir: { x: number; y: number; z: number } }): boolean;
  glassPane?(pane: 'front' | 'rear' | 'left' | 'right'): { corners: [[number, number, number], [number, number, number], [number, number, number], [number, number, number]]; normal: [number, number, number] } | null;
  giveWay?: GiveWay;
}

export type GiveWay = (hit: {
  by: Vehicle;
  closing: number;
  struck: number; striking: number;
  jolt: number;
}) => boolean;

export interface HandlingState {
  airborne: boolean;
  airTime: number;
  landing: number;
  sinceLanding: number;
  drift: number;
  driftAngle: number;
  driftTime: number;
  accel: number;
  lateral: number;
  load: number;
  wheelspin: number;
  burnout?: number;
  driven?: 'front' | 'rear' | 'all';
  scrape: number;
  boosting: boolean;
  handbrake: boolean;
  emergency?: number;
}

export interface SpawnOpts { color?: string;   modelId?: string;   room?: CabinRoom; owner?: string; kinematic?: boolean; driver?: Vehicle['driver']; label?: string;   y?: number;   enterable?: boolean;   body?: 'standard' | 'articulated' | 'cutaway';   indoor?: boolean }

export type DoorSide = 'left' | 'right';

export interface BodyInfo {
  id: string;
  tags: readonly string[];
  sprint: number;
  sprintWith?(accel: number): number;
  topSpeed: number;
  grip: number;
  brake: number;
  damage: number;
  mass: number;
}

export type VehicleCondition = 'ok' | 'damaged' | 'critical' | 'wrecked' | 'flooded';
export interface VehicleStatus {
  condition: VehicleCondition;
  drivable: boolean;
  flipped: boolean;
  water: number;
  locked: boolean;
}

export interface LockOpts {
  reason?: string;
  hidden?: boolean;
}

export interface SpawnSpotOpts {
  yaw?: number;
  radius?: number;
  where?: 'curb' | 'lane' | 'any';
}
export interface SpawnSpot { x: number; y: number; z: number; yaw: number; street?: string }

export interface DamageOpts {
  floor?: number;
  scale?: number;
}

export interface ShareKit {
  is(v: Vehicle): boolean;
  spawn(x: number, z: number, yaw: number, opts?: SpawnOpts): Vehicle;
  spot(x: number, z: number, yaw: number): { x: number; z: number; yaw: number } | null;
}

export type DisplayRole = 'car' | 'showroom' | 'work' | 'police' | 'ambulance' | 'firetruck';
export interface DisplaySpot { role: DisplayRole; x: number; y: number; z: number; yaw: number; w: number; h: number; l: number; seed: number; livery?: string; tag?: number }
export interface VehicleDisplay {
  readonly group: THREE.Object3D;
  readonly busy: boolean;
  update(camera: THREE.Camera): void;
  dispose(): void;
}

export interface VehiclesService {
  models?(kind: VehicleKind): readonly BodyInfo[];
  loadModel?(kind: VehicleKind, id: string): Promise<boolean>;
  display?(spots: DisplaySpot[], seen?: (tag: number) => boolean): VehicleDisplay;
  readonly offered?: Vehicle | null;

  status?(v: Vehicle): VehicleStatus;

  setLocked?(v: Vehicle, locked: boolean, opts?: LockOpts): void;
  holdDriver?(v: Vehicle, reason: string | null): void;
  repair?(v: Vehicle, health?: number): void;
  setDamageRules?(v: Vehicle, rules: DamageOpts | null): void;
  canSpawn?(kind: VehicleKind, x: number, z: number, yaw: number, y?: number): boolean;
  findSpawnSpot?(kind: VehicleKind, x: number, z: number, opts?: SpawnSpotOpts): SpawnSpot | null;

  readonly all: readonly Vehicle[];
  spawn(kind: VehicleKind, x: number, z: number, yaw: number, opts?: SpawnOpts): Vehicle;
  visitingBus?(x: number, z: number, yaw: number, major: boolean, opts?: SpawnOpts): Vehicle | null;
  remove(v: Vehicle): void;
  near(x: number, z: number, r: number): Vehicle[];
  enter(v: Vehicle): boolean;
  exit(): void;
  readonly current?: Vehicle | null;
  readonly ride?: Readonly<RideState> | null;
  readonly share?: ShareKit;
  reserve?(area: WorldArea): Release;
  parkingReady?(x: number, z: number, r?: number): boolean;
}

export interface RideState {
  vehicle: Vehicle;
  kind: string;
  lean: number;
  effort: number;
  winded: boolean;
  cadence: number;
  hopping: boolean;
  skid: number;
  fallen: boolean;
  draft?: number;
  cruise?: number;
  sprint?: number;
}

export interface Weighed {
  severity: number;
  ejects: boolean;
  jolt: number; nx: number; nz: number;
  harder?: boolean;
}

declare module '../../core/types.ts' {
  interface Services { vehicles: VehiclesService; }
  interface GameEvents {
    'vehicle:locked': { vehicle: Vehicle };
    'vehicle:repaired': { vehicle: Vehicle; health: number };
    'vehicle:condition': { vehicle: Vehicle; condition: VehicleCondition };
    'vehicle:bailout': { vehicle: Vehicle; velocity: { x: number; y: number; z: number }; speed: number; damage: number; handled: boolean };
    'vehicle:enter': { vehicle: Vehicle; stolen: boolean };
    'vehicle:exit': { vehicle: Vehicle };
    'vehicle:hop': { vehicle: Vehicle };
    'vehicle:fall': { vehicle: Vehicle; force: number; up: boolean };
    'vehicle:weave': { vehicle: Vehicle; speed: number; chain: number };
    'vehicle:crash': { vehicle: Vehicle; other?: Vehicle; force: number; x: number; y: number; z: number;   weighed?: Weighed };
    'vehicle:horn': { vehicle: Vehicle };
    'vehicle:wrecked': { vehicle: Vehicle };
    'vehicle:siren': { vehicle: Vehicle; on: boolean };
    'vehicle:land': { vehicle: Vehicle; airTime: number; force: number };
  }
}
export type * from './takedown/api.ts';
