
import type * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';


type Any = any;

let view: { r: Any; pace: Pacing } | null = null;

export function followPacing(renderer: THREE.WebGPURenderer) {
  const pace = pacingOf(renderer);
  view = pace ? { r: renderer, pace } : null;
}

export class FadedIn {
  private v: { r: Any; pace: Pacing };
  private parts = new Map<object, Any[]>();
  private last = -1;

  private constructor(v: { r: Any; pace: Pacing }) { this.v = v; }

  static begin() { return view?.pace.pacing ? new FadedIn(view) : null; }

  saw(part: object, ro: Any, frame: number) {
    this.last = frame;
    const draws = this.parts.get(part);
    if (!draws) this.parts.set(part, [ro]); else if (!draws.includes(ro)) draws.push(ro);
  }

  settle(frame: number) {
    const { r, pace } = this.v;
    let all = this.parts.size > 0 && frame <= this.last + 1;
    for (const [part, draws] of this.parts) {
      if (pace.drew(part)) continue;
      if (draws.every((ro) => r._pipelines.isReady(ro))) pace.pass(part); else all = false;
    }
    this.parts.clear();
    return all;
  }

  drew(part: object) { return this.v.pace.drew(part); }
}
