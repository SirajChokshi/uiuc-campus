
import type * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../core/pipelines.ts';
import type { Any } from './api.ts';

export class Arrival {
  readonly stats = { passed: 0 };
  private r: Any;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private pace: Pick<Pacing, 'pacing' | 'pass'>;
  private waiting: Any[] = [];

  static of(r: Any, scene: THREE.Scene, camera: THREE.Camera, pace: Pick<Pacing, 'pacing' | 'pass'> | undefined = pacingOf(r)): Arrival | null {
    return pace && typeof r._renderObjectDirect === 'function' && typeof r._objects?.get === 'function' && typeof r._pipelines?.isReady === 'function' ? new Arrival(r, scene, camera, pace) : null;
  }
  private constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera, pace: Pick<Pacing, 'pacing' | 'pass'>) { this.r = r; this.scene = scene; this.camera = camera; this.pace = pace; }

  draw(draw: () => void) {
    if (!this.pace.pacing) { this.note(draw); return; }
    if (this.waiting.length) this.admit();
    draw();
  }

  forget() { this.waiting = []; }

  private note(draw: () => void) {
    const r = this.r, direct = r._renderObjectDirect, handle = r._handleObjectFunction, { scene, camera, waiting } = this;
    const hook = function (o: Any, m: Any, s: Any, c: Any, l: Any, g: Any, k: Any, id: Any) {
      const out = direct.call(r, o, m, s, c, l, g, k, id);
      if (s === scene && c === camera) {
        const ro = r._objects.get(o, m, s, c, l, r._currentRenderContext, k, id);
        if (r._pipelines.has(ro) && !r._pipelines.isReady(ro)) waiting.push(ro);
      }
      return out;
    };
    r._renderObjectDirect = hook;
    if (handle === direct) r._handleObjectFunction = hook;
    try { draw(); } finally {
      if (r._renderObjectDirect === hook) r._renderObjectDirect = direct;
      if (r._handleObjectFunction === hook) r._handleObjectFunction = direct;
    }
  }

  private admit() {
    const P = this.r._pipelines, alive: Set<Any> | undefined = this.r._objects._renderObjects;
    let n = 0;
    for (const ro of this.waiting) {
      if (alive && !alive.has(ro)) continue;
      if (P.has(ro) && P.isReady(ro)) { this.pace.pass(ro.object); this.stats.passed++; } else this.waiting[n++] = ro;
    }
    this.waiting.length = n;
  }
}
