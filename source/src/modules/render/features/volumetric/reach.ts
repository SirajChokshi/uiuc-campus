import * as THREE from 'three/webgpu';
import { smoothstep, uf, type N } from '../../tsl.ts';
import { REACH, reachLift } from './fair.ts';

export class Reach {
  private lift = uf(0);
  private ext: THREE.Vector3 | null = null;

  ease(tau: N, ext: N, dist: N): N {
    this.ext = ext.value;
    return tau.mul(this.lift.mul(smoothstep(REACH.from, REACH.to, dist).oneMinus()).oneMinus());
  }

  update(fair: number, density: number) {
    this.lift.value = this.ext ? reachLift(fair, this.ext.y / Math.max(density, 1e-6)) : 0;
  }
}
