import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Character, RideFit } from '../api.ts';
import type { CabinHold, CabinSpace } from '../cabinfit/types.ts';
import type { Ground } from '../live.ts';
import type { BrawlPose } from '../melee/api.ts';
import type { Animator } from '../motion.ts';
import type { Rig } from '../rig.ts';
import type { Member, Roster } from '../roster.ts';
import type { ArmAsset } from './arms/asset.ts';
import type { Hands } from './arms/hand.ts';
import type { AimTarget, Feed, HoldOptions, ReachKind, Shape, Side, V3, View } from './api.ts';

export interface Hold { at: THREE.Vector3; axis: THREE.Vector3; normal: THREE.Vector3; radius: number }

export class ArmGoal {
  weight = 0;
  at = new THREE.Vector3();
  anchor: 'wrist' | 'grip' = 'wrist';
  fingers = new THREE.Vector3(0, 0, -1);
  palm = new THREE.Vector3(0, -1, 0);
  elbow = new THREE.Vector3();
  shape: Shape = 'relaxed';
  shape2: Shape = 'relaxed';
  mix = 0;
  curl = new Float32Array(5);
  digits: Float32Array | null = null;
  radius = 0;
  axis = new THREE.Vector3();
  rooted = 0;
  ease = 0.08;
  reset() {
    this.weight = 0; this.anchor = 'wrist'; this.elbow.set(0, 0, 0); this.shape = this.shape2 = 'relaxed';
    this.mix = this.radius = this.rooted = 0; this.curl.fill(0); this.axis.set(0, 0, 0); this.ease = 0.08; this.digits = null;
    return this;
  }
  copy(o: ArmGoal) {
    this.weight = o.weight; this.at.copy(o.at); this.anchor = o.anchor; this.fingers.copy(o.fingers); this.palm.copy(o.palm);
    this.elbow.copy(o.elbow); this.shape = o.shape; this.shape2 = o.shape2; this.mix = o.mix; this.radius = o.radius;
    this.curl.set(o.curl); this.digits = o.digits; this.axis.copy(o.axis); this.rooted = o.rooted; this.ease = o.ease;
    return this;
  }
}

export interface Outfit {
  key: string;
  female: boolean;
  skin: THREE.Color;
  cloth: THREE.Color;
  sleeve: number;
}

export interface Arms {
  readonly object: THREE.Object3D;
  readonly upper: number; readonly fore: number;
  readonly skeleton?: { asset: ArmAsset; hands: Hands };
  dress(o: Outfit): void;
  hold(side: number, shape: Shape, radius?: number): Hold;
  pose(f: Frame, goals: readonly [ArmGoal, ArmGoal], shoulders: readonly [THREE.Vector3, THREE.Vector3]): void;
  hand(side: number, out: THREE.Matrix4): THREE.Matrix4;
  dispose(): void;
}

export interface Body {
  readonly object: THREE.Object3D;
  outfit(f: Frame): Outfit;
  prepare(ch: Character | null, roster: Roster, arms: (female: boolean) => void): void;
  place(f: Frame): void;
  pose(f: Frame, show: boolean): void;
  follow?(f: Frame, arms: Arms): void;
  dispose(): void;
}

export interface Held { item: THREE.Object3D; o: HoldOptions }
export interface Reaching { kind: ReachKind; at: V3 | null; side: number; t: number; seconds: number }

type P3 = readonly [number, number, number];
export interface DriverSpot {
  eye: P3; wheel?: { at: P3; axis: P3; r: number }; turned: number;
  wheelFrom?: 'own' | 'fixed' | 'added' | 'unsure' | 'broken' | 'none';
  seat?: P3;
  space?: CabinSpace;
  lean?: { pitch: number; roll: number; heave: number };
}

export interface Frame {
  ctx: Ctx;
  camera: THREE.PerspectiveCamera;
  player: PlayerService;
  character: Character;
  member: Member;
  anim: Animator;
  roster: Roster;
  view: View;
  dt: number;
  time: number;
  fresh: boolean;
  eye: THREE.Vector3; yaw: number; pitch: number;
  rig: Rig;
  toWorld: THREE.Matrix4;
  shoulders: [THREE.Vector3, THREE.Vector3];
  vel: THREE.Vector3;
  ground: Ground | null;
  meshes: THREE.Object3D | null;
  brawl: BrawlPose | null;
  cabin: CabinHold | null;
  ride: RideFit | null;
  arms: Arms;
  feed: Feed | null;
  bob: Readonly<{ x: number; y: number; z: number; phase: number; amount: number }> | null;
  driver: DriverSpot | null;
  held: Held | null;
  reaching: Reaching | null;
  aimed: [AimTarget | null, AimTarget | null];
  showBody: boolean;
  risen: number;
  ownShoulders?: boolean;
  showArms: boolean;
  lap?: (t: number) => number;
  notes: Record<string, unknown>;
}

export interface Kit {
  view(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  dir(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  level(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  levelDir(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  bone(i: number, out: THREE.Vector3): THREE.Vector3;
  put(side: number, g: ArmGoal): void;
  goal(side: number): ArmGoal;
  reach(kind: ReachKind, at?: V3, o?: { side?: Side; seconds?: number }): number;
}

export interface Layer {
  start?(ctx: Ctx): void;
  sense?(ctx: Ctx, view: View | null): View | 'none' | void;
  claim?(ctx: Ctx, view: View | null): void;
  body?(ctx: Ctx): Character | null | void;
  pose(f: Frame, k: Kit): void;
  after?(f: Frame): void;
  stop?(): void;
  length?(kind: ReachKind): number;
}
