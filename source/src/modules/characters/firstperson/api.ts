import type * as THREE from 'three/webgpu';

export interface V3 { x: number; y: number; z: number }
export type Side = 'left' | 'right';
export type Shape = 'relaxed' | 'open' | 'fist' | 'point' | 'pinch' | 'grip' | 'cup' | 'phone'
  | 'flat' | 'loose' | 'grip_wide' | 'ball' | 'dart'
  | 'hang' | 'hang2'
  | 'clasp';
export type ReachKind = 'push' | 'pull' | 'press' | 'knock' | 'take' | 'give';
export type View = 'foot' | 'seat' | 'swim' | 'drive' | 'ride' | 'scene';

export interface HoldOptions {
  side?: Side | 'both';
  shape?: Shape;
  radius?: number;
  use?: () => number;
  kind?: string;
}
export interface AimTarget { at: V3; palm?: V3; fingers?: V3; shape?: Shape; weight?: number }

export interface Feed {
  view?: 'off' | 'foot' | 'seat' | 'drive' | 'ride';
  bob?: { x: number; y: number };
  clearance?: number;
}

export interface FirstPerson {
  readonly shown: boolean;
  feed(feed: Feed | null): void;
  hide(what?: 'all' | 'arms'): () => void;
  reach(kind: ReachKind, at?: V3, o?: { side?: Side; seconds?: number }): number;
  hold(item: THREE.Object3D, o?: HoldOptions): () => void;
  aim(side: Side, t: AimTarget): void;
  claim(view: 'foot' | 'seat' | 'drive'): () => void;
}
