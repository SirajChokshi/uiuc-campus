import type * as THREE from 'three/webgpu';
import type { Car } from './vehicle.ts';

export const groundTaker: { begin: (() => void) | null; take: ((v: Car, base: THREE.Matrix4, dist: number) => boolean) | null } = { begin: null, take: null };
