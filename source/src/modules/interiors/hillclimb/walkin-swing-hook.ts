
import type * as THREE from 'three/webgpu';
import type { DoorFinish, DoorKind } from '../../../core/portals.ts';
import type { Doorway } from '../ewperf/inwalk-door.ts';
import type { V3 } from '../ewperf/inwalk-way.ts';
import type { Exit } from '../plan.ts';

export interface Gap {
  door: Doorway;
  inside: boolean;
  at: V3;
  nx: number; nz: number;
  width: number; height: number;
  kind: DoorKind; finish: DoorFinish; color: number;
  leaves: 1 | 2;
}

export interface Swinging extends Gap {
  open: number;
  opening: boolean;
  meshes: THREE.Mesh[];
}

export type Shown = 'view' | 'meshes' | false | null | undefined;

export const beyond = {
  shows: null as ((s: Swinging) => Shown) | null,
};

export const swinging: { now: Swinging | null; gap: ((d: Doorway, inside: boolean) => Gap | null) | null } = { now: null, gap: null };

export function openOf(d: Doorway | Exit | null | undefined): number {
  const s = swinging.now;
  return s && d && (s.door === d || s.door.exit === d) ? s.open : 0;
}

export const gapOf = (d: Doorway, inside: boolean): Gap | null => swinging.gap?.(d, inside) ?? null;
