import type { V3 } from '../../../core/physics.ts';
import type { Appearance } from '../../characters/api.ts';
import type { Actor, ActorHit } from '../../pedestrians/api.ts';
import type { Car } from '../vehicle.ts';

export interface Errand {
  waits(): boolean;
  go(): boolean;
  unlock?(): void;
}

export interface Owners {
  readonly count: number;
  readonly ready: boolean;
  alight(v: Car): boolean;
  fetch(v: Car, from: (door: V3, onHit: (h: ActorHit) => void) => { actor: Actor; look: Appearance } | null, errand: Errand): boolean;
  about(v: Car): boolean;
}
