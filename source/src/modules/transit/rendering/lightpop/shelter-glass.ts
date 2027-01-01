import type * as THREE from 'three/webgpu';
import type { EnvService } from '../../../render/api.ts';

export class ShelterGlass {
  private env: Pick<EnvService, 'keepLampsOn'> | undefined;
  private lamps: (() => void)[] = [];
  private end: (() => void) | undefined;

  constructor(env: Pick<EnvService, 'keepLampsOn'> | undefined) { this.env = env; }

  lamp(off: () => void) { this.lamps.push(off); return off; }

  built(meshes: readonly THREE.Object3D[]) {
    this.end?.();
    const glass = meshes.filter((o) => (o as THREE.Mesh).isMesh && ((o as THREE.Mesh).material as THREE.Material).transparent);
    this.end = glass.length && this.lamps.length ? this.env?.keepLampsOn?.(glass, this.lamps) : undefined;
  }

  clear() { this.end?.(); this.end = undefined; this.lamps = []; }
}
