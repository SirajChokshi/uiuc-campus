import type * as THREE from 'three/webgpu';
import type { CabinSpace } from '../../characters/api.ts';
import type { Appearance } from '../../characters/api.ts';

type V3 = { x: number; y: number; z: number };

export type SeatName = 'driver' | number;
export type SeatRole = 'companion' | 'fare' | 'custody';

export interface CabinSeat {
  readonly name: SeatName;
  readonly index: number;
  readonly at: Readonly<V3>;
  readonly yaw: number;
  readonly rear: boolean;
  readonly side: 'left' | 'right';
  readonly door: Readonly<{ x: number; z: number; own?: boolean }>;
}

export interface SeatBoarding {
  readonly seat: SeatName;
  readonly leaving: boolean;
  readonly seconds: number;
  readonly elapsed: number;
}

export interface SeatWish {
  from?: { x: number; z: number };
}

export interface CabinRoom {
  riders?: number;
  rear?: boolean;
  prefer?: readonly string[];
}

type P3 = readonly [number, number, number];
export interface DriverSpot {
  eye: P3;
  wheel?: { at: P3; axis: P3; r: number };
  turned: number;
  wheelFrom?: 'own' | 'fixed' | 'added' | 'unsure' | 'broken' | 'none';
  column?: number;
  seat?: P3;
  space?: CabinSpace;
  sight?: DriverSight;
  lean?: { pitch: number; roll: number; heave: number };
}

export interface DriverSight {
  ahead: readonly Float32Array[];
  astern: readonly Float32Array[];
}

export interface Cabin {
  driver?(): DriverSpot;
  readonly seats: readonly CabinSeat[];
  claim(who: object, role?: SeatRole, wish?: SeatWish): CabinSeat | null;
  release(who: object): void;
  shift?(who: object, seat: CabinSeat): boolean;
  pick(role?: SeatRole, wish?: SeatWish): CabinSeat | null;
  find(name: SeatName): CabinSeat | null;
  doorAt(seat: CabinSeat, out?: number): V3;
  sit(body: THREE.Object3D, seat: CabinSeat, o?: { who?: object; keep?: boolean; mirror?: boolean;   sliding?: boolean }): void;
  partner?: Appearance | null;
  readonly boarding: readonly SeatBoarding[];
  board(seat: CabinSeat, leaving: boolean, seconds: number, clip?: { body: THREE.Object3D }): (elapsed: number) => void;
}
