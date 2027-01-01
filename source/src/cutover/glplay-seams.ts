import type * as THREE from 'three/webgpu';
import type { PortalDoor } from '../core/portals.ts';

export const walls: { near?: (d: PortalDoor) => THREE.Object3D } = {};
