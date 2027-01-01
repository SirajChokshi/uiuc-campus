import type { Vector3 } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AgilePose, Anim, Character } from '../../characters/api.ts';
import type { WeightedDrive } from '../../characters/climb/motion/drive.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { CameraRig } from '../camera.ts';
import type { Glide } from '../feel/legs.ts';
import type { Jumps, Wish } from '../jumpb/control.ts';
import type { Climber } from '../moves/climber.ts';
import type { Pose } from '../moves/pose.ts';
import type { Placement } from '../placement.ts';
import type { SlideKey } from './keys.ts';
import type { Wipeouts } from '../wipeout/index.ts';

export interface Host {
  ctx: Ctx; body: Body; cam: CameraRig; where: Placement; character: Character;
  gait: WeightedDrive; jumps: Jumps; climber: Climber; pose: Pose; steps: Glide; wipes: Wipeouts;
  agility: { key: SlideKey; asked: boolean; intent?: { quiet: boolean } };
  wish: Wish; melee: { target?: unknown };
  position: Vector3; velocity: Vector3; prev: Vector3; view: Vector3;
  yaw: number; prevYaw: number; turnVel: number; vehicle: Vehicle | null; mode: string;
  active: boolean; busy: boolean; dead: boolean; locked: boolean; indoors: boolean; moving: number;
  sprinting: boolean; sprintLatch: boolean; exhausted: boolean; jumped: boolean;
  wishX: number; wishZ: number; wishSpeed: number; jumpBuffer: number; airTime: number; crest: number;
  knocked: number; rising: number; stun: number; absorb: number; impact: number; carryOn: number; swing: number; landing: number; stride: number; rest: number; pace: number;
  anim: Anim | null; wading: { depth: number; deep: boolean; swimming: boolean };
  mount: unknown; doors: { seq: unknown }; safe: V3;
  surface(): string; damage(n: number, s?: string): void; turn(to: number, time: number, max: number, dt: number): void;
}

export interface Part {
  frame?(dt: number): void;
  drive?(dt: number): boolean;
  after?(dt: number): void;
  face?(): number | null;
  readonly quiet?: boolean;
  readonly low?: boolean;
  land?(speed: number, drop: number): boolean;
  touched?(speed: number, drop: number): void;
  show?(dt: number): boolean;
  late?(dt: number): void;
  reset?(fade?: number): void;
}

export type Maker = (h: Host, pose: AgilePose | null) => Part | null;
