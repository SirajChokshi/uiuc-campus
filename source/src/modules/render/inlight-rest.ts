import { rebind } from './doorrest.ts';
import type { N } from './tsl.ts';



const LEAST = 1 << 20;

const parts = (t: N): N[] => (t.depthTexture ? [...t.textures, t.depthTexture] : t.textures);

export class Rest {
  freed = 0;
  private r: N;
  private own = new Set<N>();
  private gone: { t: N; w: number; h: number; d: number }[] = [];
  private lost = new Set<N>();
  private watching = false;
  private outer: N = null;

  constructor(renderer: N) {
    const r = (this.r = renderer), set = r.setRenderTarget, self = this;
    r.setRenderTarget = function (t: N, face?: number, mip?: number) {
      if (self.watching && t && t !== self.outer) self.own.add(t);
      return set.call(r, t, face, mip);
    };
  }

  add(t: N) { if (t?.isRenderTarget) this.own.add(t); }

  watch<T>(draw: () => T): T {
    const was = this.watching;
    if (!was) this.outer = this.r._renderTarget;
    this.watching = true;
    try { return draw(); } finally { this.watching = was; }
  }
  blind<T>(draw: () => T): T {
    const was = this.watching;
    this.watching = false;
    try { return draw(); } finally { this.watching = was; }
  }

  private bytes(t: N) { let n = 0; for (const x of parts(t)) n += this.r.info.memoryMap.get(x)?.size ?? 0; return n; }

  private gather() {
    const all: Set<N> | undefined = this.r._objects?._renderObjects;
    if (!all) return;
    const passes = [...all].filter((ro) => ro.object?.isQuadMesh && ro._bindings);
    let grew = true;
    while (grew) {
      grew = false;
      for (const ro of passes) {
        if (!this.own.has(ro.context?.renderTarget)) continue;
        for (const bg of ro._bindings) for (const b of bg.bindings) {
          const t = b.isSampledTexture ? b._texture?.renderTarget : null;
          if (t && !this.own.has(t) && !t.depthBuffer) { this.own.add(t); grew = true; }
        }
      }
    }
  }

  release() {
    const r = this.r, maps = r._textures;
    if (!maps || !r.info?.memoryMap || r._currentRenderContext) return;
    if (![...this.own].some((t) => maps.has(t) && this.bytes(t) >= LEAST)) return;
    this.gather();
    let n = 0;
    for (const t of this.own) {
      if (t.isCubeRenderTarget || t.isRenderTarget3D || !maps.has(t) || !maps.get(t).initialized) continue;
      const b = this.bytes(t);
      if (b < LEAST) continue;
      n += b;
      const d = t.depth ?? 1, was = this.gone.find((g) => g.t === t);
      if (was) Object.assign(was, { w: t.width, h: t.height, d }); else this.gone.push({ t, w: t.width, h: t.height, d });
      this.size(t, 1, 1, d);
      for (const x of parts(t)) this.lost.add(x);
      const z = maps.get(t).depthTexture;
      if (z) this.lost.add(z);
    }
    this.rebind(false);
    this.freed = Math.max(this.freed, n);
  }

  wake() {
    if (!this.gone.length) return;
    for (const g of this.gone) {
      if (g.t.width === 1 && g.t.height === 1) this.size(g.t, g.w, g.h, g.d);
      this.forget(g.t);
    }
    this.gone = [];
    this.rebind(true);
    this.lost.clear();
  }

  private rebind(now: boolean) { rebind(this.r, this.lost, now); }

  private forget(t: N) {
    const be = this.r.backend;
    if (be?.has?.(t)) be.get(t).descriptors = undefined;
  }

  private size(t: N, w: number, h: number, d: number) {
    const own = Object.hasOwn(t, 'dispose'), was = t.dispose;
    t.dispose = () => {};
    try { t.setSize(w, h, d); } finally { if (own) t.dispose = was; else delete t.dispose; }
    this.r._textures.updateRenderTarget(t);
    this.forget(t);
  }
}
