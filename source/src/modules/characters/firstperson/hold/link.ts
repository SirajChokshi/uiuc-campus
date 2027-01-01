import * as THREE from 'three/webgpu';
import type { ReachKind } from '../api.ts';
import type { Opening } from '../reach/doors.ts';

export interface Ask {
  kind: ReachKind;
  at: THREE.Vector3;
  aimed: boolean;
  normal: THREE.Vector3;
  follow: ((at: THREE.Vector3, normal: THREE.Vector3) => boolean) | null;
  side: number;
  seconds: number;
  low: boolean;
  exact: boolean;
  door: Opening | null;
  when: number;
}

export const link = {
  busy: 0,
  ask: null as ((kind: ReachKind, at: { x: number; y: number; z: number } | null, o?: Partial<Pick<Ask, 'follow' | 'side' | 'seconds' | 'low' | 'exact' | 'door'>> & { normal?: THREE.Vector3 }) => void) | null,
  out: 0,
  kind: '' as ReachKind | '',
  target: new THREE.Vector3(),
  fixture: { at: new THREE.Vector3(), act: '', when: -10 },
};

export function noteFixture(act: string, at: { x: number; y: number; z: number }, when: number) {
  link.fixture.at.set(at.x, at.y, at.z); link.fixture.act = act; link.fixture.when = when;
}
