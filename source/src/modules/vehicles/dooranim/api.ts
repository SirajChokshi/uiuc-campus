import type { Object3D, Vector3 } from 'three';
import type { DoorSide } from '../api.ts';
import type { RearDoors } from '../entry-rear/api.ts';
export type * from '../entry-rear/api.ts';

export type SeatId = 'driver' | number;
export type SeatRef = SeatId | { x: number; z: number } | { world: { x: number; z: number } | readonly [number, number] };

export interface VehicleDoor {
  readonly id: string;
  readonly side: DoorSide;
  readonly row: number;
  readonly motion: 'swing' | 'slide';
  readonly seats: readonly SeatId[];
  readonly seat: Readonly<Vector3>;
  readonly hinge: Readonly<Vector3>;
  readonly center: Readonly<Vector3>;
  readonly handle: Readonly<Vector3>;
  readonly outside: Readonly<Vector3>;
  readonly length: number;
  readonly open: number;
}

export interface DoorUse {
  entering?: boolean;
  seconds?: number;
  clip?: boolean;
  skipped?: number;
  progress?: () => number;
  keys?: readonly [number, number, number, number];
  body?: Object3D;
  sound?: boolean;
}

export interface DoorGrip {
  readonly door: VehicleDoor;
  release(): void;
}

export interface VehicleDoors {
  readonly list: readonly VehicleDoor[];
  near(x: number, z: number): VehicleDoor | null;
  set(seat: SeatRef, open: number): void;
  use(seat: SeatRef, o?: DoorUse): DoorGrip | null;
  close(): void;
  readonly busy: boolean;
  readonly rear?: RearDoors | null;
}
