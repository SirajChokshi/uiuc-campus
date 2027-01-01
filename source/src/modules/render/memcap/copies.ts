
import type * as THREE from 'three/webgpu';
import type { Pool, Tier } from '../../../core/memcap/index.ts';
import type { N } from '../tsl.ts';
import type { Spare } from './resting.ts';

export const UNUSED = 20, LONGEST = 320;

interface Copy { t: N; at: number; wait: number; gone?: number }

export class Copies implements Spare {
  private r: N;
  private of: N;
  private seen = new Map<N, Copy>();
  private clock = 0;

  static watch(renderer: THREE.WebGPURenderer, target: THREE.RenderTarget | undefined): Copies | null {
    const r: N = renderer;
    if (!target || r?.backend?.isWebGPUBackend !== true || typeof r.copyFramebufferToTexture !== 'function' || typeof r._textures?.updateTexture !== 'function' || typeof r.info?.memoryMap?.get !== 'function') return null;
    return new Copies(r, target);
  }

  private constructor(r: N, of: N) {
    this.r = r; this.of = of;
    const copy = r.copyFramebufferToTexture, self = this;
    r.copyFramebufferToTexture = function (t: N, rect?: N) {
      const out = copy.call(this, t, rect);
      if ((rect === undefined || rect === null) && r._currentRenderContext?.renderTarget === of && (t.isFramebufferTexture === true || t.isDepthTexture === true)) {
        const c = self.seen.get(t);
        if (!c) { self.seen.set(t, { t, at: self.clock, wait: UNUSED }); return out; }
        if (c.gone !== undefined) { if (self.clock - c.gone < c.wait) c.wait = Math.min(LONGEST, c.wait * 2); c.gone = undefined; }
        c.at = self.clock;
      }
      return out;
    };
  }

  tick(dt: number) { this.clock += Math.max(0, dt); }

  private size(t: N): number {
    if (!this.r._textures.has(t)) { this.seen.delete(t); return 0; }
    return t.image.width > 1 || t.image.height > 1 ? this.r.info.memoryMap.get(t)?.size ?? 0 : 0;
  }

  bytes(pool: Pool) { let n = 0; if (pool === 'gpu') for (const c of this.seen.values()) n += this.size(c.t); return n; }

  give(tier: Tier, want: number, pool: Pool) {
    const r = this.r;
    if (tier !== 'idle' || pool !== 'gpu' || r._currentRenderContext) return 0;
    let got = 0;
    for (const c of [...this.seen.values()].sort((a, b) => a.at - b.at)) {
      if (got >= want) break;
      if (this.clock - c.at < c.wait) continue;
      const n = this.size(c.t);
      if (!n) continue;
      const t = c.t, was = r._renderTarget;
      t.image.width = t.image.height = 1;
      t.needsUpdate = true;
      r._renderTarget = this.of;
      try { r._textures.updateTexture(t, { renderTarget: this.of }); } finally { r._renderTarget = was; }
      c.gone = this.clock;
      got += n;
    }
    return got;
  }
}
