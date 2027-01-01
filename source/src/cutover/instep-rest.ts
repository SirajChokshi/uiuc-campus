import type { Any } from './api.ts';


export const LEAST = 1 << 20;

interface Gone { t: Any; w: number; h: number; d: number }
const parts = (t: Any): Any[] => (t.depthTexture ? [...t.textures, t.depthTexture] : t.textures);

export const fitsRest = (R: Any) => R?.own instanceof Set && Array.isArray(R.gone) && ['bytes', 'size', 'forget', 'wake', 'release'].every((k) => typeof R[k] === 'function');

function touch(r: Any, list: Any[]) {
  const be = r.backend, dev = be?.device;
  if (!list.length || typeof dev?.createCommandEncoder !== 'function') return;
  const enc = dev.createCommandEncoder({ label: 'instep.touch' });
  for (const t of list) {
    const z = r._textures.get(t).depthTexture;
    for (const x of [...t.textures, ...(z ? [z] : [])]) {
      const g: GPUTexture | undefined = be.has(x) ? be.get(x).texture : undefined;
      if (!g || !(g.usage & 0x10) || g.dimension !== '2d' || g.depthOrArrayLayers > 8 || /stencil/.test(g.format)) continue;
      const deep = g.format.startsWith('depth');
      for (let l = 0; l < g.depthOrArrayLayers; l++) {
        const view = g.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, mipLevelCount: 1 });
        enc.beginRenderPass(deep
          ? { colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthStoreOp: 'store', depthClearValue: 0 } }
          : { colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end();
      }
    }
  }
  dev.queue.submit([enc.finish()]);
}

export function restParts(R: Any) {
  const maps = R.r.info.memoryMap;
  const own = R.bytes, bytes = (t: Any): number => own.call(R, t);
  const gone = (): Gone[] => R.gone;
  const release = R.release;
  const shared = (t: Any) => t.width > 1 && t.width * t.height * 4 >= LEAST && parts(t).some((x) => maps.get(x)?.size === 0);
  R.release = function () {
    const lent = new Set<Any>();
    const was = R.freed;
    R.freed = 0;
    R.bytes = (t: Any) => { const n = bytes(t); if (n || !shared(t)) return n; lent.add(t); return LEAST; };
    try { release.call(R); } finally { R.bytes = own; R.freed = Math.max(was, R.freed - lent.size * LEAST); }
  };
  return {
    own: R.own as Set<Any>,
    gone,
    bytes,
    wake(most: number, clear = false): boolean {
      const list = gone(), fresh: Any[] = [], rests = (g: Gone) => g.t.width === 1 && g.t.height === 1;
      if (!list.length) return true;
      list.sort((a, b) => b.w * b.h * b.d - a.w * a.h * a.d);
      let n = 0;
      while (list.length > 1 && n < most) {
        const g = list.shift()!;
        if (rests(g)) { R.size(g.t, g.w, g.h, g.d); if (clear && !shared(g.t)) fresh.push(g.t); }
        R.forget(g.t);
        n += Math.max(1, bytes(g.t));
      }
      if (clear) touch(R.r, fresh);
      if (list.length > 1) return false;
      R.wake();
      return true;
    },
    size: (t: Any, w: number, h: number) => R.size(t, w, h, t.depth ?? 1),
  };
}
