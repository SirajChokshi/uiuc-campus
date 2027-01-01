import type * as THREE from 'three/webgpu';

export const swapProbe: { on: boolean; fade: boolean; slow: number; watch?: (e: SwapEvent) => void } = { on: true, fade: true, slow: 1 };
export interface SwapEvent { home: string; step: 'begin' | 'wait' | 'fade' | 'end'; t: number; from: THREE.Object3D; to: THREE.Object3D; why?: string; old?: number; next?: number;   left?: number; on?: string }
