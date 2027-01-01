
import type * as THREE from 'three/webgpu';

export const IDLE = 15_000;
const EMPTY = 4;
const PIXEL = 8;

export class IdleTargets {
  private targets: readonly THREE.RenderTarget[] = [];
  private busy = false;
  private since = -1;

  keep(...targets: THREE.RenderTarget[]) { this.targets = targets; }

  held() {
    let b = 0;
    for (const t of this.targets) if (t.width > EMPTY || t.height > EMPTY) b += t.width * t.height * PIXEL;
    return b;
  }

  free() {
    const b = this.busy ? 0 : this.held();
    if (b) for (const t of this.targets) t.setSize(EMPTY, EMPTY);
    return b;
  }

  follow(busy: boolean, now: number) {
    this.busy = busy;
    if (busy) { this.since = -1; return; }
    if (this.since < 0) this.since = now;
    else if (now - this.since >= IDLE && this.held()) this.free();
  }
}
