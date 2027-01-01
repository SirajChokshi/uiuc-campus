
import type { Mip } from '../../../core/bc7.ts';


type Any = any;
type Stand = { width: number; height: number; close(): void };

interface Held {
  levels: Mip[];
  bytes: number;
  on: Set<Any>;
  spared: Any;
  sent: boolean;
  closed: boolean;
}

export const blockStats = { bytes: 0, copies: 0 };

const NONE = new Uint8Array(0);
const held = new WeakMap<object, Held>();
const byTexture = new WeakMap<object, { h: Held; gpu: Any }>();
let be: Any = null;
const lost = new FinalizationRegistry<Held>((h) => end(h));

const side = (n: number, l: number) => Math.ceil(Math.max(1, n >> l) / 4) * 4;

function copy(from: Any, to: Any, desc: Any) {
  const enc = be.device.createCommandEncoder();
  for (let l = 0; l < desc.mipLevelCount; l++) enc.copyTextureToTexture({ texture: from, mipLevel: l }, { texture: to, mipLevel: l }, [side(desc.size.width, l), side(desc.size.height, l), 1]);
  be.device.queue.submit([enc.finish()]);
  blockStats.copies++;
}

function unspare(h: Held) { h.spared?.destroy(); h.spared = null; }

function end(h: Held) {
  if (h.closed) return;
  h.closed = true;
  if (h.sent) blockStats.bytes -= h.bytes;
  unspare(h);
}

function storage(t: Any, h: Held) {
  const d = be.has(t) ? be.get(t) : null, desc = d?.textureDescriptorGPU, top = h.levels[0];
  if (!d?.texture || !desc || !/^bc7/.test(desc.format) || desc.mipLevelCount !== h.levels.length || desc.size.width !== top.width || desc.size.height !== top.height) return null;
  return d;
}

function watch(r: Any) {
  const b = r?.backend;
  if (be) return be === b;
  if (!b?.isWebGPUBackend || !b.device?.createCommandEncoder || !b.has || !b.get || typeof b.updateTexture !== 'function' || typeof b.destroyTexture !== 'function') return false;
  be = b;
  const up = b.updateTexture, down = b.destroyTexture;
  b.updateTexture = function (t: Any, o: Any) {
    const h = t.isCompressedTexture ? held.get(t.mipmaps) : undefined;
    if (!h || (h.closed && !h.sent)) return up.call(this, t, o);
    const d = h.closed ? null : storage(t, h);
    if (!d) return h.sent ? undefined : up.call(this, t, o);
    const gpu = d.texture;
    if (!h.sent) {
      up.call(this, t, o);
      if (d.version !== t.version) return;
      h.sent = true;
      for (const m of h.levels) { h.bytes += m.data.byteLength; m.data = NONE; }
      blockStats.bytes += h.bytes;
    } else {
      if (!h.on.has(gpu)) {
        const from = h.on.values().next().value ?? h.spared;
        if (from) copy(from, gpu, d.textureDescriptorGPU);
      }
      d.version = t.version;
    }
    h.on.add(gpu);
    byTexture.set(t, { h, gpu });
    unspare(h);
  };
  b.destroyTexture = function (t: Any, isDefault = false) {
    const at = isDefault ? undefined : byTexture.get(t);
    if (!at) return down.call(this, t, isDefault);
    byTexture.delete(t);
    const { h, gpu } = at;
    h.on.delete(gpu);
    if (h.on.size || h.closed) return down.call(this, t, isDefault);
    h.spared = gpu;
    return down.call(this, t, true);
  };
  return true;
}

export function blocksOnGpu(renderer: unknown, image: Stand, levels: Mip[]) {
  if (!levels.length || !watch(renderer)) return;
  const h: Held = { levels, bytes: 0, on: new Set(), spared: null, sent: false, closed: false };
  held.set(levels, h);
  lost.register(image, h, h);
  const close = image.close;
  image.close = function () {
    close.call(this);
    lost.unregister(h);
    end(h);
  };
}
