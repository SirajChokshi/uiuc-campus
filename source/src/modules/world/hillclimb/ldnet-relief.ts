
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { packEarly } from '../../../core/hillclimb/start/stpeak-early.ts';
import { compressTexture, compressing, type Split } from '../../../core/slim/compress.ts';
import { FAITHFUL, bytesOf, type Encoded, type Shape } from '../../../core/slim/compress-gpu.ts';


type N = any;

const T: N = TSL;
const USAGE = 1 | 2 | 4;

export type Tap = (uv: N, dx: N, dy: N) => N;

export interface Relief {
  pick(layer: N, read: (tap: Tap) => N): N;
  at(layer: N, uv: N): N;
  pack(): void;
}

export const reliefStats = { packed: 0, plain: 0, saved: 0 };

function gather(dev: N, from: N, s: Shape, layers: number[], blocks: boolean, label: string) {
  const to = dev.createTexture({ label, size: [s.width, s.height, layers.length], mipLevelCount: s.levels, format: blocks ? 'bc7-rgba-unorm' : 'rgba8unorm', usage: USAGE });
  const enc = dev.createCommandEncoder({ label: 'ldnet.relief' });
  for (let l = 0; l < s.levels; l++) {
    const side = (n: number) => { const m = Math.max(1, n >> l); return blocks ? Math.ceil(m / 4) * 4 : m; };
    const size = [side(s.width), side(s.height), 1];
    layers.forEach((z, i) => enc.copyTextureToTexture({ texture: from, mipLevel: l, origin: [0, 0, z] }, { texture: to, mipLevel: l, origin: [0, 0, i] }, size));
  }
  dev.queue.submit([enc.finish()]);
  return to;
}

export function splitRelief(t: THREE.DataArrayTexture, label: string): Relief | null {
  if (!compressing()) return null;
  const count = t.image.depth;
  const where = Array.from({ length: count }, (_, i) => i), table = T.uniformArray(where, 'float');
  const spare = new THREE.DataArrayTexture(new Uint8Array(4), 1, 1, 1);
  spare.name = `${label}.plain`;
  spare.wrapS = t.wrapS; spare.wrapT = t.wrapT; spare.minFilter = t.minFilter; spare.magFilter = t.magFilter; spare.anisotropy = t.anisotropy;
  spare.generateMipmaps = false;
  spare.needsUpdate = true;

  const pick = (layer: N, read: (tap: Tap) => N) => {
    const w = T.int(T.round(table.element(layer))).toVar(), out = T.vec4().toVar();
    const tap = (x: THREE.Texture, z: N): Tap => (uv, dx, dy) => T.texture(x, uv).depth(z).grad(dx, dy);
    T.If(w.greaterThanEqual(0), () => { out.assign(read(tap(t, w))); }).Else(() => { out.assign(read(tap(spare, T.int(-1).sub(w)))); });
    return out;
  };

  const split = async (got: Encoded, { raw, shape, device: dev, renderer }: { raw: N; shape: Shape; device: N; renderer: N }): Promise<Split | null> => {
    const each = got.each ?? [], good: number[] = [], bad: number[] = [];
    each.forEach((db, i) => (db >= FAITHFUL ? good : bad).push(i));
    if (each.length !== count || shape.srgb || !good.length) { got.texture.destroy(); return null; }
    let packed = got.texture, plain: N = null;
    if (bad.length) {
      renderer.initTexture(spare);
      dev.pushErrorScope('validation'); dev.pushErrorScope('out-of-memory');
      packed = gather(dev, got.texture, shape, good, true, label);
      plain = gather(dev, raw, shape, bad, false, spare.name);
      const failed = (await Promise.all([dev.popErrorScope(), dev.popErrorScope()])).find(Boolean);
      got.texture.destroy();
      if (failed) {
        packed.destroy(); plain.destroy();
        console.warn('[relief] left plain:', failed.message);
        return null;
      }
    }
    const saved = bytesOf({ ...shape, layers: good.length }, false) - bytesOf({ ...shape, layers: good.length }, true);
    return {
      texture: packed, saved, db: Math.min(...good.map((i) => each[i])),
      drop() { packed.destroy(); plain?.destroy(); },
      place(put) {
        if (plain) put(spare, plain);
        good.forEach((i, k) => { where[i] = k; });
        bad.forEach((i, k) => { where[i] = -1 - k; });
        reliefStats.packed += good.length; reliefStats.plain += bad.length; reliefStats.saved += saved;
      },
    };
  };

  const offer = () => compressTexture(t, { fixed: true, apart: 0, split });
  return {
    pick,
    at: (layer, uv) => T.Fn(() => {
      const dx = uv.dFdx().toVar(), dy = uv.dFdy().toVar();
      return pick(layer, (tap) => tap(uv, dx, dy));
    })(),
    pack() {
      if (!t.source.dataReady) { offer(); packEarly(t); return; }
      const free = t.onUpdate;
      if (free) { t.onUpdate = (x) => { free.call(t, x); if (!t.source.dataReady) offer(); }; packEarly(t); }
    },
  };
}
