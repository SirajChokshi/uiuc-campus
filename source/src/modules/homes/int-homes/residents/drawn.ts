import type * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../../../../core/pipelines.ts';

const STRAGGLERS = 0.1;

export function inScene(o: THREE.Object3D) {
  for (let n: THREE.Object3D = o; ; n = n.parent) {
    if (!n.visible) return false;
    if (!n.parent) return !!(n as THREE.Scene).isScene;
  }
}

export class HeldBack {
  private renderer: object | undefined;
  private find: (r: object) => Pacing | undefined;
  private of: THREE.Object3D | null = null;
  private left: THREE.Object3D[] = [];
  private most = 0;
  private frame = -1;
  private held = false;

  constructor(renderer: object | undefined, find = pacingOf) { this.renderer = renderer; this.find = find; }

  holds(o: THREE.Object3D) {
    const pace = this.renderer && this.find(this.renderer);
    if (!pace?.pacing) return false;
    if (o !== this.of) {
      let all = 0;
      this.of = o; this.left = []; this.frame = -1;
      o.traverse((n) => { if ((n as THREE.Mesh).isMesh) { all++; if (!pace.drew(n)) this.left.push(n); } });
      this.most = all * STRAGGLERS;
    }
    if (pace.frames !== this.frame) {
      this.frame = pace.frames;
      let n = 0;
      for (const m of this.left) if (pace.waited(m) && ++n > this.most) break;
      this.held = n > this.most;
    }
    return this.held;
  }

  forget() { this.of = null; this.left = []; }
}
