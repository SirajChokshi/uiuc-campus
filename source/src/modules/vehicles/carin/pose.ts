import type { Animator } from '../../characters/motion.ts';
import type { Rig } from '../../characters/rig.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import type { JackView } from './api.ts';

type P3 = { x: number; y: number; z: number };

export interface Posed {
  j: JackView;
  who: 'driver' | 'thief';
  a: Animator;
  poses: Float32Array;
  s: number;
  t: number;
  seat: P3;
  land: { x: number; z: number };
  ground: number;
  door: DoorPlan;
  shoulder: P3;
  chest: P3;
}
export type Touch = (r: Rig, p: Posed) => boolean | void;
