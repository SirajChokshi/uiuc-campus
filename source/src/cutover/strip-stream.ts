
import type * as THREE from 'three/webgpu';
import { opening as start } from './boot-view.ts';
import type { AssetEntry } from '../core/assets.ts';
import { Gauge, settleWork } from '../core/progress.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Engine } from './api.ts';

let opening: Promise<Engine | null> = Promise.resolve(null);
export const followEngine = (e: Promise<Engine | null>) => { opening = e.catch(() => null); };
export const engineOpened = (): Promise<unknown> => opening;

const within = (p: Promise<unknown>, ms: number) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  p.then(() => { clearTimeout(t); ok(); }, (e) => { clearTimeout(t); no(e); });
});

export class Stream {
  private own: Gauge | null = null;
  private owns = 0;
  private around: Ctx['chunks'];
  constructor(around: Ctx['chunks']) { this.around = around; }

  async settle(x: number, z: number, ms = 20000, mode?: 'full' | 'coarse') {
    const outer = settleWork();
    const own = outer ? null : (this.own ??= new Gauge()), work = outer ?? own!.work;
    this.owns += own ? 1 : 0;
    try {
      await work.track(within((cut.engine ? Promise.resolve(cut.engine) : opening).then((e) => (e && mode === 'full' && start.full ? start.full(e, x, z) : e?.settle(x, z))), ms), 3);
    } finally {
      if (own && !--this.owns) { own.finish(); this.own = null; }
    }
  }

  get settleProgress() { return this.around.settling ? this.around.settleProgress : this.own ? this.own.read() : 1; }

  stats(): Record<string, Any> {
    const e = cut.engine;
    const s = e?.stats() ?? {};
    return { used: { texture: (s.texMB ?? 0) * 1e6, geometry: (s.geoMB ?? 0) * 1e6 }, evictions: s.load?.evictions ?? 0, ...s, pending: e ? e.pending() : 0 };
  }
}

export const attachStream = (ctx: Ctx) => new Stream(ctx.chunks);

export const streamFor = (_ctx: Pick<Ctx, 'assets'>): null => null;

export const isHifi = (e: AssetEntry) => e.extra?.hifi === true;
export function geometryBytes(g: THREE.BufferGeometry, seen = new Set<object>()): number {
  let n = 0;
  const one = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null) => {
    if (!a?.array) return;
    const id = (a as THREE.InterleavedBufferAttribute).data ?? a;
    if (seen.has(id)) return;
    seen.add(id); n += a.array.byteLength;
  };
  one(g.index);
  for (const k in g.attributes) one(g.attributes[k]);
  return n;
}
export function texturesOf(m: THREE.Material, out = new Set<THREE.Texture>()) {
  for (const v of Object.values(m)) { const t = v as THREE.Texture | null; if (t?.isTexture && !t.isRenderTargetTexture) out.add(t); }
  return out;
}
export { Lane } from './port-queue.ts';
