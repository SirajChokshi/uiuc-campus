import type * as THREE from 'three/webgpu';
import { Stage as Plain } from '../modules/portals/stage.ts';
import { doorstage } from './doorstage.ts';

export { FINISH_ID } from '../modules/portals/stage.ts';

export class Stage extends Plain {
  override into(t: THREE.RenderTarget, draw: () => void) {
    if (!doorstage.into(t, draw)) super.into(t, draw);
  }
  override async prepare() {
    await Promise.all([doorstage.warm(), super.prepare()]);
  }
  override release() {
    super.release();
    doorstage.free();
  }
}
